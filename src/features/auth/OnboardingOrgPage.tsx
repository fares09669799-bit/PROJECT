import { useState, type FormEvent } from 'react';
import authHeroImg from '../../assets/images/auth_bakery_hero_1797324105454.jpg';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { Button } from '../../components/ui/Button';
import { FieldWrapper, TextInput } from '../../components/ui/Field';
import { useAuth } from '../../services/auth/useAuth';
import { createOrganizationBootstrap } from '../../services/org/orgService';
import type { AppLocale } from '../../types/common';

interface OnboardingOrgPageProps {
  locale: AppLocale;
}

export function OnboardingOrgPage({ locale }: OnboardingOrgPageProps) {
  const { user, access, refreshAccessContext, signOut } = useAuth();
  const isArabic = locale === 'ar';
  const [orgName, setOrgName] = useState('');
  const [orgCode, setOrgCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const orgId = await createOrganizationBootstrap(orgName, orgCode);
      await refreshAccessContext(orgId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تأسيس المؤسسة.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-dvh bg-[var(--bm-surface)] text-[var(--bm-fg)] lg:grid-cols-12">
      <aside className="hidden bg-[var(--bm-surface)] p-4 lg:col-span-5 lg:flex">
        <div className="relative flex h-full w-full flex-col justify-between overflow-hidden rounded-[22px] bg-[#0B3B36] text-[#FFFDF9]">
          <img
            src={authHeroImg}
            alt="BakeManager"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover object-center opacity-90 brightness-[1.03] saturate-[1.06]"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#062420]/94 via-[#0B3B36]/45 to-[#0B3B36]/25"
          />
          <div className="relative z-10 flex items-center gap-3 px-8 pt-8">
            <img
              src="/icons/icon.svg"
              alt="BakeManager"
              width={38}
              height={38}
              className="h-9.5 w-9.5 rounded-xl border border-white/20"
            />
            <span translate="no" className="font-display text-base font-bold text-white">
              BakeManager
            </span>
          </div>
          <div className="relative z-10 space-y-3 px-8 pb-9">
            <h1 className="font-display bm-heading-balance text-2xl font-bold leading-snug text-white">
              {isArabic
                ? 'أسّس مؤسستك وابدأ إدارة فروعك فوراً.'
                : 'Initialize your organization and launch branch operations.'}
            </h1>
            <p className="text-xs leading-relaxed text-white/80">
              {isArabic
                ? 'سيتم تهيئة العملة SDG وتوقيت Africa/Khartoum وعزل البيانات المحاسبي تلقائياً.'
                : 'Currency (SDG), Africa/Khartoum timezone, and tenant isolation are provisioned automatically.'}
            </p>
          </div>
        </div>
      </aside>

      <section className="flex min-h-dvh items-center justify-center bg-[var(--bm-surface)] px-5 py-8 sm:px-10 lg:col-span-7">
        <div className="w-full max-w-md space-y-6">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-[var(--bm-accent-text)]">
              {isArabic ? 'خطوة التأسيس الأولى' : 'Organization Onboarding'}
            </p>
            <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--bm-fg)]">
              {isArabic ? 'تأسيس المؤسسة' : 'Create Organization'}
            </h2>
            <p className="text-xs leading-relaxed text-[var(--bm-fg-muted)]">
              {isArabic
                ? `مرحباً ${access?.profile.full_name ?? user?.email ?? ''} — لا توجد عضوية مؤسسة نشطة لهذا الحساب حتى الآن.`
                : `Welcome ${access?.profile.full_name ?? user?.email ?? ''} — no active organization membership yet.`}
            </p>
          </div>

          {error && <AlertBanner tone="error">{error}</AlertBanner>}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <FieldWrapper
              label={isArabic ? 'اسم المؤسسة / مجموعة المخابز' : 'Organization Name'}
              hint={isArabic ? 'مثال: مجموعة مخابز النيل' : 'Example: Nile Bakeries Group'}
            >
              <TextInput
                required
                name="orgName"
                minLength={2}
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                placeholder={isArabic ? 'مجموعة مخابز النيل' : 'Organization Name'}
              />
            </FieldWrapper>

            <FieldWrapper
              label={isArabic ? 'الرمز الفريد للمؤسسة (Code)' : 'Unique Organization Code'}
              hint={
                isArabic
                  ? 'حروف إنجليزية وأرقام فقط (مثال: NILE-BG) — سيتم ضبط العملة SDG والتوقيت Africa/Khartoum تلقائياً.'
                  : 'ASCII code (e.g. NILE-BG). Currency defaults to SDG and timezone to Africa/Khartoum.'
              }
            >
              <TextInput
                required
                name="orgCode"
                spellCheck={false}
                dir="ltr"
                className={isArabic ? 'text-end' : 'text-start'}
                minLength={2}
                value={orgCode}
                onChange={(e) => setOrgCode(e.target.value.toUpperCase())}
                placeholder="NILE-BG"
              />
            </FieldWrapper>

            <div className="flex flex-col gap-2 pt-2 sm:flex-row">
              <Button type="submit" size="lg" disabled={busy} className="w-full sm:flex-1">
                {busy
                  ? isArabic
                    ? 'جاري التأسيس…'
                    : 'Creating…'
                  : isArabic
                    ? 'تأسيس المؤسسة والبدء كمالك'
                    : 'Create Organization as Owner'}
              </Button>
              <Button variant="ghost" onClick={() => void signOut()}>
                {isArabic ? 'تسجيل الخروج' : 'Sign Out'}
              </Button>
            </div>
          </form>
        </div>
      </section>
    </div>
  );
}
