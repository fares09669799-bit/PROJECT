import { useState, type FormEvent } from 'react';
import { Globe, KeyRound, Lock, Mail, Moon, ShieldCheck, Sun } from 'lucide-react';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { FieldWrapper, TextInput } from '../../components/ui/Field';
import { envConfig } from '../../config/env';
import { useAuth } from '../../services/auth/useAuth';
import type { AppLocale } from '../../types/common';

interface AuthPageProps {
  locale: AppLocale;
  resolvedTheme: 'light' | 'dark';
  isOnline: boolean;
  onToggleLocale: () => void;
  onToggleTheme: () => void;
}

type AuthTab = 'login' | 'owner-signup' | 'offline-pin';

export function AuthPage({
  locale,
  resolvedTheme,
  isOnline,
  onToggleLocale,
  onToggleTheme,
}: AuthPageProps) {
  const {
    hasProvisionedOfflineDevice,
    signInWithEmail,
    signUpOwnerAccount,
    unlockOfflineSession,
    enterSandboxMode,
    error: authError,
  } = useAuth();

  const isArabic = locale === 'ar';
  const [tab, setTab] = useState<AuthTab>(
    !isOnline && hasProvisionedOfflineDevice ? 'offline-pin' : 'login',
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setBusy(true);
    try {
      await signInWithEmail(email, password);
    } catch (err) {
      setMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : isArabic ? 'فشل تسجيل الدخول.' : 'Login failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSignup = async (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    if (password.length < 8) {
      setMessage({
        tone: 'error',
        text: isArabic ? 'كلمة المرور يجب أن لا تقل عن 8 أحرف.' : 'Password must be at least 8 chars.',
      });
      return;
    }
    setBusy(true);
    try {
      const res = await signUpOwnerAccount({ email, password, fullName, phone });
      if (res.requiresEmailConfirmation) {
        setMessage({
          tone: 'success',
          text: isArabic
            ? 'تم إنشاء الحساب؛ يرجى تأكيد البريد الإلكتروني ثم تسجيل الدخول.'
            : 'Account created; please confirm your email then sign in.',
        });
      }
    } catch (err) {
      setMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : isArabic ? 'تعذر إنشاء الحساب.' : 'Signup failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleOfflinePin = async (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setBusy(true);
    try {
      await unlockOfflineSession(pin);
    } catch (err) {
      setMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : isArabic ? 'رمز PIN غير صحيح.' : 'Invalid PIN.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col items-center justify-start bg-[var(--bm-bg)] px-4 py-6 sm:justify-center sm:p-6">
      <div className="w-full max-w-[440px] space-y-4">
        <header className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <Badge tone={isOnline ? 'success' : 'danger'} dot>
              {isOnline ? (isArabic ? 'متصل' : 'Online') : isArabic ? 'غير متصل' : 'Offline'}
            </Badge>

            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={onToggleTheme}
                aria-label={
                  resolvedTheme === 'dark'
                    ? isArabic
                      ? 'التبديل إلى الوضع الفاتح'
                      : 'Switch to light mode'
                    : isArabic
                      ? 'التبديل إلى الوضع الداكن'
                      : 'Switch to dark mode'
                }
              >
                {resolvedTheme === 'dark' ? (
                  <Sun aria-hidden="true" className="h-4 w-4 text-[var(--bm-accent-text)]" />
                ) : (
                  <Moon aria-hidden="true" className="h-4 w-4" />
                )}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={onToggleLocale}
                aria-label={isArabic ? 'Switch language to English' : 'تبديل اللغة إلى العربية'}
              >
                <Globe aria-hidden="true" className="h-3.5 w-3.5" />
                <span>{isArabic ? 'EN' : 'عربي'}</span>
              </Button>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-4 py-3 shadow-[var(--bm-shadow-xs)]">
            <img
              src="/icons/icon.svg"
              alt="BakeManager"
              width={40}
              height={40}
              className="h-10 w-10 shrink-0 rounded-xl border border-[var(--bm-accent-border)] bg-[var(--bm-accent-soft)] p-1.5"
            />
            <div className="min-w-0">
              <h1 translate="no" className="text-base font-bold tracking-tight text-[var(--bm-fg)] sm:text-lg">
                BakeManager V2.0
              </h1>
              <p className="truncate text-xs text-[var(--bm-fg-muted)]">
                {isArabic ? 'منصة إدارة المخابز البلدية · SDG' : 'Enterprise Bakery ERP/POS · SDG'}
              </p>
            </div>
          </div>
        </header>

        {!envConfig.isSupabaseConfigured && import.meta.env.DEV && (
          <Card className="border-[var(--bm-accent-border)] bg-[var(--bm-accent-soft)]">
            <div className="space-y-3">
              <div>
                <p className="text-sm font-bold text-[var(--bm-fg)]">
                  {isArabic ? 'معاينة التطوير المحلية (بدون Supabase)' : 'Local Dev Preview (No Supabase)'}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[var(--bm-fg-muted)]">
                  {isArabic
                    ? 'متاح في وضع التطوير المحلي فقط عند غياب متغيرات بيئة Supabase.'
                    : 'Available only in local development builds when Supabase env vars are unset.'}
                </p>
              </div>
              <Button
                type="button"
                variant="primary"
                className="w-full"
                onClick={enterSandboxMode}
              >
                {isArabic ? 'تشغيل وضع المعاينة المحلي (DEV)' : 'Enter Local Dev Preview'}
              </Button>
            </div>
          </Card>
        )}

        {!envConfig.isSupabaseConfigured && import.meta.env.PROD && (
          <AlertBanner tone="error">
            {isArabic
              ? 'إعدادات الاتصال بقاعدة البيانات (VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY) غير مهيأة في بيئة الإنتاج.'
              : 'Supabase connection environment variables are not configured for production.'}
          </AlertBanner>
        )}

        <Card>
          <div
            role="tablist"
            aria-label={isArabic ? 'خيارات تسجيل الدخول' : 'Authentication options'}
            className="mb-5 grid grid-cols-2 gap-1.5 rounded-xl border border-[var(--bm-border-subtle)] bg-[var(--bm-surface-subtle)] p-1 text-xs font-semibold sm:flex"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'login'}
              onClick={() => {
                setTab('login');
                setMessage(null);
              }}
              className={`min-h-9 flex-1 cursor-pointer rounded-lg px-3 py-2 transition-[background-color,color] duration-150 ${
                tab === 'login'
                  ? 'bg-[var(--bm-accent)] text-[var(--bm-accent-fg)] shadow-[var(--bm-shadow-xs)]'
                  : 'text-[var(--bm-fg-muted)] hover:bg-[var(--bm-surface-hover)] hover:text-[var(--bm-fg)]'
              }`}
            >
              {isArabic ? 'تسجيل الدخول' : 'Sign In'}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'owner-signup'}
              onClick={() => {
                setTab('owner-signup');
                setMessage(null);
              }}
              className={`min-h-9 flex-1 cursor-pointer rounded-lg px-3 py-2 transition-[background-color,color] duration-150 ${
                tab === 'owner-signup'
                  ? 'bg-[var(--bm-accent)] text-[var(--bm-accent-fg)] shadow-[var(--bm-shadow-xs)]'
                  : 'text-[var(--bm-fg-muted)] hover:bg-[var(--bm-surface-hover)] hover:text-[var(--bm-fg)]'
              }`}
            >
              {isArabic ? 'حساب مالك جديد' : 'Owner Sign Up'}
            </button>
            {hasProvisionedOfflineDevice && (
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'offline-pin'}
                onClick={() => {
                  setTab('offline-pin');
                  setMessage(null);
                }}
                className={`col-span-2 min-h-9 flex-1 cursor-pointer rounded-lg px-3 py-2 transition-[background-color,color] duration-150 sm:col-span-1 ${
                  tab === 'offline-pin'
                    ? 'bg-[var(--bm-accent)] text-[var(--bm-accent-fg)] shadow-[var(--bm-shadow-xs)]'
                    : 'text-[var(--bm-fg-muted)] hover:bg-[var(--bm-surface-hover)] hover:text-[var(--bm-fg)]'
                }`}
              >
                {isArabic ? 'دخول Offline PIN' : 'Offline PIN'}
              </button>
            )}
          </div>

          {(message || authError) && (
            <AlertBanner
              tone={message?.tone === 'success' ? 'success' : 'error'}
              className="mb-4"
            >
              {message?.text ?? authError}
            </AlertBanner>
          )}

          {tab === 'login' && (
            <form onSubmit={(e) => void handleLogin(e)} className="space-y-4">
              <FieldWrapper label={isArabic ? 'البريد الإلكتروني' : 'Email'}>
                <TextInput
                  type="email"
                  name="email"
                  required
                  spellCheck={false}
                  autoComplete="email"
                  dir="ltr"
                  className={isArabic ? 'text-end' : 'text-start'}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@bakery.sd…"
                />
              </FieldWrapper>
              <FieldWrapper label={isArabic ? 'كلمة المرور' : 'Password'}>
                <TextInput
                  type="password"
                  name="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </FieldWrapper>
              <Button type="submit" size="lg" disabled={busy || !isOnline} className="w-full">
                <Mail aria-hidden="true" className="h-4 w-4" />
                {busy
                  ? isArabic
                    ? 'جاري التحقق…'
                    : 'Signing in…'
                  : isArabic
                    ? 'دخول إلى المنصة'
                    : 'Sign In'}
              </Button>
              {!isOnline && (
                <p className="text-center text-xs font-medium text-[var(--bm-danger-fg)]">
                  {isArabic
                    ? 'يلزم الاتصال بالإنترنت لتسجيل الدخول بالبريد؛ استخدم Offline PIN إذا كان الجهاز مهيأً.'
                    : 'Internet connection required for email login; use Offline PIN if provisioned.'}
                </p>
              )}
            </form>
          )}

          {tab === 'owner-signup' && (
            <form onSubmit={(e) => void handleSignup(e)} className="space-y-3.5">
              <div className="flex items-start gap-2 rounded-xl border border-[var(--bm-accent-border)] bg-[var(--bm-accent-soft)] p-3 text-xs leading-relaxed text-[var(--bm-accent-text)]">
                <ShieldCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  {isArabic
                    ? 'حسابات المدراء والبنكجية يتم إنشاؤها حصراً من لوحة المالك عبر Edge Function بعد تأسيس المؤسسة.'
                    : 'Staff accounts (Bakery/Branch Managers & Cashiers) are created by the Owner inside the Organization.'}
                </span>
              </div>
              <FieldWrapper label={isArabic ? 'الاسم الكامل للمالك' : 'Owner Full Name'}>
                <TextInput
                  type="text"
                  name="fullName"
                  required
                  minLength={2}
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={isArabic ? 'مثال: أحمد محمد حسن…' : 'Full name…'}
                />
              </FieldWrapper>
              <FieldWrapper label={isArabic ? 'رقم الهاتف' : 'Phone'}>
                <TextInput
                  type="tel"
                  name="phone"
                  autoComplete="tel"
                  dir="ltr"
                  className={isArabic ? 'text-end' : 'text-start'}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+249…"
                />
              </FieldWrapper>
              <FieldWrapper label={isArabic ? 'البريد الإلكتروني' : 'Email'}>
                <TextInput
                  type="email"
                  name="email"
                  required
                  spellCheck={false}
                  autoComplete="email"
                  dir="ltr"
                  className={isArabic ? 'text-end' : 'text-start'}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@bakery.sd…"
                />
              </FieldWrapper>
              <FieldWrapper
                label={isArabic ? 'كلمة المرور (8 أحرف على الأقل)' : 'Password (min 8 chars)'}
              >
                <TextInput
                  type="password"
                  name="newPassword"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </FieldWrapper>
              <Button type="submit" size="lg" disabled={busy || !isOnline} className="w-full">
                {busy
                  ? isArabic
                    ? 'جاري إنشاء الحساب…'
                    : 'Creating Account…'
                  : isArabic
                    ? 'إنشاء حساب المالك'
                    : 'Create Owner Account'}
              </Button>
            </form>
          )}

          {tab === 'offline-pin' && hasProvisionedOfflineDevice && (
            <form onSubmit={(e) => void handleOfflinePin(e)} className="space-y-4">
              <div className="flex items-start gap-2 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-3 text-xs leading-relaxed text-[var(--bm-fg-muted)]">
                <Lock aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  {isArabic
                    ? 'أدخل رمز Offline PIN المسجل مسبقاً لهذا الجهاز لفتح الصلاحيات المحلية.'
                    : 'Enter the pre-configured Offline PIN for this provisioned device.'}
                </span>
              </div>
              <FieldWrapper label={isArabic ? 'رمز PIN المحلي (4–8 أرقام)' : 'Offline PIN (4-8 digits)'}>
                <TextInput
                  type="password"
                  name="pin"
                  inputMode="numeric"
                  pattern="\d{4,8}"
                  autoComplete="off"
                  required
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="••••"
                />
              </FieldWrapper>
              <Button type="submit" size="lg" disabled={busy} className="w-full">
                <KeyRound aria-hidden="true" className="h-4 w-4" />
                {busy
                  ? isArabic
                    ? 'جاري التحقق…'
                    : 'Verifying…'
                  : isArabic
                    ? 'فتح الجلسة المحلية'
                    : 'Unlock Offline Session'}
              </Button>
            </form>
          )}
        </Card>

        <p className="text-center text-[11px] text-[var(--bm-fg-subtle)]">
          {isArabic
            ? 'عزل كامل بالصلاحيات Supabase RLS · توقيت الخرطوم · العملة SDG'
            : 'Protected by Supabase RLS · Africa/Khartoum · SDG Currency'}
        </p>
      </div>
    </div>
  );
}
