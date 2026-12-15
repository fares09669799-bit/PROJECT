import type { ButtonHTMLAttributes, ReactNode } from 'react';

type ButtonVariant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--bm-primary)] text-[var(--bm-primary-fg)] border border-transparent shadow-[var(--bm-shadow-xs)] hover:bg-[var(--bm-primary-hover)] active:bg-[var(--bm-primary-active)] disabled:opacity-45',
  accent:
    'bg-[var(--bm-accent)] text-[var(--bm-accent-fg)] border border-transparent shadow-[var(--bm-shadow-xs)] hover:bg-[var(--bm-accent-hover)] active:bg-[var(--bm-accent-active)] disabled:opacity-45',
  secondary:
    'border border-[var(--bm-border-strong)] bg-[var(--bm-surface)] text-[var(--bm-fg)] shadow-[var(--bm-shadow-xs)] hover:bg-[var(--bm-surface-subtle)] hover:border-[var(--bm-border-strong)] disabled:opacity-45',
  ghost:
    'border border-transparent text-[var(--bm-fg-muted)] hover:bg-[var(--bm-surface-hover)] hover:text-[var(--bm-fg)] disabled:opacity-45',
  danger:
    'border border-[var(--bm-danger-border)] bg-[var(--bm-danger-bg)] text-[var(--bm-danger-fg)] hover:brightness-95 disabled:opacity-45',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-8 rounded-lg px-3 py-1.5 text-xs',
  md: 'min-h-10 rounded-lg px-4 py-2 text-sm',
  lg: 'min-h-11 rounded-lg px-5 py-2.5 text-sm',
};

export function Button({
  variant = 'primary',
  size = 'md',
  type = 'button',
  className = '',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap font-semibold transition-[background-color,border-color,color,box-shadow,transform] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bm-ring)] active:scale-[0.99] disabled:cursor-not-allowed disabled:active:scale-100 ${SIZE_CLASSES[size]} ${VARIANT_CLASSES[variant]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
