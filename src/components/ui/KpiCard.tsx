import type { ReactNode } from 'react';

type KpiTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

interface KpiCardProps {
  label: string;
  value: string | number;
  hint?: string;
  badge?: ReactNode;
  icon?: ReactNode;
  tone?: KpiTone;
  iconTone?: KpiTone;
  highlight?: boolean;
  featured?: boolean;
  className?: string;
}

const VALUE_TONES: Record<KpiTone, string> = {
  neutral: 'text-[var(--bm-fg)]',
  accent: 'text-[var(--bm-accent-text)]',
  success: 'text-[var(--bm-success-fg)]',
  warning: 'text-[var(--bm-warning-fg)]',
  danger: 'text-[var(--bm-danger-fg)]',
};

const ICON_WELL_TONES: Record<KpiTone, string> = {
  neutral: 'bg-[var(--bm-surface-subtle)] text-[var(--bm-fg-muted)]',
  accent: 'bg-[var(--bm-accent-soft)] text-[var(--bm-accent)]',
  success: 'bg-[var(--bm-success-bg)] text-[var(--bm-success-fg)]',
  warning: 'bg-[var(--bm-warning-bg)] text-[var(--bm-warning-fg)]',
  danger: 'bg-[var(--bm-danger-bg)] text-[var(--bm-danger-fg)]',
};

export function KpiCard({
  label,
  value,
  hint,
  badge,
  icon,
  tone = 'neutral',
  iconTone,
  highlight = false,
  featured = false,
  className = '',
}: KpiCardProps) {
  const resolvedIconTone = iconTone ?? tone;
  if (featured) {
    return (
      <div
        className={`relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[#17554d] bg-[#0b3b36] p-5 text-[#f8fbfa] shadow-[var(--bm-shadow-sm)] dark:border-[#244e47] dark:bg-[#0f2925] ${className}`}
      >
        <span
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-[3px] bg-[#f59e0b]"
        />
        <div>
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-xs font-medium text-white/75">{label}</p>
            <div className="flex shrink-0 items-center gap-2">
              {badge}
              {icon && (
                <span
                  aria-hidden="true"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-[#fbbf24]"
                >
                  {icon}
                </span>
              )}
            </div>
          </div>
          <p className="font-display mt-3.5 whitespace-nowrap text-[23px] font-bold leading-tight tracking-tight text-white tabular-nums sm:text-[25px]">
            {value}
          </p>
        </div>
        {hint && (
          <p className="mt-3 border-t border-white/10 pt-2.5 text-[11px] leading-relaxed text-white/70">
            {hint}
          </p>
        )}
      </div>
    );
  }

  return (
    <div
      className={`relative flex flex-col justify-between overflow-hidden rounded-2xl border bg-[var(--bm-surface)] p-5 shadow-[var(--bm-shadow-xs)] transition-colors duration-150 hover:border-[var(--bm-border-strong)] ${
        highlight ? 'border-[var(--bm-accent-border)]' : 'border-[var(--bm-border)]'
      } ${className}`}
    >
      {highlight && (
        <span
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-[2.5px] bg-[var(--bm-accent)]"
        />
      )}
      <div>
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-xs font-medium text-[var(--bm-fg-muted)]">{label}</p>
          <div className="flex shrink-0 items-center gap-2">
            {badge}
            {icon && (
              <span
                aria-hidden="true"
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${ICON_WELL_TONES[resolvedIconTone]}`}
              >
                {icon}
              </span>
            )}
          </div>
        </div>
        <p
          className={`font-display mt-3.5 whitespace-nowrap font-bold leading-tight tracking-tight tabular-nums ${
            highlight ? 'text-[22px] sm:text-[24px]' : 'text-[21px] sm:text-[23px]'
          } ${VALUE_TONES[tone]}`}
        >
          {value}
        </p>
      </div>
      {hint && (
        <p className="mt-3 border-t border-[var(--bm-border-subtle)] pt-2.5 text-[11px] leading-relaxed text-[var(--bm-fg-subtle)]">
          {hint}
        </p>
      )}
    </div>
  );
}
