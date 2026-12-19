// Gemeinsame Bausteine der Lerngruppen-Ansichten

import { h, fmtShort, fmtDate, weekday, today, fmtNum } from '../util.js';
import { S, save, subjCfg, isSek2, findStudent, studentLabel, addLesson, lessonCounts, setLessonCounts, deleteLesson } from '../model.js';
import { render, go } from '../nav.js';
import { openSheet, btn, toast, confirmDialog } from '../ui.js';
import { FREQ_LABELS, GRADE_WORDS } from '../defaults.js';
import {
  hintsOf, exemptionsMissingAttest, compute, lessonInfo, lessonsIn, entryLabel, weakSek2, attendance, catOf, keyInfo,
  fmtSigned, gradeFromPoints, EFFECT_LABEL, isLockedDate, LOCKED_TEXT, lessonsOffIn, reasonsOf, reasonText, fmtValue,
  itemText, merkmaleOf, AFB_NAME,
} from '../grading.js';
import { pushUndo } from '../undo.js';

// Auswahlzustand (Mehrfachauswahl)
export const sel = { gid: null, multi: false, ids: new Set() };
export function resetSel(gid) { sel.gid = gid; sel.multi = false; sel.ids.clear(); }

export const SEK2_WARN = 'Schwach ausreichend – eine Häufung kann Folgen für die Zulassung zum Abitur haben.';
export const fmtGrade = (g, n) => (n === null || n === undefined ? '–' : isSek2(g) ? `${n} P.` : String(n));
export const gradeName = (g, n) => (n === null || n === undefined ? 'keine Note'
  : isSek2(g) ? `${n} Punkte (${GRADE_WORDS[gradeFromPoints(n)]})` : `${n} (${GRADE_WORDS[n]})`);

// Note bzw. Punkte neben dem Namen (bis zur Mindestzahl gewerteter Stunden „vorl.“)
export function scoreBadge(g, sc) {
  if (sc.grade === null) return h('span.trend.flat', { title: 'Noch keine gewertete Stunde' }, '–');
  const cls = sc.tone > 0 ? 'up' : sc.tone < 0 ? 'down' : 'flat';
  return h('span.trend.' + cls + (sc.provisional ? '.prov' : ''), {
    title: `${sc.points} Notenpunkte aus ${sc.total} gewerteten Stunden${sc.provisional ? ' – vorläufig' : ''}`,
  }, `${fmtGrade(g, sc.grade)}${sc.provisional ? ' vorl.' : ''}`);
}

// Tippen = Bewertungsmenü (bzw. Auswahl), langes Drücken = Mehrfachauswahl starten
export function pressable(el, onTap, onLong) {
  let t = null, sx = 0, sy = 0, active = false, suppress = false;
  el.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    active = true; suppress = false;
    sx = e.clientX; sy = e.clientY;
    clearTimeout(t);
    t = setTimeout(() => { if (active) { active = false; suppress = true; onLong(); } }, 550);
  });
  el.addEventListener('pointermove', e => {
    if (active && Math.hypot(e.clientX - sx, e.clientY - sy) > 10) { active = false; clearTimeout(t); }
  });
  const stop = () => { clearTimeout(t); active = false; };
  el.addEventListener('pointerup', stop);
  el.addEventListener('pointercancel', stop);
  el.addEventListener('click', () => { if (suppress) { suppress = false; return; } onTap(); });
  el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTap(); } });
  el.addEventListener('contextmenu', e => e.preventDefault());
}

