import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className = '',
}: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--bm-border-strong)] bg-[var(--bm-surface-subtle)] px-6 py-10 text-center ${className}`}
    >
      {icon && (
        <div
          aria-hidden="true"
          className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface)] text-[var(--bm-fg-muted)]"
        >
          {icon}
        </div>
      )}
      <p className="font-display text-sm font-semibold text-[var(--bm-fg)]">{title}</p>
      {description && (
        <p className="mt-1 max-w-md text-xs leading-relaxed text-[var(--bm-fg-muted)]">
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
