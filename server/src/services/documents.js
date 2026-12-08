// ATS-friendly CV and cover letter export (single column, standard fonts, real text – no images).
import PDFDocument from 'pdfkit';
import { Document, Packer, Paragraph, TextRun, BorderStyle, AlignmentType, TabStopType, LevelFormat } from 'docx';

const C = { ink: '#222222', muted: '#555555', accent: '#3E5F4A', rule: '#B9C7BC' };

const contactParts = (h) => [h.location, h.email, h.phone, h.linkedin, h.github, h.portfolio].filter(Boolean);

// ------------------------------------------------------------------ PDF
function pdfToBuffer(build) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margins: { top: 46, bottom: 46, left: 52, right: 52 }, info: { Creator: 'ApplyMate AI' } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    build(doc);
    doc.end();
  });
}

function pdfSection(doc, title) {
  doc.moveDown(0.6);
  doc.font('Helvetica-Bold').fontSize(10.5).fillColor(C.accent).text(title.toUpperCase(), { characterSpacing: 0.8 });
  const y = doc.y + 2;
  doc.moveTo(doc.page.margins.left, y).lineTo(doc.page.width - doc.page.margins.right, y).lineWidth(0.7).strokeColor(C.rule).stroke();
  doc.moveDown(0.45);
  doc.fillColor(C.ink);
}

function pdfBullets(doc, bullets) {
  for (const b of bullets || []) {
    if (!b) continue;
    doc.font('Helvetica').fontSize(9.8).fillColor(C.ink).text(`•  ${b}`, { indent: 0, paragraphGap: 1.5, lineGap: 1 });
  }
}

function pdfEntryHead(doc, left, right, sub) {
  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const y = doc.y;
  doc.font('Helvetica-Bold').fontSize(10.5).fillColor(C.ink).text(left, { width: width - 140 });
  const yAfter = doc.y;
  if (right) doc.font('Helvetica').fontSize(9.5).fillColor(C.muted).text(right, doc.page.margins.left, y + 1, { width, align: 'right' });
  doc.y = Math.max(yAfter, doc.y);
  doc.x = doc.page.margins.left;
  if (sub) doc.font('Helvetica-Oblique').fontSize(9.5).fillColor(C.muted).text(sub);
  doc.moveDown(0.15);
}

export function cvPdf(cv) {
  return pdfToBuffer((doc) => {
    const h = cv.header || {};
    doc.font('Helvetica-Bold').fontSize(20).fillColor(C.ink).text(h.name || '', { align: 'left' });
    if (cv.headline) doc.font('Helvetica').fontSize(10.5).fillColor(C.accent).text(cv.headline);
    doc.moveDown(0.2);
    doc.font('Helvetica').fontSize(9.2).fillColor(C.muted).text(contactParts(h).join('  |  '));
    if (cv.summary) { pdfSection(doc, 'Professional Summary'); doc.font('Helvetica').fontSize(9.8).fillColor(C.ink).text(cv.summary, { lineGap: 1.5 }); }
    if (cv.skills?.length) {
      pdfSection(doc, 'Technical Skills');
      for (const g of cv.skills) {
        if (!g.items?.length) continue;
        doc.font('Helvetica-Bold').fontSize(9.8).fillColor(C.ink).text(`${g.category}: `, { continued: true }).font('Helvetica').text(g.items.join(', '), { lineGap: 1 });
      }
    }
    if (cv.experience?.length) {
      pdfSection(doc, 'Experience');
      for (const e of cv.experience) {
        pdfEntryHead(doc, `${e.title} — ${e.company}`, e.dates, e.location);
        pdfBullets(doc, e.bullets);
        doc.moveDown(0.4);
      }
    }
    if (cv.projects?.length) {
      pdfSection(doc, 'Projects');
      for (const p of cv.projects) {
        pdfEntryHead(doc, p.name, '', [p.technologies?.join(', '), p.link].filter(Boolean).join('  |  '));
        pdfBullets(doc, p.bullets);
        doc.moveDown(0.4);
      }
    }
    if (cv.education?.length) {
      pdfSection(doc, 'Education');
      for (const e of cv.education) {
        pdfEntryHead(doc, [e.degree, e.institution].filter(Boolean).join(' — '), e.dates, e.details);
      }
    }
    if (cv.certifications?.length) {
      pdfSection(doc, 'Certifications');
      pdfBullets(doc, cv.certifications.map((c) => [c.name, c.issuer, c.date].filter(Boolean).join(' — ')));
    }
    if (cv.languages?.length) {
      pdfSection(doc, 'Languages');
      doc.font('Helvetica').fontSize(9.8).fillColor(C.ink).text(cv.languages.join(', '));
    }
  });
}

export function letterPdf(text, header = {}) {
  return pdfToBuffer((doc) => {
    if (header.name) {
      doc.font('Helvetica-Bold').fontSize(16).fillColor(C.ink).text(header.name);
      doc.font('Helvetica').fontSize(9.2).fillColor(C.muted).text(contactParts(header).join('  |  '));
      doc.moveDown(1.2);
    }
    doc.font('Helvetica').fontSize(9.8).fillColor(C.muted).text(new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }));
    doc.moveDown(1);
    doc.font('Helvetica').fontSize(10.5).fillColor(C.ink);
    for (const para of String(text || '').split(/\n{2,}/)) {
      doc.text(para.trim(), { lineGap: 2.2, paragraphGap: 0 });
      doc.moveDown(0.8);
    }
  });
}

