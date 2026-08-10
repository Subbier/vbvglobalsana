const fs = require("fs");
const p = "protected/app.html";
let h = fs.readFileSync(p, "utf8");

const MARKER = "/* —— Footer —— */";
const CSS = `/* —— Reader: kein Abschneiden auf Mobile —— */
.reader{
  overflow:visible!important;
  max-width:100%!important;
  word-wrap:break-word;
  overflow-wrap:anywhere;
}
.reader .twrap{
  overflow-x:auto;
  -webkit-overflow-scrolling:touch;
  margin:14px 0;
  border-radius:14px;
  max-width:100%;
}
.reader table{
  width:100%!important;
  min-width:0!important;
  table-layout:auto;
}
.reader th,.reader td{
  white-space:normal!important;
  word-break:break-word;
  overflow-wrap:anywhere;
  vertical-align:top;
}
.reader .callout, .reader blockquote.callout{
  overflow:visible!important;
  white-space:normal!important;
  padding:14px 16px 14px 16px!important;
  max-width:100%;
}
.reader .callout:has(.co-i){
  padding-left:54px!important;
}
.reader .callout .co-k{display:block}
.reader figure.viz,.reader .vizbox{
  max-width:100%;
  overflow:visible!important;
}
.reader .vizbox svg{
  width:100%;
  height:auto;
  max-width:100%;
  display:block;
}
@media(max-width:640px){
  .reader{padding:16px 14px!important}
  .reader table{font-size:13px}
  .reader th,.reader td{padding:8px 9px}
  .reader .twrap table{min-width:0!important}
}
`;

if (!h.includes("Reader: kein Abschneiden")) {
  if (!h.includes(MARKER)) {
    console.error("MISS soft footer marker");
    process.exit(1);
  }
  h = h.replace(MARKER, CSS + "\n" + MARKER);
  console.log("OK css");
} else console.log("skip css");

// enhanceReader: ChatGPT-Callouts mit .callout/.co-k auch als Merke stylen + Icon
const oldEnh = `  Array.prototype.forEach.call(art.querySelectorAll('blockquote'),function(b){
    if(b.classList.contains('callout'))return;
    const txt=(b.textContent||'').trim();
    let cls='merke',ico='💡',kick='Merksatz';
    if(/^(Praxistipp|Tipp)/i.test(txt)){cls='tipp';ico='✅';kick='Praxistipp';}
    else if(/^(Zentral für die Prüfung|Prüfung|Achtung|Wichtig)/i.test(txt)){cls='exam';ico='🎯';kick='Prüfungsrelevant';}
    else if(/^Faustregel/i.test(txt)){kick='Faustregel';}
    const m=txt.match(/^(Merksatz|Merke|Praxistipp|Tipp|Faustregel|Zentral für die Prüfung|Achtung|Wichtig)\\s*:\\s*/i);
    if(m){const fc=b.firstChild;
      if(fc&&fc.nodeType===3){fc.nodeValue=fc.nodeValue.replace(/^\\s*(Merksatz|Merke|Praxistipp|Tipp|Faustregel|Zentral für die Prüfung|Achtung|Wichtig)\\s*:\\s*/i,'');}
      else if(fc&&fc.nodeType===1&&/^(STRONG|B|EM)$/.test(fc.nodeName)&&m[0].indexOf(fc.textContent.trim())===0){
        const nx=fc.nextSibling;fc.remove();
        if(nx&&nx.nodeType===3)nx.nodeValue=nx.nodeValue.replace(/^\\s*:?\\s*/,'');}}
    b.classList.add('callout',cls);
    const ki=document.createElement('span');ki.className='co-k';ki.textContent=kick;
    const ic=document.createElement('span');ic.className='co-i';ic.textContent=ico;
    b.insertBefore(ki,b.firstChild);b.insertBefore(ic,b.firstChild);
  });`;

const newEnh = `  Array.prototype.forEach.call(art.querySelectorAll('blockquote'),function(b){
    /* ChatGPT liefert oft schon class="callout" + .co-k — trotzdem Icon/Klasse nachziehen */
    if(b.classList.contains('callout')){
      if(!b.classList.contains('merke')&&!b.classList.contains('tipp')&&!b.classList.contains('exam')) b.classList.add('merke');
      if(!b.querySelector('.co-i')){
        var ic0=document.createElement('span');ic0.className='co-i';ic0.textContent='💡';
        b.insertBefore(ic0,b.firstChild);
      }
      return;
    }
    const txt=(b.textContent||'').trim();
    let cls='merke',ico='💡',kick='Merksatz';
    if(/^(Praxistipp|Tipp)/i.test(txt)){cls='tipp';ico='✅';kick='Praxistipp';}
    else if(/^(Zentral für die Prüfung|Prüfung|Achtung|Wichtig)/i.test(txt)){cls='exam';ico='🎯';kick='Prüfungsrelevant';}
    else if(/^Faustregel/i.test(txt)){kick='Faustregel';}
    const m=txt.match(/^(Merksatz|Merke|Praxistipp|Tipp|Faustregel|Zentral für die Prüfung|Achtung|Wichtig)\\s*:\\s*/i);
    if(m){const fc=b.firstChild;
      if(fc&&fc.nodeType===3){fc.nodeValue=fc.nodeValue.replace(/^\\s*(Merksatz|Merke|Praxistipp|Tipp|Faustregel|Zentral für die Prüfung|Achtung|Wichtig)\\s*:\\s*/i,'');}
      else if(fc&&fc.nodeType===1&&/^(STRONG|B|EM)$/.test(fc.nodeName)&&m[0].indexOf(fc.textContent.trim())===0){
        const nx=fc.nextSibling;fc.remove();
        if(nx&&nx.nodeType===3)nx.nodeValue=nx.nodeValue.replace(/^\\s*:?\\s*/,'');}}
    b.classList.add('callout',cls);
    const ki=document.createElement('span');ki.className='co-k';ki.textContent=kick;
    const ic=document.createElement('span');ic.className='co-i';ic.textContent=ico;
    b.insertBefore(ki,b.firstChild);b.insertBefore(ic,b.firstChild);
  });`;

if (!h.includes(oldEnh)) {
  // try looser: only the early-return line
  if (h.includes("if(b.classList.contains('callout'))return;")) {
    h = h.replace(
      "if(b.classList.contains('callout'))return;",
      `if(b.classList.contains('callout')){
      if(!b.classList.contains('merke')&&!b.classList.contains('tipp')&&!b.classList.contains('exam')) b.classList.add('merke');
      if(!b.querySelector('.co-i')){
        var ic0=document.createElement('span');ic0.className='co-i';ic0.textContent='💡';
        b.insertBefore(ic0,b.firstChild);
      }
      return;
    }`
    );
    console.log("OK enhanceReader early-return");
  } else {
    console.error("MISS enhanceReader");
    process.exit(1);
  }
} else {
  h = h.replace(oldEnh, newEnh);
  console.log("OK enhanceReader full");
}

// Fix module 18 SVG: labels that sit past the bar on narrow screens — move caption under bars in SVG
// Actually content is OK; CSS table fix is main. Optionally shorten min-width rule globally:
h = h.replace(
  ".reader .twrap table{margin:0;min-width:460px}",
  ".reader .twrap table{margin:0;min-width:0}"
);

let sw = fs.readFileSync("public/sw.js", "utf8");
sw = sw.replace(/const CACHE = "[^"]+"/, 'const CACHE = "vbvapp-v33-reader-clip"');
fs.writeFileSync("public/sw.js", sw);
fs.writeFileSync(p, h);
console.log("done");
