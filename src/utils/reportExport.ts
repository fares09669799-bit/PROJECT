import * as XLSX from 'xlsx';
import type { GeneratedReport, ReportColumnDef } from '../domain/reportingEngine';
import type { AppLocale } from '../types/common';
import { formatKhartoumDateTime } from './datetime';

function formatCellForDisplay(
  value: string | number | undefined,
  col: ReportColumnDef,
  locale: AppLocale,
): string {
  if (value === undefined || value === null || value === '') return '—';
  if (typeof value === 'string') return value;
  const intlLocale = locale === 'ar' ? 'ar-SD' : 'en-US';
  if (col.format === 'sdg') {
    return `${new Intl.NumberFormat(intlLocale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value)} SDG`;
  }
  if (col.format === 'integer') {
    return new Intl.NumberFormat(intlLocale, {
      maximumFractionDigits: 0,
    }).format(Math.round(value));
  }
  if (col.format === 'number') {
    return new Intl.NumberFormat(intlLocale, {
      minimumFractionDigits: 0,
      maximumFractionDigits: 3,
    }).format(value);
  }
  if (col.format === 'percent') {
    return `${value.toFixed(2)}%`;
  }
  return String(value);
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Exports any of the 15 SRS reports to a genuine RTL Excel (.xlsx) workbook
 * with right-to-left sheet view and auto-sized columns.
 */
export function exportReportToExcel(
  report: GeneratedReport,
  organizationName: string,
  locale: AppLocale = 'ar',
): string {
  const isArabic = locale === 'ar';
  const headers = report.columns.map((c) => (isArabic ? c.labelAr : c.labelEn));

  const sheetData: Array<Array<string | number>> = [
    [organizationName, isArabic ? report.titleAr : report.titleEn],
    [isArabic ? 'النطاق' : 'Scope', report.scopeLabelAr],
    [isArabic ? 'الفترة الزمنية (الخرطوم)' : 'Period (Khartoum)', report.dateRangeLabel],
    [isArabic ? 'تاريخ التصدير' : 'Exported At', formatKhartoumDateTime(new Date(), locale)],
    [],
    headers,
    ...report.rows.map((row) =>
      report.columns.map((col) => {
        const val = row[col.key];
        return val === undefined || val === null ? '' : val;
      }),
    ),
  ];

  if (report.totalsRow) {
    sheetData.push(
      report.columns.map((col) => {
        const val = report.totalsRow?.[col.key];
        return val === undefined || val === null ? '' : val;
      }),
    );
  }

  sheetData.push([]);
  sheetData.push([isArabic ? 'ملاحظة المطابقة المحاسبية:' : 'Reconciliation Note:', report.reconciliationNoteAr]);

  const ws = XLSX.utils.aoa_to_sheet(sheetData);
  // Enable RTL reading order in Excel for Arabic workbooks
  ws['!views'] = [{ rightToLeft: isArabic }];
  ws['!cols'] = report.columns.map((col) => ({
    wch: Math.max(16, (isArabic ? col.labelAr : col.labelEn).length + 6),
  }));

  const wb = XLSX.utils.book_new();
  const safeSheetName = `R${report.reportNumber}_${report.reportId}`.slice(0, 30);
  XLSX.utils.book_append_sheet(wb, ws, safeSheetName);

  const fileName = `BakeManager_R${String(report.reportNumber).padStart(2, '0')}_${report.reportId}.xlsx`;
  const wbOut = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([wbOut], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);

  return fileName;
}

/**
 * Builds a standards-compliant A4 Arabic-RTL HTML document for crisp PDF printing
 * with full Arabic ligature/shaping support (no broken Latin PDF glyph rendering).
 */
export function buildArabicRtlPdfHtml(
  report: GeneratedReport,
  organizationName: string,
  locale: AppLocale = 'ar',
): string {
  const isArabic = locale === 'ar';
  const dir = isArabic ? 'rtl' : 'ltr';
  const exportedAt = formatKhartoumDateTime(new Date(), locale);

  const kpiCardsHtml = report.summaryMetrics
    .map(
      (m) => `
      <div class="kpi">
        <div class="kpi-label">${escapeHtml(isArabic ? m.labelAr : m.labelEn)}</div>
        <div class="kpi-val">${escapeHtml(m.value)}</div>
      </div>`,
    )
    .join('');

  const headHtml = report.columns
    .map(
      (c) =>
        `<th class="${c.align === 'end' ? 'num' : c.align === 'center' ? 'ctr' : ''}">${escapeHtml(
          isArabic ? c.labelAr : c.labelEn,
        )}</th>`,
    )
    .join('');

  const bodyHtml =
    report.rows.length === 0
      ? `<tr><td colspan="${report.columns.length}" class="empty">${escapeHtml(
          isArabic ? 'لا توجد بيانات مطابقة ضمن الفترة والنطاق المحددين.' : 'No matching records for the selected range and scope.',
        )}</td></tr>`
      : report.rows
          .map(
            (row) =>
              `<tr>${report.columns
                .map(
                  (col) =>
                    `<td class="${col.align === 'end' ? 'num' : col.align === 'center' ? 'ctr' : ''}">${escapeHtml(
                      formatCellForDisplay(row[col.key], col, locale),
                    )}</td>`,
                )
                .join('')}</tr>`,
          )
          .join('');

  const footerHtml = report.totalsRow
    ? `<tfoot><tr class="totals">${report.columns
        .map(
          (col) =>
            `<td class="${col.align === 'end' ? 'num' : col.align === 'center' ? 'ctr' : ''}">${escapeHtml(
              formatCellForDisplay(report.totalsRow?.[col.key], col, locale),
            )}</td>`,
        )
        .join('')}</tr></tfoot>`
    : '';

  return `<!doctype html>
<html lang="${locale}" dir="${dir}">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(isArabic ? report.titleAr : report.titleEn)} — BakeManager</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 16px;
      font-family: "IBM Plex Sans Arabic", "Noto Sans Arabic", "Segoe UI", Tahoma, Arial, sans-serif;
      color: #1c1917;
      background: #ffffff;
      direction: ${dir};
      font-size: 11px;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #92400e;
      padding-bottom: 10px;
      margin-bottom: 14px;
    }
    .org { font-size: 16px; font-weight: 700; color: #78350f; }
    .title { font-size: 14px; font-weight: 700; margin-top: 2px; }
    .meta { font-size: 10px; color: #57534e; line-height: 1.6; text-align: ${isArabic ? 'left' : 'right'}; }
    .kpis {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 8px;
      margin-bottom: 14px;
    }
    .kpi {
      border: 1px solid #e7e5e4;
      border-radius: 6px;
      padding: 8px 10px;
      background: #fafaf9;
    }
    .kpi-label { font-size: 10px; color: #57534e; }
    .kpi-val { font-size: 13px; font-weight: 700; margin-top: 3px; font-variant-numeric: tabular-nums; }
    table { width: 100%; border-collapse: collapse; margin-top: 6px; }
    th, td {
      border: 1px solid #d6d3d1;
      padding: 6px 8px;
      text-align: ${isArabic ? 'right' : 'left'};
      vertical-align: top;
    }
    th { background: #f5f5f4; font-weight: 700; color: #292524; }
    td.num, th.num { text-align: ${isArabic ? 'left' : 'right'}; font-variant-numeric: tabular-nums; white-space: nowrap; }
    td.ctr, th.ctr { text-align: center; }
    tr.totals td { background: #fef3c7; font-weight: 700; border-top: 2px solid #92400e; }
    .empty { text-align: center; padding: 18px; color: #78716c; }
    .note {
      margin-top: 12px;
      padding: 8px 10px;
      background: #fffbeb;
      border: 1px solid #fde68a;
      border-radius: 6px;
      font-size: 10px;
      color: #78350f;
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="org">${escapeHtml(organizationName)} — BakeManager V2.0</div>
      <div class="title">${escapeHtml(
        `${isArabic ? 'تقرير رقم' : 'Report #'}${report.reportNumber}: ${isArabic ? report.titleAr : report.titleEn}`,
      )}</div>
    </div>
    <div class="meta">
      <div><strong>${isArabic ? 'النطاق:' : 'Scope:'}</strong> ${escapeHtml(report.scopeLabelAr)}</div>
      <div><strong>${isArabic ? 'الفترة:' : 'Period:'}</strong> ${escapeHtml(report.dateRangeLabel)}</div>
      <div><strong>${isArabic ? 'وقت الطباعة:' : 'Printed At:'}</strong> ${escapeHtml(exportedAt)}</div>
    </div>
  </div>
  <div class="kpis">${kpiCardsHtml}</div>
  <table>
    <thead><tr>${headHtml}</tr></thead>
    <tbody>${bodyHtml}</tbody>
    ${footerHtml}
  </table>
  <div class="note">${escapeHtml(report.reconciliationNoteAr)}</div>
</body>
</html>`;
}

/**
 * Triggers native browser Save-as-PDF / Print using an isolated hidden iframe
 * (never uses window.open so it works reliably inside sandboxed iframes).
 */
export function printReportAsArabicPdf(
  report: GeneratedReport,
  organizationName: string,
  locale: AppLocale = 'ar',
): void {
  const html = buildArabicRtlPdfHtml(report, organizationName, locale);
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  window.setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      window.setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 1500);
    }
  }, 250);
}
