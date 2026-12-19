// Tests für das Bewertungsmodell (Häufigkeiten und Notenpunkte), das Feedback und die Migration.
// Läuft nur im Arbeitsspeicher; es werden keine Daten gespeichert.

import { S, newData, getClass, migrate, SCHEMA_VERSION, addEntries, setLessonCounts, snapshotWerte, subjCfg } from '../js/model.js';
import { compute, freqOf, weakSek2, lessonInfo, valueFromReasons, periodsOf, valueFromMerkmale } from '../js/grading.js';
import { detectStufe } from '../js/defaults.js';
import { validateGroups, werteGroups } from '../js/werte.js';
import { buildFeedbackText, goalSteps } from '../js/feedback.js';
import { uid, addDays } from '../js/util.js';

const results = [];
function check(name, actual, expected) {
  const ok = typeof expected === 'number' && typeof actual === 'number'
    ? Math.abs(actual - expected) < 1e-6
    : JSON.stringify(actual) === JSON.stringify(expected);
  results.push({ name, ok, actual, expected });
}

// ---------- Hilfen ----------

S.data = newData();
const P = { start: '2026-01-01', end: '2026-12-31', label: 'Testzeitraum' };

function fresh(cls, fach) {
  const g = S.data.groups.find(x => x.fach === fach && getClass(x.classId).name === cls);
  Object.assign(g, { students: [{ id: 'a', vorname: 'Alex' }], entries: [], lessons: [], lessonsOff: [], tasks: [], periods: [], closed: {} });
  delete g.legacyEinsatzUntil;
  return g;
}
const dates = n => Array.from({ length: n }, (_, i) => addDays('2026-02-02', 7 * i));
const lessons = (g, ds) => { for (const d of ds) if (!g.lessons.includes(d)) g.lessons.push(d); g.lessons.sort(); };
const add = (g, date, cat, extra = {}) => {
  g.entries.push({ id: uid(), sid: 'a', cat, date, sign: 0, ts: 0, ...extra });
  lessons(g, [date]);
};
const run = g => compute(g, 'a', P);

// ---------- Pflicht-Testfälle PB ----------

for (const [cls, expected] of [['12 GK', [10, 11, 10, 5, 2]], ['8a', [2, 2, 2, 3, 4]]]) {
  const sek = cls === '12 GK' ? 'Sek II' : 'Sek I';
  const ds = dates(12);
  let g = fresh(cls, 'pb');
  for (const d of ds) add(g, d, 'rede', { level: 'I', sign: 1 });
  check(`PB ${sek}: in jeder Stunde AFB I, keine Abzüge`, run(g).grade, expected[0]);
  add(g, ds[0], 'rede', { level: 'II', sign: 1 });
  add(g, ds[5], 'rede', { level: 'II', sign: 1 });
  check(`PB ${sek}: dazu mehrfach AFB II`, run(g).grade, expected[1]);
  add(g, ds[1], 'stoerung', { sign: -1 });
  add(g, ds[7], 'stoerung', { sign: -1 });
  check(`PB ${sek}: dazu mehrfach Störungen (leicht)`, run(g).grade, expected[2]);
  g = fresh(cls, 'pb');
  lessons(g, ds);
  check(`PB ${sek}: keine Beiträge, keine Abzüge`, run(g).grade, expected[3]);
  for (const d of ds.slice(0, 4)) add(g, d, 'stoerung', { sign: -1 });
  check(`PB ${sek}: keine Beiträge, häufig Störungen`, run(g).grade, expected[4]);
}

// ---------- Pflicht-Testfälle Sport ----------

{
  const ds = dates(12);
  let g = fresh('8a', 'sport');
  lessons(g, ds);
  let r = run(g);
  check('Sport Sek I: alle Stunden Standard → 8 Punkte', r.points, 8);
  check('Sport Sek I: … → Note 3', r.grade, 3);

  g = fresh('8a', 'sport');
  for (const d of ds) add(g, d, 'einsatzstufe', { level: 'gut', sign: 1 });
  r = run(g);
  check('Sport Sek I: alle Stunden „gut“ → 11 → 2', [r.points, r.grade], [11, 2]);

  g = fresh('8a', 'sport');
  for (const d of ds) add(g, d, 'einsatzstufe', { level: 'sg', sign: 1 });
  r = run(g);
  check('Sport Sek I: alle Stunden „sehr gut“ → 14 → 1', [r.points, r.grade], [14, 1]);

  g = fresh('8a', 'sport');
  lessons(g, ds);
  for (const d of ds.slice(0, 6)) add(g, d, 'einsatzstufe', { level: 'gut', sign: 1 });
  r = run(g);
  check('Sport Sek I: 6× „gut“, 6× Standard → Grundwert 9,5', r.raw, 9.5);
  check('Sport Sek I: … gerundet 10 → Note 2', [r.points, r.grade], [10, 2]);

  g = fresh('8a', 'sport');
  lessons(g, ds);
  add(g, ds[0], 'vergessen', { sign: -1 });
  for (const d of ds.slice(2, 6)) add(g, d, 'hilfe', { sign: 1 });
  r = run(g);
  check('Sport Sek I: 11× Standard, 1× Sportsachen vergessen, häufig Plus → 8 + 2 − 1 = 9', r.points, 9);
  check('Sport Sek I: … → Note 3', r.grade, 3);
  check('… Plus-Häufigkeit „häufig“', r.steps.find(s => s.type === 'plus').freq, 'haeufig');

  g = fresh('8a', 'sport');
  lessons(g, ds);
  add(g, ds[0], 'vergessen', { sign: -1 });
  add(g, ds[1], 'vergessen', { sign: -1 });
  for (const d of ds.slice(2, 6)) add(g, d, 'beteiligung', { sign: 1 });
  r = run(g);
  check('Sport Sek I: 10× Standard, 2× Sportsachen vergessen, häufig Plus → 8 + 2 − 3 = 7 → 3', [r.points, r.grade], [7, 3]);

  g = fresh('12 GK', 'sport');
  lessons(g, ds);
  check('Sport Sek II: alle Stunden Standard → 8 Punkte', run(g).grade, 8);
}