// ------------------------------------------------------------------ DOCX
const run = (text, o = {}) => new TextRun({ text, font: 'Calibri', size: o.size || 21, bold: o.bold, italics: o.italics, color: o.color });
const sectionHead = (t) => new Paragraph({
  spacing: { before: 220, after: 80 },
  border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'B9C7BC', space: 2 } },
  children: [run(t.toUpperCase(), { bold: true, size: 22, color: '3E5F4A' })],
});
const bullet = (t) => new Paragraph({ numbering: { reference: 'bullets', level: 0 }, spacing: { after: 40 }, children: [run(t)] });
const entryHead = (left, right) => new Paragraph({
  tabStops: [{ type: TabStopType.RIGHT, position: 9600 }],
  spacing: { before: 100, after: 20 },
  children: [run(left, { bold: true, size: 22 }), ...(right ? [run(`\t${right}`, { color: '555555', size: 20 })] : [])],
});
const subLine = (t) => new Paragraph({ spacing: { after: 40 }, children: [run(t, { italics: true, color: '555555', size: 20 })] });

const numbering = { config: [{ reference: 'bullets', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360, hanging: 240 } } } }] }] };
const page = { page: { margin: { top: 900, bottom: 900, left: 1000, right: 1000 } } };

export async function cvDocx(cv) {
  const h = cv.header || {};
  const ch = [
    new Paragraph({ children: [run(h.name || '', { bold: true, size: 40 })] }),
    ...(cv.headline ? [new Paragraph({ children: [run(cv.headline, { color: '3E5F4A', size: 22 })] })] : []),
    new Paragraph({ spacing: { after: 80 }, children: [run(contactParts(h).join('  |  '), { color: '555555', size: 19 })] }),
  ];
  if (cv.summary) ch.push(sectionHead('Professional Summary'), new Paragraph({ children: [run(cv.summary)] }));
  if (cv.skills?.length) {
    ch.push(sectionHead('Technical Skills'));
    for (const g of cv.skills) if (g.items?.length) ch.push(new Paragraph({ spacing: { after: 40 }, children: [run(`${g.category}: `, { bold: true }), run(g.items.join(', '))] }));
  }
  if (cv.experience?.length) {
    ch.push(sectionHead('Experience'));
    for (const e of cv.experience) {
      ch.push(entryHead(`${e.title} — ${e.company}`, e.dates));
      if (e.location) ch.push(subLine(e.location));
      for (const b of e.bullets || []) ch.push(bullet(b));
    }
  }
  if (cv.projects?.length) {
    ch.push(sectionHead('Projects'));
    for (const p of cv.projects) {
      ch.push(entryHead(p.name, ''));
      const sub = [p.technologies?.join(', '), p.link].filter(Boolean).join('  |  ');
      if (sub) ch.push(subLine(sub));
      for (const b of p.bullets || []) ch.push(bullet(b));
    }
  }
  if (cv.education?.length) {
    ch.push(sectionHead('Education'));
    for (const e of cv.education) {
      ch.push(entryHead([e.degree, e.institution].filter(Boolean).join(' — '), e.dates));
      if (e.details) ch.push(subLine(e.details));
    }
  }
  if (cv.certifications?.length) {
    ch.push(sectionHead('Certifications'));
    for (const c of cv.certifications) ch.push(bullet([c.name, c.issuer, c.date].filter(Boolean).join(' — ')));
  }
  if (cv.languages?.length) ch.push(sectionHead('Languages'), new Paragraph({ children: [run(cv.languages.join(', '))] }));
  const doc = new Document({ creator: 'ApplyMate AI', title: `${h.name} CV`, numbering, sections: [{ properties: page, children: ch }] });
  return Packer.toBuffer(doc);
}

export async function letterDocx(text, header = {}) {
  const ch = [];
  if (header.name) {
    ch.push(new Paragraph({ children: [run(header.name, { bold: true, size: 32 })] }));
    ch.push(new Paragraph({ spacing: { after: 300 }, children: [run(contactParts(header).join('  |  '), { color: '555555', size: 19 })] }));
  }
  ch.push(new Paragraph({ spacing: { after: 240 }, children: [run(new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }), { color: '555555' })] }));
  for (const para of String(text || '').split(/\n{2,}/)) {
    const lines = para.split('\n');
    ch.push(new Paragraph({ spacing: { after: 200 }, children: lines.flatMap((l, i) => (i ? [new TextRun({ break: 1 }), run(l, { size: 22 })] : [run(l, { size: 22 })])) }));
  }
  const doc = new Document({ creator: 'ApplyMate AI', title: 'Cover Letter', sections: [{ properties: page, children: ch }] });
  return Packer.toBuffer(doc);
}

export function safeFileName(s) {
  return String(s || 'document').replace(/[^\w\- ]+/g, '').replace(/\s+/g, '_').slice(0, 80) || 'document';
}
