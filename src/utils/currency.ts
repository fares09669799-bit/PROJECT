import type { AppLocale } from '../types/common';

const SDG_CURRENCY_CODE = 'SDG' as const;

/**
 * Formats an exact SDG monetary amount without introducing multi-currency support.
 * Aligned with Phase 1 decision: SDG is the sole currency across all tenants and branches.
 */
export function formatSdgCurrency(amount: number, locale: AppLocale = 'ar'): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const intlLocale = locale === 'ar' ? 'ar-SD' : 'en-US';

  const formattedNumber = new Intl.NumberFormat(intlLocale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safeAmount);

  return locale === 'ar' ? `${formattedNumber} ج.س (${SDG_CURRENCY_CODE})` : `${formattedNumber} ${SDG_CURRENCY_CODE}`;
}

export const formatSdg = formatSdgCurrency;

/**
 * Compact SDG display for high-density executive KPIs and reconciliation tables
 * (avoids redundant dual-suffix wrapping while preserving exact 2-decimal precision).
 */
export function formatSdgCompact(amount: number, locale: AppLocale = 'ar'): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const intlLocale = locale === 'ar' ? 'ar-SD' : 'en-US';
  const formattedNumber = new Intl.NumberFormat(intlLocale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safeAmount);
  return locale === 'ar' ? `${formattedNumber} ج.س` : `${formattedNumber} ${SDG_CURRENCY_CODE}`;
}

/**
 * Computes loaf sale total deterministically: Total = Quantity * Unit Price.
 * Rounds to 2 decimal places for exact SDG representation.
 */
export function calculateLoafSaleTotal(quantity: number, unitPriceSdg: number): number {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new RangeError('Quantity must be a positive integer count of loaves.');
  }
  if (!Number.isFinite(unitPriceSdg) || unitPriceSdg <= 0) {
    throw new RangeError('Unit price must be a positive finite SDG amount.');
  }
  return Math.round(quantity * unitPriceSdg * 100) / 100;
}
