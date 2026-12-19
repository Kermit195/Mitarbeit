// Einstellungen: Klassen/Fächer, Kategorien je Fach, Allgemeines, Sicherheit, Sicherung

import { h, uid, fmtTimestamp } from '../util.js';
import {
  S, save, flush, addClass, newGroup, groupsOfClass, resetGroup, wipeAll, SCHEMA_VERSION,
  changePin, changeBackupPassword, hasLegacyCopy, readLegacyCopy, replaceData, preMigrationVersions, readPreMigration,
} from '../model.js';
import { go, render } from '../nav.js';
import { topbar, btn, formDialog, confirmDialog, alertDialog, toast } from '../ui.js';
import {
  SUBJECT_NAMES, SUBJECT_ORDER, SYSTEM_CATS, GRADE_WORDS, FREQ, FREQ_LABELS, sportConfig, pbConfig,
  defaultKeys, defaultOfficial, defaultFreq, defaultDeductions, defaultFreqWords,
} from '../defaults.js';
import { scaleView } from '../explain.js';
import { presentScale } from './present.js';
import { weakPin } from './pinpad.js';
import { swState, checkForUpdate, applyUpdate } from '../sw-client.js';
import { clearUndo } from '../undo.js';
import { createBackupFlow, restoreFlow } from './backupui.js';
import { copyStudents } from './students.js';

const openSections = new Set(['Sicherung']);

function section(title, body) {
  const d = h('details.card.set-sec', { open: openSections.has(title) }, h('summary', title), h('div.set-body', body));
  d.addEventListener('toggle', () => { if (d.open) openSections.add(title); else openSections.delete(title); });
  return d;
}

const field = (label, input, help) => h('label.field', h('span', label), input, help && h('small', help));

function numInput(value, onSet, attrs = {}) {
  return h('input', {
    type: 'number', value, inputmode: 'decimal', ...attrs,
    onChange: e => {
      const v = Number(String(e.target.value).replace(',', '.'));
      if (Number.isFinite(v)) { onSet(v); save(); } else e.target.value = value;
    },
  });
}
function textInput(value, onSet, attrs = {}) {
  return h('input', { type: 'text', value: value || '', autocomplete: 'off', ...attrs, onChange: e => { onSet(e.target.value.trim()); save(); } });
}
function textArea(value, onSet, rows = 3) {
  const ta = h('textarea', { rows, onChange: e => { onSet(e.target.value); save(); } });
  ta.value = value || '';
  return ta;
}
function check(label, value, onSet) {
  return h('label.check', h('input', { type: 'checkbox', checked: !!value, onChange: e => onSet(e.target.checked, e.target) }), h('span', label));
}

export function renderSettings(root) {
  root.append(topbar({
    left: h('button.btn.ghost.back', { type: 'button', onClick: () => go({ name: 'start' }) }, '‹ Klassen'),
    title: 'Einstellungen',
  }));
  const main = h('main.content.settings');
  root.append(main);
  main.append(
    section('Sicherung', backupSection()),
    section('Klassen und Fächer', classesSection()),
    section('Notenschlüssel, Häufigkeiten, Abzüge, Definitionen', keysSection()),
    section('Fach Sport: Einsatzstufen, Zuschläge, Kategorien, Textbausteine', subjectSection('sport')),
    section('Fach Politische Bildung: Grundwert, Zuschläge, Kategorien, Textbausteine', subjectSection('pb')),
    section('Allgemein: Sperre, Sicherung, Klingelzeiten', generalSection()),
    section('PIN und Sicherungspasswort', securitySection()),
    section('Schuljahr abschließen', yearEndSection()),
    section('Über die App und Datenschutz', aboutSection()));
}

// ---------- Sicherung ----------

function backupSection() {
  const lb = S.data.settings.lastBackup;
  return [
    h('p', 'Letzte Sicherung: ', h('strong', lb ? fmtTimestamp(lb) : 'noch keine')),
    h('p.muted', 'Die Sicherungsdatei ist mit dem Sicherungspasswort verschlüsselt. Zum Laden wird das Sicherungspasswort benötigt, das beim Erstellen galt (bei Sicherungen aus Version 1: das damalige App-Passwort).'),
    h('div.btnrow.left', btn('Sicherung erstellen', createBackupFlow, 'primary'), btn('Sicherung laden …', restoreFlow, 'ghost')),
  ];
}

// ---------- Klassen ----------

function classesSection() {
  const d = S.data;
  const classes = [...d.classes].sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
  const rows = classes.map(cls => {
    const has = f => groupsOfClass(cls.id).some(g => g.fach === f);
    return h('div.classrow',
      textInput(cls.name, v => { if (v) cls.name = v; }, { 'aria-label': 'Klassenname' }),
      check('Sek II (Notenpunkte)', cls.sek2, v => { cls.sek2 = v; save(); }),
      SUBJECT_ORDER.map(f => check(SUBJECT_NAMES[f], has(f), (on, el) => toggleSubject(cls, f, on, el))),
      btn('Löschen', () => deleteClass(cls), 'ghost danger'));
  });
  return [
    h('p.muted', 'Jede Kombination aus Klasse und Fach ist eine eigene Lerngruppe mit eigener Schülerliste, eigenen Einträgen und Noten.'),
    rows,
    h('div.btnrow.left', btn('＋ Klasse hinzufügen', addClassDialog, 'primary')),
  ];
}

