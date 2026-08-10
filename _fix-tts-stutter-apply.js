/**
 * Vorlese-Bugs beheben (CRLF-sicher).
 */
const fs = require('fs');
const p = 'protected/app.html';
let h = fs.readFileSync(p, 'utf8');
if (!h.includes('const MODULES=')) {
  console.error('ABORT: MODULES fehlt');
  process.exit(1);
}
const bak = p + '.bak-tts-' + Date.now();
fs.writeFileSync(bak, h);
console.log('Backup:', bak);

function nl(s) {
  // Match sowohl LF- als auch CRLF-Quellen: normalisieren auf Dateiformat
  const useCr = h.includes('\r\n');
  return useCr ? s.replace(/\n/g, '\r\n') : s;
}

function mustReplace(label, oldStr, newStr) {
  const a = nl(oldStr);
  const b = nl(newStr);
  if (!h.includes(a)) {
    console.error('MISS', label);
    process.exit(1);
  }
  h = h.replace(a, b);
  console.log('OK', label);
}

mustReplace(
  'pauseMsFor',
  `  function pauseMsFor(kind){
    if(kind === 'heading') return 420;
    if(kind === 'item') return 260;
    return 120;
  }`,
  `  function pauseMsFor(kind){
    /* Kurze Atempausen — grosse Gaps klingen wie Stottern. */
    if(kind === 'heading') return 180;
    if(kind === 'item') return 60;
    return 0;
  }
  var BROWSER_CHUNK_MAX = 2200; /* Chrome bricht lange Utterances ab; darunter flüssig */`
);

