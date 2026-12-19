// Datenmodell, Versionierung/Migration und verschlüsselte Speicherung

import * as db from './db.js';
import {
  deriveKey, deriveBits, importAesKey, generateDeviceKey, encryptBytes, decryptBytes,
  encryptJSON, decryptJSON, randomBytes, toB64, fromB64, ITERATIONS,
} from './crypto.js';
import { defaultSettings, DEFAULT_CLASSES, SUBJECT_ORDER, sportConfig, pbConfig, defaultKeys, defaultOfficial, defaultReasons, defaultDeductions, defaultFreq, detectStufe, WERTE_SETS, assessCat, defaultAssessAfb, defaultMerkmale } from './defaults.js';
import { uid, today, addDays, daysBetween, currentLesson } from './util.js';
import { applyWerte, setId, werteFromConfig, clone } from './werte.js';

// Bei Änderungen am Datenformat: SCHEMA_VERSION erhöhen und unten eine Migration ergänzen.
// Vor jeder Migration bleibt der alte verschlüsselte Stand als „pre_migration_s<n>“ erhalten.
export const SCHEMA_VERSION = 7;

const MIGRATIONS = {
  2: migrateTo2,
  3: migrateTo3,
  4: migrateTo4,
  5: migrateTo5,
  6: migrateTo6,
  7: migrateTo7,
};

// S.meta: Schlüsselinformationen (v2) oder – vor dem Update – die alten Passwort-Metadaten
export const S = { data: null, key: null, meta: null, legacyPending: null };

// ---------- Speichern ----------

let timer = null;
let chain = Promise.resolve();
let onError = null;
export function onSaveError(fn) { onError = fn; }

export function save() {
  clearTimeout(timer);
  timer = setTimeout(flush, 300);
}

export function flush() {
  clearTimeout(timer);
  timer = null;
  const key = S.key, data = S.data;
  if (!key || !data) return chain;
  chain = chain
    .then(async () => { await db.set('data', await encryptJSON(key, data)); })
    .catch(err => { console.error(err); if (onError) onError(err); });
  return chain;
}

// ---------- Zustand beim Start ----------

export async function loadMeta() {
  const meta = await db.get('meta');
  const data = meta ? await db.get('data') : null;
  S.meta = meta && data ? meta : null;
  return S.meta;
}

// true = Daten stammen aus Version 1 (App-Passwort statt PIN)
export const isLegacy = () => !!S.meta && S.meta.v !== 2;

// ---------- Fehlversuche ----------

export async function getAttempts() {
  return (await db.get('attempts')) || { fails: 0, until: 0 };
}

async function registerFail() {
  const a = await getAttempts();
  a.fails++;
  // ab dem 5. Fehlversuch steigende Wartezeit: 30 s, 1 min, 2 min … höchstens 15 min
  if (a.fails >= 5) a.until = Date.now() + Math.min(15 * 60000, 30000 * 2 ** (a.fails - 5));
  await db.set('attempts', a);
  return a;
}

// ---------- Schlüssel ----------

// Datenschlüssel doppelt verpacken: erst mit dem PIN-Schlüssel, dann mit dem Geräteschlüssel
async function wrapRaw(raw, pin, deviceKey) {
  const pinSalt = randomBytes(16);
  const pinKey = await deriveKey(pin, pinSalt, ITERATIONS);
  const inner = await encryptBytes(pinKey, raw);
  const packed = new Uint8Array(12 + inner.ct.length);
  packed.set(inner.iv);
  packed.set(inner.ct, 12);
  return { pinSalt, pinIter: ITERATIONS, wrap: await encryptBytes(deviceKey, packed) };
}

async function unwrapRaw(meta, pin, deviceKey) {
  const packed = await decryptBytes(deviceKey, meta.wrap.iv, meta.wrap.ct);
  const pinKey = await deriveKey(pin, meta.pinSalt, meta.pinIter);
  return decryptBytes(pinKey, packed.subarray(0, 12), packed.subarray(12));
}

async function makeBackupKeyRec(dataKey, password) {
  const salt = randomBytes(16);
  const raw = await deriveBits(password, salt, ITERATIONS);
  const rec = await encryptJSON(dataKey, { salt: toB64(salt), iter: ITERATIONS, raw: toB64(raw) });
  raw.fill(0);
  return rec;
}

