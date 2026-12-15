import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';

type AlertTone = 'success' | 'error' | 'warning' | 'info';

interface AlertBannerProps {
  tone: AlertTone;
  children: ReactNode;
  className?: string;
}

const ALERT_STYLES: Record<AlertTone, string> = {
  success:
    'border-[var(--bm-success-border)] bg-[var(--bm-success-bg)] text-[var(--bm-success-fg)]',
  error:
    'border-[var(--bm-danger-border)] bg-[var(--bm-danger-bg)] text-[var(--bm-danger-fg)]',
  warning:
    'border-[var(--bm-warning-border)] bg-[var(--bm-warning-bg)] text-[var(--bm-warning-fg)]',
  info:
    'border-[var(--bm-info-border)] bg-[var(--bm-info-bg)] text-[var(--bm-info-fg)]',
};

const ALERT_ICONS: Record<AlertTone, typeof CheckCircle2> = {
  success: CheckCircle2,
  error: XCircle,
  warning: AlertTriangle,
  info: Info,
};

export function AlertBanner({ tone, children, className = '' }: AlertBannerProps) {
  const Icon = ALERT_ICONS[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      aria-live="polite"
      className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs font-medium leading-relaxed ${ALERT_STYLES[tone]} ${className}`}
    >
      <Icon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
