// Feedback aus Satzbausteinen (lokal, ohne KI): persönlich, in der Du-Form, ohne Zahlen.
// Jeder Satz entspricht einem Rechenschritt des Modells (Grundwert, Zuschläge, Abzüge).

import { S, subjCfg, isSek2, findStudent } from './model.js';
import { GRADE_WORDS, SUBJECT_NAMES } from './defaults.js';
import { compute, catOf, keyInfo, freqOf, nextFreq, prevFreq, gradeFromPoints, gradeAsSek1 } from './grading.js';

const cap = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const word = f => (f ? S.data.settings.freqWords[f] || f : '');
const fill = (tpl, vars) => cap(String(tpl || '').replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? vars[k] : '')).replace(/\s+/g, ' ').trim());
const joinList = items => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} und ${items[items.length - 1]}`);

// Kopf: Vorname, Fach, Zeitraum, Note
export function feedbackHead(g, sid, p, grade, { withGrade = true } = {}) {
  const st = findStudent(g, sid);
  const parts = [st ? st.vorname : '', SUBJECT_NAMES[g.fach], p.label];
  let gradeText = '';
  if (withGrade && grade !== null && grade !== undefined) {
    gradeText = isSek2(g) ? `${grade} ${grade === 1 ? 'Punkt' : 'Punkte'} (${GRADE_WORDS[gradeAsSek1(g, grade)]})` : `Note ${grade} (${GRADE_WORDS[grade]})`;
  }
  return { title: parts.join(' · '), grade: gradeText };
}

export function officialText(g, grade) {
  const off = S.data.settings.official;
  if (grade === null || grade === undefined) return '';
  if (isSek2(g) && grade === 4 && off.sek2_4) return off.sek2_4;
  return off[gradeAsSek1(g, grade)] || '';
}

// Ziel: kleinster Schritt (oder wenige Schritte), der für die nächstbessere Note reicht
export function goalSteps(g, res) {
  const cfg = res.cfg || subjCfg(g); // aktuelle Werte der Stufe (bzw. die gespeicherten eines abgeschlossenen Zeitraums)
  if (res.points === null) return [];
  let target;
  if (isSek2(g)) {
    if (res.points >= 15) return [];
    target = res.points + 1;
  } else {
    const grade = gradeFromPoints(res.points, cfg.keys);
    if (grade <= 1) return [];
    target = Number(cfg.keys.sek1.find(k => k.grade === grade - 1).min);
  }
  const need = target - 0.5 - res.raw;
  const cands = [];
  for (const s of res.steps) {
    if (s.type === 'abzug' && s.value < 0) {
      const lower = prevFreq(s.freq);
      const gain = (lower ? Number(cfg.deductions[s.severity][lower]) || 0 : 0) - s.value;
      const info = keyInfo(cfg, s.key);
      if (gain > 0) cands.push({ gain, text: info.ziel || `Achte auf: ${info.label}.` });
    }
  }
  if (g.fach === 'sport') {
    const plus = res.steps.find(s => s.type === 'plus');
    const nf = nextFreq(plus ? plus.freq : null);
    const cur = plus ? plus.value : 0;
    let f = nf, gain = 0;
    while (f && gain <= 0) { gain = (Number(cfg.plusBonus[f]) || 0) - cur; if (gain <= 0) f = nextFreq(f); }
    if (gain > 0) cands.push({ gain, text: cfg.plusFb.ziel });
    const grund = res.steps.find(s => s.type === 'grund');
    const levels = [...catOf(cfg, 'einsatzstufe').levels].sort((a, b) => a.pts - b.pts);
    const next = levels.find(l => Number(l.pts) > grund.value + 0.01);
    if (next && next.ziel) cands.push({ gain: Number(next.pts) - grund.value, text: next.ziel });
  } else {
    const grund = res.steps.find(s => s.type === 'grund');
    let f = nextFreq(grund.freq), gain = 0;
    while (f && gain <= 0) { gain = Number(cfg.baseByFreq[f]) - grund.value; if (gain <= 0) f = nextFreq(f); }
    if (gain > 0) cands.push({ gain, text: cfg.baseFb.ziel });
    const q = res.steps.find(s => s.type === 'quality');
    const qv = q ? q.value : 0;
    const qNext = qv < Number(cfg.quality.mehrfach) ? Number(cfg.quality.mehrfach) : qv < Number(cfg.quality.haeufigII) ? Number(cfg.quality.haeufigII) : qv < Number(cfg.quality.haeufigIII) ? Number(cfg.quality.haeufigIII) : qv;
    if (qNext > qv) cands.push({ gain: qNext - qv, text: cfg.qualityFb.ziel });
    const ex = res.steps.find(s => s.type === 'extra');
    const exv = ex ? ex.value : 0;
    const exMax = Math.max(...Object.values(cfg.extraBonus).map(Number));
    let ef = nextFreq(ex ? ex.freq : null), exGain = 0;
    while (ef && exGain <= 0) { exGain = (Number(cfg.extraBonus[ef]) || 0) - exv; if (exGain <= 0) ef = nextFreq(ef); }
    if (exGain > 0 && exv < exMax) cands.push({ gain: exGain, text: cfg.extraFb.ziel });
    const hasTasks = g.tasks.length > 0;
    if (hasTasks && !res.steps.some(s => s.type === 'written')) cands.push({ gain: Number(cfg.written.plusBonus) || 0, text: cfg.written.zielPlus });
  }
  const valid = cands.filter(c => c.gain > 0);
  if (!valid.length) return [];
  const single = valid.filter(c => c.gain >= need).sort((a, b) => a.gain - b.gain)[0];
  if (single) return [single.text];
  const out = [];
  let sum = 0;
  for (const c of [...valid].sort((a, b) => b.gain - a.gain)) {
    if (out.includes(c.text)) continue;
    out.push(c.text);
    sum += c.gain;
    if (sum >= need || out.length >= 3) break;
  }
  return out;
}

// Erzeugt die Abschnitte des Feedbacks
export function feedbackParts(g, sid, p, { grade, reason, proposal } = {}) {
  const res = compute(g, sid, p);
  const cfg = res.cfg;
  const shown = grade === undefined ? res.grade : grade;
  const good = [], work = [];

  if (g.fach === 'sport') {
    const grund = res.steps.find(s => s.type === 'grund');
    const stufe = catOf(cfg, 'einsatzstufe');
    const levels = stufe.levels;
    const defPts = Number(levels.find(l => l.id === cfg.defaultLevel).pts);
    if (grund.count) {
      const nearest = [...levels].sort((a, b) => Math.abs(a.pts - grund.value) - Math.abs(b.pts - grund.value))[0];
      (grund.value >= defPts ? good : work).push(nearest.fb);
    }
    // Textbausteine: unter „gelungen“ oder „arbeiten“ je nach Einstellung, mit Häufigkeitswort statt Zahl
    for (const r of Array.isArray(stufe.reasons) ? stufe.reasons : []) {
      const n = grund.reasons[r.id];
      if (!n || !r.fb) continue;
      const lv = levels.find(l => l.id === r.level);
      const up = r.tone ? r.tone === 'gelungen' : (lv ? Number(lv.pts) >= defPts : false);
      (up ? good : work).push(fill(r.fb, { freq: word(freqOf(n, res.total, cfg.freq)) }));
    }
    for (const x of grund.notes) {
      const lv = levels.find(l => l.id === x.level);
      const t = x.note.trim().replace(/([^.!?])$/, '$1.');
      const sentence = /^(du|dein|dir|dich)\b/i.test(t) ? cap(t) : `Außerdem notiert: ${t}`;
      ((lv ? Number(lv.pts) : defPts) >= defPts ? good : work).push(sentence);
    }
    const plus = res.steps.find(s => s.type === 'plus');
    if (plus) {
      const items = Object.entries(plus.cats).sort((a, b) => b[1] - a[1]).map(([k]) => keyInfo(cfg, k).fb).filter(Boolean);
      good.push(fill(cfg.plusFb.gelungen, { freq: word(plus.freq), liste: joinList(items) }));
    }
  } else {
    const grund = res.steps.find(s => s.type === 'grund');
    if (grund.freq && grund.freq !== 'vereinzelt') good.push(fill(cfg.baseFb.gelungen, { freq: word(grund.freq) }));
    else if (res.total) work.push(fill(cfg.baseFb.arbeiten, {}));
    const q = res.steps.find(s => s.type === 'quality');
    if (q) good.push(fill(q.kind === 'iii' ? cfg.qualityFb.iii : cfg.qualityFb.ii, { freq: word(q.freq) }));
    const ex = res.steps.find(s => s.type === 'extra');
    if (ex) good.push(fill(cfg.extraFb.gelungen, { freq: word(ex.freq) }));
    if (res.steps.some(s => s.type === 'written')) good.push(fill(cfg.written.fbPlus, {}));
    // Merkmale aus „Stunde einschätzen“ als Belege, mit Häufigkeitswort statt Zahl
    const merk = Array.isArray(cfg.merkmale) ? cfg.merkmale : [];
    for (const m of merk) {
      const n = (grund.merkmale || {})[m.id];
      if (!n || !m.fb) continue;
      const up = m.tone ? m.tone === 'gelungen' : ['sg', 'gut', 'befr'].includes(m.level);
      (up ? good : work).push(fill(m.fb, { freq: word(freqOf(n, res.total, cfg.freq)) }));
    }
  }
  for (const s of res.steps.filter(x => x.type === 'abzug')) {
    work.push(fill(keyInfo(cfg, s.key).fb, { freq: word(s.freq) }));
  }

  const frame = cfg.feedback;
  const goal = goalSteps(g, res);
  return {
    res,
    definition: officialText(g, shown),
    good: good.length ? good : (res.total ? [frame.nichtsGelungen] : []),
    work: work.length ? work : (res.total ? [frame.nichtsArbeiten] : []),
    goal: goal.length ? [frame.zielIntro, ...goal].join(' ') : frame.zielHalten,
    deviation: shown !== proposal && proposal !== undefined && reason ? fill(frame.abweichung, { begruendung: reason }) : '',
  };
}

// Text ohne Kopf (der Kopf wird beim Anzeigen/Exportieren aus den Daten gebildet)
export function buildFeedbackText(g, sid, p, opts = {}) {
  const f = feedbackParts(g, sid, p, opts);
  const frame = subjCfg(g).feedback;
  const blocks = [];
  if (f.definition) blocks.push(f.definition);
  blocks.push(`${frame.gelungen}\n${f.good.map(s => `• ${s}`).join('\n')}`);
  blocks.push(`${frame.arbeiten}\n${f.work.map(s => `• ${s}`).join('\n')}`);
  blocks.push(`${frame.ziel}\n${f.goal}`);
  if (f.deviation) blocks.push(f.deviation);
  return blocks.join('\n\n');
}

export const isHeading = (g, line) => {
  const fr = subjCfg(g).feedback;
  return [fr.gelungen, fr.arbeiten, fr.ziel].includes(line.trim());
};
