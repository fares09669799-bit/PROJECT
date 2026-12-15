import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2.100.0';

type StaffRoleCode = 'bakery_manager' | 'branch_manager' | 'cashier';

interface CreateStaffUserPayload {
  organization_id: string;
  full_name: string;
  email: string;
  password: string;
  phone?: string | null;
  role_code: StaffRoleCode;
  bakery_ids?: string[];
  branch_ids?: string[];
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return jsonResponse({ error: 'Server environment is missing Supabase credentials' }, 500);
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Missing Authorization header' }, 401);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const {
    data: { user: caller },
    error: callerError,
  } = await userClient.auth.getUser();

  if (callerError || !caller) {
    return jsonResponse({ error: 'Invalid or expired caller JWT' }, 401);
  }

  let payload: CreateStaffUserPayload;
  try {
    payload = (await req.json()) as CreateStaffUserPayload;
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body' }, 400);
  }

  const orgId = payload.organization_id?.trim();
  const fullName = payload.full_name?.trim();
  const email = payload.email?.trim().toLowerCase();
  const password = payload.password;
  const phone = payload.phone?.trim() || null;
  const roleCode = payload.role_code;
  const bakeryIds = Array.from(new Set(payload.bakery_ids ?? [])).filter(Boolean);
  const branchIds = Array.from(new Set(payload.branch_ids ?? [])).filter(Boolean);

  if (!orgId || !UUID_REGEX.test(orgId)) {
    return jsonResponse({ error: 'Valid organization_id is required' }, 400);
  }
  if (!fullName || fullName.length < 2) {
    return jsonResponse({ error: 'full_name must be at least 2 characters' }, 400);
  }
  if (!email || !EMAIL_REGEX.test(email)) {
    return jsonResponse({ error: 'Valid email address is required' }, 400);
  }
  if (!password || password.length < 8) {
    return jsonResponse({ error: 'Password must be at least 8 characters' }, 400);
  }
  if (!['bakery_manager', 'branch_manager', 'cashier'].includes(roleCode)) {
    return jsonResponse({ error: 'Invalid role_code; must be bakery_manager, branch_manager, or cashier' }, 400);
  }
  if (roleCode === 'bakery_manager' && bakeryIds.length === 0) {
    return jsonResponse(
      {
        error: 'bakery_manager requires at least one bakery_id',
        error_ar: 'يجب تفويض مخبز واحد على الأقل لمدير المخبز (أنشئ مخبزاً أولاً من شاشة المخابز والفروع).',
      },
      400,
    );
  }
  if ((roleCode === 'branch_manager' || roleCode === 'cashier') && branchIds.length === 0) {
    return jsonResponse(
      {
        error: `${roleCode} requires at least one branch_id`,
        error_ar: 'يجب تعيين فرع واحد على الأقل لمدير الفرع أو البنكجي (أنشئ مخبزاً وفرعاً أولاً من شاشة المخابز والفروع).',
      },
      400,
    );
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Verify caller is an active organization_owner of target organization
  const { data: callerProfile } = await adminClient
    .from('profiles')
    .select('id, is_active')
    .eq('id', caller.id)
    .maybeSingle();

  if (!callerProfile?.is_active) {
    return jsonResponse({ error: 'Caller account is inactive' }, 403);
  }

  const { data: ownerRole } = await adminClient
    .from('roles')
    .select('id')
    .eq('code', 'organization_owner')
    .single();

  const { data: callerMembership } = await adminClient
    .from('organization_memberships')
    .select('id, status, role_id')
    .eq('organization_id', orgId)
    .eq('user_id', caller.id)
    .eq('status', 'active')
    .maybeSingle();

  if (!callerMembership || !ownerRole || callerMembership.role_id !== ownerRole.id) {
    return jsonResponse({ error: 'Forbidden: only organization_owner can create staff accounts' }, 403);
  }

  // Verify target role
  const { data: targetRole, error: roleErr } = await adminClient
    .from('roles')
    .select('id, code')
    .eq('code', roleCode)
    .single();

  if (roleErr || !targetRole) {
    return jsonResponse({ error: 'Target role not found' }, 400);
  }

  // Validate tenant ownership of target bakeries / branches
  let resolvedBranches: Array<{ id: string; bakery_id: string }> = [];
  if (roleCode === 'bakery_manager') {
    const { data: matchedBakeries, error: bkErr } = await adminClient
      .from('bakeries')
      .select('id')
      .eq('organization_id', orgId)
      .in('id', bakeryIds);

    if (bkErr || !matchedBakeries || matchedBakeries.length !== bakeryIds.length) {
      return jsonResponse({ error: 'One or more bakery_ids do not belong to this organization' }, 400);
    }
  } else {
    const { data: matchedBranches, error: brErr } = await adminClient
      .from('branches')
      .select('id, bakery_id')
      .eq('organization_id', orgId)
      .in('id', branchIds);

    if (brErr || !matchedBranches || matchedBranches.length !== branchIds.length) {
      return jsonResponse({ error: 'One or more branch_ids do not belong to this organization' }, 400);
    }
    resolvedBranches = matchedBranches;
  }

  // Create Auth user with verified email (server-side service_role only)
  const { data: createdAuth, error: createAuthError } = await adminClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { full_name: fullName },
    user_metadata: { full_name: fullName, phone },
  });

  if (createAuthError || !createdAuth.user) {
    const status = createAuthError?.message?.toLowerCase().includes('already') ? 409 : 400;
    return jsonResponse({ error: createAuthError?.message ?? 'Failed to create auth user' }, status);
  }

  const newUserId = createdAuth.user.id;

  const rollbackUser = async () => {
    await adminClient.auth.admin.deleteUser(newUserId);
  };

  try {
    const { error: profileErr } = await adminClient.from('profiles').upsert(
      {
        id: newUserId,
        full_name: fullName,
        phone,
        email,
        is_active: true,
        default_organization_id: orgId,
      },
      { onConflict: 'id' },
    );

    if (profileErr) {
      throw new Error(`profiles upsert failed: ${profileErr.message}`);
    }

    const { error: omErr } = await adminClient.from('organization_memberships').insert({
      organization_id: orgId,
      user_id: newUserId,
      role_id: targetRole.id,
      status: 'active',
      assigned_by: caller.id,
    });

    if (omErr) {
      throw new Error(`organization_memberships insert failed: ${omErr.message}`);
    }

    if (roleCode === 'bakery_manager') {
      const rows = bakeryIds.map((bakeryId) => ({
        organization_id: orgId,
        bakery_id: bakeryId,
        user_id: newUserId,
        role_id: targetRole.id,
        status: 'active',
        assigned_by: caller.id,
      }));
      const { error: bkmErr } = await adminClient.from('bakery_memberships').insert(rows);
      if (bkmErr) {
        throw new Error(`bakery_memberships insert failed: ${bkmErr.message}`);
      }
    } else {
      const rows = resolvedBranches.map((branch, index) => ({
        organization_id: orgId,
        bakery_id: branch.bakery_id,
        branch_id: branch.id,
        user_id: newUserId,
        role_id: targetRole.id,
        is_primary: index === 0,
        status: 'active',
      }));
      const { error: bmErr } = await adminClient.from('branch_memberships').insert(rows);
      if (bmErr) {
        throw new Error(`branch_memberships insert failed: ${bmErr.message}`);
      }
    }

    await adminClient.from('audit_logs').insert({
      organization_id: orgId,
      branch_id: resolvedBranches[0]?.id ?? null,
      actor_user_id: caller.id,
      action: 'USER_CREATED',
      entity_type: 'profiles',
      entity_id: newUserId,
      new_values: {
        email,
        full_name: fullName,
        role_code: roleCode,
        bakery_ids: bakeryIds,
        branch_ids: branchIds,
      },
    });

    return jsonResponse(
      {
        user_id: newUserId,
        email,
        full_name: fullName,
        role_code: roleCode,
        organization_id: orgId,
      },
      201,
    );
  } catch (err) {
    await rollbackUser();
    const message = err instanceof Error ? err.message : 'Unexpected failure creating staff memberships';
    return jsonResponse({ error: message }, 500);
  }
});
