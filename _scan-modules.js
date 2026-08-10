const fs = require("fs");
const h = fs.readFileSync("C:/Users/sr/vbv-dev/protected/app.html", "utf8");
console.log("MODULES", h.indexOf("const MODULES="));
console.log("THEMES", h.indexOf("const THEMES="));
for (const f of ["krankenzusatz", "leben", "nichtleben", "allfinanz", "allbranche"]) {
  const re = new RegExp('"fach":"' + f + '"', "g");
  console.log(f, (h.match(re) || []).length);
}
// Parse MODULES roughly
const start = h.indexOf("const MODULES=");
const end = h.indexOf("\ndocument.getElementById", start);
const chunk = h.slice(start, Math.min(start + 500, end > 0 ? end : start + 500));
console.log("head", chunk.slice(0, 300));

// Extract titles for non-KZ
const titleRe = /\{"id":"([^"]+)","title":"([^"]+)","bereich":"([^"]+)","fach":"(leben|nichtleben|allfinanz|allbranche)"/g;
let m, count = 0;
const byFach = {};
while ((m = titleRe.exec(h)) && count < 200) {
  byFach[m[4]] = byFach[m[4]] || [];
  byFach[m[4]].push({ id: m[1], title: m[2], bereich: m[3] });
  count++;
}
for (const f of Object.keys(byFach)) {
  console.log("\n==", f, byFach[f].length, "==");
  byFach[f].slice(0, 15).forEach((x, i) => console.log(i + 1, x.bereich, "|", x.title));
}
