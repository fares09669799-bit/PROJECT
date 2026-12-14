import type { AppLocale } from '../types/common';

export const DEFAULT_TIMEZONE = 'Africa/Khartoum' as const;

export function formatKhartoumDateTime(
  dateInput: Date | string | number,
  locale: AppLocale = 'ar',
): string {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }

  const intlLocale = locale === 'ar' ? 'ar-SD' : 'en-GB';
  return new Intl.DateTimeFormat(intlLocale, {
    timeZone: DEFAULT_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
}

export function formatKhartoumDate(
  dateInput: Date | string | number,
  locale: AppLocale = 'ar',
): string {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }

  const intlLocale = locale === 'ar' ? 'ar-SD' : 'en-CA';
  return new Intl.DateTimeFormat(intlLocale, {
    timeZone: DEFAULT_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}
