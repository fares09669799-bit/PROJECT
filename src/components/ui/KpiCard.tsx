import type { ReactNode } from 'react';

type KpiTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

interface KpiCardProps {
  label: string;
  value: string | number;
  hint?: string;
  icon?: ReactNode;
  tone?: KpiTone;
  className?: string;
}

const VALUE_TONES: Record<KpiTone, string> = {
  neutral: 'text-[var(--bm-fg)]',
  accent: 'text-[var(--bm-accent-text)]',
  success: 'text-[var(--bm-success-fg)]',
  warning: 'text-[var(--bm-warning-fg)]',
  danger: 'text-[var(--bm-danger-fg)]',
};

const ICON_BG: Record<KpiTone, string> = {
  neutral: 'bg-[var(--bm-surface-subtle)] text-[var(--bm-fg-muted)] border-[var(--bm-border)]',
  accent: 'bg-[var(--bm-accent-soft)] text-[var(--bm-accent-text)] border-[var(--bm-accent-border)]',
  success: 'bg-[var(--bm-success-bg)] text-[var(--bm-success-fg)] border-[var(--bm-success-border)]',
  warning: 'bg-[var(--bm-warning-bg)] text-[var(--bm-warning-fg)] border-[var(--bm-warning-border)]',
  danger: 'bg-[var(--bm-danger-bg)] text-[var(--bm-danger-fg)] border-[var(--bm-danger-border)]',
};

export function KpiCard({
  label,
  value,
  hint,
  icon,
  tone = 'neutral',
  className = '',
}: KpiCardProps) {
  return (
    <div
      className={`rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-4 shadow-[var(--bm-shadow-xs)] ${className}`}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold text-[var(--bm-fg-muted)]">{label}</p>
        {icon && (
          <span
            aria-hidden="true"
            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${ICON_BG[tone]}`}
          >
            {icon}
          </span>
        )}
      </div>
      <p className={`mt-2 text-xl font-bold tracking-tight tabular-nums ${VALUE_TONES[tone]}`}>
        {value}
      </p>
      {hint && <p className="mt-1 text-[11px] leading-relaxed text-[var(--bm-fg-subtle)]">{hint}</p>}
    </div>
  );
}
