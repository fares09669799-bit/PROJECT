export interface PwaInstallState {
  isInstallable: boolean;
  isStandalone: boolean;
  isIOS: boolean;
  needsRefresh: boolean;
  offlineReady: boolean;
  promptInstall: () => Promise<boolean>;
  updateServiceWorker: () => Promise<void>;
}
