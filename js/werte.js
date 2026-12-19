// Bewertungswerte (ab Version 4.2): vier getrennte Sätze (Sport/PB × Sek I/Sek II).
// Reine Funktionen ohne Zugriff auf den App-Zustand – die Berechnung bekommt eine „wirksame“ Konfiguration,
// in der Texte und Kategorien aus den Fach-Einstellungen und alle Zahlen aus dem passenden Wertesatz stammen.

import { FREQ, FREQ_LABELS, GRADE_WORDS, defaultDeductions, defaultWerteSet, sportWerte, pbWerte, defaultMerkmale, defaultAssessAfb, ASSESS_LEVELS } from './defaults.js';

export const setId = (fach, stufe) => `${fach}-${stufe === 'sek2' ? 'sek2' : 'sek1'}`;
export const clone = x => JSON.parse(JSON.stringify(x));

const DEFAULT_ASSESS_PTS = { sg: 14, gut: 11, befr: 8, ausr: 5, mang: 2, ung: 0 };
export const AFB_OPTIONS = [['III', 'Beitrag AFB III'], ['II', 'Beitrag AFB II'], ['I', 'Beitrag AFB I'], ['', 'kein Beitrag']];
const AFB_RANK = { '': 0, I: 1, II: 2, III: 3 };
const num = (v, def) => (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : Number(def));
const isSev = v => v === 'leicht' || v === 'schwer';

// Abzugskategorien eines Fachs: [{ key, label, def }] (def = Vorgabe aus der Kategorie)
export function minusKeys(cfg, fach) {
  const out = [];
  for (const c of cfg.cats || []) {
    if (c.neutral || c.kind === 'notiz' || c.kind === 'base') continue;
    if (c.levels) {
      for (const l of c.levels) if (isSev(l.effect)) out.push({ key: `${c.id}:${l.id}`, label: l.label === c.label ? c.label : `${c.label} – ${l.label}`, def: l.effect });
    } else if (c.minus) out.push({ key: c.id, label: c.label, def: isSev(c.minus) ? c.minus : 'leicht' });
  }
  if (fach === 'sport' && cfg.unexcused) out.push({ key: 'unentschuldigt', label: cfg.unexcused.label, def: cfg.unexcused.effect || 'schwer' });
  if (fach === 'pb' && cfg.written && cfg.written.minus) out.push({ key: 'schriftlich', label: cfg.written.minus.label, def: cfg.written.minus.effect || 'leicht' });
  return out;
}

export const severityOf = (V, key, def) => (V && V.severity && isSev(V.severity[key]) ? V.severity[key] : def);

// Wirksame Konfiguration: Fach-Einstellungen (Texte, Kategorien) + Wertesatz + gemeinsame Werte (Schwellen, Notenschlüssel)
export function applyWerte(cfg, fach, V, shared) {
  V = V || defaultWerteSet(setId(fach, 'sek1'));
  const sev = (key, def) => severityOf(V, key, def);
  const out = { ...cfg, werte: V, deductions: V.deductions || defaultDeductions(), freq: shared.freq, keys: shared.keys };
  out.cats = (cfg.cats || []).map(c => {
    if (c.kind === 'base' && c.levels) return { ...c, levels: c.levels.map(l => ({ ...l, pts: num(V.levels && V.levels[l.id], l.pts) })) };
    if (c.kind === 'assess' && c.levels) return { ...c, levels: c.levels.map(l => ({ ...l, pts: num(V.assessPts && V.assessPts[l.id], DEFAULT_ASSESS_PTS[l.id]) })) };
    if (c.levels && c.levels.some(l => isSev(l.effect))) {
      return { ...c, levels: c.levels.map(l => (isSev(l.effect) ? { ...l, effect: sev(`${c.id}:${l.id}`, l.effect) } : l)) };
    }
    if (!c.levels && c.minus && !c.neutral) return { ...c, minus: sev(c.id, c.minus) };
    return c;
  });
  if (fach === 'sport') {
    const levelIds = (out.cats.find(c => c.id === 'einsatzstufe')?.levels || []).map(l => l.id);
    out.defaultLevel = levelIds.includes(V.defaultLevel) ? V.defaultLevel : cfg.defaultLevel;
    out.plusBonus = { ...cfg.plusBonus, ...(V.plusBonus || {}) };
    out.reasonPts = { ...(V.reasonPts || {}) };
    if (cfg.unexcused) out.unexcused = { ...cfg.unexcused, effect: sev('unentschuldigt', cfg.unexcused.effect) };
  } else {
    out.baseByFreq = { ...cfg.baseByFreq, ...(V.baseByFreq || {}) };
    out.quality = { ...cfg.quality, ...(V.quality || {}) };
    out.extraBonus = { ...cfg.extraBonus, ...(V.extraBonus || {}) };
    out.assessAfb = { ...defaultAssessAfb(), ...(V.assessAfb || {}) };
    out.merkmale = Array.isArray(V.merkmale) ? V.merkmale : defaultMerkmale();
    if (cfg.written) {
      out.written = {
        ...cfg.written,
        plusBonus: num(V.writtenPlus, cfg.written.plusBonus),
        minus: cfg.written.minus ? { ...cfg.written.minus, effect: sev('schriftlich', cfg.written.minus.effect) } : cfg.written.minus,
      };
    }
  }
  return out;
}