export function infoBar(g, p, date = today()) {
  const items = [];
  const isToday = date === today();
  const locked = isLockedDate(g, date);
  if (p) items.push(h('span.period', `${p.label} · ${fmtShort(p.start)}–${fmtShort(p.end)}`));
  else items.push(h('button.chip-btn.warn', { type: 'button', onClick: () => go({ name: 'group', groupId: g.id, tab: 'zeitraum' }) }, 'Noch kein Zeitraum – jetzt anlegen'));
  const at = attendance(g, date);
  items.push(h('span.chip-static.att', { title: isToday ? 'Anwesend heute' : `Anwesend am ${fmtDate(date)}` }, `Anwesend: ${at.present} / ${at.total}`,
    g.fach === 'sport' && at.exempt ? h('small', ` · davon ${at.exempt} befreit`) : null));
  // Schalter „Stunde zählt“ (heute und nachträglich)
  if (!g.lessons.includes(date)) {
    if (!locked) {
      items.push(h('button.chip-btn', {
        type: 'button',
        title: 'Wird automatisch beim ersten Eintrag des Tages gezählt',
        onClick: () => { pushUndo(g, 'Stunde gezählt'); addLesson(g, date); save(); render(); },
      }, isToday ? '＋ Heutige Stunde zählen' : '＋ Stunde zählen'));
    }
  } else {
    const counts = lessonCounts(g, date);
    const label = counts ? '✓ Stunde zählt' : '✗ Stunde zählt nicht';
    if (locked) items.push(h('span.chip-static' + (counts ? '.ok' : '.off'), label));
    else {
      items.push(h('button.chip-btn.toggle' + (counts ? '.ok' : '.off'), {
        type: 'button', role: 'switch', 'aria-checked': String(counts),
        title: counts ? 'Antippen: Stunde zählt nicht (Einträge bleiben, fließen aber nicht in die Note ein)' : 'Antippen: Stunde zählt wieder',
        onClick: () => {
          pushUndo(g, counts ? 'Stunde zählt nicht' : 'Stunde zählt wieder');
          setLessonCounts(g, date, !counts);
          save(); render();
          toast(counts ? `Stunde vom ${fmtDate(date)} zählt nicht – sie fällt aus allen Häufigkeiten und Durchschnitten heraus.` : `Stunde vom ${fmtDate(date)} zählt wieder.`);
        },
      }, label));
    }
  }
  const att = exemptionsMissingAttest(g);
  if (att.length) {
    const od = att.filter(x => x.overdue).length;
    items.push(h('button.chip-btn' + (od ? '.warn' : ''), { type: 'button', onClick: () => openAttestSheet(g) },
      `Attest fehlt: ${att.length}` + (od ? ` (${od} unentschuldigt)` : '')));
  }
  const hi = hintsOf(g, p);
  if (hi.haeufung.length) items.push(h('button.chip-btn.warn', { type: 'button', onClick: () => openHintsSheet(g, p) }, `Häufungen: ${hi.haeufung.length}`));
  if (hi.luecken.length) items.push(h('button.chip-btn', { type: 'button', onClick: () => openHintsSheet(g, p) }, `Wenig beobachtet: ${hi.luecken.length}`));
  items.push(h('span.spacer'));
  if (!locked) {
    items.push(h('button.chip-btn' + (sel.multi ? '.active' : ''), {
      type: 'button',
      onClick: () => { sel.multi = !sel.multi; sel.ids.clear(); render(); },
    }, sel.multi ? '✓ Mehrfachauswahl beenden' : '☐ Mehrfachauswahl'));
  }
  const min = Number(S.data.settings.minLessons) || 4;
  return [h('div.infobar', items), h('p.hint', `Neben dem Namen: ${isSek2(g) ? 'Notenpunkte' : 'Note'} nach dem aktuellen Stand („vorl.“ unter ${min} gewerteten Stunden).`)];
}

export function selectionBar(activeIds, onGive) {
  if (!sel.multi) return null;
  const n = sel.ids.size;
  return h('div.selbar',
    h('span.selcount', n ? `${n} ausgewählt` : 'Namen antippen zum Auswählen'),
    btn('Alle Anwesenden', () => { activeIds.forEach(id => sel.ids.add(id)); render(); }, 'ghost'),
    btn('Keine', () => { sel.ids.clear(); render(); }, 'ghost'),
    btn('Eintrag geben', onGive, 'primary', { disabled: !n }));
}