async function toggleSubject(cls, fach, on, el) {
  const d = S.data;
  if (on) {
    const g = newGroup(cls.id, fach);
    const sib = groupsOfClass(cls.id).find(x => x.students.length);
    if (sib && await confirmDialog(`Schülerliste aus ${cls.name} ${SUBJECT_NAMES[sib.fach]} übernehmen?`, { ok: 'Übernehmen', cancel: 'Leer anlegen' })) {
      copyStudents(sib, g);
    }
    d.groups.push(g);
    save();
    render();
    return;
  }
  const g = groupsOfClass(cls.id).find(x => x.fach === fach);
  if (!g) return;
  if (g.students.length || g.entries.length) {
    const ok = await confirmDialog(`${cls.name} ${SUBJECT_NAMES[fach]} entfernen? ${g.students.length} Schüler:innen und ${g.entries.length} Einträge dieser Lerngruppe werden gelöscht.`, { ok: 'Entfernen', danger: true });
    if (!ok) { el.checked = true; return; }
  }
  d.groups = d.groups.filter(x => x !== g);
  delete d.settings.lastGroup[cls.id];
  clearUndo();
  save();
  render();
}

async function addClassDialog() {
  const res = await formDialog({
    title: 'Klasse hinzufügen',
    fields: [
      { name: 'name', label: 'Name', required: true, placeholder: 'z. B. 10c oder 11 GK' },
      { name: 'sek2', label: 'Sek II (Notenpunkte 0–15)', type: 'checkbox', value: false },
      { name: 'sport', label: 'Sport', type: 'checkbox', value: false },
      { name: 'pb', label: 'Politische Bildung', type: 'checkbox', value: false },
    ],
    ok: 'Hinzufügen',
    validate: o => (o.sport || o.pb ? null : 'Bitte mindestens ein Fach wählen.'),
  });
  if (!res) return;
  addClass(S.data, res.name, SUBJECT_ORDER.filter(f => res[f]), res.sek2);
  save();
  render();
}

async function deleteClass(cls) {
  const gs = groupsOfClass(cls.id);
  const n = gs.reduce((a, g) => a + g.entries.length, 0);
  const ok = await confirmDialog(`Klasse ${cls.name} mit allen Lerngruppen löschen? ${n} Einträge gehen verloren.`, { ok: 'Löschen', danger: true });
  if (!ok) return;
  S.data.groups = S.data.groups.filter(g => g.classId !== cls.id);
  S.data.classes = S.data.classes.filter(c => c !== cls);
  clearUndo();
  save();
  render();
}

// ---------- Fächer ----------

const pts = (v, set, attrs = {}) => numInput(v, x => set(Math.round(x * 10) / 10), { step: 1, ...attrs });
const effectSelect = (value, onSet, options) => {
  const s = h('select', { onChange: e => { onSet(e.target.value || undefined); save(); } },
    options.map(([v, l]) => h('option', { value: v }, l)));
  s.value = value || '';
  return s;
};
const EFFECT_OPTIONS = [['', 'ohne Wirkung'], ['plus', 'Plus (Zuschlag)'], ['leicht', 'Abzug leicht'], ['schwer', 'Abzug schwer']];
const freqRow = (obj, label, keys = FREQ) => h('div.points-row',
  keys.map(k => field(`${label} ${FREQ_LABELS[k]}`, pts(obj[k], v => { obj[k] = v; }))));