// ---------- Häufigkeitsskala ----------

check('Häufigkeit: genau eine Stunde → vereinzelt (auch bei 1 von 4)', freqOf(1, 4), 'vereinzelt');
check('Häufigkeit: 2 von 20 (10 %) → vereinzelt', freqOf(2, 20), 'vereinzelt');
check('Häufigkeit: 3 von 20 (15 %) → mehrfach', freqOf(3, 20), 'mehrfach');
check('Häufigkeit: 5 von 20 (25 %) → mehrfach', freqOf(5, 20), 'mehrfach');
check('Häufigkeit: 10 von 20 (50 %) → häufig', freqOf(10, 20), 'haeufig');
check('Häufigkeit: 17 von 20 (85 %) → regelmäßig', freqOf(17, 20), 'regelmaessig');
check('Häufigkeit: 18 von 20 (90 %) → durchgehend', freqOf(18, 20), 'durchgehend');
check('Häufigkeit: keine → null', freqOf(0, 20), null);

// ---------- Weitere Fälle ----------

{
  // Abzugstabelle leicht/schwer
  const ds = dates(10);
  const g = fresh('8a', 'sport');
  lessons(g, ds);
  for (const d of ds.slice(0, 5)) add(g, d, 'unpuenktlich', { sign: -1 });
  for (const d of ds.slice(0, 9)) add(g, d, 'unfair', { level: 's', sign: -1 });
  const r = run(g);
  check('Abzug leicht häufig (5/10) → −3, schwer durchgehend (9/10) → −9', r.steps.filter(s => s.type === 'abzug').map(s => s.value).sort(), [-3, -9].sort());
  check('Ergebnis nie unter 0 Punkten', r.points, 0);
}
{
  // Wertungsfrei vs. gewertet
  const ds = dates(4);
  const g = fresh('8a', 'sport');
  lessons(g, ds);
  add(g, ds[0], 'abwesend');
  add(g, ds[1], 'eingeschraenkt');
  add(g, ds[2], 'befreit', { extra: { bis: ds[2], attest: true } });
  check('Abwesend, eingeschränkt, Befreiung mit Attest: wertungsfrei', run(g).total, 1);
  add(g, ds[2], 'passivaufgabe');
  check('… mit „hatte passive Aufgabe“ wird die Befreiungsstunde gewertet', run(g).total, 2);
}
{
  // Unentschuldigte Befreiung: gewertete Stunde, schwerer Abzug, nicht im Einsatz-Durchschnitt
  const ds = dates(6);
  const g = fresh('8a', 'sport');
  lessons(g, ds);
  for (const d of ds) add(g, d, 'einsatzstufe', { level: 'gut', sign: 1 });
  add(g, ds[0], 'befreit', { extra: { bis: ds[0], attest: false } });
  const r = run(g);
  check('Unentschuldigte Befreiung zählt als gewertete Stunde', r.total, 6);
  check('… Einsatz-Durchschnitt ohne diese Stunde (11)', r.steps.find(s => s.type === 'grund').value, 11);
  check('… schwerer Abzug vereinzelt (−1) → 10', [r.steps.find(s => s.key === 'unentschuldigt').value, r.points], [-1, 10]);
  g.entries.find(e => e.cat === 'befreit').extra.attestLater = true;
  check('„Attest nachgereicht“ → wieder wertungsfrei, kein Abzug', [run(g).total, run(g).points], [5, 11]);
}
{
  // Stichtag: alte Stunden ohne Einsatz-Eintrag gelten als „gut“
  const ds = dates(4);
  const g = fresh('8a', 'sport');
  lessons(g, ds);
  g.legacyEinsatzUntil = ds[1];
  check('Stichtag: 2× alter Standard „gut“ (11), 2× neuer Standard (8) → 9,5', run(g).raw, 9.5);
}
{
  // PB: AFB III häufig → +4 (nicht addiert), gemeinsamer Zuschlag Respekt/Kommunikation, schriftlich
  const ds = dates(10);
  const g = fresh('12 GK', 'pb');
  for (const d of ds) add(g, d, 'rede', { level: 'I', sign: 1 });
  for (const d of ds.slice(0, 4)) add(g, d, 'rede', { level: 'III', sign: 1 });
  let r = run(g);
  check('PB: häufig AFB III → +4 (statt +2)', r.steps.find(s => s.type === 'quality').value, 4);
  add(g, ds[0], 'respekt', { sign: 1 });
  add(g, ds[1], 'kommunikation', { sign: 1 });
  add(g, ds[2], 'kommunikation', { sign: 1 });
  r = run(g);
  check('PB: Respekt + und Kommunikation + gemeinsam (3/10 → häufig) → +2', r.steps.find(s => s.type === 'extra').value, 2);
  g.tasks.push({ id: 't1', title: 'A', date: ds[0], art: 'Exit-Ticket', results: { a: '+' } });
  g.tasks.push({ id: 't2', title: 'B', date: ds[1], art: 'Exit-Ticket', results: { a: '+' } });
  g.tasks.push({ id: 't3', title: 'C', date: ds[2], art: 'Exit-Ticket', results: { a: 'na' } });
  r = run(g);
  check('PB: schriftlich überwiegend + → +1', r.steps.find(s => s.type === 'written').value, 1);
  check('PB: „nicht abgegeben“ 1 von 3 Aufgaben → leichter Abzug vereinzelt (0)', r.steps.find(s => s.key === 'schriftlich').value, 0);
  check('PB: Hausaufgaben vorgetragen zählt als Beitrag', (() => { const h = fresh('8a', 'pb'); add(h, ds[0], 'hausaufgaben', { level: '+', sign: 1 }); return run(h).steps[0].count; })(), 1);
}
{
  const g = fresh('12 GK', 'pb');
  check('Sek II: Hinweis bei 4 Punkten', weakSek2(g, 4), true);
  check('Sek II: kein Hinweis bei 5 Punkten', weakSek2(g, 5), false);
  lessons(g, dates(3));
  check('Vorläufig unter 4 gewerteten Stunden', run(g).provisional, true);
  lessons(g, dates(4));
  check('Nicht mehr vorläufig ab 4 gewerteten Stunden', run(g).provisional, false);
}
{
  // Neuberechnung: geänderte Einstellungen wirken sofort
  const g = fresh('8a', 'sport');
  lessons(g, dates(4));
  const lv = S.data.settings.werte['sport-sek1'].levels;
  lv.befr = 9;
  check('Neuberechnung mit geändertem Stufenwert (befriedigend = 9)', run(g).points, 9);
  lv.befr = 8;
}

