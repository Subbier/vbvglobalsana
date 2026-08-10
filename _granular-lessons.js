/**
 * Reformat/split NL+Leben bricks into KZ-style lessons; mirror Allfinanz.
 * Restores from .bak-granular if present is already transformed — caller restores first.
 */
const fs = require('fs');
const path = require('path');

const APP = path.join(__dirname, 'protected', 'app.html');
const BACKUP = path.join(__dirname, 'protected', 'app.html.bak-granular');
const RS_MD = 'G:/Geteilte Ablagen/AgenticIT/Kunden/VBV App/Rechtsschutzversicherung.md';

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function wordCount(s) {
  return (s || '').split(/\s+/).filter(Boolean).length;
}

function slugify(title) {
  return title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 50);
}

function parasFromHtml(html) {
  const matches = [...(html || '').matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)];
  if (matches.length) {
    return matches.map((m) =>
      m[1]
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/\s+/g, ' ')
        .trim()
    ).filter(Boolean);
  }
  // fallback: strip all tags
  const t = (html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return t.split(/\n{2,}/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

/** Headings only matched at paragraph START (longest first). */
const HEADINGS = [
  'Obligatorisch versicherte Ereignisse der Motorfahrzeughaftpflicht',
  'Wozu die Motorfahrzeughaftpflichtversicherung?',
  'Wozu die Motorfahrzeughaftpflichtversicherung',
  'Wozu eine Kaskoversicherung?',
  'Wozu eine Kaskoversicherung',
  'Wozu eine Rechtsschutzversicherung?',
  'Wozu eine Rechtsschutzversicherung',
  'Vollkasko- oder Teilkaskoversicherung?',
  'Vollkasko- oder Teilkaskoversicherung',
  'Versicherungspflichtige Person',
  'Nationaler Garantiefonds (NGF)',
  'Nationaler Garantiefonds',
  'Ausschlüsse bestimmter Sachschäden',
  'Versicherte Gefahren bei der Kaskoversicherung',
  'Berechtigte Haftpflichtansprüche',
  'Regress des Versicherungsunternehmens',
  'Rechtsverhältnisse bei der Motorfahrzeughaftpflicht',
  'Bonussystem für Kollisionsrisiko',
  'Gesetzliche Grundlagen',
  'Versicherte Gefahren',
  'Versicherte Ereignisse',
  'Versicherte Schäden',
  'Versicherte Personen',
  'Versicherte Sache',
  'Versicherungsleistung',
  'Versicherungsleistungen',
  'Sonderausstattungen',
  'Strolchenfahrten',
  'Örtliche Geltung',
  'Zeitliche Geltung',
  'Versicherungssumme',
  'Garantiesumme',
  'Ausschlüsse',
  'Selbstbehalt',
  'Kein Selbstbehalt',
  'Bonus-Malus-System',
  'Bonus-Malus',
  'Leistungsreduktion',
  'Zeitwertzusatz',
  'Totalschaden',
  'Teilschaden',
  'Folgekosten aus dem Eintritt einer versicherten Gefahr',
  'Folgekosten',
  'Vertragsprämie',
  'Fixprämie',
  'Prämie',
  'Zusammenfassung',
  'Feuerschäden',
  'Elementar- und Schneerutschschäden',
  'Diebstahl, Raub oder Entwendung zum Gebrauch',
  'Glasbruch',
  'Tierschäden',
  'Vandalismus',
  'Hilfeleistungen für Verunfallte',
  'Sachschäden bei Selbstunfall oder Kollision',
  'Parkschäden',
  'Vorgehen bei einem versicherten Rechtsproblem',
].sort((a, b) => b.length - a.length);

function matchHeading(para) {
  for (const h of HEADINGS) {
    if (para === h || para.startsWith(h + ' ') || para.startsWith(h + '?')) {
      // avoid mid-word; require boundary after heading
      const rest = para.slice(h.length).replace(/^\?\s*/, '').trim();
      return { heading: h.replace(/\?$/, ''), rest };
    }
  }
  // Also: "Beispiel …" / "Hinweis …" are not section heads
  return null;
}

function splitSections(paras, productTitle) {
  const sections = [];
  let cur = { title: 'Einstieg', paras: [] };
  for (let p of paras) {
    if (p === productTitle || p.toLowerCase() === productTitle.toLowerCase()) continue;
    const mh = matchHeading(p);
    if (mh) {
      if (cur.paras.length) sections.push(cur);
      cur = { title: mh.heading, paras: mh.rest ? [mh.rest] : [] };
    } else {
      cur.paras.push(p);
    }
  }
  if (cur.paras.length || !sections.length) sections.push(cur);
  return sections;
}

function motorfahrzeugTable(para) {
  if (!/Motorfahrzeuge\s+Keine Motorfahrzeuge/i.test(para) && !/Keine Motorfahrzeuge/.test(para)) return null;
  // extract pairs after header
  const pairs = [
    ['Auto (Personenwagen, Bus, Car, Liefer- und Lastwagen)', 'Velo, E-Bike'],
    ['Motorrad', 'Motorfahrrad (Mofa)'],
    ['Motorroller', 'Tretroller, E-Trottinett'],
    ['Elektro-, Solarmobil', 'Skate-, Rollerboard'],
    ['Motorschlitten', 'Rollschuhe, Inlineskates'],
    ['Strassenbaumaschine mit eigenem Antrieb', 'Tram, Eisenbahn'],
    ['Landwirtschaftliche Fahrzeuge', 'Flugzeug, Helikopter'],
    ['usw.', 'Schiff, Boot'],
  ];
  let html = '<table><tr><th>Motorfahrzeuge</th><th>Keine Motorfahrzeuge</th></tr>';
  for (const [a, b] of pairs) html += `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`;
  html += '</table>';
  // leading text before table
  const lead = para.split(/Motorfahrzeuge\s+Keine Motorfahrzeuge/i)[0]
    .replace(/Motorfahrzeuge gemäss SVG\s*/i, '')
    .trim();
  let out = '';
  if (lead) out += `<p>${esc(lead)}</p>`;
  out += html;
  return out;
}

function garantiesummeTable(para) {
  if (!/Personenwagen.*5 Mio/i.test(para) && !/5 Mio/.test(para)) return null;
  if (!/Busse/.test(para) && !/Nutzfahrzeuge/.test(para)) return null;
  return `<table><tr><th>Kategorie</th><th>Mindest-Garantiesumme</th></tr>
<tr><td>Personenwagen (bis 9 Plätze), Motorräder und Nutzfahrzeuge</td><td>CHF 5 Mio.</td></tr>
<tr><td>Nutzfahrzeuge mit gefährlicher Ladung</td><td>CHF 15 Mio.</td></tr>
<tr><td>Busse / Cars mit 10–50 Plätzen</td><td>CHF 10 Mio.</td></tr>
<tr><td>Busse / Cars mit über 50 Plätzen</td><td>CHF 20 Mio.</td></tr></table>`;
}

function zeitwertTable(para) {
  if (!/Im 1\. und 2\. Jahr/.test(para) && !/Betriebsjahr/.test(para)) return null;
  if (!/100/.test(para)) return null;
  return `<table><tr><th>Betriebsjahr</th><th>Versicherter Fahrzeugwert</th></tr>
<tr><td>1. und 2. Jahr</td><td>100%</td></tr>
<tr><td>3. Jahr</td><td>80–90%</td></tr>
<tr><td>4. Jahr</td><td>70–80%</td></tr>
<tr><td>5. Jahr</td><td>60–70%</td></tr>
<tr><td>6. Jahr</td><td>50–60%</td></tr>
<tr><td>7. Jahr</td><td>40–50%</td></tr>
<tr><td>ab 8. Jahr</td><td>Zeitwert (+ 30% des Zeitwerts)</td></tr></table>`;
}

function genericPairTable(para) {
  if (!/\S {2,}\S/.test(para)) return null;
  // whole para is pairs
  const cells = para.split(/ {2,}/).map((c) => c.trim()).filter(Boolean);
  if (cells.length < 4 || cells.length > 12 || cells.length % 2 !== 0) return null;
  // avoid normal sentences
  if (para.length > 400 && cells.some((c) => c.length > 80)) return null;
  let html = '<table><tr><th>' + esc(cells[0]) + '</th><th>' + esc(cells[1]) + '</th></tr>';
  for (let i = 2; i < cells.length; i += 2) {
    html += `<tr><td>${esc(cells[i])}</td><td>${esc(cells[i + 1] || '')}</td></tr>`;
  }
  html += '</table>';
  return html;
}

function formatPara(p) {
  const raw = p.trim();
  if (!raw) return '';

  const mf = motorfahrzeugTable(raw);
  if (mf) return mf;
  const gs = garantiesummeTable(raw);
  if (gs) {
    const lead = raw.split(/Kategorie\s+CHF/i)[0].trim();
    return (lead ? `<p>${esc(lead)}</p>` : '') + gs;
  }
  const zw = zeitwertTable(raw);
  if (zw) return zw;

  if (/^Beispiel\b/i.test(raw)) {
    const body = raw.replace(/^Beispiel[:\s]*/i, '').trim();
    return `<blockquote>Tipp: ${esc(body)}</blockquote>`;
  }
  if (/^Hinweis\b/i.test(raw)) {
    const body = raw.replace(/^Hinweis[:\s]*/i, '').trim();
    return `<blockquote>Merke: ${esc(body)}</blockquote>`;
  }

  const pair = genericPairTable(raw);
  if (pair) return pair;

  // list-like: sentences with "X: Y." patterns
  if ((raw.match(/:\s/g) || []).length >= 3 && raw.length < 900) {
    const items = raw.split(/(?<=\.)\s+(?=[A-ZÄÖÜ«])/).map((x) => x.trim()).filter(Boolean);
    if (items.length >= 3) {
      return '<ul>' + items.map((i) => `<li>${esc(i)}</li>`).join('') + '</ul>';
    }
  }

  return `<p>${esc(raw)}</p>`;
}

function makeWflip(q, a) {
  return `<div class="wflip"><div class="wfront"><p>${esc(q)}</p></div><div class="wback"><p>${esc(a)}</p></div></div>`;
}

function sectionsToHtml(lessonTitle, sections, productTitle) {
  let html = `<h1>${esc(lessonTitle)}</h1>`;
  let tipBody = null;
  let merkeBody = null;

  for (const sec of sections) {
    if (sec.title !== 'Einstieg') html += `<h3>${esc(sec.title)}</h3>`;
    for (const para of sec.paras) {
      html += formatPara(para);
      if (!tipBody && /^Beispiel\b/i.test(para)) tipBody = para.replace(/^Beispiel[:\s]*/i, '').trim().slice(0, 320);
      if (!merkeBody && /^Hinweis\b/i.test(para)) merkeBody = para.replace(/^Hinweis[:\s]*/i, '').trim().slice(0, 240);
    }
  }

  if (tipBody) {
    html += makeWflip(`Welches Praxisbeispiel passt zu «${productTitle}»?`, tipBody);
  } else if (merkeBody) {
    html += makeWflip(`Was ist bei «${productTitle}» besonders zu beachten?`, merkeBody);
  } else {
    html += makeWflip(
      `Was prüfst du zuerst bei «${productTitle}»?`,
      'Zweck, versicherter Gegenstand/Personen, Ausschlüsse und die AVB deines Unternehmens.'
    );
  }

  if (!/<blockquote>Merke:/.test(html)) {
    html += `<blockquote>Merke: Formulierungen und Zusatzdeckungen können je nach AVB abweichen – immer unternehmensspezifisch prüfen.</blockquote>`;
  }
  return html;
}

function groupSections(sections, n) {
  if (n <= 1) return [sections];
  const weights = sections.map((s) => Math.max(1, wordCount(s.paras.join(' '))));
  const total = weights.reduce((a, b) => a + b, 0);
  const target = total / n;
  const groups = [];
  let cur = [];
  let w = 0;
  for (let i = 0; i < sections.length; i++) {
    cur.push(sections[i]);
    w += weights[i];
    const remainingSections = sections.length - i - 1;
    const remainingGroups = n - groups.length - 1;
    if (groups.length < n - 1 && w >= target * 0.85 && remainingSections >= remainingGroups) {
      groups.push(cur);
      cur = [];
      w = 0;
    }
  }
  if (cur.length) groups.push(cur);
  while (groups.length > n) {
    const last = groups.pop();
    groups[groups.length - 1] = groups[groups.length - 1].concat(last);
  }
  while (groups.length < n && groups.some((g) => g.length > 1)) {
    // split largest
    let maxI = 0;
    for (let i = 1; i < groups.length; i++) if (groups[i].length > groups[maxI].length) maxI = i;
    const g = groups[maxI];
    if (g.length < 2) break;
    const mid = Math.ceil(g.length / 2);
    groups.splice(maxI, 1, g.slice(0, mid), g.slice(mid));
  }
  return groups;
}

const TITLE_MAP = {
  Einstieg: 'Einstieg',
  'Wozu die Motorfahrzeughaftpflichtversicherung': 'Obligatorium und Zweck',
  'Wozu eine Kaskoversicherung': 'Zweck und versicherte Sache',
  'Versicherte Sache': 'Versicherte Sache',
  'Versicherungspflichtige Person': 'Halter und versicherte Personen',
  'Versicherte Personen': 'Halter und versicherte Personen',
  Strolchenfahrten: 'Strolchenfahrten und Garantiefonds',
  'Nationaler Garantiefonds (NGF)': 'Strolchenfahrten und Garantiefonds',
  'Nationaler Garantiefonds': 'Strolchenfahrten und Garantiefonds',
  'Versicherte Ereignisse': 'Versicherte Ereignisse',
  'Obligatorisch versicherte Ereignisse der Motorfahrzeughaftpflicht': 'Versicherte Ereignisse',
  'Versicherte Schäden': 'Schäden und Garantiesumme',
  Garantiesumme: 'Schäden und Garantiesumme',
  Ausschlüsse: 'Ausschlüsse und örtliche Geltung',
  'Ausschlüsse bestimmter Sachschäden': 'Ausschlüsse und örtliche Geltung',
  'Örtliche Geltung': 'Ausschlüsse und örtliche Geltung',
  Versicherungsleistung: 'Leistung und Regress',
  'Berechtigte Haftpflichtansprüche': 'Leistung und Regress',
  'Regress des Versicherungsunternehmens': 'Leistung und Regress',
  Selbstbehalt: 'Selbstbehalt und Bonus-Malus',
  'Kein Selbstbehalt': 'Selbstbehalt und Bonus-Malus',
  'Bonus-Malus': 'Selbstbehalt und Bonus-Malus',
  'Bonus-Malus-System': 'Selbstbehalt und Bonus-Malus',
  Prämie: 'Prämie und Zusammenfassung',
  Zusammenfassung: 'Prämie und Zusammenfassung',
  'Gesetzliche Grundlagen': 'Prämie und Zusammenfassung',
  'Versicherte Gefahren': 'Versicherte Gefahren',
  'Versicherte Gefahren bei der Kaskoversicherung': 'Versicherte Gefahren',
  'Vollkasko- oder Teilkaskoversicherung': 'Teil- und Vollkasko',
  Totalschaden: 'Zeitwert und Leistungen',
  Teilschaden: 'Zeitwert und Leistungen',
  Zeitwertzusatz: 'Zeitwertzusatz',
  Folgekosten: 'Folgekosten und Selbstbehalt',
  Leistungsreduktion: 'Selbstbehalt und Leistungsreduktion',
  Sonderausstattungen: 'Versicherte Sache und Sonderausstattung',
};

function lessonTitle(product, idx, total, group) {
  if (total === 1) return product;
  const key = group[0]?.title || 'Einstieg';
  let part = TITLE_MAP[key] || key;
  if (part === 'Einstieg' && group[1]) part = TITLE_MAP[group[1].title] || group[1].title;
  // uniquify later
  return `${product} – ${part}`;
}

function targetN(words) {
  if (words < 50) return 0;
  if (words < 650) return 1;
  if (words < 1300) return 2;
  if (words < 2200) return 3;
  if (words < 3500) return 4;
  return 5;
}

const STUBS = {
  Insassenunfallversicherung: [
    {
      title: 'Insassenunfallversicherung – Zweck und Abgrenzung',
      html: `<h1>Insassenunfallversicherung – Zweck und Abgrenzung</h1><p>Die Insassenunfallversicherung ist eine freiwillige Personenversicherung. Sie leistet bei Unfällen mit dem versicherten Motorfahrzeug zusätzliche Kapital- oder Kostenleistungen an Insassen – unabhängig von der Haftungsfrage.</p><h3>Abgrenzung zur Haftpflicht</h3><table><tr><th>Deckung</th><th>Was sie leistet</th></tr><tr><td>Motorfahrzeughaftpflicht</td><td>Schäden an Dritten aus SVG-Haftung</td></tr><tr><td>Insassenunfall</td><td>Zusatzleistungen für Insassen (Invaliditäts-/Todesfallkapital, ggf. Heilungskosten)</td></tr><tr><td>UVG / KVG</td><td>Gesetzliche Grundleistungen – Insassenunfall kann ergänzen</td></tr></table><blockquote>Merke: Die Haftpflicht schützt Dritte; die Insassenunfallversicherung verbessert den Schutz der Personen im eigenen Fahrzeug.</blockquote><div class="wflip"><div class="wfront"><p>Wann ist eine Insassenunfallversicherung besonders sinnvoll?</p></div><div class="wback"><p>Bei häufigen Mitfahrern, gewünschtem Invaliditätskapital oder erkennbaren Lücken zur gesetzlichen Unfallversicherung – immer AVB prüfen.</p></div></div>`
    },
    {
      title: 'Insassenunfallversicherung – Leistungen und Beratung',
      html: `<h1>Insassenunfallversicherung – Leistungen und Beratung</h1><p>Leistungsumfang und versicherte Personen stehen in den AVB. Typisch sind Kapitalleistungen bei Tod oder Invalidität sowie je nach Produkt Taggeld oder Heilungskosten.</p><h3>Typische Bausteine</h3><ul><li>Todesfallkapital für begünstigte Personen</li><li>Invaliditätskapital nach medizinischem Invaliditätsgrad</li><li>Optional: Heilungskosten, Spitaltaggeld, Bergungskosten</li></ul><h3>Beratungspraxis</h3><table><tr><th>Kundensituation</th><th>Gesprächspunkt</th></tr><tr><td>Familie mit Kindern</td><td>Schutz der Mitfahrer, Kapitalhöhen</td></tr><tr><td>Fahrgemeinschaft</td><td>Häufige Mitfahrer, Abgrenzung UVG</td></tr><tr><td>Firmenwagen / Flotte</td><td>Ob Deckung bereits enthalten ist</td></tr></table><blockquote>Tipp: In der Offerte klar machen, ob die Insassenunfall-Deckung bewusst behalten oder gestrichen wird.</blockquote><div class="wflip"><div class="wfront"><p>Ersetzt die Insassenunfallversicherung die Motorfahrzeughaftpflicht?</p></div><div class="wback"><p>Nein. Die Haftpflicht bleibt obligatorisch. Insassenunfall ist freiwillig und ergänzt den Personenschutz.</p></div></div><blockquote>Merke: Doppelversicherungen und Ausschlüsse in den AVB immer prüfen.</blockquote>`
    }
  ],
  Fahrzeugassistanceversicherung: [
    {
      title: 'Fahrzeugassistance – Zweck und Abgrenzung zur Kasko',
      html: `<h1>Fahrzeugassistance – Zweck und Abgrenzung zur Kasko</h1><p>Die Fahrzeugassistance deckt mittelbare Folgekosten bei Panne, Unfall oder Diebstahl – etwa Pannenhilfe, Abschleppen, Ersatzfahrzeug, Übernachtung oder Rückreise. Die Kasko deckt in erster Linie den Sachschaden am Fahrzeug.</p><h3>Abgrenzung</h3><table><tr><th>Versicherung</th><th>Fokus</th></tr><tr><td>Kasko</td><td>Reparatur / Zeitwert bei versicherten Gefahren</td></tr><tr><td>Fahrzeugassistance</td><td>Organisation und Kosten rund um Panne und Weiterreise</td></tr><tr><td>Personenassistance (Reise)</td><td>Medizinische Hilfe und Rückführung von Personen</td></tr></table><blockquote>Merke: Begrenzte Bergungs-/Abschleppkosten können in der Kasko stecken – Hotel, Mietwagen und umfassende Pannenhilfe gehören typischerweise zur Assistance.</blockquote><div class="wflip"><div class="wfront"><p>Warum reicht Kasko allein oft nicht?</p></div><div class="wback"><p>Weil mittelbare Kosten (Ersatzfahrzeug, Hotel, Rückführung) bei Panne schnell entstehen und von der Kasko meist nicht oder nur beschränkt übernommen werden.</p></div></div>`
    },
    {
      title: 'Fahrzeugassistance – Leistungen und Beratung',
      html: `<h1>Fahrzeugassistance – Leistungen und Beratung</h1><p>Konkrete Leistungen stehen in den AVB. Häufig: Pannenhilfe, Abschleppen, Bergung, Mietwagen, Weiter-/Rückreise und Übernachtung für Insassen.</p><h3>Leistungsübersicht</h3><ul><li>Pannenhilfe und Abschleppen zur Werkstatt</li><li>Ersatzfahrzeug für eine begrenzte Dauer</li><li>Übernachtungs- und Verpflegungskosten</li><li>Rückführung von Fahrzeug und/oder Insassen</li></ul><h3>Beratung</h3><table><tr><th>Frage</th><th>Warum</th></tr><tr><td>Häufige Langstrecken / Ausland?</td><td>Höheres Assistance-Bedürfnis</td></tr><tr><td>Berufliche Abhängigkeit vom Auto?</td><td>Ersatzfahrzeug zentral</td></tr><tr><td>Bereits Reiseversicherung?</td><td>Doppelspurigkeiten vermeiden</td></tr></table><blockquote>Tipp: Viele Anbieter bündeln Fahrzeugassistance mit der Reiseversicherung.</blockquote><div class="wflip"><div class="wfront"><p>Was klärst du in den AVB zur Assistance?</p></div><div class="wback"><p>Höchstbeträge, geografische Geltung, Panne ohne Unfall, Ersatzfahrzeugdauer und Notrufprozess.</p></div></div><blockquote>Merke: Assistance ist Service plus Kostenübernahme – kenn den Assistanzenummer-Prozess deines Unternehmens.</blockquote>`
    }
  ]
};

function mdToLessons(md, productTitle, bereich, fach, thema, baseId) {
  // split on ## headings
  const clean = md
    .replace(/\r\n/g, '\n')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*/g, '')
    .replace(/\\-/g, '-');
  const chunks = clean.split(/\n##\s+/).slice(1);
  const sections = chunks.map((c) => {
    const lines = c.split('\n');
    const title = lines[0].replace(/#/g, '').trim();
    const body = lines.slice(1).join('\n').trim();
    const paras = body
      .split(/\n{2,}/)
      .map((p) => p.replace(/\n/g, ' ').replace(/\s+/g, ' ').trim())
      .filter((p) => p && !p.startsWith('#') && p.length > 5);
    return { title, paras };
  }).filter((s) => s.paras.length);

  const n = Math.min(5, Math.max(3, Math.ceil(wordCount(clean) / 900)));
  const groups = groupSections(sections, n);
  return groups.map((g, i) => {
    const title = `${productTitle} – ${(TITLE_MAP[g[0].title] || g[0].title).replace(/\[|\]/g, '')}`;
    return {
      id: i === 0 ? baseId : `${baseId}_${i + 1}`,
      title,
      bereich,
      fach,
      thema,
      html: sectionsToHtml(title, g, productTitle)
    };
  });
}

function expandModule(mod) {
  const paras = parasFromHtml(mod.html);
  const text = paras.join(' ');
  const words = wordCount(text);

  if (words < 50 && STUBS[mod.title]) {
    return STUBS[mod.title].map((L, i) => ({
      id: i === 0 ? mod.id : `${mod.id}_${i + 1}`,
      title: L.title,
      bereich: mod.bereich,
      fach: mod.fach,
      thema: mod.thema,
      html: L.html
    }));
  }

  // Rechtsschutz: prefer clean MD
  if (/Rechtsschutzversicherung/i.test(mod.title) && fs.existsSync(RS_MD)) {
    const md = fs.readFileSync(RS_MD, 'utf8');
    return mdToLessons(md, 'Rechtsschutzversicherung', mod.bereich, mod.fach, mod.thema, mod.id);
  }

  if (words < 50) {
    const html = `<h1>${esc(mod.title)}</h1><p>Erarbeite die Kernpunkte zu «${esc(mod.title)}» mit den AVB deines Unternehmens und den VBV-Mindmaps.</p><h3>Lernfokus</h3><ul><li>Zweck und versicherte Risiken</li><li>Abgrenzung zu verwandten Produkten</li><li>Typische Ausschlüsse und Beratungshinweise</li></ul><blockquote>Merke: Fehlt detaillierter Mediathek-Text, arbeite mit AVB und internen Schulungsunterlagen nach.</blockquote><div class="wflip"><div class="wfront"><p>Was ist der erste Schritt bei «${esc(mod.title)}»?</p></div><div class="wback"><p>Zweck, versicherte Personen/Sachen und die wichtigsten Ausschlüsse klären.</p></div></div>`;
    return [{ ...mod, html }];
  }

  let n = targetN(words);
  const sections = splitSections(paras, mod.title);
  let groups = groupSections(sections, n);

  // Ensure no group > ~1100 words — split further
  const finalGroups = [];
  for (const g of groups) {
    const w = wordCount(g.flatMap((s) => s.paras).join(' '));
    if (w > 1100 && g.length > 1) {
      const half = Math.ceil(g.length / 2);
      finalGroups.push(g.slice(0, half), g.slice(half));
    } else if (w > 1100 && g.length === 1 && g[0].paras.length > 4) {
      const p = g[0].paras;
      const mid = Math.ceil(p.length / 2);
      finalGroups.push([{ title: g[0].title, paras: p.slice(0, mid) }]);
      finalGroups.push([{ title: g[0].title + ' (Fortsetzung)', paras: p.slice(mid) }]);
    } else {
      finalGroups.push(g);
    }
  }

  const usedTitles = new Set();
  return finalGroups.map((g, i) => {
    let title = lessonTitle(mod.title, i, finalGroups.length, g);
    if (usedTitles.has(title)) title = `${mod.title} – Teil ${i + 1}`;
    usedTitles.add(title);
    return {
      id: i === 0 ? mod.id : `${mod.id}_${slugify(title)}_${i + 1}`,
      title,
      bereich: mod.bereich,
      fach: mod.fach,
      thema: mod.thema,
      html: sectionsToHtml(title, g, mod.title)
    };
  });
}

function extractArray(html, name) {
  const start = html.indexOf(`const ${name}=`);
  if (start < 0) throw new Error(name + ' not found');
  const bracket = html.indexOf('[', start);
  let depth = 0, end = -1;
  for (let i = bracket; i < html.length; i++) {
    if (html[i] === '[') depth++;
    else if (html[i] === ']') {
      depth--;
      if (depth === 0) { end = i + 1; break; }
    }
  }
  const literal = html.slice(bracket, end);
  // eslint-disable-next-line no-eval
  return { start, end, arr: eval(literal) };
}

function replaceConstArray(html, name, arr) {
  const start = html.indexOf(`const ${name}=`);
  const bracket = html.indexOf('[', start);
  let depth = 0, end = -1;
  for (let i = bracket; i < html.length; i++) {
    if (html[i] === '[') depth++;
    else if (html[i] === ']') {
      depth--;
      if (depth === 0) { end = i + 1; break; }
    }
  }
  let after = end;
  if (html[after] === ';') after++;
  return html.slice(0, start) + `const ${name}=` + JSON.stringify(arr) + ';' + html.slice(after);
}

function main() {
  if (!fs.existsSync(BACKUP)) {
    fs.copyFileSync(APP, BACKUP);
    console.log('Backup created');
  }
  let html = fs.readFileSync(APP, 'utf8');
  const modEx = extractArray(html, 'MODULES');
  const thEx = extractArray(html, 'THEMES');
  const MODULES = modEx.arr;
  const THEMES = thEx.arr;

  const kz = MODULES.filter((m) => m.fach === 'krankenzusatz');
  const nlOld = MODULES.filter((m) => m.fach === 'nichtleben');
  const lvOld = MODULES.filter((m) => m.fach === 'leben');
  const afOld = MODULES.filter((m) => m.fach === 'allfinanz');

  console.log('Before KZ/NL/LV/AF', kz.length, nlOld.length, lvOld.length, afOld.length);

  const nlNew = [];
  for (const m of nlOld) {
    const ex = expandModule(m);
    console.log('NL', wordCount(parasFromHtml(m.html).join(' ')), '->', ex.length, m.title);
    nlNew.push(...ex);
  }
  const lvNew = [];
  for (const m of lvOld) {
    const ex = expandModule(m);
    console.log('LV', wordCount(parasFromHtml(m.html).join(' ')), '->', ex.length, m.title);
    lvNew.push(...ex);
  }

  const mirror = (src) => ({
    id: src.id.replace(/^vbv_(nichtleben|leben)_/, 'vbv_allfinanz_'),
    title: src.title,
    bereich: src.bereich,
    fach: 'allfinanz',
    thema: src.thema,
    html: src.html
  });

  const afNew = [];
  const nlAreas = ['fahrzeug', 'haushalt', 'rechtsstreitigkeiten', 'reisen', 'wohneigentum', 'selbststaendigkeit', 'kmu'];
  const lvAreas = ['einkommenssicherung', 'pensionierung', 'erben_vererben', 'sparen', 'selbststaendigkeit', 'kmu'];
  for (const a of nlAreas) for (const m of nlNew.filter((x) => x.bereich === a)) afNew.push(mirror(m));
  for (const a of lvAreas) {
    for (const m of lvNew.filter((x) => x.bereich === a)) {
      if ((a === 'selbststaendigkeit' || a === 'kmu') && afNew.some((x) => x.title === m.title && x.bereich === a)) continue;
      afNew.push(mirror(m));
    }
  }
  for (const m of afOld.filter((x) => x.bereich === 'gesundheit')) {
    afNew.push(...expandModule({ ...m, fach: 'allfinanz' }));
  }

  const newModules = [...kz, ...nlNew, ...lvNew, ...afNew];

  function idxsFor(fach, bereich) {
    const out = [];
    newModules.forEach((m, i) => { if (m.fach === fach && m.bereich === bereich) out.push(i); });
    return out;
  }

  const newThemes = THEMES.map((t) => {
    if (t.fach === 'krankenzusatz') return { ...t }; // same indices at front
    return { ...t, idx: idxsFor(t.fach, t.bereich) };
  });

  html = replaceConstArray(html, 'MODULES', newModules);
  html = replaceConstArray(html, 'THEMES', newThemes);
  fs.writeFileSync(APP, html);
  console.log('Wrote modules', newModules.length);

  const check = extractArray(html, 'MODULES').arr;
  const th = extractArray(html, 'THEMES').arr;
  const fz = th.find((t) => t.fach === 'nichtleben' && t.bereich === 'fahrzeug');
  console.log('Fahrzeug:', fz.idx.map((i) => check[i].title));
  const sample = check[fz.idx[0]];
  console.log('Sample tables', (sample.html.match(/<table/g) || []).length, 'h3', (sample.html.match(/<h3/g) || []).length);
  console.log(sample.html.slice(0, 1200));
  const long = check.filter((m) => ['leben', 'nichtleben'].includes(m.fach) && wordCount(parasFromHtml(m.html).join(' ')) > 1100);
  console.log('Still >1100 words:', long.length);
  long.forEach((m) => console.log(' ', wordCount(parasFromHtml(m.html).join(' ')), m.title));
}

main();