// Schlüssel für Sicherungsdateien (aus dem Sicherungspasswort abgeleitet, verschlüsselt gespeichert)
export async function getBackupKey() {
  const rec = await db.get('backupKey');
  if (!rec) throw new Error('Kein Sicherungspasswort festgelegt.');
  const o = await decryptJSON(S.key, rec.iv, rec.ct);
  const raw = fromB64(o.raw);
  const key = await importAesKey(raw);
  raw.fill(0);
  return { key, salt: fromB64(o.salt), iter: o.iter };
}

// ---------- Einrichten, Entsperren, Sperren ----------

export async function setupNew(pin, backupPassword, data = newData()) {
  const deviceKey = await generateDeviceKey();
  const raw = randomBytes(32);
  const dataKey = await importAesKey(raw);
  const w = await wrapRaw(raw, pin, deviceKey);
  raw.fill(0);
  const meta = { v: 2, ...w, created: Date.now() };
  await db.setMany({
    meta,
    deviceKey,
    data: await encryptJSON(dataKey, data),
    backupKey: await makeBackupKeyRec(dataKey, backupPassword),
    attempts: { fails: 0, until: 0 },
  });
  const stored = await db.get('deviceKey');
  if (!stored || typeof stored.algorithm !== 'object') {
    throw new Error('Der Geräteschlüssel konnte nicht gespeichert werden. Bitte Safari aktuell halten.');
  }
  S.meta = meta; S.key = dataKey; S.data = data;
}

// Ergebnis: { ok } | { wrong, attempts } | { wait } | { broken }
export async function unlock(pin) {
  const a = await getAttempts();
  if (a.until > Date.now()) return { wait: a.until - Date.now() };
  const deviceKey = await db.get('deviceKey');
  if (!deviceKey) return { broken: true };
  let raw;
  try { raw = await unwrapRaw(S.meta, pin, deviceKey); } catch { return { wrong: true, attempts: await registerFail() }; }
  const key = await importAesKey(raw);
  raw.fill(0);
  await db.set('attempts', { fails: 0, until: 0 });
  const rec = await db.get('data');
  const data = await decryptJSON(key, rec.iv, rec.ct);
  const before = data.schemaVersion || 1;
  if (before < SCHEMA_VERSION) await db.set(`pre_migration_s${before}`, rec); // Kopie vor der Migration
  const migrated = migrate(data);
  S.key = key; S.data = migrated;
  if (migrated.schemaVersion !== before) await flush();
  return { ok: true };
}

export async function changePin(oldPin, newPin) {
  const deviceKey = await db.get('deviceKey');
  let raw;
  try { raw = await unwrapRaw(S.meta, oldPin, deviceKey); } catch { return false; }
  const w = await wrapRaw(raw, newPin, deviceKey);
  raw.fill(0);
  const meta = { ...S.meta, ...w, changed: Date.now() };
  await db.set('meta', meta);
  S.meta = meta;
  return true;
}

export async function changeBackupPassword(password) {
  await db.set('backupKey', await makeBackupKeyRec(S.key, password));
}

export async function replaceData(data) {
  S.data = migrate(data);
  await flush();
}

export async function lock() {
  await flush();
  S.key = null;
  S.data = null;
}

export async function wipeAll() {
  clearTimeout(timer);
  await chain;
  await db.clearAll();
  S.key = null; S.data = null; S.meta = null; S.legacyPending = null;
}

// ---------- Umstieg von Version 1 (App-Passwort) auf PIN ----------

export async function verifyLegacy(password) {
  const key = await deriveKey(password, S.meta.salt, S.meta.iter);
  const rec = await db.get('data');
  try {
    S.legacyPending = { oldMeta: S.meta, oldRec: rec, data: await decryptJSON(key, rec.iv, rec.ct) };
    return true;
  } catch {
    return false;
  }
}

export async function completeLegacyUpgrade(pin, backupPassword) {
  const { oldMeta, oldRec, data } = S.legacyPending;
  // Interne Kopie der alten Daten anlegen, bevor irgendetwas verändert wird
  await db.set('legacy_v1', { meta: oldMeta, data: oldRec, savedAt: Date.now() });
  await setupNew(pin, backupPassword, migrate(data));
  S.legacyPending = null;
}

export async function hasLegacyCopy() { return !!(await db.get('legacy_v1')); }

// Kopie vor einer Schema-Migration (z. B. „pre_migration_s2“ = Stand von Version 2), mit dem aktuellen Datenschlüssel verschlüsselt
export async function preMigrationVersions() {
  const out = [];
  for (let n = 2; n < SCHEMA_VERSION; n++) if (await db.get(`pre_migration_s${n}`)) out.push(n);
  return out;
}