// ---------- Feedback ----------

{
  const ds = dates(12);
  const g = fresh('8a', 'sport');
  lessons(g, ds);
  add(g, ds[0], 'abwesend');
  add(g, ds[1], 'befreit', { extra: { bis: ds[1], attest: true } });
  add(g, ds[2], 'unpuenktlich', { sign: -1 });
  add(g, ds[3], 'unpuenktlich', { sign: -1 });
  for (const d of ds.slice(4, 8)) add(g, d, 'hilfe', { sign: 1 });
  add(g, ds[4], 'einsatzstufe', { level: 'gut', sign: 1, reasons: ['u1'] });
  const text = buildFeedbackText(g, 'a', P);
  check('Feedback enthält keine Zahlen', /\d/.test(text), false);
  check('Feedback erwähnt Abwesenheit und Befreiung nicht', /abwesend|anwesend|befrei|Attest/i.test(text), false);
  check('Feedback nennt Abzug mit Häufigkeitswort', text.includes('Du bist mehrfach zu spät gekommen.'), true);
  check('Feedback nennt Plus-Einträge', text.includes('Du hast dich häufig besonders eingebracht: mit Hilfe und Unterstützung für andere.'), true);
  check('Feedback nennt Textbaustein der Einsatzstufe', text.includes('Du hast ab und zu konzentriert und ausdauernd geübt.'), true);
  check('Feedback enthält amtliche Definition in Du-Form', text.startsWith('Deine Leistungen entsprechen den Anforderungen'), true);
  check('Ziel wird aus dem Modell abgeleitet', goalSteps(g, compute(g, 'a', P)).length > 0, true);
  const dev = buildFeedbackText(g, 'a', P, { grade: 2, proposal: 3, reason: 'Du hast im Turnier Verantwortung übernommen.' });
  check('Abweichende Note: Satz mit Begründung', dev.includes('Deine Note weicht vom rechnerischen Vorschlag ab: Du hast im Turnier Verantwortung übernommen.'), true);
}

// ---------- Version 4.1: Textbausteine mit Stufen, „Stunde einschätzen“, Kalender ----------

{
  const cfg = S.data.settings.subjects.sport;
  let r = valueFromReasons(cfg, ['u1', 'd4']);
  check('Bausteine 11 + 5 → Einsatzwert 8', r.value, 8);
  check('… Anzeige „befriedigend“', r.level.label, 'befriedigend');
  r = valueFromReasons(cfg, ['u5', 'u1']);
  check('Bausteine 14 + 11 → Einsatzwert 12,5', r.value, 12.5);
  check('… Anzeige „gut“ (Gleichstand → schlechtere Stufe)', r.level.label, 'gut');
  r = valueFromReasons(cfg, ['u1', 'b1']);
  check('Bausteine 11 + 8 → Einsatzwert 9,5', r.value, 9.5);
  check('… Anzeige „befriedigend“ (Gleichstand → schlechtere Stufe)', r.level.label, 'befriedigend');
  check('Ohne Baustein kein Einsatzwert', valueFromReasons(cfg, []), null);
  check('Jede Stufe hat Textbausteine (sehr gut bis ungenügend)', ['sg', 'gut', 'befr', 'ausr', 'mang', 'ung'].map(l => cfg.cats.find(c => c.id === 'einsatzstufe').reasons.filter(x => x.level === l).length), [3, 3, 3, 6, 4, 1]);

  // Berechnung mit dem genauen Durchschnitt
  const ds = dates(4);
  let g = fresh('8a', 'sport');
  lessons(g, ds);
  addEntries(g, ['a'], { cat: 'einsatzstufe', level: 'befr', reasons: ['u1', 'b1'], computed: true, value: 9.5, date: ds[0] });
  check('„Stunde einschätzen“ 9,5 + 3× Standard 8 → Grundwert (9,5 + 24) ÷ 4 = 8,375', run(g).raw, 8.375);
  check('… gespeichert: Stufe, Wert, Bausteine', (({ level, value, computed, reasons }) => ({ level, value, computed, reasons }))(g.entries[0]), { level: 'befr', value: 9.5, computed: true, reasons: ['u1', 'b1'] });
  addEntries(g, ['a'], { cat: 'einsatzstufe', level: 'gut', date: ds[0] });
  check('Späterer Eintrag ersetzt den früheren der gleichen Stunde', g.entries.filter(e => e.cat === 'einsatzstufe' && e.date === ds[0]).map(e => e.level), ['gut']);
  addEntries(g, ['a'], { cat: 'unpuenktlich', sign: -1, date: ds[0] });
  addEntries(g, ['a'], { cat: 'einsatzstufe', level: 'ausr', reasons: ['d4'], computed: true, value: 5, date: ds[0] });
  check('Abzüge bleiben eigene Einträge und werden nicht ersetzt', g.entries.filter(e => e.date === ds[0]).map(e => e.cat).sort(), ['einsatzstufe', 'unpuenktlich']);

  // Kalender: 12 Stunden, eine nachträglich von Standard auf „gut“
  const d12 = dates(12);
  g = fresh('8a', 'sport');
  lessons(g, d12);
  addEntries(g, ['a'], { cat: 'einsatzstufe', level: 'gut', date: d12[5] });
  check('12 Stunden Sport, eine nachträglich „gut“ → Grundwert (11×8 + 11) ÷ 12 = 8,25', run(g).raw, 8.25);
  check('… Eintrag trägt das Datum der Stunde', g.entries[0].date, d12[5]);

  // Stunde zählt nicht
  addEntries(g, ['a'], { cat: 'einsatzstufe', level: 'ung', date: d12[0] });
  addEntries(g, ['a'], { cat: 'vergessen', sign: -1, date: d12[0] });
  addEntries(g, ['a'], { cat: 'hilfe', sign: 1, date: d12[1] });
  check('Vorher: 12 gewertete Stunden mit Abzug und Plus', [run(g).total, run(g).steps.some(s => s.type === 'abzug'), run(g).steps.some(s => s.type === 'plus')], [12, true, true]);
  setLessonCounts(g, d12[0], false);
  setLessonCounts(g, d12[1], false);
  let res = run(g);
  check('„Zählt nicht“: Stunden fallen aus allen Häufigkeiten heraus (10 gewertet)', res.total, 10);
  check('… und aus dem Durchschnitt: (9×8 + 11) ÷ 10 = 8,3', res.steps.find(s => s.type === 'grund').value, 8.3);
  check('… kein Abzug und kein Zuschlag mehr aus diesen Stunden', res.steps.filter(s => s.type !== 'grund').length, 0);
  check('… Einträge bleiben erhalten', g.entries.filter(e => e.date === d12[0]).length, 2);
  setLessonCounts(g, d12[0], true);
  check('Wieder „zählt“: Stunde ist zurück', run(g).total, 11);

  // Berechnete Einträge folgen geänderten Punktwerten
  g = fresh('8a', 'sport');
  addEntries(g, ['a'], { cat: 'einsatzstufe', level: 'befr', reasons: ['u1', 'd4'], computed: true, value: 8, date: ds[0] });
  const rp = S.data.settings.werte['sport-sek1'].reasonPts;
  rp.gut = 12; // Punktwert der Baustein-Stufe „gut“ (Bewertungswerte Sport Sek I)
  check('Neuberechnung: Bausteine „gut“ = 12 → (12 + 5) ÷ 2 = 8,5', run(g).raw, 8.5);
  check('… die Einsatzstufe „gut“ selbst bleibt bei 11', (() => { const x = fresh('8a', 'sport'); lessons(x, dates(2)); for (const d of dates(2)) add(x, d, 'einsatzstufe', { level: 'gut', sign: 1 }); return run(x).raw; })(), 11);
  rp.gut = 11;

  // Feedback ohne Zahlen, Bausteine mit Häufigkeitswort
  g = fresh('8a', 'sport');
  lessons(g, d12);
  addEntries(g, ['a'], { cat: 'einsatzstufe', level: 'befr', reasons: ['u1', 'b3'], computed: true, value: 9.5, date: d12[2] });
  const text = buildFeedbackText(g, 'a', P);
  check('Feedback „Stunde einschätzen“: keine Zahlen', /\d/.test(text), false);
  check('Feedback: Baustein „zeitweise unkonzentriert“ mit Häufigkeitswort', text.includes('Du warst ab und zu zeitweise unkonzentriert.'), true);
  check('Nachweis-Zählung der Bausteine', run(g).steps.find(s => s.type === 'grund').reasons, { u1: 1, b3: 1 });
}

