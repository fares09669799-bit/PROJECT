import { useState, type FormEvent } from 'react';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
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
    <div className="flex min-h-dvh items-start justify-center bg-[var(--bm-bg)] px-4 py-6 sm:items-center sm:p-6">
      <div className="w-full max-w-lg space-y-4">
        <Card
          title={isArabic ? 'تأسيس المؤسسة (Organization Onboarding)' : 'Create Organization'}
          subtitle={
            isArabic
              ? `مرحباً ${access?.profile.full_name ?? user?.email ?? ''} — لا توجد عضوية مؤسسة نشطة لهذا الحساب حتى الآن.`
              : `Welcome ${access?.profile.full_name ?? user?.email ?? ''} — no active organization membership yet.`
          }
        >
          {error && (
            <AlertBanner tone="error" className="mb-4">
              {error}
            </AlertBanner>
          )}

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
                placeholder={isArabic ? 'مجموعة مخابز النيل…' : 'Organization Name…'}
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
                placeholder="NILE-BG…"
              />
            </FieldWrapper>

            <div className="flex flex-col gap-2 sm:flex-row">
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
        </Card>
      </div>
    </div>
  );
}
