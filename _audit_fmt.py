# -*- coding: utf-8 -*-
"""Audit lesson HTML formatting by fach."""
import json, re
from pathlib import Path
from collections import Counter, defaultdict

html = Path(r"C:\Users\sr\vbv-dev\protected\app.html").read_text(encoding="utf-8")
m = re.search(r"const MODULES=(\[.*?\]);\s*\nconst ", html, re.S)
if not m:
    # try other pattern
    m = re.search(r"const MODULES=(\[.*?\]);\nconst NULLSERIEN", html, re.S)
mods = json.loads(m.group(1))

tags = ["h1","h2","h3","h4","p","ul","ol","li","table","callout","wflip","vizbox","merke","tipp","exam","Hinweis","hinweis"]

by = defaultdict(list)
for i, mod in enumerate(mods):
    by[mod.get("fach") or "?"].append((i, mod))

lines = []
for fach in sorted(by):
    items = by[fach]
    lines.append(f"\n=== {fach} ({len(items)} lessons) ===")
    c = Counter()
    samples = []
    for i, mod in items:
        h = mod.get("html") or ""
        for tag in ["h1","h2","h3","table","callout","wflip","vizbox","<ul","merke","tipp","exam"]:
            if tag.startswith("<"):
                c[tag] += h.count(tag)
            else:
                c[tag] += len(re.findall(rf"\b{tag}\b|class=\"[^\"]*{tag}", h, re.I))
        # count hint-like phrases
        for phrase in ["Hinweis", "Gut zu wissen", "Wichtig:", "Merke:", "Achtung"]:
            c["phrase:"+phrase] += h.count(phrase)
        # rough structure score
        has_h3 = "<h3" in h
        has_callout = "callout" in h
        has_table = "<table" in h
        has_wflip = "wflip" in h
        plainish = h.count("<p>") > 8 and not has_h3 and not has_callout
        if plainish or (fach != "krankenzusatz" and len(samples) < 2):
            samples.append((i, mod["title"], len(h), has_h3, has_callout, has_table, has_wflip, h[:400].replace("\n"," ")))
    lines.append("counts: " + ", ".join(f"{k}={v}" for k,v in c.most_common(25)))
    for s in samples[:3]:
        lines.append(f"  sample [{s[0]}] {s[1]} len={s[2]} h3={s[3]} callout={s[4]} table={s[5]} wflip={s[6]}")
        lines.append(f"    {s[7][:280]}")

# Compare one KZ short lesson vs one Leben
def dump(idx, name):
    mod = mods[idx]
    Path(rf"C:\Users\sr\vbv-dev\_sample_{name}.html").write_text(mod["html"], encoding="utf-8")
    return mod["title"], mod.get("fach"), len(mod["html"])

# pick good KZ with callout+h3
kz = next(i for i,m in enumerate(mods) if m.get("fach")=="krankenzusatz" and "callout" in m["html"] and "<h3" in m["html"])
leben = next((i for i,m in enumerate(mods) if m.get("fach")=="leben"), None)
nl = next((i for i,m in enumerate(mods) if m.get("fach")=="nichtleben"), None)
af = next((i for i,m in enumerate(mods) if m.get("fach")=="allfinanz"), None)
for idx, name in [(kz,"kz"), (leben,"leben"), (nl,"nl"), (af,"af")]:
    if idx is not None:
        title, fach, ln = dump(idx, name)
        lines.append(f"DUMP {name}: idx={idx} fach={fach} title={title} len={ln}")

Path(r"C:\Users\sr\vbv-dev\_audit_fmt.txt").write_text("\n".join(lines), encoding="utf-8")
print("wrote audit", len(mods), "modules")
