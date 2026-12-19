// Bewertungsmodell: Häufigkeiten und Notenpunkte
// Ergebnis = Grundwert + Zuschläge − Abzüge, gerundet (ab ,5 auf), begrenzt auf 0–15 Notenpunkte.
// Alles wird bei jeder Berechnung aus den gespeicherten Einträgen (per ID) und den aktuellen Einstellungen ermittelt.

import { S, subjCfg, isSek2 } from './model.js';
import { today, fmtNum } from './util.js';
import { FREQ } from './defaults.js';

export const catOf = (cfg, id) => cfg.cats.find(c => c.id === id);
export const inRange = (date, p) => !!p && date >= p.start && date <= p.end;
export const levelOf = (cfg, e) => {
  const c = catOf(cfg, e.cat);
  return c && c.levels ? c.levels.find(x => x.id === e.level) || null : null;
};

// ---------- Häufigkeit ----------

// Anteil der Stunden mit dem Ereignis; genau eine Stunde gilt immer als „vereinzelt“
export function freqOf(count, total, f = S.data.settings.freq) {
  if (!count || !total) return null;
  if (count === 1) return 'vereinzelt';
  const share = (count / total) * 100;
  if (share <= f.vereinzelt) return 'vereinzelt';
  if (share <= f.mehrfach) return 'mehrfach';
  if (share <= f.haeufig) return 'haeufig';
  if (share <= f.regelmaessig) return 'regelmaessig';
  return 'durchgehend';
}
export const freqAtLeast = (f, min) => !!f && FREQ.indexOf(f) >= FREQ.indexOf(min);
export const nextFreq = f => (f ? FREQ[FREQ.indexOf(f) + 1] || null : 'vereinzelt');
export const prevFreq = f => (f ? FREQ[FREQ.indexOf(f) - 1] || null : null);

// ---------- Einträge ----------

// Wirkung eines Eintrags: { type: 'base' | 'plus' | 'beitrag' | 'leicht' | 'schwer', key, zero }
export function entryEffect(cfg, e) {
  const c = catOf(cfg, e.cat);
  if (!c || c.neutral) return null;
  if (c.kind === 'base') return { type: 'base' };
  if (c.kind === 'assess') return null; // PB-Einschätzung: Wirkung entsteht in lessonInfo (Beitrag/AFB, verknüpfte Kategorien)
  if (c.kind === 'zero') return { type: c.minus || 'schwer', key: c.id, zero: true };
  if (c.levels) {
    const l = levelOf(cfg, e);
    return l && l.effect ? { type: l.effect, key: `${c.id}:${l.id}` } : null;
  }
  if (e.sign > 0 && c.plus) return { type: 'plus', key: c.id };
  if (e.sign < 0 && c.minus) return { type: c.minus, key: c.id };
  return null;
}

// Bewertende Beobachtung (für Beobachtungslücken)
export function isRating(cfg, e) {
  const c = catOf(cfg, e.cat);
  return !!c && !c.neutral;
}

// Beschreibung einer Abzugs- oder Plus-Kategorie anhand ihres Schlüssels
export function keyInfo(cfg, key) {
  if (key === 'unentschuldigt') return cfg.unexcused;
  if (key === 'schriftlich') return cfg.written.minus;
  const [cid, lid] = key.split(':');
  const c = catOf(cfg, cid);
  if (!c) return { label: key };
  if (lid) {
    const l = c.levels.find(x => x.id === lid) || {};
    return { ...l, label: l.label === c.label ? c.label : `${c.label}${l.label === '+' ? ' +' : ` – ${l.label}`}` };
  }
  return c;
}