export async function readPreMigration(n) {
  const rec = await db.get(`pre_migration_s${n}`);
  return migrate(await decryptJSON(S.key, rec.iv, rec.ct));
}

// Stand von vor dem Update lesen (altes App-Passwort nötig); Ergebnis bereits migriert, null = falsches Passwort
export async function readLegacyCopy(password) {
  const l = await db.get('legacy_v1');
  const key = await deriveKey(password, l.meta.salt, l.meta.iter);
  let data;
  try { data = await decryptJSON(key, l.data.iv, l.data.ct); } catch { return null; }
  return migrate(data);
}

// ---------- Migration ----------

export function migrate(d) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.groups)) throw new Error('Unbekanntes Datenformat.');
  if (!d.schemaVersion) d.schemaVersion = 1;
  if (d.schemaVersion > SCHEMA_VERSION) {
    throw new Error('Diese Daten stammen aus einer neueren App-Version. Bitte zuerst die App aktualisieren.');
  }
  while (d.schemaVersion < SCHEMA_VERSION) {
    const next = d.schemaVersion + 1;
    MIGRATIONS[next](d);
    d.schemaVersion = next;
  }
  fillDefaults(d.settings, defaultSettings());
  for (const g of d.groups) fillDefaults(g, newGroup(g.classId, g.fach));
  return d;
}

// Fehlende Schlüssel aus den Standardwerten ergänzen (Arrays werden nicht verändert)
function fillDefaults(target, defaults) {
  for (const [k, v] of Object.entries(defaults)) {
    if (!(k in target)) target[k] = v;
    else if (v && typeof v === 'object' && !Array.isArray(v) && target[k] && typeof target[k] === 'object' && !Array.isArray(target[k])) {
      if (!['pos', 'results', 'closed', 'lastGroup', 'key'].includes(k)) fillDefaults(target[k], v);
    }
  }
}

// Version 1 → 2: Punktekonto, individuelle Zeiträume, Hausaufgaben-Kategorie, Sitzplan aus Sicht der Lehrkraft
function migrateTo2(d) {
  const st = d.settings;
  const oldSport = (st.subjects && st.subjects.sport) || {};
  const oldPb = (st.subjects && st.subjects.pb) || {};
  const blockStart = oldSport.blockStart || '2026-08-24';

  const sport = sportConfig();
  const pb = pbConfig();
  carryConfig(sport, oldSport);
  carryConfig(pb, oldPb);
  const oldArts = oldPb.written && oldPb.written.arts;
  const oldDefaultArts = ['Exit-Ticket', 'Arbeitsblatt', 'Hausaufgabe', 'Sonstiges'];
  if (oldArts && oldArts.join('|') !== oldDefaultArts.join('|')) pb.written.arts = oldArts.slice();
  st.subjects = { sport, pb };
  delete st.rounding;

  const t = today();
  for (const g of d.groups) {
    g.lessons = []; // Stunden werden ab dem Update gezählt
    if (!Array.isArray(g.periods)) g.periods = [];
    const closed = g.closed || (g.closed = {});
    const hasData = g.entries.length > 0 || Object.keys(closed).length > 0;

    // Sport: bisherige 4-Wochen-Blöcke werden normale Zeiträume (gleiche ID → Zuordnung bleibt)
    if (g.fach === 'sport' && hasData) {
      const start = g.periodStart || blockStart;
      const k = Math.max(0, Math.floor(daysBetween(start, t) / 28));
      for (let i = 0; i <= Math.min(k, 60); i++) {
        const s = addDays(start, 28 * i);
        g.periods.push({ id: 'B' + s, name: `Block ${i + 1}`, start: s, end: addDays(s, 27) });
      }
    }
    delete g.periodStart;

    for (const [id, rec] of Object.entries(closed)) {
      const confirmed = Object.values(rec.results || {}).filter(r => r.confirmed);
      if (!g.periods.some(p => p.id === id) && confirmed.length) g.periods.push({ id, name: rec.label, start: rec.start, end: rec.end });
      for (const r of confirmed) r.legacy = true; // Note wurde im alten System bestätigt
    }
    g.periods.sort((a, b) => a.start.localeCompare(b.start));

    // PB: „Hausaufgaben vergessen“ → Hausaufgaben „−“
    if (g.fach === 'pb') {
      for (const e of g.entries) {
        if (e.cat === 'material' && e.sub === 'Hausaufgaben vergessen') {
          e.cat = 'hausaufgaben'; e.level = '-'; e.sign = -1; delete e.sub;
        }
      }
    }

    // Sitzpläne: Tafel war oben → um 180° drehen (Tafel unten, erste Reihe unten)
    for (const sp of g.seatplans || []) rotatePlan(sp);
  }
}

