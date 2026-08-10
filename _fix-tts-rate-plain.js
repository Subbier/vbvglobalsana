/** Tempo schlicht: 1 / 1.25 / 1.5, Standard 1×, ruhiges UI. */
const fs = require('fs');
const p = 'protected/app.html';
let h = fs.readFileSync(p, 'utf8');
if (!h.includes('const MODULES=')) { console.error('ABORT'); process.exit(1); }
fs.writeFileSync(p + '.bak-tts-plain-' + Date.now(), h);

function nl(s){ return h.includes('\r\n') ? s.replace(/\n/g, '\r\n') : s; }
function must(label, a, b){
  a = nl(a); b = nl(b);
  if (!h.includes(a)) { console.error('MISS', label); process.exit(1); }
  h = h.replace(a, b);
  console.log('OK', label);
}

must('rates',
`  // 1.15 ist die Voreinstellung: die vorproduzierte Stimme liest bewusst
  // ruhig, dieses Tempo trifft den Vortrag, den wir wollen. Der Browser haelt
  // beim Beschleunigen die Tonhoehe, es klingt also nicht gepresst.
  var RATES = [1, 1.15, 1.25];
  var RATE_STD = 1.15;`,
`  /* Schlicht: Normaltempo zuerst, dann zwei klare Stufen. */
  var RATES = [1, 1.25, 1.5];
  var RATE_STD = 1;`);

must('saved',
`  var savedRate = _store.get('ttsrate', RATE_STD);
  if(RATES.indexOf(savedRate) < 0) savedRate = RATE_STD;`,
`  var savedRate = _store.get('ttsrate', RATE_STD);
  if(RATES.indexOf(savedRate) < 0){
    /* Alte 1.15-Voreinstellung auf Normaltempo mappen. */
    savedRate = (savedRate === 1.15) ? 1 : RATE_STD;
  }`);

must('ttsBarLabel',
`    var seg = RATES.map(function(v){
      return '<button class="ttsrate-b' + (r===v?' active':'') + '" data-r="' + v + '" onclick="TTS.setRate(' + v + ')">' + (v===1?'1×':v+'×') + '</button>';
    }).join('');`,
`    var seg = RATES.map(function(v){
      var lab = (v === 1) ? '1' : String(v).replace('.', ',');
      return '<button class="ttsrate-b' + (r===v?' active':'') + '" data-r="' + v + '" title="Tempo ' + lab + '" onclick="TTS.setRate(' + v + ')">' + lab + '</button>';
    }).join('');`);

must('lessonRates',
`  const curRate=(typeof TTS!=='undefined' && TTS.rate!=null)?TTS.rate:1.15;
  const rateSeg=[1,1.15,1.25].map(function(v){
    return '<button type="button" class="ttsrate-b'+(curRate===v?' active':'')+'" data-r="'+v+'" title="Tempo '+v+'×" onclick="TTS.setRate('+v+')">'+(v===1?'1×':v+'×')+'</button>';
  }).join('');`,
`  const curRate=(typeof TTS!=='undefined' && TTS.rate!=null)?TTS.rate:1;
  const rateOpts=(typeof TTS!=='undefined' && TTS._rates)?TTS._rates:[1,1.25,1.5];
  const rateSeg=rateOpts.map(function(v){
    var lab=(v===1)?'1':String(v).replace('.',',');
    return '<button type="button" class="ttsrate-b'+(curRate===v?' active':'')+'" data-r="'+v+'" title="Tempo '+lab+'" onclick="TTS.setRate('+v+')">'+lab+'</button>';
  }).join('');`);

must('css',
`body.lesson-view .lesson-tts .tts-seg{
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
}`,
`body.lesson-view .lesson-tts .tts-seg{
  display:inline-flex!important;flex:none;align-items:center;gap:2px;
  margin-left:6px;padding:0;background:transparent;border:0;border-radius:0;
}
body.lesson-view .lesson-tts .ttsrate-b{
  background:transparent;border:0;border-radius:0;
  padding:4px 6px;cursor:pointer;font-size:12.5px;font-weight:600;
  color:var(--muted);line-height:1;font-family:inherit;min-width:1.6rem;
}
body.lesson-view .lesson-tts .ttsrate-b:hover{color:var(--ink)}
body.lesson-view .lesson-tts .ttsrate-b.active{
  background:transparent;color:var(--ink);border:0;
  font-weight:800;box-shadow:none;
}
@media(max-width:640px){
  body.lesson-view .lesson-tts .ttsrate-b{padding:4px 5px;font-size:12px}
}`);

/* RATES auch von aussen nutzbar */
must('exportRates',
`  window.TTS = TTS;`,
`  TTS._rates = RATES;
  window.TTS = TTS;`);

let sw = fs.readFileSync('public/sw.js', 'utf8');
sw = sw.replace(/const CACHE = "vbvapp-[^"]+";/, 'const CACHE = "vbvapp-v37-tts-rate-plain";');
fs.writeFileSync('public/sw.js', sw);

if (!h.includes('const MODULES=') || !h.includes('var RATES = [1, 1.25, 1.5]')) {
  console.error('ABORT verify');
  process.exit(1);
}
fs.writeFileSync(p, h);
console.log('OK');
