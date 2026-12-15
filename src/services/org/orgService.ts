import type {
  BakeryRow,
  BranchRow,
  BranchSettingsRow,
  CreateStaffUserRequest,
  DeviceRow,
  OrganizationRow,
  OrganizationSettingsRow,
  OrgMemberSummary,
  ProductPriceRow,
  ProductRow,
  ProvisionedBootstrapCache,
  RoleRow,
} from '../../types/org';
import type { OfflineAuthEnvelope, UserAccessContext } from '../../types/auth';
import {
  getOrCreateLocalDeviceFingerprint,
  hashOfflinePin,
  saveProvisionedOfflineContext,
} from '../offline/offlinePin';
import { getSupabaseClient } from '../supabase/client';

function requireSupabase() {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('عميل Supabase غير مهيأ.');
  }
  return client;
}

export async function createOrganizationBootstrap(name: string, code: string): Promise<string> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.rpc('rpc_create_organization', {
    p_name: name.trim(),
    p_code: code.trim().toUpperCase(),
  });
  if (error || !data) {
    throw new Error(error?.message ?? 'تعذر إنشاء المؤسسة.');
  }
  return data;
}

export async function fetchOrganizationBundle(organizationId: string): Promise<{
  organization: OrganizationRow;
  settings: OrganizationSettingsRow | null;
  bakeries: BakeryRow[];
  branches: BranchRow[];
  branchSettings: BranchSettingsRow[];
}> {
  const supabase = requireSupabase();
  const [orgRes, settingsRes, bakeriesRes, branchesRes, brSettingsRes] = await Promise.all([
    supabase.from('organizations').select('*').eq('id', organizationId).single(),
    supabase
      .from('organization_settings')
      .select('*')
      .eq('organization_id', organizationId)
      .maybeSingle(),
    supabase
      .from('bakeries')
      .select('*')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: true }),
    supabase
      .from('branches')
      .select('*')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: true }),
    supabase.from('branch_settings').select('*').eq('organization_id', organizationId),
  ]);

  if (orgRes.error || !orgRes.data) {
    throw new Error(orgRes.error?.message ?? 'تعذر تحميل بيانات المؤسسة.');
  }

  return {
    organization: orgRes.data,
    settings: settingsRes.data ?? null,
    bakeries: bakeriesRes.data ?? [],
    branches: branchesRes.data ?? [],
    branchSettings: brSettingsRes.data ?? [],
  };
}

export async function updateOrganizationSettings(
  organizationId: string,
  patch: Partial<
    Pick<
      OrganizationSettingsRow,
      | 'require_approval_for_price_change'
      | 'cash_variance_approval_threshold'
      | 'allow_negative_inventory'
      | 'offline_max_hours'
      | 'branch_offline_threshold_minutes'
      | 'price_offline_grace_hours'
      | 'device_clock_skew_max_minutes'
      | 'receipt_footer_text'
    >
  >,
): Promise<OrganizationSettingsRow> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('organization_settings')
    .update(patch)
    .eq('organization_id', organizationId)
    .select('*')
    .single();
  if (error || !data) {
    throw new Error(error?.message ?? 'تعذر حفظ إعدادات المؤسسة.');
  }
  return data;
}

export async function createBakery(input: {
  organization_id: string;
  name: string;
  code: string;
  address?: string;
  phone?: string;
  email?: string;
}): Promise<BakeryRow> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('bakeries')
    .insert({
      organization_id: input.organization_id,
      name: input.name.trim(),
      code: input.code.trim().toUpperCase(),
      address: input.address?.trim() || null,
      phone: input.phone?.trim() || null,
      email: input.email?.trim() || null,
      status: 'active',
    })
    .select('*')
    .single();
  if (error || !data) {
    throw new Error(error?.message ?? 'تعذر إنشاء المخبز.');
  }
  return data;
}

export async function updateBakery(
  bakeryId: string,
  patch: Partial<Pick<BakeryRow, 'name' | 'address' | 'phone' | 'email' | 'status'>>,
): Promise<BakeryRow> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('bakeries')
    .update(patch)
    .eq('id', bakeryId)
    .select('*')
    .single();
  if (error || !data) {
    throw new Error(error?.message ?? 'تعذر تحديث المخبز.');
  }
  return data;
}

export async function createBranch(input: {
  organization_id: string;
  bakery_id: string;
  name: string;
  code: string;
  address?: string;
  manager_name?: string;
  phone?: string;
}): Promise<BranchRow> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('branches')
    .insert({
      organization_id: input.organization_id,
      bakery_id: input.bakery_id,
      name: input.name.trim(),
      code: input.code.trim().toUpperCase(),
      address: input.address?.trim() || null,
      manager_name: input.manager_name?.trim() || null,
      phone: input.phone?.trim() || null,
      status: 'active',
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? 'تعذر إنشاء الفرع.');
  }

  // Ensure matching branch_settings record exists immediately
  await supabase.from('branch_settings').upsert(
    {
      organization_id: input.organization_id,
      branch_id: data.id,
    },
    { onConflict: 'branch_id' },
  );

  return data;
}

