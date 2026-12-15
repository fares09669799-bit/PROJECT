export const THEME_CONFIG = {
  brandPrimaryHex: '#b45309',
  brandSurfaceLightHex: '#f7f5f0',
  brandSurfaceDarkHex: '#0d0c0b',
  supportsModes: ['light', 'dark', 'system'] as const,
  defaultMode: 'light' as const,
  fontStackSans:
    "'IBM Plex Sans Arabic', 'Noto Sans Arabic', 'Segoe UI', Tahoma, Arial, sans-serif",
  fontStackMono: "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
} as const;
