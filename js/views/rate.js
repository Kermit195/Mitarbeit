// Bewertungsmenü für eine oder mehrere Personen (heute oder eine nachträglich bearbeitete Stunde)

import { h, append, today, addDays, fmtShort, fmtDate, fmtNum } from '../util.js';
import { subjCfg, findStudent, studentLabel, addEntries, save } from '../model.js';
import { render, go } from '../nav.js';
import { openSheet, toast, btn, segmented, confirmDialog } from '../ui.js';
import {
  currentPeriod, periodAt, compute, dayStatus, entryLabel, countMinus, redeStats, hintsOf, exemptionInfo, EFFECT_LABEL,
  catOf, valueFromReasons, reasonsOf, reasonText, fmtValue, isLockedDate, lessonInfo, LOCKED_TEXT,
  itemsOf, valueFromItems, merkmalById, AFB_RANK, AFB_NAME, keyInfo,
} from '../grading.js';
import { pushUndo, undo } from '../undo.js';
import { sel, fmtGrade } from './common.js';

export function tapStudent(g, sid, date = today()) {
  if (sel.multi) {
    if (sel.ids.has(sid)) sel.ids.delete(sid); else sel.ids.add(sid);
    render();
  } else if (isLockedDate(g, date)) {
    openDayView(g, sid, date);
  } else {
    openRateSheet(g, [sid], date);
  }
}

export function longStudent(g, sid, date = today()) {
  if (isLockedDate(g, date)) return;
  sel.multi = true;
  sel.ids.add(sid);
  render();
}

const kindClass = effect => (effect === 'plus' || effect === 'beitrag' ? 'plus' : effect === 'leicht' || effect === 'schwer' ? 'minus' : 'neutral');
const effectSmall = effect => (effect === 'leicht' ? 'leicht' : effect === 'schwer' ? 'schwer' : effect === 'plus' ? 'Plus' : '');

// Schreibgeschützte Ansicht einer Stunde (abgeschlossener Zeitraum)
export function openDayView(g, sid, date) {
  const cfg = subjCfg(g);
  const st = findStudent(g, sid);
  const x = lessonInfo(g, sid, date);
  const items = g.entries.filter(e => e.sid === sid && e.date === date).map(e => {
    let s = entryLabel(cfg, e);
    if (e.reasons && e.reasons.length) s += ` · ${e.reasons.map(id => reasonText(cfg, id)).join('; ')}`;
    if (e.note) s += ` – „${e.note}“`;
    return h('li', s);
  });
  const sheet = openSheet(`${studentLabel(st)} · ${fmtDate(date)}`, [
    h('p.warnbox', LOCKED_TEXT + ' – diese Stunde kann nur angesehen werden.'),
    h('p', x.graded ? (g.fach === 'sport' && !x.zero ? `Einsatz: ${(catOf(cfg, 'einsatzstufe').levels.find(l => l.id === x.level) || {}).label || x.level}${x.levelEntry ? '' : ' (Standard)'}` : 'gewertet') : `wertungsfrei (${x.reason})`),
    items.length ? h('ul.plain', items) : h('p.muted', 'Keine Einträge an diesem Tag.'),
    h('div.btnrow.left', btn('Nachweis ›', () => { sheet.close(); go({ name: 'group', groupId: g.id, tab: 'eintraege', sid }); }, 'ghost')),
  ]);
}