// ---------- Version 4.2: Bewertungswerte je Fach und Stufe ----------

{
  const ds = dates(12);
  // PB Sek II (neue Grundwerte 5 / 7 / 8 / 10)
  let g = fresh('12 GK', 'pb');
  lessons(g, ds);
  check('4.2 PB Sek II: keine Beiträge, keine Abzüge → 5 Punkte', run(g).points, 5);
  for (const d of ds) add(g, d, 'rede', { level: 'I', sign: 1 });
  check('4.2 PB Sek II: in jeder Stunde ein AFB-I-Beitrag, keine Abzüge → 10 Punkte', run(g).points, 10);
  add(g, ds[0], 'rede', { level: 'II', sign: 1 });
  add(g, ds[5], 'rede', { level: 'II', sign: 1 });
  check('4.2 PB Sek II: dazu mehrfach AFB II → 11 Punkte', run(g).points, 11);
  add(g, ds[1], 'stoerung', { sign: -1 });
  add(g, ds[7], 'stoerung', { sign: -1 });
  check('4.2 PB Sek II: dazu mehrfach Störungen (leicht) → 10 Punkte', run(g).points, 10);
  // Zuordnung leicht/schwer je Satz: Störung in PB Sek II als „schwer“ → mehrfach −3
  S.data.settings.werte['pb-sek2'].severity.stoerung = 'schwer';
  check('4.2 Zuordnung je Stufe: Störung schwer (PB Sek II) → 8 Punkte', run(g).points, 8);
  delete S.data.settings.werte['pb-sek2'].severity.stoerung;

  // PB Sek I unverändert
  g = fresh('8a', 'pb');
  lessons(g, ds);
  check('4.2 PB Sek I: keine Beiträge → 8 Punkte → Note 3 (unverändert)', [run(g).points, run(g).grade], [8, 3]);

  // Sport Sek II
  g = fresh('12 GK', 'sport');
  lessons(g, ds);
  check('4.2 Sport Sek II: alle Stunden Standard → 8 Punkte (unverändert)', run(g).points, 8);
  // Abgeschlossener Zeitraum mit den Werten vom Abschluss
  g.periods = [{ id: 'pc', name: 'Block A', start: '2026-01-01', end: '2026-12-31' }];
  g.closed = { pc: { label: 'Block A', start: '2026-01-01', end: '2026-12-31', closedAt: 1, results: { a: { confirmed: true, grade: 8 } }, werte: snapshotWerte(g) } };
  const pc = periodsOf(g).find(p => p.id === 'pc');
  const closedBefore = compute(g, 'a', pc).points;
  // Standard in den Einstellungen auf 5 ändern
  const W = S.data.settings.werte['sport-sek2'];
  const saved = JSON.stringify(W);
  W.levels.befr = 5;
  check('4.2 Sport Sek II nach Änderung des Standards auf 5 → alle Stunden Standard → 5 Punkte (sofort neu berechnet)', run(g).points, 5);
  W.levels.befr = 8; W.defaultLevel = 'ausr';
  check('4.2 … ebenso mit Standardstufe „ausreichend“ (5 Punkte)', run(g).points, 5);
  check('4.2 … Sport Sek I bleibt bei 8 Punkten', (() => { const s = fresh('8a', 'sport'); lessons(s, ds); return run(s).points; })(), 8);
  check('4.2 Abgeschlossener Zeitraum bleibt nach Werteänderung unverändert (8)', [closedBefore, compute(g, 'a', pc).points], [8, 8]);
  check('4.2 … bestätigte Note bleibt', g.closed.pc.results.a.grade, 8);
  Object.assign(W, JSON.parse(saved));
  g.closed = {}; g.periods = [];

  // Stufe aus dem Klassennamen
  check('4.2 Stufe aus dem Namen (11, 12, 13, GK, LK → Sek II)', ['8a', '10c', '11', '12 GK', '13b', 'Q1 LK', 'GK Politik', '9d'].map(detectStufe),
    ['sek1', 'sek1', 'sek2', 'sek2', 'sek2', 'sek2', 'sek2', 'sek1']);
  // Prüfung: Stufen absteigend
  const sportCfg = S.data.settings.subjects.sport;
  const bad = JSON.parse(JSON.stringify(S.data.settings.werte['sport-sek1']));
  bad.levels.gut = 15;
  check('4.2 Prüfung: geordnete Standardwerte ohne Warnung', validateGroups(werteGroups('sport', sportCfg), S.data.settings.werte['sport-sek1']), []);
  check('4.2 Prüfung: gut > sehr gut → Warnung', validateGroups(werteGroups('sport', sportCfg), bad).length, 1);
  const badPb = JSON.parse(JSON.stringify(S.data.settings.werte['pb-sek2']));
  badPb.baseByFreq.haeufig = 6;
  check('4.2 Prüfung: häufig < mehrfach → Warnung', validateGroups(werteGroups('pb', S.data.settings.subjects.pb), badPb).length, 1);
}