export function entryLabel(cfg, e) {
  const c = catOf(cfg, e.cat);
  if (!c) return 'Unbekannte Kategorie';
  const l = levelOf(cfg, e);
  let s = c.label;
  if (c.kind === 'base') {
    const x = einsatzOf(cfg, e);
    const lv = c.levels.find(y => y.id === x.level);
    s = `Einsatz ${lv ? lv.label : x.level || '?'}` + (x.computed ? ` (${fmtValue(x.value)}, berechnet aus Begründungen)` : '');
  } else if (c.kind === 'assess') {
    const x = assessOf(cfg, e);
    const lv = c.levels.find(y => y.id === x.level);
    s = `Einschätzung ${lv ? lv.label : x.level || '?'}` + (x.computed ? ` (${fmtValue(x.value)}, berechnet aus Merkmalen)` : '');
  }
  else if (l) s = l.label === c.label ? c.label : `${c.label}${l.label === '+' ? ' +' : ` ${l.label}`}`;
  else if (!c.neutral && !c.kind && c.plus && c.minus) s += e.sign > 0 ? ' +' : ' −';
  if (e.sub) s += ` – ${e.sub}`;
  return s;
}

export const EFFECT_LABEL = { plus: 'Plus', beitrag: 'Beitrag', leicht: 'Abzug leicht', schwer: 'Abzug schwer' };

// ---------- Zeiträume ----------

export function periodsOf(g) {
  const out = g.periods.map(p => ({ id: p.id, label: p.name, start: p.start, end: p.end }));
  for (const [id, rec] of Object.entries(g.closed)) {
    if (!out.some(p => p.id === id) && Object.values(rec.results || {}).some(r => r.confirmed)) {
      out.push({ id, label: rec.label, start: rec.start, end: rec.end, orphan: true });
    }
  }
  out.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  for (const p of out) p.rec = g.closed[p.id] || null;
  return out;
}

export function currentPeriod(g) {
  const t = today();
  const ps = periodsOf(g).filter(p => !p.orphan);
  return ps.find(p => inRange(t, p)) || [...ps].reverse().find(p => p.start <= t) || ps[0] || null;
}

export function ensureRec(g, p) {
  if (!g.closed[p.id]) g.closed[p.id] = { label: p.label, start: p.start, end: p.end, closedAt: null, results: {} };
  return g.closed[p.id];
}

// Gezählte Stunden: angelegt und nicht auf „zählt nicht“ gesetzt
export const isOff = (g, date) => (g.lessonsOff || []).includes(date);
export const countedLessons = g => g.lessons.filter(d => !(g.lessonsOff || []).includes(d));
export const lessonsIn = (g, p) => countedLessons(g).filter(d => inRange(d, p));
export const lessonsOffIn = (g, p) => (g.lessonsOff || []).filter(d => g.lessons.includes(d) && inRange(d, p));

// Zeitraum, in dem ein Tag liegt (abgeschlossene zuerst, damit der Schreibschutz greift)
export function periodAt(g, date) {
  const ps = periodsOf(g).filter(p => inRange(date, p));
  return ps.find(p => p.rec && p.rec.closedAt) || ps.find(p => !p.orphan) || ps[0] || null;
}

// Stunden in abgeschlossenen Zeiträumen sind schreibgeschützt
export function isLockedDate(g, date) {
  return periodsOf(g).some(p => inRange(date, p) && p.rec && p.rec.closedAt);
}
export const LOCKED_TEXT = 'Zeitraum abgeschlossen, Note bereits bestätigt';

// ---------- Anwesenheit, Befreiung ----------

export function dayStatus(g, sid, date) {
  let absent = null, exempt = null, limited = null;
  for (const e of g.entries) {
    if (e.sid !== sid) continue;
    if (e.cat === 'abwesend' && e.date === date) absent = e;
    else if (e.cat === 'befreit' && e.date <= date && (e.extra?.bis || e.date) >= date) exempt = e;
    else if (e.cat === 'eingeschraenkt' && e.date === date) limited = e;
  }
  return { absent, exempt, limited, inactive: !!(absent || exempt) };
}

