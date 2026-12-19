// Standard-Konfiguration. Alles hier ist in den Einstellungen änderbar.
// Bewertungsmodell (ab Version 4): Häufigkeiten und Notenpunkte.
// Ergebnis = Grundwert + Zuschläge − Abzüge, gerundet (ab ,5 auf), begrenzt auf 0–15 Notenpunkte.

export const SUBJECT_LABELS = { sport: 'Sport', pb: 'PB' };
export const SUBJECT_NAMES = { sport: 'Sport', pb: 'Politische Bildung' };
export const SUBJECT_ORDER = ['sport', 'pb'];

export const DEFAULT_CLASSES = [
  { name: '8a', subjects: ['sport', 'pb'], sek2: false },
  { name: '9a', subjects: ['sport', 'pb'], sek2: false },
  { name: '9b', subjects: ['pb'], sek2: false },
  { name: '9d', subjects: ['sport'], sek2: false },
  { name: '11 GK', subjects: ['pb'], sek2: true },
  { name: '12 GK', subjects: ['sport', 'pb'], sek2: true },
];

// Häufigkeitsstufen in fester Reihenfolge
export const FREQ = ['vereinzelt', 'mehrfach', 'haeufig', 'regelmaessig', 'durchgehend'];
export const FREQ_LABELS = { vereinzelt: 'vereinzelt', mehrfach: 'mehrfach', haeufig: 'häufig', regelmaessig: 'regelmäßig', durchgehend: 'durchgehend' };

export const GRADE_WORDS = { 1: 'sehr gut', 2: 'gut', 3: 'befriedigend', 4: 'ausreichend', 5: 'mangelhaft', 6: 'ungenügend' };

export function defaultSettings() {
  return {
    schuljahr: '2026/27',
    lockMinutes: 5,
    backupReminderDays: 7,
    minLessons: 4, // bis dahin gilt der Vorschlag als vorläufig
    bell: [
      { nr: 1, start: '08:00', end: '08:45' },
      { nr: 2, start: '08:50', end: '09:35' },
      { nr: 3, start: '09:55', end: '10:40' },
      { nr: 4, start: '10:45', end: '11:30' },
      { nr: 5, start: '11:50', end: '12:35' },
      { nr: 6, start: '12:40', end: '13:25' },
      { nr: 7, start: '13:45', end: '14:30' },
      { nr: 8, start: '14:35', end: '15:20' },
    ],
    lastBackup: null,
    lastGroup: {},
    keys: defaultKeys(),
    freq: defaultFreq(),
    werte: defaultWerte(),   // Bewertungswerte je Fach und Stufe (ab Version 4.2)
    werteLog: [],            // Änderungsverlauf der Bewertungswerte
    official: defaultOfficial(),
    freqWords: defaultFreqWords(),
    subjects: { sport: sportConfig(), pb: pbConfig() },
  };
}

// Sek I: Note ab … Notenpunkten (darunter 6). Sek II zeigt die Punkte direkt.
export function defaultKeys() {
  return { sek1: [{ grade: 1, min: 13 }, { grade: 2, min: 10 }, { grade: 3, min: 7 }, { grade: 4, min: 4 }, { grade: 5, min: 1 }] };
}

// Obergrenzen der Häufigkeitsstufen in % der gewerteten Stunden (darüber: durchgehend).
// Genau eine Stunde gilt immer als „vereinzelt“.
export function defaultFreq() {
  return { vereinzelt: 10, mehrfach: 25, haeufig: 50, regelmaessig: 85 };
}

export function defaultDeductions() {
  return {
    leicht: { vereinzelt: 0, mehrfach: -1, haeufig: -3, regelmaessig: -6, durchgehend: -6 },
    schwer: { vereinzelt: -1, mehrfach: -3, haeufig: -6, regelmaessig: -9, durchgehend: -9 },
  };
}

// ---------- Bewertungswerte (vier getrennte Sätze: Sport/PB × Sek I/Sek II) ----------
// Alle Zahlen der Berechnung stehen hier; Texte, Kategorien und Bausteine bleiben in den Fach-Einstellungen.
// severity: Zuordnung einzelner Abzugskategorien zu leicht/schwer (fehlt ein Schlüssel, gilt die Vorgabe der Kategorie).

export const STUFEN = ['sek1', 'sek2'];
export const STUFE_LABELS = { sek1: 'Sek I', sek2: 'Sek II' };
export const WERTE_SETS = [
  { id: 'sport-sek1', fach: 'sport', stufe: 'sek1', label: 'Sport Sek I' },
  { id: 'sport-sek2', fach: 'sport', stufe: 'sek2', label: 'Sport Sek II' },
  { id: 'pb-sek1', fach: 'pb', stufe: 'sek1', label: 'PB Sek I' },
  { id: 'pb-sek2', fach: 'pb', stufe: 'sek2', label: 'PB Sek II' },
];

const sportLevelPts = () => ({ sg: 14, gut: 11, befr: 8, ausr: 5, mang: 2, ung: 0 });

