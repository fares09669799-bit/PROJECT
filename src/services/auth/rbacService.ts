import type {
  BakeryRow,
  BranchRow,
  OrganizationRow,
  PermissionCode,
  RoleCode,
  UserAccessContext,
} from '../../types/auth';
import { getSupabaseClient } from '../supabase/client';

const ROLE_LABELS_AR: Record<RoleCode, string> = {
  organization_owner: 'مالك المؤسسة',
  bakery_manager: 'مدير المخبز',
  branch_manager: 'مدير الفرع',
  cashier: 'البنكجي',
};

const ROLE_PRIORITY: Record<RoleCode, number> = {
  organization_owner: 4,
  bakery_manager: 3,
  branch_manager: 2,
  cashier: 1,
};

export function getRoleLabelAr(roleCode: RoleCode | null): string {
  if (!roleCode) {
    return 'بدون دور';
  }
  return ROLE_LABELS_AR[roleCode];
}

export async function fetchUserAccessContext(
  userId: string,
  preferredOrgId?: string | null,
): Promise<UserAccessContext> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client is not configured');
  }

  const { data: profile, error: profileErr } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single();

  if (profileErr || !profile) {
    throw new Error(profileErr?.message ?? 'تعذر تحميل ملف المستخدم.');
  }

  const { data: orgMemberships, error: omErr } = await supabase
    .from('organization_memberships')
    .select('id, organization_id, role_id, status')
    .eq('user_id', userId)
    .eq('status', 'active');

  if (omErr) {
    throw new Error(omErr.message);
  }

  const orgIds = Array.from(new Set((orgMemberships ?? []).map((m) => m.organization_id)));

  let organizations: OrganizationRow[] = [];
  if (orgIds.length > 0) {
    const { data: orgRows, error: orgErr } = await supabase
      .from('organizations')
      .select('*')
      .in('id', orgIds)
      .order('created_at', { ascending: true });

    if (orgErr) {
      throw new Error(orgErr.message);
    }
    organizations = orgRows ?? [];
  }

  const activeOrganization =
    organizations.find((o) => o.id === preferredOrgId) ??
    organizations.find((o) => o.id === profile.default_organization_id) ??
    organizations[0] ??
    null;

  if (!activeOrganization) {
    return {
      userId,
      profile,
      organizations,
      activeOrganization: null,
      primaryRoleCode: null,
      roleLabelAr: 'غير منضم لمؤسسة',
      delegatedBakeryIds: [],
      assignedBranchIds: [],
      accessibleBakeries: [],
      accessibleBranches: [],
      permissions: [],
      fetchedAt: new Date().toISOString(),
    };
  }

  const activeOrgId = activeOrganization.id;

  const [
    { data: rolesRows, error: rolesErr },
    { data: bkmRows, error: bkmErr },
    { data: bmRows, error: bmErr },
    { data: bakeriesRows, error: bkErr },
    { data: branchesRows, error: brErr },
  ] = await Promise.all([
    supabase.from('roles').select('id, code, name_ar'),
    supabase
      .from('bakery_memberships')
      .select('bakery_id, role_id, status')
      .eq('organization_id', activeOrgId)
      .eq('user_id', userId)
      .eq('status', 'active'),
    supabase
      .from('branch_memberships')
      .select('branch_id, bakery_id, role_id, status')
      .eq('organization_id', activeOrgId)
      .eq('user_id', userId)
      .eq('status', 'active'),
    supabase
      .from('bakeries')
      .select('*')
      .eq('organization_id', activeOrgId)
      .order('created_at', { ascending: true }),
    supabase
      .from('branches')
      .select('*')
      .eq('organization_id', activeOrgId)
      .order('created_at', { ascending: true }),
  ]);

  if (rolesErr || bkmErr || bmErr || bkErr || brErr) {
    throw new Error(
      rolesErr?.message ?? bkmErr?.message ?? bmErr?.message ?? bkErr?.message ?? brErr?.message ?? 'خطأ في الصلاحيات',
    );
  }

  const roleById = new Map((rolesRows ?? []).map((r) => [r.id, r]));
  const activeOrgMembership = (orgMemberships ?? []).find((m) => m.organization_id === activeOrgId);

  const effectiveRoleIds = new Set<string>();
  if (activeOrgMembership) {
    effectiveRoleIds.add(activeOrgMembership.role_id);
  }
  for (const row of bkmRows ?? []) {
    effectiveRoleIds.add(row.role_id);
  }
  for (const row of bmRows ?? []) {
    effectiveRoleIds.add(row.role_id);
  }

  const effectiveRoleCodes = Array.from(effectiveRoleIds)
    .map((id) => roleById.get(id)?.code as RoleCode | undefined)
    .filter((code): code is RoleCode => Boolean(code));

  effectiveRoleCodes.sort((a, b) => ROLE_PRIORITY[b] - ROLE_PRIORITY[a]);
  const primaryRoleCode = effectiveRoleCodes[0] ?? null;

  let permissions: PermissionCode[] = [];
  if (effectiveRoleIds.size > 0) {
    const { data: rpRows, error: rpErr } = await supabase
      .from('role_permissions')
      .select('permissions(code)')
      .in('role_id', Array.from(effectiveRoleIds));

    if (rpErr) {
      throw new Error(rpErr.message);
    }

    const permSet = new Set<PermissionCode>();
    for (const row of rpRows ?? []) {
      const perm = row.permissions as unknown as { code?: string } | null;
      if (perm?.code) {
        permSet.add(perm.code as PermissionCode);
      }
    }
    permissions = Array.from(permSet);
  }

  const delegatedBakeryIds = Array.from(new Set((bkmRows ?? []).map((b) => b.bakery_id)));
  const assignedBranchIds = Array.from(new Set((bmRows ?? []).map((b) => b.branch_id)));

  const allBakeries: BakeryRow[] = bakeriesRows ?? [];
  const allBranches: BranchRow[] = branchesRows ?? [];

  let accessibleBakeries: BakeryRow[];
  let accessibleBranches: BranchRow[];

  if (primaryRoleCode === 'organization_owner') {
    accessibleBakeries = allBakeries;
    accessibleBranches = allBranches;
  } else if (primaryRoleCode === 'bakery_manager') {
    const bakerySet = new Set(delegatedBakeryIds);
    accessibleBakeries = allBakeries.filter((b) => bakerySet.has(b.id));
    accessibleBranches = allBranches.filter((br) => bakerySet.has(br.bakery_id));
  } else {
    const branchSet = new Set(assignedBranchIds);
    accessibleBranches = allBranches.filter((br) => branchSet.has(br.id));
    const bakerySet = new Set(accessibleBranches.map((br) => br.bakery_id));
    accessibleBakeries = allBakeries.filter((b) => bakerySet.has(b.id));
  }

  return {
    userId,
    profile,
    organizations,
    activeOrganization,
    primaryRoleCode,
    roleLabelAr: getRoleLabelAr(primaryRoleCode),
    delegatedBakeryIds,
    assignedBranchIds,
    accessibleBakeries,
    accessibleBranches,
    permissions,
    fetchedAt: new Date().toISOString(),
  };
}