export function emptyStudents(g) {
  return h('div.card.empty-card',
    h('p', 'Diese Lerngruppe hat noch keine Schülerliste.'),
    btn('Schülerliste anlegen', () => go({ name: 'group', groupId: g.id, tab: 'schueler' }), 'primary'));
}

// Befreiungen ohne Attest: Frist bis einschließlich der nächsten Sportstunde
export function openAttestSheet(g) {
  const s = openSheet('Sportbefreiung ohne Attest', [], { onClose: render });
  const build = () => {
    const list = exemptionsMissingAttest(g);
    if (!list.length) { s.setBody(h('p.empty', 'Alle Befreiungen haben ein Attest.')); return; }
    s.setBody([
      h('p.muted', 'Ohne Attest ist eine Befreiung bis einschließlich der nächsten Sportstunde wertungsfrei. Danach zählen ihre Stunden als „unentschuldigte Befreiung“ (gewertet, schwere Abzugskategorie). Mit „Attest nachgereicht“ wird alles neu berechnet.'),
      list.map(({ e, deadline, overdue }) => h('div.excuse-row' + (overdue ? '.overdue' : ''),
        h('div', h('strong', studentLabel(findStudent(g, e.sid))),
          h('div.small.muted', `befreit ${fmtShort(e.date)}–${fmtShort(e.extra.bis)} · `
            + (overdue ? `unentschuldigt seit ${fmtDate(deadline)}` : deadline ? `Attest bis einschließlich ${weekday(deadline)} ${fmtDate(deadline)}` : 'Attest bis zur nächsten Sportstunde'))),
        h('div.btnrow', btn('✓ Attest nachgereicht', () => {
          pushUndo(g, 'Attest nachgereicht');
          e.extra.attestLater = true;
          save(); build();
        }, 'ghost')))),
    ]);
  };
  build();
}

export function openHintsSheet(g, p) {
  const cfg = subjCfg(g);
  const hi = hintsOf(g, p);
  const link = sid => h('button.link-name', {
    type: 'button',
    onClick: () => { s.close(); go({ name: 'group', groupId: g.id, tab: 'eintraege', sid, periodId: p.id }); },
  }, studentLabel(findStudent(g, sid)));
  const s = openSheet('Hinweise', [
    h('h3', `Häufungen (ab ${cfg.thresholds.haeufung}× derselbe Minus-Eintrag)`),
    hi.haeufung.length ? h('ul.plain', hi.haeufung.map(x => h('li', link(x.sid), ` – ${x.n}× ${x.label}`))) : h('p.muted', 'Keine.'),
    h('h3', `Beobachtungslücken (weniger als ${cfg.thresholds.luecke} bewertende Einträge)`),
    hi.luecken.length ? h('ul.plain', hi.luecken.map(x => h('li', link(x.sid), ` – ${x.n} ${x.n === 1 ? 'Eintrag' : 'Einträge'}`))) : h('p.muted', 'Keine.'),
  ]);
}

