export interface PwaInstallState {
  isInstallable: boolean;
  isStandalone: boolean;
  needsRefresh: boolean;
  offlineReady: boolean;
  promptInstall: () => Promise<boolean>;
  updateServiceWorker: () => Promise<void>;
}