export function sportWerte() {
  return {
    levels: sportLevelPts(),
    defaultLevel: 'befr',
    reasonPts: sportLevelPts(),
    plusBonus: { vereinzelt: 0, mehrfach: 1, haeufig: 2, regelmaessig: 3, durchgehend: 3 },
    deductions: defaultDeductions(),
    severity: {},
  };
}

export function pbWerte(stufe = 'sek1') {
  return {
    baseByFreq: stufe === 'sek2'
      ? { keine: 5, vereinzelt: 5, mehrfach: 7, haeufig: 8, regelmaessig: 10, durchgehend: 10 }
      : { keine: 8, vereinzelt: 8, mehrfach: 9, haeufig: 10, regelmaessig: 11, durchgehend: 11 },
    quality: { mehrfach: 1, haeufigII: 2, haeufigIII: 4 },
    extraBonus: { vereinzelt: 0, mehrfach: 1, haeufig: 2, regelmaessig: 2, durchgehend: 2 },
    writtenPlus: 1,
    deductions: defaultDeductions(),
    severity: {},
    // „Stunde einschätzen“ (ab 4.3): Punktwerte der Stufen, Übersetzung Stufe → Beitrag/AFB, Merkmale
    assessPts: { sg: 14, gut: 11, befr: 8, ausr: 5, mang: 2, ung: 0 },
    assessAfb: defaultAssessAfb(),
    merkmale: defaultMerkmale(),
  };
}

// Stufen der PB-Einschätzung
export const ASSESS_LEVELS = [
  { id: 'sg', label: 'sehr gut' }, { id: 'gut', label: 'gut' }, { id: 'befr', label: 'befriedigend' },
  { id: 'ausr', label: 'ausreichend' }, { id: 'mang', label: 'mangelhaft' }, { id: 'ung', label: 'ungenügend' },
];
// Stufe → Stunde mit Beitrag auf AFB-Niveau ('' = kein Beitrag)
export const defaultAssessAfb = () => ({ sg: 'III', gut: 'II', befr: 'I', ausr: '', mang: '', ung: '' });

// Merkmale der PB-Einschätzung. link: verknüpfte Kategorie, zählt als Eintrag dieser Stunde.
// fb: Feedback-Satz ({freq} = Häufigkeitswort, am Satzanfang groß), tone: „gelungen“ oder „arbeiten“.
export function defaultMerkmale() {
  const kom = { cat: 'kommunikation', sign: 1 }, arb = { cat: 'arbeitsverhalten', sign: -1 }, st = { cat: 'stoerung', sign: -1 };
  const m = (id, level, text, fb, link = null) => ({ id, level, text, fb, link, tone: ['sg', 'gut', 'befr'].includes(level) ? 'gelungen' : 'arbeiten' });
  return [
    m('m1', 'sg', 'bringt eigenständige, begründete Urteile ein', '{freq} hast du eigenständige, begründete Urteile eingebracht.'),
    m('m2', 'sg', 'bezieht sich kritisch und weiterführend auf Beiträge anderer', '{freq} hast du dich kritisch und weiterführend auf Beiträge anderer bezogen.'),
    m('m3', 'sg', 'verwendet Fachsprache sicher', '{freq} hast du Fachsprache sicher verwendet.'),
    m('m4', 'sg', 'bringt neue Perspektiven oder weiterführende Fragen ein', '{freq} hast du neue Perspektiven oder weiterführende Fragen eingebracht.'),
    m('m5', 'gut', 'erklärt und ordnet Sachverhalte selbstständig ein', '{freq} hast du Sachverhalte selbstständig erklärt und eingeordnet.'),
    m('m6', 'gut', 'beteiligt sich häufig ohne Aufforderung', '{freq} hast du dich ohne Aufforderung am Unterricht beteiligt.'),
    m('m7', 'gut', 'arbeitet in Partner- und Gruppenphasen produktiv', '{freq} hast du in Partner- und Gruppenphasen produktiv gearbeitet.', kom),
    m('m8', 'gut', 'geht auf Beiträge anderer ein', '{freq} bist du auf Beiträge anderer eingegangen.', kom),
    m('m9', 'befr', 'gibt Inhalte korrekt wieder', '{freq} hast du Inhalte korrekt wiedergegeben.'),
    m('m10', 'befr', 'beteiligt sich gelegentlich ohne Aufforderung', '{freq} hast du dich von dir aus gemeldet.'),
    m('m11', 'befr', 'arbeitet in Arbeitsphasen zuverlässig mit', '{freq} hast du in Arbeitsphasen zuverlässig mitgearbeitet.'),
    m('m12', 'ausr', 'beteiligt sich nur nach Aufforderung', '{freq} hast du dich nur nach Aufforderung beteiligt.'),
    m('m13', 'ausr', 'überwiegend stille Mitarbeit', '{freq} hast du überwiegend still mitgearbeitet.'),
    m('m14', 'ausr', 'Beiträge mit deutlichen fachlichen Lücken', '{freq} hatten deine Beiträge deutliche fachliche Lücken.'),
    m('m15', 'ausr', 'beginnt Aufgaben verzögert', '{freq} hast du Aufgaben verzögert begonnen.', arb),
    m('m16', 'mang', 'beteiligt sich auch nach Aufforderung kaum', '{freq} hast du dich auch nach Aufforderung kaum beteiligt.'),
    m('m17', 'mang', 'arbeitet in Arbeitsphasen nicht mit', '{freq} hast du in Arbeitsphasen nicht mitgearbeitet.', arb),
    m('m18', 'mang', 'Nebengespräche, abgelenkt', '{freq} warst du durch Nebengespräche abgelenkt.', st),
    m('m19', 'mang', 'Handynutzung', '{freq} hast du im Unterricht dein Handy genutzt.', st),
    m('m20', 'ung', 'verweigert die Mitarbeit', '{freq} hast du die Mitarbeit verweigert.', arb),
    m('m21', 'ung', 'stört den Unterricht wiederholt', '{freq} hast du den Unterricht wiederholt gestört.', st),
  ];
}

