// PDF of the Sales Overview for the chosen period (month / year / all time):
// summary, statuses, every service with its type / application type /
// category split, every team member with their services, and the trend.
// Built in the browser with jsPDF (already used by Document Check).

import type { CaseStats, ServiceStats, TypeStats } from './types';
import { CASE_STATUS, SERVICE_TAB, serviceFields, monthLabel } from './opsConfig';

// Plain ASCII for the PDF's built-in font (no ₹ glyph): "Rs 1,234".
const rs = (n: number) => `Rs ${Math.round(n || 0).toLocaleString('en-IN')}`;
const ascii = (s: string) =>
  s.replace(/[—–]/g, '-').replace(/[‘’]/g, "'").replace(/·/g, '|').replace(/₹/g, 'Rs ').replace(/[^\x20-\x7E\n]/g, '');

type Row = { cells: string[]; level: 0 | 1 | 2; pct?: number };

const tone = (pct?: number): [number, number, number] =>
  pct === undefined ? [107, 114, 128] : pct >= 85 ? [5, 150, 105] : pct >= 60 ? [217, 119, 6] : [220, 38, 38];

function breakdownRows(sv: ServiceStats, level: 1 | 2): Row[] {
  const f = serviceFields(sv.service);
  const groups: [string, TypeStats[]][] = [
    [f.typeLabel, sv.byType],
    ['Application type', sv.byScheme ?? []],
    ['Category', sv.byCategory ?? []],
  ];
  const out: Row[] = [];
  for (const [title, rows] of groups) {
    if (!rows.some((r) => r.type !== 'Not set')) continue;
    for (const t of rows) {
      out.push({
        level,
        pct: t.completionPct,
        cells: [`${title}: ${t.type}`, String(t.total), String(t.completed), `${t.completionPct}%`, rs(t.amount)],
      });
    }
  }
  return out;
}

export async function downloadSalesPdf(stats: CaseStats, periodLabel: string, generatedBy = '') {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const W = pdf.internal.pageSize.getWidth();
  const M = 14;
  const now = new Date();
  const s = stats.summary;
  const lastY = () => (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

  // Header band
  pdf.setFillColor(13, 148, 136);
  pdf.rect(0, 0, W, 24, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(15);
  pdf.text(ascii(`Make My Documents - Sales Overview (${periodLabel})`), M, 11);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.text(ascii(`Generated ${now.toLocaleString('en-IN')}${generatedBy ? `  |  by ${generatedBy}` : ''}`), M, 18);

  const section = (title: string, y: number) => {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.setTextColor(17, 24, 39);
    pdf.text(title, M, y);
    return y + 3;
  };

  // Summary
  autoTable(pdf, {
    startY: section('Summary', 33),
    margin: { left: M, right: M },
    head: [['Cases', 'Done', 'Open', 'Completion', 'Total amount', 'Govt fee', 'MMD fee', 'Open backlog (all months)']],
    body: [[
      String(s.total), String(s.completed), String(s.open), `${s.completionPct}%`,
      rs(s.amount), rs(s.govtFee ?? 0), rs(s.serviceFee ?? 0), String(stats.backlog),
    ]],
    styles: { fontSize: 8.5, cellPadding: 2.2, halign: 'center' },
    headStyles: { fillColor: [31, 41, 55], halign: 'center' },
  });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.setTextColor(107, 114, 128);
  pdf.text('Done = approved, completed, rejected or cancelled.', M, lastY() + 4.5);

  // Statuses
  autoTable(pdf, {
    startY: section('By status', lastY() + 12),
    margin: { left: M, right: M },
    head: [CASE_STATUS.map((st) => st.short)],
    body: [CASE_STATUS.map((st) => String(s.byStatus[st.key] || 0))],
    styles: { fontSize: 8.5, cellPadding: 2.2, halign: 'center' },
    headStyles: { fillColor: [31, 41, 55], halign: 'center' },
  });

  const table = (title: string, head: string[], rows: Row[]) => {
    autoTable(pdf, {
      startY: section(title, lastY() + 10),
      margin: { left: M, right: M },
      head: [head],
      body: rows.map((r) => r.cells.map(ascii)),
      styles: { fontSize: 8.5, cellPadding: 2 },
      headStyles: { fillColor: [31, 41, 55] },
      columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' } },
      didParseCell: (h) => {
        if (h.section !== 'body') return;
        const r = rows[h.row.index];
        if (r.level === 0) { h.cell.styles.fontStyle = 'bold'; h.cell.styles.fillColor = [243, 244, 246]; }
        if (r.level > 0) { h.cell.styles.fontSize = 8; h.cell.styles.textColor = [75, 85, 99]; }
        if (h.column.index === 0) h.cell.styles.cellPadding = { top: 2, bottom: 2, right: 2, left: 2 + r.level * 5 };
        if (h.column.index === 3) h.cell.styles.textColor = tone(r.pct);
      },
    });
  };

  // By service, with its breakdowns
  const svcRows: Row[] = [];
  for (const sv of stats.byService) {
    svcRows.push({ level: 0, pct: sv.completionPct, cells: [SERVICE_TAB[sv.service] ?? sv.service, String(sv.total), String(sv.completed), `${sv.completionPct}%`, rs(sv.amount)] });
    svcRows.push(...breakdownRows(sv, 1));
  }
  if (svcRows.length) table('By service & type', ['Service', 'Cases', 'Done', 'Completion', 'Amount'], svcRows);

  // By team member, with their services and those services' breakdowns
  const memRows: Row[] = [];
  for (const h of stats.byHandler) {
    memRows.push({ level: 0, pct: h.completionPct, cells: [h.handledBy === 'Not set' ? 'Unassigned' : h.handledBy, String(h.total), String(h.completed), `${h.completionPct}%`, rs(h.amount)] });
    for (const sv of h.byService ?? []) {
      memRows.push({ level: 1, pct: sv.completionPct, cells: [SERVICE_TAB[sv.service] ?? sv.service, String(sv.total), String(sv.completed), `${sv.completionPct}%`, rs(sv.amount)] });
      memRows.push(...breakdownRows(sv, 2));
    }
  }
  if (memRows.length) table('By team member', ['Team member / service', 'Cases', 'Done', 'Completion', 'Amount'], memRows);

  // Trend
  table('Month by month', ['Month', 'Cases', 'Done', 'Completion', 'Amount'],
    stats.trend.map((t) => ({ level: 0 as const, pct: t.total ? t.completionPct : undefined, cells: [monthLabel(t.month), String(t.total), String(t.completed), t.total ? `${t.completionPct}%` : '-', rs(t.amount)] })));

  // Footer
  const pages = pdf.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    pdf.setPage(p);
    const H = pdf.internal.pageSize.getHeight();
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.5);
    pdf.setTextColor(156, 163, 175);
    pdf.text(ascii(`Sales Overview - ${periodLabel}`), M, H - 8);
    pdf.text(`Page ${p} of ${pages}`, W - M, H - 8, { align: 'right' });
  }

  const tag = periodLabel.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
  pdf.save(`Sales-Overview_${tag}.pdf`);
}
