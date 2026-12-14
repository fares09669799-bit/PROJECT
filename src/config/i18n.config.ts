import type { AppLocale, TextDirection } from '../types/common';

export interface LocaleDescriptor {
  code: AppLocale;
  direction: TextDirection;
  label: string;
  intlLocale: string;
}

export const SUPPORTED_LOCALES: Record<AppLocale, LocaleDescriptor> = {
  ar: {
    code: 'ar',
    direction: 'rtl',
    label: 'العربية',
    intlLocale: 'ar-SD',
  },
  en: {
    code: 'en',
    direction: 'ltr',
    label: 'English',
    intlLocale: 'en-US',
  },
};

export function getDirectionForLocale(locale: AppLocale): TextDirection {
  return SUPPORTED_LOCALES[locale].direction;
}
