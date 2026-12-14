-- ============================================================================
-- Migration 0006: Private RLS Helper Functions, 44-Table RLS Policies, Storage
-- BakeManager V2.0 — Zero-trust Branch-Level Data Isolation
-- ============================================================================

-- Allow authenticated role to resolve RLS predicates in unexposed private schema
-- (anon and PUBLIC remain completely revoked; private is NOT exposed via PostgREST)
GRANT USAGE ON SCHEMA private TO authenticated;

-- 1. Helper: Is caller an active Organization Owner of p_org_id?
CREATE OR REPLACE FUNCTION private.is_org_owner(p_org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_memberships om
    JOIN public.roles r ON r.id = om.role_id
    JOIN public.profiles p ON p.id = om.user_id
    WHERE om.organization_id = p_org_id
      AND om.user_id = (SELECT auth.uid())
      AND om.status = 'active'
      AND p.is_active = true
      AND r.code = 'organization_owner'
  );
$$;

-- 2. Helper: Is caller an active member (any role) of p_org_id?
CREATE OR REPLACE FUNCTION private.is_org_member(p_org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_memberships om
    JOIN public.profiles p ON p.id = om.user_id
    WHERE om.organization_id = p_org_id
      AND om.user_id = (SELECT auth.uid())
      AND om.status = 'active'
      AND p.is_active = true
  );
$$;

