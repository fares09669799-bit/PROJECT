import type { ReactNode } from 'react';

type KpiTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

interface KpiCardProps {
  label: string;
  value: string | number;
  hint?: string;
  badge?: ReactNode;
  icon?: ReactNode;
  tone?: KpiTone;
  highlight?: boolean;
  className?: string;
}

const VALUE_TONES: Record<KpiTone, string> = {
  neutral: 'text-[var(--bm-fg)]',
  accent: 'text-[var(--bm-accent-text)]',
  success: 'text-[var(--bm-success-fg)]',
  warning: 'text-[var(--bm-warning-fg)]',
  danger: 'text-[var(--bm-danger-fg)]',
};

const ICON_TONES: Record<KpiTone, string> = {
  neutral: 'text-[var(--bm-fg-subtle)]',
  accent: 'text-[var(--bm-accent)]',
  success: 'text-[var(--bm-success-dot)]',
  warning: 'text-[var(--bm-warning-dot)]',
  danger: 'text-[var(--bm-danger-dot)]',
};

export function KpiCard({
  label,
  value,
  hint,
  badge,
  icon,
  tone = 'neutral',
  highlight = false,
  className = '',
}: KpiCardProps) {
  return (
    <div
      className={`relative overflow-hidden rounded-xl border bg-[var(--bm-surface)] p-4 transition-colors duration-150 ${
        highlight
          ? 'border-[var(--bm-border-strong)] shadow-[var(--bm-shadow-sm)]'
          : 'border-[var(--bm-border)] shadow-[var(--bm-shadow-xs)]'
      } ${className}`}
    >
      {highlight && (
        <span
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-[2px] bg-[var(--bm-accent)]"
        />
      )}
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-xs font-medium text-[var(--bm-fg-muted)]">{label}</p>
        {icon && (
          <span aria-hidden="true" className={`shrink-0 ${ICON_TONES[tone]}`}>
            {icon}
          </span>
        )}
      </div>
      <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-2">
        <p
          className={`font-display font-bold tracking-tight tabular-nums ${
            highlight ? 'text-2xl' : 'text-[21px]'
          } ${VALUE_TONES[tone]}`}
        >
          {value}
        </p>
        {badge}
      </div>
      {hint && (
        <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--bm-fg-subtle)]">{hint}</p>
      )}
    </div>
  );
}
