// Bewertungsmenü für eine oder mehrere Personen

import { h, today, addDays, fmtShort, fmtNum } from '../util.js';
import { subjCfg, findStudent, studentLabel, addEntries, save } from '../model.js';
import { render, go } from '../nav.js';
import { openSheet, toast, btn, segmented } from '../ui.js';
import {
  currentPeriod, compute, dayStatus, entryLabel, countMinus, redeStats, hintsOf, exemptionInfo, EFFECT_LABEL,
} from '../grading.js';
import { pushUndo, undo } from '../undo.js';
import { sel, fmtGrade } from './common.js';

export function tapStudent(g, sid) {
  if (sel.multi) {
    if (sel.ids.has(sid)) sel.ids.delete(sid); else sel.ids.add(sid);
    render();
  } else {
    openRateSheet(g, [sid]);
  }
}

export function longStudent(g, sid) {
  sel.multi = true;
  sel.ids.add(sid);
  render();
}

const kindClass = effect => (effect === 'plus' || effect === 'beitrag' ? 'plus' : effect === 'leicht' || effect === 'schwer' ? 'minus' : 'neutral');
const effectSmall = effect => (effect === 'leicht' ? 'leicht' : effect === 'schwer' ? 'schwer' : effect === 'plus' ? 'Plus' : '');