-- 3. Helper: Does caller have access to p_bakery_id (Owner or Bakery Manager)?
CREATE OR REPLACE FUNCTION private.has_bakery_access(p_org_id uuid, p_bakery_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (
    private.is_org_owner(p_org_id)
    OR EXISTS (
      SELECT 1
      FROM public.bakery_memberships bkm
      JOIN public.roles r ON r.id = bkm.role_id
      JOIN public.profiles p ON p.id = bkm.user_id
      WHERE bkm.organization_id = p_org_id
        AND bkm.bakery_id = p_bakery_id
        AND bkm.user_id = (SELECT auth.uid())
        AND bkm.status = 'active'
        AND p.is_active = true
        AND r.code = 'bakery_manager'
    )
  );
$$;

-- 4. Helper: Does caller have access to p_branch_id under allowed role codes?
-- Covers: Organization Owner -> Bakery Manager (all branches in delegated bakery) -> Branch Manager / Cashier (branch_memberships)
CREATE OR REPLACE FUNCTION private.has_branch_access(
  p_org_id uuid,
  p_branch_id uuid,
  p_allowed_roles text[] DEFAULT ARRAY['organization_owner', 'bakery_manager', 'branch_manager', 'cashier']
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (
    ('organization_owner' = ANY(p_allowed_roles) AND private.is_org_owner(p_org_id))
    OR (
      'bakery_manager' = ANY(p_allowed_roles)
      AND EXISTS (
        SELECT 1
        FROM public.branches b
        JOIN public.bakery_memberships bkm ON bkm.organization_id = b.organization_id AND bkm.bakery_id = b.bakery_id
        JOIN public.roles r ON r.id = bkm.role_id
        JOIN public.profiles p ON p.id = bkm.user_id
        WHERE b.id = p_branch_id
          AND b.organization_id = p_org_id
          AND bkm.user_id = (SELECT auth.uid())
          AND bkm.status = 'active'
          AND p.is_active = true
          AND r.code = 'bakery_manager'
      )
    )
    OR EXISTS (
      SELECT 1
      FROM public.branch_memberships bm
      JOIN public.roles r ON r.id = bm.role_id
      JOIN public.profiles p ON p.id = bm.user_id
      WHERE bm.organization_id = p_org_id
        AND bm.branch_id = p_branch_id
        AND bm.user_id = (SELECT auth.uid())
        AND bm.status = 'active'
        AND p.is_active = true
        AND r.code = ANY(p_allowed_roles)
    )
  );
$$;

-- 5. Helper: Does caller hold permission p_perm_code in p_org_id / optional p_branch_id?
CREATE OR REPLACE FUNCTION private.has_permission(
  p_org_id uuid,
  p_branch_id uuid,
  p_perm_code text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (
    EXISTS (
      SELECT 1
      FROM public.organization_memberships om
      JOIN public.role_permissions rp ON rp.role_id = om.role_id
      JOIN public.permissions perm ON perm.id = rp.permission_id
      JOIN public.profiles p ON p.id = om.user_id
      WHERE om.organization_id = p_org_id
        AND om.user_id = (SELECT auth.uid())
        AND om.status = 'active'
        AND p.is_active = true
        AND perm.code = p_perm_code
    )
    OR (
      p_branch_id IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.branches b
        JOIN public.bakery_memberships bkm ON bkm.organization_id = b.organization_id AND bkm.bakery_id = b.bakery_id
        JOIN public.role_permissions rp ON rp.role_id = bkm.role_id
        JOIN public.permissions perm ON perm.id = rp.permission_id
        JOIN public.profiles p ON p.id = bkm.user_id
        WHERE b.id = p_branch_id
          AND b.organization_id = p_org_id
          AND bkm.user_id = (SELECT auth.uid())
          AND bkm.status = 'active'
          AND p.is_active = true
          AND perm.code = p_perm_code
      )
    )
    OR (
      p_branch_id IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.branch_memberships bm
        JOIN public.role_permissions rp ON rp.role_id = bm.role_id
        JOIN public.permissions perm ON perm.id = rp.permission_id
        JOIN public.profiles p ON p.id = bm.user_id
        WHERE bm.organization_id = p_org_id
          AND bm.branch_id = p_branch_id
          AND bm.user_id = (SELECT auth.uid())
          AND bm.status = 'active'
          AND p.is_active = true
          AND perm.code = p_perm_code
      )
    )
  );
$$;

REVOKE ALL ON FUNCTION private.is_org_owner(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_org_member(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.has_bakery_access(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.has_branch_access(uuid, uuid, text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.has_permission(uuid, uuid, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION private.is_org_owner(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_org_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.has_bakery_access(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.has_branch_access(uuid, uuid, text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION private.has_permission(uuid, uuid, text) TO authenticated;

-- ============================================================================
-- Enable RLS on ALL 44 public tables
-- ============================================================================
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bakeries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.branch_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bakery_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.branch_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.raw_materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_inventory_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_transfer_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipe_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.production_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.production_batch_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_credit_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_handovers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_conflicts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- RLS Policies (Group A & B: Org, Bakeries, Branches, Memberships, Profiles)
-- ============================================================================

-- organizations
CREATE POLICY organizations_select ON public.organizations
  FOR SELECT TO authenticated
  USING ((SELECT private.is_org_member(id)));

CREATE POLICY organizations_update_owner ON public.organizations
  FOR UPDATE TO authenticated
  USING ((SELECT private.is_org_owner(id)))
  WITH CHECK ((SELECT private.is_org_owner(id)));

-- organization_settings
CREATE POLICY org_settings_select ON public.organization_settings
  FOR SELECT TO authenticated
  USING ((SELECT private.is_org_member(organization_id)));

CREATE POLICY org_settings_update_owner ON public.organization_settings
  FOR UPDATE TO authenticated
  USING ((SELECT private.is_org_owner(organization_id)))
  WITH CHECK ((SELECT private.is_org_owner(organization_id)));

-- bakeries
CREATE POLICY bakeries_select ON public.bakeries
  FOR SELECT TO authenticated
  USING (
    (SELECT private.has_bakery_access(organization_id, id))
    OR EXISTS (
      SELECT 1 FROM public.branch_memberships bm
      WHERE bm.bakery_id = bakeries.id
        AND bm.user_id = (SELECT auth.uid())
        AND bm.status = 'active'
    )
  );

CREATE POLICY bakeries_insert_owner ON public.bakeries
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.is_org_owner(organization_id)));

CREATE POLICY bakeries_update_owner ON public.bakeries
  FOR UPDATE TO authenticated
  USING ((SELECT private.is_org_owner(organization_id)))
  WITH CHECK ((SELECT private.is_org_owner(organization_id)));

-- branches (org members can view basic branch list within same org for stock transfers; settings isolated in branch_settings)
CREATE POLICY branches_select_org ON public.branches
  FOR SELECT TO authenticated
  USING ((SELECT private.is_org_member(organization_id)));

CREATE POLICY branches_insert_owner ON public.branches
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.is_org_owner(organization_id)));

CREATE POLICY branches_update_owner ON public.branches
  FOR UPDATE TO authenticated
  USING ((SELECT private.is_org_owner(organization_id)))
  WITH CHECK ((SELECT private.is_org_owner(organization_id)));

-- branch_settings
CREATE POLICY branch_settings_select ON public.branch_settings
  FOR SELECT TO authenticated
  USING ((SELECT private.has_branch_access(organization_id, branch_id)));

CREATE POLICY branch_settings_insert_owner ON public.branch_settings
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.is_org_owner(organization_id)));

CREATE POLICY branch_settings_update_owner ON public.branch_settings
  FOR UPDATE TO authenticated
  USING ((SELECT private.is_org_owner(organization_id)))
  WITH CHECK ((SELECT private.is_org_owner(organization_id)));

-- profiles
CREATE POLICY profiles_select ON public.profiles
  FOR SELECT TO authenticated
  USING (
    id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.organization_memberships my_om
      JOIN public.organization_memberships target_om
        ON target_om.organization_id = my_om.organization_id
      JOIN public.roles r ON r.id = my_om.role_id
      WHERE my_om.user_id = (SELECT auth.uid())
        AND my_om.status = 'active'
        AND r.code IN ('organization_owner', 'bakery_manager', 'branch_manager')
        AND target_om.user_id = profiles.id
    )
  );

CREATE POLICY profiles_update_self ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));

