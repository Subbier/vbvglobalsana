/** Tempo-Regler wieder in die Lektions-Toolbar einbauen. */
const fs = require('fs');
const p = 'protected/app.html';
let h = fs.readFileSync(p, 'utf8');
if (!h.includes('const MODULES=')) {
  console.error('ABORT MODULES');
  process.exit(1);
}
const bak = p + '.bak-tts-rate-' + Date.now();
fs.writeFileSync(bak, h);
console.log('Backup', bak);

function nl(s) {
  return h.includes('\r\n') ? s.replace(/\n/g, '\r\n') : s;
}
function mustReplace(label, a, b) {
  a = nl(a); b = nl(b);
  if (!h.includes(a)) {
    console.error('MISS', label);
    process.exit(1);
  }
  h = h.replace(a, b);
  console.log('OK', label);
}

mustReplace(
  'css',
  `.lesson-tts{gap:4px!important}
.lesson-tts .tts-ctl{
  width:42px!important;height:42px!important;border:0!important;
  border-radius:14px!important;background:var(--panel)!important;color:var(--ink)!important;
}
.lesson-tts .tts-ctl.on{
  background:var(--lime)!important;color:var(--lime-ink)!important;
}
.lesson-tts .tts-ctl:disabled{opacity:.3}`,
  `.lesson-tts{gap:4px!important;flex-wrap:wrap}
.lesson-tts .tts-ctl{
  width:42px!important;height:42px!important;border:0!important;
  border-radius:14px!important;background:var(--panel)!important;color:var(--ink)!important;
}
.lesson-tts .tts-ctl.on{
  background:var(--lime)!important;color:var(--lime-ink)!important;
}
.lesson-tts .tts-ctl:disabled{opacity:.3}
/* Tempo immer sichtbar — auch mobil (alte Media-Queries blenden .tts-seg aus) */
body.lesson-view .lesson-tts .tts-seg{
  display:inline-flex!important;flex:none;align-items:center;gap:1px;
  margin-left:4px;padding:2px;background:var(--panel);border:1px solid var(--line);
  border-radius:12px;
}
body.lesson-view .lesson-tts .ttsrate-b{
  background:transparent;border:0;border-radius:10px;
  padding:6px 9px;cursor:pointer;font-size:12px;font-weight:700;
  color:var(--muted);line-height:1;font-family:inherit;
}
body.lesson-view .lesson-tts .ttsrate-b:hover{color:var(--ink)}
body.lesson-view .lesson-tts .ttsrate-b.active{
  background:var(--card);color:var(--ink);border:1px solid var(--line);
}
@media(max-width:640px){
  body.lesson-view .lesson-tts .ttsrate-b{padding:5px 7px;font-size:11.5px}
}`
);

mustReplace(
  'render',
  `  const mapTxt=lessonMapText(i, mLesson+1, n);
  const coachBtn=coachOn('master')?'<button type="button" class="lesson-ico coachb" onclick="AI.openLesson()" title="Coach">Coach</button>':'';
  view.innerHTML=\`<div class="lesson-top">
   <div class="lesson-tts" role="group" aria-label="Vorlesen">
     <button type="button" id="ttsPlay" class="tts-ctl" title="Play" aria-label="Play" onclick="TTS.play()"><svg viewBox="0 0 24 24"><path d="M8 5.2v13.6L19 12z"/></svg></button>
     <button type="button" id="ttsPause" class="tts-ctl" title="Pause" aria-label="Pause" onclick="TTS.pause()"><svg viewBox="0 0 24 24"><rect x="6.2" y="5" width="4.4" height="14" rx="1.8"/><rect x="13.4" y="5" width="4.4" height="14" rx="1.8"/></svg></button>
     <button type="button" id="ttsStop" class="tts-ctl" title="Stop" aria-label="Stop" onclick="TTS.stop()"><svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2.4"/></svg></button>
     <span class="lesson-audio" id="ttsAudioHint" aria-live="polite"><span id="ttsDur">0:00</span></span>
   </div>`,
  `  const mapTxt=lessonMapText(i, mLesson+1, n);
  const coachBtn=coachOn('master')?'<button type="button" class="lesson-ico coachb" onclick="AI.openLesson()" title="Coach">Coach</button>':'';
  const curRate=(typeof TTS!=='undefined' && TTS.rate!=null)?TTS.rate:1.15;
  const rateSeg=[1,1.15,1.25].map(function(v){
    return '<button type="button" class="ttsrate-b'+(curRate===v?' active':'')+'" data-r="'+v+'" title="Tempo '+v+'×" onclick="TTS.setRate('+v+')">'+(v===1?'1×':v+'×')+'</button>';
  }).join('');
  view.innerHTML=\`<div class="lesson-top">
   <div class="lesson-tts" role="group" aria-label="Vorlesen">
     <button type="button" id="ttsPlay" class="tts-ctl" title="Play" aria-label="Play" onclick="TTS.play()"><svg viewBox="0 0 24 24"><path d="M8 5.2v13.6L19 12z"/></svg></button>
     <button type="button" id="ttsPause" class="tts-ctl" title="Pause" aria-label="Pause" onclick="TTS.pause()"><svg viewBox="0 0 24 24"><rect x="6.2" y="5" width="4.4" height="14" rx="1.8"/><rect x="13.4" y="5" width="4.4" height="14" rx="1.8"/></svg></button>
     <button type="button" id="ttsStop" class="tts-ctl" title="Stop" aria-label="Stop" onclick="TTS.stop()"><svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2.4"/></svg></button>
     <span class="lesson-audio" id="ttsAudioHint" aria-live="polite"><span id="ttsDur">0:00</span></span>
     <div class="tts-seg" role="group" aria-label="Tempo">\${rateSeg}</div>
   </div>`
);

// SW bump
const sw = 'public/sw.js';
let swt = fs.readFileSync(sw, 'utf8');
const prev = swt;
swt = swt.replace(/const CACHE = "vbvapp-v35-tts-fix";/, 'const CACHE = "vbvapp-v36-tts-rate";');
if (swt === prev) {
  swt = swt.replace(/const CACHE = "vbvapp-[^"]+";/, 'const CACHE = "vbvapp-v36-tts-rate";');
}
fs.writeFileSync(sw, swt);
console.log('OK SW', /vbvapp-v36-tts-rate/.test(swt));

if (!h.includes('const MODULES=') || !h.includes('aria-label="Tempo"')) {
  console.error('ABORT verify');
  process.exit(1);
}
fs.writeFileSync(p, h);
console.log('OK applied');
