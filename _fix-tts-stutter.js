/**
 * TTS-Stottern beheben:
 * 1) keepAlive pause()/resume() alle 9s → hörbares Ruckeln entfernen
 * 2) Viele Mini-Utterances + cancel() dazwischen → zu größeren Chunks bündeln
 * 3) Künstliche Pausen zwischen Absätzen stark reduzieren
 */
const fs = require('fs');
const p = 'protected/app.html';
let h = fs.readFileSync(p, 'utf8');

const oldPause = `  function pauseMsFor(kind){
    if(kind === 'heading') return 420;
    if(kind === 'item') return 260;
    return 120;
  }`;

const newPause = `  function pauseMsFor(kind){
    /* Kurze Atempausen — grosse Gaps klingen wie Stottern. */
    if(kind === 'heading') return 180;
    if(kind === 'item') return 60;
    return 0;
  }
  var BROWSER_CHUNK_MAX = 2200; /* Chrome bricht lange Utterances ab; darunter flüssig */`;

if (!h.includes(oldPause)) {
  console.error('MISS pauseMsFor');
  process.exit(1);
}
h = h.replace(oldPause, newPause);

const oldBrowser = `    /* ---- Browser-Wiedergabe (segmentweise verkettet) ---- */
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
    },`;

const newBrowser = `    /* ---- Browser-Wiedergabe (gechunkte Utterances, ohne Stotter-Hacks) ---- */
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
          /* Überschrift allein nur wenn schon lang; sonst nächste Absätze anhängen. */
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
          self._speakBrowserChunk(next, myToken, false);
        } else {
          self._timer = setTimeout(function(){
            if(myToken===self._token) self._speakBrowserChunk(next, myToken, false);
          }, gapMs);
        }
      };
      u.onerror = function(ev){
        if(myToken!==self._token) return;
        /* interrupted/canceled sind normal bei Stopp — nicht weiterklicken. */
        var err = ev && ev.error;
        if(err === 'interrupted' || err === 'canceled') return;
        var next = chunk.next;
        self._timer = setTimeout(function(){
          if(myToken===self._token) self._speakBrowserChunk(next, myToken, false);
        }, 60);
      };
      this.utter = u;
      /* cancel() nur beim Neustart/Stopp — nicht zwischen Chunks (verursacht Klick/Stottern). */
      if(!resumeSame){
        try{
          if(speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
        }catch(e){}
      }
      try{ speechSynthesis.speak(u); }catch(e){}
      this.keepAlive();
    },
    _speakSeg: function(segIdx, myToken){
      /* Kompatibilität: ein Segment = ein Chunk-Start. */
      this._speakBrowserChunk(segIdx, myToken, false);
    },`;

if (!h.includes(oldBrowser)) {
  console.error('MISS browser block');
  process.exit(1);
}
h = h.replace(oldBrowser, newBrowser);

const oldKeep = `    keepAlive: function(){
      this.stopKeep();
      var self = this;
      this.keep = setInterval(function(){
        if(self.playing && self.supported && speechSynthesis.speaking){ speechSynthesis.pause(); speechSynthesis.resume(); }
      }, 9000);
    },
    stopKeep: function(){ if(this.keep){ clearInterval(this.keep); this.keep=null; } },`;

const newKeep = `    keepAlive: function(){
      /* Chrome stoppt SpeechSynthesis manchmal still — Recovery ohne pause/resume
         (pause+resume alle paar Sekunden war die Hauptursache fürs Stottern). */
      this.stopKeep();
      var self = this;
      this._lastSpeakOk = Date.now();
      this.keep = setInterval(function(){
        if(!self.playing || self.paused || self._mode !== 'browser') return;
        if(speechSynthesis.speaking || speechSynthesis.pending){
          self._lastSpeakOk = Date.now();
          return;
        }
        if(Date.now() - (self._lastSpeakOk || 0) < 2200) return;
        var idx = self.idx < 0 ? 0 : self.idx;
        if(idx >= self.segments.length) return;
        self._lastSpeakOk = Date.now();
        self._speakBrowserChunk(idx, self._token, false);
      }, 2000);
    },
    stopKeep: function(){ if(this.keep){ clearInterval(this.keep); this.keep=null; } },`;

if (!h.includes(oldKeep)) {
  console.error('MISS keepAlive');
  process.exit(1);
}
h = h.replace(oldKeep, newKeep);

/* Rate-Wechsel und Play nach Pause: _speakSeg bleibt alias; Pause-Resume ok. */

fs.writeFileSync(p, h);
console.log('OK tts stutter fix applied');