-- roles, permissions, role_permissions (read-only catalogs)
CREATE POLICY roles_select ON public.roles FOR SELECT TO authenticated USING (true);
CREATE POLICY permissions_select ON public.permissions FOR SELECT TO authenticated USING (true);
CREATE POLICY role_permissions_select ON public.role_permissions FOR SELECT TO authenticated USING (true);

-- organization_memberships
CREATE POLICY org_memberships_select ON public.organization_memberships
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR (SELECT private.is_org_owner(organization_id))
  );

CREATE POLICY org_memberships_insert_owner ON public.organization_memberships
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.is_org_owner(organization_id)));

CREATE POLICY org_memberships_update_owner ON public.organization_memberships
  FOR UPDATE TO authenticated
  USING ((SELECT private.is_org_owner(organization_id)))
  WITH CHECK ((SELECT private.is_org_owner(organization_id)));

-- bakery_memberships
CREATE POLICY bakery_memberships_select ON public.bakery_memberships
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR (SELECT private.is_org_owner(organization_id))
    OR (SELECT private.has_bakery_access(organization_id, bakery_id))
  );

CREATE POLICY bakery_memberships_insert_owner ON public.bakery_memberships
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.is_org_owner(organization_id)));

CREATE POLICY bakery_memberships_update_owner ON public.bakery_memberships
  FOR UPDATE TO authenticated
  USING ((SELECT private.is_org_owner(organization_id)))
  WITH CHECK ((SELECT private.is_org_owner(organization_id)));

-- branch_memberships
CREATE POLICY branch_memberships_select ON public.branch_memberships
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR (SELECT private.has_branch_access(organization_id, branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager']))
  );

CREATE POLICY branch_memberships_insert_owner ON public.branch_memberships
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.is_org_owner(organization_id)));

CREATE POLICY branch_memberships_update_owner ON public.branch_memberships
  FOR UPDATE TO authenticated
  USING ((SELECT private.is_org_owner(organization_id)))
  WITH CHECK ((SELECT private.is_org_owner(organization_id)));

-- ============================================================================
-- Group C: Products, Prices, Raw Materials, Expense Categories, Recipes
-- ============================================================================
CREATE POLICY products_select ON public.products
  FOR SELECT TO authenticated
  USING ((SELECT private.is_org_member(organization_id)));
CREATE POLICY products_insert_owner ON public.products
  FOR INSERT TO authenticated WITH CHECK ((SELECT private.is_org_owner(organization_id)));
