// Einstellungsseite „Bewertungswerte“: vier Wertesätze (Sport/PB × Sek I/II) und gemeinsame Werte.
// Bearbeitet wird ein Entwurf; erst „Speichern“ (mit Prüfung und Vorschau) übernimmt ihn.
// Danach rechnen alle laufenden Zeiträume sofort neu; abgeschlossene behalten ihre gespeicherten Werte.

import { h, today, fmtTimestamp, plural, uid } from '../util.js';
import { S, save, stufeOf, getClass, sortedStudents } from '../model.js';
import { go, render } from '../nav.js';
import { topbar, btn, confirmDialog, toast } from '../ui.js';
import { WERTE_SETS, SUBJECT_NAMES, STUFE_LABELS, defaultWerteSet, defaultFreq, defaultKeys, GRADE_WORDS, ASSESS_LEVELS, defaultMerkmale } from '../defaults.js';
import { werteGroups, sharedGroups, getPath, setPath, validateGroups, diffGroups, examples, clone, severityOf, setId, AFB_OPTIONS, afbLabel, linkKey, linkFromKey } from '../werte.js';
import { compute, periodsOf, gradeFromPoints, freqOf } from '../grading.js';
import { scaleView } from '../explain.js';
import { presentScale } from './present.js';

const TABS = [...WERTE_SETS.map(s => ({ id: s.id, label: s.label })), { id: 'shared', label: 'Gemeinsam' }];
const state = { view: null, tab: 'sport-sek1', drafts: {} };

const setInfo = tab => WERTE_SETS.find(s => s.id === tab) || null;

function current(tab) {
  const st = S.data.settings;
  return tab === 'shared' ? { freq: st.freq, keys: st.keys } : st.werte[tab];
}
function draftOf(tab) {
  if (!state.drafts[tab]) state.drafts[tab] = clone(current(tab));
  return state.drafts[tab];
}
function groupsFor(tab) {
  if (tab === 'shared') return sharedGroups();
  const s = setInfo(tab);
  return werteGroups(s.fach, S.data.settings.subjects[s.fach]);
}
const changesOf = tab => (state.drafts[tab] ? diffGroups(groupsFor(tab), current(tab), state.drafts[tab]) : []);
const dirtyTabs = () => TABS.filter(t => changesOf(t.id).length).map(t => t.id);
const fmt = v => (v === undefined || v === null || v === '' ? '–' : String(v).replace('-', '−'));

// Lerngruppen, für die ein Satz gilt
function groupsOfSet(tab) {
  if (tab === 'shared') return S.data.groups;
  const s = setInfo(tab);
  return S.data.groups.filter(g => g.fach === s.fach && stufeOf(g) === s.stufe);
}
const groupName = g => `${getClass(g.classId)?.name || '?'} ${SUBJECT_NAMES[g.fach]}`;

// Laufende Zeiträume: begonnen und nicht abgeschlossen
const runningPeriods = g => periodsOf(g).filter(p => !p.orphan && !(p.rec && p.rec.closedAt) && p.start <= today());

// Auswirkung eines Entwurfs: Schüler:innen in laufenden Zeiträumen und wie viele Vorschläge sich ändern
function impactOf(tab, draft) {
  const st = S.data.settings;
  const rows = [];
  for (const g of groupsOfSet(tab)) for (const p of runningPeriods(g)) for (const s of g.students) rows.push({ g, p, sid: s.id });
  const before = rows.map(r => compute(r.g, r.sid, r.p).points);
  const saved = tab === 'shared' ? { freq: st.freq, keys: st.keys } : st.werte[tab];
  try {
    if (tab === 'shared') { st.freq = draft.freq; st.keys = draft.keys; } else st.werte[tab] = draft;
    const after = rows.map(r => compute(r.g, r.sid, r.p));
    const students = new Set(rows.map(r => `${r.g.id}|${r.sid}`)).size;
    let changed = 0;
    after.forEach((res, i) => {
      const r = rows[i];
      if (res.points !== before[i] || (tab === 'shared' && res.grade !== displayOld(r, before[i], saved))) changed++;
    });
    return { students, changed };
  } finally {
    if (tab === 'shared') { st.freq = saved.freq; st.keys = saved.keys; } else st.werte[tab] = saved;
  }
}
// Note nach altem Notenschlüssel (nur für den Vergleich im Reiter „Gemeinsam“)
const displayOld = (r, points, saved) => (points === null ? null : stufeOf(r.g) === 'sek2' ? points : gradeFromPoints(points, saved.keys));