function subjectSection(fach) {
  const cfg = S.data.settings.subjects[fach];
  const th = cfg.thresholds;
  const parts = [];

  parts.push(h('div.btnrow.left', btn('Bewertungsmaßstab anzeigen (Sek I)', () => presentScale(scaleView(fach, false)), 'ghost'),
    btn('Bewertungsmaßstab anzeigen (Sek II)', () => presentScale(scaleView(fach, true)), 'ghost')));

  if (fach === 'sport') {
    const stufe = cfg.cats.find(c => c.id === 'einsatzstufe');
    parts.push(h('h3', 'Grundwert: Einsatzstufen (Notenpunkte)'));
    const defSel = h('select', { onChange: e => { cfg.defaultLevel = e.target.value; save(); } }, stufe.levels.map(l => h('option', { value: l.id }, l.label)));
    defSel.value = cfg.defaultLevel;
    parts.push(field('Standardstufe (Stunde ohne Einsatz-Eintrag)', defSel));
    for (const l of stufe.levels) {
      parts.push(h('details.cat-edit', h('summary', h('span', `${l.label} – ${l.pts} Punkte`), h('small', l.desc || '')),
        h('div.set-body',
          field('Bezeichnung', textInput(l.label, v => { if (v) l.label = v; })),
          field('Notenpunkte', pts(l.pts, v => { l.pts = v; }, { min: 0, max: 15 })),
          field('Beschreibung (Bewertungsmaßstab)', textArea(l.desc, v => { l.desc = v; }, 2)),
          field('Feedback-Satz (Du-Form)', textArea(l.fb, v => { l.fb = v; }, 2)),
          field('Ziel-Satz (wenn diese Stufe die nächstbessere ist)', textArea(l.ziel, v => { l.ziel = v; }, 2)))));
    }
    // Textbausteine: jeder gehört zu einer Stufe und hat deren Punktwert („Stunde einschätzen“ = Durchschnitt)
    parts.push(h('h3', 'Textbausteine der Einsatzstufen'));
    parts.push(h('p.muted.small', 'Jeder Baustein hat die Stufe und damit den Punktwert, unter der er steht. Bei „Stunde einschätzen“ zählt der Durchschnitt der gewählten Bausteine. Der Feedback-Satz ({freq} = Häufigkeitswort) erscheint unter „Das ist dir gelungen“ oder „Daran kannst du arbeiten“.'));
    if (!Array.isArray(stufe.reasons)) stufe.reasons = [];
    const levelSelect = r => {
      const s = h('select', { onChange: e => { r.level = e.target.value; save(); render(); } }, stufe.levels.map(l => h('option', { value: l.id }, `${l.label} (${l.pts})`)));
      s.value = r.level;
      return s;
    };
    const toneSelect = r => {
      const s = h('select', { onChange: e => { r.tone = e.target.value; save(); } }, h('option', { value: 'gelungen' }, 'Das ist dir gelungen'), h('option', { value: 'arbeiten' }, 'Daran kannst du arbeiten'));
      s.value = r.tone || 'arbeiten';
      return s;
    };
    for (const l of stufe.levels) {
      const list = stufe.reasons.filter(r => r.level === l.id);
      parts.push(h('details.cat-edit', h('summary', h('span', `Bausteine „${l.label}“ (${l.pts} Punkte)`), h('small', `${list.length} ${list.length === 1 ? 'Baustein' : 'Bausteine'}`)),
        h('div.set-body',
          list.map(r => h('div.points-row',
            field('Baustein', textInput(r.text, v => { if (v) r.text = v; })),
            field('Stufe', levelSelect(r)),
            field('Feedback-Satz', textInput(r.fb, v => { r.fb = v; })),
            field('Im Feedback unter', toneSelect(r)),
            h('div.btnrow.left', btn('Entfernen', () => { stufe.reasons = stufe.reasons.filter(x => x !== r); save(); render(); }, 'ghost danger')))),
          h('div.btnrow.left', btn('＋ Baustein', () => {
            const def = stufe.levels.find(x => x.id === cfg.defaultLevel);
            stufe.reasons.push({ id: 'r' + uid(), level: l.id, tone: Number(l.pts) >= Number(def ? def.pts : 8) ? 'gelungen' : 'arbeiten', text: 'Neuer Baustein', fb: 'Du hast {freq} …' });
            save(); render();
          }, 'ghost')))));
    }
    const orphans = stufe.reasons.filter(r => !stufe.levels.some(l => l.id === r.level));
    if (orphans.length) {
      parts.push(h('p.warnbox', `Ohne gültige Stufe: ${orphans.map(r => r.text).join(', ')}`), h('div.btnrow.left', btn('Der Standardstufe zuordnen', () => { for (const r of orphans) r.level = cfg.defaultLevel; save(); render(); }, 'ghost')));
    }
    parts.push(h('h3', 'Zuschlag: Stunden mit mindestens einem Plus-Eintrag'));
    parts.push(freqRow(cfg.plusBonus, 'Zuschlag'));
    parts.push(field('Feedback-Satz ({freq}, {liste})', textArea(cfg.plusFb.gelungen, v => { cfg.plusFb.gelungen = v; }, 2)));
    parts.push(field('Ziel-Satz', textArea(cfg.plusFb.ziel, v => { cfg.plusFb.ziel = v; }, 2)));
    parts.push(h('h3', 'Unentschuldigte Befreiung'));
    parts.push(h('div.points-row',
      field('Abzugskategorie', effectSelect(cfg.unexcused.effect, v => { cfg.unexcused.effect = v || 'schwer'; }, EFFECT_OPTIONS.slice(2))),
      field('Feedback-Satz', textArea(cfg.unexcused.fb, v => { cfg.unexcused.fb = v; }, 2)),
      field('Ziel-Satz', textArea(cfg.unexcused.ziel, v => { cfg.unexcused.ziel = v; }, 2))));
  } else {
    parts.push(h('h3', 'Grundwert: Beteiligung (Stunden mit mindestens einem Beitrag)'));
    parts.push(h('div.points-row', ['keine', ...FREQ].map(k => field(k === 'keine' ? 'keine' : FREQ_LABELS[k], pts(cfg.baseByFreq[k], v => { cfg.baseByFreq[k] = v; }, { min: 0, max: 15 })))));
    parts.push(field('Feedback-Satz bei mehrfacher oder häufigerer Beteiligung ({freq})', textArea(cfg.baseFb.gelungen, v => { cfg.baseFb.gelungen = v; }, 2)));
    parts.push(field('Feedback-Satz bei keiner/vereinzelter Beteiligung', textArea(cfg.baseFb.arbeiten, v => { cfg.baseFb.arbeiten = v; }, 2)));
    parts.push(field('Ziel-Satz', textArea(cfg.baseFb.ziel, v => { cfg.baseFb.ziel = v; }, 2)));
    parts.push(h('h3', 'Zuschlag Qualität (AFB II/III)'));
    parts.push(h('div.points-row',
      field('mehrfach AFB II/III', pts(cfg.quality.mehrfach, v => { cfg.quality.mehrfach = v; })),
      field('häufig (oder öfter) AFB II/III', pts(cfg.quality.haeufigII, v => { cfg.quality.haeufigII = v; })),
      field('häufig (oder öfter) AFB III – statt, nicht zusätzlich', pts(cfg.quality.haeufigIII, v => { cfg.quality.haeufigIII = v; }))));
    parts.push(field('Feedback-Satz AFB II/III ({freq})', textArea(cfg.qualityFb.ii, v => { cfg.qualityFb.ii = v; }, 2)));
    parts.push(field('Feedback-Satz AFB III ({freq})', textArea(cfg.qualityFb.iii, v => { cfg.qualityFb.iii = v; }, 2)));
    parts.push(field('Ziel-Satz', textArea(cfg.qualityFb.ziel, v => { cfg.qualityFb.ziel = v; }, 2)));
    parts.push(h('h3', 'Zuschlag Respekt und Fairness + / Kommunikation und Zusammenarbeit + (gemeinsam)'));
    parts.push(freqRow(cfg.extraBonus, 'Zuschlag'));
    parts.push(field('Feedback-Satz ({freq})', textArea(cfg.extraFb.gelungen, v => { cfg.extraFb.gelungen = v; }, 2)));
    parts.push(field('Ziel-Satz', textArea(cfg.extraFb.ziel, v => { cfg.extraFb.ziel = v; }, 2)));
    parts.push(h('h3', 'Schriftliche Aufgaben'));
    parts.push(h('div.points-row',
      field('Zuschlag bei überwiegend „+“', pts(cfg.written.plusBonus, v => { cfg.written.plusBonus = v; })),
      field('„−“ und „nicht abgegeben“', effectSelect(cfg.written.minus.effect, v => { cfg.written.minus.effect = v || 'leicht'; }, EFFECT_OPTIONS.slice(2)))));
    parts.push(field('Feedback-Satz bei überwiegend „+“', textArea(cfg.written.fbPlus, v => { cfg.written.fbPlus = v; }, 2)));
    parts.push(field('Feedback-Satz bei „−“/nicht abgegeben ({freq})', textArea(cfg.written.minus.fb, v => { cfg.written.minus.fb = v; }, 2)));
    parts.push(field('Arten schriftlicher Aufgaben (eine pro Zeile)', textArea(cfg.written.arts.join('\n'), v => {
      const arts = v.split('\n').map(s => s.trim()).filter(Boolean);
      if (arts.length) cfg.written.arts = arts;
    }, 4)));
  }

  parts.push(h('h3', 'Kategorien'));
  parts.push(h('p.muted', 'Wirkung jeder Kategorie, Feedback-Satz ({freq} = Häufigkeitswort) und Ziel-Satz. Änderungen wirken sofort auf alle nicht bestätigten Noten.'));
  for (const c of cfg.cats) if (c.kind !== 'notiz' && c.kind !== 'base') parts.push(catEditor(fach, cfg, c));
  parts.push(h('div.btnrow.left', btn('＋ Kategorie hinzufügen', () => {
    const sec = fach === 'sport' ? 'abzug' : 'weitere';
    cfg.cats.push({ id: 'c' + uid(), label: 'Neue Kategorie', section: sec, minus: 'leicht', custom: true, subs: [], fb: 'Bei „Neue Kategorie“ gab es {freq} Abzüge.', ziel: 'Achte auf „Neue Kategorie“.' });
    save();
    render();
  }, 'ghost')));

  parts.push(h('h3', 'Schwellen und Zeiträume'));
  parts.push(field('Häufungshinweis ab dem … gleichen Minus-Eintrag im Zeitraum', numInput(th.haeufung, v => { th.haeufung = Math.max(2, Math.round(v)); }, { min: 2, max: 20 })));
  parts.push(field('Beobachtungslücke: weniger als … bewertende Einträge im Zeitraum', numInput(th.luecke, v => { th.luecke = Math.max(1, Math.round(v)); }, { min: 1, max: 50 })));
  parts.push(field('Vorgeschlagene Dauer neuer Zeiträume (Wochen)', numInput(cfg.periodWeeks, v => { cfg.periodWeeks = Math.min(30, Math.max(1, Math.round(v))); }, { min: 1, max: 30 })));

  parts.push(h('h3', 'Feedback-Rahmen'));
  const fr = cfg.feedback;
  for (const [k, label] of [['gelungen', 'Überschrift „gelungen“'], ['arbeiten', 'Überschrift „arbeiten“'], ['ziel', 'Überschrift „Ziel“'], ['zielIntro', 'Einleitung des Ziels'], ['zielHalten', 'Ziel bei bester Note'], ['abweichung', 'Satz bei abweichender Note ({begruendung})'], ['nichtsGelungen', 'Ersatzsatz „gelungen“'], ['nichtsArbeiten', 'Ersatzsatz „arbeiten“']]) {
    parts.push(field(label, textInput(fr[k], v => { fr[k] = v; })));
  }

  parts.push(h('h3', 'Fachliche Notenbeschreibungen (Bewertungsmaßstab)'));
  if (fach === 'sport') {
    for (const n of [1, 2, 3, 4, 5, 6]) parts.push(field(`Note ${n} (${GRADE_WORDS[n]})`, textArea(cfg.gradeDesc[n], v => { cfg.gradeDesc[n] = v; }, 2)));
  } else {
    for (const a of cfg.areas) {
      const d = cfg.gradeDesc[a.id] || (cfg.gradeDesc[a.id] = {});
      parts.push(h('details.cat-edit', h('summary', h('span', a.label), h('small', 'Beschreibungen für die Noten 1–6')),
        h('div.set-body', [1, 2, 3, 4, 5, 6].map(n => field(`Note ${n} (${GRADE_WORDS[n]})`, textArea(d[n], v => { d[n] = v; }, 2))))));
    }
  }

  parts.push(h('div.btnrow.left', btn(`${SUBJECT_NAMES[fach]}: alles auf Standard zurücksetzen`, async () => {
    if (!await confirmDialog('Stufen, Punktwerte, Kategorien, Textbausteine, Beschreibungen und Schwellen dieses Fachs auf den Standard zurücksetzen? Einträge bleiben erhalten.', { ok: 'Zurücksetzen', danger: true })) return;
    S.data.settings.subjects[fach] = fach === 'sport' ? sportConfig() : pbConfig();
    save();
    render();
  }, 'ghost danger')));
  return parts;
}

