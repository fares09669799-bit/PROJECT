import type { ReactNode } from 'react';

interface PageHeaderProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  badges?: ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  description,
  actions,
  badges,
  className = '',
}: PageHeaderProps) {
  return (
    <div
      className={`flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-4 py-4 shadow-[var(--bm-shadow-xs)] sm:px-5 ${className}`}
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="bm-heading-balance text-base font-bold text-[var(--bm-fg)] sm:text-lg">
            {title}
          </h2>
          {badges}
        </div>
        {description && (
          <p className="mt-1 text-xs leading-relaxed text-[var(--bm-fg-muted)]">{description}</p>
        )}
      </div>
      {actions && (
        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:shrink-0">
          {actions}
        </div>
      )}
    </div>
  );
}