// ---------- Version 4.3: „Stunde einschätzen“ in PB ----------

{
  const ds = dates(12);
  const assess = (g, d, reasons) => add(g, d, 'einschaetzung', { reasons, computed: true, level: valueFromMerkmale(subjCfg(g), reasons).level.id });
  const step = (r, type, key) => r.steps.find(s => s.type === type && (!key || s.key === key));
  let g = fresh('8a', 'pb');
  const cfg = subjCfg(g);
  const v = ids => { const r = valueFromMerkmale(cfg, ids); return [r.value, r.level.id]; };

  check('4.3 Merkmale 11 + 5 → 8 → befriedigend', v(['m5', 'm12']), [8, 'befr']);
  assess(g, ds[0], ['m5', 'm12']);
  check('4.3 … zählt als Beitrag AFB I', lessonInfo(g, 'a', ds[0]).afb, 1);
  check('4.3 Merkmale 14 + 11 → 12,5 → gut', v(['m1', 'm5']), [12.5, 'gut']);
  g = fresh('8a', 'pb');
  assess(g, ds[0], ['m1', 'm5']);
  check('4.3 … zählt als Beitrag AFB II', lessonInfo(g, 'a', ds[0]).afb, 2);
  check('4.3 Gleichstand 11 + 8 = 9,5 → die schlechtere Stufe (befriedigend)', v(['m5', 'm9']), [9.5, 'befr']);

  g = fresh('8a', 'pb');
  assess(g, ds[0], ['m18']);
  let x = lessonInfo(g, 'a', ds[0]);
  check('4.3 „Nebengespräche“ → mangelhaft, kein Beitrag, dazu Störung', [x.assess.level, x.afb, x.effects.some(y => y.eff.type === 'beitrag'), x.effects.some(y => y.eff.key === 'stoerung')], ['mang', 0, false, true]);

  g = fresh('8a', 'pb');
  lessons(g, ds);
  assess(g, ds[0], ['m9']);
  add(g, ds[0], 'rede', { level: 'III', sign: 1 });
  x = lessonInfo(g, 'a', ds[0]);
  let r = run(g);
  check('4.3 Einschätzung befriedigend + manuell AFB III → eine Stunde mit Beitrag, Niveau AFB III', [step(r, 'grund').count, x.afb], [1, 3]);

  g = fresh('8a', 'pb');
  lessons(g, ds);
  assess(g, ds[0], ['m19']);
  add(g, ds[0], 'stoerung', { sign: -1 });
  r = run(g);
  check('4.3 Handynutzung + manuelle Störung → Störung zählt einmal', step(r, 'abzug', 'stoerung').count, 1);

  g = fresh('8a', 'pb');
  for (const d of ds) assess(g, d, ['m5', 'm6']);
  r = run(g);
  check('4.3 PB Sek I: jede Stunde gut → 11 + 2 = 13 → Note 1', [r.points, r.grade], [13, 1]);
  g = fresh('12 GK', 'pb');
  for (const d of ds) assess(g, d, ['m5', 'm6']);
  check('4.3 PB Sek II: jede Stunde gut → 10 + 2 = 12', run(g).points, 12);
  g = fresh('8a', 'pb');
  for (const d of ds) assess(g, d, ['m9', 'm11']);
  r = run(g);
  check('4.3 PB Sek I: jede Stunde befriedigend → 11 → Note 2', [r.points, r.grade], [11, 2]);

  // Klarstellung Qualitätszuschläge („häufig oder öfter“ schließt regelmäßig/durchgehend ein; AFB III ersetzt +2)
  const q = (n, level) => { const h = fresh('8a', 'pb'); lessons(h, ds); for (const d of ds.slice(0, n)) add(h, d, 'rede', { level, sign: 1 }); const s = step(run(h), 'quality'); return s ? s.value : 0; };
  check('4.3 Qualität: mehrfach AFB II → +1', q(3, 'II'), 1);
  check('4.3 Qualität: häufig AFB II → +2', q(5, 'II'), 2);
  check('4.3 Qualität: regelmäßig AFB II → +2', q(9, 'II'), 2);
  check('4.3 Qualität: durchgehend AFB III → +4 (nicht +6)', q(12, 'III'), 4);
  check('4.3 Qualität: regelmäßig AFB III → +4', q(9, 'III'), 4);

  // Feedback: Merkmale als Belege, ohne Zahlen
  g = fresh('8a', 'pb');
  lessons(g, ds);
  for (const d of ds.slice(0, 6)) assess(g, d, ['m5']);
  const text = buildFeedbackText(g, 'a', P);
  check('4.3 Feedback: „Häufig hast du Sachverhalte selbstständig erklärt und eingeordnet.“', text.includes('Häufig hast du Sachverhalte selbstständig erklärt und eingeordnet.'), true);
  check('4.3 Feedback: keine Zahlen', /\d/.test(text), false);

  // Einstellbare Zuordnung Stufe → AFB (je PB-Wertesatz)
  const W = S.data.settings.werte['pb-sek1'];
  W.assessAfb.gut = 'I';
  g = fresh('8a', 'pb');
  for (const d of ds) assess(g, d, ['m5', 'm6']);
  check('4.3 Zuordnung geändert: „gut“ zählt als AFB I → 11 Punkte', run(g).points, 11);
  W.assessAfb.gut = 'II';
  const pbCfg = S.data.settings.subjects.pb;
  const badAfb = JSON.parse(JSON.stringify(W));
  badAfb.assessAfb.befr = 'III';
  check('4.3 Prüfung: befriedigend zählt höher als gut → Warnung', validateGroups(werteGroups('pb', pbCfg), badAfb).length, 1);
  check('4.3 Prüfung: Standardwerte PB ohne Warnung', validateGroups(werteGroups('pb', pbCfg), W), []);
  check('4.3 PB Sek I und Sek II haben gleiche Standard-Merkmale', JSON.stringify(W.merkmale), JSON.stringify(S.data.settings.werte['pb-sek2'].merkmale));
  // Merkmal-Stufe ändern wirkt sofort
  W.merkmale.find(m => m.id === 'm5').level = 'sg';
  check('4.3 Merkmal-Stufe geändert (m5 → sehr gut): 14 + 11 → 12,5',(() => { const r2 = valueFromMerkmale(subjCfg(g), ['m5', 'm6']); return [r2.value, r2.level.id]; })(), [12.5, 'gut']);
  W.merkmale.find(m => m.id === 'm5').level = 'gut';
}

