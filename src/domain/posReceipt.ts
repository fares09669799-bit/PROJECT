import type { PosPaymentMethod, PosReceiptPayload, ThermalPaperWidth } from '../types/erp';
import { formatSdgCurrency } from '../utils/currency.ts';
import { formatKhartoumDateTime } from '../utils/datetime.ts';

export function getPaymentMethodLabelAr(method: PosPaymentMethod): string {
  switch (method) {
    case 'cash':
      return 'نقدي';
    case 'bank_transfer':
      return 'تحويل بنكي (بنكك)';
    case 'credit':
      return 'آجل';
    case 'mixed':
      return 'مختلط (نقدي + بنكك)';
  }
}

export function getPaymentMethodLabelEn(method: PosPaymentMethod): string {
  switch (method) {
    case 'cash':
      return 'Cash';
    case 'bank_transfer':
      return 'Bank Transfer';
    case 'credit':
      return 'Credit';
    case 'mixed':
      return 'Mixed';
  }
}

export function getThermalWidthPixels(paperWidth: ThermalPaperWidth): number {
  return paperWidth === '58mm' ? 384 : 576;
}

/**
 * Generates plain-text RTL receipt lines for previews and canvas raster rendering.
 */
export function buildArabicReceiptLines(receipt: PosReceiptPayload): string[] {
  const lines: string[] = [
    `${receipt.organizationName} — ${receipt.branchName}`,
    `إيصال بيع #${receipt.saleNumber}`,
    '--------------------------------',
    `التاريخ: ${formatKhartoumDateTime(receipt.localCreatedAt, 'ar')}`,
    `البنكجي: ${receipt.cashierName} | الوردية: ${receipt.sessionNumber}`,
    `الجهاز: ${receipt.deviceCode}`,
    '--------------------------------',
    `الصنف: ${receipt.productNameAr} (بالرغيفة)`,
    `الكمية: ${receipt.quantity} رغيفة × ${formatSdgCurrency(receipt.unitPriceSdg, 'ar')}`,
    '--------------------------------',
    `الإجمالي: ${formatSdgCurrency(receipt.totalAmountSdg, 'ar')}`,
    `طريقة الدفع: ${getPaymentMethodLabelAr(receipt.paymentMethod)}`,
  ];

  if (receipt.cashReceivedSdg > 0) {
    lines.push(`مدفوع نقدي: ${formatSdgCurrency(receipt.cashReceivedSdg, 'ar')}`);
  }
  if (receipt.bankTransferSdg > 0) {
    lines.push(`تحويل بنكي (بنكك): ${formatSdgCurrency(receipt.bankTransferSdg, 'ar')}`);
  }
  if (receipt.changeAmountSdg > 0) {
    lines.push(`الباقي المرجع: ${formatSdgCurrency(receipt.changeAmountSdg, 'ar')}`);
  }
  if (receipt.remainingAmountSdg > 0) {
    lines.push(`المتبقي آجل: ${formatSdgCurrency(receipt.remainingAmountSdg, 'ar')}`);
  }

  lines.push(
    '--------------------------------',
    `الحالة: ${receipt.syncStatus === 'synced' ? 'مؤكد ومتزامن' : 'محلي بانتظار المزامنة'}`,
    receipt.footerText || 'شكراً لتعاملكم معنا',
  );

  return lines;
}

/**
 * Pure ESC/POS Raster Bitmap (`GS v 0`) encoder.
 * Takes a 1-bit monochrome pixel array (0 = white, 1 = black dot) of size `width * height`
 * and outputs the exact ESC/POS binary buffer:
 *   ESC @ (initialize) + GS v 0 m xL xH yL yH [bitmap bytes] + feed + GS V 0 (cut)
 * Because Arabic shaping/RTL fails on raw codepage thermal printers, rasterizing to
 * 1-bit bitmap guarantees crisp Arabic RTL receipts on 58mm (384px) and 80mm (576px) printers.
 */