export async function updateBranch(
  branchId: string,
  patch: Partial<Pick<BranchRow, 'name' | 'address' | 'manager_name' | 'phone' | 'status'>>,
): Promise<BranchRow> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('branches')
    .update(patch)
    .eq('id', branchId)
    .select('*')
    .single();
  if (error || !data) {
    throw new Error(error?.message ?? 'تعذر تحديث الفرع.');
  }
  return data;
}

export async function upsertBranchSettings(
  organizationId: string,
  branchId: string,
  patch: Partial<
    Pick<
      BranchSettingsRow,
      | 'allow_credit_sales'
      | 'allow_bank_transfer_pos'
      | 'require_open_shift_for_pos'
      | 'thermal_paper_width'
      | 'auto_print_receipt'
    >
  >,
): Promise<BranchSettingsRow> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('branch_settings')
    .upsert(
      {
        organization_id: organizationId,
        branch_id: branchId,
        ...patch,
      },
      { onConflict: 'branch_id' },
    )
    .select('*')
    .single();
  if (error || !data) {
    throw new Error(error?.message ?? 'تعذر حفظ إعدادات الفرع.');
  }
  return data;
}

export async function listRoles(): Promise<RoleRow[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.from('roles').select('*');
  if (error) {
    throw new Error(error.message);
  }
  return data ?? [];
}

export async function listOrgMembers(organizationId: string): Promise<OrgMemberSummary[]> {
  const supabase = requireSupabase();
  const [omRes, bkmRes, bmRes, rolesRes] = await Promise.all([
    supabase
      .from('organization_memberships')
      .select('*, profiles:user_id(*)')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: true }),
    supabase.from('bakery_memberships').select('*').eq('organization_id', organizationId),
    supabase.from('branch_memberships').select('*').eq('organization_id', organizationId),
    supabase.from('roles').select('*'),
  ]);

  if (omRes.error) {
    throw new Error(omRes.error.message);
  }

  const roleMap = new Map((rolesRes.data ?? []).map((r) => [r.id, r]));
  const bkmByUser = new Map<string, NonNullable<typeof bkmRes.data>>();
  for (const row of bkmRes.data ?? []) {
    const arr = bkmByUser.get(row.user_id) ?? [];
    arr.push(row);
    bkmByUser.set(row.user_id, arr);
  }

  const bmByUser = new Map<string, NonNullable<typeof bmRes.data>>();
  for (const row of bmRes.data ?? []) {
    const arr = bmByUser.get(row.user_id) ?? [];
    arr.push(row);
    bmByUser.set(row.user_id, arr);
  }

  const results: OrgMemberSummary[] = [];
  for (const om of omRes.data ?? []) {
    const profile = om.profiles as unknown as OrgMemberSummary['profile'] | null;
    const role = roleMap.get(om.role_id);
    if (!profile || !role) continue;
    results.push({
      profile,
      orgMembership: om,
      role,
      bakeryMemberships: bkmByUser.get(om.user_id) ?? [],
      branchMemberships: bmByUser.get(om.user_id) ?? [],
    });
  }
  return results;
}

function localizeEdgeErrorMessage(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes('bakery_manager requires at least one bakery_id')) {
    return 'يجب تفويض مخبز واحد على الأقل لمدير المخبز (أنشئ مخبزاً أولاً من شاشة المخابز والفروع).';
  }
  if (lower.includes('requires at least one branch_id')) {
    return 'يجب تعيين فرع واحد على الأقل لمدير الفرع أو البنكجي (أنشئ مخبزاً وفرعاً أولاً من شاشة المخابز والفروع).';
  }
  if (lower.includes('already') || lower.includes('exists') || lower.includes('registered')) {
    return 'هذا البريد الإلكتروني مسجل مسبقاً في النظام.';
  }
  if (lower.includes('password must be at least 8')) {
    return 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.';
  }
  if (lower.includes('invalid or expired caller jwt') || lower.includes('missing authorization')) {
    return 'انتهت صلاحية الجلسة أو رمز التحقق غير صالح؛ يرجى تسجيل الخروج ثم الدخول مجدداً.';
  }
  if (lower.includes('only organization_owner')) {
    return 'صلاحية إنشاء حسابات الموظفين محصورة على مالك المؤسسة النشط.';
  }
  if (lower.includes('do not belong to this organization')) {
    return 'المخبز أو الفرع المحدد لا يتبع للمؤسسة النشطة.';
  }
  if (lower.includes('permission denied')) {
    return `خطأ صلاحيات قاعدة البيانات أثناء إنشاء العضوية (${raw}).`;
  }
  return raw;
}