// Notenschlüssel, Häufigkeiten, Abzüge, Häufigkeitswörter und amtliche Definitionen (beide Fächer)
function keysSection() {
  const st = S.data.settings;
  const k = st.keys;
  const sek1 = h('div.key-grid',
    [...k.sek1].sort((a, b) => a.grade - b.grade).map(e => field(`Note ${e.grade} ab Punkten`, numInput(e.min, v => { e.min = Math.round(v); }, { step: 1, min: 0, max: 15 }))),
    h('div.field', h('span', 'Note 6'), h('div.key-below', 'darunter')));
  return [
    h('p.muted', 'Intern wird immer in Notenpunkten (0–15) gerechnet: Grundwert + Zuschläge − Abzüge, am Ende gerundet (ab ,5 auf). Sek II zeigt die Punkte, Sek I die Note. Alle Schlüssel nur mit Untergrenzen („ab“).'),
    h('h4', 'Sek I: Note aus Notenpunkten'), sek1,
    h('h4', 'Häufigkeitsskala (Obergrenzen in % der gewerteten Stunden; genau eine Stunde = vereinzelt)'),
    h('div.points-row', ['vereinzelt', 'mehrfach', 'haeufig', 'regelmaessig'].map(f => field(`${FREQ_LABELS[f]} bis %`, numInput(st.freq[f], v => { st.freq[f] = v; }, { step: 1, min: 0, max: 100 })))),
    h('h4', 'Abzüge je Kategorie (nach Häufigkeit)'),
    freqRow(st.deductions.leicht, 'leicht'),
    freqRow(st.deductions.schwer, 'schwer'),
    h('h4', 'Häufigkeitswörter im Feedback'),
    h('div.points-row', FREQ.map(f => field(FREQ_LABELS[f], textInput(st.freqWords[f], v => { if (v) st.freqWords[f] = v; })))),
    field('Vorschlag gilt als „vorläufig“, solange weniger als … gewertete Stunden vorliegen',
      numInput(st.minLessons, v => { st.minLessons = Math.min(20, Math.max(1, Math.round(v))); }, { min: 1, max: 20 })),
    h('h4', 'Amtliche Notendefinitionen (Du-Form, im Feedback)'),
    [1, 2, 3, 4, 5, 6].map(n => field(`${n} (${GRADE_WORDS[n]})`, textArea(st.official[n], v => { st.official[n] = v; }, 2))),
    field('Sek II, 4 Punkte (schwach ausreichend)', textArea(st.official.sek2_4, v => { st.official.sek2_4 = v; }, 2)),
    h('div.btnrow.left', btn('Auf Standard zurücksetzen', async () => {
      if (!await confirmDialog('Notenschlüssel, Häufigkeitsskala, Abzugstabelle, Häufigkeitswörter und Definitionen auf den Standard zurücksetzen?', { ok: 'Zurücksetzen', danger: true })) return;
      Object.assign(st, { keys: defaultKeys(), freq: defaultFreq(), deductions: defaultDeductions(), freqWords: defaultFreqWords(), official: defaultOfficial() });
      save(); render();
    }, 'ghost danger')),
  ];
}