// Beispielrechnungen alt → neu
function exampleList(tab, draft) {
  if (tab === 'shared') {
    const keysOld = current(tab).keys, keysNew = draft.keys;
    const line = keys => [15, 13, 10, 7, 4, 1, 0].map(pt => `${pt} → ${gradeFromPoints(pt, keys)}`).join(' · ');
    const fOld = freqOf(3, 12, current(tab).freq), fNew = freqOf(3, 12, draft.freq);
    return [
      { text: 'Notenpunkte → Note (Sek I)', old: line(keysOld), now: line(keysNew) },
      { text: '3 von 12 gewerteten Stunden (25 %)', old: fOld, now: fNew },
    ];
  }
  const s = setInfo(tab);
  const cfg = S.data.settings.subjects[s.fach];
  const o = examples(s.fach, cfg, current(tab)), n = examples(s.fach, cfg, draft);
  const keys = S.data.settings.keys;
  const show = v => (s.stufe === 'sek2' ? `${v} ${v === 1 ? 'Punkt' : 'Punkte'}` : `${v} Punkte (Note ${gradeFromPoints(v, keys)})`);
  return n.map((x, i) => ({ text: x.text, old: show(o[i].value), now: show(x.value) }));
}

function exampleBox(tab, draft) {
  return h('div.card.werte-examples',
    h('h3', 'Beispielrechnungen'),
    h('ul', exampleList(tab, draft).map(x => h('li', `${x.text} → `, h('strong', x.now), x.old !== x.now ? h('span.muted', ` (bisher ${x.old})`) : null))));
}

// ---------- Eingabefelder ----------

function stepper(tab, f) {
  const d = draftOf(tab);
  const cur = Number(getPath(current(tab), f.path));
  const v = Number(getPath(d, f.path));
  const set = x => {
    if (!Number.isFinite(x)) { render(); return; }
    setPath(d, f.path, Math.min(f.max, Math.max(f.min, Math.round(x))));
    render();
  };
  const inp = h('input', {
    type: 'number', inputmode: 'numeric', step: 1, min: f.min, max: f.max, value: v, 'aria-label': f.label,
    onChange: e => set(Number(String(e.target.value).replace(',', '.').replace('−', '-'))),
  });
  return h('div.wfield' + (v !== cur ? '.changed' : ''),
    h('span.wlabel', f.label),
    h('div.stepper',
      h('button.btn.ghost.step', { type: 'button', 'aria-label': `${f.label}: eins weniger`, disabled: v <= f.min, onClick: () => set(v - 1) }, '−'),
      inp,
      h('button.btn.ghost.step', { type: 'button', 'aria-label': `${f.label}: eins mehr`, disabled: v >= f.max, onClick: () => set(v + 1) }, '+')),
    v !== cur ? h('small.was', `bisher ${fmt(cur)}`) : null);
}

function selectField(tab, gr) {
  const d = draftOf(tab);
  const cur = getPath(current(tab), gr.select.path);
  const s = h('select', { onChange: e => { setPath(d, gr.select.path, e.target.value); render(); } },
    gr.select.options.map(([v, l]) => h('option', { value: v }, l)));
  s.value = getPath(d, gr.select.path);
  const name = id => (gr.select.options.find(o => o[0] === id) || [id, id])[1];
  return h('div.wfield.wide' + (s.value !== cur ? '.changed' : ''), s, s.value !== cur ? h('small.was', `bisher ${name(cur)}`) : null);
}

function severityRows(tab, gr) {
  const d = draftOf(tab);
  if (!d.severity || typeof d.severity !== 'object') d.severity = {};
  return h('div.sev-list', gr.severity.map(k => {
    const cur = severityOf(current(tab), k.key, k.def);
    const val = severityOf(d, k.key, k.def);
    const seg = h('div.seg',
      ['leicht', 'schwer'].map(x => h('button' + (val === x ? '.active' : ''), {
        type: 'button', 'aria-pressed': val === x ? 'true' : 'false',
        onClick: () => { d.severity[k.key] = x; render(); },
      }, x)));
    return h('div.sev-row' + (val !== cur ? '.changed' : ''), h('span', k.label), seg, val !== cur ? h('small.was', `bisher ${cur}`) : null);
  }));
}