// Rechenschritte mit genauen Zahlen (nur für die Lehrkraft)
export function stepsTable(g, res) {
  const cfg = res.cfg || subjCfg(g);
  const share = s => (s.total ? ` (${s.count} von ${s.total}${s.type === 'written' || s.key === 'schriftlich' ? ' Aufgaben' : ' Std.'} · ${Math.round((s.count / s.total) * 100)} %)` : '');
  const rows = res.steps.map(s => {
    let detail = '';
    if (s.type === 'grund' && g.fach === 'sport') {
      const levels = catOf(cfg, 'einsatzstufe').levels;
      detail = s.count ? Object.entries(s.levelCounts).map(([id, n]) => `${n}× ${(levels.find(l => l.id === id) || {}).label || id}`).join(', ') + ` → Ø ${fmtNum(s.value, 2)}` : 'keine Stunde für den Einsatz-Durchschnitt → Standard';
    } else if (s.type === 'written') {
      detail = `${s.count} von ${s.total} Aufgaben mit „+“`;
    } else if (s.freq !== undefined || s.count !== undefined) {
      detail = `${s.freq ? FREQ_LABELS[s.freq] : 'keine/vereinzelt'}${share(s)}`;
      if (s.severity) detail += ` · ${EFFECT_LABEL[s.severity]}`;
      if (s.cats) detail += ' · ' + Object.entries(s.cats).map(([k, n]) => `${keyInfo(cfg, k).label} ${n}×`).join(', ');
    }
    return h('tr', h('td', s.label), h('td.small', detail), h('td.num', s.type === 'grund' ? fmtNum(s.value, Number.isInteger(s.value) ? 0 : 2) : fmtSigned(s.value)));
  });
  return h('div.table-wrap', h('table.steps-table',
    h('thead', h('tr', h('th', 'Rechenschritt'), h('th', 'Grundlage'), h('th', 'Punkte'))),
    h('tbody', rows,
      h('tr.sum', h('td', 'Summe'), h('td.small', res.points === null ? '' : `gerundet (ab ,5 auf), 0–15`), h('td.num', fmtNum(res.raw, Number.isInteger(res.raw) ? 0 : 2))),
      h('tr.sum', h('td', isSek2(g) ? 'Notenpunkte' : 'Notenpunkte → Note'), h('td.small', ''), h('td.num', h('strong', res.points === null ? '–' : isSek2(g) ? String(res.points) : `${res.points} → ${res.grade}`))))));
}

// Stunden einer Person im Zeitraum
export function lessonTable(g, sid, p) {
  const cfg = subjCfg(g, p);
  const sport = g.fach === 'sport';
  const off = new Set(lessonsOffIn(g, p));
  const dates = [...lessonsIn(g, p), ...off].sort();
  const rows = dates.map(d => {
    const x = lessonInfo(g, sid, d, cfg);
    const day = g.entries.filter(e => e.sid === sid && e.date === d && e.cat !== 'abwesend' && e.cat !== 'befreit');
    const stufe = sport ? [...day].reverse().find(e => catOf(cfg, e.cat)?.kind === 'base') : (x.assess ? x.assess.entry : null);
    // Begründungen der Einsatzstufe (Bausteine) bzw. der PB-Einschätzung (Merkmale) und Freitext
    const begr = [];
    if (stufe) {
      const sc = catOf(cfg, stufe.cat);
      if (stufe.reasons && stufe.reasons.length) begr.push(h('div', stufe.reasons.map(id => itemText(cfg, sc, id)).join(' · ')));
      if (stufe.note) begr.push(h('div.muted', `„${stufe.note}“`));
    }
    // PB: daraus abgeleitete Einträge (Beitrag/AFB und verknüpfte Kategorien)
    const derived = [];
    if (!sport && x.assess) {
      if (x.assess.afb) derived.push(`Beitrag ${AFB_NAME[x.assess.afb]}`);
      for (const d of x.assess.derived) derived.push(keyInfo(cfg, d.key).label + (d.type === 'plus' ? ' +' : ` (Abzug ${d.type})`));
    }
    const items = day.filter(e => e !== stufe).map(e => {
      if (e.cat === 'notiz') return `Notiz: ${e.note || ''}`;
      let s = entryLabel(cfg, e);
      if (e.reasons && e.reasons.length) s += ` (${e.reasons.map(id => reasonText(cfg, id)).join('; ')})`;
      if (e.note) s += ` – „${e.note}“`;
      return s;
    });
    if (g.fach === 'pb') {
      const wl = { '+': '+', o: 'o', '-': '−', na: 'nicht abgegeben' };
      for (const t of g.tasks) if (t.date === d && t.results[sid] && t.results[sid] !== 'abs') items.push(`${t.title}: ${wl[t.results[sid]]}`);
    }
    const ds = x.graded ? null : x.reason;
    let status;
    if (off.has(d)) status = h('span.tag.off', 'zählt nicht');
    else if (!x.graded) status = h('span.muted', `wertungsfrei (${ds})`);
    else if (x.unexcused) status = h('span.tag.warn', 'unentschuldigte Befreiung');
    else if (sport) {
      const lv = catOf(cfg, 'einsatzstufe').levels.find(l => l.id === x.level);
      status = x.zero ? h('span.muted', 'gewertet, nicht im Einsatz-Ø')
        : h('span', `${lv ? lv.label : x.level}${x.levelEntry ? '' : ' (Standard)'}`,
          x.computed ? h('div.small.muted', `Wert ${fmtValue(x.value)} · berechnet aus Begründungen`) : null);
    } else if (x.assess) {
      const lv = catOf(cfg, 'einschaetzung').levels.find(l => l.id === x.assess.level);
      status = h('span', `Einschätzung ${lv ? lv.label : x.assess.level}`,
        x.assess.computed ? h('div.small.muted', `Wert ${fmtValue(x.assess.value)} · berechnet aus Merkmalen`) : null,
        x.afb && x.afb !== x.assess.afb ? h('div.small.muted', `Niveau der Stunde mit Redebeitrag: ${AFB_NAME[x.afb]}`) : null);
    } else status = h('span', 'gewertet', x.afb ? h('div.small.muted', `Niveau der Stunde: ${AFB_NAME[x.afb]}`) : null);
    return h('tr' + (off.has(d) ? '.off' : ''), h('td', `${weekday(d)} ${fmtShort(d)}`), h('td', status),
      h('td.small', begr), sport ? null : h('td.small', derived.join(' · ')), h('td.small', items.join(' · ')));
  });
  if (!rows.length) return h('p.muted', 'Im Zeitraum wurde noch keine Stunde gezählt.');
  return h('div.table-wrap', h('table.lesson-table',
    h('thead', h('tr', h('th', 'Stunde'), h('th', sport ? 'Einsatzstufe' : 'Einschätzung / Status'), h('th', sport ? 'Begründung' : 'Merkmale'),
      sport ? null : h('th', 'Daraus abgeleitet'), h('th', sport ? 'Weitere Einträge' : 'Manuelle Einträge'))),
    h('tbody', rows)));
}

