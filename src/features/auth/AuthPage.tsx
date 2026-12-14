import { useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { FieldWrapper, TextInput } from '../../components/ui/Field';
import { envConfig } from '../../config/env';
import { useAuth } from '../../services/auth/useAuth';
import type { AppLocale } from '../../types/common';

interface AuthPageProps {
  locale: AppLocale;
  isOnline: boolean;
  onToggleLocale: () => void;
}

type AuthTab = 'login' | 'owner-signup' | 'offline-pin';

export function AuthPage({ locale, isOnline, onToggleLocale }: AuthPageProps) {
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
    <div className="flex min-h-screen flex-col items-center justify-center bg-amber-50/60 p-4">
      <div className="w-full max-w-md space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img src="/icons/icon.svg" alt="BakeManager" className="h-10 w-10 rounded-xl bg-amber-100 p-1" />
            <div>
              <h1 className="text-lg font-bold text-stone-900">BakeManager V2.0</h1>
              <p className="text-xs text-stone-500">
                {isArabic ? 'منصة إدارة المخابز البلدية · SDG' : 'Municipal Bakery ERP/POS · SDG'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600">
              <span
                className={`h-2 w-2 rounded-full ${isOnline ? 'bg-emerald-600' : 'bg-rose-600'}`}
              />
              {isOnline ? (isArabic ? 'متصل' : 'Online') : isArabic ? 'غير متصل' : 'Offline'}
            </span>
            <Button variant="ghost" onClick={onToggleLocale}>
              {isArabic ? 'EN' : 'عربي'}
            </Button>
          </div>
        </div>

        {!envConfig.isSupabaseConfigured && import.meta.env.DEV && (
          <Card className="border-amber-300/80 bg-amber-50/70">
            <div className="space-y-3">
              <div>
                <p className="text-sm font-bold text-stone-900">
                  {isArabic ? 'معاينة التطوير المحلية (بدون Supabase)' : 'Local Dev Preview (No Supabase)'}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-stone-600">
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
          <Card className="border-rose-300 bg-rose-50">
            <p className="text-xs font-semibold text-rose-900">
              {isArabic
                ? 'إعدادات الاتصال بقاعدة البيانات (VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY) غير مهيأة في بيئة الإنتاج.'
                : 'Supabase connection environment variables are not configured for production.'}
            </p>
          </Card>
        )}

        <Card>
          <div className="mb-5 flex gap-1.5 rounded-xl bg-amber-50 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setTab('login');
                setMessage(null);
              }}
              className={`flex-1 rounded-lg px-3 py-2 transition-colors ${
                tab === 'login' ? 'bg-amber-800 text-white' : 'text-stone-700 hover:bg-amber-100'
              }`}
            >
              {isArabic ? 'تسجيل الدخول' : 'Sign In'}
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('owner-signup');
                setMessage(null);
              }}
              className={`flex-1 rounded-lg px-3 py-2 transition-colors ${
                tab === 'owner-signup'
                  ? 'bg-amber-800 text-white'
                  : 'text-stone-700 hover:bg-amber-100'
              }`}
            >
              {isArabic ? 'حساب مالك جديد' : 'Owner Sign Up'}
            </button>
            {hasProvisionedOfflineDevice && (
              <button
                type="button"
                onClick={() => {
                  setTab('offline-pin');
                  setMessage(null);
                }}
                className={`flex-1 rounded-lg px-3 py-2 transition-colors ${
                  tab === 'offline-pin'
                    ? 'bg-amber-800 text-white'
                    : 'text-stone-700 hover:bg-amber-100'
                }`}
              >
                {isArabic ? 'دخول Offline PIN' : 'Offline PIN'}
              </button>
            )}
          </div>

          {(message || authError) && (
            <div
              className={`mb-4 rounded-xl border px-3.5 py-2.5 text-xs ${
                message?.tone === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-rose-200 bg-rose-50 text-rose-900'
              }`}
            >
              {message?.text ?? authError}
            </div>
          )}

          {tab === 'login' && (
            <form onSubmit={(e) => void handleLogin(e)} className="space-y-4">
              <FieldWrapper label={isArabic ? 'البريد الإلكتروني' : 'Email'}>
                <TextInput
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@bakery.sd"
                />
              </FieldWrapper>
              <FieldWrapper label={isArabic ? 'كلمة المرور' : 'Password'}>
                <TextInput
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </FieldWrapper>
              <Button type="submit" disabled={busy || !isOnline} className="w-full">
                {busy
                  ? isArabic
                    ? 'جاري التحقق...'
                    : 'Signing in...'
                  : isArabic
                    ? 'دخول إلى المنصة'
                    : 'Sign In'}
              </Button>
              {!isOnline && (
                <p className="text-center text-xs text-rose-700">
                  {isArabic
                    ? 'يلزم الاتصال بالإنترنت لتسجيل الدخول بالبريد؛ استخدم Offline PIN إذا كان الجهاز مهيأً.'
                    : 'Internet connection required for email login; use Offline PIN if provisioned.'}
                </p>
              )}
            </form>
          )}

          {tab === 'owner-signup' && (
            <form onSubmit={(e) => void handleSignup(e)} className="space-y-3.5">
              <p className="rounded-xl border border-amber-200 bg-amber-50/70 p-2.5 text-xs text-amber-950">
                {isArabic
                  ? 'حسابات المدراء والبنكجية يتم إنشاؤها حصراً من لوحة المالك عبر Edge Function بعد تأسيس المؤسسة.'
                  : 'Staff accounts (Bakery/Branch Managers & Cashiers) are created by the Owner inside the Organization.'}
              </p>
              <FieldWrapper label={isArabic ? 'الاسم الكامل للمالك' : 'Owner Full Name'}>
                <TextInput
                  type="text"
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={isArabic ? 'مثال: أحمد محمد حسن' : 'Full name'}
                />
              </FieldWrapper>
              <FieldWrapper label={isArabic ? 'رقم الهاتف' : 'Phone'}>
                <TextInput
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+249..."
                />
              </FieldWrapper>
              <FieldWrapper label={isArabic ? 'البريد الإلكتروني' : 'Email'}>
                <TextInput
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@bakery.sd"
                />
              </FieldWrapper>
              <FieldWrapper label={isArabic ? 'كلمة المرور (8 أحرف على الأقل)' : 'Password (min 8 chars)'}>
                <TextInput
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </FieldWrapper>
              <Button type="submit" disabled={busy || !isOnline} className="w-full">
                {busy
                  ? isArabic
                    ? 'جاري إنشاء الحساب...'
                    : 'Creating Account...'
                  : isArabic
                    ? 'إنشاء حساب المالك'
                    : 'Create Owner Account'}
              </Button>
            </form>
          )}

          {tab === 'offline-pin' && hasProvisionedOfflineDevice && (
            <form onSubmit={(e) => void handleOfflinePin(e)} className="space-y-4">
              <p className="text-xs text-stone-600">
                {isArabic
                  ? 'أدخل رمز Offline PIN المسجل مسبقاً لهذا الجهاز لفتح الصلاحيات المحلية.'
                  : 'Enter the pre-configured Offline PIN for this provisioned device.'}
              </p>
              <FieldWrapper label={isArabic ? 'رمز PIN المحلي (4–8 أرقام)' : 'Offline PIN (4-8 digits)'}>
                <TextInput
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4,8}"
                  required
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="••••"
                />
              </FieldWrapper>
              <Button type="submit" disabled={busy} className="w-full">
                {busy
                  ? isArabic
                    ? 'جاري التحقق...'
                    : 'Verifying...'
                  : isArabic
                    ? 'فتح الجلسة المحلية'
                    : 'Unlock Offline Session'}
              </Button>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}
