export const THEME_CONFIG = {
  brandPrimaryHex: '#b8420e',
  brandSurfaceLightHex: '#faf7f2',
  brandSurfaceDarkHex: '#0e0b09',
  supportsModes: ['light', 'dark', 'system'] as const,
  defaultMode: 'light' as const,
  fontStackSans:
    "'IBM Plex Sans Arabic', 'Noto Sans Arabic', 'Segoe UI', Tahoma, Arial, sans-serif",
  fontStackMono: "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
} as const;