// Zusammenfassung: welche Textbausteine wie oft gewählt wurden (Zahlen nur hier, nur für die Lehrkraft)
export function reasonSummary(g, res) {
  const cfg = res.cfg || subjCfg(g);
  const grund = res.steps.find(s => s.type === 'grund');
  if (!grund || !grund.reasons) return null;
  const levels = catOf(cfg, 'einsatzstufe').levels;
  const known = reasonsOf(cfg);
  const rows = Object.entries(grund.reasons)
    .map(([id, n]) => ({ id, n, r: known.find(x => x.id === id) }))
    .sort((a, b) => b.n - a.n || known.indexOf(a.r) - known.indexOf(b.r));
  const computed = res.infos.filter(x => !x.zero && x.computed).length;
  if (!rows.length && !computed) return h('p.muted.small', 'Im Zeitraum wurden noch keine Textbausteine gewählt.');
  return h('div',
    rows.length ? h('ul.sum-list', rows.map(({ id, n, r }) => h('li',
      h('span', reasonText(cfg, id), r ? h('small.muted', ` · ${(levels.find(l => l.id === r.level) || {}).label || ''}`) : null),
      h('strong', `${n}×`)))) : null,
    computed ? h('p.muted.small', `${computed} ${computed === 1 ? 'Stunde' : 'Stunden'} „berechnet aus Begründungen“.`) : null);
}

// PB: welche Merkmale wie oft gewählt wurden (Zahlen nur hier)
export function merkmalSummary(g, res) {
  const cfg = res.cfg || subjCfg(g);
  const grund = res.steps.find(s => s.type === 'grund');
  if (!grund || !grund.merkmale) return null;
  const c = catOf(cfg, 'einschaetzung');
  const known = merkmaleOf(cfg);
  const rows = Object.entries(grund.merkmale)
    .map(([id, n]) => ({ id, n, m: known.find(x => x.id === id) }))
    .sort((a, b) => b.n - a.n || known.indexOf(a.m) - known.indexOf(b.m));
  if (!rows.length && !grund.assessed) return h('p.muted.small', 'Im Zeitraum wurde noch keine Stunde eingeschätzt.');
  return h('div',
    rows.length ? h('ul.sum-list', rows.map(({ id, n, m }) => h('li',
      h('span', itemText(cfg, c, id), m ? h('small.muted', ` · ${(c.levels.find(l => l.id === m.level) || {}).label || ''}`) : null),
      h('strong', `${n}×`)))) : null,
    h('p.muted.small', `${grund.assessed} ${grund.assessed === 1 ? 'Stunde' : 'Stunden'} eingeschätzt.`));
}

