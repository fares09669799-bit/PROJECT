import type { ReactNode } from 'react';

interface CardProps {
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  noPadding?: boolean;
}

export function Card({
  title,
  subtitle,
  actions,
  children,
  className = '',
  noPadding = false,
}: CardProps) {
  return (
    <section
      className={`rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] text-[var(--bm-fg)] shadow-[var(--bm-shadow-xs)] transition-[border-color,box-shadow] duration-150 ${
        noPadding ? '' : 'p-5'
      } ${className}`}
    >
      {(title || subtitle || actions) && (
        <header
          className={`flex flex-wrap items-start justify-between gap-3 border-b border-[var(--bm-border-subtle)] ${
            noPadding ? 'px-5 pb-3.5 pt-4' : 'mb-4 pb-3.5'
          }`}
        >
          <div className="min-w-0">
            {title && (
              <h2 className="bm-heading-balance text-[15px] font-bold leading-snug text-[var(--bm-fg)]">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="mt-1 text-xs leading-relaxed text-[var(--bm-fg-muted)]">{subtitle}</p>
            )}
          </div>
          {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}