// Wertesatz aus einer älteren Fach-Konfiguration (Migration auf Datenformat 6)
export function werteFromConfig(fach, cfg, deductions, stufe) {
  const ded = clone(deductions || defaultDeductions());
  if (fach === 'sport') {
    const V = sportWerte();
    const levels = ((cfg && cfg.cats) || []).find(c => c.id === 'einsatzstufe')?.levels || [];
    for (const l of levels) if (Number.isFinite(Number(l.pts))) { V.levels[l.id] = Number(l.pts); V.reasonPts[l.id] = Number(l.pts); }
    if (cfg && cfg.defaultLevel) V.defaultLevel = cfg.defaultLevel;
    if (cfg && cfg.plusBonus) for (const k of FREQ) if (Number.isFinite(Number(cfg.plusBonus[k]))) V.plusBonus[k] = Number(cfg.plusBonus[k]);
    V.deductions = ded;
    return V;
  }
  const V = pbWerte(stufe);
  if (cfg) {
    // Sek II bekommt die neuen Grundwerte; alle übrigen Werte wie bisher
    if (stufe !== 'sek2' && cfg.baseByFreq) for (const k of Object.keys(V.baseByFreq)) if (Number.isFinite(Number(cfg.baseByFreq[k]))) V.baseByFreq[k] = Number(cfg.baseByFreq[k]);
    if (cfg.quality) for (const k of Object.keys(V.quality)) if (Number.isFinite(Number(cfg.quality[k]))) V.quality[k] = Number(cfg.quality[k]);
    if (cfg.extraBonus) for (const k of FREQ) if (Number.isFinite(Number(cfg.extraBonus[k]))) V.extraBonus[k] = Number(cfg.extraBonus[k]);
    if (cfg.written && Number.isFinite(Number(cfg.written.plusBonus))) V.writtenPlus = Number(cfg.written.plusBonus);
  }
  V.deductions = ded;
  return V;
}

// ---------- Felder (für Einstellungsseite, Prüfung und Änderungsverlauf) ----------
// { path: ['levels','sg'], label, min, max } · Gruppen mit Titel; „order“: Reihe muss absteigend/aufsteigend sein

const FREQ_KEYS = FREQ;
const SEV_LABEL = { leicht: 'leicht', schwer: 'schwer' };