async function extractEdgeFunctionErrorMessage(error: unknown, response?: Response): Promise<string> {
  const candidates: unknown[] = [];
  if (error && typeof error === 'object' && 'context' in error) {
    candidates.push((error as { context?: unknown }).context);
  }
  if (response) {
    candidates.push(response);
  }

  for (const candidate of candidates) {
    if (candidate && typeof (candidate as Response).text === 'function') {
      try {
        const res = candidate as Response;
        const text = await (typeof res.clone === 'function' ? res.clone().text() : res.text());
        if (text) {
          try {
            const parsed = JSON.parse(text) as { error?: unknown; error_ar?: unknown; message?: unknown };
            if (typeof parsed.error_ar === 'string' && parsed.error_ar.trim()) {
              return parsed.error_ar.trim();
            }
            if (typeof parsed.error === 'string' && parsed.error.trim()) {
              return localizeEdgeErrorMessage(parsed.error.trim());
            }
            if (typeof parsed.message === 'string' && parsed.message.trim()) {
              return localizeEdgeErrorMessage(parsed.message.trim());
            }
          } catch {
            return localizeEdgeErrorMessage(text);
          }
        }
      } catch {
        // Try next candidate or fallback below
      }
    }
  }
  if (error instanceof Error && error.message) {
    return localizeEdgeErrorMessage(error.message);
  }
  return 'تعذر تنفيذ دالة الخادم admin-create-user.';
}

export async function createStaffUserViaEdge(
  payload: CreateStaffUserRequest,
): Promise<{ user_id: string; email: string; full_name: string; role_code: string }> {
  const supabase = requireSupabase();
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) {
    throw new Error('لا توجد جلسة مصادقة نشطة؛ يرجى تسجيل الدخول أولاً.');
  }

  const { data, error, response } = await supabase.functions.invoke('admin-create-user', {
    body: payload,
  });

  if (error) {
    throw new Error(await extractEdgeFunctionErrorMessage(error, response));
  }
  if (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string') {
    throw new Error(localizeEdgeErrorMessage(data.error));
  }
  return data as { user_id: string; email: string; full_name: string; role_code: string };
}

export async function transferEmployeeBranch(input: {
  organization_id: string;
  user_id: string;
  from_branch_id: string;
  to_branch_id: string;
  role_id: string;
}): Promise<string> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.rpc('rpc_transfer_employee', {
    p_organization_id: input.organization_id,
    p_user_id: input.user_id,
    p_from_branch_id: input.from_branch_id,
    p_to_branch_id: input.to_branch_id,
    p_role_id: input.role_id,
  });
  if (error || !data) {
    throw new Error(error?.message ?? 'تعذر نقل الموظف بين الفروع.');
  }
  return data;
}

export async function setOrganizationMembershipStatus(
  membershipId: string,
  status: 'active' | 'suspended',
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('organization_memberships')
    .update({ status })
    .eq('id', membershipId);
  if (error) {
    throw new Error(error.message);
  }
}

export async function listProductsAndPrices(organizationId: string): Promise<{
  products: ProductRow[];
  prices: ProductPriceRow[];
}> {
  const supabase = requireSupabase();
  const [prodRes, priceRes] = await Promise.all([
    supabase
      .from('products')
      .select('*')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: true }),
    supabase
      .from('product_prices')
      .select('*')
      .eq('organization_id', organizationId)
      .order('version', { ascending: false }),
  ]);

  if (prodRes.error || priceRes.error) {
    throw new Error(prodRes.error?.message ?? priceRes.error?.message ?? 'تعذر تحميل الأسعار.');
  }

  return {
    products: prodRes.data ?? [],
    prices: priceRes.data ?? [],
  };
}

export async function upsertProductPrice(input: {
  organization_id: string;
  product_id: string;
  branch_id: string | null;
  unit_price: number;
  effective_from?: string;
}): Promise<string> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.rpc('rpc_upsert_product_price', {
    p_organization_id: input.organization_id,
    p_product_id: input.product_id,
    p_branch_id: (input.branch_id ?? null) as unknown as string,
    p_unit_price: input.unit_price,
    p_effective_from: input.effective_from ?? new Date().toISOString(),
  });
  if (error || !data) {
    throw new Error(error?.message ?? 'تعذر تحديث سعر الرغيفة.');
  }
  return data;
}

export async function listDevices(organizationId: string): Promise<DeviceRow[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('devices')
    .select('*')
    .eq('organization_id', organizationId)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(error.message);
  }
  return data ?? [];
}