// Hinweis oben bei der Bearbeitung einer vergangenen Stunde
export function editDayBanner(g, date, tab) {
  const locked = isLockedDate(g, date);
  return h('div.banner.editday' + (locked ? '.locked' : ''),
    h('div', h('div', `Bearbeitung der Stunde vom ${fmtDate(date)}`), locked ? h('small', LOCKED_TEXT + ' – nur ansehen.') : null),
    h('div.banner-actions',
      !locked && g.lessons.includes(date) && btn('Stunde löschen', async () => {
        const n = g.entries.filter(e => e.date === date).length;
        if (!await confirmDialog(`Stunde vom ${fmtDate(date)} löschen?${n ? ` Dabei werden ${n} ${n === 1 ? 'Eintrag' : 'Einträge'} dieses Tages entfernt.` : ''} Rückgängig ist danach noch möglich.`, { ok: 'Löschen', danger: true })) return;
        pushUndo(g, `Stunde vom ${fmtDate(date)} gelöscht`);
        deleteLesson(g, date);
        save();
        go({ name: 'group', groupId: g.id, tab });
        toast(`Stunde vom ${fmtDate(date)} gelöscht.`);
      }, 'ghost danger'),
      btn('Zurück zu heute', () => go({ name: 'group', groupId: g.id, tab }), 'primary')));
}

// Nachweis-Zusammenfassung für eine Person (genaue Zahlen nur hier)
export function studentSummary(g, sid, p) {
  const box = h('div.card.summary');
  if (p) {
    const res = compute(g, sid, p);
    box.append(h('div.sum-head',
      h('div', h('div.big', fmtGrade(g, res.grade)), h('small', res.provisional ? (isSek2(g) ? 'Punkte (vorläufig)' : 'Note (vorläufig)') : 'Vorschlag')),
      h('div', h('div.big', res.points === null ? '–' : String(res.points)), h('small', 'Notenpunkte')),
      h('div', h('div.big', `${res.total}/${res.lessons}`), h('small', 'gewertet / gezählte Std.')),
      h('div', h('div.big', String(res.n)), h('small', 'bewertende Einträge'))));
    if (weakSek2(g, res.grade)) box.append(h('p.warnbox', SEK2_WARN));
    box.append(h('h4', 'Rechenschritte'), stepsTable(g, res));
    box.append(h('h4', 'Stunden'), lessonTable(g, sid, p));
    if (g.fach === 'sport') box.append(h('h4', 'Gewählte Textbausteine im Zeitraum'), reasonSummary(g, res));
    else box.append(h('h4', 'Gewählte Merkmale im Zeitraum'), merkmalSummary(g, res));
    const hi = hintsOf(g, p).haeufung.filter(x => x.sid === sid);
    if (hi.length) box.append(h('p.warnbox', 'Häufung: ' + hi.map(x => `${x.n}× ${x.label}`).join(', ')));
  }
  const hist = Object.values(g.closed).filter(r => r.closedAt && r.results[sid]?.confirmed).sort((a, b) => a.start.localeCompare(b.start));
  if (hist.length) {
    box.append(h('h4', 'Verlauf abgeschlossener Zeiträume'), h('ul.sum-list', hist.map(r =>
      h('li', h('span', `${r.label} (${fmtShort(r.start)}–${fmtShort(r.end)})${r.results[sid].legacy ? ' · älteres Bewertungssystem' : ''}`),
        h('strong', fmtGrade(g, r.results[sid].grade))))));
  }
  return box;
}