export function werteGroups(fach, cfg) {
  const groups = [];
  if (fach === 'sport') {
    const levels = (cfg.cats.find(c => c.id === 'einsatzstufe') || { levels: [] }).levels;
    groups.push({ id: 'levels', title: 'Einsatzstufen (Notenpunkte)', order: 'desc', orderText: 'von „sehr gut“ nach „ungenügend“ absteigend',
      fields: levels.map(l => ({ path: ['levels', l.id], label: l.label, min: 0, max: 15 })) });
    groups.push({ id: 'defaultLevel', title: 'Standardstufe (Stunde ohne Einsatz-Eintrag)', select: { path: ['defaultLevel'], options: levels.map(l => [l.id, l.label]) } });
    groups.push({ id: 'reasonPts', title: 'Punktwerte der Textbaustein-Stufen („Stunde einschätzen“)', order: 'desc', orderText: 'von „sehr gut“ nach „ungenügend“ absteigend',
      fields: levels.map(l => ({ path: ['reasonPts', l.id], label: `Bausteine „${l.label}“`, min: 0, max: 15 })) });
    groups.push({ id: 'plusBonus', title: 'Zuschläge für Plus-Einträge (Stunden mit mindestens einem Plus)', order: 'asc', orderText: 'durchgehend ≥ regelmäßig ≥ häufig ≥ mehrfach ≥ vereinzelt',
      fields: FREQ_KEYS.map(k => ({ path: ['plusBonus', k], label: FREQ_LABELS[k], min: 0, max: 15 })) });
  } else {
    groups.push({ id: 'baseByFreq', title: 'Grundwert aus der Beteiligung (Stunden mit mindestens einem Beitrag)', order: 'asc', orderText: 'durchgehend ≥ regelmäßig ≥ häufig ≥ mehrfach ≥ vereinzelt ≥ keine',
      fields: ['keine', ...FREQ_KEYS].map(k => ({ path: ['baseByFreq', k], label: k === 'keine' ? 'keine' : FREQ_LABELS[k], min: 0, max: 15 })) });
    groups.push({ id: 'quality', title: 'Zuschläge Qualität (AFB II/III)', order: 'asc', orderText: 'häufig AFB III ≥ häufig AFB II/III ≥ mehrfach AFB II/III',
      fields: [
        { path: ['quality', 'mehrfach'], label: 'mehrfach AFB II/III', min: 0, max: 15 },
        { path: ['quality', 'haeufigII'], label: 'häufig (oder öfter) AFB II/III', min: 0, max: 15 },
        { path: ['quality', 'haeufigIII'], label: 'häufig AFB III (statt, nicht zusätzlich)', min: 0, max: 15 },
      ] });
    groups.push({ id: 'extraBonus', title: 'Weitere Zuschläge (Respekt und Fairness + / Kommunikation und Zusammenarbeit +)', order: 'asc', orderText: 'durchgehend ≥ regelmäßig ≥ häufig ≥ mehrfach ≥ vereinzelt',
      fields: FREQ_KEYS.map(k => ({ path: ['extraBonus', k], label: FREQ_LABELS[k], min: 0, max: 15 })) });
    groups.push({ id: 'writtenPlus', title: 'Zuschlag schriftliche Aufgaben (überwiegend „+“)', fields: [{ path: ['writtenPlus'], label: 'Zuschlag', min: 0, max: 15 }] });
    groups.push({ id: 'assessPts', title: 'Stunde einschätzen: Punktwerte der Stufen (Durchschnitt der Merkmale)', order: 'desc', orderText: 'von „sehr gut“ nach „ungenügend“ absteigend',
      fields: ASSESS_LEVELS.map(l => ({ path: ['assessPts', l.id], label: l.label, min: 0, max: 15 })) });
    groups.push({ id: 'assessAfb', title: 'Stunde einschätzen: Stufe zählt als', afb: ASSESS_LEVELS });
    groups.push({ id: 'merkmale', title: 'Stunde einschätzen: Merkmale', merkmale: true, linkOptions: linkOptions(cfg) });
  }
  for (const sev of ['leicht', 'schwer']) {
    groups.push({ id: `ded-${sev}`, title: `Abzüge ${sev} je Häufigkeit`, order: 'descNeg', orderText: 'je häufiger, desto größer der Abzug (vereinzelt ≥ mehrfach ≥ … ≥ durchgehend)',
      fields: FREQ_KEYS.map(k => ({ path: ['deductions', sev, k], label: FREQ_LABELS[k], min: -15, max: 0 })) });
  }
  groups.push({ id: 'severity', title: 'Zuordnung der Kategorien zu leicht / schwer', severity: minusKeys(cfg, fach) });
  return groups;
}

export const sharedGroups = () => [
  { id: 'freq', title: 'Häufigkeitsschwellen (Obergrenzen in % der gewerteten Stunden; darüber: durchgehend)', order: 'asc', orderText: 'vereinzelt < mehrfach < häufig < regelmäßig',
    fields: ['vereinzelt', 'mehrfach', 'haeufig', 'regelmaessig'].map(k => ({ path: ['freq', k], label: `${FREQ_LABELS[k]} bis %`, min: 0, max: 100 })) },
  { id: 'keys', title: 'Notenschlüssel Sek I (Note ab … Notenpunkten; darunter Note 6)', order: 'desc', orderText: 'Note 1 > Note 2 > … > Note 5',
    fields: [1, 2, 3, 4, 5].map(n => ({ path: ['keys', n], label: `Note ${n} (${GRADE_WORDS[n]}) ab`, min: 0, max: 15 })) },
];

