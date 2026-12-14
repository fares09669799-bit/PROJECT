import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { FieldWrapper, SelectInput, TextInput } from '../../components/ui/Field';
import { useAuth } from '../../services/auth/useAuth';
import {
  createBakery,
  createBranch,
  fetchOrganizationBundle,
  updateBakery,
  updateBranch,
  updateOrganizationSettings,
  upsertBranchSettings,
} from '../../services/org/orgService';
import type { AppLocale } from '../../types/common';
import type {
  BakeryRow,
  BranchRow,
  BranchSettingsRow,
  OrganizationSettingsRow,
} from '../../types/org';

interface BakeriesBranchesViewProps {
  locale: AppLocale;
}

export function BakeriesBranchesView({ locale }: BakeriesBranchesViewProps) {
  const { access, hasPermission, refreshAccessContext } = useAuth();
  const isArabic = locale === 'ar';
  const orgId = access?.activeOrganization?.id ?? '';
  const canManageOrg = hasPermission('org:manage');

  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<OrganizationSettingsRow | null>(null);
  const [bakeries, setBakeries] = useState<BakeryRow[]>([]);
  const [branches, setBranches] = useState<BranchRow[]>([]);
  const [branchSettingsMap, setBranchSettingsMap] = useState<Record<string, BranchSettingsRow>>({});
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  // Bakery form state
  const [bakeryName, setBakeryName] = useState('');
  const [bakeryCode, setBakeryCode] = useState('');
  const [bakeryAddress, setBakeryAddress] = useState('');
  const [bakeryPhone, setBakeryPhone] = useState('');

  // Branch form state
  const [branchBakeryId, setBranchBakeryId] = useState('');
  const [branchName, setBranchName] = useState('');
  const [branchCode, setBranchCode] = useState('');
  const [branchManagerName, setBranchManagerName] = useState('');
  const [branchAddress, setBranchAddress] = useState('');
  const [branchPhone, setBranchPhone] = useState('');
  const [busy, setBusy] = useState(false);

  const applyBundle = useCallback(
    (bundle: Awaited<ReturnType<typeof fetchOrganizationBundle>>) => {
      setSettings(bundle.settings);
      setBakeries(bundle.bakeries);
      setBranches(bundle.branches);
      const map: Record<string, BranchSettingsRow> = {};
      for (const row of bundle.branchSettings) {
        map[row.branch_id] = row;
      }
      setBranchSettingsMap(map);
      const firstBakery = bundle.bakeries[0];
      if (firstBakery) {
        setBranchBakeryId((prev) => prev || firstBakery.id);
      }
    },
    [],
  );

  const loadData = useCallback(async () => {
    if (!orgId) return;
    try {
      const bundle = await fetchOrganizationBundle(orgId);
      applyBundle(bundle);
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'تعذر تحميل المخابز والفروع.',
      });
    } finally {
      setLoading(false);
    }
  }, [applyBundle, orgId]);

  useEffect(() => {
    let active = true;
    if (!orgId) return () => { active = false; };
    void fetchOrganizationBundle(orgId)
      .then((bundle) => {
        if (active) applyBundle(bundle);
      })
      .catch((err) => {
        if (!active) return;
        setFeedback({
          tone: 'error',
          text: err instanceof Error ? err.message : 'تعذر تحميل المخابز والفروع.',
        });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applyBundle, orgId]);

  const handleCreateBakery = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setBusy(true);
    setFeedback(null);
    try {
      const created = await createBakery({
        organization_id: orgId,
        name: bakeryName,
        code: bakeryCode,
        address: bakeryAddress,
        phone: bakeryPhone,
      });
      setBakeryName('');
      setBakeryCode('');
      setBakeryAddress('');
      setBakeryPhone('');
      setBranchBakeryId(created.id);
      await Promise.all([loadData(), refreshAccessContext()]);
      setFeedback({ tone: 'success', text: isArabic ? 'تمت إضافة المخبز بنجاح.' : 'Bakery created.' });
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'خطأ' });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateBranch = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId || !branchBakeryId) return;
    setBusy(true);
    setFeedback(null);
    try {
      await createBranch({
        organization_id: orgId,
        bakery_id: branchBakeryId,
        name: branchName,
        code: branchCode,
        address: branchAddress,
        manager_name: branchManagerName,
        phone: branchPhone,
      });
      setBranchName('');
      setBranchCode('');
      setBranchManagerName('');
      setBranchAddress('');
      setBranchPhone('');
      await Promise.all([loadData(), refreshAccessContext()]);
      setFeedback({ tone: 'success', text: isArabic ? 'تمت إضافة الفرع بنجاح.' : 'Branch created.' });
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'خطأ' });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleBakeryStatus = async (bakery: BakeryRow) => {
    const nextStatus = bakery.status === 'active' ? 'inactive' : 'active';
    setFeedback(null);
    try {
      await updateBakery(bakery.id, { status: nextStatus });
      await Promise.all([loadData(), refreshAccessContext()]);
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'خطأ' });
    }
  };

  const handleChangeBranchStatus = async (
    branch: BranchRow,
    status: 'active' | 'suspended' | 'closed',
  ) => {
    setFeedback(null);
    try {
      await updateBranch(branch.id, { status });
      await Promise.all([loadData(), refreshAccessContext()]);
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'خطأ' });
    }
  };

  const handleSaveOrgSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId || !settings) return;
    setBusy(true);
    setFeedback(null);
    try {
      const updated = await updateOrganizationSettings(orgId, {
        cash_variance_approval_threshold: settings.cash_variance_approval_threshold,
        offline_max_hours: settings.offline_max_hours,
        branch_offline_threshold_minutes: settings.branch_offline_threshold_minutes,
        price_offline_grace_hours: settings.price_offline_grace_hours,
        receipt_footer_text: settings.receipt_footer_text,
        allow_negative_inventory: settings.allow_negative_inventory,
        require_approval_for_price_change: settings.require_approval_for_price_change,
      });
      setSettings(updated);
      setFeedback({ tone: 'success', text: isArabic ? 'تم حفظ إعدادات المؤسسة.' : 'Settings saved.' });
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'خطأ' });
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateBranchSetting = async (
    branchId: string,
    patch: Partial<BranchSettingsRow>,
  ) => {
    if (!orgId) return;
    try {
      const saved = await upsertBranchSettings(orgId, branchId, patch);
      setBranchSettingsMap((prev) => ({ ...prev, [branchId]: saved }));
      setFeedback({ tone: 'success', text: isArabic ? 'تم تحديث إعدادات البيع للفرع.' : 'Branch settings saved.' });
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'خطأ' });
    }
  };

  const scopedBranchIds = new Set((access?.accessibleBranches ?? []).map((b) => b.id));
  const scopedBranches = canManageOrg
    ? branches
    : branches.filter((br) => scopedBranchIds.has(br.id));

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.tone === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {canManageOrg && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title={isArabic ? 'إضافة مخبز جديد' : 'Add Bakery'}>
            <form onSubmit={(e) => void handleCreateBakery(e)} className="grid gap-3 sm:grid-cols-2">
              <FieldWrapper label={isArabic ? 'اسم المخبز' : 'Bakery Name'}>
                <TextInput
                  required
                  value={bakeryName}
                  onChange={(e) => setBakeryName(e.target.value)}
                  placeholder={isArabic ? 'مخبز النيل المركزي' : 'Central Bakery'}
                />
              </FieldWrapper>
              <FieldWrapper label={isArabic ? 'الرمز الفريد' : 'Code'}>
                <TextInput
                  required
                  value={bakeryCode}
                  onChange={(e) => setBakeryCode(e.target.value.toUpperCase())}
                  placeholder="BK-01"
                />
              </FieldWrapper>
              <FieldWrapper label={isArabic ? 'العنوان' : 'Address'}>
                <TextInput value={bakeryAddress} onChange={(e) => setBakeryAddress(e.target.value)} />
              </FieldWrapper>
              <FieldWrapper label={isArabic ? 'رقم التواصل' : 'Phone'}>
                <TextInput value={bakeryPhone} onChange={(e) => setBakeryPhone(e.target.value)} />
              </FieldWrapper>
              <div className="sm:col-span-2">
                <Button type="submit" disabled={busy}>
                  {isArabic ? 'حفظ المخبز' : 'Create Bakery'}
                </Button>
              </div>
            </form>
          </Card>

          <Card title={isArabic ? 'إضافة فرع جديد' : 'Add Branch'}>
            <form onSubmit={(e) => void handleCreateBranch(e)} className="grid gap-3 sm:grid-cols-2">
              <FieldWrapper label={isArabic ? 'المخبز التابع له' : 'Parent Bakery'}>
                <SelectInput
                  required
                  value={branchBakeryId}
                  onChange={(e) => setBranchBakeryId(e.target.value)}
                >
                  <option value="">{isArabic ? '-- اختر المخبز --' : '-- Select --'}</option>
                  {bakeries.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </SelectInput>
              </FieldWrapper>
              <FieldWrapper label={isArabic ? 'اسم الفرع' : 'Branch Name'}>
                <TextInput
                  required
                  value={branchName}
                  onChange={(e) => setBranchName(e.target.value)}
                  placeholder={isArabic ? 'فرع الرياض' : 'Riyadh Branch'}
                />
              </FieldWrapper>
              <FieldWrapper label={isArabic ? 'رمز الفرع' : 'Branch Code'}>
                <TextInput
                  required
                  value={branchCode}
                  onChange={(e) => setBranchCode(e.target.value.toUpperCase())}
                  placeholder="BR-01"
                />
              </FieldWrapper>
              <FieldWrapper label={isArabic ? 'المسؤول' : 'Responsible Person'}>
                <TextInput
                  value={branchManagerName}
                  onChange={(e) => setBranchManagerName(e.target.value)}
                />
              </FieldWrapper>
              <FieldWrapper label={isArabic ? 'العنوان' : 'Address'}>
                <TextInput value={branchAddress} onChange={(e) => setBranchAddress(e.target.value)} />
              </FieldWrapper>
              <FieldWrapper label={isArabic ? 'الهاتف' : 'Phone'}>
                <TextInput value={branchPhone} onChange={(e) => setBranchPhone(e.target.value)} />
              </FieldWrapper>
              <div className="sm:col-span-2">
                <Button type="submit" disabled={busy || bakeries.length === 0}>
                  {isArabic ? 'إنشاء الفرع' : 'Create Branch'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      <Card
        title={isArabic ? 'المخابز المسجلة' : 'Registered Bakeries'}
        subtitle={loading ? (isArabic ? 'جاري التحميل...' : 'Loading...') : undefined}
      >
        {bakeries.length === 0 ? (
          <p className="text-sm text-stone-500">
            {isArabic ? 'لا توجد مخابز مضافة بعد.' : 'No bakeries yet.'}
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {bakeries.map((bakery) => (
              <div
                key={bakery.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-amber-100 bg-amber-50/30 p-3.5"
              >
                <div>
                  <p className="font-bold text-stone-900">
                    {bakery.name}{' '}
                    <span className="font-mono text-xs text-stone-500">({bakery.code})</span>
                  </p>
                  <p className="text-xs text-stone-600">
                    {bakery.address ?? '—'} · {bakery.phone ?? '—'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={bakery.status === 'active' ? 'success' : 'warning'}>
                    {bakery.status}
                  </Badge>
                  {canManageOrg && (
                    <Button variant="secondary" onClick={() => void handleToggleBakeryStatus(bakery)}>
                      {bakery.status === 'active'
                        ? isArabic
                          ? 'إيقاف'
                          : 'Deactivate'
                        : isArabic
                          ? 'تفعيل'
                          : 'Activate'}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card
        title={isArabic ? 'الفروع وإعدادات نقاط البيع المستقلة' : 'Branches & POS Settings'}
        subtitle={
          isArabic
            ? 'لا يُحذف أي فرع يملك معاملات مالية أو مخزنية سابقة؛ يتم إيقافه أو إغلاقه للحفاظ على سجل التدقيق.'
            : 'Branches with historical transactions cannot be deleted; suspend or close instead.'
        }
      >
        {scopedBranches.length === 0 ? (
          <p className="text-sm text-stone-500">
            {isArabic ? 'لا توجد فروع ضمن نطاقك.' : 'No branches in scope.'}
          </p>
        ) : (
          <div className="space-y-4">
            {scopedBranches.map((branch) => {
              const parentBakery = bakeries.find((b) => b.id === branch.bakery_id);
              const bs = branchSettingsMap[branch.id];
              return (
                <div
                  key={branch.id}
                  className="rounded-xl border border-amber-200/80 bg-white p-4 shadow-2xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-100 pb-3">
                    <div>
                      <h3 className="font-bold text-stone-900">
                        {branch.name}{' '}
                        <span className="font-mono text-xs text-stone-500">({branch.code})</span>
                      </h3>
                      <p className="text-xs text-stone-600">
                        {parentBakery?.name ?? '—'} · {branch.manager_name ?? '—'} ·{' '}
                        {branch.phone ?? '—'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={branch.status === 'active' ? 'success' : 'danger'}>
                        {branch.status}
                      </Badge>
                      {canManageOrg && (
                        <SelectInput
                          aria-label="Branch Status"
                          className="!w-auto py-1 text-xs"
                          value={branch.status}
                          onChange={(e) =>
                            void handleChangeBranchStatus(
                              branch,
                              e.target.value as 'active' | 'suspended' | 'closed',
                            )
                          }
                        >
                          <option value="active">{isArabic ? 'نشط' : 'active'}</option>
                          <option value="suspended">{isArabic ? 'موقوف مؤقتاً' : 'suspended'}</option>
                          <option value="closed">{isArabic ? 'مغلق' : 'closed'}</option>
                        </SelectInput>
                      )}
                    </div>
                  </div>

                  {bs && (
                    <div className="mt-3 grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          disabled={!canManageOrg}
                          checked={bs.require_open_shift_for_pos}
                          onChange={(e) =>
                            void handleUpdateBranchSetting(branch.id, {
                              require_open_shift_for_pos: e.target.checked,
                            })
                          }
                        />
                        <span>{isArabic ? 'إلزام وردية مفتوحة للبيع' : 'Require Open Shift'}</span>
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          disabled={!canManageOrg}
                          checked={bs.allow_bank_transfer_pos}
                          onChange={(e) =>
                            void handleUpdateBranchSetting(branch.id, {
                              allow_bank_transfer_pos: e.target.checked,
                            })
                          }
                        />
                        <span>{isArabic ? 'السماح بالتحويل البنكي (بنكك)' : 'Allow Bank Transfer'}</span>
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          disabled={!canManageOrg}
                          checked={bs.allow_credit_sales}
                          onChange={(e) =>
                            void handleUpdateBranchSetting(branch.id, {
                              allow_credit_sales: e.target.checked,
                            })
                          }
                        />
                        <span>{isArabic ? 'السماح بالبيع الآجل' : 'Allow Credit Sales'}</span>
                      </label>
                      <div className="flex items-center gap-2">
                        <span>{isArabic ? 'ورق الإيصال:' : 'Paper:'}</span>
                        <SelectInput
                          disabled={!canManageOrg}
                          className="!w-auto py-1 text-xs"
                          value={bs.thermal_paper_width}
                          onChange={(e) =>
                            void handleUpdateBranchSetting(branch.id, {
                              thermal_paper_width: e.target.value,
                            })
                          }
                        >
                          <option value="80mm">80mm</option>
                          <option value="58mm">58mm</option>
                        </SelectInput>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {settings && (
        <Card title={isArabic ? 'إعدادات المؤسسة التشغيلية والأمنية' : 'Organization Settings'}>
          <form onSubmit={(e) => void handleSaveOrgSettings(e)} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <FieldWrapper label={isArabic ? 'عتبة اعتماد فرق الصندوق (SDG)' : 'Cash Variance Threshold (SDG)'}>
              <TextInput
                type="number"
                min={0}
                step="0.01"
                disabled={!canManageOrg}
                value={settings.cash_variance_approval_threshold}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    cash_variance_approval_threshold: Number(e.target.value),
                  })
                }
              />
            </FieldWrapper>
            <FieldWrapper label={isArabic ? 'الحد الأقصى للعمل Offline (ساعة)' : 'Max Offline Hours'}>
              <TextInput
                type="number"
                min={1}
                disabled={!canManageOrg}
                value={settings.offline_max_hours}
                onChange={(e) =>
                  setSettings({ ...settings, offline_max_hours: Number(e.target.value) })
                }
              />
            </FieldWrapper>
            <FieldWrapper label={isArabic ? 'مهلة تنبيه انقطاع الفرع (دقيقة)' : 'Offline Alert Threshold (min)'}>
              <TextInput
                type="number"
                min={1}
                disabled={!canManageOrg}
                value={settings.branch_offline_threshold_minutes}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    branch_offline_threshold_minutes: Number(e.target.value),
                  })
                }
              />
            </FieldWrapper>
            <FieldWrapper label={isArabic ? 'تذييل الإيصال الحراري' : 'Receipt Footer Text'}>
              <TextInput
                disabled={!canManageOrg}
                value={settings.receipt_footer_text ?? ''}
                onChange={(e) =>
                  setSettings({ ...settings, receipt_footer_text: e.target.value || null })
                }
                placeholder={isArabic ? 'شكراً لزيارتكم' : 'Receipt footer'}
              />
            </FieldWrapper>
            {canManageOrg && (
              <div className="flex items-end sm:col-span-2 lg:col-span-2">
                <Button type="submit" disabled={busy}>
                  {isArabic ? 'حفظ إعدادات المؤسسة' : 'Save Organization Settings'}
                </Button>
              </div>
            )}
          </form>
        </Card>
      )}
    </div>
  );
}