// Version 3 → 4: Häufigkeiten und Notenpunkte (Zuordnungstabelle siehe README)
function migrateTo4(d) {
  const st = d.settings;
  const oldSport = (st.subjects && st.subjects.sport) || {};
  const oldPb = (st.subjects && st.subjects.pb) || {};
  const sport = sportConfig();
  const pb = pbConfig();
  carryConfig4(sport, oldSport, 'sport');
  carryConfig4(pb, oldPb, 'pb');
  const oldArts = oldPb.written && oldPb.written.arts;
  if (Array.isArray(oldArts) && oldArts.length) pb.written.arts = oldArts.slice();
  st.subjects = { sport, pb };
  st.keys = defaultKeys();
  st.official = defaultOfficial();
  delete st.rounding;

  const t = today();
  const defPts = sport.cats.find(c => c.id === 'einsatzstufe').levels.find(l => l.id === sport.defaultLevel).pts;
  const levelPts = id => (sport.cats.find(c => c.id === 'einsatzstufe').levels.find(l => l.id === id) || {}).pts;
  for (const g of d.groups) {
    if (g.fach === 'sport') {
      const before = g.entries;
      const out = [];
      for (const e of before) {
        if (e.cat === 'protokoll') continue; // Protokoll entfällt komplett
        if (e.cat === 'notiz' && /^Entschuldigung nicht nachgereicht/.test(e.note || '')) continue;
        if (e.cat === 'einsatz') {
          // „Einsatz +“ → Einsatzstufe „gut“, wenn in dieser Stunde keine (niedrigere) Stufe eingetragen ist
          const hasStufe = before.some(x => x.sid === e.sid && x.date === e.date && x.cat === 'einsatzstufe')
            || out.some(x => x.sid === e.sid && x.date === e.date && x.cat === 'einsatzstufe');
          if (!hasStufe) out.push({ ...e, cat: 'einsatzstufe', level: 'gut', sign: 1 });
          continue;
        }
        if (e.cat === 'einsatzstufe') { out.push({ ...e, sign: Math.sign((levelPts(e.level) ?? defPts) - defPts) }); continue; }
        out.push(e);
      }
      g.entries = out;
      // Stichtag: Stunden bis zum Update ohne Einsatz-Eintrag gelten weiter als „gut“ (damaliger Standard)
      const past = g.lessons.filter(x => x <= t);
      if (past.length) g.legacyEinsatzUntil = past[past.length - 1];
    }
    for (const rec of Object.values(g.closed || {})) {
      for (const r of Object.values(rec.results || {})) {
        if (r.confirmed) {
          if (!r.text && r.feedback) r.text = Object.values(r.feedback).filter(x => typeof x === 'string' && x.trim()).join('\n\n');
          if (!r.legacy) r.legacy = 'v3';
        } else {
          delete r.feedback; delete r.belege; // unbestätigte Entwürfe werden neu erzeugt
        }
      }
    }
  }
}

// Version 4 → 5: Textbausteine mit fester Stufe, „Stunde einschätzen“, Stunden, die nicht zählen
// Die IDs der Bausteine bleiben, damit gespeicherte Begründungen erhalten bleiben.
const REASON_LEVEL_4 = { u5: 'sg', u3: 'sg', u4: 'sg', u1: 'gut', u2: 'gut', u6: 'gut', d1: 'ausr', d2: 'ausr', d3: 'ausr', d4: 'ausr', d5: 'ausr', d8: 'ausr', d6: 'mang', d7: 'mang', d9: 'mang', d10: 'mang' };
export function convertReasons(old) {
  if (Array.isArray(old)) return old;
  const defs = defaultReasons();
  if (!old || !(old.up || old.down)) return defs;
  const out = [];
  for (const [dir, fallback, tone] of [['up', 'gut', 'gelungen'], ['down', 'ausr', 'arbeiten']]) {
    for (const r of (old && old[dir]) || []) {
      out.push({ id: r.id, level: REASON_LEVEL_4[r.id] || fallback, tone, text: r.text, fb: r.fb || '' });
    }
  }
  // neu in 4.1 (befriedigend, ungenügend); in Version 4 entfernte Standardbausteine bleiben entfernt
  for (const d of defs) if (!REASON_LEVEL_4[d.id] && !out.some(r => r.id === d.id)) out.push(d);
  // Reihenfolge wie in der Standardliste (sehr gut → ungenügend), eigene Bausteine bei ihrer Stufe
  const order = ['sg', 'gut', 'befr', 'ausr', 'mang', 'ung'];
  const idx = r => { const i = defs.findIndex(d => d.id === r.id); return i < 0 ? 999 : i; };
  return out.sort((a, b) => (order.indexOf(a.level) - order.indexOf(b.level)) || (idx(a) - idx(b)));
}

