import type { ReactNode } from 'react';

type BadgeTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info';

interface BadgeProps {
  tone?: BadgeTone;
  dot?: boolean;
  children: ReactNode;
  className?: string;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral:
    'bg-[var(--bm-surface-subtle)] text-[var(--bm-fg-muted)] border-[var(--bm-border)]',
  accent:
    'bg-[var(--bm-accent-soft)] text-[var(--bm-accent-text)] border-[var(--bm-accent-border)]',
  success:
    'bg-[var(--bm-success-bg)] text-[var(--bm-success-fg)] border-[var(--bm-success-border)]',
  warning:
    'bg-[var(--bm-warning-bg)] text-[var(--bm-warning-fg)] border-[var(--bm-warning-border)]',
  danger:
    'bg-[var(--bm-danger-bg)] text-[var(--bm-danger-fg)] border-[var(--bm-danger-border)]',
  info:
    'bg-[var(--bm-info-bg)] text-[var(--bm-info-fg)] border-[var(--bm-info-border)]',
};

const DOT_CLASSES: Record<BadgeTone, string> = {
  neutral: 'bg-[var(--bm-fg-subtle)]',
  accent: 'bg-[var(--bm-accent)]',
  success: 'bg-[var(--bm-success-dot)]',
  warning: 'bg-[var(--bm-warning-dot)]',
  danger: 'bg-[var(--bm-danger-dot)]',
  info: 'bg-[var(--bm-info-dot)]',
};

export function Badge({ tone = 'neutral', dot = false, children, className = '' }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium leading-[1.35] tracking-normal ${TONE_CLASSES[tone]} ${className}`}
    >
      {dot && (
        <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT_CLASSES[tone]}`} />
      )}
      {children}
    </span>
  );
}