function catEditor(fach, cfg, c) {
  const effOf = x => ({ plus: 'Plus', beitrag: 'Beitrag', leicht: 'leicht', schwer: 'schwer' }[x] || '–');
  const desc = c.neutral ? 'wertungsfrei'
    : c.levels ? c.levels.map(l => `${l.label}: ${effOf(l.effect)}`).join(' · ')
      : [c.plus && 'Plus', c.minus && `Abzug ${c.minus}`].filter(Boolean).join(' / ');
  const body = [field('Bezeichnung', textInput(c.label, v => { if (v) c.label = v; }))];
  if (!c.neutral && !c.kind) {
    body.push(field('Abschnitt im Eintragsmenü', (() => {
      const s = h('select', { onChange: e => { c.section = e.target.value; save(); } },
        cfg.sections.filter(x => x.id !== 'anwesenheit' && x.id !== 'sonder').map(x => h('option', { value: x.id }, x.label)));
      s.value = c.section;
      return s;
    })()));
  }
  if (c.levels && c.id !== 'rede') {
    for (const l of c.levels) {
      body.push(h('div.points-row',
        field(`„${l.label}“: Wirkung`, effectSelect(l.effect, v => { l.effect = v; }, c.id === 'hausaufgaben' ? [...EFFECT_OPTIONS.slice(0, 1), ['beitrag', 'zählt als Beitrag'], ...EFFECT_OPTIONS.slice(2)] : EFFECT_OPTIONS)),
        l.effect === 'leicht' || l.effect === 'schwer' ? field('Feedback-Satz', textInput(l.fb, v => { l.fb = v; })) : (l.effect === 'plus' ? field('Satzteil in der Plus-Liste', textInput(l.fb, v => { l.fb = v; })) : null),
        l.effect === 'leicht' || l.effect === 'schwer' ? field('Ziel-Satz', textInput(l.ziel, v => { l.ziel = v; })) : null));
    }
  } else if (!c.neutral && !c.levels) {
    body.push(h('div.points-row',
      c.kind === 'zero' ? null : check('Plus möglich (Zuschlag)', c.plus, v => { c.plus = v || undefined; save(); }),
      field('Minus', effectSelect(c.minus, v => { c.minus = v; }, [['', 'kein Minus'], ['leicht', 'Abzug leicht'], ['schwer', 'Abzug schwer']]))));
    if (c.plus && fach === 'sport') body.push(field('Satzteil in der Plus-Liste (z. B. „mit fachlichen Beiträgen“)', textInput(typeof c.fb === 'string' && !c.minus ? c.fb : c.plusFb, v => { if (c.minus) c.plusFb = v; else c.fb = v; })));
    if (c.minus) {
      body.push(field('Feedback-Satz bei Abzug ({freq})', textInput(c.fb, v => { c.fb = v; })));
      body.push(field('Ziel-Satz', textInput(c.ziel, v => { c.ziel = v; })));
    }
  }
  if (c.id !== 'abwesend' && c.id !== 'befreit' && c.kind !== 'passive') {
    body.push(field('Unterkategorien (eine pro Zeile, optional)', textArea((c.subs || []).join('\n'), v => {
      c.subs = v.split('\n').map(s => s.trim()).filter(Boolean);
    }, 3)));
  }
  body.push(field('Hinweis im Eintragsmenü (optional)', textInput(c.hint, v => { c.hint = v; })));
  if (c.id !== 'abwesend') body.push(check('Im Eintragsmenü ausblenden', c.hidden, v => { c.hidden = v; save(); }));
  if (!SYSTEM_CATS.includes(c.id) && c.custom) {
    body.push(h('div.btnrow.left', btn('Kategorie löschen', async () => {
      const used = S.data.groups.some(g => g.fach === fach && g.entries.some(e => e.cat === c.id));
      const msg = used ? 'Diese Kategorie wird bereits verwendet. Die vorhandenen Einträge zählen dann nicht mehr zur Note. Besser „ausblenden“. Trotzdem löschen?' : 'Kategorie löschen?';
      if (!await confirmDialog(msg, { ok: 'Löschen', danger: true })) return;
      cfg.cats = cfg.cats.filter(x => x !== c);
      save(); render();
    }, 'ghost danger')));
  }
  return h('details.cat-edit', h('summary', h('span', c.label), h('small', desc + (c.hidden ? ' · ausgeblendet' : ''))), h('div.set-body', body));
}