CREATE POLICY products_update_owner ON public.products
  FOR UPDATE TO authenticated USING ((SELECT private.is_org_owner(organization_id))) WITH CHECK ((SELECT private.is_org_owner(organization_id)));

CREATE POLICY product_prices_select ON public.product_prices
  FOR SELECT TO authenticated
  USING ((SELECT private.is_org_member(organization_id)));

CREATE POLICY raw_materials_select ON public.raw_materials
  FOR SELECT TO authenticated
  USING ((SELECT private.is_org_member(organization_id)));
CREATE POLICY raw_materials_insert_owner ON public.raw_materials
  FOR INSERT TO authenticated WITH CHECK ((SELECT private.is_org_owner(organization_id)));
CREATE POLICY raw_materials_update_owner ON public.raw_materials
  FOR UPDATE TO authenticated USING ((SELECT private.is_org_owner(organization_id))) WITH CHECK ((SELECT private.is_org_owner(organization_id)));

CREATE POLICY expense_categories_select ON public.expense_categories
  FOR SELECT TO authenticated
  USING ((SELECT private.is_org_member(organization_id)));
CREATE POLICY expense_categories_insert_owner ON public.expense_categories
  FOR INSERT TO authenticated WITH CHECK ((SELECT private.is_org_owner(organization_id)));
CREATE POLICY expense_categories_update_owner ON public.expense_categories
  FOR UPDATE TO authenticated USING ((SELECT private.is_org_owner(organization_id))) WITH CHECK ((SELECT private.is_org_owner(organization_id)));

CREATE POLICY recipes_select ON public.recipes
  FOR SELECT TO authenticated
  USING ((SELECT private.is_org_member(organization_id)));
CREATE POLICY recipes_insert_owner ON public.recipes
  FOR INSERT TO authenticated WITH CHECK ((SELECT private.is_org_owner(organization_id)));
CREATE POLICY recipes_update_owner ON public.recipes
  FOR UPDATE TO authenticated USING ((SELECT private.is_org_owner(organization_id))) WITH CHECK ((SELECT private.is_org_owner(organization_id)));

CREATE POLICY recipe_items_select ON public.recipe_items
  FOR SELECT TO authenticated
  USING ((SELECT private.is_org_member(organization_id)));
CREATE POLICY recipe_items_insert_owner ON public.recipe_items
  FOR INSERT TO authenticated WITH CHECK ((SELECT private.is_org_owner(organization_id)));
CREATE POLICY recipe_items_update_owner ON public.recipe_items
  FOR UPDATE TO authenticated USING ((SELECT private.is_org_owner(organization_id))) WITH CHECK ((SELECT private.is_org_owner(organization_id)));
CREATE POLICY recipe_items_delete_owner ON public.recipe_items
  FOR DELETE TO authenticated USING ((SELECT private.is_org_owner(organization_id)));