// PB: Stufe der Einschätzung → Beitrag mit AFB-Niveau
function afbRows(tab, gr) {
  const d = draftOf(tab);
  if (!d.assessAfb) d.assessAfb = {};
  const curAll = current(tab).assessAfb || {};
  return h('div.sev-list', gr.afb.map(l => {
    const cur = curAll[l.id] || '', val = d.assessAfb[l.id] || '';
    const s = h('select', { 'aria-label': `${l.label} zählt als`, onChange: e => { d.assessAfb[l.id] = e.target.value; render(); } },
      AFB_OPTIONS.map(([v, t]) => h('option', { value: v }, t)));
    s.value = val;
    return h('div.sev-row' + (val !== cur ? '.changed' : ''), h('span', l.label), s, val !== cur ? h('small.was', `bisher ${afbLabel(cur)}`) : null);
  }));
}

// PB: Merkmale bearbeiten (Text, Stufe, verknüpfte Kategorie, Feedback-Satz)
function merkmaleEditor(tab, gr) {
  const d = draftOf(tab);
  if (!Array.isArray(d.merkmale)) d.merkmale = [];
  const curList = Array.isArray(current(tab).merkmale) ? current(tab).merkmale : [];
  const sel = (opts, val, label, onSet) => {
    const s = h('select', { 'aria-label': label, onChange: e => { onSet(e.target.value); render(); } }, opts.map(([v, t]) => h('option', { value: v }, t)));
    s.value = val;
    return s;
  };
  const rows = ASSESS_LEVELS.map(l => {
    const list = d.merkmale.filter(m => m.level === l.id);
    return h('div.merkmal-level',
      h('h4', `${l.label}`),
      list.length ? null : h('p.muted.small', 'Kein Merkmal.'),
      list.map(m => {
        const o = curList.find(x => x.id === m.id);
        const changed = !o || o.text !== m.text || o.level !== m.level || linkKey(o.link) !== linkKey(m.link) || (o.fb || '') !== (m.fb || '') || (o.tone || '') !== (m.tone || '');
        const text = h('input', { type: 'text', value: m.text, 'aria-label': 'Merkmal', onChange: e => { m.text = e.target.value; render(); } });
        const fb = h('input', { type: 'text', value: m.fb || '', placeholder: 'Feedback-Satz, z. B. „{freq} hast du …“', 'aria-label': 'Feedback-Satz', onChange: e => { m.fb = e.target.value; render(); } });
        return h('div.merkmal-row' + (changed ? '.changed' : ''),
          h('div.merkmal-main', text,
            sel(ASSESS_LEVELS.map(x => [x.id, x.label]), m.level, 'Stufe', v => {
              m.level = v;
              m.tone = ['sg', 'gut', 'befr'].includes(v) ? 'gelungen' : 'arbeiten';
            }),
            sel(gr.linkOptions, linkKey(m.link), 'verknüpfte Kategorie', v => { m.link = linkFromKey(v); }),
            h('button.btn.ghost.danger.small', {
              type: 'button', 'aria-label': `Merkmal „${m.text}“ entfernen`,
              onClick: () => { d.merkmale = d.merkmale.filter(x => x !== m); render(); },
            }, '✕')),
          h('div.merkmal-fb', fb,
            sel([['gelungen', 'unter „Das ist gelungen“'], ['arbeiten', 'unter „Daran kannst du arbeiten“']], m.tone || 'gelungen', 'im Feedback unter', v => { m.tone = v; })),
          !o ? h('small.was', 'neu') : null);
      }),
      h('div.btnrow.left', btn(`＋ Merkmal (${l.label})`, () => {
        d.merkmale.push({ id: 'm' + uid(), level: l.id, text: 'Neues Merkmal', fb: '', link: null, tone: ['sg', 'gut', 'befr'].includes(l.id) ? 'gelungen' : 'arbeiten' });
        render();
      }, 'ghost small')));
  });
  const s = setInfo(tab);
  const otherId = s.stufe === 'sek1' ? 'pb-sek2' : 'pb-sek1';
  return [
    h('p.small.muted', 'Diese Merkmale erscheinen in „Stunde einschätzen“. Die Stufe zählt mit ihrem Punktwert für den Durchschnitt. Verknüpfte Merkmale zählen zusätzlich als Eintrag der Kategorie in dieser Stunde. Im Feedback steht {freq} für das Häufigkeitswort (keine Zahlen).'),
    rows,
    h('div.btnrow.left', btn(`Merkmale von ${STUFE_LABELS[s.stufe === 'sek1' ? 'sek2' : 'sek1']} übernehmen`, () => {
      const src = S.data.settings.werte[otherId];
      d.merkmale = clone(Array.isArray(src && src.merkmale) ? src.merkmale : defaultMerkmale());
      toast('Übernommen – noch nicht gespeichert.');
      render();
    }, 'ghost')),
  ];
}