export function encodeRasterBitmapToEscPos(
  monoPixels: Uint8Array,
  widthPx: number,
  heightPx: number,
): Uint8Array {
  if (!Number.isInteger(widthPx) || widthPx <= 0 || !Number.isInteger(heightPx) || heightPx <= 0) {
    throw new RangeError('أبعاد صورة الإيصال الحراري غير صالحة.');
  }
  if (monoPixels.length !== widthPx * heightPx) {
    throw new RangeError('حجم مصفوفة البكسل لا يطابق الأبعاد المحددة.');
  }

  const widthBytes = Math.ceil(widthPx / 8);
  const bitmapSize = widthBytes * heightPx;

  // Header: ESC @ (2) + GS v 0 m xL xH yL yH (8) = 10 bytes
  // Footer: LF LF LF (3) + GS V 0 (3) = 6 bytes
  const output = new Uint8Array(10 + bitmapSize + 6);
  let offset = 0;

  // ESC @ (Reset printer)
  output[offset++] = 0x1b;
  output[offset++] = 0x40;

  // GS v 0 m xL xH yL yH
  output[offset++] = 0x1d;
  output[offset++] = 0x76;
  output[offset++] = 0x30;
  output[offset++] = 0x00; // normal density mode
  output[offset++] = widthBytes & 0xff;
  output[offset++] = (widthBytes >> 8) & 0xff;
  output[offset++] = heightPx & 0xff;
  output[offset++] = (heightPx >> 8) & 0xff;

  for (let y = 0; y < heightPx; y++) {
    for (let xByte = 0; xByte < widthBytes; xByte++) {
      let byteVal = 0;
      for (let bit = 0; bit < 8; bit++) {
        const x = xByte * 8 + bit;
        if (x < widthPx) {
          const pixel = monoPixels[y * widthPx + x] ?? 0;
          if (pixel !== 0) {
            byteVal |= 1 << (7 - bit);
          }
        }
      }
      output[offset++] = byteVal;
    }
  }

  // Feed 3 lines & full cut (GS V 0)
  output[offset++] = 0x0a;
  output[offset++] = 0x0a;
  output[offset++] = 0x0a;
  output[offset++] = 0x1d;
  output[offset++] = 0x56;
  output[offset] = 0x00;

  return output;
}

/**
 * Renders an Arabic RTL receipt onto an offscreen HTMLCanvasElement and converts
 * it to a 1-bit ESC/POS Raster Bitmap binary payload ready for WebUSB/WebSerial/Bridge printing.
 */
export function renderArabicReceiptToEscPosRaster(receipt: PosReceiptPayload): Uint8Array {
  const widthPx = getThermalWidthPixels(receipt.paperWidth);
  const lines = buildArabicReceiptLines(receipt);
  const lineHeight = receipt.paperWidth === '58mm' ? 28 : 34;
  const paddingY = 20;
  const heightPx = paddingY * 2 + lines.length * lineHeight;

  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('تعذر تهيئة سياق الرسم الحراري.');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, widthPx, heightPx);

  ctx.fillStyle = '#000000';
  ctx.direction = 'rtl';
  ctx.textBaseline = 'top';

  const fontSize = receipt.paperWidth === '58mm' ? 18 : 22;

  lines.forEach((line, index) => {
    const isHeader = index === 0 || index === 1 || index === lines.length - 1;
    ctx.font = `${isHeader ? '700' : '500'} ${isHeader ? fontSize + 2 : fontSize}px "IBM Plex Sans Arabic", "Noto Sans Arabic", Arial, sans-serif`;
    ctx.textAlign = isHeader ? 'center' : 'right';
    const x = isHeader ? widthPx / 2 : widthPx - 12;
    ctx.fillText(line, x, paddingY + index * lineHeight, widthPx - 24);
  });

  const imgData = ctx.getImageData(0, 0, widthPx, heightPx).data;
  const mono = new Uint8Array(widthPx * heightPx);
  for (let i = 0; i < mono.length; i++) {
    const r = imgData[i * 4] ?? 255;
    const g = imgData[i * 4 + 1] ?? 255;
    const b = imgData[i * 4 + 2] ?? 255;
    const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
    mono[i] = luminance < 160 ? 1 : 0;
  }

  return encodeRasterBitmapToEscPos(mono, widthPx, heightPx);
}