-- ============================================================================
-- Group D: Inventory (Raw & Finished) and Stock Transfers
-- (Direct mutations blocked; writes occur via hardened SECURITY DEFINER RPCs)
-- ============================================================================
CREATE POLICY inv_bal_select ON public.inventory_balances
  FOR SELECT TO authenticated
  USING ((SELECT private.has_branch_access(organization_id, branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager'])));

CREATE POLICY inv_mov_select ON public.inventory_movements
  FOR SELECT TO authenticated
  USING ((SELECT private.has_branch_access(organization_id, branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager'])));

CREATE POLICY prod_inv_bal_select ON public.product_inventory_balances
  FOR SELECT TO authenticated
  USING ((SELECT private.has_branch_access(organization_id, branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager'])));

CREATE POLICY prod_inv_mov_select ON public.product_inventory_movements
  FOR SELECT TO authenticated
  USING ((SELECT private.has_branch_access(organization_id, branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager'])));

CREATE POLICY stock_transfers_select ON public.stock_transfers
  FOR SELECT TO authenticated
  USING (
    (SELECT private.has_branch_access(organization_id, source_branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager']))
    OR (SELECT private.has_branch_access(organization_id, destination_branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager']))
  );

CREATE POLICY stock_transfers_insert_draft ON public.stock_transfers
  FOR INSERT TO authenticated
  WITH CHECK (
    status = 'draft'
    AND requested_by = (SELECT auth.uid())
    AND (SELECT private.has_branch_access(organization_id, source_branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager']))
  );

CREATE POLICY stock_transfer_items_select ON public.stock_transfer_items
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.stock_transfers st
      WHERE st.id = stock_transfer_items.transfer_id
        AND (
          (SELECT private.has_branch_access(st.organization_id, st.source_branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager']))
          OR (SELECT private.has_branch_access(st.organization_id, st.destination_branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager']))
        )
    )
  );

CREATE POLICY stock_transfer_items_insert_draft ON public.stock_transfer_items
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.stock_transfers st
      WHERE st.id = stock_transfer_items.transfer_id
        AND st.status = 'draft'
        AND (SELECT private.has_branch_access(st.organization_id, st.source_branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager']))
    )
  );

-- ============================================================================
-- Group E & F: Suppliers, Purchases, Supplier Payments, Production Batches
-- ============================================================================
CREATE POLICY suppliers_select ON public.suppliers
  FOR SELECT TO authenticated
  USING (
    (SELECT private.is_org_owner(organization_id))
    OR EXISTS (
      SELECT 1 FROM public.bakery_memberships bkm
      WHERE bkm.organization_id = suppliers.organization_id
        AND bkm.user_id = (SELECT auth.uid()) AND bkm.status = 'active'
    )
    OR EXISTS (
      SELECT 1 FROM public.branch_memberships bm
      JOIN public.roles r ON r.id = bm.role_id
      WHERE bm.organization_id = suppliers.organization_id
        AND bm.user_id = (SELECT auth.uid()) AND bm.status = 'active'
        AND r.code = 'branch_manager'
    )
  );

CREATE POLICY suppliers_insert ON public.suppliers
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT private.is_org_owner(organization_id))
    OR EXISTS (
      SELECT 1 FROM public.bakery_memberships bkm
      WHERE bkm.organization_id = suppliers.organization_id
        AND bkm.user_id = (SELECT auth.uid()) AND bkm.status = 'active'
    )
  );

CREATE POLICY suppliers_update ON public.suppliers
  FOR UPDATE TO authenticated
  USING ((SELECT private.is_org_owner(organization_id)))
  WITH CHECK ((SELECT private.is_org_owner(organization_id)));

CREATE POLICY purchases_select ON public.purchases
  FOR SELECT TO authenticated
  USING ((SELECT private.has_branch_access(organization_id, branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager'])));

CREATE POLICY purchases_insert_draft ON public.purchases
  FOR INSERT TO authenticated
  WITH CHECK (
    status = 'draft'
    AND created_by = (SELECT auth.uid())
    AND (SELECT private.has_branch_access(organization_id, branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager']))
  );

CREATE POLICY purchase_items_select ON public.purchase_items
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.purchases p
      WHERE p.id = purchase_items.purchase_id
        AND (SELECT private.has_branch_access(p.organization_id, p.branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager']))
    )
  );

CREATE POLICY purchase_items_insert_draft ON public.purchase_items
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.purchases p
      WHERE p.id = purchase_items.purchase_id
        AND p.status = 'draft'
        AND (SELECT private.has_branch_access(p.organization_id, p.branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager']))
    )
  );

CREATE POLICY supplier_payments_select ON public.supplier_payments
  FOR SELECT TO authenticated
  USING ((SELECT private.has_branch_access(organization_id, branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager'])));

CREATE POLICY prod_batches_select ON public.production_batches
  FOR SELECT TO authenticated
  USING ((SELECT private.has_branch_access(organization_id, branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager'])));

CREATE POLICY prod_batches_insert_draft ON public.production_batches
  FOR INSERT TO authenticated
  WITH CHECK (
    status = 'draft'
    AND (SELECT private.has_branch_access(organization_id, branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager']))
  );

CREATE POLICY prod_batch_items_select ON public.production_batch_items
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.production_batches pb
      WHERE pb.id = production_batch_items.production_batch_id
        AND (SELECT private.has_branch_access(pb.organization_id, pb.branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager']))
    )
  );

CREATE POLICY prod_batch_items_insert_draft ON public.production_batch_items
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.production_batches pb
      WHERE pb.id = production_batch_items.production_batch_id
        AND pb.status = 'draft'
        AND (SELECT private.has_branch_access(pb.organization_id, pb.branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager']))
    )
  );

-- ============================================================================
-- Group G & H: Cash Sessions, Sales, Credit Receipts, Cash Ledger, Expenses, Employees
-- ============================================================================
CREATE POLICY cash_sessions_select ON public.cash_sessions
  FOR SELECT TO authenticated
  USING (
    (SELECT private.has_branch_access(organization_id, branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager']))
    OR (
      cashier_id = (SELECT auth.uid())
      AND (SELECT private.has_branch_access(organization_id, branch_id, ARRAY['cashier']))
    )
  );

CREATE POLICY sales_select ON public.sales
  FOR SELECT TO authenticated
  USING (
    (SELECT private.has_branch_access(organization_id, branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager']))
    OR (
      cashier_id = (SELECT auth.uid())
      AND (SELECT private.has_branch_access(organization_id, branch_id, ARRAY['cashier']))
    )
  );

CREATE POLICY sale_items_select ON public.sale_items
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.sales s
      WHERE s.id = sale_items.sale_id
        AND (
          (SELECT private.has_branch_access(s.organization_id, s.branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager']))
          OR (
            s.cashier_id = (SELECT auth.uid())
            AND (SELECT private.has_branch_access(s.organization_id, s.branch_id, ARRAY['cashier']))
          )
        )
    )
  );

CREATE POLICY credit_receipts_select ON public.customer_credit_receipts
  FOR SELECT TO authenticated
  USING (
    (SELECT private.has_branch_access(organization_id, branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager']))
    OR (
      created_by = (SELECT auth.uid())
      AND (SELECT private.has_branch_access(organization_id, branch_id, ARRAY['cashier']))
    )
  );

CREATE POLICY cash_tx_select ON public.cash_transactions
  FOR SELECT TO authenticated
  USING (
    (SELECT private.has_branch_access(organization_id, branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager']))
    OR (
      EXISTS (
        SELECT 1 FROM public.cash_sessions cs
        WHERE cs.id = cash_transactions.cash_session_id
          AND cs.cashier_id = (SELECT auth.uid())
      )
      AND (SELECT private.has_branch_access(organization_id, branch_id, ARRAY['cashier']))
    )
  );

CREATE POLICY cash_handovers_select ON public.cash_handovers
  FOR SELECT TO authenticated
  USING (
    (SELECT private.has_branch_access(organization_id, branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager']))
    OR (
      handed_over_by = (SELECT auth.uid())
      AND (SELECT private.has_branch_access(organization_id, branch_id, ARRAY['cashier']))
    )
  );

CREATE POLICY expenses_select ON public.expenses
  FOR SELECT TO authenticated
  USING ((SELECT private.has_branch_access(organization_id, branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager'])));

CREATE POLICY employees_select ON public.employees
  FOR SELECT TO authenticated
  USING ((SELECT private.has_branch_access(organization_id, branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager'])));
CREATE POLICY employees_insert ON public.employees
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_branch_access(organization_id, branch_id, ARRAY['organization_owner', 'bakery_manager'])));
CREATE POLICY employees_update ON public.employees
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_branch_access(organization_id, branch_id, ARRAY['organization_owner', 'bakery_manager'])))
  WITH CHECK ((SELECT private.has_branch_access(organization_id, branch_id, ARRAY['organization_owner', 'bakery_manager'])));

CREATE POLICY emp_payments_select ON public.employee_payments
  FOR SELECT TO authenticated
  USING ((SELECT private.has_branch_access(organization_id, branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager'])));

-- ============================================================================
-- Group I: Devices, Sync Operations, Sync Conflicts, Approvals, Audit Logs
-- ============================================================================
CREATE POLICY devices_select ON public.devices
  FOR SELECT TO authenticated
  USING ((SELECT private.has_branch_access(organization_id, branch_id)));

CREATE POLICY devices_insert ON public.devices
  FOR INSERT TO authenticated
  WITH CHECK (
    registered_by = (SELECT auth.uid())
    AND (SELECT private.has_branch_access(organization_id, branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager']))
  );

CREATE POLICY devices_update ON public.devices
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_branch_access(organization_id, branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager'])))
  WITH CHECK ((SELECT private.has_branch_access(organization_id, branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager'])));

CREATE POLICY sync_ops_select ON public.sync_operations
  FOR SELECT TO authenticated
  USING (
    (SELECT private.has_branch_access(organization_id, branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager']))
    OR (
      user_id = (SELECT auth.uid())
      AND (SELECT private.has_branch_access(organization_id, branch_id, ARRAY['cashier']))
    )
  );

CREATE POLICY sync_conflicts_select ON public.sync_conflicts
  FOR SELECT TO authenticated
  USING (
    (SELECT private.has_branch_access(organization_id, branch_id, ARRAY['organization_owner', 'bakery_manager', 'branch_manager']))
    OR EXISTS (
      SELECT 1 FROM public.sync_operations so
      WHERE so.id = sync_conflicts.sync_operation_id
        AND so.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY approvals_select ON public.approvals
  FOR SELECT TO authenticated
  USING (
    (SELECT private.is_org_owner(organization_id))
    OR (branch_id IS NOT NULL AND (SELECT private.has_branch_access(organization_id, branch_id, ARRAY['bakery_manager', 'branch_manager'])))
  );

CREATE POLICY audit_logs_select ON public.audit_logs
  FOR SELECT TO authenticated
  USING (
    (SELECT private.is_org_owner(organization_id))
    OR (branch_id IS NOT NULL AND (SELECT private.has_branch_access(organization_id, branch_id, ARRAY['bakery_manager'])))
  );

-- ============================================================================
-- Supabase Storage: Private 'attachments' Bucket & Path-Scoped RLS Policies
-- Path format: <organization_id>/<branch_id>/<module>/<entity_id>/<filename>
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('attachments', 'attachments', false)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY attachments_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'attachments'
    AND array_length(storage.foldername(name), 1) >= 2
    AND (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    AND (storage.foldername(name))[2] ~* '^[0-9a-f-]{36}$'
    AND (SELECT private.has_branch_access(
      ((storage.foldername(name))[1])::uuid,
      ((storage.foldername(name))[2])::uuid,
      ARRAY['organization_owner', 'bakery_manager', 'branch_manager']
    ))
  );

CREATE POLICY attachments_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'attachments'
    AND array_length(storage.foldername(name), 1) >= 2
    AND (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    AND (storage.foldername(name))[2] ~* '^[0-9a-f-]{36}$'
    AND (SELECT private.has_branch_access(
      ((storage.foldername(name))[1])::uuid,
      ((storage.foldername(name))[2])::uuid,
      ARRAY['organization_owner', 'bakery_manager', 'branch_manager']
    ))
  );

CREATE POLICY attachments_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'attachments'
    AND array_length(storage.foldername(name), 1) >= 2
    AND (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    AND (storage.foldername(name))[2] ~* '^[0-9a-f-]{36}$'
    AND (SELECT private.has_branch_access(
      ((storage.foldername(name))[1])::uuid,
      ((storage.foldername(name))[2])::uuid,
      ARRAY['organization_owner', 'bakery_manager', 'branch_manager']
    ))
  )
  WITH CHECK (
    bucket_id = 'attachments'
    AND array_length(storage.foldername(name), 1) >= 2
    AND (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    AND (storage.foldername(name))[2] ~* '^[0-9a-f-]{36}$'
    AND (SELECT private.has_branch_access(
      ((storage.foldername(name))[1])::uuid,
      ((storage.foldername(name))[2])::uuid,
      ARRAY['organization_owner', 'bakery_manager', 'branch_manager']
    ))
  );

CREATE POLICY attachments_delete_owner ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'attachments'
    AND array_length(storage.foldername(name), 1) >= 2
    AND (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    AND (SELECT private.is_org_owner(((storage.foldername(name))[1])::uuid))
  );