// Befreiung ohne Attest: wertungsfrei bis einschließlich der nächsten gezählten Sportstunde, danach unentschuldigt
export function exemptionInfo(g, e, now = today()) {
  const ex = e.extra || {};
  const excused = !!(ex.attest || ex.attestLater);
  const deadline = countedLessons(g).find(d => d > e.date) || null;
  const overdue = !excused && !!deadline && now > deadline;
  return { excused, deadline, overdue, pending: !excused && !overdue };
}

export function exemptionsMissingAttest(g) {
  if (g.fach !== 'sport') return [];
  return g.entries.filter(e => e.cat === 'befreit').map(e => ({ e, ...exemptionInfo(g, e) })).filter(x => !x.excused);
}

// Anwesenheit heute: anwesend / gesamt (Sport: Befreite zählen als anwesend)
export function attendance(g, date = today()) {
  let present = 0, exempt = 0;
  for (const st of g.students) {
    const ds = dayStatus(g, st.id, date);
    if (ds.absent) continue;
    present++;
    if (ds.exempt) exempt++;
  }
  return { present, total: g.students.length, exempt };
}

// ---------- Einsatzstufen und Textbausteine (Sport) ----------

export const reasonsOf = cfg => {
  const r = catOf(cfg, 'einsatzstufe')?.reasons;
  return Array.isArray(r) ? r : [];
};
export const reasonById = (cfg, id) => reasonsOf(cfg).find(r => r.id === id) || null;
export const reasonText = (cfg, id) => (reasonById(cfg, id) || {}).text || id;

const levelPts = (levels, id) => {
  const l = levels.find(x => x.id === id);
  return l ? Number(l.pts) : null;
};

// Nächstliegende Stufe zu einem Wert; bei Gleichstand die schlechtere (niedrigere Punkte)
export function nearestLevel(levels, value) {
  let best = null;
  for (const l of levels) {
    const d = Math.abs(Number(l.pts) - value);
    if (!best || d < best.d - 1e-9 || (Math.abs(d - best.d) < 1e-9 && Number(l.pts) < Number(best.l.pts))) best = { l, d };
  }
  return best ? best.l : null;
}

// Einsatzwert aus Textbausteinen: Durchschnitt der Punktwerte ihrer Stufen (null, wenn keiner gewählt ist)
export function valueFromReasons(cfg, ids) {
  const levels = catOf(cfg, 'einsatzstufe').levels;
  const rp = cfg.reasonPts || {};
  const pts = (ids || []).map(id => reasonById(cfg, id)).filter(Boolean)
    .map(r => (Number.isFinite(Number(rp[r.level])) && rp[r.level] !== null ? Number(rp[r.level]) : levelPts(levels, r.level))).filter(x => x !== null);
  if (!pts.length) return null;
  const value = pts.reduce((a, b) => a + b, 0) / pts.length;
  return { value, level: nearestLevel(levels, value) };
}

// Einsatz einer Stunde: { level, value, computed }. Berechnete Einträge werden mit den aktuellen Einstellungen neu ermittelt.
export function einsatzOf(cfg, e, fallbackLevel) {
  const levels = catOf(cfg, 'einsatzstufe').levels;
  const def = levelPts(levels, cfg.defaultLevel) ?? 8;
  if (e && e.computed) {
    const r = valueFromReasons(cfg, e.reasons);
    if (r) return { level: r.level.id, value: r.value, computed: true };
    if (Number.isFinite(e.value)) return { level: e.level, value: e.value, computed: true };
  }
  const id = e ? e.level : fallbackLevel;
  return { level: id, value: levelPts(levels, id) ?? def, computed: false };
}

// ---------- PB: „Stunde einschätzen“ mit Merkmalen ----------

export const AFB_RANK = { I: 1, II: 2, III: 3 };
export const AFB_NAME = { 1: 'AFB I', 2: 'AFB II', 3: 'AFB III' };
export const merkmaleOf = cfg => (Array.isArray(cfg.merkmale) ? cfg.merkmale : []);
export const merkmalById = (cfg, id) => merkmaleOf(cfg).find(m => m.id === id) || null;