function migrateTo5(d) {
  const sport = d.settings.subjects && d.settings.subjects.sport;
  const stufe = sport && (sport.cats || []).find(c => c.id === 'einsatzstufe');
  if (stufe) stufe.reasons = convertReasons(stufe.reasons);
  for (const g of d.groups) if (!Array.isArray(g.lessonsOff)) g.lessonsOff = [];
}

// Version 6 → 7: „Stunde einschätzen“ für PB – Kategorie „Einschätzung“, Merkmale und Stufenwerte in beiden PB-Wertesätzen
function migrateTo7(d) {
  const st = d.settings;
  const pb = st.subjects && st.subjects.pb;
  if (pb && Array.isArray(pb.cats) && !pb.cats.some(c => c.id === 'einschaetzung')) {
    const i = pb.cats.findIndex(c => c.id === 'abwesend');
    pb.cats.splice(i < 0 ? 0 : i + 1, 0, assessCat());
  }
  for (const id of ['pb-sek1', 'pb-sek2']) {
    const V = st.werte && st.werte[id];
    if (!V) continue;
    if (!V.assessPts) V.assessPts = { sg: 14, gut: 11, befr: 8, ausr: 5, mang: 2, ung: 0 };
    if (!V.assessAfb) V.assessAfb = defaultAssessAfb();
    if (!Array.isArray(V.merkmale)) V.merkmale = defaultMerkmale();
  }
}

// Version 5 → 6: vier getrennte Wertesätze (Sport/PB × Sek I/II), Stufe je Lerngruppe, Werte-Kopie abgeschlossener Zeiträume
function migrateTo6(d) {
  const st = d.settings;
  const subj = st.subjects || {};
  const ded = st.deductions || defaultDeductions();
  st.werte = {};
  for (const s of WERTE_SETS) st.werte[s.id] = werteFromConfig(s.fach, subj[s.fach], ded, s.stufe);
  delete st.deductions;
  if (!Array.isArray(st.werteLog)) st.werteLog = [];
  const shared = { freq: st.freq || defaultFreq(), keys: st.keys || defaultKeys() };
  for (const g of d.groups) {
    const cls = (d.classes || []).find(c => c.id === g.classId);
    g.stufe = cls && cls.sek2 ? 'sek2' : 'sek1'; // bisherige Einstellung der Klasse übernehmen
    for (const rec of Object.values(g.closed || {})) {
      if (rec && rec.closedAt && !rec.werte) rec.werte = clone({ stufe: g.stufe, set: st.werte[setId(g.fach, g.stufe)], ...shared });
    }
  }
}

function carryConfig4(n, o, fach) {
  if (o.thresholds) for (const k of Object.keys(n.thresholds)) if (Number.isFinite(o.thresholds[k])) n.thresholds[k] = o.thresholds[k];
  if (Number.isFinite(o.periodWeeks)) n.periodWeeks = o.periodWeeks;
  for (const oc of o.cats || []) {
    const nc = n.cats.find(c => c.id === oc.id);
    if (nc) { if (oc.hidden && nc.kind !== 'notiz') nc.hidden = true; continue; }
    if (oc.custom) {
      const plus = oc.plus === true || Number(oc.plus) > 0;
      const minus = !!oc.minus;
      n.cats.push({
        id: oc.id, label: oc.label, custom: true, hidden: !!oc.hidden,
        section: fach === 'sport' ? (plus && !minus ? 'plus' : 'abzug') : 'weitere',
        plus: plus || undefined, minus: minus ? 'leicht' : undefined,
        subs: oc.subs || [], hint: oc.hint || '',
        fb: minus ? `Bei „${oc.label}“ gab es {freq} Abzüge.` : `bei „${oc.label}“`,
        ziel: `Achte auf „${oc.label}“.`,
      });
    }
  }
}