export function openRateSheet(g, sids) {
  sids = sids.filter(id => findStudent(g, id));
  if (!sids.length) return;
  const cfg = subjCfg(g);
  const single = sids.length === 1 ? findStudent(g, sids[0]) : null;
  const who = single ? single.vorname : `${sids.length} Personen`;
  const sheet = openSheet(single ? studentLabel(single) : `${sids.length} Schüler:innen`, [], {});
  let note = '';

  const noteInput = () => h('input.note-input', {
    type: 'text', placeholder: 'Bemerkung (optional)', value: note, autocomplete: 'off', enterkeyhint: 'done',
    onInput: e => { note = e.target.value; },
  });

  const commit = o => {
    const label = entryLabel(cfg, o);
    pushUndo(g, `${who}: ${label}`);
    const { skipped } = addEntries(g, sids, { ...o, note: (o.note !== undefined ? o.note : note).trim() });
    sheet.close();
    if (sel.multi) { sel.multi = false; sel.ids.clear(); }
    render();
    const skippedNames = skipped.map(id => findStudent(g, id).vorname).join(', ');
    if (skipped.length === sids.length) {
      undo(); // nichts eingetragen – leeren Rückgängig-Schritt entfernen
      toast(`Nicht eingetragen: ${skippedNames} ${skipped.length === 1 ? 'ist' : 'sind'} heute nicht anwesend.`);
      return;
    }
    let msg = `✓ ${who}: ${label}`;
    if (skipped.length) msg += ` · nicht anwesend: ${skippedNames}`;
    if (o.sign < 0) {
      const p = currentPeriod(g);
      const th = cfg.thresholds.haeufung;
      const hits = sids.map(sid => [sid, countMinus(g, sid, o.cat, p)]).filter(([, n]) => n >= th);
      if (hits.length) msg += ' · Häufung: ' + hits.map(([sid, n]) => `${findStudent(g, sid).vorname} ${n}×`).join(', ');
    }
    toast(msg, { label: 'Rückgängig', fn: () => { undo(); render(); } });
  };

  const choose = (c, sign, level) => {
    if (c.id === 'befreit') return exemptForm(c);
    if (c.kind === 'base') return reasonStep(c, level);
    if (c.subs && c.subs.length) return subStep(c, sign, level);
    commit({ cat: c.id, sign, level: level && level.id });
  };

  const stepHead = text => h('div.step-head', btn('‹ zurück', showMain, 'ghost'), h('strong', text));

  const subStep = (c, sign, level) => {
    const lbl = entryLabel(cfg, { cat: c.id, sign, level: level && level.id });
    sheet.setBody([
      stepHead(lbl),
      noteInput(),
      h('div.subgrid',
        c.subs.map(s => h('button.btn.sub', { type: 'button', onClick: () => commit({ cat: c.id, sign, level: level && level.id, sub: s }) }, s)),
        h('button.btn.sub.ghost', { type: 'button', onClick: () => commit({ cat: c.id, sign, level: level && level.id }) }, 'ohne Angabe')),
    ]);
  };

  // Einsatzstufe: Textbausteine (mehrere möglich) und Freitext als Begründung
  const reasonStep = (c, level) => {
    const def = c.levels.find(l => l.id === cfg.defaultLevel);
    const dir = Number(level.pts) < Number(def.pts) ? 'down' : Number(level.pts) > Number(def.pts) ? 'up' : null;
    const chosen = new Set();
    const free = h('textarea', { rows: 2, placeholder: 'Freitext (optional)' });
    free.value = note;
    const chips = dir ? c.reasons[dir].map(r => {
      const b = h('button.chip-btn', { type: 'button', onClick: () => {
        if (chosen.has(r.id)) chosen.delete(r.id); else chosen.add(r.id);
        b.classList.toggle('active', chosen.has(r.id));
      } }, r.text);
      return b;
    }) : [];
    sheet.setBody([
      stepHead(`Einsatz ${level.label}`),
      h('p.muted.small', level.desc),
      dir ? h('div.reason-chips', h('p.small', dir === 'down' ? 'Begründung (nach unten):' : 'Begründung (nach oben):'), chips) : null,
      h('label.field', h('span', 'Freitext'), free),
      h('div.btnrow', btn('Speichern', () => commit({
        cat: c.id, sign: Math.sign(Number(level.pts) - Number(def.pts)), level: level.id, reasons: [...chosen], note: free.value,
      }), 'primary big')),
    ]);
  };

  const exemptForm = c => {
    const bis = h('input', { type: 'date', value: addDays(today(), 7), min: today() });
    let attest = false;
    sheet.setBody([
      stepHead(c.label),
      h('label.field', h('span', 'befreit bis einschließlich'), bis),
      h('div.field', h('span', 'Attest liegt vor'), segmented([['nein', 'Nein'], ['ja', 'Ja']], 'nein', v => { attest = v === 'ja'; })),
      h('p.muted.small', 'Ohne Attest: wertungsfrei bis einschließlich der nächsten Sportstunde, danach „unentschuldigte Befreiung“. „Attest nachgereicht“ lässt sich später abhaken.'),
      noteInput(),
      h('div.btnrow', btn('Befreiung speichern', () => {
        if (!bis.value) return;
        commit({ cat: 'befreit', sign: 0, extra: { bis: bis.value, attest } });
      }, 'primary big')),
    ]);
  };

  const singleStatus = single ? dayStatus(g, single.id, today()) : null;
  const visible = c => (c.kind === 'passive' ? !!(single && singleStatus.exempt) : true);

  const catRow = c => {
    const b = [];
    if (c.kind === 'base') {
      for (const l of c.levels) {
        const isDef = l.id === cfg.defaultLevel;
        b.push(h(`button.rb.level.${Number(l.pts) > Number(c.levels.find(x => x.id === cfg.defaultLevel).pts) ? 'plus' : isDef ? 'neutral' : 'minus'}`,
          { type: 'button', onClick: () => choose(c, 0, l) }, h('span', l.label), h('small', isDef ? 'Standard' : `${l.pts} P.`)));
      }
    } else if (c.levels) {
      for (const l of c.levels) {
        b.push(h(`button.rb.level.${kindClass(l.effect)}`, { type: 'button', onClick: () => choose(c, kindClass(l.effect) === 'plus' ? 1 : kindClass(l.effect) === 'minus' ? -1 : 0, l) },
          h('span', l.label), h('small', effectSmall(l.effect))));
      }
    } else if (c.kind === 'zero') {
      b.push(h('button.rb.minus.level', { type: 'button', onClick: () => choose(c, -1) }, h('span', 'eintragen'), h('small', EFFECT_LABEL[c.minus] || 'schwer')));
    } else if (c.neutral) {
      b.push(h('button.rb.neutral', { type: 'button', onClick: () => choose(c, 0) }, 'eintragen'));
    } else {
      if (c.plus) b.push(h('button.rb.plus', { type: 'button', 'aria-label': `${c.label} plus`, onClick: () => choose(c, 1) }, '+'));
      if (c.minus) b.push(h('button.rb.minus.level', { type: 'button', 'aria-label': `${c.label} minus`, onClick: () => choose(c, -1) }, h('span', '−'), h('small', c.minus)));
    }
    return h('div.catrow' + (c.levels ? '.wide' : ''),
      h('div.catlabel', h('span', c.label), c.hint && h('small', c.hint)),
      h('div.rbtns', b));
  };

  const singleInfo = () => {
    const st = single;
    const p = currentPeriod(g);
    const ds = singleStatus;
    const items = [];
    if (p) {
      const res = compute(g, st.id, p);
      items.push(res.grade === null
        ? h('span', 'Noch keine gewertete Stunde im Zeitraum.')
        : h('span', res.provisional ? 'Vorläufig ' : 'Aktuell ', h('strong', fmtGrade(g, res.grade)), ` · ${res.points} Notenpunkte · ${res.total} gewertete Std.`));
      if (g.fach === 'pb') {
        const rs = redeStats(g, p);
        items.push(h('span', `Redebeiträge: ${rs.counts[st.id] || 0} (Ø ${fmtNum(rs.avg, 1)})`));
      }
      for (const x of hintsOf(g, p).haeufung.filter(x => x.sid === st.id)) items.push(h('span.tag.warn', `${x.n}× ${x.label}`));
    }
    const actions = [];
    if (ds.absent) {
      items.push(h('span.tag.absent', 'heute nicht anwesend'));
      actions.push(btn('Doch anwesend', () => {
        pushUndo(g, 'Abwesenheit gelöscht');
        g.entries = g.entries.filter(e => e !== ds.absent);
        save(); sheet.close(); render();
      }, 'ghost'));
    }
    if (ds.exempt) {
      const info = exemptionInfo(g, ds.exempt);
      const ex = ds.exempt.extra;
      items.push(h('span.tag.exempt', `befreit bis ${fmtShort(ex.bis)} · ${ex.attest ? 'Attest' : ex.attestLater ? 'Attest nachgereicht' : info.overdue ? 'unentschuldigt' : 'Attest fehlt'}`));
      if (!info.excused) {
        actions.push(btn('✓ Attest nachgereicht', () => {
          pushUndo(g, 'Attest nachgereicht');
          ds.exempt.extra.attestLater = true;
          save(); sheet.close(); render();
        }, 'ghost'));
      }
      actions.push(btn('Befreiung beenden', () => {
        pushUndo(g, 'Befreiung beendet');
        ds.exempt.extra.bis = addDays(today(), -1);
        save(); sheet.close(); render();
      }, 'ghost'));
    }
    actions.push(btn('Nachweis ›', () => { sheet.close(); go({ name: 'group', groupId: g.id, tab: 'eintraege', sid: st.id }); }, 'ghost'));
    return h('div.info-box', h('div.info-items', items), h('div.btnrow.left', actions));
  };

  function showMain() {
    const parts = [noteInput()];
    if (single) parts.push(singleInfo());
    else parts.push(h('p.muted.small', sids.map(id => studentLabel(findStudent(g, id))).join(', ')));
    for (const sec of cfg.sections) {
      const cats = cfg.cats.filter(c => c.section === sec.id && !c.hidden && visible(c));
      if (!cats.length) continue;
      parts.push(h('h3.sec-title', sec.label));
      parts.push(h('div.catlist', cats.map(catRow)));
    }
    sheet.setBody(parts);
  }

  showMain();
}