export async function provisionCurrentDeviceAndOfflinePin(input: {
  access: UserAccessContext;
  branchId: string;
  deviceCode: string;
  deviceName: string;
  platform: 'desktop' | 'tablet' | 'mobile';
  offlinePin: string;
}): Promise<{ device: DeviceRow; envelope: OfflineAuthEnvelope }> {
  const supabase = requireSupabase();
  const org = input.access.activeOrganization;
  if (!org) {
    throw new Error('لا توجد مؤسسة نشطة.');
  }

  const branch = input.access.accessibleBranches.find((b) => b.id === input.branchId);
  if (!branch) {
    throw new Error('الفرع المختار غير متاح لك.');
  }

  const fingerprint = await getOrCreateLocalDeviceFingerprint();

  const { data: existingDevice } = await supabase
    .from('devices')
    .select('*')
    .eq('branch_id', input.branchId)
    .eq('device_fingerprint', fingerprint)
    .maybeSingle();

  let device: DeviceRow;
  if (existingDevice) {
    const { data: updated, error: updErr } = await supabase
      .from('devices')
      .update({
        device_name: input.deviceName.trim(),
        platform: input.platform,
        is_active: true,
      })
      .eq('id', existingDevice.id)
      .select('*')
      .single();
    if (updErr || !updated) {
      throw new Error(updErr?.message ?? 'تعذر تحديث بيانات الجهاز المسجل.');
    }
    device = updated;
  } else {
    const { data: inserted, error: insErr } = await supabase
      .from('devices')
      .insert({
        organization_id: org.id,
        branch_id: input.branchId,
        device_code: input.deviceCode.trim().toUpperCase(),
        device_fingerprint: fingerprint,
        device_name: input.deviceName.trim(),
        platform: input.platform,
        registered_by: input.access.userId,
        is_active: true,
      })
      .select('*')
      .single();
    if (insErr || !inserted) {
      throw new Error(insErr?.message ?? 'تعذر تسجيل الجهاز في قاعدة البيانات.');
    }
    device = inserted;
  }

  // Send immediate heartbeat
  const { data: seenAt } = await supabase.rpc('rpc_device_heartbeat', {
    p_device_id: device.id,
  });
  if (seenAt) {
    device = { ...device, last_seen_at: seenAt };
  }

  // Download full offline bootstrap reference data
  const [orgSettingsRes, branchSettingsRes, productsRes, pricesRes] = await Promise.all([
    supabase
      .from('organization_settings')
      .select('*')
      .eq('organization_id', org.id)
      .maybeSingle(),
    supabase.from('branch_settings').select('*').eq('branch_id', branch.id).maybeSingle(),
    supabase
      .from('products')
      .select('*')
      .eq('organization_id', org.id)
      .eq('is_active', true),
    supabase
      .from('product_prices')
      .select('*')
      .eq('organization_id', org.id)
      .eq('is_active', true)
      .eq('approval_status', 'approved'),
  ]);

  const offlineMaxHours = orgSettingsRes.data?.offline_max_hours ?? 72;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + offlineMaxHours * 3600 * 1000).toISOString();

  const { hashHex, saltHex } = await hashOfflinePin(input.offlinePin);

  const envelope: OfflineAuthEnvelope = {
    user_id: input.access.userId,
    email: input.access.profile.email,
    full_name: input.access.profile.full_name,
    organization_id: org.id,
    organization_name: org.name,
    branch_id: branch.id,
    branch_name: branch.name,
    device_id: device.id,
    device_code: device.device_code,
    role_code: input.access.primaryRoleCode ?? 'cashier',
    permissions: input.access.permissions,
    pin_hash_hex: hashHex,
    pin_salt_hex: saltHex,
    provisioned_at: now.toISOString(),
    offline_expires_at: expiresAt,
  };

  const bootstrap: ProvisionedBootstrapCache = {
    organization: org,
    organization_settings: orgSettingsRes.data ?? null,
    branch,
    branch_settings: branchSettingsRes.data ?? null,
    device,
    products: productsRes.data ?? [],
    active_prices: pricesRes.data ?? [],
    cached_at: now.toISOString(),
  };

  await saveProvisionedOfflineContext(envelope, bootstrap);
  return { device, envelope };
}

export async function pingDeviceHeartbeat(deviceId: string): Promise<string> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.rpc('rpc_device_heartbeat', {
    p_device_id: deviceId,
  });
  if (error || !data) {
    throw new Error(error?.message ?? 'تعذر إرسال نبضة الاتصال.');
  }
  return data;
}

export async function toggleDeviceActiveStatus(deviceId: string, isActive: boolean): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.from('devices').update({ is_active: isActive }).eq('id', deviceId);
  if (error) {
    throw new Error(error.message);
  }
}
