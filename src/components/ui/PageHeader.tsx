import type { ReactNode } from 'react';

interface PageHeaderProps {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  badges?: ReactNode;
  className?: string;
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  badges,
  className = '',
}: PageHeaderProps) {
  return (
    <div
      className={`flex flex-wrap items-end justify-between gap-4 border-b border-[var(--bm-border)] pb-5 ${className}`}
    >
      <div className="min-w-0 flex-1">
        {eyebrow && (
          <p className="mb-1.5 text-xs font-semibold text-[var(--bm-accent-text)]">{eyebrow}</p>
        )}
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="font-display bm-heading-balance text-[22px] font-bold leading-tight tracking-tight text-[var(--bm-fg)] sm:text-[26px]">
            {title}
          </h2>
          {badges}
        </div>
        {description && (
          <p className="mt-1.5 max-w-3xl text-xs leading-relaxed text-[var(--bm-fg-muted)] sm:text-[13px]">
            {description}
          </p>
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