// Lesen/Schreiben über Pfade; der Notenschlüssel liegt als Liste { grade, min } vor
export function getPath(obj, path) {
  if (path[0] === 'keys') return Number(((obj.keys && obj.keys.sek1) || []).find(k => k.grade === path[1])?.min);
  let x = obj;
  for (const p of path) x = x == null ? undefined : x[p];
  return x;
}
export function setPath(obj, path, value) {
  if (path[0] === 'keys') {
    const k = obj.keys.sek1.find(x => x.grade === path[1]);
    if (k) k.min = value; else obj.keys.sek1.push({ grade: path[1], min: value });
    return;
  }
  let x = obj;
  for (const p of path.slice(0, -1)) { if (x[p] == null || typeof x[p] !== 'object') x[p] = {}; x = x[p]; }
  x[path[path.length - 1]] = value;
}

// Verknüpfbare Kategorien (PB): [Wert, Bezeichnung]; Wert z. B. 'stoerung|-1' oder 'kommunikation|1'
export function linkOptions(cfg) {
  const out = [['', '– keine –']];
  for (const c of cfg.cats || []) {
    if (c.neutral || c.kind || c.levels) continue;
    if (c.plus) out.push([`${c.id}|1`, `${c.label} +`]);
    if (c.minus) out.push([`${c.id}|-1`, `${c.label}${c.plus ? ' −' : ''} (Abzug)`]);
  }
  return out;
}
export const linkKey = l => (l && l.cat ? `${l.cat}|${l.sign > 0 ? 1 : -1}` : '');
export const linkFromKey = k => { if (!k) return null; const [cat, s] = k.split('|'); return { cat, sign: Number(s) > 0 ? 1 : -1 }; };
const linkLabel = (gr, l) => (gr.linkOptions.find(o => o[0] === linkKey(l)) || ['', linkKey(l) || '– keine –'])[1];
const levelLabel = id => (ASSESS_LEVELS.find(l => l.id === id) || { label: id }).label;
export const afbLabel = v => (AFB_OPTIONS.find(o => o[0] === (v || '')) || ['', v])[1];

// Prüfung: Reihen müssen geordnet sein. Ergebnis: Liste von Warnungen (leer = in Ordnung)
export function validateGroups(groups, obj) {
  const warn = [];
  for (const gr of groups) {
    if (gr.afb) {
      const ranks = gr.afb.map(l => AFB_RANK[(obj.assessAfb || {})[l.id] || ''] || 0);
      if (ranks.some((r, i) => i && r > ranks[i - 1])) warn.push(`${gr.title}: Eine schlechtere Stufe zählt höher als eine bessere.`);
    }
    if (gr.merkmale) {
      const list = Array.isArray(obj.merkmale) ? obj.merkmale : [];
      if (list.some(m => !String(m.text || '').trim())) warn.push(`${gr.title}: Ein Merkmal hat keinen Text.`);
    }
    if (!gr.fields) continue;
    for (const f of gr.fields) {
      const v = Number(getPath(obj, f.path));
      if (!Number.isFinite(v)) warn.push(`${gr.title}: „${f.label}“ fehlt.`);
      else if (v < f.min || v > f.max) warn.push(`${gr.title}: „${f.label}“ muss zwischen ${f.min} und ${f.max} liegen.`);
    }
    if (!gr.order) continue;
    const vals = gr.fields.map(f => Number(getPath(obj, f.path)));
    let bad = false;
    for (let i = 1; i < vals.length; i++) {
      if (gr.order === 'asc' && vals[i] < vals[i - 1]) bad = true;
      if (gr.order === 'desc' && vals[i] > vals[i - 1]) bad = true;
      if (gr.order === 'descNeg' && vals[i] > vals[i - 1]) bad = true;
    }
    if (gr.id === 'freq' || gr.id === 'keys') for (let i = 1; i < vals.length; i++) if (vals[i] === vals[i - 1]) bad = true;
    if (bad) warn.push(`${gr.title}: Die Werte sind nicht geordnet (${gr.orderText}).`);
  }
  return warn;
}