mustReplace(
  'browser',
  `    /* ---- Browser-Wiedergabe (segmentweise verkettet) ---- */
    _playBrowserFrom: function(segIdx, myToken){
      if(!this.supported){
        this.playing = false; this.updateBtn();
        alert('Vorlesen wird von diesem Browser leider nicht unterstützt.');
        return;
      }
      this._speakSeg(segIdx, myToken);
    },
    _speakSeg: function(segIdx, myToken){
      var self = this;
      if(segIdx >= this.segments.length){ if(myToken===this._token) this._finish(); return; }
      var seg = this.segments[segIdx];
      var u = new SpeechSynthesisUtterance(TTSmask(seg.text));
      u.lang = 'de-DE'; u.rate = this.rate; var v = this.pickVoice(); if(v) u.voice = v;
      u.onstart = function(){ if(myToken!==self._token) return; self._setCurrent(segIdx); self._setProgress(self._segPlainStart(segIdx)/self._plainTotal()); };
      u.onend = function(){
        if(myToken !== self._token) return;
        var next = segIdx+1;
        var gapMs = pauseMsFor(next<self.segments.length?self.segments[next].kind:'para');
        self._timer = setTimeout(function(){ if(myToken===self._token) self._speakSeg(next, myToken); }, gapMs);
      };
      u.onerror = function(){ if(myToken!==self._token) return; var next=segIdx+1; self._timer=setTimeout(function(){ if(myToken===self._token) self._speakSeg(next, myToken); }, 80); };
      this.utter = u;
      try{ speechSynthesis.cancel(); speechSynthesis.speak(u); }catch(e){}
      this.keepAlive();
    },`,
  `    /* ---- Browser-Wiedergabe (gechunkte Utterances, ohne Stotter-Hacks) ---- */
    _playBrowserFrom: function(segIdx, myToken){
      if(!this.supported){
        this.playing = false; this.updateBtn();
        alert('Vorlesen wird von diesem Browser leider nicht unterstützt.');
        return;
      }
      this._speakBrowserChunk(segIdx, myToken, false);
    },
    _buildBrowserChunk: function(fromIdx){
      var segs = this.segments;
      if(fromIdx >= segs.length) return null;
      var parts = [];
      var end = fromIdx;
      var len = 0;
      for(var i = fromIdx; i < segs.length; i++){
        var t = String(segs[i].text || '').trim();
        if(!t){ end = i + 1; continue; }
        var add = (parts.length ? 1 : 0) + t.length;
        var isHead = segs[i].kind === 'heading';
        if(parts.length && isHead) break;
        if(parts.length && (len + add) > BROWSER_CHUNK_MAX) break;
        parts.push(t);
        len += add;
        end = i + 1;
        if(isHead && parts.length === 1){
          if(t.length >= 80) break;
        }
      }
      if(!parts.length) return end > fromIdx ? this._buildBrowserChunk(end) : null;
      return {
        from: fromIdx,
        next: end,
        text: ttsNormalize(parts.join(' ')),
        highlightIdx: fromIdx
      };
    },
    _speakBrowserChunk: function(segIdx, myToken, resumeSame){
      var self = this;
      if(segIdx >= this.segments.length){ if(myToken===this._token) this._finish(); return; }
      var chunk = this._buildBrowserChunk(segIdx);
      if(!chunk || !chunk.text){ if(myToken===this._token) this._finish(); return; }
      var u = new SpeechSynthesisUtterance(TTSmask(chunk.text));
      u.lang = 'de-DE'; u.rate = this.rate; var v = this.pickVoice(); if(v) u.voice = v;
      u.onstart = function(){
        if(myToken!==self._token) return;
        self._setCurrent(chunk.highlightIdx);
        self._setProgress(self._segPlainStart(chunk.highlightIdx)/self._plainTotal());
        self._lastSpeakOk = Date.now();
      };
      u.onend = function(){
        if(myToken !== self._token) return;
        self._lastSpeakOk = Date.now();
        var next = chunk.next;
        var gapMs = pauseMsFor(next<self.segments.length?self.segments[next].kind:'para');
        if(gapMs <= 0){
          self._speakBrowserChunk(next, myToken, true);
        } else {
          self._timer = setTimeout(function(){
            if(myToken===self._token) self._speakBrowserChunk(next, myToken, true);
          }, gapMs);
        }
      };
      u.onerror = function(ev){
        if(myToken!==self._token) return;
        var err = ev && ev.error;
        if(err === 'interrupted' || err === 'canceled') return;
        var next = chunk.next;
        self._timer = setTimeout(function(){
          if(myToken===self._token) self._speakBrowserChunk(next, myToken, true);
        }, 60);
      };
      this.utter = u;
      /* cancel() nur beim harten Neustart — nicht zwischen Chunks (Klick/Stottern). */
      if(!resumeSame){
        try{
          if(speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
        }catch(e){}
      }
      try{ speechSynthesis.speak(u); }catch(e){}
      this.keepAlive();
    },
    _speakSeg: function(segIdx, myToken){
      this._speakBrowserChunk(segIdx, myToken, false);
    },`
);

mustReplace(
  'keepAlive',
  `    keepAlive: function(){
      this.stopKeep();
      var self = this;
      var lastOk = Date.now();
      this.keep = setInterval(function(){
        if(!self.playing || self.paused || self._mode !== 'browser') return;
        if(speechSynthesis.speaking || speechSynthesis.pending){ lastOk = Date.now(); return; }
        if(Date.now() - lastOk > 1200 && self.idx >= 0){
          self._speakSeg(self.idx, self._token);
          lastOk = Date.now();
        }
      }, 2500);
    },
    stopKeep: function(){ if(this.keep){ clearInterval(this.keep); this.keep=null; } },`,
  `    keepAlive: function(){
      /* Chrome stoppt SpeechSynthesis manchmal still — Recovery ohne pause/resume
         und ohne denselben Abschnitt von vorn zu wiederholen. */
      this.stopKeep();
      var self = this;
      this._lastSpeakOk = Date.now();
      this.keep = setInterval(function(){
        if(!self.playing || self.paused || self._mode !== 'browser') return;
        if(speechSynthesis.speaking || speechSynthesis.pending){
          self._lastSpeakOk = Date.now();
          return;
        }
        if(Date.now() - (self._lastSpeakOk || 0) < 2800) return;
        var idx = self.idx < 0 ? 0 : self.idx;
        if(idx >= self.segments.length - 1){ self._finish(); return; }
        self._lastSpeakOk = Date.now();
        self._speakBrowserChunk(idx + 1, self._token, false);
      }, 2000);
    },
    stopKeep: function(){ if(this.keep){ clearInterval(this.keep); this.keep=null; } },`
);

