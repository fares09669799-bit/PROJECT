import { useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Globe,
  KeyRound,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import authHeroImg from '../../assets/images/auth_bakery_hero_1797324105454.jpg';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { Button } from '../../components/ui/Button';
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
        text: isArabic
          ? 'كلمة المرور يجب أن لا تقل عن 8 أحرف.'
          : 'Password must be at least 8 chars.',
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

  const DirectionArrow = isArabic ? ArrowLeft : ArrowRight;

  return (
    <div className="grid min-h-dvh bg-[var(--bm-bg)] text-[var(--bm-fg)] lg:grid-cols-12">
      {/* Editorial Brand Showcase Column (Desktop) */}
      <aside className="relative hidden overflow-hidden bg-[#141619] text-[#f7f7f5] lg:col-span-6 lg:flex lg:flex-col lg:justify-between xl:col-span-7">
        <img
          src={authHeroImg}
          alt={
            isArabic
              ? 'مخبز بلدي حديث بأرغفة طازجة وفرن حجري'
              : 'Artisan commercial bakery with fresh baladi flatbreads and stone hearth'
          }
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover object-center opacity-75"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0b0c0e]/92 via-[#0b0c0e]/45 to-[#0b0c0e]/60"
        />

        <div className="relative z-10 flex items-center justify-between px-10 pt-9">
          <div className="flex items-center gap-3">
            <img
              src="/icons/icon.svg"
              alt="BakeManager"
              width={36}
              height={36}
              className="h-9 w-9 rounded-lg border border-white/15"
            />
            <div>
              <p translate="no" className="font-display text-base font-bold tracking-tight text-white">
                BakeManager
              </p>
              <p className="text-[11px] text-white/70">
                {isArabic ? 'منصة إدارة المخابز متعددة الفروع' : 'Multi-Branch Bakery ERP & POS'}
              </p>
            </div>
          </div>

          <span className="font-mono text-xs text-white/75">SDG · Africa/Khartoum</span>
        </div>

        <div className="relative z-10 max-w-xl space-y-8 px-10 pb-10">
          <div className="space-y-3">
            <h1 className="font-display bm-heading-balance text-3xl font-bold leading-[1.2] tracking-tight text-white xl:text-4xl">
              {isArabic
                ? 'إدارة موحدة لشبكة مخابزك — بدقة محاسبية حتى دون اتصال.'
                : 'Unified operational command for your bakery network — live and offline-first.'}
            </h1>
            <p className="text-sm leading-relaxed text-white/78">
              {isArabic
                ? 'نقاط بيع فورية، رقابة يومية على الإنتاج والدقيق والهالك، تسوية صناديق الفروع، و15 تقريراً تنفيذياً متطابقاً لحظياً.'
                : 'High-speed POS counters, flour & production yield control, isolated branch cash shifts, and 15 reconciled executive reports.'}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-6 border-t border-white/15 pt-6 text-xs">
            <div>
              <p className="font-display text-sm font-semibold text-white">
                {isArabic ? 'عمل دون إنترنت' : 'Offline-First POS'}
              </p>
              <p className="mt-1 leading-relaxed text-white/68">
                {isArabic
                  ? 'حفظ محلي فوري ومزامنة تلقائية عند عودة الشبكة'
                  : 'Local IndexedDB queue with automatic conflict-safe sync'}
              </p>
            </div>
            <div>
              <p className="font-display text-sm font-semibold text-white">
                {isArabic ? 'عزل الفروع' : 'Branch Isolation'}
              </p>
              <p className="mt-1 leading-relaxed text-white/68">
                {isArabic
                  ? 'صناديق ومخازن وصلاحيات مستقلة لكل فرع ومخبز'
                  : 'Independent ledgers, cash boxes, and RBAC per branch'}
              </p>
            </div>
            <div>
              <p className="font-display text-sm font-semibold text-white">
                {isArabic ? 'تطابق مالي تام' : 'Exact Reconciliation'}
              </p>
              <p className="mt-1 leading-relaxed text-white/68">
                {isArabic
                  ? 'تقارير أرباح وخسائر وتصدير PDF وExcel عربي'
                  : 'Audited P&L and Arabic RTL PDF & Excel exports'}
              </p>
            </div>
          </div>
        </div>
      </aside>

      {/* Focused Sign-In Workspace Column */}
      <section className="flex min-h-dvh flex-col justify-between bg-[var(--bm-surface)] px-5 py-6 sm:px-10 lg:col-span-6 lg:px-12 xl:col-span-5">
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 lg:hidden">
            <img
              src="/icons/icon.svg"
              alt="BakeManager"
              width={32}
              height={32}
              className="h-8 w-8 rounded-lg"
            />
            <span translate="no" className="font-display text-sm font-bold text-[var(--bm-fg)]">
              BakeManager
            </span>
          </div>

          <div className="hidden items-center gap-2 text-xs text-[var(--bm-fg-muted)] lg:flex">
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${
                isOnline ? 'bg-[var(--bm-success-dot)]' : 'bg-[var(--bm-danger-dot)]'
              }`}
            />
            <span className="font-medium">
              {isOnline ? (isArabic ? 'متصل بالشبكة' : 'Online') : isArabic ? 'وضع غير متصل' : 'Offline'}
            </span>
          </div>

          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              className="px-2"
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
        </header>

        <div className="mx-auto my-auto w-full max-w-[400px] py-8">
          <div className="mb-6 space-y-1.5">
            <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--bm-fg)]">
              {tab === 'login'
                ? isArabic
                  ? 'تسجيل الدخول'
                  : 'Sign in to BakeManager'
                : tab === 'owner-signup'
                  ? isArabic
                    ? 'إنشاء حساب مالك جديد'
                    : 'Create Owner Account'
                  : isArabic
                    ? 'فتح الجلسة المحلية'
                    : 'Unlock Offline Session'}
            </h2>
            <p className="text-xs leading-relaxed text-[var(--bm-fg-muted)]">
              {tab === 'login'
                ? isArabic
                  ? 'أدخل بيانات حسابك للوصول إلى لوحة التحكم ونقاط البيع.'
                  : 'Enter your credentials to access your bakery dashboard and POS.'
                : tab === 'owner-signup'
                  ? isArabic
                    ? 'أسّس حساب المالك الرئيسي ثم أضف الفروع والموظفين من الداخل.'
                    : 'Create your primary owner account to configure branches and staff.'
                  : isArabic
                    ? 'استخدم رمز PIN المسجل لهذا الجهاز لمتابعة العمل دون اتصال.'
                    : 'Enter your provisioned device PIN to continue working offline.'}
            </p>
          </div>

          {!envConfig.isSupabaseConfigured && import.meta.env.DEV && (
            <div className="mb-6 rounded-xl border border-[var(--bm-accent-border)] bg-[var(--bm-accent-soft)] p-4">
              <p className="font-display text-xs font-bold text-[var(--bm-fg)]">
                {isArabic ? 'معاينة التطوير المحلية (بدون Supabase)' : 'Local Dev Preview (No Supabase)'}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-[var(--bm-fg-muted)]">
                {isArabic
                  ? 'افتح المنصة مباشرة ببيانات تجريبية متكاملة لاختبار كافة الشاشات والعمليات.'
                  : 'Launch immediately with a complete local bakery dataset to explore all workflows.'}
              </p>
              <Button
                type="button"
                variant="accent"
                size="md"
                className="mt-3 w-full"
                onClick={enterSandboxMode}
              >
                <span>
                  {isArabic ? 'تشغيل وضع المعاينة المحلي (DEV)' : 'Enter Local Dev Preview'}
                </span>
                <DirectionArrow aria-hidden="true" className="h-4 w-4" />
              </Button>
            </div>
          )}

          {!envConfig.isSupabaseConfigured && import.meta.env.PROD && (
            <AlertBanner tone="error" className="mb-5">
              {isArabic
                ? 'إعدادات الاتصال بقاعدة البيانات (VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY) غير مهيأة في بيئة الإنتاج.'
                : 'Supabase connection environment variables are not configured for production.'}
            </AlertBanner>
          )}

          <div
            role="tablist"
            aria-label={isArabic ? 'خيارات تسجيل الدخول' : 'Authentication options'}
            className="mb-5 grid grid-cols-2 gap-1 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-1 text-xs font-semibold sm:flex"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'login'}
              onClick={() => {
                setTab('login');
                setMessage(null);
              }}
              className={`min-h-8 flex-1 cursor-pointer rounded-md px-3 py-1.5 transition-colors duration-150 ${
                tab === 'login'
                  ? 'bg-[var(--bm-surface)] text-[var(--bm-fg)] shadow-[var(--bm-shadow-xs)]'
                  : 'text-[var(--bm-fg-muted)] hover:text-[var(--bm-fg)]'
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
              className={`min-h-8 flex-1 cursor-pointer rounded-md px-3 py-1.5 transition-colors duration-150 ${
                tab === 'owner-signup'
                  ? 'bg-[var(--bm-surface)] text-[var(--bm-fg)] shadow-[var(--bm-shadow-xs)]'
                  : 'text-[var(--bm-fg-muted)] hover:text-[var(--bm-fg)]'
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
                className={`col-span-2 min-h-8 flex-1 cursor-pointer rounded-md px-3 py-1.5 transition-colors duration-150 sm:col-span-1 ${
                  tab === 'offline-pin'
                    ? 'bg-[var(--bm-surface)] text-[var(--bm-fg)] shadow-[var(--bm-shadow-xs)]'
                    : 'text-[var(--bm-fg-muted)] hover:text-[var(--bm-fg)]'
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
                  placeholder="name@bakery.sd"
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
              <div className="flex items-start gap-2 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-3 text-xs leading-relaxed text-[var(--bm-fg-muted)]">
                <ShieldCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[var(--bm-accent)]" />
                <span>
                  {isArabic
                    ? 'حسابات المدراء والبنكجية يتم إنشاؤها حصراً من لوحة المالك بعد تأسيس المؤسسة.'
                    : 'Staff accounts (Managers & Cashiers) are created by the Owner inside the Organization.'}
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
                  placeholder={isArabic ? 'مثال: أحمد محمد حسن' : 'Full name'}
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
                  placeholder="+249..."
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
                  placeholder="owner@bakery.sd"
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
              <div className="flex items-start gap-2 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-3 text-xs leading-relaxed text-[var(--bm-fg-muted)]">
                <Lock aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[var(--bm-accent)]" />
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
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--bm-border-subtle)] pt-4 text-[11px] text-[var(--bm-fg-subtle)]">
          <span>{isArabic ? 'عزل كامل بالصلاحيات RLS' : 'Protected by Supabase RLS'}</span>
          <span className="font-mono">SDG · Africa/Khartoum</span>
        </footer>
      </section>
    </div>
  );
}