// Version 2 → 3: Stundenwert in Prozent statt Punktekonto
function migrateTo3(d) {
  const st = d.settings;
  const oldSport = (st.subjects && st.subjects.sport) || {};
  const oldPb = (st.subjects && st.subjects.pb) || {};
  const sport = sportConfig();
  const pb = pbConfig();
  carryConfig3(sport, oldSport, 4);
  carryConfig3(pb, oldPb, 5);
  if (oldPb.written && Array.isArray(oldPb.written.arts) && oldPb.written.arts.length) pb.written.arts = oldPb.written.arts.slice();
  st.subjects = { sport, pb };
  delete st.rounding;

  for (const g of d.groups) {
    for (const e of g.entries) {
      if (e.cat === 'abwesend' && e.extra) { delete e.extra.excuse; if (!Object.keys(e.extra).length) delete e.extra; }
    }
    if (g.fach === 'sport') g.entries = g.entries.flatMap(e => mapSportEntry(e));
    for (const sp of g.seatplans || []) if (!sp.scale) sp.scale = 0.75;
    for (const rec of Object.values(g.closed || {})) {
      for (const r of Object.values(rec.results || {})) if (r.confirmed && !r.legacy) r.legacy = 'v2';
    }
  }
}

const note = (e, text) => {
  const out = { ...e, cat: 'notiz', sign: 0, note: e.note ? `${text} – ${e.note}` : text };
  delete out.level; delete out.sub;
  return out;
};
const as = (e, cat, level, sign) => {
  const out = { ...e, cat, sign };
  if (level) out.level = level; else delete out.level;
  return out;
};

function mapSportEntry(e) {
  switch (e.cat) {
    case 'respekt': return [e.sign > 0 ? as(e, 'fair', null, 1) : as(e, 'unfair', 'n', -1)];
    case 'einsatz': return [e.sign > 0 ? as(e, 'einsatz', null, 1) : as(e, 'einsatzstufe', 'befr', -1)];
    case 'passiv':
      if (e.level === 'p2' || e.level === 'p1') return [as(e, 'beteiligung', null, 1)];
      if (e.level === 'm1' || e.level === 'm2') return [as(e, 'einsatzstufe', 'befr', -1)];
      return [note(e, 'Passive Mitarbeit 0 (Version 2)')];
    case 'zusammenkommen':
    case 'aufbau':
      if (e.level) return [e];
      return [e.sign > 0 ? as(e, e.cat, 'plus', 1) : as(e, e.cat, 'laenger', -1)];
    case 'material': {
      const out = e.sub === 'Fingernägel zu lang' ? as(e, 'naegel', null, -1)
        : e.sub === 'Schmuck nicht abgelegt' ? as(e, 'schmuck', null, -1)
          : as(e, 'vergessen', null, -1);
      delete out.sub;
      return [out];
    }
    case 'entschuldigung': return [note(e, 'Entschuldigung nicht nachgereicht (Version 2)')];
    case 'befreit': {
      // Alte Befreiungen ohne Attest gelten als „Attest nachgereicht“ (sonst rückwirkend 0 %)
      const ex = { ...(e.extra || {}) };
      if (!ex.attest) ex.attestLater = true;
      return [{ ...e, extra: ex }];
    }
    default: return [e];
  }
}

function carryConfig3(n, o, step) {
  if (o.thresholds) for (const k of Object.keys(n.thresholds)) if (Number.isFinite(o.thresholds[k])) n.thresholds[k] = o.thresholds[k];
  if (Number.isFinite(o.periodWeeks)) n.periodWeeks = o.periodWeeks;
  for (const oc of o.cats || []) {
    const nc = n.cats.find(c => c.id === oc.id);
    if (nc) { if (oc.hidden && nc.kind !== 'notiz') nc.hidden = true; continue; }
    if (oc.custom) {
      n.cats.push({
        id: oc.id, label: oc.label, section: n.sections[2] ? n.sections[2].id : n.sections[1].id, custom: true, hidden: !!oc.hidden,
        plus: Number.isFinite(oc.plus) || oc.plus === true ? step : undefined,
        minus: Number.isFinite(oc.minus) || oc.minus === true ? -step : undefined,
        subs: oc.subs || [], hint: oc.hint || '', fb: oc.fb || {},
      });
    }
  }
  if (o.fbGeneric) for (const k of Object.keys(n.fbGeneric)) if (typeof o.fbGeneric[k] === 'string') n.fbGeneric[k] = o.fbGeneric[k];
}

