import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildArabicReceiptLines,
  encodeRasterBitmapToEscPos,
  getThermalWidthPixels,
} from './posReceipt.ts';
import type { PosReceiptPayload } from '../types/erp';

const SAMPLE_RECEIPT: PosReceiptPayload = {
  organizationName: 'مخابز النيل البلدية',
  bakeryName: 'مخبز النيل الرئيسي',
  branchName: 'فرع الرياض',
  branchCode: 'B1F1',
  deviceCode: 'D01',
  saleNumber: 'B1F1-D01-00042',
  sessionNumber: 'SH-104',
  cashierName: 'أحمد حسن',
  localCreatedAt: '2026-12-14T08:15:00.000Z',
  productNameAr: 'عيش بلدي',
  quantity: 20,
  unitPriceSdg: 150,
  totalAmountSdg: 3000,
  paymentMethod: 'mixed',
  cashReceivedSdg: 2000,
  bankTransferSdg: 1000,
  changeAmountSdg: 0,
  remainingAmountSdg: 0,
  syncStatus: 'synced',
  paperWidth: '80mm',
  footerText: 'شكراً لتعاملكم معنا',
};

test('buildArabicReceiptLines includes loaf quantity, SDG total, and mixed payment split', () => {
  const lines = buildArabicReceiptLines(SAMPLE_RECEIPT);
  assert.ok(lines.some((l) => l.includes('B1F1-D01-00042')));
  assert.ok(lines.some((l) => l.includes('20 رغيفة')));
  assert.ok(lines.some((l) => l.includes('تحويل بنكي (بنكك)')));
  assert.ok(lines.some((l) => l.includes('مدفوع نقدي')));
  assert.equal(getThermalWidthPixels('58mm'), 384);
  assert.equal(getThermalWidthPixels('80mm'), 576);
});

test('encodeRasterBitmapToEscPos encodes valid GS v 0 header, packed bits, and cut footer', () => {
  // 16px wide (= 2 bytes per row) x 2px high
  const pixels = new Uint8Array(16 * 2);
  pixels[0] = 1; // MSB of byte 0 -> 0x80
  pixels[7] = 1; // LSB of byte 0 -> 0x01 => byte 0 = 0x81
  pixels[8] = 1; // MSB of byte 1 -> 0x80
  pixels[16 + 15] = 1; // row 1, last pixel -> byte 3 = 0x01

  const escpos = encodeRasterBitmapToEscPos(pixels, 16, 2);
  // 10 header + 4 bitmap + 6 footer = 20 bytes
  assert.equal(escpos.length, 20);
  // ESC @
  assert.equal(escpos[0], 0x1b);
  assert.equal(escpos[1], 0x40);
  // GS v 0 0 xL=2 xH=0 yL=2 yH=0
  assert.deepEqual(Array.from(escpos.slice(2, 10)), [0x1d, 0x76, 0x30, 0x00, 2, 0, 2, 0]);
  // Bitmap bytes
  assert.deepEqual(Array.from(escpos.slice(10, 14)), [0x81, 0x80, 0x00, 0x01]);
  // Cut command GS V 0
  assert.deepEqual(Array.from(escpos.slice(17, 20)), [0x1d, 0x56, 0x00]);
});
