import type { ReactNode } from 'react';

interface CardProps {
  title?: string;
  subtitle?: string;
  children: ReactNode;
  className?: string;
}

export function Card({ title, subtitle, children, className = '' }: CardProps) {
  return (
    <section
      className={`rounded-2xl border border-amber-200/80 bg-white p-5 shadow-xs ${className}`}
    >
      {(title || subtitle) && (
        <header className="mb-4 border-b border-amber-100 pb-3">
          {title && <h2 className="text-base font-bold text-stone-900">{title}</h2>}
          {subtitle && <p className="mt-1 text-xs text-stone-500">{subtitle}</p>}
        </header>
      )}
      {children}
    </section>
  );
}