// ---------- Migration v6 → v7 ----------

{
  const d = newData();
  d.schemaVersion = 6;
  for (const id of ['pb-sek1', 'pb-sek2']) { delete d.settings.werte[id].merkmale; delete d.settings.werte[id].assessPts; delete d.settings.werte[id].assessAfb; }
  d.settings.werte['pb-sek2'].baseByFreq.keine = 6;
  d.settings.subjects.pb.cats = d.settings.subjects.pb.cats.filter(c => c.id !== 'einschaetzung');
  const pb = d.groups.find(g => g.fach === 'pb');
  pb.entries = [{ id: 'r1', sid: 's', cat: 'rede', level: 'II', sign: 1, date: '2026-12-01', ts: 0 }];
  const before = JSON.stringify(pb.entries);
  const m = migrate(JSON.parse(JSON.stringify(d)));
  const cats = m.settings.subjects.pb.cats.map(c => c.id);
  check('Migration v6→v7: Datenformat', m.schemaVersion, SCHEMA_VERSION);
  check('… Kategorie „Stunde einschätzen“ direkt unter „Nicht anwesend“', cats.indexOf('einschaetzung'), cats.indexOf('abwesend') + 1);
  check('… Merkmale und Stufenwerte in beiden PB-Sätzen', ['pb-sek1', 'pb-sek2'].map(id => [m.settings.werte[id].merkmale.length, m.settings.werte[id].assessPts.gut, m.settings.werte[id].assessAfb.sg]), [[21, 11, 'III'], [21, 11, 'III']]);
  check('… eigene Werte bleiben (PB Sek II keine = 6)', m.settings.werte['pb-sek2'].baseByFreq.keine, 6);
  check('… Einträge unverändert', JSON.stringify(m.groups.find(g => g.id === pb.id).entries), before);
  check('… zweimal ausführen ändert nichts', JSON.stringify(migrate(JSON.parse(JSON.stringify(m)))), JSON.stringify(m));
}

// ---------- Migration v5 → v6 ----------

