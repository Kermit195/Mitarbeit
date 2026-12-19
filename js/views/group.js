// Ansicht einer Lerngruppe (Klasse + Fach) mit Reitern

import { h, today, fmtShort } from '../util.js';
import { S, save, getGroup, getClass, groupsOfClass, sortedStudents, studentLabel, isSek2, stufeOf, subjCfg } from '../model.js';
import { scaleView } from '../explain.js';
import { presentScale } from './present.js';
import { go, render } from '../nav.js';
import { topbar, toast } from '../ui.js';
import { SUBJECT_LABELS, SUBJECT_NAMES } from '../defaults.js';
import { canUndo, undo, lastUndoLabel } from '../undo.js';
import { currentPeriod, periodAt, compute, dayStatus, exemptionInfo, catOf, entryLabel, isLockedDate } from '../grading.js';
import { sel, resetSel, infoBar, selectionBar, scoreBadge, pressable, emptyStudents, editDayBanner } from './common.js';
import { openCalendar } from './calendar.js';
import { openRateSheet, tapStudent, longStudent } from './rate.js';
import { renderSeatplan } from './seatplan.js';
import { renderWritten } from './written.js';
import { renderEntries } from './entries.js';
import { renderPeriods } from './periods.js';
import { renderStudents } from './students.js';

const TABS = {
  sport: [['erfassen', 'Erfassen'], ['eintraege', 'Nachweis'], ['zeitraum', 'Zeiträume & Noten'], ['schueler', 'Schülerliste']],
  pb: [['sitzplan', 'Mündlich'], ['schriftlich', 'Schriftlich'], ['eintraege', 'Nachweis'], ['zeitraum', 'Zeiträume & Noten'], ['schueler', 'Schülerliste']],
};
const SHARED_TABS = ['eintraege', 'zeitraum', 'schueler'];
const LIVE_TABS = ['erfassen', 'sitzplan']; // Ansichten der Stunde (heute oder nachträglich)

export function renderGroup(root, v) {
  const g = getGroup(v.groupId);
  if (!g) { go({ name: 'start' }); return; }
  if (sel.gid !== g.id) resetSel(g.id);
  const cls = getClass(g.classId);
  const sibs = groupsOfClass(cls.id);
  const tabs = TABS[g.fach];
  let tab = tabs.some(t => t[0] === v.tab) ? v.tab : tabs[0][0];
  if (!g.students.length && !v.tab) tab = 'schueler';
  const live = g.fach === 'sport' ? 'erfassen' : 'sitzplan';
  // Bearbeitung einer vergangenen Stunde (aus dem Kalender)
  const date = v.date && LIVE_TABS.includes(tab) ? v.date : today();
  const editing = date !== today();
  if (isLockedDate(g, date) && sel.multi) { sel.multi = false; sel.ids.clear(); }
  if (S.data.settings.lastGroup[cls.id] !== g.id) { S.data.settings.lastGroup[cls.id] = g.id; save(); }

  const subj = sibs.length > 1
    ? h('div.seg.subj', sibs.map(s => h('button' + (s.id === g.id ? '.active.' + s.fach : ''), {
      type: 'button',
      onClick: () => { if (s.id !== g.id) go({ name: 'group', groupId: s.id, tab: SHARED_TABS.includes(tab) ? tab : null }); },
    }, SUBJECT_LABELS[s.fach])))
    : h('span.subj-badge.' + g.fach, SUBJECT_NAMES[g.fach]);

  const undoBtn = h('button.btn.ghost.undo', {
    type: 'button',
    disabled: !canUndo(),
    title: canUndo() ? 'Rückgängig: ' + lastUndoLabel() : 'Nichts rückgängig zu machen',
    onClick: () => { const l = undo(); if (l) { toast('Rückgängig gemacht: ' + l); render(); } },
  }, '↶ Rückgängig');

  const scaleBtn = h('button.btn.ghost', {
    type: 'button', title: 'Bewertungsmaßstab für die Klasse zeigen (ohne Schülerdaten)',
    onClick: () => presentScale(scaleView(g.fach, stufeOf(g))),
  }, 'Maßstab');
  const calBtn = h('button.btn.ghost.cal-btn', {
    type: 'button', title: 'Kalender: vergangene Stunden aufrufen und bearbeiten', 'aria-label': 'Kalender',
    onClick: () => openCalendar(g, live, date),
  }, '📅');
  root.append(h('div.sticky-head',
    topbar({
      left: h('button.btn.ghost.back', { type: 'button', onClick: () => go({ name: 'start' }) }, '‹ Klassen'),
      center: h('div.tb-center-row', h('div.tb-title', cls.name), subj),
      right: [calBtn, scaleBtn, undoBtn],
    }),
    h('nav.tabs.' + g.fach, tabs.map(([id, label]) => h('button.tab' + (id === tab ? '.active' : ''), {
      type: 'button',
      onClick: () => go({ name: 'group', groupId: g.id, tab: id }),
    }, label)))));

  const main = h('main.content' + (editing ? '.editing-day' : ''));
  root.append(main);
  if (editing) main.append(editDayBanner(g, date, tab));
  const vv = { ...v, tab };
  if (tab === 'erfassen') renderSportList(main, g, date);
  else if (tab === 'sitzplan') renderSeatplan(main, g, date);
  else if (tab === 'schriftlich') renderWritten(main, g, vv);
  else if (tab === 'eintraege') renderEntries(main, g, vv);
  else if (tab === 'zeitraum') renderPeriods(main, g, vv);
  else renderStudents(main, g);
}