// ---------- Allgemein ----------

function generalSection() {
  const st = S.data.settings;
  const bellText = st.bell.map(b => `${b.nr} ${b.start}-${b.end}`).join('\n');
  const bellErr = h('p.error');
  const bell = textArea(bellText, v => {
    const out = [];
    for (const line of v.split('\n').map(s => s.trim()).filter(Boolean)) {
      const m = line.match(/^(\d{1,2})\D+(\d{1,2}):(\d{2})\s*[-–]\s*(\d{1,2}):(\d{2})$/);
      if (!m) { bellErr.textContent = `Zeile nicht verstanden: „${line}“ (Format: 1 08:00-08:45)`; return; }
      const p2 = n => String(n).padStart(2, '0');
      out.push({ nr: Number(m[1]), start: `${p2(m[2])}:${m[3]}`, end: `${p2(m[4])}:${m[5]}` });
    }
    bellErr.textContent = '';
    st.bell = out.sort((a, b) => a.start.localeCompare(b.start));
  }, 8);
  return [
    field('Schuljahr (Anzeige)', textInput(st.schuljahr, v => { st.schuljahr = v; })),
    field('Automatische Sperre nach … Minuten ohne Bedienung', numInput(st.lockMinutes, v => { st.lockMinutes = Math.min(30, Math.max(1, Math.round(v))); }, { min: 1, max: 30 })),
    field('Erinnerung an Sicherung nach … Tagen', numInput(st.backupReminderDays, v => { st.backupReminderDays = Math.min(60, Math.max(1, Math.round(v))); }, { min: 1, max: 60 })),
    field('Klingelzeiten (eine Stunde pro Zeile, z. B. „1 08:00-08:45“)', bell, 'Damit wird bei jedem Eintrag die Stunde automatisch ermittelt.'),
    bellErr,
  ];
}