mustReplace(
  'fetchNormalize',
  `      var p = fetch('/api/tts', {method:'POST', credentials:'include', signal:ctrl.signal,
        headers:{'Content-Type':'application/json'}, body:JSON.stringify({text:this.blocks[bi].text})})`,
  `      var blockText = ttsNormalize(this.blocks[bi].text);
      var p = fetch('/api/tts', {method:'POST', credentials:'include', signal:ctrl.signal,
        headers:{'Content-Type':'application/json'}, body:JSON.stringify({text:blockText})})`
);

mustReplace(
  'lessonProbe',
  `      if(this.lessonId){
        fetch('/api/tts-lesson/' + encodeURIComponent(this.lessonId), {credentials:'include'})
          .then(function(r){ if(!r.ok) throw new Error('no_lesson'); return r.blob(); })
          .then(function(b){
            if(myToken !== self._token) return;
            var a = new Audio(URL.createObjectURL(b));
            a.playbackRate = self.rate; self.audio = a; self._mode = 'lesson';
            a.onended = function(){ if(myToken===self._token) self._finish(); };
            a.onerror = function(){ if(myToken===self._token) self._startVoice(myToken); };
            a.ontimeupdate = function(){
              if(myToken!==self._token || !a.duration) return;
              self._setProgress(a.currentTime / a.duration);
            };
            a.play().catch(function(){ if(myToken===self._token) self._startVoice(myToken); });
          })
          .catch(function(){ if(myToken===self._token) self._startVoice(myToken); });
        return;
      }`,
  `      if(this.lessonId){
        var ctrl = new AbortController();
        var tOut = setTimeout(function(){ try{ ctrl.abort(); }catch(e){} }, 1200);
        fetch('/api/tts-lesson/' + encodeURIComponent(this.lessonId), {credentials:'include', signal:ctrl.signal})
          .then(function(r){ clearTimeout(tOut); if(!r.ok) throw new Error('no_lesson'); return r.blob(); })
          .then(function(b){
            if(myToken !== self._token) return;
            var a = new Audio(URL.createObjectURL(b));
            a.playbackRate = self.rate; self.audio = a; self._mode = 'lesson';
            a.onended = function(){ if(myToken===self._token) self._finish(); };
            a.onerror = function(){ if(myToken===self._token) self._startVoice(myToken); };
            a.ontimeupdate = function(){
              if(myToken!==self._token || !a.duration) return;
              self._setProgress(a.currentTime / a.duration);
            };
            a.play().catch(function(){ if(myToken===self._token) self._startVoice(myToken); });
          })
          .catch(function(){ clearTimeout(tOut); if(myToken===self._token) self._startVoice(myToken); });
        return;
      }`
);

if (!h.includes('const MODULES=') || !h.includes('_speakBrowserChunk')) {
  console.error('ABORT after edit');
  process.exit(1);
}

fs.writeFileSync(p, h);

// SW-Cache bump, damit Clients nicht die alte app.html behalten
const sw = 'public/sw.js';
let swText = fs.readFileSync(sw, 'utf8');
const swBak = swText;
swText = swText.replace(
  /const CACHE = "vbvapp-v34-import-polish";/,
  'const CACHE = "vbvapp-v35-tts-fix";'
);
if (swText === swBak) {
  console.warn('WARN: SW cache string nicht gefunden');
} else {
  fs.writeFileSync(sw, swText);
  console.log('OK SW bump v35');
}

console.log('OK tts fix applied');