export const defaultWerteSet = id => (id.startsWith('sport') ? sportWerte() : pbWerte(id.endsWith('sek2') ? 'sek2' : 'sek1'));

export function defaultWerte() {
  return Object.fromEntries(WERTE_SETS.map(s => [s.id, defaultWerteSet(s.id)]));
}

// Stufe aus dem Klassennamen: 11, 12, 13, GK, LK → Sek II
export function detectStufe(name) {
  const n = String(name || '');
  return /(^|\D)(11|12|13)(\D|$)/.test(n) || /\b(GK|LK)\b/i.test(n) ? 'sek2' : 'sek1';
}

// Häufigkeitswörter im Feedback (persönlich, ohne Zahlen)
export function defaultFreqWords() {
  return { vereinzelt: 'ab und zu', mehrfach: 'mehrfach', haeufig: 'häufig', regelmaessig: 'regelmäßig', durchgehend: 'in fast jeder Stunde' };
}

// Amtliche Notendefinitionen in der Du-Form (Feedback, Bewertungsmaßstab)
export function defaultOfficial() {
  return {
    1: 'Deine Leistungen entsprechen den Anforderungen in besonderem Maße.',
    2: 'Deine Leistungen entsprechen den Anforderungen voll.',
    3: 'Deine Leistungen entsprechen den Anforderungen im Allgemeinen.',
    4: 'Deine Leistungen weisen zwar Mängel auf, entsprechen aber im Ganzen noch den Anforderungen.',
    5: 'Deine Leistungen entsprechen den Anforderungen nicht, lassen aber erkennen, dass die notwendigen Grundlagen vorhanden sind und die Mängel in absehbarer Zeit behoben werden können.',
    6: 'Deine Leistungen entsprechen den Anforderungen nicht, und selbst die Grundlagen sind so lückenhaft, dass die Mängel in absehbarer Zeit nicht behoben werden können.',
    sek2_4: 'Deine Leistungen weisen Mängel auf und entsprechen den Anforderungen nur noch mit Einschränkungen.',
  };
}

// Feedback-Rahmen (beide Fächer)
export function defaultFeedbackFrame() {
  return {
    gelungen: 'Das ist dir gelungen',
    arbeiten: 'Daran kannst du arbeiten',
    ziel: 'Dein Ziel',
    zielIntro: 'Für die nächstbessere Note:',
    zielHalten: 'Bleib so dran und halte dieses Niveau.',
    abweichung: 'Deine Note weicht vom rechnerischen Vorschlag ab: {begruendung}',
    nichtsGelungen: 'Du hast am Unterricht teilgenommen.',
    nichtsArbeiten: 'Hier gibt es gerade nichts, woran du besonders arbeiten musst.',
  };
}

// ---------- Sport ----------
// effect: 'plus' (Zuschlag) · 'leicht' / 'schwer' (Abzugskategorie) · fb = Feedback-Satz ({freq} = Häufigkeitswort) · ziel = Satz für „Dein Ziel“