// ---------- PIN und Sicherungspasswort ----------

const pinField = (name, label) => ({ name, label, type: 'password', inputmode: 'numeric', maxlength: 4, required: true, placeholder: '4 Ziffern' });

function securitySection() {
  const legacyBox = h('div');
  preMigrationVersions().then(list => {
    for (const n of list) {
      legacyBox.append(
        h('h3', `Stand vor dem Update (Datenformat ${n})`),
        h('p.muted', 'Vor der Umstellung des Datenformats wurde automatisch eine verschlüsselte Kopie angelegt. Beim Wiederherstellen wird sie erneut migriert; die aktuellen Daten werden ersetzt.'),
        h('div.btnrow.left', btn(`Stand vor dem Update (Format ${n}) wiederherstellen …`, async () => {
          if (!await confirmDialog(h('div', h('p.warnbox', 'Alle Einträge seit dem Update gehen verloren. Vorher eine Sicherung erstellen!'),
            h('p', 'Aktuelle Daten wirklich durch den Stand vor dem Update ersetzen?')), { ok: 'Ersetzen', danger: true })) return;
          clearUndo();
          await replaceData(await readPreMigration(n));
          toast('Stand vor dem Update wiederhergestellt.');
          go({ name: 'start' });
        }, 'ghost danger')));
    }
  });
  hasLegacyCopy().then(has => {
    if (!has) return;
    legacyBox.append(
      h('h3', 'Stand vor dem Update'),
      h('p.muted', 'Beim Umstieg auf Version 2 wurde eine interne Kopie der alten Daten angelegt. Sie lässt sich mit dem alten App-Passwort wiederherstellen; die aktuellen Daten werden dabei ersetzt.'),
      h('div.btnrow.left', btn('Stand vor dem Update wiederherstellen …', async () => {
        const res = await formDialog({
          title: 'Stand vor dem Update',
          intro: h('p.warnbox', 'Alle Einträge seit dem Update gehen verloren. Vorher eine Sicherung erstellen!'),
          fields: [{ name: 'pw', label: 'Altes App-Passwort', type: 'password', required: true }],
          ok: 'Weiter', danger: true,
        });
        if (!res) return;
        const data = await readLegacyCopy(res.pw);
        if (!data) { alertDialog('Falsches Passwort', 'Die Kopie konnte mit diesem Passwort nicht entschlüsselt werden.'); return; }
        if (!await confirmDialog('Aktuelle Daten wirklich durch den Stand vor dem Update ersetzen?', { ok: 'Ersetzen', danger: true })) return;
        clearUndo();
        await replaceData(data);
        toast('Stand vor dem Update wiederhergestellt.');
        go({ name: 'start' });
      }, 'ghost danger')));
  });
  return [
    h('p.muted', 'Die PIN entsperrt die App auf diesem iPad. Das Sicherungspasswort verschlüsselt die Sicherungsdateien.'),
    h('div.btnrow.left',
      btn('PIN ändern …', async () => {
        const res = await formDialog({
          title: 'PIN ändern',
          fields: [pinField('old', 'Bisherige PIN'), pinField('n1', 'Neue PIN'), pinField('n2', 'Neue PIN wiederholen')],
          validate: o => (!/^\d{4}$/.test(o.n1) ? 'Die PIN besteht aus genau 4 Ziffern.'
            : weakPin(o.n1) ? 'Diese PIN ist zu leicht zu erraten.'
              : o.n1 !== o.n2 ? 'Die neuen PINs stimmen nicht überein.' : null),
        });
        if (!res) return;
        if (await changePin(res.old, res.n1)) toast('PIN geändert.');
        else alertDialog('Nicht geändert', 'Die bisherige PIN ist falsch.');
      }, 'ghost'),
      btn('Sicherungspasswort ändern …', async () => {
        const res = await formDialog({
          title: 'Sicherungspasswort ändern',
          intro: h('p.warnbox', 'Gilt für alle neuen Sicherungen. Ältere Sicherungsdateien lassen sich nur mit dem damaligen Sicherungspasswort öffnen.'),
          fields: [
            { name: 'n1', label: 'Neues Sicherungspasswort (mind. 10 Zeichen)', type: 'password', required: true },
            { name: 'n2', label: 'Wiederholen', type: 'password', required: true },
          ],
          validate: o => (o.n1.length < 10 ? 'Mindestens 10 Zeichen.' : o.n1 !== o.n2 ? 'Die Passwörter stimmen nicht überein.' : null),
        });
        if (!res) return;
        await changeBackupPassword(res.n1);
        toast('Sicherungspasswort geändert. Bitte gleich eine neue Sicherung erstellen.');
      }, 'ghost')),
    legacyBox,
  ];
}