function renderSportList(main, g, t = today()) {
  if (!g.students.length) { main.append(emptyStudents(g)); return; }
  const p = t === today() ? currentPeriod(g) : periodAt(g, t);
  main.append(...infoBar(g, p, t));
  const rows = sortedStudents(g).map(st => ({ st, ds: dayStatus(g, st.id, t) }));
  rows.sort((a, b) => a.ds.inactive - b.ds.inactive); // stabil: Abwesende/Befreite ans Ende
  const grid = h('div.sgrid');
  for (const { st, ds } of rows) {
    const sc = p ? compute(g, st.id, p) : null;
    const tags = [];
    if (ds.absent) tags.push(h('span.tag.absent', 'nicht anwesend'));
    if (ds.exempt) {
      const info = exemptionInfo(g, ds.exempt);
      tags.push(h('span.tag.exempt', `befreit bis ${fmtShort(ds.exempt.extra.bis)}` + (info.excused ? '' : info.overdue ? ' · unentschuldigt' : ' · Attest fehlt')));
    }
    if (ds.limited) tags.push(h('span.tag.limited', 'eingeschränkt'));
    const cfg = subjCfg(g);
    const stufe = g.entries.filter(e => e.sid === st.id && e.date === t && e.cat === 'einsatzstufe').pop();
    if (stufe) {
      const l = catOf(cfg, 'einsatzstufe').levels.find(x => x.id === stufe.level);
      if (l) tags.push(h('span.tag', { title: entryLabel(cfg, stufe) }, `Einsatz ${l.label}${stufe.computed ? ' (berechnet)' : ''}`));
    }
    for (const e of g.entries) {
      if (e.sid === st.id && e.date === t && catOf(cfg, e.cat)?.kind === 'zero') tags.push(h('span.tag.warn', catOf(cfg, e.cat).label));
    }
    const card = h('div.scard' + (ds.inactive ? '.inactive' : '') + (sel.ids.has(st.id) ? '.selected' : ''),
      { role: 'button', tabindex: 0, 'aria-label': studentLabel(st) },
      h('div.scard-top', h('span.sname', studentLabel(st))),
      sc && h('div.scard-score', scoreBadge(g, sc)),
      h('div.scard-status', tags));
    pressable(card, () => tapStudent(g, st.id, t), () => longStudent(g, st.id, t));
    grid.append(card);
  }
  main.append(grid);
  const bar = selectionBar(rows.filter(r => !r.ds.inactive).map(r => r.st.id), () => openRateSheet(g, [...sel.ids], t));
  if (bar) { main.classList.add('with-selbar'); main.append(bar); }
}