// Auswahlliste einer Kategorie: Sport-Einsatzstufe → Textbausteine, PB-Einschätzung → Merkmale
export const itemsOf = (cfg, c) => (c && c.kind === 'assess' ? merkmaleOf(cfg) : c && c.kind === 'base' ? reasonsOf(cfg) : []);
export const itemText = (cfg, c, id) => ((itemsOf(cfg, c).find(r => r.id === id)) || {}).text || id;

// Wert aus Merkmalen: Durchschnitt der Punktwerte ihrer Stufen (Wertesatz) → nächstliegende Stufe
export function valueFromMerkmale(cfg, ids) {
  const c = catOf(cfg, 'einschaetzung');
  if (!c) return null;
  const pts = (ids || []).map(id => merkmalById(cfg, id)).filter(Boolean).map(m => levelPts(c.levels, m.level)).filter(x => x !== null);
  if (!pts.length) return null;
  const value = pts.reduce((a, b) => a + b, 0) / pts.length;
  return { value, level: nearestLevel(c.levels, value) };
}
export const valueFromItems = (cfg, c, ids) => (c && c.kind === 'assess' ? valueFromMerkmale(cfg, ids) : valueFromReasons(cfg, ids));

// Einschätzung einer Stunde: { level, value, computed }
export function assessOf(cfg, e) {
  const c = catOf(cfg, 'einschaetzung');
  const levels = c ? c.levels : [];
  if (e.computed) {
    const r = valueFromMerkmale(cfg, e.reasons);
    if (r) return { level: r.level.id, value: r.value, computed: true };
    if (Number.isFinite(e.value)) return { level: e.level, value: e.value, computed: true };
  }
  return { level: e.level, value: levelPts(levels, e.level), computed: false };
}

// ---------- Stunde einer Person ----------

const defaultLevelId = (g, cfg, date) => (g.legacyEinsatzUntil && date <= g.legacyEinsatzUntil ? cfg.legacyLevel : cfg.defaultLevel);

// Ergebnis: { graded: false, reason } oder { graded: true, zero, unexcused, level, effects, day }
export function lessonInfo(g, sid, date, cfg = subjCfg(g)) {
  const ds = dayStatus(g, sid, date);
  if (ds.absent) return { graded: false, reason: 'nicht anwesend' };
  if (ds.limited) return { graded: false, reason: 'eingeschränkte Teilnahme' };
  const day = g.entries.filter(e => e.sid === sid && e.date === date);
  let unexcused = false;
  if (g.fach === 'sport' && ds.exempt) {
    const info = exemptionInfo(g, ds.exempt);
    if (info.overdue) unexcused = true;
    else if (!day.some(e => catOf(cfg, e.cat)?.kind === 'passive')) {
      return { graded: false, reason: info.excused ? 'Sportbefreiung' : 'Sportbefreiung (Attest bis zur nächsten Stunde)' };
    }
  }
  const effects = day.map(e => ({ e, eff: entryEffect(cfg, e) })).filter(x => x.eff);
  const zero = unexcused || effects.some(x => x.eff.zero);
  let level = null, levelEntry = null, value = null, computed = false;
  let assess = null, afb = 0;
  if (g.fach === 'sport') {
    levelEntry = [...day].reverse().find(e => catOf(cfg, e.cat)?.kind === 'base') || null;
    ({ level, value, computed } = einsatzOf(cfg, levelEntry, defaultLevelId(g, cfg, date)));
  } else {
    // Einschätzung → Stunde mit Beitrag auf AFB-Niveau; verknüpfte Kategorien der Merkmale als Einträge dieser Stunde.
    // Zusammenführen: Beitrag, wenn Einschätzung ODER Redebeitrag; Niveau = das höhere; jede Kategorie zählt pro Stunde einmal (in compute).
    const ae = [...day].reverse().find(e => catOf(cfg, e.cat)?.kind === 'assess') || null;
    if (ae) {
      const a = assessOf(cfg, ae);
      const rank = AFB_RANK[(cfg.assessAfb || {})[a.level]] || 0;
      const derived = [];
      if (rank) effects.push({ e: ae, eff: { type: 'beitrag', key: 'einschaetzung', derived: true } });
      for (const id of ae.reasons || []) {
        const m = merkmalById(cfg, id);
        if (!m || !m.link || !m.link.cat) continue;
        const eff = entryEffect(cfg, { cat: m.link.cat, sign: m.link.sign, level: m.link.level });
        if (!eff) continue;
        effects.push({ e: ae, eff: { ...eff, derived: true }, merkmal: m.id });
        derived.push({ key: eff.key, type: eff.type, merkmal: m.id });
      }
      assess = { entry: ae, ...a, afb: rank, derived };
    }
    const rede = Math.max(0, ...day.filter(e => e.cat === 'rede').map(e => AFB_RANK[e.level] || 0));
    afb = Math.max(rede, assess ? assess.afb : 0);
  }
  return { graded: true, zero, unexcused, level, value, computed, levelEntry, effects, day, assess, afb };
}