// ---------- Schuljahr abschließen ----------

function yearEndSection() {
  return [
    h('p', 'Löscht nach doppelter Bestätigung die Daten des Schuljahres von diesem Gerät. Vorher unbedingt eine Sicherung erstellen.'),
    h('div.btnrow.left', btn('Schuljahr abschließen …', yearEndFlow, 'danger')),
  ];
}

async function yearEndFlow() {
  const r1 = await formDialog({
    title: 'Schuljahr abschließen (1/2)',
    intro: h('div',
      h('p', 'Damit werden alle Schüler:innen, Einträge, Noten, Feedbacks, Sitzpläne und Aufgaben dauerhaft von diesem Gerät gelöscht.'),
      h('p.warnbox', 'Wurde eine aktuelle Sicherung erstellt? Ohne Sicherung sind die Daten unwiederbringlich verloren.')),
    fields: [{ name: 'keep', label: 'Klassen, Fächer und Einstellungen behalten (nur Schülerdaten löschen)', type: 'checkbox', value: true }],
    ok: 'Weiter', danger: true,
  });
  if (!r1) return;
  const r2 = await formDialog({
    title: 'Endgültig löschen? (2/2)',
    intro: r1.keep ? 'Alle Schülerdaten werden gelöscht. Klassen und Einstellungen bleiben.' : 'ALLE Daten einschließlich Passwort werden gelöscht. Die App startet danach neu.',
    fields: [{ name: 'w', label: 'Zur Bestätigung LÖSCHEN eintippen', required: true }],
    ok: 'Endgültig löschen', danger: true,
    validate: o => (o.w.toUpperCase() === 'LÖSCHEN' ? null : 'Bitte genau „LÖSCHEN“ eintippen.'),
  });
  if (!r2) return;
  clearUndo();
  if (r1.keep) {
    for (const g of S.data.groups) resetGroup(g);
    S.data.settings.lastBackup = null;
    S.data.settings.lastGroup = {};
    await flush();
    toast('Schuljahr abgeschlossen – Schülerdaten gelöscht.');
    go({ name: 'start' });
  } else {
    await wipeAll();
    go({ name: 'start' });
  }
}

// ---------- Über ----------

function aboutSection() {
  const ver = h('strong', swState.version || '–');
  return [
    h('p', 'App-Version: ', ver, ` · Datenformat: ${SCHEMA_VERSION}`),
    swState.waiting
      ? h('div.banner.update', h('span', 'Update verfügbar – vorher Sicherung erstellen.'), h('div.banner-actions', btn('Jetzt aktualisieren', applyUpdate, 'primary')))
      : h('div.btnrow.left', btn('Nach Update suchen', async () => {
        try { await checkForUpdate(); } catch { /* offline */ }
        setTimeout(() => { toast(swState.waiting ? 'Update gefunden.' : 'Keine neue Version gefunden.'); render(); }, 1500);
      }, 'ghost')),
    h('h3', 'Datenschutz'),
    h('ul.plain',
      h('li', 'Alle Daten liegen ausschließlich auf diesem Gerät (IndexedDB), verschlüsselt mit AES-GCM (256 Bit).'),
      h('li', 'Der Datenschlüssel ist doppelt gesichert: durch einen nicht exportierbaren, gerätegebundenen Schlüssel und durch die PIN (PBKDF2, SHA-256, 600.000 Durchläufe). Entsperrt liegt er nur im Arbeitsspeicher.'),
      h('li', 'Nach 5 falschen PIN-Eingaben gibt es eine steigende Wartezeit.'),
      h('li', 'Sicherungsdateien sind mit dem Sicherungspasswort verschlüsselt (PBKDF2 → AES-GCM).'),
      h('li', 'Keine Server, keine Cloud, keine KI-Dienste, keine Analyse, keine externen Schriften oder Bibliotheken. Eine strenge Content-Security-Policy verhindert Verbindungen zu fremden Servern.'),
      h('li', 'Automatische Sperre nach Inaktivität und beim Wechsel in den Hintergrund (nach 1 Minute).'),
      h('li', 'Pro Person werden nur Vorname und ggf. ein Initial gespeichert.')),
  ];
}
