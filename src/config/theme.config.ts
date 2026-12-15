export const THEME_CONFIG = {
  brandPrimaryHex: '#0b3b36',
  brandSurfaceLightHex: '#f6f8f7',
  brandSurfaceDarkHex: '#08100f',
  supportsModes: ['light', 'dark', 'system'] as const,
  defaultMode: 'light' as const,
  fontStackSans:
    "'IBM Plex Sans Arabic', 'Noto Sans Arabic', 'Segoe UI', Tahoma, Arial, sans-serif",
  fontStackMono: "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
} as const;