{
  const d = newData();
  d.schemaVersion = 5;
  delete d.settings.werte;
  delete d.settings.werteLog;
  d.settings.deductions = {
    leicht: { vereinzelt: 0, mehrfach: -2, haeufig: -3, regelmaessig: -6, durchgehend: -6 },
    schwer: { vereinzelt: -1, mehrfach: -3, haeufig: -6, regelmaessig: -9, durchgehend: -9 },
  };
  d.settings.subjects.sport.cats.find(c => c.id === 'einsatzstufe').levels.find(l => l.id === 'gut').pts = 12;
  d.settings.subjects.pb.baseByFreq.keine = 7;
  for (const c of d.classes) c.sek2 = c.name === '12 GK'; // alte Einstellung an der Klasse
  for (const g of d.groups) delete g.stufe;
  const sport12 = d.groups.find(g => g.fach === 'sport' && d.classes.find(c => c.id === g.classId).name === '12 GK');
  sport12.closed = { b1: { label: 'Block 1', start: '2026-09-01', end: '2026-09-30', closedAt: 5, results: {} } };
  const m = migrate(JSON.parse(JSON.stringify(d)));
  const W = m.settings.werte;
  const stufe = name => m.groups.filter(g => m.classes.find(c => c.id === g.classId).name === name).map(g => g.stufe);
  check('Migration v5→v6: Datenformat', m.schemaVersion, SCHEMA_VERSION);
  check('… vier Wertesätze', Object.keys(W).sort(), ['pb-sek1', 'pb-sek2', 'sport-sek1', 'sport-sek2']);
  check('… eigene Werte übernommen (Sport gut = 12 in Sek I und II, Abzug leicht mehrfach −2)', [W['sport-sek1'].levels.gut, W['sport-sek2'].levels.gut, W['pb-sek1'].deductions.leicht.mehrfach, W['pb-sek2'].deductions.leicht.mehrfach], [12, 12, -2, -2]);
  check('… PB Sek I behält den Grundwert, PB Sek II bekommt die neuen (5 / 7 / 8 / 10)', [W['pb-sek1'].baseByFreq.keine, W['pb-sek2'].baseByFreq.keine, W['pb-sek2'].baseByFreq.mehrfach, W['pb-sek2'].baseByFreq.haeufig, W['pb-sek2'].baseByFreq.regelmaessig], [7, 5, 7, 8, 10]);
  check('… alte Abzugstabelle entfernt, Verlauf angelegt', [m.settings.deductions, m.settings.werteLog], [undefined, []]);
  check('… Stufe je Lerngruppe aus der bisherigen Klassen-Einstellung', [stufe('12 GK'), stufe('8a')], [['sek2', 'sek2'], ['sek1', 'sek1']]);
  check('… abgeschlossener Zeitraum bekommt die Werte vom Umstellungszeitpunkt', m.groups.find(g => g.id === sport12.id).closed.b1.werte.set.levels.gut, 12);
  check('… zweimal ausführen ändert nichts', JSON.stringify(migrate(JSON.parse(JSON.stringify(m)))), JSON.stringify(m));
}

// ---------- Migration v4 → v5 ----------

{
  const d = newData();
  d.schemaVersion = 4;
  const st = d.settings.subjects.sport.cats.find(c => c.id === 'einsatzstufe');
  st.reasons = {
    up: [{ id: 'u1', text: 'übt konzentriert', fb: 'Du hast {freq} konzentriert geübt.' }, { id: 'ux', text: 'eigener Baustein', fb: 'Eigen {freq}.' }],
    down: [{ id: 'd4', text: 'muss aufgefordert werden', fb: 'Aufgefordert {freq}.' }, { id: 'd9', text: 'lenkt ab', fb: 'Ab {freq}.' }],
  };
  const sport = d.groups.find(g => g.fach === 'sport');
  delete sport.lessonsOff;
  sport.lessons = ['2026-12-01'];
  sport.entries = [{ id: 'e1', sid: 's', cat: 'einsatzstufe', level: 'ausr', sign: -1, date: '2026-12-01', ts: 0, reasons: ['d4', 'ux'], note: 'Text' }];
  const before = JSON.stringify(sport.entries);
  const m = migrate(JSON.parse(JSON.stringify(d)));
  const rs = m.settings.subjects.sport.cats.find(c => c.id === 'einsatzstufe').reasons;
  const sg = m.groups.find(g => g.id === sport.id);
  check('Migration v4→v5: Datenformat', m.schemaVersion, SCHEMA_VERSION);
  check('Migration v4→v5: Bausteine als Liste mit Stufe', Array.isArray(rs), true);
  check('… geänderte Texte bleiben, Stufe nach Tabelle', [rs.find(r => r.id === 'u1').text, rs.find(r => r.id === 'u1').level, rs.find(r => r.id === 'd4').text, rs.find(r => r.id === 'd4').level, rs.find(r => r.id === 'd9').level], ['übt konzentriert', 'gut', 'muss aufgefordert werden', 'ausr', 'mang']);
  check('… eigener Baustein „nach oben“ → gut, im Feedback „gelungen“', [rs.find(r => r.id === 'ux').level, rs.find(r => r.id === 'ux').tone], ['gut', 'gelungen']);
  check('… entfernte Standardbausteine bleiben entfernt, neue „befriedigend“/„ungenügend“ kommen dazu', [rs.some(r => r.id === 'u2'), rs.some(r => r.id === 'b1'), rs.some(r => r.id === 'n1')], [false, true, true]);
  check('… Einträge unverändert', JSON.stringify(sg.entries), before);
  check('… „zählt nicht“-Liste angelegt', sg.lessonsOff, []);
  check('… zweimal ausführen ändert nichts', JSON.stringify(migrate(JSON.parse(JSON.stringify(m)))), JSON.stringify(m));
}

// ---------- Migration v3 → v4 ----------

