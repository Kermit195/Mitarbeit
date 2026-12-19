// Kalender: vergangene Stunden aufrufen, nachtragen und bearbeiten (Sport und PB)

import { h, today, parseDate, fmtDate, pad } from '../util.js';
import { save, addLesson, lessonCounts } from '../model.js';
import { go } from '../nav.js';
import { openSheet, btn, confirmDialog, alertDialog } from '../ui.js';
import { periodsOf, currentPeriod, inRange, isLockedDate, LOCKED_TEXT } from '../grading.js';
import { pushUndo } from '../undo.js';

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const WD = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

// Monatstage als Raster ab Montag; null = Lücke
export function monthGrid(year, month) {
  const first = new Date(year, month, 1, 12);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const out = Array(lead).fill(null);
  for (let d = 1; d <= days; d++) out.push(`${year}-${pad(month + 1)}-${pad(d)}`);
  while (out.length % 7) out.push(null);
  return out;
}

// Stunde eines Tages öffnen (in der Ansicht der heutigen Stunde: Liste bzw. Sitzplan)
const openDay = (g, tab, date) => go({ name: 'group', groupId: g.id, tab, date: date === today() ? null : date });

export function openCalendar(g, tab, shownDate) {
  const base = parseDate(shownDate || today());
  let year = base.getFullYear(), month = base.getMonth();
  const s = openSheet('Stunden im Kalender', []);

  const build = () => {
    const t = today();
    const run = currentPeriod(g);
    const running = run && !(run.rec && run.rec.closedAt) && inRange(t, run) ? run : null;
    const closedPs = periodsOf(g).filter(p => p.rec && p.rec.closedAt);
    const cells = monthGrid(year, month).map(d => {
      if (!d) return h('div.cal-cell.empty');
      const has = g.lessons.includes(d);
      const counts = has && lessonCounts(g, d);
      const cls = ['cal-cell'];
      if (has) cls.push(counts ? 'on' : 'off');
      if (running && inRange(d, running)) cls.push('period');
      if (closedPs.some(p => inRange(d, p))) cls.push('closed');
      if (d === t) cls.push('today');
      if (d === shownDate) cls.push('shown');
      if (d > t) cls.push('future');
      const label = `${fmtDate(d)}${has ? (counts ? ', Stunde gewertet' : ', Stunde zählt nicht') : ''}`;
      return h('button.' + cls.join('.'), {
        type: 'button', 'aria-label': label, title: label,
        onClick: () => tapDay(d, has),
      }, h('span.cal-num', String(Number(d.slice(8)))), has ? h('span.cal-dot', counts ? '●' : '○') : null);
    });
    s.setBody([
      h('div.cal-nav',
        btn('‹', () => { month--; if (month < 0) { month = 11; year--; } build(); }, 'ghost', { 'aria-label': 'Vorheriger Monat' }),
        h('strong', `${MONTHS[month]} ${year}`),
        btn('›', () => { month++; if (month > 11) { month = 0; year++; } build(); }, 'ghost', { 'aria-label': 'Nächster Monat' })),
      h('div.cal-grid', WD.map(w => h('div.cal-wd', w)), cells),
      h('div.cal-legend',
        h('span', h('span.cal-key.on', '●'), ' Stunde gewertet'),
        h('span', h('span.cal-key.off', '○'), ' Stunde zählt nicht'),
        running ? h('span', h('span.cal-key.period'), ` laufender Zeitraum (${running.label})`) : null,
        closedPs.length ? h('span', h('span.cal-key.closed'), ' abgeschlossen (nur ansehen)') : null),
      h('p.muted.small', 'Markierten Tag antippen, um die Stunde zu öffnen. Tag ohne Stunde antippen, um eine Stunde nachzutragen.'),
      h('div.btnrow.left', btn('Heute', () => { s.close(); openDay(g, tab, t); }, 'ghost')),
    ]);
  };

  const tapDay = async (d, has) => {
    if (has) { s.close(); openDay(g, tab, d); return; }
    if (d > today()) { alertDialog('Nicht möglich', 'Für zukünftige Tage kann keine Stunde angelegt werden.'); return; }
    if (isLockedDate(g, d)) { alertDialog('Nicht möglich', `${LOCKED_TEXT}. In diesem Zeitraum kann keine Stunde nachgetragen werden.`); return; }
    if (d === today()) { s.close(); openDay(g, tab, d); return; }
    if (!await confirmDialog(`Stunde für diesen Tag nachtragen? (${fmtDate(d)})`, { ok: 'Nachtragen' })) return;
    pushUndo(g, `Stunde vom ${fmtDate(d)} nachgetragen`);
    addLesson(g, d);
    save();
    s.close();
    openDay(g, tab, d);
  };

  build();
}