export function sportConfig() {
  return {
    periodWeeks: 4,
    thresholds: { haeufung: 3, luecke: 3 },
    defaultLevel: 'befr',
    legacyLevel: 'gut', // Standard vor dem Update auf Version 4 (Stichtag je Lerngruppe)
    plusBonus: { vereinzelt: 0, mehrfach: 1, haeufig: 2, regelmaessig: 3, durchgehend: 3 },
    plusFb: { gelungen: 'Du hast dich {freq} besonders eingebracht: {liste}.', ziel: 'Bring dich noch öfter besonders ein, zum Beispiel in Gesprächsphasen, mit Hilfestellungen oder beim Auf- und Abbau.' },
    sections: [
      { id: 'anwesenheit', label: 'Anwesenheit' },
      { id: 'einsatz', label: 'Einsatzstufe (Standard: befriedigend)' },
      { id: 'abzug', label: 'Organisation und Regeln' },
      { id: 'plus', label: 'Plus' },
      { id: 'sonder', label: 'Bei Sportbefreiung' },
    ],
    cats: [
      { id: 'abwesend', label: 'Nicht anwesend', section: 'anwesenheit', neutral: true, hint: 'immer entschuldigt, wertungsfrei' },
      { id: 'befreit', label: 'Sportbefreiung', section: 'anwesenheit', neutral: true, hint: 'mit Attest wertungsfrei; ohne Attest wertungsfrei bis einschließlich der nächsten Sportstunde, danach unentschuldigt' },
      { id: 'eingeschraenkt', label: 'Eingeschränkte Teilnahme', section: 'anwesenheit', neutral: true, hint: 'wertungsfrei', subs: ['teilweise befreit', 'in der Stunde verletzt'] },
      {
        id: 'einsatzstufe', label: 'Einsatzstufe', section: 'einsatz', kind: 'base',
        hint: 'ohne Eintrag gilt „befriedigend“ – Begründung per Textbaustein oder Freitext',
        levels: [
          { id: 'sg', label: 'sehr gut', pts: 14, desc: 'Übt durchgehend konzentriert und ausdauernd, stellt Rückfragen, setzt Korrekturen sofort um und zeigt besonderen Ehrgeiz.', fb: 'Du hast durchgehend konzentriert und ausdauernd geübt, Rückfragen gestellt, Korrekturen sofort umgesetzt und besonderen Ehrgeiz gezeigt.', ziel: 'Übe durchgehend konzentriert und ausdauernd, stell Rückfragen und setze Korrekturen sofort um.' },
          { id: 'gut', label: 'gut', pts: 11, desc: 'Arbeitet in Übungs- und Spielphasen durchgehend engagiert und ohne Aufforderung mit.', fb: 'Du hast in Übungs- und Spielphasen engagiert und ohne Aufforderung mitgearbeitet.', ziel: 'Arbeite in Übungs- und Spielphasen durchgehend engagiert und ohne Aufforderung mit.' },
          { id: 'befr', label: 'befriedigend', pts: 8, desc: 'Arbeitet im Allgemeinen mit und erfüllt die Aufgaben der Stunde, ohne besonders hervorzutreten.', fb: 'Du hast im Allgemeinen mitgearbeitet und die Aufgaben der Stunden erfüllt.', ziel: 'Arbeite in jeder Stunde mit und erfülle die Aufgaben, ohne dass du aufgefordert werden musst.' },
          { id: 'ausr', label: 'ausreichend', pts: 5, desc: 'Ist häufig passiv und steht oft herum. Regelmäßig ist eine Aufforderung nötig.', fb: 'Du warst häufig passiv und musstest regelmäßig aufgefordert werden.', ziel: 'Beteilige dich an den Übungen, statt abzuwarten oder herumzustehen.' },
          { id: 'mang', label: 'mangelhaft', pts: 2, desc: 'Beteiligt sich kaum und nur nach Aufforderung, steht überwiegend herum.', fb: 'Du hast dich kaum und nur nach Aufforderung beteiligt.', ziel: 'Mach bei den Übungen mit, auch ohne Aufforderung.' },
          { id: 'ung', label: 'ungenügend', pts: 0, desc: 'Verweigert die Mitarbeit trotz Aufforderung.', fb: 'Du hast die Mitarbeit trotz Aufforderung verweigert.' },
        ],
        // Textbausteine (ab Version 4.1): jeder Baustein gehört fest zu einer Stufe und hat deren Punktwert.
        // tone: im Feedback unter „gelungen“ oder „arbeiten“
        reasons: defaultReasons(),
      },
      { id: 'unpuenktlich', label: 'Unpünktlich', section: 'abzug', minus: 'leicht', fb: 'Du bist {freq} zu spät gekommen.', ziel: 'Komm pünktlich.' },
      {
        id: 'zusammenkommen', label: 'Zusammenkommen', section: 'abzug',
        levels: [
          { id: 'plus', label: '+', effect: 'plus', fb: 'beim zügigen Zusammenkommen' },
          { id: 'laenger', label: 'braucht länger', effect: 'leicht', fb: 'Du hast {freq} länger gebraucht, um zusammenzukommen.', ziel: 'Komm beim Sammeln zügig zusammen.' },
          { id: 'lange', label: 'stets sehr lange', effect: 'schwer', fb: 'Du hast {freq} sehr lange gebraucht, um zusammenzukommen.', ziel: 'Komm beim Sammeln zügig zusammen.' },
        ],
      },
      {
        id: 'aufbau', label: 'Auf- und Abbau', section: 'abzug',
        levels: [
          { id: 'plus', label: '+', effect: 'plus', fb: 'beim Auf- und Abbau' },
          { id: 'laenger', label: 'braucht länger', effect: 'leicht', fb: 'Du hast beim Auf- und Abbau {freq} länger gebraucht.', ziel: 'Pack beim Auf- und Abbau zügig mit an.' },
          { id: 'nicht', label: 'beteiligt sich nicht', effect: 'schwer', fb: 'Du hast dich {freq} nicht am Auf- und Abbau beteiligt.', ziel: 'Beteilige dich am Auf- und Abbau.' },
        ],
      },
      {
        id: 'stoerung', label: 'Störung', section: 'abzug', minus: 'leicht',
        subs: ['Nebengespräche', 'Ablenkung', 'unsachgemäßer Umgang mit Material'],
        fb: 'Du hast {freq} den Unterricht gestört.', ziel: 'Vermeide Störungen.',
      },
      {
        id: 'unfair', label: 'Unfairness', section: 'abzug',
        levels: [
          { id: 'n', label: 'Unfairness', effect: 'leicht', fb: 'Du hast dich {freq} unfair verhalten.', ziel: 'Bleib fair, auch wenn es mal nicht so läuft.' },
          { id: 's', label: 'schwer', effect: 'schwer', fb: 'Du hast dich {freq} grob unfair verhalten.', ziel: 'Bleib fair, auch wenn es mal nicht so läuft.' },
        ],
      },
      { id: 'schmuck', label: 'Schmuck nicht abgelegt', section: 'abzug', minus: 'leicht', fb: 'Du hast {freq} deinen Schmuck nicht abgelegt.', ziel: 'Leg deinen Schmuck vor der Stunde ab.' },
      { id: 'vergessen', label: 'Sportsachen vergessen', section: 'abzug', kind: 'zero', minus: 'schwer', hint: 'schwere Abzugskategorie; zählt nicht zum Einsatz-Durchschnitt', fb: 'Du hast {freq} deine Sportsachen vergessen.', ziel: 'Bring deine Sportsachen immer vollständig mit.' },
      { id: 'naegel', label: 'Fingernägel zu lang', section: 'abzug', kind: 'zero', minus: 'schwer', hint: 'schwere Abzugskategorie; zählt nicht zum Einsatz-Durchschnitt', fb: 'Du konntest {freq} wegen zu langer Fingernägel nicht teilnehmen.', ziel: 'Achte darauf, dass deine Fingernägel kurz sind.' },
      { id: 'beteiligung', label: 'Beteiligung in Gesprächsphasen und Erklärungen', section: 'plus', plus: true, fb: 'in Gesprächsphasen und bei Erklärungen' },
      { id: 'hilfe', label: 'Hilfe und Unterstützung', section: 'plus', plus: true, hint: 'Hilfestellung, anderen helfen, Verantwortung übernehmen', fb: 'mit Hilfe und Unterstützung für andere' },
      { id: 'fachlich', label: 'Fachliche Beiträge und Reflexion', section: 'plus', plus: true, hint: 'Regelkenntnis, Bewegungen beschreiben und beurteilen', fb: 'mit fachlichen Beiträgen' },
      { id: 'fair', label: 'Besonders fair', section: 'plus', plus: true, fb: 'durch besondere Fairness' },
      { id: 'passivaufgabe', label: 'Hatte passive Aufgabe', section: 'sonder', kind: 'passive', neutral: true, hint: 'Stunde wird gewertet (Standardstufe, Einträge wie sonst)' },
      { id: 'notiz', label: 'Notiz (aus älterer Version)', section: 'anwesenheit', neutral: true, kind: 'notiz', hidden: true },
    ],
    // Pseudo-Kategorie, die die App selbst bildet
    unexcused: { label: 'Unentschuldigte Befreiung', effect: 'schwer', fb: 'Du hast {freq} ohne Attest am Sportunterricht nicht teilgenommen.', ziel: 'Reiche bei einer Befreiung rechtzeitig ein Attest ein.' },
    gradeDesc: {
      1: 'Arbeitet in jeder Stunde durchgehend engagiert mit und sticht regelmäßig in mehreren Bereichen heraus. Ist stets pünktlich, vollständig ausgerüstet und fair.',
      2: 'Arbeitet durchgehend engagiert und ohne Aufforderung mit, kommt zügig zusammen und beteiligt sich am Auf- und Abbau. Ist zuverlässig ausgerüstet und fair.',
      3: 'Arbeitet im Allgemeinen mit und erfüllt die Aufgaben, ist aber zeitweise passiv oder braucht gelegentlich eine Aufforderung.',
      4: 'Ist häufig passiv oder muss regelmäßig aufgefordert werden. Wiederholt kommt es zu Verzögerungen, Störungen oder fehlendem Sportzeug.',
      5: 'Beteiligt sich nur selten und nach Aufforderung. Häufig fehlendes Sportzeug, Unpünktlichkeit oder Störungen beeinträchtigen den Unterricht.',
      6: 'Verweigert die Mitarbeit trotz Aufforderung oder nimmt wegen fehlenden Sportzeugs oder unentschuldigter Fehlzeiten überwiegend nicht teil.',
    },
    feedback: defaultFeedbackFrame(),
  };
}

