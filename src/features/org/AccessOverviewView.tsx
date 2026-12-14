import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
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
            <div className="rounded-xl border border-amber-100 bg-amber-50/50 p-3.5">
              <p className="text-xs text-stone-500">{isArabic ? 'المؤسسة' : 'Organization'}</p>
              <p className="mt-1 text-sm font-bold text-stone-900">
                {offlineEnvelope.organization_name}
              </p>
            </div>
            <div className="rounded-xl border border-amber-100 bg-amber-50/50 p-3.5">
              <p className="text-xs text-stone-500">{isArabic ? 'الفرع المهيأ' : 'Provisioned Branch'}</p>
              <p className="mt-1 text-sm font-bold text-stone-900">
                {offlineEnvelope.branch_name}
              </p>
            </div>
            <div className="rounded-xl border border-amber-100 bg-amber-50/50 p-3.5">
              <p className="text-xs text-stone-500">{isArabic ? 'الجهاز' : 'Device'}</p>
              <p className="mt-1 font-mono text-sm font-bold text-stone-900">
                {offlineEnvelope.device_code}
              </p>
            </div>
            <div className="rounded-xl border border-amber-100 bg-amber-50/50 p-3.5">
              <p className="text-xs text-stone-500">{isArabic ? 'الدور' : 'Role'}</p>
              <p className="mt-1 text-sm font-bold text-stone-900">
                {getRoleLabelAr(offlineEnvelope.role_code)}
              </p>
            </div>
          </div>

          <p className="mt-4 text-xs text-stone-600">
            {isArabic ? 'صلاحية العمل المنقطع حتى:' : 'Offline validity until:'}{' '}
            <span className="font-mono font-semibold text-stone-900">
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
      <Card
        title={isArabic ? 'نطاق الوصول والهوية (RBAC Overview)' : 'Identity & Access Scope'}
        subtitle={
          isArabic
            ? 'الصلاحيات ونطاق المخابز والفروع المطبّقة عبر PostgreSQL RLS وEdge Functions.'
            : 'Active role, tenant scope, and branch access enforced by PostgreSQL RLS.'
        }
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-amber-100 bg-amber-50/50 p-3.5">
            <p className="text-xs text-stone-500">{isArabic ? 'المستخدم' : 'Account'}</p>
            <p className="mt-1 text-sm font-bold text-stone-900">{access.profile.full_name}</p>
            <p className="mt-0.5 truncate font-mono text-xs text-stone-500">
              {access.profile.email ?? '—'}
            </p>
          </div>
          <div className="rounded-xl border border-amber-100 bg-amber-50/50 p-3.5">
            <p className="text-xs text-stone-500">{isArabic ? 'المؤسسة النشطة' : 'Organization'}</p>
            <p className="mt-1 text-sm font-bold text-stone-900">
              {access.activeOrganization.name}
            </p>
            <p className="mt-0.5 font-mono text-xs text-stone-500">
              {access.activeOrganization.code} · {APP_CONFIG.currency}
            </p>
          </div>
          <div className="rounded-xl border border-amber-100 bg-amber-50/50 p-3.5">
            <p className="text-xs text-stone-500">{isArabic ? 'الدور المعتمد' : 'Assigned Role'}</p>
            <p className="mt-1 text-sm font-bold text-amber-950">{access.roleLabelAr}</p>
            <p className="mt-0.5 font-mono text-xs text-stone-500">{access.primaryRoleCode}</p>
          </div>
          <div className="rounded-xl border border-amber-100 bg-amber-50/50 p-3.5">
            <p className="text-xs text-stone-500">{isArabic ? 'نطاق الفروع' : 'Branch Scope'}</p>
            <p className="mt-1 text-sm font-bold text-stone-900">
              {isArabic
                ? `${access.accessibleBakeries.length} مخبز · ${access.accessibleBranches.length} فرع`
                : `${access.accessibleBakeries.length} Bakeries · ${access.accessibleBranches.length} Branches`}
            </p>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title={isArabic ? 'المخابز والفروع المصرح بها' : 'Authorized Bakeries & Branches'}>
          {access.accessibleBranches.length === 0 ? (
            <p className="text-sm text-stone-500">
              {isArabic
                ? 'لا توجد فروع مضافة بعد ضمن نطاقك الحالي.'
                : 'No branches created within your scope yet.'}
            </p>
          ) : (
            <ul className="space-y-2.5 text-sm">
              {access.accessibleBranches.map((branch) => {
                const bakery = access.accessibleBakeries.find((b) => b.id === branch.bakery_id);
                return (
                  <li
                    key={branch.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-amber-100 bg-amber-50/30 px-3.5 py-2.5"
                  >
                    <div>
                      <p className="font-semibold text-stone-900">{branch.name}</p>
                      <p className="text-xs text-stone-500">
                        {bakery?.name ?? '—'} · <span className="font-mono">{branch.code}</span>
                      </p>
                    </div>
                    <Badge tone={branch.status === 'active' ? 'success' : 'warning'}>
                      {branch.status}
                    </Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card title={isArabic ? 'مصفوفة الصلاحيات الممنوحة' : 'Granted RBAC Permissions'}>
          <div className="flex flex-wrap gap-2">
            {access.permissions.map((perm) => (
              <code
                key={perm}
                className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-950"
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
