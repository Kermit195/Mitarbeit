// Präsentationsmodus: zeigt nur die Daten einer Person im Vollbild

import { h, append } from '../util.js';

function openPresent() {
  const inner = h('div.present-inner');
  const exit = h('button.present-exit', { type: 'button' }, 'Zum Beenden 2 Sek. gedrückt halten');
  const ov = h('div.present', { role: 'dialog', 'aria-modal': 'true' }, exit, inner);
  let t = null;
  const close = () => {
    ov.remove();
    document.body.classList.remove('presenting');
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (fsEl) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
  };
  exit.addEventListener('pointerdown', e => {
    e.preventDefault();
    exit.classList.add('holding');
    clearTimeout(t);
    t = setTimeout(close, 2000);
  });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) {
    exit.addEventListener(ev, () => { clearTimeout(t); exit.classList.remove('holding'); });
  }
  exit.addEventListener('contextmenu', e => e.preventDefault());
  document.body.classList.add('presenting');
  document.body.append(ov);
  const de = document.documentElement;
  try {
    const req = de.requestFullscreen || de.webkitRequestFullscreen;
    if (req) { const r = req.call(de); if (r && r.catch) r.catch(() => {}); }
  } catch { /* Vollbild nicht verfügbar – die Ansicht deckt trotzdem alles ab */ }
  return { ov, inner, close };
}

// Feedback einer Person (nur diese eine Person): Kopf und Text, Abschnitte nach Überschriften gegliedert
export function presentFeedback(head, text, headings = []) {
  const { inner } = openPresent();
  const blocks = String(text || '').split(/\n\s*\n/).map(b => b.trim()).filter(Boolean);
  const kind = title => (title === headings[0] ? 'good' : title === headings[1] ? 'work' : title === headings[2] ? 'tip' : 'plain');
  inner.append(
    h('h1', head.title),
    head.grade && h('p.p-lead', h('strong', head.grade)),
    h('div.p-stack', blocks.map(b => {
      const [first, ...rest] = b.split('\n');
      if (headings.includes(first.trim())) return h('div.p-sec.' + kind(first.trim()), h('h3', first.trim()), h('p', rest.join('\n')));
      return h('div.p-sec.plain', h('p', b));
    })));
}

// Bewertungsmaßstab für die Klasse – ohne Schülerdaten
export function presentScale(view) {
  const { inner } = openPresent();
  inner.append(view);
}

export function presentSelf(name, cfg, onDone) {
  const { ov, inner } = openPresent();
  const vals = {};
  const build = () => {
    const y = ov.scrollTop;
    inner.replaceChildren();
    append(inner, [
      h('h1', `Selbsteinschätzung – ${name}`),
      h('p.p-lead', 'Wie schätzt du dich in den letzten Wochen ein? Tippe bei jeder Aussage eine Antwort an.'),
      cfg.areas.map(a => h('section.p-q',
        h('h2', a.label),
        h('p', a.self),
        h('div.p-scale', cfg.selfScale.map((lbl, i) => h('button.p-opt' + (vals[a.id] === i + 1 ? '.active' : ''), {
          type: 'button',
          onClick: () => { vals[a.id] = i + 1; build(); },
        }, h('span.p-num', String(i + 1)), h('span', lbl)))))),
      h('div.p-done', h('button.btn.primary.big', {
        type: 'button',
        disabled: cfg.areas.some(a => !vals[a.id]),
        onClick: () => {
          onDone({ ...vals });
          inner.replaceChildren(h('h1', `Danke, ${name}!`), h('p.p-lead', 'Bitte gib das iPad jetzt zurück.'));
          ov.scrollTop = 0;
        },
      }, 'Fertig'))]);
    ov.scrollTop = y;
  };
  build();
}
