// Feedback-Schnipsel exportieren (Word) – unverschlüsselt, nur zum Drucken

import { h } from '../util.js';
import { subjCfg, getClass, findStudent } from '../model.js';
import { SUBJECT_NAMES } from '../defaults.js';
import { openSheet, btn, toast } from '../ui.js';
import { feedbackHead } from '../feedback.js';
import { shareFile } from '../backup.js';
import { buildDocx } from '../export/docx.js';

const WARN = 'Diese Datei ist nicht verschlüsselt. Nur zum Drucken verwenden, danach löschen und nicht in iCloud oder anderen Cloudspeichern ablegen.';
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export function snippetsFor(g, p, withGrade) {
  const rec = g.closed[p.id];
  if (!rec) return [];
  return Object.entries(rec.results)
    .filter(([sid, r]) => r.confirmed && findStudent(g, sid))
    .map(([sid, r]) => {
      const head = feedbackHead(g, sid, p, r.grade, { withGrade });
      return { name: findStudent(g, sid).vorname, title: head.title, grade: head.grade, text: r.text || '' };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'de', { sensitivity: 'base' }));
}

export function buildExportFile(g, p, withGrade) {
  const fb = subjCfg(g).feedback;
  const headings = [fb.gelungen, fb.arbeiten, fb.ziel];
  const bytes = buildDocx(snippetsFor(g, p, withGrade), headings);
  const safe = s => String(s).replace(/[^\wäöüÄÖÜß.-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  const name = `Feedback-${safe(getClass(g.classId).name)}-${safe(SUBJECT_NAMES[g.fach])}-${safe(p.label)}.docx`;
  return new File([bytes], name, { type: DOCX_MIME });
}

function exportFlow(g, p, withGrade) {
  const s = openSheet('Hinweis vor dem Export', [
    h('p.warnbox', WARN),
    h('div.btnrow',
      btn('Abbrechen', () => s.close(), 'ghost'),
      btn('Verstanden – Datei erstellen', () => {
        let file;
        try { file = buildExportFile(g, p, withGrade); } catch (err) { toast('Export fehlgeschlagen: ' + err.message); return; }
        // Das Teilen-Menü muss direkt durch einen Fingertipp geöffnet werden – daher eigener Schritt
        s.setTitle('Datei bereit');
        s.setBody([
          h('p', h('strong', file.name), ` (${Math.max(1, Math.round(file.size / 1024))} KB)`),
          h('p.muted', 'Über das Teilen-Menü drucken oder an ein Programm übergeben. Danach die Datei löschen.'),
          h('div.btnrow',
            btn('Schließen', () => s.close(), 'ghost'),
            btn('Teilen / Drucken …', async () => {
              try { await shareFile(file); s.close(); } catch (err) { if (!err || err.name !== 'AbortError') toast('Teilen fehlgeschlagen.'); }
            }, 'primary')),
        ]);
      }, 'primary')),
  ], { small: true });
}

export function exportSection(g, p) {
  const gradeBox = h('input', { type: 'checkbox', checked: true });
  const count = snippetsFor(g, p, true).length;
  return h('div.card.export',
    h('h3', 'Feedback-Schnipsel zum Ausdrucken'),
    h('p.muted', `${count} bestätigte ${count === 1 ? 'Rückmeldung' : 'Rückmeldungen'} · A4, zwei Spalten mit Schnittlinien, alphabetisch nach Vornamen.`),
    h('label.check', gradeBox, h('span', 'Note auf den Schnipseln anzeigen')),
    h('div.btnrow.left',
      btn('Feedback-Schnipsel exportieren (Word)', () => exportFlow(g, p, gradeBox.checked), 'primary')));
}