// Textbausteine der Einsatzstufen (Sport), geordnet von sehr gut bis ungenügend
export function defaultReasons() {
  return [
    { id: 'u5', level: 'sg', tone: 'gelungen', text: 'übt über die Aufgabe hinaus', fb: 'Du hast {freq} über die Aufgabe hinaus geübt.' },
    { id: 'u3', level: 'sg', tone: 'gelungen', text: 'stellt Rückfragen zur Bewegungsausführung', fb: 'Du hast {freq} Rückfragen zur Bewegungsausführung gestellt.' },
    { id: 'u4', level: 'sg', tone: 'gelungen', text: 'setzt Korrekturen sofort um', fb: 'Du hast {freq} Korrekturen sofort umgesetzt.' },
    { id: 'u1', level: 'gut', tone: 'gelungen', text: 'übt konzentriert und ausdauernd', fb: 'Du hast {freq} konzentriert und ausdauernd geübt.' },
    { id: 'u2', level: 'gut', tone: 'gelungen', text: 'zeigt durchgehend hohe Anstrengungsbereitschaft', fb: 'Du hast {freq} hohe Anstrengungsbereitschaft gezeigt.' },
    { id: 'u6', level: 'gut', tone: 'gelungen', text: 'unterstützt Mitschüler:innen beim Üben', fb: 'Du hast {freq} Mitschüler:innen beim Üben unterstützt.' },
    { id: 'b1', level: 'befr', tone: 'gelungen', text: 'macht die Übungen mit, ohne besonders hervorzutreten', fb: 'Du hast {freq} die Übungen mitgemacht.' },
    { id: 'b2', level: 'befr', tone: 'gelungen', text: 'arbeitet nach Aufforderung zuverlässig', fb: 'Du hast {freq} nach Aufforderung zuverlässig gearbeitet.' },
    { id: 'b3', level: 'befr', tone: 'arbeiten', text: 'ist zeitweise unkonzentriert', fb: 'Du warst {freq} zeitweise unkonzentriert.' },
    { id: 'd1', level: 'ausr', tone: 'arbeiten', text: 'in Übungsphasen nicht aktiv', fb: 'Du warst {freq} in Übungsphasen nicht aktiv.' },
    { id: 'd2', level: 'ausr', tone: 'arbeiten', text: 'steht häufig herum / wartet ab', fb: 'Du hast {freq} herumgestanden oder abgewartet.' },
    { id: 'd3', level: 'ausr', tone: 'arbeiten', text: 'führt Übungen nur halbherzig oder unvollständig aus', fb: 'Du hast {freq} Übungen nur halbherzig oder unvollständig ausgeführt.' },
    { id: 'd4', level: 'ausr', tone: 'arbeiten', text: 'muss mehrfach aufgefordert werden', fb: 'Du musstest {freq} mehrfach aufgefordert werden.' },
    { id: 'd5', level: 'ausr', tone: 'arbeiten', text: 'hält sich nicht an Übungsanweisungen', fb: 'Du hast dich {freq} nicht an Übungsanweisungen gehalten.' },
    { id: 'd8', level: 'ausr', tone: 'arbeiten', text: 'beschäftigt sich mit anderen Dingen', fb: 'Du hast dich {freq} mit anderen Dingen beschäftigt.' },
    { id: 'd6', level: 'mang', tone: 'arbeiten', text: 'verlässt ohne Grund die Station', fb: 'Du hast {freq} ohne Grund die Station verlassen.' },
    { id: 'd7', level: 'mang', tone: 'arbeiten', text: 'weicht Belastung aus, setzt sich ab', fb: 'Du bist {freq} der Belastung ausgewichen.' },
    { id: 'd9', level: 'mang', tone: 'arbeiten', text: 'lenkt Mitschüler:innen ab', fb: 'Du hast {freq} Mitschüler:innen abgelenkt.' },
    { id: 'd10', level: 'mang', tone: 'arbeiten', text: 'stört den Unterricht wiederholt', fb: 'Du hast {freq} den Unterricht gestört.' },
    { id: 'n1', level: 'ung', tone: 'arbeiten', text: 'verweigert die Mitarbeit trotz Aufforderung', fb: 'Du hast {freq} die Mitarbeit trotz Aufforderung verweigert.' },
  ];
}

