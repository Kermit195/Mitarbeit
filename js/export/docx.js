// Word-Datei (.docx) mit Feedback-Schnipseln: A4 hoch, Tabelle mit 2 Spalten, gestrichelte Schnittlinien,
// Schrift 10 pt, Zeilen nicht über Seitenumbrüche geteilt. Echter, bearbeitbarer Text.

import { zip } from './zip.js';

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const run = (text, bold) => `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>${bold ? '<w:b/>' : ''}<w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
const para = (text, { bold = false, after = 40 } = {}) => `<w:p><w:pPr><w:spacing w:before="0" w:after="${after}" w:line="252" w:lineRule="auto"/></w:pPr>${text ? run(text, bold) : ''}</w:p>`;

const CELL_W = 4819; // (11906 − 2 × 1134) / 2 Twips

function cell(snippet, headings) {
  if (!snippet) return `<w:tc><w:tcPr><w:tcW w:w="${CELL_W}" w:type="dxa"/></w:tcPr><w:p/></w:tc>`;
  const out = [para(snippet.title, { bold: true, after: 20 })];
  if (snippet.grade) out.push(para(snippet.grade, { bold: true, after: 80 }));
  for (const line of String(snippet.text || '').split('\n')) {
    const t = line.trimEnd();
    if (!t) { out.push(para('', { after: 0 })); continue; }
    out.push(para(t, { bold: headings.includes(t.trim()) }));
  }
  return `<w:tc><w:tcPr><w:tcW w:w="${CELL_W}" w:type="dxa"/></w:tcPr>${out.join('')}</w:tc>`;
}

// snippets: [{ title, grade, text }], headings: Zeilen, die fett gesetzt werden
export function buildDocx(snippets, headings = []) {
  const border = side => `<w:${side} w:val="dashed" w:sz="6" w:space="0" w:color="7F7F7F"/>`;
  const rows = [];
  for (let i = 0; i < snippets.length; i += 2) {
    rows.push(`<w:tr><w:trPr><w:cantSplit/></w:trPr>${cell(snippets[i], headings)}${cell(snippets[i + 1], headings)}</w:tr>`);
  }
  const table = `<w:tbl><w:tblPr><w:tblW w:w="${2 * CELL_W}" w:type="dxa"/><w:tblLayout w:type="fixed"/>`
    + `<w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(border).join('')}</w:tblBorders>`
    + '<w:tblCellMar><w:top w:w="140" w:type="dxa"/><w:left w:w="160" w:type="dxa"/><w:bottom w:w="140" w:type="dxa"/><w:right w:w="160" w:type="dxa"/></w:tblCellMar>'
    + `</w:tblPr><w:tblGrid><w:gridCol w:w="${CELL_W}"/><w:gridCol w:w="${CELL_W}"/></w:tblGrid>${rows.join('')}</w:tbl>`;
  const document = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
    + table
    + '<w:p/><w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="850" w:right="1134" w:bottom="850" w:left="1134" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>'
    + '</w:body></w:document>';
  const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    + '<Default Extension="xml" ContentType="application/xml"/>'
    + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
    + '</Types>';
  const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
    + '</Relationships>';
  return zip([
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: rels },
    { name: 'word/document.xml', data: document },
  ]);
}