function carryConfig(n, o) {
  if (o.thresholds) for (const k of Object.keys(n.thresholds)) if (Number.isFinite(o.thresholds[k])) n.thresholds[k] = o.thresholds[k];
  for (const oc of o.cats || []) {
    const nc = n.cats.find(c => c.id === oc.id);
    if (nc) { if (oc.hidden) nc.hidden = true; continue; }
    if (oc.custom) {
      n.cats.push({
        id: oc.id, label: oc.label, section: n.sections[1].id, custom: true, hidden: !!oc.hidden,
        plus: oc.plus ? 1 : undefined, minus: oc.minus ? -1 : undefined,
        subs: oc.subs || [], hint: oc.hint || '', fb: oc.fb || {},
      });
    }
  }
  if (o.fbGeneric) for (const k of Object.keys(n.fbGeneric)) if (typeof o.fbGeneric[k] === 'string') n.fbGeneric[k] = o.fbGeneric[k];
}

export function rotatePlan(sp) {
  const ps = Object.values(sp.pos || {});
  if (!ps.length) return;
  const minX = Math.min(...ps.map(p => p.x));
  const maxX = Math.max(...ps.map(p => p.x));
  const maxY = Math.max(...ps.map(p => p.y));
  for (const p of ps) { p.x = minX + maxX - p.x; p.y = maxY - p.y; }
}

// ---------- Aufbau ----------

export function newData() {
  const d = { schemaVersion: SCHEMA_VERSION, created: Date.now(), settings: defaultSettings(), classes: [], groups: [] };
  for (const c of DEFAULT_CLASSES) addClass(d, c.name, c.subjects);
  return d;
}

export function newGroup(classId, fach, stufe = 'sek1') {
  const plan = { id: uid(), name: 'Reihen', pos: {}, scale: 0.75 };
  return {
    id: uid(), classId, fach,
    stufe,               // 'sek1' | 'sek2' – bestimmt Wertesatz und Notenanzeige
    students: [],
    entries: [],
    lessons: [],         // angelegte Unterrichtstage (JJJJ-MM-TT)
    lessonsOff: [],      // davon: Stunden, die nicht zählen (Einträge bleiben, fließen aber nicht in die Note ein)
    closed: {},          // Zeitraum-ID → { label, start, end, closedAt, results }
    periods: [],         // individuell angelegte Zeiträume { id, name, start, end }
    tasks: [],           // PB: schriftliche Aufgaben
    seatplans: fach === 'pb' ? [plan] : [],
    activeSeat: fach === 'pb' ? plan.id : null,
    seatLocked: true,
  };
}

export function addClass(d, name, subjects) {
  const cls = { id: uid(), name };
  d.classes.push(cls);
  for (const f of subjects) d.groups.push(newGroup(cls.id, f, detectStufe(name)));
  return cls;
}

export function resetGroup(g) {
  const fresh = newGroup(g.classId, g.fach, g.stufe);
  fresh.id = g.id;
  Object.keys(g).forEach(k => delete g[k]);
  Object.assign(g, fresh);
}

// ---------- Abfragen ----------

export const getGroup = id => S.data.groups.find(g => g.id === id);
export const getClass = id => S.data.classes.find(c => c.id === id);
export const groupsOfClass = cid => S.data.groups
  .filter(g => g.classId === cid)
  .sort((a, b) => SUBJECT_ORDER.indexOf(a.fach) - SUBJECT_ORDER.indexOf(b.fach));
export const stufeOf = g => (g.stufe === 'sek2' || g.stufe === 'sek1' ? g.stufe : getClass(g.classId)?.sek2 ? 'sek2' : 'sek1');
export const isSek2 = g => stufeOf(g) === 'sek2';

// Wirksame Konfiguration einer Lerngruppe: Texte/Kategorien des Fachs + Zahlen aus dem Wertesatz ihrer Stufe.
// Für einen abgeschlossenen Zeitraum gelten die beim Abschließen gespeicherten Werte.
export function subjCfg(g, p) {
  const st = S.data.settings;
  const snap = p && p.rec && p.rec.closedAt && p.rec.werte;
  if (snap && snap.set) return applyWerte(st.subjects[g.fach], g.fach, snap.set, { freq: snap.freq || st.freq, keys: snap.keys || st.keys });
  return cfgFor(g.fach, stufeOf(g));
}
export const cfgFor = (fach, stufe) => {
  const st = S.data.settings;
  return applyWerte(st.subjects[fach], fach, st.werte && st.werte[setId(fach, stufe)], st);
};

// Kopie der verwendeten Werte beim Abschließen eines Zeitraums
export function snapshotWerte(g) {
  const st = S.data.settings;
  const stufe = stufeOf(g);
  return clone({ stufe, set: st.werte[setId(g.fach, stufe)], freq: st.freq, keys: st.keys });
}
export const findStudent = (g, sid) => g.students.find(s => s.id === sid);
export const studentLabel = st => st ? (st.kuerzel ? `${st.vorname} ${st.kuerzel}` : st.vorname) : '(gelöscht)';
export const sortedStudents = g => [...g.students].sort((a, b) =>
  studentLabel(a).localeCompare(studentLabel(b), 'de', { sensitivity: 'base' }));

