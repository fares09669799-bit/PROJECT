-- ============================================================================
-- Migration 0002: Group A (Org/Bakery/Branch/Settings) & Group B (RBAC)
-- Tables 1..12 of 44
-- ============================================================================

-- 1. profiles (created before organizations so organizations.created_by can reference it)
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  phone text,
  email text,
  is_active boolean NOT NULL DEFAULT true,
  default_organization_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. organizations
CREATE TABLE public.organizations (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  name text NOT NULL,
  code text UNIQUE NOT NULL,
  currency text NOT NULL DEFAULT 'SDG' CHECK (currency = 'SDG'),
  timezone text NOT NULL DEFAULT 'Africa/Khartoum' CHECK (timezone = 'Africa/Khartoum'),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_default_organization_fkey
  FOREIGN KEY (default_organization_id) REFERENCES public.organizations(id);

CREATE INDEX idx_profiles_default_org ON public.profiles (default_organization_id);
CREATE INDEX idx_organizations_created_by ON public.organizations (created_by);

-- 3. bakeries
CREATE TABLE public.bakeries (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  name text NOT NULL,
  code text NOT NULL,
  address text,
  phone text,
  email text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bakeries_org_code_unique UNIQUE (organization_id, code),
  CONSTRAINT bakeries_org_id_unique UNIQUE (organization_id, id)
);

CREATE INDEX idx_bakeries_org ON public.bakeries (organization_id);

-- 4. branches
CREATE TABLE public.branches (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL,
  bakery_id uuid NOT NULL,
  name text NOT NULL,
  code text NOT NULL,
  address text,
  manager_name text,
  phone text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'closed')),
  working_hours jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT branches_org_bakery_fkey FOREIGN KEY (organization_id, bakery_id)
    REFERENCES public.bakeries(organization_id, id),
  CONSTRAINT branches_org_code_unique UNIQUE (organization_id, code),
  CONSTRAINT branches_org_id_unique UNIQUE (organization_id, id),
  CONSTRAINT branches_org_bakery_id_unique UNIQUE (organization_id, bakery_id, id)
);

CREATE INDEX idx_branches_org_bakery ON public.branches (organization_id, bakery_id);

-- 5. organization_settings
CREATE TABLE public.organization_settings (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid UNIQUE NOT NULL REFERENCES public.organizations(id),
  require_approval_for_price_change boolean NOT NULL DEFAULT true,
  cash_variance_approval_threshold numeric(14,2) NOT NULL DEFAULT 5000.00 CHECK (cash_variance_approval_threshold >= 0),
  allow_negative_inventory boolean NOT NULL DEFAULT false,
  offline_max_hours integer NOT NULL DEFAULT 72 CHECK (offline_max_hours > 0),
  branch_offline_threshold_minutes integer NOT NULL DEFAULT 15 CHECK (branch_offline_threshold_minutes > 0),
  price_offline_grace_hours integer NOT NULL DEFAULT 24 CHECK (price_offline_grace_hours >= 0),
  device_clock_skew_max_minutes integer NOT NULL DEFAULT 15 CHECK (device_clock_skew_max_minutes > 0),
  receipt_footer_text text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 6. branch_settings
CREATE TABLE public.branch_settings (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL,
  branch_id uuid UNIQUE NOT NULL,
  allow_credit_sales boolean NOT NULL DEFAULT false,
  allow_bank_transfer_pos boolean NOT NULL DEFAULT true,
  require_open_shift_for_pos boolean NOT NULL DEFAULT true,
  thermal_paper_width text NOT NULL DEFAULT '80mm' CHECK (thermal_paper_width IN ('58mm', '80mm')),
  auto_print_receipt boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT branch_settings_org_branch_fkey FOREIGN KEY (organization_id, branch_id)
    REFERENCES public.branches(organization_id, id)
);

CREATE INDEX idx_branch_settings_org ON public.branch_settings (organization_id);

-- 7. roles (Global platform roles)
CREATE TABLE public.roles (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  code text UNIQUE NOT NULL CHECK (code IN ('organization_owner', 'bakery_manager', 'branch_manager', 'cashier')),
  name_ar text NOT NULL,
  description text
);

-- 8. permissions (Global permission catalog)
CREATE TABLE public.permissions (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  code text UNIQUE NOT NULL,
  module text NOT NULL,
  name_ar text NOT NULL
);

-- 9. role_permissions
CREATE TABLE public.role_permissions (
  role_id uuid NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_id uuid NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE INDEX idx_role_permissions_perm ON public.role_permissions (permission_id);

-- 10. organization_memberships
CREATE TABLE public.organization_memberships (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  user_id uuid NOT NULL REFERENCES public.profiles(id),
  role_id uuid NOT NULL REFERENCES public.roles(id),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  assigned_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT org_memberships_org_user_unique UNIQUE (organization_id, user_id)
);

CREATE INDEX idx_org_memberships_user ON public.organization_memberships (user_id, status);
CREATE INDEX idx_org_memberships_role ON public.organization_memberships (role_id);

-- 11. bakery_memberships (Bakery Manager delegation across all current & future branches in bakery)
CREATE TABLE public.bakery_memberships (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL,
  bakery_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(id),
  role_id uuid NOT NULL REFERENCES public.roles(id),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  assigned_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bakery_memberships_org_bakery_fkey FOREIGN KEY (organization_id, bakery_id)
    REFERENCES public.bakeries(organization_id, id)
);

CREATE UNIQUE INDEX idx_bakery_memberships_active_unique
  ON public.bakery_memberships (bakery_id, user_id)
  WHERE status = 'active';
CREATE INDEX idx_bakery_memberships_user ON public.bakery_memberships (user_id, status);
CREATE INDEX idx_bakery_memberships_org ON public.bakery_memberships (organization_id);

-- 12. branch_memberships
CREATE TABLE public.branch_memberships (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL,
  bakery_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(id),
  role_id uuid NOT NULL REFERENCES public.roles(id),
  is_primary boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'transferred', 'suspended')),
  effective_from timestamptz NOT NULL DEFAULT now(),
  effective_to timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT branch_memberships_org_bakery_branch_fkey FOREIGN KEY (organization_id, bakery_id, branch_id)
    REFERENCES public.branches(organization_id, bakery_id, id)
);