// ---------- Note ----------

export function gradeFromPoints(points, keys = S.data.settings.keys) {
  const hit = [...keys.sek1].sort((a, b) => a.grade - b.grade).find(k => points >= Number(k.min));
  return hit ? hit.grade : 6;
}
export const displayGrade = (g, points, keys) => (points === null || points === undefined ? null : isSek2(g) ? points : gradeFromPoints(points, keys));
export const gradeAsSek1 = (g, grade) => (isSek2(g) ? gradeFromPoints(grade) : grade);

export function gradeTone(g, grade) {
  if (grade === null || grade === undefined) return 0;
  const n = gradeAsSek1(g, grade);
  return n <= 3 ? 1 : n === 4 ? 0 : -1;
}
export const weakSek2 = (g, grade) => isSek2(g) && grade !== null && grade !== undefined && grade <= 4;

export const roundPoints = raw => Math.min(15, Math.max(0, Math.floor(raw + 0.5 + 1e-9)));

// Rechenschritte für eine Person im Zeitraum.
// steps: { type: 'grund' | 'plus' | 'quality' | 'extra' | 'written' | 'abzug', value, freq, count, total, … }
export function compute(g, sid, p) {
  const st = S.data.settings;
  const cfg = subjCfg(g, p); // Wertesatz der Stufe; abgeschlossene Zeiträume mit ihren gespeicherten Werten
  const fq = (c, t) => freqOf(c, t, cfg.freq);
  const infos = [];
  for (const date of lessonsIn(g, p)) {
    const x = lessonInfo(g, sid, date, cfg);
    if (x.graded) infos.push({ date, ...x });
  }
  const total = infos.length;
  const steps = [];
  const ded = new Map();
  const addDed = (key, type, date) => {
    if (!ded.has(key)) ded.set(key, { type, dates: new Set() });
    ded.get(key).dates.add(date);
  };
  for (const x of infos) {
    if (x.unexcused) addDed('unentschuldigt', cfg.unexcused ? cfg.unexcused.effect : 'schwer', x.date);
    for (const { eff } of x.effects) if (eff.type === 'leicht' || eff.type === 'schwer') addDed(eff.key, eff.type, x.date);
  }
  const keysCount = (list, type) => {
    const out = {};
    for (const x of list) {
      const seen = new Set();
      for (const { eff } of x.effects) if (eff.type === type && !seen.has(eff.key)) { seen.add(eff.key); out[eff.key] = (out[eff.key] || 0) + 1; }
    }
    return out;
  };

  if (g.fach === 'sport') {
    const levels = catOf(cfg, 'einsatzstufe').levels;
    const pts = id => Number((levels.find(l => l.id === id) || levels.find(l => l.id === cfg.defaultLevel)).pts);
    const lv = infos.filter(x => !x.zero);
    const levelCounts = {};
    for (const x of lv) levelCounts[x.level] = (levelCounts[x.level] || 0) + 1;
    // Für die Note zählt der genaue Wert der Stunde (bei „Stunde einschätzen“ der Durchschnitt der Bausteine)
    const base = lv.length ? lv.reduce((a, x) => a + x.value, 0) / lv.length : pts(cfg.defaultLevel);
    const reasons = {};
    for (const x of lv) for (const r of (x.levelEntry && x.levelEntry.reasons) || []) reasons[r] = (reasons[r] || 0) + 1;
    const notes = lv.filter(x => x.levelEntry && x.levelEntry.note).map(x => ({ date: x.date, level: x.level, note: x.levelEntry.note }));
    steps.push({ type: 'grund', label: 'Grundwert: Durchschnitt der Einsatzstufen', value: base, count: lv.length, total, levelCounts, reasons, notes });
    const plusLessons = infos.filter(x => x.effects.some(y => y.eff.type === 'plus'));
    const pf = fq(plusLessons.length, total);
    if (pf) steps.push({ type: 'plus', label: 'Zuschlag: Plus-Einträge', freq: pf, count: plusLessons.length, total, value: Number(cfg.plusBonus[pf]) || 0, cats: keysCount(plusLessons, 'plus') });
  } else {
    const beitrag = infos.filter(x => x.effects.some(y => y.eff.type === 'beitrag'));
    const bf = fq(beitrag.length, total);
    const merkmale = {};
    for (const x of infos) for (const id of (x.assess && x.assess.entry.reasons) || []) merkmale[id] = (merkmale[id] || 0) + 1;
    const assessed = infos.filter(x => x.assess).length;
    steps.push({ type: 'grund', label: 'Grundwert: Beteiligung (Stunden mit Beitrag)', freq: bf, count: beitrag.length, total, value: Number(cfg.baseByFreq[bf || 'keine']), merkmale, assessed });
    // Qualität: Niveau der Stunde = höheres aus Redebeiträgen und Einschätzung („häufig“ gilt auch für regelmäßig/durchgehend)
    const q23 = infos.filter(x => x.afb >= 2);
    const q3 = infos.filter(x => x.afb >= 3);
    const f23 = fq(q23.length, total), f3 = fq(q3.length, total);
    if (f23) {
      let value = 0, kind = 'ii';
      if (freqAtLeast(f3, 'haeufig')) { value = Number(cfg.quality.haeufigIII); kind = 'iii'; }
      else if (freqAtLeast(f23, 'haeufig')) value = Number(cfg.quality.haeufigII);
      else if (f23 === 'mehrfach') value = Number(cfg.quality.mehrfach);
      steps.push({ type: 'quality', label: kind === 'iii' ? 'Zuschlag: Qualität (AFB III)' : 'Zuschlag: Qualität (AFB II/III)', kind, freq: kind === 'iii' ? f3 : f23, f23, f3, count: kind === 'iii' ? q3.length : q23.length, total, value });
    }
    const extra = infos.filter(x => x.effects.some(y => y.eff.type === 'plus'));
    const ef = fq(extra.length, total);
    if (ef) steps.push({ type: 'extra', label: 'Zuschlag: Respekt und Fairness + / Kommunikation und Zusammenarbeit +', freq: ef, count: extra.length, total, value: Number(cfg.extraBonus[ef]) || 0, cats: keysCount(extra, 'plus') });
    const tasks = g.tasks.filter(t => inRange(t.date, p) && t.results[sid] && t.results[sid] !== 'abs');
    if (tasks.length) {
      const plus = tasks.filter(t => t.results[sid] === '+').length;
      const minus = tasks.filter(t => t.results[sid] === '-' || t.results[sid] === 'na').length;
      if (plus > tasks.length / 2) steps.push({ type: 'written', label: 'Zuschlag: schriftliche Aufgaben überwiegend +', count: plus, total: tasks.length, value: Number(cfg.written.plusBonus) || 0 });
      if (minus) {
        const f = fq(minus, tasks.length);
        steps.push({ type: 'abzug', key: 'schriftlich', severity: cfg.written.minus.effect, label: cfg.written.minus.label, freq: f, count: minus, total: tasks.length, value: Number(cfg.deductions[cfg.written.minus.effect][f]) || 0 });
      }
    }
  }

  for (const [key, { type, dates }] of ded) {
    const f = fq(dates.size, total);
    steps.push({ type: 'abzug', key, severity: type, label: keyInfo(cfg, key).label, freq: f, count: dates.size, total, value: Number(cfg.deductions[type][f]) || 0 });
  }
  steps.sort((a, b) => (a.type === 'abzug') - (b.type === 'abzug') || (a.type === 'abzug' ? a.value - b.value : 0));

  const raw = steps.reduce((a, s) => a + s.value, 0);
  const points = total ? roundPoints(raw) : null;
  const grade = displayGrade(g, points, cfg.keys);
  let n = 0;
  for (const e of g.entries) if (e.sid === sid && inRange(e.date, p) && !isOff(g, e.date) && isRating(cfg, e)) n++;
  if (g.fach === 'pb') for (const t of g.tasks) if (inRange(t.date, p) && t.results[sid] && t.results[sid] !== 'abs') n++;
  return {
    total, lessons: lessonsIn(g, p).length, steps, raw, points, grade, n,
    provisional: total < (Number(st.minLessons) || 4), tone: gradeTone(g, grade), infos, cfg,
  };
}