export function openRateSheet(g, sids, date = today()) {
  sids = sids.filter(id => findStudent(g, id));
  if (!sids.length) return;
  if (isLockedDate(g, date)) { toast(LOCKED_TEXT); return; }
  const cfg = subjCfg(g);
  const isToday = date === today();
  const dayWord = isToday ? 'heute' : `am ${fmtShort(date)}`;
  const single = sids.length === 1 ? findStudent(g, sids[0]) : null;
  const who = single ? single.vorname : `${sids.length} Personen`;
  const title = (single ? studentLabel(single) : `${sids.length} Schüler:innen`) + (isToday ? '' : ` · ${fmtDate(date)}`);
  const sheet = openSheet(title, [], {});
  let note = '';

  const noteInput = () => h('input.note-input', {
    type: 'text', placeholder: 'Bemerkung (optional)', value: note, autocomplete: 'off', enterkeyhint: 'done',
    onInput: e => { note = e.target.value; },
  });

  // Einsatzstufe: pro Stunde nur ein Eintrag – ein späterer ersetzt den früheren (mit Rückfrage)
  const confirmReplace = async catId => {
    const old = sids.map(sid => g.entries.find(e => e.sid === sid && e.date === date && e.cat === catId)).filter(Boolean);
    if (!old.length) return true;
    const names = old.map(e => `${findStudent(g, e.sid)?.vorname}: ${entryLabel(cfg, e)}`).join(', ');
    const what = catOf(cfg, catId)?.kind === 'assess' ? 'eine Einschätzung' : 'eine Einsatzstufe';
    return confirmDialog(`Für diese Stunde ist schon ${what} eingetragen (${names}). Ersetzen?`, { ok: 'Ersetzen' });
  };

  const commit = async o => {
    const c = catOf(cfg, o.cat);
    if (c && (c.kind === 'base' || c.kind === 'assess') && !await confirmReplace(o.cat)) return;
    const label = entryLabel(cfg, o);
    pushUndo(g, `${who}: ${label}`);
    const { skipped } = addEntries(g, sids, { ...o, date: isToday ? undefined : date, note: (o.note !== undefined ? o.note : note).trim() });
    sheet.close();
    if (sel.multi) { sel.multi = false; sel.ids.clear(); }
    render();
    const skippedNames = skipped.map(id => findStudent(g, id).vorname).join(', ');
    if (skipped.length === sids.length) {
      undo(); // nichts eingetragen – leeren Rückgängig-Schritt entfernen
      toast(`Nicht eingetragen: ${skippedNames} ${skipped.length === 1 ? 'ist' : 'sind'} ${dayWord} nicht anwesend.`);
      return;
    }
    let msg = `✓ ${who}: ${label}`;
    if (skipped.length) msg += ` · nicht anwesend: ${skippedNames}`;
    if (o.sign < 0) {
      const p = periodAt(g, date);
      const th = cfg.thresholds.haeufung;
      const hits = p ? sids.map(sid => [sid, countMinus(g, sid, o.cat, p)]).filter(([, n]) => n >= th) : [];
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

  // Baustein-Knöpfe einer Stufe; chosen = Set der gewählten IDs
  const reasonChips = (list, chosen, onChange) => list.map(r => {
    const b = h('button.chip-btn' + (chosen.has(r.id) ? '.active' : ''), { type: 'button', onClick: () => {
      if (chosen.has(r.id)) chosen.delete(r.id); else chosen.add(r.id);
      b.classList.toggle('active', chosen.has(r.id));
      if (onChange) onChange();
    } }, r.text);
    return b;
  });
  const levelSign = (c, pts) => Math.sign(Number(pts) - Number(c.levels.find(l => l.id === (c.kind === 'assess' ? 'befr' : cfg.defaultLevel)).pts));

  // Bisheriger Weg: erst die Stufe, dann die Begründung (Bausteine dieser Stufe zuerst, weitere aufklappbar)
  const reasonStep = (c, level) => {
    const chosen = new Set();
    const free = h('textarea', { rows: 2, placeholder: 'Freitext (optional)' });
    free.value = note;
    const all = reasonsOf(cfg);
    const own = all.filter(r => r.level === level.id);
    const others = c.levels.filter(l => l.id !== level.id).map(l => [l, all.filter(r => r.level === l.id)]).filter(([, list]) => list.length);
    sheet.setBody([
      stepHead(`Einsatz ${level.label}`),
      h('p.muted.small', level.desc),
      own.length ? h('div.reason-chips', h('p.small', `Begründung (${level.label}):`), reasonChips(own, chosen)) : null,
      others.length ? h('details.more-reasons', h('summary', 'Weitere Bausteine'),
        others.map(([l, list]) => h('div.reason-chips', h('p.small', `${l.label} (${l.pts})`), reasonChips(list, chosen)))) : null,
      h('label.field', h('span', 'Freitext'), free),
      h('div.btnrow', btn('Speichern', () => commit({
        cat: c.id, sign: levelSign(c, level.pts), level: level.id, reasons: [...chosen], note: free.value,
      }), 'primary big')),
    ]);
  };

  // „Stunde einschätzen“ – aus den Begründungen (Sport) bzw. Merkmalen (PB) wird die Stufe berechnet
  const assessStep = c => {
    const pb = c.kind === 'assess';
    const W = pb ? { one: 'Merkmal', many: 'Merkmalen', items: 'Merkmale', value: 'Wert', hint: 'berechnet aus Merkmalen' }
      : { one: 'Baustein', many: 'Bausteinen', items: 'Bausteine', value: 'Einsatzwert', hint: 'berechnet aus Begründungen' };
    const chosen = new Set();
    let override = null;
    const free = h('textarea', { rows: 2, placeholder: 'Freitext (optional)' });
    free.value = note;
    const result = h('div.assess-result');
    const all = itemsOf(cfg, c);

    // PB: was die Einschätzung im Modell bewirkt (Beitrag/AFB, verknüpfte Einträge)
    const pbEffect = lvId => {
      if (!pb) return null;
      const afb = AFB_RANK[(cfg.assessAfb || {})[lvId]] || 0;
      const links = [...new Set([...chosen].map(id => merkmalById(cfg, id)).filter(m => m && m.link && m.link.cat)
        .map(m => `${catOf(cfg, m.link.cat)?.label || m.link.cat} ${m.link.sign > 0 ? '+' : '−'}`))];
      return h('p.small', afb ? `Zählt als Stunde mit Beitrag, ${AFB_NAME[afb]}.` : 'Zählt nicht als Stunde mit Beitrag.',
        links.length ? ` Dazu in dieser Stunde: ${links.join(', ')}.` : '');
    };

    const update = () => {
      const r = valueFromItems(cfg, c, [...chosen]);
      const shown = override || (r && r.level.id);
      const lv = c.levels.find(l => l.id === shown);
      const levelSeg = segmented(c.levels.map(l => [l.id, l.label]), shown, v => {
        override = r && v === r.level.id ? null : v;
        update();
      }, 'levels');
      result.replaceChildren();
      append(result, [
        r ? h('p', `${W.value} `, h('strong', fmtValue(r.value)), ` (Durchschnitt aus ${chosen.size} ${chosen.size === 1 ? W.one : W.many})`)
          : h('p.muted', `${W.items} antippen – die Stufe wird daraus berechnet.`),
        lv ? h('p', 'Stufe: ', h('strong', lv.label), override
          ? h('span.tag.warn', 'von Hand geändert – es zählt der Punktwert der Stufe')
          : h('span.tag.ok', W.hint)) : null,
        lv ? pbEffect(lv.id) : null,
        h('div.field', h('span.small', 'Stufe vor dem Speichern ändern:'), levelSeg),
      ]);
    };

    const doSave = () => {
      const r = valueFromItems(cfg, c, [...chosen]);
      if (!r && !override) { toast(`Bitte mindestens ein ${W.one === 'Merkmal' ? 'Merkmal' : 'Baustein'} oder eine Stufe wählen.`); return; }
      if (override) {
        const lv = c.levels.find(l => l.id === override);
        commit({ cat: c.id, sign: levelSign(c, lv.pts), level: lv.id, reasons: [...chosen], note: free.value });
      } else {
        commit({ cat: c.id, sign: levelSign(c, r.value), level: r.level.id, reasons: [...chosen], note: free.value, computed: true, value: r.value });
      }
    };

    sheet.setBody([
      stepHead('Stunde einschätzen'),
      h('p.muted.small', pb ? 'Alle zutreffenden Merkmale antippen (mehrere möglich). Die Stufe ergibt sich aus dem Durchschnitt ihrer Punktwerte und zählt im PB-Modell als Beitrag mit AFB-Niveau; verknüpfte Merkmale zählen zusätzlich als Eintrag dieser Stunde.'
        : 'Alle zutreffenden Bausteine antippen. Für die Note zählt der genaue Durchschnitt ihrer Punktwerte.'),
      c.levels.map(l => {
        const list = all.filter(r => r.level === l.id);
        return list.length ? h('div.reason-chips.level-group', h('p.small', `${l.label} (${l.pts})`), reasonChips(list, chosen, update)) : null;
      }),
      h('label.field', h('span', 'Freitext'), free),
      result,
      h('div.btnrow', btn('Speichern', doSave, 'primary big')),
    ]);
    update();
  };

  const exemptForm = c => {
    const bis = h('input', { type: 'date', value: addDays(date, 7), min: date });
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

  const singleStatus = single ? dayStatus(g, single.id, date) : null;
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

  const assessRow = c => h('div.catrow',
    h('div.catlabel', h('span', 'Stunde einschätzen'), h('small', c.kind === 'assess' ? 'Merkmale antippen – die Stufe wird daraus berechnet' : 'Begründungen antippen – die Einsatzstufe wird daraus berechnet')),
    h('div.rbtns', h('button.rb.neutral.assess', { type: 'button', onClick: () => assessStep(c) }, c.kind === 'assess' ? 'Merkmale ›' : 'Begründungen ›')));

  const singleInfo = () => {
    const st = single;
    const p = periodAt(g, date) || (isToday ? currentPeriod(g) : null);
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
    const stufe = g.entries.filter(e => e.sid === st.id && e.date === date && ['base', 'assess'].includes(catOf(cfg, e.cat)?.kind)).pop();
    if (stufe) items.push(h('span.tag', `${isToday ? 'Heute' : 'In dieser Stunde'}: ${entryLabel(cfg, stufe)}`));
    const actions = [];
    if (ds.absent) {
      items.push(h('span.tag.absent', `${dayWord} nicht anwesend`));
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
        ds.exempt.extra.bis = addDays(date, -1);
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
    const stufe = cfg.cats.find(c => (c.kind === 'base' || c.kind === 'assess') && !c.hidden);
    for (const sec of cfg.sections) {
      const cats = cfg.cats.filter(c => c.section === sec.id && !c.hidden && c.kind !== 'assess' && visible(c));
      if (cats.length) {
        parts.push(h('h3.sec-title', sec.label));
        parts.push(h('div.catlist', cats.map(catRow)));
      }
      // Direkt unter „Anwesenheit“ (PB: unter „Nicht anwesend“): „Stunde einschätzen“
      if (sec.id === 'anwesenheit' && stufe && itemsOf(cfg, stufe).length) {
        parts.push(h('h3.sec-title', 'Stunde einschätzen'));
        parts.push(h('div.catlist', assessRow(stufe)));
      }
    }
    sheet.setBody(parts);
  }

  showMain();
}
