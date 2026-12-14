import { useCallback, useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import type { PwaInstallState } from '../types/pwa';
import { logger } from '../lib/logger';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface NavigatorStandalone extends Navigator {
  standalone?: boolean;
}

export function usePwaInstall(): PwaInstallState {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(() => {
    if (typeof window === 'undefined') {
      return false;
    }
    const nav = navigator as NavigatorStandalone;
    return (
      window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true
    );
  });

  const [isIOS] = useState<boolean>(() => {
    if (typeof navigator === 'undefined') {
      return false;
    }
    return /iphone|ipad|ipod/i.test(navigator.userAgent);
  });

  const {
    needRefresh: [needsRefresh],
    offlineReady: [offlineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError(error: unknown) {
      logger.warn('PWA', 'Service worker registration deferred or unavailable.', error);
    },
  });

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    if (!deferredPrompt) {
      return false;
    }
    await deferredPrompt.prompt();
    const result = await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    return result.outcome === 'accepted';
  }, [deferredPrompt]);

  const handleUpdateServiceWorker = useCallback(async () => {
    await updateServiceWorker(true);
  }, [updateServiceWorker]);

  return {
    isInstallable: Boolean(deferredPrompt),
    isStandalone,
    isIOS,
    needsRefresh,
    offlineReady,
    promptInstall,
    updateServiceWorker: handleUpdateServiceWorker,
  };
}
