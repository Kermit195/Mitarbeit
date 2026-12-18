// Zeitraum-Abschluss Person für Person: Vorschlag bestätigen oder ändern, Feedback erzeugen, (PB) Selbsteinschätzung

import { h } from '../util.js';
import { save, subjCfg, isSek2, sortedStudents, studentLabel, findStudent } from '../model.js';
import { render } from '../nav.js';
import { openSheet, btn, confirmDialog, toast } from '../ui.js';
import { compute, ensureRec, weakSek2 } from '../grading.js';
import { buildFeedbackText, feedbackHead } from '../feedback.js';
import { fmtGrade, gradeName, studentSummary, SEK2_WARN } from './common.js';
import { presentFeedback, presentSelf } from './present.js';

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Text kopiert.');
  } catch {
    const ta = h('textarea', { style: { position: 'fixed', opacity: '0' } });
    ta.value = text;
    document.body.append(ta);
    ta.select();
    try { document.execCommand('copy'); toast('Text kopiert.'); } catch { toast('Kopieren nicht möglich.'); }
    ta.remove();
  }
}

export const headText = head => [head.title, head.grade].filter(Boolean).join('\n');

export function openWizard(g, p, startSid) {
  const cfg = subjCfg(g);
  const sek2 = isSek2(g);
  const order = sortedStudents(g).map(s => s.id);
  let idx = Math.max(0, order.indexOf(startSid));
  const rec = ensureRec(g, p);
  save();
  const sheet = openSheet('', [], { full: true, onClose: render });
  const headings = [cfg.feedback.gelungen, cfg.feedback.arbeiten, cfg.feedback.ziel];

  const show = () => {
    const sid = order[idx];
    const st = findStudent(g, sid);
    const res = compute(g, sid, p);
    let r = rec.results[sid];
    if (!r) r = rec.results[sid] = { confirmed: false };
    sheet.setTitle(`${studentLabel(st)} · ${p.label} (${idx + 1}/${order.length})`);
    let grade = r.confirmed ? r.grade : res.grade;

    // Vorschlag
    const nachweis = h('div');
    let nOpen = false;
    const proposal = h('section.card.proposal',
      h('div.prop-main',
        h('div', h('small', res.provisional ? 'Notenvorschlag (vorläufig)' : 'Notenvorschlag'),
          h('div.big', res.grade === null ? 'keine gewertete Stunde' : gradeName(g, res.grade))),
        h('div.muted.small', res.grade === null ? '' : `${res.points} Notenpunkte aus ${res.total} gewerteten von ${res.lessons} gezählten Stunden`),
        weakSek2(g, res.grade) && h('p.warnbox', SEK2_WARN),
        r.confirmed && h('span.tag.ok', `bestätigt: ${fmtGrade(g, r.grade)}`),
        r.confirmed && r.legacy && h('p.hint', 'Diese Note wurde vor einem Update im älteren Bewertungssystem bestätigt.')),
      btn('Nachweis anzeigen', e => {
        nOpen = !nOpen;
        e.currentTarget.textContent = nOpen ? 'Nachweis ausblenden' : 'Nachweis anzeigen';
        nachweis.replaceChildren(...(nOpen ? [studentSummary(g, sid, p)] : []));
      }, 'ghost'));

    // Note: Vorschlag bestätigen oder andere Note/Punkte wählen
    const values = sek2 ? Array.from({ length: 16 }, (_, i) => 15 - i) : [1, 2, 3, 4, 5, 6];
    const reason = h('textarea', { rows: 2, placeholder: 'Begründung der Abweichung – erscheint auch im Feedback' });
    reason.value = r.reason || '';
    const reasonWrap = h('label.field', h('span', 'Begründung der Abweichung (erforderlich)'), reason);
    const gradeBtns = h('div.grades' + (sek2 ? '.sek2' : ''));
    const err = h('p.error');

    // Feedback
    const headBox = h('div.fb-head');
    const text = h('textarea.fb-text', { rows: 14, onInput: () => { r.textEdited = true; r.text = text.value; save(); } });
    const regenerate = () => {
      text.value = buildFeedbackText(g, sid, p, { grade, reason: reason.value.trim(), proposal: res.grade });
      r.text = text.value;
      r.textEdited = false;
      save();
    };
    const updateHead = () => {
      const hd = feedbackHead(g, sid, p, grade);
      headBox.replaceChildren(h('strong', hd.title), hd.grade ? h('div', hd.grade) : null);
    };
    const updateGrades = () => {
      for (const b of gradeBtns.children) {
        b.classList.toggle('active', String(grade) === b.dataset.v);
        b.classList.toggle('proposal', String(res.grade) === b.dataset.v);
      }
      reasonWrap.hidden = grade === res.grade;
      updateHead();
      if (autoText()) regenerate();
    };
    // Gespeicherte Texte bestätigter Ergebnisse bleiben unverändert; sonst folgt der Text der Note, bis er bearbeitet wird
    const autoText = () => !r.confirmed && !r.textEdited;
    for (const n of [...values, null]) {
      gradeBtns.append(h('button.gbtn', { type: 'button', dataset: { v: String(n) }, onClick: () => { grade = n; updateGrades(); } },
        n === null ? 'keine Note' : String(n)));
    }
    reason.addEventListener('input', () => { if (autoText()) regenerate(); });

    // PB: Lehrer- und Selbsteinschätzung
    let assess = null;
    if (g.fach === 'pb') {
      if (!r.teacher) r.teacher = {};
      const scale = cfg.selfScale;
      const rows = cfg.areas.map(a => {
        const seg = h('div.scale');
        for (let i = 1; i <= scale.length; i++) {
          seg.append(h('button' + (r.teacher[a.id] === i ? '.active' : ''), {
            type: 'button', title: scale[i - 1],
            onClick: () => {
              r.teacher[a.id] = r.teacher[a.id] === i ? undefined : i;
              save();
              for (const b of seg.children) b.classList.toggle('active', Number(b.textContent) === r.teacher[a.id]);
            },
          }, String(i)));
        }
        const self = r.self && r.self[a.id];
        const diff = self && r.teacher[a.id] && Math.abs(self - r.teacher[a.id]) >= 2;
        return h('tr', h('th', a.label), h('td', seg),
          h('td.selfval' + (diff ? '.diff' : ''), self ? `${self} – ${scale[self - 1]}` : '–'));
      });
      assess = h('section',
        h('h3', 'Einschätzung (optional)'),
        h('p.muted.small', scale.map((s, i) => `${i + 1} = ${s}`).join(' · ')),
        h('div.table-wrap', h('table.assess',
          h('thead', h('tr', h('th', 'Bereich'), h('th', 'Lehrkraft'), h('th', 'Selbsteinschätzung'))),
          h('tbody', rows))),
        h('div.btnrow.left', btn(r.self ? 'Selbsteinschätzung wiederholen' : 'Selbsteinschätzung durch Schüler:in (Präsentationsmodus)', () => {
          presentSelf(st.vorname, cfg, vals => { r.self = vals; r.selfAt = Date.now(); save(); show(); });
        }, 'ghost')));
    }

    const confirmAndNext = () => {
      if (grade !== res.grade && !reason.value.trim()) { err.textContent = 'Bei abweichender Note bitte eine Begründung eintragen.'; reason.focus(); return; }
      r.grade = grade;
      r.reason = grade !== res.grade ? reason.value.trim() : '';
      r.proposalPoints = res.points;
      r.proposalGrade = res.grade;
      r.total = res.total;
      r.text = text.value;
      for (const k of ['legacy', 'feedback', 'belege', 'proposalPct', 'graded']) delete r[k];
      r.confirmed = true;
      r.confirmedAt = Date.now();
      save();
      const next = order.findIndex((id, i) => i > idx && !(rec.results[id] && rec.results[id].confirmed));
      if (next >= 0) { idx = next; show(); return; }
      const anyOpen = order.findIndex(id => !(rec.results[id] && rec.results[id].confirmed));
      if (anyOpen >= 0) { idx = anyOpen; show(); return; }
      sheet.close();
      toast(rec.closedAt ? 'Gespeichert.' : 'Alle Noten bestätigt – der Zeitraum kann jetzt abgeschlossen werden.');
    };

    sheet.setBody([
      proposal,
      nachweis,
      h('section', h('h3', sek2 ? 'Notenpunkte' : 'Note'), h('p.muted.small', 'Vorschlag bestätigen oder eine andere Note wählen.'), gradeBtns, reasonWrap),
      h('section',
        h('div.sec-head', h('h3', 'Feedback'),
          h('div.btnrow', btn('Neu erzeugen', async () => {
            if (r.textEdited && !await confirmDialog('Text neu aus den Bausteinen erzeugen? Eigene Änderungen gehen verloren.', { ok: 'Neu erzeugen' })) return;
            regenerate();
          }, 'ghost small'),
          btn('Text kopieren', () => copyText(`${headText(feedbackHead(g, sid, p, grade))}\n\n${text.value}`), 'ghost small'))),
        h('p.muted.small', 'Automatisch aus Satzbausteinen erzeugt – persönlich, ohne Zahlen. Vor dem Speichern frei bearbeitbar.'),
        headBox, text),
      assess,
      err,
      h('div.wiz-foot',
        btn('‹ Vorherige', () => { idx = Math.max(0, idx - 1); show(); }, 'ghost', { disabled: idx === 0 }),
        btn('Präsentieren', () => presentFeedback(feedbackHead(g, sid, p, grade), text.value, headings), 'ghost'),
        h('span.spacer'),
        btn(r.confirmed ? 'Speichern & weiter ›' : 'Bestätigen & weiter ›', confirmAndNext, 'primary big')),
    ]);
    if (r.text) text.value = r.text;
    else if (r.confirmed) regenerate();
    updateGrades();
  };
  show();
}
