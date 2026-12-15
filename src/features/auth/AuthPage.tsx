import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  FileBarChart2,
  Globe,
  KeyRound,
  Lock,
  Mail,
  Moon,
  Phone,
  ShieldCheck,
  ShoppingBag,
  Sun,
  User,
  WifiOff,
  type LucideIcon,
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

interface ShowcasePillar {
  id: 'pos' | 'offline' | 'reports';
  icon: LucideIcon;
  labelAr: string;
  labelEn: string;
  headlineAr: string;
  headlineEn: string;
  bodyAr: string;
  bodyEn: string;
  highlightsAr: string;
  highlightsEn: string;
}

const SHOWCASE_PILLARS: readonly [ShowcasePillar, ...ShowcasePillar[]] = [
  {
    id: 'pos',
    icon: ShoppingBag,
    labelAr: 'نقاط البيع الفورية',
    labelEn: 'High-Speed POS',
    headlineAr: 'مبيعات العيش البلدي في ثوانٍ معدودة',
    headlineEn: 'Baladi bread checkout built for peak counter rush',
    bodyAr:
      'واجهة لمس سريعة للكميات الجاهزة، فصل دقيق بين النقدي وبنكك والآجل، وطباعة فواتير حرارية 58 و80 مم مباشرة.',
    bodyEn:
      'Rapid loaf quantity presets, exact Cash, Bankak, and Credit splits, plus native 58mm and 80mm thermal receipts.',
    highlightsAr: 'نقدي وبنكك وآجل · طباعة حرارية RTL · إغلاق وردية دقيق',
    highlightsEn: 'Cash, Bankak & Credit · Thermal RTL print · Shift reconciliation',
  },
  {
    id: 'offline',
    icon: WifiOff,
    labelAr: 'العمل دون اتصال',
    labelEn: 'Offline-First Sync',
    headlineAr: 'استمرارية بيع مضمونة حتى عند انقطاع الشبكة',
    headlineEn: 'Zero-interruption branch operations even offline',
    bodyAr:
      'حفظ محلي فوري لكل فاتورة ووردية داخل IndexedDB مع رفع ذري تلقائي وعزل آمن لتعارضات الأسعار أو التوقيت.',
    bodyEn:
      'Every sale and cash shift persists locally in IndexedDB with idempotent background sync and conflict isolation.',
    highlightsAr: 'طابور مزامنة ذري · دخول Offline PIN · حفظ بدون فقدان',
    highlightsEn: 'Atomic sync outbox · Offline PIN unlock · Zero data loss',
  },
  {
    id: 'reports',
    icon: FileBarChart2,
    labelAr: 'الرقابة والتقارير',
    labelEn: '15 Certified Reports',
    headlineAr: 'تطابق مالي تام بين كل فرع والإدارة المركزية',
    headlineEn: 'Reconciled P&L and branch oversight in real time',
    bodyAr:
      'عزل كامل لصناديق ومخازن كل فرع مع تتبع الدقيق والهالك، و15 تقريراً تنفيذياً قابلاً للتصدير إلى PDF وExcel.',
    bodyEn:
      'Strict branch ledger isolation, flour yield and waste tracking, and 15 executive reports exportable to PDF & Excel.',
    highlightsAr: '15 تقريراً معتمداً · قطع يومي بتوقيت الخرطوم · تصدير PDF وExcel',
    highlightsEn: '15 SRS reports · Africa/Khartoum cutoff · PDF & Excel export',
  },
] as const;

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
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  const [activePillarIndex, setActivePillarIndex] = useState(0);
  const [isShowcasePaused, setIsShowcasePaused] = useState(false);

  useEffect(() => {
    if (isShowcasePaused) return undefined;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      setActivePillarIndex((prev) => (prev + 1) % SHOWCASE_PILLARS.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [isShowcasePaused]);

  const activePillar = SHOWCASE_PILLARS[activePillarIndex] ?? SHOWCASE_PILLARS[0];
  const ActivePillarIcon = activePillar.icon;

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
    <div className="grid min-h-dvh bg-[var(--bm-surface)] text-[var(--bm-fg)] lg:grid-cols-12">
      {/* Framed Living Editorial Showcase Panel (Desktop) */}
      <aside
        onMouseEnter={() => setIsShowcasePaused(true)}
        onMouseLeave={() => setIsShowcasePaused(false)}
        className="hidden bg-[var(--bm-surface)] p-3.5 lg:col-span-6 lg:flex xl:col-span-7 xl:p-5"
      >
        <div className="relative flex h-full w-full flex-col justify-between overflow-hidden rounded-[22px] bg-[#0B3B36] text-[#FFFDF9]">
          {/* Warm Sunlit Bakery Photography */}
          <img
            src={authHeroImg}
            alt={
              isArabic
                ? 'مخبز بلدي نابض بالحياة بأرغفة ساخنة وفرن حجري مضيء'
                : 'Vibrant commercial bakery with warm fresh baladi flatbreads and sunlit hearth'
            }
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover object-center opacity-95 brightness-[1.04] saturate-[1.08]"
          />
          {/* Measured Nile-Pine Architectural Scrim for Crisp WCAG AA Contrast */}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#062420]/95 via-[#0B3B36]/45 to-[#0B3B36]/25"
          />
          {/* Subtle Warm Hearth Luminance Bloom */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 start-1/4 h-72 w-72 rounded-full bg-[#F59E0B]/20 blur-3xl"
          />

          {/* Top Showcase Brand Lockup */}
          <div className="relative z-10 flex items-center justify-between gap-4 px-8 pt-7 xl:px-10 xl:pt-8">
            <div className="flex items-center gap-3">
              <img
                src="/icons/icon.svg"
                alt="BakeManager"
                width={40}
                height={40}
                className="h-10 w-10 rounded-xl border border-white/20 shadow-sm"
              />
              <div>
                <p translate="no" className="font-display text-base font-bold tracking-tight text-white">
                  BakeManager
                </p>
                <p className="text-[11px] font-medium text-white/80">
                  {isArabic ? 'منظومة إدارة المخابز متعددة الفروع' : 'Multi-Branch Bakery ERP & POS'}
                </p>
              </div>
            </div>

            <span className="font-mono text-xs font-medium text-white/85">
              SDG · Africa/Khartoum
            </span>
          </div>

          {/* Bottom Living Headline & Interactive Operational Pillar Switcher */}
          <div className="relative z-10 space-y-6 px-8 pb-8 xl:px-10 xl:pb-9">
            <div className="max-w-xl space-y-2.5">
              <h1 className="font-display bm-heading-balance text-[28px] font-bold leading-[1.22] tracking-tight text-white xl:text-[34px]">
                {isArabic ? (
                  <>
                    إدارة موحدة لشبكة مخابزك —{' '}
                    <span className="text-[#FBBF24]">بدقة لحظية حتى دون اتصال.</span>
                  </>
                ) : (
                  <>
                    Unified command for your bakery network —{' '}
                    <span className="text-[#FBBF24]">live and offline-first.</span>
                  </>
                )}
              </h1>
              <p className="text-[13px] leading-relaxed text-white/82">
                {isArabic
                  ? 'نقاط بيع فورية، رقابة يومية على الإنتاج والدقيق، وتسوية صناديق الفروع في منصة مؤسسية واحدة.'
                  : 'High-speed POS counters, flour yield control, and branch cash reconciliation in one cohesive enterprise platform.'}
              </p>
            </div>

            {/* Active Interactive Pillar Story Card */}
            <div
              key={activePillar.id}
              className="bm-fade-up max-w-xl rounded-2xl border border-white/15 bg-[#072622]/75 p-5 backdrop-blur-md"
            >
              <div className="flex items-start gap-3.5">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F59E0B]/18 text-[#FBBF24]">
                  <ActivePillarIcon aria-hidden="true" className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="font-display text-sm font-bold text-white">
                    {isArabic ? activePillar.headlineAr : activePillar.headlineEn}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-white/80">
                    {isArabic ? activePillar.bodyAr : activePillar.bodyEn}
                  </p>
                  <p className="mt-2.5 border-t border-white/12 pt-2 text-[11px] font-medium text-[#FDE68A]">
                    {isArabic ? activePillar.highlightsAr : activePillar.highlightsEn}
                  </p>
                </div>
              </div>
            </div>

            {/* Interactive 3-Pillar Selector Tabs */}
            <div
              role="tablist"
              aria-label={isArabic ? 'مزايا المنصة' : 'Platform highlights'}
              className="grid max-w-xl grid-cols-3 gap-3"
            >
              {SHOWCASE_PILLARS.map((pillar, idx) => {
                const isSelected = idx === activePillarIndex;
                const Icon = pillar.icon;
                return (
                  <button
                    key={pillar.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => {
                      setActivePillarIndex(idx);
                      setIsShowcasePaused(true);
                    }}
                    className={`group relative cursor-pointer overflow-hidden rounded-xl border px-3.5 py-2.5 text-start transition-colors duration-150 ${
                      isSelected
                        ? 'border-white/25 bg-white/14 text-white'
                        : 'border-white/10 bg-[#072622]/45 text-white/75 hover:border-white/20 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {isSelected && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 top-0 h-[2px] bg-[#F59E0B]"
                      />
                    )}
                    <div className="flex items-center gap-2">
                      <Icon
                        aria-hidden="true"
                        className={`h-3.5 w-3.5 shrink-0 ${
                          isSelected ? 'text-[#FBBF24]' : 'text-white/65'
                        }`}
                      />
                      <span className="truncate text-xs font-semibold">
                        {isArabic ? pillar.labelAr : pillar.labelEn}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </aside>

      {/* Focused, Zero-Scroll Sign-In Workspace Column */}
      <section className="flex min-h-dvh flex-col justify-between bg-[var(--bm-surface)] px-5 py-4 sm:px-10 lg:col-span-6 lg:px-12 xl:col-span-5">
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 lg:hidden">
            <img
              src="/icons/icon.svg"
              alt="BakeManager"
              width={34}
              height={34}
              className="h-8.5 w-8.5 rounded-lg"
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
              {isOnline
                ? isArabic
                  ? 'متصل بالشبكة'
                  : 'Online'
                : isArabic
                  ? 'وضع غير متصل'
                  : 'Offline'}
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

        <div className="mx-auto my-auto w-full max-w-[400px] py-4">
          {/* Welcome Header */}
          <div className="mb-5 space-y-1.5">
            <p className="text-xs font-semibold text-[var(--bm-accent-text)]">
              {tab === 'login'
                ? isArabic
                  ? 'مرحباً بعودتك إلى BakeManager'
                  : 'Welcome back to BakeManager'
                : tab === 'owner-signup'
                  ? isArabic
                    ? 'تأسيس شبكة المخابز'
                    : 'Launch Your Bakery Network'
                  : isArabic
                    ? 'استمرارية البيع المحلي'
                    : 'Local Branch Access'}
            </p>
            <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--bm-fg)]">
              {tab === 'login'
                ? isArabic
                  ? 'تسجيل الدخول'
                  : 'Sign in to your account'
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
                  ? 'أدخل بياناتك للوصول الفوري إلى لوحة المالك ونقاط البيع والتقارير.'
                  : 'Enter your credentials to access your dashboard, POS, and reports.'
                : tab === 'owner-signup'
                  ? isArabic
                    ? 'أنشئ حساب المالك الرئيسي ثم أضف فروعك والموظفين من الداخل.'
                    : 'Create your primary owner account to configure branches and staff.'
                  : isArabic
                    ? 'استخدم رمز PIN المسجل لهذا الجهاز لمتابعة البيع دون إنترنت.'
                    : 'Enter your provisioned device PIN to continue selling offline.'}
            </p>
          </div>

          {!envConfig.isSupabaseConfigured && import.meta.env.PROD && (
            <AlertBanner tone="error" className="mb-4">
              {isArabic
                ? 'إعدادات الاتصال بقاعدة البيانات (VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY) غير مهيأة في بيئة الإنتاج.'
                : 'Supabase connection environment variables are not configured for production.'}
            </AlertBanner>
          )}

          {/* Segmented Authentication Mode Switcher */}
          <div
            role="tablist"
            aria-label={isArabic ? 'خيارات تسجيل الدخول' : 'Authentication options'}
            className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-1 text-xs font-semibold sm:flex"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'login'}
              onClick={() => {
                setTab('login');
                setMessage(null);
              }}
              className={`min-h-9 flex-1 cursor-pointer rounded-lg px-3 py-1.5 transition-colors duration-150 ${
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
              className={`min-h-9 flex-1 cursor-pointer rounded-lg px-3 py-1.5 transition-colors duration-150 ${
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
                className={`col-span-2 min-h-9 flex-1 cursor-pointer rounded-lg px-3 py-1.5 transition-colors duration-150 sm:col-span-1 ${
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
            <form onSubmit={(e) => void handleLogin(e)} className="bm-fade-up space-y-4">
              <FieldWrapper label={isArabic ? 'البريد الإلكتروني' : 'Email'}>
                <div className="relative">
                  <Mail
                    aria-hidden="true"
                    className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--bm-fg-subtle)]"
                  />
                  <TextInput
                    type="email"
                    name="email"
                    required
                    spellCheck={false}
                    autoComplete="email"
                    dir="ltr"
                    className={isArabic ? 'pl-3 pr-10 text-right' : 'pl-10 pr-3 text-left'}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@bakery.sd"
                  />
                </div>
              </FieldWrapper>

              <FieldWrapper label={isArabic ? 'كلمة المرور' : 'Password'}>
                <div className="relative">
                  <Lock
                    aria-hidden="true"
                    className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--bm-fg-subtle)]"
                  />
                  <TextInput
                    type={showPassword ? 'text' : 'password'}
                    name="password"
                    required
                    autoComplete="current-password"
                    dir="ltr"
                    className={isArabic ? 'px-10 text-right' : 'px-10 text-left'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword
                        ? isArabic
                          ? 'إخفاء كلمة المرور'
                          : 'Hide password'
                        : isArabic
                          ? 'إظهار كلمة المرور'
                          : 'Show password'
                    }
                    className="absolute end-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-[var(--bm-fg-subtle)] hover:bg-[var(--bm-surface-subtle)] hover:text-[var(--bm-fg)]"
                  >
                    {showPassword ? (
                      <EyeOff aria-hidden="true" className="h-4 w-4" />
                    ) : (
                      <Eye aria-hidden="true" className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </FieldWrapper>

              <Button type="submit" size="lg" disabled={busy || !isOnline} className="group w-full">
                <span>
                  {busy
                    ? isArabic
                      ? 'جاري التحقق…'
                      : 'Signing in…'
                    : isArabic
                      ? 'دخول إلى المنصة'
                      : 'Sign In'}
                </span>
                <DirectionArrow
                  aria-hidden="true"
                  className={`h-4 w-4 transition-transform duration-150 ${
                    isArabic ? 'group-hover:-translate-x-0.5' : 'group-hover:translate-x-0.5'
                  }`}
                />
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
            <form onSubmit={(e) => void handleSignup(e)} className="bm-fade-up space-y-3">
              <div className="flex items-start gap-2 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] px-3 py-2.5 text-xs leading-relaxed text-[var(--bm-fg-muted)]">
                <ShieldCheck
                  aria-hidden="true"
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--bm-accent)]"
                />
                <span>
                  {isArabic
                    ? 'حسابات المدراء والبنكجية تُنشأ حصراً من لوحة المالك بعد تأسيس المؤسسة.'
                    : 'Staff accounts (Managers & Cashiers) are created by the Owner inside the Organization.'}
                </span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <FieldWrapper label={isArabic ? 'الاسم الكامل للمالك' : 'Owner Full Name'}>
                  <div className="relative">
                    <User
                      aria-hidden="true"
                      className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--bm-fg-subtle)]"
                    />
                    <TextInput
                      type="text"
                      name="fullName"
                      required
                      minLength={2}
                      autoComplete="name"
                      className="ps-9"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={isArabic ? 'أحمد محمد حسن' : 'Full name'}
                    />
                  </div>
                </FieldWrapper>

                <FieldWrapper label={isArabic ? 'رقم الهاتف' : 'Phone'}>
                  <div className="relative">
                    <Phone
                      aria-hidden="true"
                      className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--bm-fg-subtle)]"
                    />
                    <TextInput
                      type="tel"
                      name="phone"
                      autoComplete="tel"
                      dir="ltr"
                      className={isArabic ? 'pl-3 pr-9 text-right' : 'pl-9 pr-3 text-left'}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+249..."
                    />
                  </div>
                </FieldWrapper>
              </div>

              <FieldWrapper label={isArabic ? 'البريد الإلكتروني' : 'Email'}>
                <div className="relative">
                  <Mail
                    aria-hidden="true"
                    className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--bm-fg-subtle)]"
                  />
                  <TextInput
                    type="email"
                    name="email"
                    required
                    spellCheck={false}
                    autoComplete="email"
                    dir="ltr"
                    className={isArabic ? 'pl-3 pr-10 text-right' : 'pl-10 pr-3 text-left'}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@bakery.sd"
                  />
                </div>
              </FieldWrapper>

              <FieldWrapper
                label={isArabic ? 'كلمة المرور (8 أحرف على الأقل)' : 'Password (min 8 chars)'}
              >
                <div className="relative">
                  <Lock
                    aria-hidden="true"
                    className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--bm-fg-subtle)]"
                  />
                  <TextInput
                    type={showPassword ? 'text' : 'password'}
                    name="newPassword"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    dir="ltr"
                    className={isArabic ? 'px-10 text-right' : 'px-10 text-left'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword
                        ? isArabic
                          ? 'إخفاء كلمة المرور'
                          : 'Hide password'
                        : isArabic
                          ? 'إظهار كلمة المرور'
                          : 'Show password'
                    }
                    className="absolute end-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-[var(--bm-fg-subtle)] hover:bg-[var(--bm-surface-subtle)] hover:text-[var(--bm-fg)]"
                  >
                    {showPassword ? (
                      <EyeOff aria-hidden="true" className="h-4 w-4" />
                    ) : (
                      <Eye aria-hidden="true" className="h-4 w-4" />
                    )}
                  </button>
                </div>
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
            <form onSubmit={(e) => void handleOfflinePin(e)} className="bm-fade-up space-y-4">
              <div className="flex items-start gap-2 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-3 text-xs leading-relaxed text-[var(--bm-fg-muted)]">
                <Lock
                  aria-hidden="true"
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--bm-accent)]"
                />
                <span>
                  {isArabic
                    ? 'أدخل رمز Offline PIN المسجل مسبقاً لهذا الجهاز لفتح الصلاحيات المحلية.'
                    : 'Enter the pre-configured Offline PIN for this provisioned device.'}
                </span>
              </div>
              <FieldWrapper
                label={isArabic ? 'رمز PIN المحلي (4–8 أرقام)' : 'Offline PIN (4-8 digits)'}
              >
                <div className="relative">
                  <KeyRound
                    aria-hidden="true"
                    className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--bm-fg-subtle)]"
                  />
                  <TextInput
                    type="password"
                    name="pin"
                    inputMode="numeric"
                    pattern="\d{4,8}"
                    autoComplete="off"
                    required
                    dir="ltr"
                    className={isArabic ? 'pl-3 pr-10 text-right' : 'pl-10 pr-3 text-left'}
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    placeholder="••••"
                  />
                </div>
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

          {/* Sleek Compact Local Preview Launcher (DEV without Supabase) */}
          {!envConfig.isSupabaseConfigured && import.meta.env.DEV && (
            <div className="mt-5 space-y-3">
              <div className="flex items-center gap-3 text-[11px] font-medium text-[var(--bm-fg-subtle)]">
                <span className="h-px flex-1 bg-[var(--bm-border-subtle)]" aria-hidden="true" />
                <span>{isArabic ? 'أو استكشف المنصة مباشرة' : 'or explore instantly'}</span>
                <span className="h-px flex-1 bg-[var(--bm-border-subtle)]" aria-hidden="true" />
              </div>

              <div className="flex flex-col gap-2.5 rounded-xl border border-[var(--bm-accent-border)] bg-[var(--bm-accent-soft)] p-3.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-display font-bold text-[var(--bm-fg)]">
                    {isArabic ? 'وضع المعاينة التفاعلي (بيانات تجريبية)' : 'Interactive Local Preview'}
                  </span>
                  <span className="font-mono text-[10px] font-semibold text-[var(--bm-accent-text)]">
                    DEV
                  </span>
                </div>
                <Button
                  type="button"
                  variant="accent"
                  size="md"
                  className="group w-full"
                  onClick={enterSandboxMode}
                >
                  <span>
                    {isArabic ? 'تشغيل وضع المعاينة المحلي (DEV)' : 'Enter Local Dev Preview'}
                  </span>
                  <DirectionArrow
                    aria-hidden="true"
                    className={`h-4 w-4 transition-transform duration-150 ${
                      isArabic ? 'group-hover:-translate-x-0.5' : 'group-hover:translate-x-0.5'
                    }`}
                  />
                </Button>
              </div>
            </div>
          )}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--bm-border-subtle)] pt-3.5 text-[11px] text-[var(--bm-fg-subtle)]">
          <span>{isArabic ? 'عزل كامل بالصلاحيات RLS' : 'Protected by Supabase RLS'}</span>
          <span className="font-mono">SDG · Africa/Khartoum</span>
        </footer>
      </section>
    </div>
  );
}