{
  const d = newData();
  d.schemaVersion = 3;
  d.settings.subjects = {
    sport: { thresholds: { haeufung: 4, luecke: 2 }, periodWeeks: 5, start: 88, cats: [{ id: 'stoerung', hidden: true }], gradeDesc: {} },
    pb: { thresholds: { haeufung: 3, luecke: 3 }, start: { sek1: 65, sek2: 60 }, written: { pct: {}, arts: ['Exit-Ticket', 'Mindmap'] }, cats: [] },
  };
  d.settings.keys = { sek1: [{ grade: 1, min: 96 }], sek2: [] };
  const sport = d.groups.find(g => g.fach === 'sport');
  const e = (cat, date, extra = {}) => ({ id: uid(), sid: 's', cat, sign: 0, date, ts: 0, ...extra });
  sport.lessons = ['2026-11-24', '2026-11-26', '2026-12-01'];
  sport.entries = [
    e('einsatz', '2026-11-24', { sign: 1 }),
    e('einsatz', '2026-11-26', { sign: 1 }), e('einsatzstufe', '2026-11-26', { level: 'befr', sign: -1 }),
    e('einsatzstufe', '2026-12-01', { level: 'gut', sign: 0 }),
    e('protokoll', '2026-12-01', { level: 'g' }),
    e('notiz', '2026-11-24', { note: 'Entschuldigung nicht nachgereicht (Version 2) – Fehlstunde vom 01.11.2026' }),
    e('notiz', '2026-11-26', { note: 'Passive Mitarbeit 0 (Version 2)' }),
    e('vergessen', '2026-11-24', { sign: -1 }), e('passivaufgabe', '2026-11-26'),
  ];
  sport.closed = {
    b1: { label: 'Block 1', start: '2026-10-01', end: '2026-10-31', closedAt: 1, results: { s: { confirmed: true, grade: 2, feedback: { gut: 'Gut.', arbeiten: 'Pünktlich.' } } } },
    b2: { label: 'Block 2', start: '2026-11-23', end: '2026-12-20', closedAt: null, results: { s: { confirmed: false, feedback: { gut: 'Entwurf' }, self: { inhalt: 3 } } } },
  };
  const m = migrate(JSON.parse(JSON.stringify(d)));
  const sg = m.groups.find(g => g.id === sport.id);
  check('Migration v3→v4: Datenformat', m.schemaVersion, SCHEMA_VERSION);
  check('Migration: Einträge alt → neu', sg.entries.map(x => `${x.cat}|${x.level || ''}|${x.sign}`), [
    'einsatzstufe|gut|1', 'einsatzstufe|befr|0', 'einsatzstufe|gut|1', 'notiz||0', 'vergessen||-1', 'passivaufgabe||0',
  ]);
  check('Migration: „Einsatz +“ mit niedrigerer Stufe gelöscht, Protokoll und Entschuldigungs-Notiz gelöscht', sg.entries.length, 6);
  check('Migration: Stichtag für alten Einsatz-Standard', sg.legacyEinsatzUntil, '2026-12-01');
  check('Migration: bestätigte Note bleibt, Feedback als Text', [sg.closed.b1.results.s.grade, sg.closed.b1.results.s.text, sg.closed.b1.results.s.legacy], [2, 'Gut.\n\nPünktlich.', 'v3']);
  check('Migration: unbestätigter Entwurf verworfen, Selbsteinschätzung bleibt', [sg.closed.b2.results.s.feedback, sg.closed.b2.results.s.self], [undefined, { inhalt: 3 }]);
  check('Migration: Schwellen, Dauer, ausgeblendete Kategorie übernommen', [m.settings.subjects.sport.thresholds, m.settings.subjects.sport.periodWeeks, m.settings.subjects.sport.cats.find(c => c.id === 'stoerung').hidden], [{ haeufung: 4, luecke: 2 }, 5, true]);
  check('Migration: Aufgabenarten übernommen', m.settings.subjects.pb.written.arts, ['Exit-Ticket', 'Mindmap']);
  check('Migration: Notenschlüssel in Punkten', m.settings.keys.sek1[0], { grade: 1, min: 13 });
  check('Migration: Protokoll-Kategorie entfernt', m.settings.subjects.sport.cats.some(c => c.id === 'protokoll'), false);
  check('Migration: zweimal ausführen ändert nichts', JSON.stringify(migrate(JSON.parse(JSON.stringify(m)))), JSON.stringify(m));
}

// ---------- Migration v1 → v4 (sehr alte Sicherungen) ----------

{
  const d = newData();
  d.schemaVersion = 1;
  d.settings.subjects = { sport: { blockStart: '2026-08-24', thresholds: { haeufung: 3, luecke: 3, excuseDays: 7 }, cats: [] }, pb: { written: { w: 0.15, arts: ['Exit-Ticket', 'Arbeitsblatt', 'Hausaufgabe', 'Sonstiges'] }, cats: [] } };
  d.settings.rounding = 'math';
  delete d.settings.keys;
  const sport = d.groups.find(g => g.fach === 'sport');
  const pb = d.groups.find(g => g.fach === 'pb');
  delete sport.lessons; delete pb.lessons;
  sport.entries = [
    { id: 'x1', sid: 's', cat: 'respekt', sign: 1, date: '2026-09-01', ts: 0 },
    { id: 'x3', sid: 's', cat: 'einsatz', sign: 1, date: '2026-09-02', ts: 0 },
    { id: 'x4', sid: 's', cat: 'entschuldigung', sign: -1, date: '2026-09-03', ts: 0 },
  ];
  pb.entries = [{ id: 'x2', sid: 's', cat: 'material', sign: -1, sub: 'Hausaufgaben vergessen', date: '2026-09-02', ts: 0 }];
  pb.seatplans[0].pos = { s: { x: 1, y: 4 }, t: { x: 11, y: 10 } };
  const m = migrate(JSON.parse(JSON.stringify(d)));
  const sg = m.groups.find(g => g.id === sport.id);
  const pg = m.groups.find(g => g.id === pb.id);
  check('Migration v1→v4: Datenformat', m.schemaVersion, SCHEMA_VERSION);
  check('Migration v1→v4: Einträge (Respekt + → fair, Einsatz + → Stufe gut, Entschuldigung gelöscht)', sg.entries.map(x => x.cat + (x.level ? ':' + x.level : '')), ['fair', 'einsatzstufe:gut']);
  check('Migration v1→v4: „Hausaufgaben vergessen“ → Hausaufgaben −', [pg.entries[0].cat, pg.entries[0].level], ['hausaufgaben', '-']);
  check('Migration v1→v4: Sitzplan gedreht, Kachelgröße gesetzt', [pg.seatplans[0].pos.s, pg.seatplans[0].scale], [{ x: 11, y: 6 }, 0.75]);
}

// ---------- Ausgabe ----------

const list = document.getElementById('results');
for (const r of results) {
  const li = document.createElement('li');
  li.className = r.ok ? 'ok' : 'fail';
  li.textContent = r.ok ? `✓ ${r.name}` : `✗ ${r.name} – erwartet ${JSON.stringify(r.expected)}, erhalten ${JSON.stringify(r.actual)}`;
  list.append(li);
}
const failed = results.filter(r => !r.ok).length;
const sum = document.getElementById('summary');
sum.textContent = failed ? `${failed} von ${results.length} Tests fehlgeschlagen` : `Alle ${results.length} Tests bestanden`;
sum.className = failed ? 'fail' : 'ok';
window.testResults = { total: results.length, failed, results };
// lessonInfo wird für Folgetests bereitgestellt
window.lessonInfo = lessonInfo;