function groupCard(tab, gr) {
  const body = [];
  if (gr.fields) body.push(h('div.wgrid', gr.fields.map(f => stepper(tab, f))));
  if (gr.select) body.push(selectField(tab, gr));
  if (gr.afb) body.push(h('p.small.muted', 'Welche Stufe als Stunde mit Beitrag zählt und auf welchem Niveau. Gibt es in der Stunde auch Redebeiträge, gilt das höhere Niveau.'), afbRows(tab, gr));
  if (gr.merkmale) body.push(merkmaleEditor(tab, gr));
  if (gr.severity) body.push(h('p.small.muted', 'Jede Kategorie zählt einzeln nach ihrer Häufigkeit mit den Abzügen „leicht“ oder „schwer“.'), severityRows(tab, gr));
  if (gr.orderText) body.push(h('p.small.muted', `Reihenfolge: ${gr.orderText}.`));
  return h('section.card.werte-group', h('h3', gr.title), body);
}

// ---------- Speichern, Verwerfen, Zurücksetzen ----------

async function saveTab(tab) {
  const draft = draftOf(tab);
  const groups = groupsFor(tab);
  const changes = diffGroups(groups, current(tab), draft);
  if (!changes.length) { toast('Keine Änderungen.'); return false; }
  const warn = validateGroups(groups, draft);
  const impact = impactOf(tab, draft);
  const label = (TABS.find(t => t.id === tab) || {}).label;
  const body = h('div.werte-preview',
    warn.length ? h('div.warnbox', h('strong', 'Bitte prüfen:'), h('ul', warn.map(w => h('li', w)))) : null,
    h('p', h('strong', `Diese Änderung betrifft ${plural(impact.students, 'Schüler:in', 'Schüler:innen')} in laufenden Zeiträumen`),
      impact.students ? `; bei ${impact.changed} ändert sich der aktuelle Vorschlag.` : '.'),
    h('h4', `Geänderte Werte (${label})`),
    h('ul', changes.map(c => h('li', `${c.label}: ${fmt(c.from)} → ${fmt(c.to)}`))),
    ...(ex => (ex.length ? [h('h4', 'Beispielrechnung'), h('ul', ex.map(x => h('li', `${x.text} → ${x.now} (bisher ${x.old})`)))] : []))(exampleList(tab, draft).filter(x => x.old !== x.now).slice(0, 4)),
    h('p.muted.small', 'Laufende Zeiträume werden sofort neu berechnet. Abgeschlossene Zeiträume und bestätigte Noten bleiben unverändert.'));
  if (!await confirmDialog(body, { ok: warn.length ? 'Trotzdem speichern' : 'Speichern', title: `Bewertungswerte ${label} speichern` })) return false;
  const st = S.data.settings;
  if (tab === 'shared') { st.freq = clone(draft.freq); st.keys = clone(draft.keys); }
  else st.werte[tab] = clone(draft);
  if (!Array.isArray(st.werteLog)) st.werteLog = [];
  st.werteLog.push({ ts: Date.now(), set: tab, label, changes: changes.map(c => ({ label: c.label, from: c.from, to: c.to })) });
  delete state.drafts[tab];
  save();
  render();
  toast(impact.students ? `Gespeichert – ${plural(impact.students, 'Schüler:in', 'Schüler:innen')} neu berechnet.` : 'Gespeichert.');
  return true;
}

