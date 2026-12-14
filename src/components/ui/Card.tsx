import type { ReactNode } from 'react';

interface CardProps {
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Card({ title, subtitle, actions, children, className = '' }: CardProps) {
  return (
    <section
      className={`rounded-2xl border border-stone-200 bg-white p-5 shadow-xs ${className}`}
    >
      {(title || subtitle || actions) && (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-stone-100 pb-3">
          <div>
            {title && <h2 className="text-base font-bold text-stone-900">{title}</h2>}
            {subtitle && <p className="mt-1 text-xs text-stone-500">{subtitle}</p>}
          </div>
          {actions && <div className="shrink-0">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}
