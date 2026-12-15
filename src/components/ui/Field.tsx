import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react';

interface FieldWrapperProps {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}

export function FieldWrapper({ label, hint, error, children }: FieldWrapperProps) {
  return (
    <label className="block space-y-1.5 text-sm">
      <span className="block text-xs font-medium text-[var(--bm-fg-muted)]">{label}</span>
      {children}
      {error ? (
        <span role="alert" className="block text-xs font-medium text-[var(--bm-danger-fg)]">
          {error}
        </span>
      ) : hint ? (
        <span className="block text-[11px] leading-relaxed text-[var(--bm-fg-subtle)]">{hint}</span>
      ) : null}
    </label>
  );
}

const INPUT_CLASS =
  'min-h-10 w-full rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-surface)] px-3 py-2 text-sm text-[var(--bm-fg)] placeholder:text-[var(--bm-fg-subtle)] transition-[border-color,box-shadow] duration-150 hover:border-[var(--bm-fg-subtle)] focus-visible:border-[var(--bm-accent)] focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[var(--bm-ring)] disabled:cursor-not-allowed disabled:bg-[var(--bm-surface-subtle)] disabled:opacity-65';

export function TextInput({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`${INPUT_CLASS} ${className}`} {...props} />;
}

export function SelectInput({
  className = '',
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={`${INPUT_CLASS} ${className}`} {...props}>
      {children}
    </select>
  );
}
