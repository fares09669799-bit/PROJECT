import { Building2, KeyRound, ShieldCheck, Store, User } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { KpiCard } from '../../components/ui/KpiCard';
import { APP_CONFIG } from '../../config/app.config';
import { useAuth } from '../../services/auth/useAuth';
import { getRoleLabelAr } from '../../services/auth/rbacService';
import type { AppLocale } from '../../types/common';
import { formatKhartoumDateTime } from '../../utils/datetime';

interface AccessOverviewViewProps {
  locale: AppLocale;
}

export function AccessOverviewView({ locale }: AccessOverviewViewProps) {
  const { status, access, offlineEnvelope } = useAuth();
  const isArabic = locale === 'ar';

  if (status === 'offline_unlocked' && offlineEnvelope) {
    return (
      <div className="space-y-6">
        <Card
          title={isArabic ? 'جلسة محلية مفعّلة (Offline PIN)' : 'Offline Provisioned Session'}
          subtitle={
            isArabic
              ? 'يعمل الجهاز حالياً بالبيانات المرجعية المخزنة في IndexedDB حتى عودة الاتصال.'
              : 'Operating on cached IndexedDB bootstrap data until online.'
          }
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-3.5">
              <p className="text-xs text-[var(--bm-fg-muted)]">{isArabic ? 'المؤسسة' : 'Organization'}</p>
              <p className="mt-1 text-sm font-semibold text-[var(--bm-fg)]">
                {offlineEnvelope.organization_name}
              </p>
            </div>
            <div className="rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-3.5">
              <p className="text-xs text-[var(--bm-fg-muted)]">{isArabic ? 'الفرع المهيأ' : 'Provisioned Branch'}</p>
              <p className="mt-1 text-sm font-semibold text-[var(--bm-fg)]">
                {offlineEnvelope.branch_name}
              </p>
            </div>
            <div className="rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-3.5">
              <p className="text-xs text-[var(--bm-fg-muted)]">{isArabic ? 'الجهاز' : 'Device'}</p>
              <p className="mt-1 font-mono text-sm font-semibold text-[var(--bm-fg)]">
                {offlineEnvelope.device_code}
              </p>
            </div>
            <div className="rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-3.5">
              <p className="text-xs text-[var(--bm-fg-muted)]">{isArabic ? 'الدور' : 'Role'}</p>
              <p className="mt-1 text-sm font-semibold text-[var(--bm-accent-text)]">
                {getRoleLabelAr(offlineEnvelope.role_code)}
              </p>
            </div>
          </div>

          <p className="mt-4 text-xs text-[var(--bm-fg-muted)]">
            {isArabic ? 'صلاحية العمل المنقطع حتى:' : 'Offline validity until:'}{' '}
            <span className="font-mono font-semibold text-[var(--bm-fg)]">
              {formatKhartoumDateTime(offlineEnvelope.offline_expires_at, locale)}
            </span>
          </p>
        </Card>
      </div>
    );
  }

  if (!access || !access.activeOrganization) {
    return null;
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label={isArabic ? 'المستخدم' : 'Account'}
          value={access.profile.full_name}
          hint={access.profile.email ?? '—'}
          icon={<User className="h-4 w-4" />}
          tone="neutral"
        />
        <KpiCard
          label={isArabic ? 'المؤسسة النشطة' : 'Organization'}
          value={access.activeOrganization.name}
          hint={`${access.activeOrganization.code} · ${APP_CONFIG.currency}`}
          icon={<Building2 className="h-4 w-4" />}
          tone="neutral"
        />
        <KpiCard
          label={isArabic ? 'الدور المعتمد' : 'Assigned Role'}
          value={access.roleLabelAr}
          hint={access.primaryRoleCode ?? '—'}
          icon={<ShieldCheck className="h-4 w-4" />}
          tone="accent"
          highlight
        />
        <KpiCard
          label={isArabic ? 'نطاق الفروع' : 'Branch Scope'}
          value={
            isArabic
              ? `${access.accessibleBakeries.length} مخبز · ${access.accessibleBranches.length} فرع`
              : `${access.accessibleBakeries.length} Bakeries · ${access.accessibleBranches.length} Branches`
          }
          hint={
            isArabic
              ? 'مطبّق عبر سياسات PostgreSQL RLS'
              : 'Enforced via PostgreSQL RLS'
          }
          icon={<Store className="h-4 w-4" />}
          tone="neutral"
        />
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card
          title={isArabic ? 'المخابز والفروع المصرح بها' : 'Authorized Bakeries & Branches'}
          noPadding
        >
          {access.accessibleBranches.length === 0 ? (
            <p className="p-5 text-xs text-[var(--bm-fg-muted)]">
              {isArabic
                ? 'لا توجد فروع مضافة بعد ضمن نطاقك الحالي.'
                : 'No branches created within your scope yet.'}
            </p>
          ) : (
            <ul className="divide-y divide-[var(--bm-border-subtle)] text-sm">
              {access.accessibleBranches.map((branch) => {
                const bakery = access.accessibleBakeries.find((b) => b.id === branch.bakery_id);
                return (
                  <li
                    key={branch.id}
                    className="flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-[var(--bm-surface-subtle)]"
                  >
                    <div>
                      <p className="font-semibold text-[var(--bm-fg)]">{branch.name}</p>
                      <p className="mt-0.5 text-xs text-[var(--bm-fg-muted)]">
                        {bakery?.name ?? '—'} · <span className="font-mono">{branch.code}</span>
                      </p>
                    </div>
                    <Badge tone={branch.status === 'active' ? 'success' : 'warning'} dot>
                      {branch.status}
                    </Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card
          title={isArabic ? 'مصفوفة الصلاحيات الممنوحة' : 'Granted RBAC Permissions'}
          subtitle={
            isArabic
              ? `${access.permissions.length} صلاحية فعالة في الجلسة الحالية`
              : `${access.permissions.length} active session permissions`
          }
          actions={<KeyRound className="h-4 w-4 text-[var(--bm-fg-subtle)]" />}
        >
          <div className="flex flex-wrap gap-1.5">
            {access.permissions.map((perm) => (
              <code
                key={perm}
                className="rounded-md border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] px-2 py-1 font-mono text-[11px] font-medium text-[var(--bm-fg)]"
              >
                {perm}
              </code>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