// Unterschiede für Vorschau und Änderungsverlauf: [{ label, from, to }]
export function diffGroups(groups, oldObj, newObj) {
  const out = [];
  for (const gr of groups) {
    for (const f of gr.fields || []) {
      const a = getPath(oldObj, f.path), b = getPath(newObj, f.path);
      if (Number(a) !== Number(b)) out.push({ label: `${gr.title.replace(/ \(.*\)$/, '')}: ${f.label}`, from: a, to: b });
    }
    if (gr.select) {
      const a = getPath(oldObj, gr.select.path), b = getPath(newObj, gr.select.path);
      const name = id => (gr.select.options.find(o => o[0] === id) || [id, id])[1];
      if (a !== b) out.push({ label: gr.title.replace(/ \(.*\)$/, ''), from: name(a), to: name(b) });
    }
    if (gr.afb) {
      for (const l of gr.afb) {
        const a = (oldObj.assessAfb || {})[l.id] || '', b = (newObj.assessAfb || {})[l.id] || '';
        if (a !== b) out.push({ label: `Einschätzung „${l.label}“ zählt als`, from: afbLabel(a), to: afbLabel(b) });
      }
    }
    if (gr.merkmale) {
      const A = Array.isArray(oldObj.merkmale) ? oldObj.merkmale : [], B = Array.isArray(newObj.merkmale) ? newObj.merkmale : [];
      for (const m of B) {
        const o = A.find(x => x.id === m.id);
        if (!o) { out.push({ label: 'Merkmal neu', from: '–', to: `${m.text} (${levelLabel(m.level)})` }); continue; }
        if (o.text !== m.text) out.push({ label: 'Merkmal Text', from: o.text, to: m.text });
        if (o.level !== m.level) out.push({ label: `Merkmal „${m.text}“: Stufe`, from: levelLabel(o.level), to: levelLabel(m.level) });
        if (linkKey(o.link) !== linkKey(m.link)) out.push({ label: `Merkmal „${m.text}“: verknüpft`, from: linkLabel(gr, o.link), to: linkLabel(gr, m.link) });
        if ((o.fb || '') !== (m.fb || '')) out.push({ label: `Merkmal „${m.text}“: Feedback-Satz`, from: o.fb || '–', to: m.fb || '–' });
        if ((o.tone || '') !== (m.tone || '')) out.push({ label: `Merkmal „${m.text}“: im Feedback unter`, from: o.tone || '–', to: m.tone || '–' });
      }
      for (const o of A) if (!B.some(m => m.id === o.id)) out.push({ label: 'Merkmal entfernt', from: o.text, to: '–' });
    }
    if (gr.severity) {
      for (const k of gr.severity) {
        const a = severityOf(oldObj, k.key, k.def), b = severityOf(newObj, k.key, k.def);
        if (a !== b) out.push({ label: `Zuordnung: ${k.label}`, from: SEV_LABEL[a], to: SEV_LABEL[b] });
      }
    }
  }
  return out;
}

// Gerundete Beispielrechnung (ab ,5 auf, 0–15)
const round = raw => Math.min(15, Math.max(0, Math.floor(raw + 0.5 + 1e-9)));

// Beispielrechnungen für die Vorschau: [{ text, value }]
export function examples(fach, cfg, V) {
  const d = V.deductions || defaultDeductions();
  if (fach === 'sport') {
    const levels = (cfg.cats.find(c => c.id === 'einsatzstufe') || { levels: [] }).levels;
    const defL = levels.find(l => l.id === V.defaultLevel) || levels[0];
    const base = num(V.levels[defL.id], defL.pts);
    return [
      { text: `Alle Stunden Standard (${defL.label}), keine Abzüge`, value: round(base) },
      { text: 'Alle Stunden Standard, mehrfach Plus-Einträge', value: round(base + num(V.plusBonus.mehrfach, 0)) },
      { text: 'Alle Stunden Standard, mehrfach leichte Abzüge', value: round(base + num(d.leicht.mehrfach, 0)) },
    ];
  }
  const b = V.baseByFreq, q = V.quality;
  return [
    { text: 'Keine Beiträge, keine Abzüge', value: round(num(b.keine, 0)) },
    { text: 'In jeder Stunde ein Beitrag, keine Abzüge', value: round(num(b.durchgehend, 0)) },
    { text: 'In jeder Stunde ein Beitrag, dazu mehrfach AFB II', value: round(num(b.durchgehend, 0) + num(q.mehrfach, 0)) },
    { text: 'Dazu mehrfach leichte Abzüge (z. B. Störungen)', value: round(num(b.durchgehend, 0) + num(q.mehrfach, 0) + num(d.leicht.mehrfach, 0)) },
    ...['gut', 'befr'].map(lv => {
      const afb = { ...defaultAssessAfb(), ...(V.assessAfb || {}) }[lv];
      const base = num(afb ? b.durchgehend : b.keine, 0);
      const qual = afb === 'III' ? num(q.haeufigIII, 0) : afb === 'II' ? num(q.haeufigII, 0) : 0;
      return { text: `Jede Stunde Einschätzung „${lv === 'gut' ? 'gut' : 'befriedigend'}“, sonst nichts`, value: round(base + qual) };
    }),
  ];
}