// ---------- Stunden und Einträge ----------

export function addLesson(g, date) {
  if (!g.lessons.includes(date)) {
    g.lessons.push(date);
    g.lessons.sort();
  }
}

export function removeLesson(g, date) {
  g.lessons = g.lessons.filter(d => d !== date);
  g.lessonsOff = (g.lessonsOff || []).filter(d => d !== date);
}

export const lessonCounts = (g, date) => g.lessons.includes(date) && !(g.lessonsOff || []).includes(date);

// Schalter „Stunde zählt“ (legt die Stunde bei Bedarf an)
export function setLessonCounts(g, date, counts) {
  addLesson(g, date);
  const off = (g.lessonsOff || []).filter(d => d !== date);
  if (!counts) off.push(date);
  g.lessonsOff = off.sort();
}

// Stunde löschen: das Datum und alle Einträge dieses Tages
export function deleteLesson(g, date) {
  removeLesson(g, date);
  g.entries = g.entries.filter(e => e.date !== date);
}

// +1 = positiv, −1 = Abzug, 0 = wertungsfrei bzw. Standard
export function entrySign(cfg, cat, level, fallback = 0) {
  if (!cat) return fallback || 0;
  if ((cat.kind === 'base' || cat.kind === 'assess') && level) {
    const def = cat.levels.find(l => l.id === (cat.kind === 'assess' ? 'befr' : cfg.defaultLevel));
    return Math.sign(Number(level.pts) - Number(def ? def.pts : 8));
  }
  if (cat.kind === 'zero') return -1;
  if (cat.neutral) return 0;
  if (level) return level.effect === 'plus' || level.effect === 'beitrag' ? 1 : level.effect === 'leicht' || level.effect === 'schwer' ? -1 : 0;
  return fallback || 0;
}

const isAbsent = (g, sid, date) => g.entries.some(e => e.sid === sid && e.cat === 'abwesend' && e.date === date);

// Ergebnis: { added: [...], skipped: [sid …] } (skipped = an diesem Tag nicht anwesend)
export function addEntries(g, sids, o) {
  const stunde = currentLesson(S.data.settings.bell);
  const ts = Date.now();
  const cfg = subjCfg(g);
  const cat = cfg.cats.find(c => c.id === o.cat);
  const level = cat && cat.levels ? cat.levels.find(l => l.id === o.level) : null;
  // Vorzeichen für Anzeige und Häufungshinweis
  const sign = entrySign(cfg, cat, level, o.sign);
  const date = o.date || today();
  const added = [], skipped = [];
  addLesson(g, date);
  for (const sid of sids) {
    if (o.cat === 'abwesend') {
      if (isAbsent(g, sid, date)) continue;
      // Wertungsfrei: Hausaufgaben dieses Tages entfallen, Schriftliches wird „nicht anwesend“
      g.entries = g.entries.filter(e => !(e.sid === sid && e.cat === 'hausaufgaben' && e.date === date));
      for (const t of g.tasks) if (t.date === date) t.results[sid] = 'abs';
    }
    if (cat && cat.onePerDay) {
      if (isAbsent(g, sid, date)) { skipped.push(sid); continue; }
      g.entries = g.entries.filter(e => !(e.sid === sid && e.cat === o.cat && e.date === date));
    }
    // Pro Tag nur eine Einsatzstufe bzw. PB-Einschätzung und ein „passive Aufgabe“
    if (cat && (cat.kind === 'base' || cat.kind === 'assess' || cat.kind === 'passive')) {
      g.entries = g.entries.filter(e => !(e.sid === sid && e.cat === o.cat && e.date === date));
    }
    const e = { id: uid(), sid, cat: o.cat, sign, date, stunde: o.date ? 0 : stunde, ts };
    if (o.level) e.level = o.level;
    if (o.sub) e.sub = o.sub;
    if (o.note) e.note = o.note;
    if (o.extra) e.extra = { ...o.extra };
    if (o.reasons && o.reasons.length) e.reasons = o.reasons.slice();
    if (o.computed) { e.computed = true; e.value = o.value; } // „Stunde einschätzen“: Wert aus den Begründungen
    g.entries.push(e);
    added.push(e);
  }
  save();
  return { added, skipped };
}