// ---------- Politische Bildung ----------

export function pbConfig() {
  return {
    periodWeeks: 9,
    thresholds: { haeufung: 3, luecke: 3 },
    // Grundwert aus der Häufigkeit der Stunden mit mindestens einem Beitrag
    baseByFreq: { keine: 8, vereinzelt: 8, mehrfach: 9, haeufig: 10, regelmaessig: 11, durchgehend: 11 },
    baseFb: {
      gelungen: 'Du hast dich {freq} mit Beiträgen am Unterricht beteiligt.',
      arbeiten: 'Bring dich öfter mit eigenen Beiträgen in den Unterricht ein.',
      ziel: 'Melde dich öfter mit eigenen Beiträgen.',
    },
    // Qualität: Stunden mit mindestens einem Beitrag in AFB II oder III
    quality: { mehrfach: 1, haeufigII: 2, haeufigIII: 4 },
    qualityFb: {
      ii: 'Du hast {freq} Gedanken eingebracht, die über das Wiedergeben hinausgingen.',
      iii: 'Du hast {freq} eigene Urteile begründet und Stellung bezogen.',
      ziel: 'Erkläre Zusammenhänge und beziehe begründet Stellung, statt nur wiederzugeben.',
    },
    // Weitere Zuschläge: Stunden mit Respekt und Fairness + oder Kommunikation und Zusammenarbeit + (gemeinsam)
    extraBonus: { vereinzelt: 0, mehrfach: 1, haeufig: 2, regelmaessig: 2, durchgehend: 2 },
    extraFb: {
      gelungen: 'Du bist {freq} respektvoll mit anderen umgegangen und hast gut mit ihnen zusammengearbeitet.',
      ziel: 'Geh noch öfter auf die Beiträge anderer ein und arbeite konstruktiv mit ihnen zusammen.',
    },
    written: {
      arts: ['Exit-Ticket', 'Arbeitsblatt', 'Sonstiges'],
      plusBonus: 1, // überwiegend „+“ (mehr als die Hälfte der Aufgaben)
      fbPlus: 'Deine schriftlichen Aufgaben waren überwiegend gelungen.',
      minus: { label: 'Schriftliche Aufgaben „−“ / nicht abgegeben', effect: 'leicht', fb: 'Du hast {freq} schriftliche Aufgaben nicht oder nur unzureichend bearbeitet.', ziel: 'Bearbeite schriftliche Aufgaben vollständig und gib sie ab.' },
      zielPlus: 'Bearbeite schriftliche Aufgaben sorgfältig und vollständig.',
    },
    sections: [
      { id: 'anwesenheit', label: 'Anwesenheit' },
      { id: 'rede', label: 'Redebeiträge' },
      { id: 'abzug1', label: 'Störung und Material' },
      { id: 'weitere', label: 'Hausaufgaben, Zusammenarbeit, Arbeitsverhalten' },
    ],
    areas: [
      { id: 'inhalt', label: 'Inhaltliche Qualität', self: 'Meine Beiträge sind inhaltlich gut und begründet.' },
      { id: 'beteiligung', label: 'Beteiligung', self: 'Ich beteilige mich aktiv am Unterricht.' },
      { id: 'kommunikation', label: 'Kommunikation und Zusammenarbeit', self: 'Ich arbeite gut mit anderen zusammen und gehe auf ihre Beiträge ein.' },
    ],
    selfScale: ['trifft noch nicht zu', 'trifft teilweise zu', 'trifft überwiegend zu', 'trifft voll zu'],
    cats: [
      { id: 'abwesend', label: 'Nicht anwesend', section: 'anwesenheit', neutral: true, hint: 'wertungsfrei; Hausaufgaben und Schriftliches dieses Tages: „nicht anwesend“' },
      assessCat(),
      {
        id: 'rede', label: 'Redebeitrag', section: 'rede',
        hint: 'I wiedergeben · II erklären/analysieren · III beurteilen/Stellung nehmen',
        levels: [
          { id: 'I', label: 'AFB I', effect: 'beitrag' },
          { id: 'II', label: 'AFB II', effect: 'beitrag' },
          { id: 'III', label: 'AFB III', effect: 'beitrag' },
        ],
      },
      {
        id: 'stoerung', label: 'Störung', section: 'abzug1', minus: 'leicht',
        subs: ['Nebengespräche', 'Ablenkung', 'Handynutzung', 'Zwischenrufe'],
        fb: 'Du hast {freq} den Unterricht gestört.', ziel: 'Vermeide Störungen wie Nebengespräche oder Handynutzung.',
      },
      {
        id: 'material', label: 'Fehlendes Material', section: 'abzug1', minus: 'leicht',
        subs: ['Lehrbuch fehlt', 'Hefter/Arbeitsmaterial fehlt'],
        fb: 'Dir hat {freq} Material gefehlt.', ziel: 'Denk an Lehrbuch und Hefter.',
      },
      {
        id: 'hausaufgaben', label: 'Hausaufgaben', section: 'weitere', onePerDay: true,
        hint: 'ein Eintrag pro Tag – ein neuer ersetzt den alten',
        levels: [
          { id: '+', label: 'vorgetragen', effect: 'beitrag' },
          { id: 'o', label: 'vorhanden' },
          { id: '-', label: 'unvollständig/fehlt', effect: 'schwer', fb: 'Deine Hausaufgaben waren {freq} unvollständig oder nicht vorhanden.', ziel: 'Erledige deine Hausaufgaben vollständig und zuverlässig.' },
        ],
      },
      {
        id: 'respekt', label: 'Respekt und Fairness', section: 'weitere', plus: true, minus: 'schwer',
        fb: 'Du bist {freq} respektlos oder unfair mit anderen umgegangen.', ziel: 'Geh respektvoll mit anderen Meinungen um.',
      },
      {
        id: 'kommunikation', label: 'Kommunikation und Zusammenarbeit', section: 'weitere', plus: true, minus: 'leicht',
        subs: ['produktiv in Partner-/Gruppenarbeit', 'geht auf Beiträge anderer ein', 'Präsentation'],
        fb: 'Du hast dich {freq} kaum in die Zusammenarbeit eingebracht.', ziel: 'Bring dich in Partner- und Gruppenarbeit aktiv ein.',
      },
      {
        id: 'arbeitsverhalten', label: 'Arbeitsverhalten', section: 'weitere', minus: 'leicht',
        subs: ['beginnt nicht zügig', 'arbeitet zu langsam', 'arbeitet nicht zielgerichtet'],
        hint: 'Standard ist „passt“ – nur bei Abweichung eintragen',
        fb: 'Du hast {freq} nicht zügig oder nicht zielgerichtet gearbeitet.', ziel: 'Beginne Aufgaben zügig und arbeite zielgerichtet.',
      },
      { id: 'unpuenktlich', label: 'Unpünktlich', section: 'weitere', minus: 'leicht', fb: 'Du bist {freq} zu spät gekommen.', ziel: 'Komm pünktlich.' },
      { id: 'notiz', label: 'Notiz (aus älterer Version)', section: 'anwesenheit', neutral: true, kind: 'notiz', hidden: true },
    ],
    // Fachliche Beschreibung je Note (Bewertungsmaßstab)
    gradeDesc: {
      inhalt: {
        1: 'Bringt regelmäßig eigenständige, sachlich fundierte Beiträge ein, erklärt Zusammenhänge und beurteilt Sachverhalte begründet (AFB II/III).',
        2: 'Bringt häufig sachlich richtige Beiträge ein und kann Zusammenhänge erklären; Urteile werden meist begründet.',
        3: 'Beiträge sind überwiegend sachlich richtig, bleiben aber oft bei der Wiedergabe (AFB I); Begründungen gelingen teilweise.',
        4: 'Beiträge sind selten, meist reproduzierend und teilweise ungenau; Zusammenhänge werden kaum erklärt.',
        5: 'Beiträge sind sehr selten und häufig fehlerhaft; Grundbegriffe werden nur ansatzweise beherrscht.',
        6: 'Es sind keine verwertbaren inhaltlichen Beiträge erkennbar.',
      },
      beteiligung: {
        1: 'Beteiligt sich durchgehend aus eigenem Antrieb, Hausaufgaben und Material sind stets vollständig, arbeitet zügig und zielgerichtet.',
        2: 'Beteiligt sich regelmäßig, ist zuverlässig vorbereitet und arbeitet konzentriert.',
        3: 'Beteiligt sich gelegentlich, meist nach Aufforderung; Vorbereitung und Arbeitsverhalten sind überwiegend in Ordnung.',
        4: 'Beteiligt sich selten; wiederholt fehlen Hausaufgaben oder Material, das Arbeitsverhalten braucht häufig Anstöße.',
        5: 'Beteiligt sich kaum; Hausaufgaben, Material oder Pünktlichkeit fehlen häufig, Störungen beeinträchtigen die Arbeit.',
        6: 'Verweigert die Mitarbeit weitgehend.',
      },
      kommunikation: {
        1: 'Geht konstruktiv auf Beiträge anderer ein, diskutiert respektvoll und trägt Gruppenergebnisse maßgeblich.',
        2: 'Arbeitet in Partner- und Gruppenarbeit produktiv mit und geht auf andere ein.',
        3: 'Arbeitet in Gruppen meist mit, geht aber nur gelegentlich auf Beiträge anderer ein.',
        4: 'Bringt sich in Gruppen wenig ein; Gesprächsregeln werden nicht immer eingehalten.',
        5: 'Stört die Zusammenarbeit häufig oder verhält sich wiederholt respektlos.',
        6: 'Verweigert die Zusammenarbeit.',
      },
    },
    feedback: defaultFeedbackFrame(),
  };
}

// PB: „Stunde einschätzen“ – Stufe aus Merkmalen (Punktwerte, AFB-Zuordnung und Merkmale stehen im Wertesatz)
export function assessCat() {
  return {
    id: 'einschaetzung', label: 'Stunde einschätzen', section: 'anwesenheit', kind: 'assess',
    hint: 'Merkmale antippen – die Stufe wird daraus berechnet',
    levels: ASSESS_LEVELS.map(l => ({ ...l })),
  };
}

// Kategorien, die die App selbst benötigt (nicht löschbar)
export const SYSTEM_CATS = [
  'abwesend', 'befreit', 'eingeschraenkt', 'einsatzstufe', 'vergessen', 'naegel',
  'passivaufgabe', 'rede', 'hausaufgaben', 'notiz', 'einschaetzung',
];