// ---------- Hinweise ----------

export function countMinus(g, sid, cat, p) {
  return g.entries.filter(e => e.sid === sid && e.cat === cat && e.sign < 0 && inRange(e.date, p) && !isOff(g, e.date)).length;
}

export function hintsOf(g, p) {
  const cfg = subjCfg(g);
  const th = cfg.thresholds;
  const haeufung = [], luecken = [];
  if (!p) return { haeufung, luecken };
  for (const st of g.students) {
    const counts = {};
    for (const e of g.entries) {
      if (e.sid !== st.id || !(e.sign < 0) || !inRange(e.date, p) || isOff(g, e.date)) continue;
      const c = catOf(cfg, e.cat);
      if (c && !c.neutral && c.kind !== 'base' && c.kind !== 'assess') counts[e.cat] = (counts[e.cat] || 0) + 1;
    }
    for (const [cat, n] of Object.entries(counts)) {
      if (n >= th.haeufung) haeufung.push({ sid: st.id, cat, n, label: catOf(cfg, cat).label });
    }
    const sc = compute(g, st.id, p);
    if (sc.n < th.luecke) luecken.push({ sid: st.id, n: sc.n });
  }
  return { haeufung, luecken };
}

// Redebeiträge (PB): Anzahl pro Person und Durchschnitt der Lerngruppe (nur für die Lehrkraft)
export function redeStats(g, p) {
  const counts = {}, levels = {};
  for (const st of g.students) { counts[st.id] = 0; levels[st.id] = { I: 0, II: 0, III: 0 }; }
  for (const e of g.entries) {
    if (e.cat !== 'rede' || !inRange(e.date, p) || isOff(g, e.date) || !(e.sid in counts)) continue;
    counts[e.sid]++;
    if (e.level in levels[e.sid]) levels[e.sid][e.level]++;
  }
  const n = g.students.length;
  const avg = n ? Object.values(counts).reduce((a, b) => a + b, 0) / n : 0;
  return { counts, levels, avg };
}

// Einsatzwert anzeigen: ganze Zahlen ohne Nachkommastellen, sonst höchstens zwei (8 · 9,5 · 8,33)
export const fmtValue = x => (Number.isInteger(x) ? String(x) : fmtNum(x, 2).replace(/0$/, ''));

export const fmtSigned = x => (x > 0 ? '+' : x < 0 ? '−' : '±') + fmtNum(Math.abs(x), Number.isInteger(x) ? 0 : 2);
