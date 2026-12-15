import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { FieldWrapper, SelectInput, TextInput } from '../../components/ui/Field';
import { useAuth } from '../../services/auth/useAuth';
import {
  createStaffUserViaEdge,
  fetchOrganizationBundle,
  listOrgMembers,
  listRoles,
  setOrganizationMembershipStatus,
  transferEmployeeBranch,
} from '../../services/org/orgService';
import type { RoleCode } from '../../types/auth';
import type { AppLocale } from '../../types/common';
import type { BakeryRow, BranchRow, OrgMemberSummary, RoleRow } from '../../types/org';

interface UsersRbacViewProps {
  locale: AppLocale;
}

type StaffRoleCode = Exclude<RoleCode, 'organization_owner'>;

export function UsersRbacView({ locale }: UsersRbacViewProps) {
  const { access, hasPermission } = useAuth();
  const isArabic = locale === 'ar';
  const orgId = access?.activeOrganization?.id ?? '';
  const canManageUsers = hasPermission('user:manage');

  const [members, setMembers] = useState<OrgMemberSummary[]>([]);
  const [bakeries, setBakeries] = useState<BakeryRow[]>([]);
  const [branches, setBranches] = useState<BranchRow[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  // Create staff form
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [roleCode, setRoleCode] = useState<StaffRoleCode>('cashier');
  const [selectedBakeryIds, setSelectedBakeryIds] = useState<string[]>([]);
  const [selectedBranchIds, setSelectedBranchIds] = useState<string[]>([]);

  // Transfer employee form
  const [transferUserId, setTransferUserId] = useState('');
  const [fromBranchId, setFromBranchId] = useState('');
  const [toBranchId, setToBranchId] = useState('');
  const [transferRoleId, setTransferRoleId] = useState('');

  const loadData = useCallback(async () => {
    if (!orgId) return;
    try {
      const [bundle, memberRows, roleRows] = await Promise.all([
        fetchOrganizationBundle(orgId),
        listOrgMembers(orgId),
        listRoles(),
      ]);
      setBakeries(bundle.bakeries);
      setBranches(bundle.branches);
      setMembers(memberRows);
      setRoles(roleRows);
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'تعذر تحميل قائمة الموظفين.',
      });
    } finally {
      setLoading(false);
    }
  }, [orgId]);

  useEffect(() => {
    let active = true;
    if (!orgId) return () => { active = false; };
    void Promise.all([
      fetchOrganizationBundle(orgId),
      listOrgMembers(orgId),
      listRoles(),
    ])
      .then(([bundle, memberRows, roleRows]) => {
        if (!active) return;
        setBakeries(bundle.bakeries);
        setBranches(bundle.branches);
        setMembers(memberRows);
        setRoles(roleRows);
      })
      .catch((err) => {
        if (!active) return;
        setFeedback({
          tone: 'error',
          text: err instanceof Error ? err.message : 'تعذر تحميل قائمة الموظفين.',
        });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [orgId]);

  const toggleId = (list: string[], id: string): string[] =>
    list.includes(id) ? list.filter((item) => item !== id) : [...list, id];

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    if (roleCode === 'bakery_manager' && selectedBakeryIds.length === 0) {
      setFeedback({
        tone: 'error',
        text: isArabic
          ? bakeries.length === 0
            ? 'لا توجد مخابز في المؤسسة بعد؛ أنشئ مخبزاً أولاً من شاشة المخابز والفروع.'
            : 'يرجى تحديد مخبز واحد على الأقل لمدير المخبز.'
          : bakeries.length === 0
            ? 'Create at least one bakery before adding a Bakery Manager.'
            : 'Select at least one bakery for the Bakery Manager.',
      });
      return;
    }
    if (roleCode !== 'bakery_manager' && selectedBranchIds.length === 0) {
      setFeedback({
        tone: 'error',
        text: isArabic
          ? branches.length === 0
            ? 'لا توجد فروع في المؤسسة بعد؛ أنشئ مخبزاً وفرعاً أولاً من شاشة المخابز والفروع.'
            : 'يرجى تحديد فرع واحد على الأقل لمدير الفرع أو البنكجي.'
          : branches.length === 0
            ? 'Create at least one bakery and branch before adding a Branch Manager or Cashier.'
            : 'Select at least one branch for this staff role.',
      });
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      const created = await createStaffUserViaEdge({
        organization_id: orgId,
        full_name: fullName,
        email,
        phone: phone || undefined,
        password,
        role_code: roleCode,
        bakery_ids: roleCode === 'bakery_manager' ? selectedBakeryIds : undefined,
        branch_ids: roleCode !== 'bakery_manager' ? selectedBranchIds : undefined,
      });
      setFullName('');
      setEmail('');
      setPhone('');
      setPassword('');
      setSelectedBakeryIds([]);
      setSelectedBranchIds([]);
      await loadData();
      setFeedback({
        tone: 'success',
        text: isArabic
          ? `تم إنشاء حساب ${created.full_name} (${created.email}) عبر Edge Function بنجاح.`
          : `Created staff account ${created.email}.`,
      });
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'خطأ' });
    } finally {
      setBusy(false);
    }
  };

  const handleTransferEmployee = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId || !transferUserId || !fromBranchId || !toBranchId || !transferRoleId) return;
    setBusy(true);
    setFeedback(null);
    try {
      await transferEmployeeBranch({
        organization_id: orgId,
        user_id: transferUserId,
        from_branch_id: fromBranchId,
        to_branch_id: toBranchId,
        role_id: transferRoleId,
      });
      setTransferUserId('');
      setFromBranchId('');
      setToBranchId('');
      await loadData();
      setFeedback({
        tone: 'success',
        text: isArabic
          ? 'تم نقل الموظف إلى الفرع الجديد مع الاحتفاظ بسجل عضويته التاريخي.'
          : 'Employee transferred cleanly.',
      });
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'خطأ' });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleMemberStatus = async (m: OrgMemberSummary) => {
    const nextStatus = m.orgMembership.status === 'active' ? 'suspended' : 'active';
    setFeedback(null);
    try {
      await setOrganizationMembershipStatus(m.orgMembership.id, nextStatus);
      await loadData();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'خطأ' });
    }
  };

  const branchName = (branchId: string) => branches.find((b) => b.id === branchId)?.name ?? branchId;
  const bakeryName = (bakeryId: string) => bakeries.find((b) => b.id === bakeryId)?.name ?? bakeryId;

  const branchAssignableMembers = members.filter((m) =>
    m.branchMemberships.some((bm) => bm.status === 'active'),
  );
  const selectedTransferMember = branchAssignableMembers.find(
    (m) => m.profile.id === transferUserId,
  );
  const transferRoles = roles.filter((r) => r.code === 'branch_manager' || r.code === 'cashier');

  const missingScopeOptions =
    (roleCode === 'bakery_manager' && bakeries.length === 0) ||
    (roleCode !== 'bakery_manager' && branches.length === 0);

  return (
    <div className="space-y-6">
      {feedback && (
        <AlertBanner tone={feedback.tone === 'success' ? 'success' : 'error'}>
          {feedback.text}
        </AlertBanner>
      )}

      {canManageUsers && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card
            title={isArabic ? 'إنشاء حساب موظف (Edge Function)' : 'Create Staff Account'}
            subtitle={
              isArabic
                ? 'ينفذ الإنشاء حصراً عبر دالة admin-create-user المحمية بالخادم دون تعريض أي مفتاح سري.'
                : 'Executed server-side via admin-create-user Edge Function.'
            }
          >
            <form onSubmit={(e) => void handleCreateUser(e)} className="space-y-3.5">
              <div className="grid gap-3 sm:grid-cols-2">
                <FieldWrapper label={isArabic ? 'الاسم الكامل' : 'Full Name'}>
                  <TextInput
                    required
                    minLength={2}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </FieldWrapper>
                <FieldWrapper label={isArabic ? 'الدور الوظيفي' : 'Role'}>
                  <SelectInput
                    value={roleCode}
                    onChange={(e) => setRoleCode(e.target.value as StaffRoleCode)}
                  >
                    <option value="bakery_manager">
                      {isArabic ? 'مدير مخبز (كافة فروع المخبز)' : 'Bakery Manager'}
                    </option>
                    <option value="branch_manager">
                      {isArabic ? 'مدير فرع' : 'Branch Manager'}
                    </option>
                    <option value="cashier">{isArabic ? 'بنكجي (نقطة بيع)' : 'Cashier'}</option>
                  </SelectInput>
                </FieldWrapper>
                <FieldWrapper label={isArabic ? 'البريد الإلكتروني' : 'Email'}>
                  <TextInput
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    dir="ltr"
                  />
                </FieldWrapper>
                <FieldWrapper label={isArabic ? 'رقم الهاتف' : 'Phone'}>
                  <TextInput value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" />
                </FieldWrapper>
              </div>

              <FieldWrapper label={isArabic ? 'كلمة مرور مبدئية (8 أحرف فأكثر)' : 'Password (min 8 chars)'}>
                <TextInput
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </FieldWrapper>

              {roleCode === 'bakery_manager' ? (
                <div className="space-y-2 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-3 text-xs">
                  <p className="font-semibold text-[var(--bm-fg)]">
                    {isArabic ? 'تفويض المخابز:' : 'Delegate Bakeries:'}
                  </p>
                  {bakeries.length === 0 ? (
                    <AlertBanner tone="warning">
                      {isArabic
                        ? 'لا توجد مخابز مسجلة حالياً. انتقل إلى «المخابز والفروع» وأنشئ مخبزاً أولاً قبل إضافة مدير مخبز.'
                        : 'No bakeries found. Create a bakery in Bakeries & Branches first.'}
                    </AlertBanner>
                  ) : (
                    <div className="flex flex-wrap gap-3">
                      {bakeries.map((b) => (
                        <label
                          key={b.id}
                          className="flex cursor-pointer items-center gap-1.5 text-[var(--bm-fg)]"
                        >
                          <input
                            type="checkbox"
                            checked={selectedBakeryIds.includes(b.id)}
                            onChange={() =>
                              setSelectedBakeryIds((prev) => toggleId(prev, b.id))
                            }
                            className="h-4 w-4 rounded accent-[var(--bm-accent)]"
                          />
                          <span>{b.name}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-3 text-xs">
                  <p className="font-semibold text-[var(--bm-fg)]">
                    {isArabic ? 'تعيين الفروع:' : 'Assign Branches:'}
                  </p>
                  {branches.length === 0 ? (
                    <AlertBanner tone="warning">
                      {isArabic
                        ? 'لا توجد فروع مسجلة حالياً. انتقل إلى «المخابز والفروع» وأنشئ مخبزاً وفرعاً أولاً قبل إضافة مدير فرع أو بنكجي.'
                        : 'No branches found. Create a bakery and branch in Bakeries & Branches first.'}
                    </AlertBanner>
                  ) : (
                    <div className="flex flex-wrap gap-3">
                      {branches.map((br) => (
                        <label
                          key={br.id}
                          className="flex cursor-pointer items-center gap-1.5 text-[var(--bm-fg)]"
                        >
                          <input
                            type="checkbox"
                            checked={selectedBranchIds.includes(br.id)}
                            onChange={() =>
                              setSelectedBranchIds((prev) => toggleId(prev, br.id))
                            }
                            className="h-4 w-4 rounded accent-[var(--bm-accent)]"
                          />
                          <span>{br.name}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <Button type="submit" disabled={busy || loading || missingScopeOptions}>
                {busy
                  ? isArabic
                    ? 'جاري الإنشاء...'
                    : 'Creating...'
                  : isArabic
                    ? 'إنشاء الحساب وتعيين الصلاحيات'
                    : 'Create Staff User'}
              </Button>
            </form>
          </Card>

          <Card
            title={isArabic ? 'نقل موظف بين الفروع' : 'Transfer Employee Between Branches'}
            subtitle={
              isArabic
                ? 'ينقل الموظف عبر rpc_transfer_employee مع إغلاق العضوية السابقة بتاريخ انتهاء وحفظ التاريخ.'
                : 'Uses rpc_transfer_employee preserving historical memberships.'
            }
          >
            <form onSubmit={(e) => void handleTransferEmployee(e)} className="space-y-3.5">
              <FieldWrapper label={isArabic ? 'الموظف' : 'Employee'}>
                <SelectInput
                  required
                  value={transferUserId}
                  onChange={(e) => {
                    const uid = e.target.value;
                    setTransferUserId(uid);
                    const member = branchAssignableMembers.find((m) => m.profile.id === uid);
                    const activeBm = member?.branchMemberships.find((bm) => bm.status === 'active');
                    setFromBranchId(activeBm?.branch_id ?? '');
                    setTransferRoleId(activeBm?.role_id ?? transferRoles[0]?.id ?? '');
                  }}
                >
                  <option value="">{isArabic ? '-- اختر موظفاً --' : '-- Select --'}</option>
                  {branchAssignableMembers.map((m) => (
                    <option key={m.profile.id} value={m.profile.id}>
                      {m.profile.full_name} ({m.role.name_ar})
                    </option>
                  ))}
                </SelectInput>
              </FieldWrapper>

              <FieldWrapper label={isArabic ? 'من الفرع الحالي' : 'From Branch'}>
                <SelectInput
                  required
                  value={fromBranchId}
                  onChange={(e) => setFromBranchId(e.target.value)}
                >
                  <option value="">{isArabic ? '-- اختر --' : '-- Select --'}</option>
                  {(selectedTransferMember?.branchMemberships ?? [])
                    .filter((bm) => bm.status === 'active')
                    .map((bm) => (
                      <option key={bm.id} value={bm.branch_id}>
                        {branchName(bm.branch_id)}
                      </option>
                    ))}
                </SelectInput>
              </FieldWrapper>

              <FieldWrapper label={isArabic ? 'إلى الفرع الجديد' : 'To Branch'}>
                <SelectInput
                  required
                  value={toBranchId}
                  onChange={(e) => setToBranchId(e.target.value)}
                >
                  <option value="">{isArabic ? '-- اختر الوجهة --' : '-- Select --'}</option>
                  {branches
                    .filter((b) => b.id !== fromBranchId)
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                </SelectInput>
              </FieldWrapper>

              <FieldWrapper label={isArabic ? 'الدور في الفرع الجديد' : 'New Role'}>
                <SelectInput
                  required
                  value={transferRoleId}
                  onChange={(e) => setTransferRoleId(e.target.value)}
                >
                  {transferRoles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name_ar}
                    </option>
                  ))}
                </SelectInput>
              </FieldWrapper>

              <Button type="submit" disabled={busy || !transferUserId || !toBranchId}>
                {isArabic ? 'تنفيذ النقل' : 'Execute Transfer'}
              </Button>
            </form>
          </Card>
        </div>
      )}

      <Card
        title={isArabic ? 'دليل المستخدمين والعضويات' : 'Staff & Role Directory'}
        subtitle={loading ? (isArabic ? 'جاري التحميل...' : 'Loading...') : undefined}
        noPadding
      >
        <div className="divide-y divide-[var(--bm-border-subtle)]">
          {members.map((m) => (
            <div
              key={m.orgMembership.id}
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm transition-colors hover:bg-[var(--bm-surface-subtle)]"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold text-[var(--bm-fg)]">{m.profile.full_name}</p>
                  <Badge tone={m.orgMembership.status === 'active' ? 'success' : 'danger'} dot>
                    {m.role.name_ar} · {m.orgMembership.status}
                  </Badge>
                </div>
                <p className="mt-0.5 font-mono text-xs text-[var(--bm-fg-muted)]">
                  {m.profile.email ?? '—'} · {m.profile.phone ?? '—'}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs">
                  {m.bakeryMemberships
                    .filter((bm) => bm.status === 'active')
                    .map((bm) => (
                      <Badge key={bm.id} tone="warning">
                        {isArabic ? 'مخبز:' : 'Bakery:'} {bakeryName(bm.bakery_id)}
                      </Badge>
                    ))}
                  {m.branchMemberships
                    .filter((bm) => bm.status === 'active')
                    .map((bm) => (
                      <Badge key={bm.id} tone="neutral">
                        {isArabic ? 'فرع:' : 'Branch:'} {branchName(bm.branch_id)}
                      </Badge>
                    ))}
                </div>
              </div>

              {canManageUsers && m.role.code !== 'organization_owner' && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleToggleMemberStatus(m)}
                >
                  {m.orgMembership.status === 'active'
                    ? isArabic
                      ? 'إيقاف العضوية'
                      : 'Suspend'
                    : isArabic
                      ? 'إعادة التفعيل'
                      : 'Activate'}
                </Button>
              )}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
