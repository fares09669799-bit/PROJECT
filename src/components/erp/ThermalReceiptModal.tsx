import { useMemo, useState } from 'react';
import { Download, Printer, X } from 'lucide-react';
import {
  buildArabicReceiptLines,
  renderArabicReceiptToEscPosRaster,
} from '../../domain/posReceipt';
import type { AppLocale } from '../../types/common';
import type { PosReceiptPayload, ThermalPaperWidth } from '../../types/erp';
import { Button } from '../ui/Button';

interface ThermalReceiptModalProps {
  locale: AppLocale;
  receipt: PosReceiptPayload;
  onClose: () => void;
}

export function ThermalReceiptModal({ locale, receipt, onClose }: ThermalReceiptModalProps) {
  const isArabic = locale === 'ar';
  const [paperWidth, setPaperWidth] = useState<ThermalPaperWidth>(receipt.paperWidth);
  const [rasterInfo, setRasterInfo] = useState<string | null>(null);

  const activeReceipt = useMemo<PosReceiptPayload>(
    () => ({ ...receipt, paperWidth }),
    [receipt, paperWidth],
  );

  const lines = useMemo(() => buildArabicReceiptLines(activeReceipt), [activeReceipt]);

  const handleBrowserPrint = () => {
    window.print();
  };

  const handleExportEscPos = () => {
    try {
      const payload = renderArabicReceiptToEscPosRaster(activeReceipt);
      const blob = new Blob([new Uint8Array(payload)], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `receipt-${activeReceipt.saleNumber}-${paperWidth}.escpos.bin`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
      setRasterInfo(
        isArabic
          ? `تم توليد ملف ESC/POS Raster (${paperWidth}) بحجم ${payload.byteLength.toLocaleString('ar-SD')} بايت.`
          : `Generated ESC/POS Raster (${paperWidth}): ${payload.byteLength.toLocaleString('en-US')} bytes.`,
      );
    } catch (err) {
      setRasterInfo(
        err instanceof Error
          ? err.message
          : isArabic
            ? 'تعذر توليد ملف الطباعة الحرارية.'
            : 'Failed to generate ESC/POS raster.',
      );
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isArabic ? 'إيصال الطباعة الحرارية' : 'Thermal Receipt Preview'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white">
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-bold text-stone-900">
              {isArabic ? 'معاينة وطباعة الإيصال الحراري' : 'Thermal Receipt Preview'}
            </h2>
            <p className="text-xs text-stone-500">
              {isArabic ? 'يدعم الطباعة المباشرة وتصدير ESC/POS Raster العربي' : 'Supports @media print & Arabic ESC/POS Raster'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isArabic ? 'إغلاق' : 'Close'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 bg-stone-50 px-5 py-2.5">
          <span className="text-xs font-semibold text-stone-600">
            {isArabic ? 'مقاس الورق الحراري:' : 'Paper Width:'}
          </span>
          <div className="flex gap-1 rounded-lg bg-stone-200/70 p-0.5 text-xs font-semibold">
            {(['80mm', '58mm'] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => {
                  setPaperWidth(w);
                  setRasterInfo(null);
                }}
                className={`rounded-md px-3 py-1 transition-colors ${
                  paperWidth === w ? 'bg-amber-800 text-white' : 'text-stone-700 hover:bg-white'
                }`}
              >
                {w}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto bg-stone-100/80 p-5">
          <div
            dir="rtl"
            className={`thermal-receipt-print-sheet mx-auto rounded-lg border border-stone-300 bg-white p-4 font-sans text-stone-900 shadow-xs ${
              paperWidth === '58mm'
                ? 'thermal-receipt-58mm max-w-[260px] text-[12px]'
                : 'thermal-receipt-80mm max-w-[340px] text-[13px]'
            }`}
          >
            <div className="space-y-1.5 leading-relaxed">
              {lines.map((line, idx) => {
                const isSeparator = line.startsWith('---');
                const isHeader = idx === 0 || idx === 1 || idx === lines.length - 1;
                if (isSeparator) {
                  return <hr key={idx} className="my-1.5 border-dashed border-stone-300" />;
                }
                return (
                  <p
                    key={idx}
                    className={`tabular-nums ${
                      isHeader ? 'text-center font-bold text-stone-950' : 'text-start text-stone-800'
                    }`}
                  >
                    {line}
                  </p>
                );
              })}
            </div>
          </div>

          {rasterInfo && (
            <p className="mt-3 text-center text-xs font-medium text-emerald-800">{rasterInfo}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-stone-200 px-5 py-3.5">
          <Button variant="secondary" onClick={handleExportEscPos}>
            <Download className="h-4 w-4" />
            {isArabic ? 'تصدير ESC/POS Raster' : 'Export ESC/POS'}
          </Button>
          <Button variant="primary" onClick={handleBrowserPrint}>
            <Printer className="h-4 w-4" />
            {isArabic ? 'طباعة الإيصال' : 'Print Receipt'}
          </Button>
        </div>
      </div>
    </div>
  );
}