CREATE UNIQUE INDEX idx_branch_memberships_active_unique
  ON public.branch_memberships (branch_id, user_id)
  WHERE status = 'active';
CREATE INDEX idx_branch_memberships_user ON public.branch_memberships (user_id, status);
CREATE INDEX idx_branch_memberships_org_branch ON public.branch_memberships (organization_id, branch_id);

-- Triggers for updated_at on Group A & profiles
CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_organizations_updated_at BEFORE UPDATE ON public.organizations FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_bakeries_updated_at BEFORE UPDATE ON public.bakeries FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_branches_updated_at BEFORE UPDATE ON public.branches FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_org_settings_updated_at BEFORE UPDATE ON public.organization_settings FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_branch_settings_updated_at BEFORE UPDATE ON public.branch_settings FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

-- Seed Global Roles & Permissions Catalog (static system reference data)
INSERT INTO public.roles (code, name_ar, description) VALUES
  ('organization_owner', 'مالك المؤسسة', 'المالك الرئيسي للمؤسسة وله صلاحية كاملة على جميع المخابز والفروع'),
  ('bakery_manager', 'مدير المخبز', 'يدير مخبزاً محدداً وكافة فروعه المفوض بها'),
  ('branch_manager', 'مدير الفرع', 'يدير التشغيل اليومي للفرع المعين له فقط'),
  ('cashier', 'البنكجي', 'مسؤول عن فتح وإغلاق الوردية وبيع الخبز وتسجيل المقبوضات والتسليمات')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.permissions (code, module, name_ar) VALUES
  ('org:manage', 'org', 'إدارة إعدادات المؤسسة والمخابز والفروع'),
  ('user:manage', 'auth', 'إنشاء المستخدمين وتعيين الصلاحيات ونقل الموظفين'),
  ('pricing:manage', 'products', 'إدارة المنتجات والأسعار والوصفات'),
  ('dashboard:consolidated', 'dashboard', 'عرض لوحة المالك المركزية ومقارنة الفروع'),
  ('dashboard:branch', 'dashboard', 'عرض لوحة أداء الفرع'),
  ('supplier:manage', 'purchasing', 'إدارة الموردين'),
  ('purchase:create', 'purchasing', 'إنشاء فواتير الشراء'),
  ('purchase:approve', 'purchasing', 'اعتماد فواتير الشراء وسداد الموردين'),
  ('inventory:read', 'inventory', 'عرض أرصدة ودفاتر المخزون'),
  ('inventory:adjust', 'inventory', 'تسوية المخزون وإثبات الهالك'),
  ('transfer:manage', 'transfers', 'إنشاء واعتماد وإرسال التحويلات بين الفروع'),
  ('transfer:receive', 'transfers', 'استلام التحويلات في الفرع الوجهة'),
  ('production:manage', 'production', 'تسجيل وترحيل دفعات الإنتاج'),
  ('pos:sell', 'pos', 'فتح الوردية وبيع الخبز وتسجيل المقبوضات والتسليمات'),
  ('shift:approve', 'cash', 'مراجعة واعتماد إغلاق الورديات ومطابقة الصندوق'),
  ('expense:manage', 'expenses', 'تسجيل واعتماد المصروفات والأجور'),
  ('sync:resolve', 'sync', 'معالجة تعارضات المزامنة واعتماد العمليات الحساسة'),
  ('report:consolidated', 'reports', 'عرض وتصدير التقارير الموحدة'),
  ('report:branch', 'reports', 'عرض وتصدير تقارير الفرع'),
  ('audit:read', 'audit', 'عرض سجل التدقيق'),
  ('device:provision', 'devices', 'تهيئة أجهزة نقاط البيع للعمل Offline')
ON CONFLICT (code) DO NOTHING;

-- Map role_permissions strictly according to 04-rbac-matrix.md
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON (
  (r.code = 'organization_owner')
  OR (r.code = 'bakery_manager' AND p.code IN (
    'dashboard:consolidated', 'dashboard:branch', 'supplier:manage',
    'purchase:create', 'purchase:approve', 'inventory:read', 'inventory:adjust',
    'transfer:manage', 'transfer:receive', 'production:manage', 'shift:approve',
    'expense:manage', 'sync:resolve', 'report:consolidated', 'report:branch',
    'audit:read', 'device:provision'
  ))
  OR (r.code = 'branch_manager' AND p.code IN (
    'dashboard:branch', 'purchase:create', 'purchase:approve', 'inventory:read',
    'transfer:manage', 'transfer:receive', 'production:manage', 'shift:approve',
    'expense:manage', 'report:branch', 'device:provision'
  ))
  OR (r.code = 'cashier' AND p.code IN ('pos:sell'))
)
ON CONFLICT DO NOTHING;
