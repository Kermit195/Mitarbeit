// Bewertungsmaßstab pro Fach – ohne Schülerdaten (Stufen, Kategorien, Häufigkeiten, Notenschlüssel, Beschreibungen)

import { h } from './util.js';
import { S, cfgFor } from './model.js';
import { GRADE_WORDS, FREQ, FREQ_LABELS } from './defaults.js';
import { catOf } from './grading.js';

const signed = x => (x > 0 ? `+${x}` : x < 0 ? `−${Math.abs(x)}` : '0');

// stufe: 'sek1' | 'sek2' – es gelten die aktuellen Bewertungswerte dieser Stufe
export function scaleView(fach, stufe) {
  const sek2 = stufe === 'sek2' || stufe === true;
  const st = S.data.settings;
  const cfg = cfgFor(fach, sek2 ? 'sek2' : 'sek1');
  const f = cfg.freq;
  const freqTable = h('table.scale-table', h('tbody',
    h('tr', h('td', 'vereinzelt'), h('td', `genau eine Stunde oder bis ${f.vereinzelt} % der gewerteten Stunden`)),
    h('tr', h('td', 'mehrfach'), h('td', `bis ${f.mehrfach} %`)),
    h('tr', h('td', 'häufig'), h('td', `bis ${f.haeufig} %`)),
    h('tr', h('td', 'regelmäßig'), h('td', `bis ${f.regelmaessig} %`)),
    h('tr', h('td', 'durchgehend'), h('td', `über ${f.regelmaessig} %`))));

  const dedTable = h('table.scale-table',
    h('thead', h('tr', h('th', ''), FREQ.map(k => h('th', FREQ_LABELS[k])))),
    h('tbody', ['leicht', 'schwer'].map(sev => h('tr', h('td', sev), FREQ.map(k => h('td', signed(Number(cfg.deductions[sev][k]))))))));

  const cats = { leicht: [], schwer: [], plus: [] };
  for (const c of cfg.cats) {
    if (c.hidden || c.neutral) continue;
    if (c.levels) for (const l of c.levels) { if (l.effect && cats[l.effect]) cats[l.effect].push(l.label === c.label ? c.label : `${c.label}${l.label === '+' ? ' +' : ` „${l.label}“`}`); }
    else {
      if (c.plus) cats.plus.push(`${c.label}${c.minus ? ' +' : ''}`);
      if (c.minus && cats[c.minus]) cats[c.minus].push(`${c.label}${c.plus ? ' −' : ''}`);
    }
  }
  if (fach === 'sport' && cfg.unexcused) cats.schwer.push(cfg.unexcused.label);
  if (fach === 'pb' && cfg.written.minus) cats[cfg.written.minus.effect].push(cfg.written.minus.label);

  const keyTable = sek2
    ? h('p', 'Notenpunkte 0–15 direkt aus dem Ergebnis. ', h('strong', '4 Punkte oder weniger: schwach ausreichend – eine Häufung kann Folgen für die Zulassung zum Abitur haben.'))
    : h('table.scale-table', h('thead', h('tr', h('th', 'Note'), h('th', 'ab Notenpunkten'))),
      h('tbody', [...cfg.keys.sek1].sort((a, b) => a.grade - b.grade).map(k => h('tr', h('td', `${k.grade} (${GRADE_WORDS[k.grade]})`), h('td', String(k.min)))),
        h('tr', h('td', '6 (ungenügend)'), h('td', 'darunter'))));

  let grund, zuschlaege;
  if (fach === 'sport') {
    const levels = catOf(cfg, 'einsatzstufe').levels;
    grund = [
      h('p', `Grundwert ist der Durchschnitt der Einsatzstufen aller gewerteten Stunden. Ohne Eintrag gilt die Standardstufe „${(levels.find(l => l.id === cfg.defaultLevel) || {}).label || 'befriedigend'}“. Stunden mit vergessenen Sportsachen, zu langen Fingernägeln oder unentschuldigter Befreiung zählen hier nicht mit – sie wirken als Abzugskategorie.`),
      h('table.scale-table', h('tbody', levels.map(l => h('tr', h('td', `${l.label}${l.id === cfg.defaultLevel ? ' (Standard)' : ''}`), h('td', String(l.pts)), h('td', l.desc || ''))))),
    ];
    zuschlaege = [
      h('p', `Zuschlag nach der Häufigkeit der Stunden mit mindestens einem Plus-Eintrag (${cats.plus.join(', ')}):`),
      h('p', FREQ.filter(k => Number(cfg.plusBonus[k])).map(k => `${FREQ_LABELS[k]} ${signed(Number(cfg.plusBonus[k]))}`).join(' · ')),
    ];
  } else {
    grund = [
      h('p', 'Grundwert aus der Häufigkeit der Stunden mit mindestens einem Redebeitrag („Hausaufgaben vorgetragen“ zählt als Beitrag):'),
      h('p', `keine ${cfg.baseByFreq.keine} · vereinzelt ${cfg.baseByFreq.vereinzelt} · mehrfach ${cfg.baseByFreq.mehrfach} · häufig ${cfg.baseByFreq.haeufig} · regelmäßig ${cfg.baseByFreq.regelmaessig} · durchgehend ${cfg.baseByFreq.durchgehend}`),
    ];
    const ac = catOf(cfg, 'einschaetzung');
    if (ac) {
      const afb = { III: 'Beitrag AFB III', II: 'Beitrag AFB II', I: 'Beitrag AFB I' };
      const merk = Array.isArray(cfg.merkmale) ? cfg.merkmale : [];
      grund.push(
        h('h3', 'Stunde einschätzen'),
        h('p', 'Die Stufe einer Stunde ist der Durchschnitt der Punktwerte der gewählten Merkmale (nächstliegende Stufe, bei Gleichstand die schlechtere). Sie zählt im Modell so:'),
        h('table.scale-table', h('tbody', ac.levels.map(l => h('tr', h('td', l.label), h('td', String(l.pts)), h('td', afb[(cfg.assessAfb || {})[l.id]] || 'kein Beitrag'))))),
        h('p', 'Gibt es in derselben Stunde auch Redebeiträge, zählt die Stunde einmal als Stunde mit Beitrag, mit dem höheren Niveau. Verknüpfte Merkmale zählen als Eintrag ihrer Kategorie; jede Kategorie zählt pro Stunde höchstens einmal.'),
        h('table.scale-table', h('tbody', merk.map(m => h('tr', h('td', m.text), h('td', (ac.levels.find(l => l.id === m.level) || {}).label || ''),
          h('td', m.link && m.link.cat ? `${(catOf(cfg, m.link.cat) || {}).label || m.link.cat} ${m.link.sign > 0 ? '+' : '(Abzug)'}` : ''))))));
    }
    zuschlaege = [
      h('p', `Qualität (Niveau der Stunde aus Redebeiträgen oder Einschätzung): mehrfach AFB II/III +${cfg.quality.mehrfach} · häufig oder öfter AFB II/III +${cfg.quality.haeufigII} · häufig oder öfter AFB III +${cfg.quality.haeufigIII} (statt +${cfg.quality.haeufigII})`),
      h('p', `Respekt und Fairness + / Kommunikation und Zusammenarbeit +: ${FREQ.filter(k => Number(cfg.extraBonus[k])).map(k => `${FREQ_LABELS[k]} ${signed(Number(cfg.extraBonus[k]))}`).join(' · ')}`),
      h('p', `Schriftliche Aufgaben überwiegend „+“: +${cfg.written.plusBonus}`),
    ];
  }

  const descs = [1, 2, 3, 4, 5, 6].map(n => h('tr', h('td', `${n} (${GRADE_WORDS[n]})`),
    h('td', fach === 'sport' ? cfg.gradeDesc[n]
      : cfg.areas.map(a => h('p', h('strong', a.label + ': '), (cfg.gradeDesc[a.id] || {})[n] || '')))));

  return h('div.scale-view',
    h('h1', `Bewertungsmaßstab ${fach === 'sport' ? 'Sport' : 'Politische Bildung'} · ${sek2 ? 'Sek II' : 'Sek I'}`),
    h('section', h('h2', 'So entsteht die Note'),
      h('p', 'Ergebnis = Grundwert + Zuschläge − Abzüge in Notenpunkten (0–15), am Ende auf ganze Punkte gerundet. Gezählt werden die gewerteten Stunden.'),
      fach === 'sport'
        ? h('p', 'Wertungsfrei: nicht anwesend, Sportbefreiung mit Attest bzw. bis einschließlich der nächsten Sportstunde, eingeschränkte Teilnahme. Mit passiver Aufgabe wird eine Befreiungsstunde gewertet.')
        : h('p', 'Wertungsfrei: nicht anwesend. Hausaufgaben und schriftliche Aufgaben zählen zur Stunde ihres Datums.')),
    h('section', h('h2', 'Grundwert'), grund),
    h('section', h('h2', 'Zuschläge'), zuschlaege),
    h('section', h('h2', 'Häufigkeiten'), freqTable),
    h('section', h('h2', 'Abzüge'),
      h('p', h('strong', 'leicht: '), cats.leicht.join(' · ')),
      h('p', h('strong', 'schwer: '), cats.schwer.join(' · ')),
      h('p.muted', 'Jede Kategorie zählt einzeln nach ihrer Häufigkeit:'),
      dedTable),
    h('section', h('h2', 'Notenschlüssel'), keyTable),
    h('section', h('h2', 'Was die Noten bedeuten'), h('table.scale-table', h('tbody', descs))),
    h('section', h('h2', 'Amtliche Notendefinitionen'), h('table.scale-table', h('tbody',
      [1, 2, 3, 4, 5, 6].map(n => h('tr', h('td', `${n} (${GRADE_WORDS[n]})`), h('td', st.official[n]))),
      sek2 && h('tr', h('td', '4 Punkte'), h('td', st.official.sek2_4))))));
}
