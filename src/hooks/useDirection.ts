import { useCallback, useEffect, useState } from 'react';
import { envConfig } from '../config/env';
import { getDirectionForLocale } from '../config/i18n.config';
import type { AppLocale, TextDirection } from '../types/common';

export interface DirectionState {
  locale: AppLocale;
  direction: TextDirection;
  setLocale: (locale: AppLocale) => void;
  toggleLocale: () => void;
}

export function useDirection(): DirectionState {
  const [locale, setLocaleState] = useState<AppLocale>(envConfig.defaultLocale);
  const direction = getDirectionForLocale(locale);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
      document.documentElement.dir = direction;
      document.title =
        locale === 'ar'
          ? 'BakeManager — نظام إدارة المخابز البلدية'
          : 'BakeManager — Municipal Bakery Management System';
    }
  }, [locale, direction]);

  const setLocale = useCallback((nextLocale: AppLocale) => {
    setLocaleState(nextLocale);
  }, []);

  const toggleLocale = useCallback(() => {
    setLocaleState((prev) => (prev === 'ar' ? 'en' : 'ar'));
  }, []);

  return {
    locale,
    direction,
    setLocale,
    toggleLocale,
  };
}
