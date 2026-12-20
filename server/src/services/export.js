import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';

const inr = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cell = (col, v) => (v == null ? '' : col.type === 'money' ? `Rs ${inr.format(v)}` : String(v));

export async function toXlsx(report) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'UTTARAYAN Community Portal';
  const ws = wb.addWorksheet(report.title.slice(0, 30));
  ws.addRow(['UTTARAYAN Apartment']).font = { bold: true, size: 14 };
  ws.addRow([report.title]).font = { bold: true, size: 12 };
  ws.addRow([report.subtitle || '']);
  for (const s of report.sections) {
    ws.addRow([]);
    if (s.heading) ws.addRow([s.heading]).font = { bold: true };
    const h = ws.addRow(s.columns.map((c) => c.label));
    h.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    h.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B2545' } }; });
    for (const r of s.rows) {
      const row = ws.addRow(s.columns.map((c) => r[c.key] ?? ''));
      s.columns.forEach((c, i) => { if (c.type === 'money') row.getCell(i + 1).numFmt = '#,##0.00'; });
    }
    if (s.total) {
      const row = ws.addRow(s.columns.map((c) => s.total[c.key] ?? ''));
      row.font = { bold: true };
      s.columns.forEach((c, i) => { if (c.type === 'money') row.getCell(i + 1).numFmt = '#,##0.00'; });
    }
  }
  ws.columns.forEach((c) => { c.width = 22; });
  return wb.xlsx.writeBuffer();
}

export function toPdf(report, res) {
  const wide = Math.max(...report.sections.map((s) => s.columns.length)) > 5;
  const doc = new PDFDocument({ size: 'A4', layout: wide ? 'landscape' : 'portrait', margin: 36 });
  doc.pipe(res);
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  doc.fillColor('#0B2545').fontSize(18).font('Helvetica-Bold').text('UTTARAYAN Apartment');
  doc.fontSize(13).text(report.title);
  doc.fillColor('#475569').font('Helvetica').fontSize(10).text(report.subtitle || '');
  doc.moveDown(0.8);
  const drawRow = (cols, vals, opts = {}) => {
    const cw = width / cols.length;
    const y = doc.y;
    if (y > doc.page.height - doc.page.margins.bottom - 24) { doc.addPage(); }
    const top = doc.y;
    if (opts.head) doc.rect(left, top - 2, width, 16).fill('#0B2545');
    doc.fillColor(opts.head ? '#FFFFFF' : '#0F172A').font(opts.bold || opts.head ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5);
    cols.forEach((c, i) => doc.text(vals[i], left + i * cw + 3, top, { width: cw - 6, height: 12, ellipsis: true, align: c.type === 'money' ? 'right' : 'left', lineBreak: false }));
    doc.y = top + 15;
  };
  for (const s of report.sections) {
    if (s.heading) { doc.fillColor('#047857').font('Helvetica-Bold').fontSize(11).text(s.heading); doc.moveDown(0.3); }
    drawRow(s.columns, s.columns.map((c) => c.label), { head: true });
    s.rows.forEach((r) => drawRow(s.columns, s.columns.map((c) => cell(c, r[c.key]))));
    if (!s.rows.length) { doc.fillColor('#64748B').font('Helvetica-Oblique').fontSize(9).text('No records'); }
    if (s.total) drawRow(s.columns, s.columns.map((c) => cell(c, s.total[c.key])), { bold: true });
    doc.moveDown(1);
  }
  doc.fillColor('#94A3B8').fontSize(8).text(`Generated ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`, left, doc.page.height - 30, { lineBreak: false });
  doc.end();
}

export async function sendReport(res, report, format, filename) {
  if (format === 'xlsx') {
    const buf = await toXlsx(report);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}.xlsx"`);
    return res.send(Buffer.from(buf));
  }
  if (format === 'pdf') {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}.pdf"`);
    return toPdf(report, res);
  }
  return res.json(report);
}