async function resetTab(tab) {
  const prev = state.drafts[tab];
  state.drafts[tab] = tab === 'shared' ? { freq: defaultFreq(), keys: defaultKeys() } : defaultWerteSet(tab);
  if (!changesOf(tab).length) {
    state.drafts[tab] = prev;
    toast('Es gelten bereits die Standardwerte.');
    return;
  }
  const ok = await saveTab(tab);
  if (!ok) { state.drafts[tab] = prev; render(); }
}

// ---------- Seite ----------

function logSection() {
  const log = [...(S.data.settings.werteLog || [])].reverse();
  return h('details.card.werte-log',
    h('summary', `Änderungsverlauf (${log.length})`),
    log.length
      ? log.map(e => h('div.log-entry',
        h('div', h('strong', fmtTimestamp(e.ts)), ` · ${e.label || e.set}`),
        h('ul', (e.changes || []).map(c => h('li', `${c.label}: ${fmt(c.from)} → ${fmt(c.to)}`)))))
      : h('p.muted', 'Noch keine Änderungen.'));
}

export function renderWerte(root, v) {
  if (state.view !== v) { state.view = v; state.drafts = {}; }
  const tab = TABS.some(t => t.id === state.tab) ? state.tab : TABS[0].id;
  const dirty = dirtyTabs();

  root.append(topbar({
    left: h('button.btn.ghost.back', {
      type: 'button',
      onClick: async () => {
        if (dirtyTabs().length && !await confirmDialog('Nicht gespeicherte Änderungen verwerfen?', { ok: 'Verwerfen', danger: true })) return;
        go({ name: 'settings' });
      },
    }, '‹ Einstellungen'),
    title: 'Bewertungswerte',
  }));
  const main = h('main.content.settings.werte');
  root.append(main);

  main.append(h('nav.tabs.werte-tabs', TABS.map(t => h('button.tab' + (t.id === tab ? '.active' : ''), {
    type: 'button', onClick: () => { state.tab = t.id; render(); },
  }, t.label + (dirty.includes(t.id) ? ' •' : '')))));

  const draft = draftOf(tab);
  const gs = groupsOfSet(tab);
  if (tab === 'shared') {
    main.append(h('p.hint', 'Gilt für alle Fächer und Stufen. Sek II zeigt die Notenpunkte direkt; der Notenschlüssel wird für Sek I verwendet (nur „ab“-Angaben, darunter Note 6).'));
  } else {
    const s = setInfo(tab);
    main.append(h('p.hint', `Gilt für alle Lerngruppen ${SUBJECT_NAMES[s.fach]} · ${STUFE_LABELS[s.stufe]}: `,
      h('strong', gs.length ? gs.map(groupName).join(', ') : 'zurzeit keine'),
      '. Die Stufe einer Lerngruppe lässt sich unter „Klassen und Fächer“ oder in der Schülerliste ändern.'));
  }

  const changes = changesOf(tab);
  const warn = validateGroups(groupsFor(tab), draft);
  const actions = h('div.card.werte-actions',
    changes.length
      ? h('p', h('strong', `${plural(changes.length, 'Änderung', 'Änderungen')} noch nicht gespeichert.`), ' Erst „Speichern“ übernimmt sie und rechnet neu.')
      : h('p.muted', 'Keine offenen Änderungen. Werte mit + / − oder direkt eingeben, dann speichern.'),
    warn.length ? h('div.warnbox', h('ul', warn.map(w => h('li', w)))) : null,
    h('div.btnrow.left',
      btn('Speichern …', () => saveTab(tab), 'primary', { disabled: !changes.length }),
      btn('Änderungen verwerfen', () => { delete state.drafts[tab]; render(); }, 'ghost', { disabled: !changes.length }),
      btn('Auf Standardwerte zurücksetzen …', () => resetTab(tab), 'ghost danger'),
      tab !== 'shared' && btn('Bewertungsmaßstab ansehen', () => presentScale(scaleView(setInfo(tab).fach, setInfo(tab).stufe)), 'ghost')));

  main.append(actions, exampleBox(tab, draft));
  for (const gr of groupsFor(tab)) main.append(groupCard(tab, gr));
  main.append(logSection());
}
