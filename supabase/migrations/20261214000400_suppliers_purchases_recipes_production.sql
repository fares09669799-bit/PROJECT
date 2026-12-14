-- ============================================================================
-- Migration 0004: Group E (Suppliers & Purchases) & Group F (Recipes & Production)
-- Tables 22..29 of 44
-- ============================================================================

-- 22. suppliers
CREATE TABLE public.suppliers (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  code text NOT NULL,
  name text NOT NULL,
  phone text,
  address text,
  outstanding_balance numeric(14,2) NOT NULL DEFAULT 0 CHECK (outstanding_balance >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT suppliers_org_code_unique UNIQUE (organization_id, code),
  CONSTRAINT suppliers_org_id_unique UNIQUE (organization_id, id)
);

CREATE INDEX idx_suppliers_org ON public.suppliers (organization_id);

-- 23. purchases
CREATE TABLE public.purchases (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL,
  bakery_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  supplier_id uuid NOT NULL,
  invoice_number text NOT NULL,
  purchase_date timestamptz NOT NULL,
  payment_method text NOT NULL CHECK (payment_method IN ('cash', 'credit', 'partial')),
  total_amount numeric(14,2) NOT NULL CHECK (total_amount >= 0),
  initial_paid_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (initial_paid_amount >= 0),
  settled_later_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (settled_later_amount >= 0),
  remaining_amount numeric(14,2) GENERATED ALWAYS AS (total_amount - initial_paid_amount - settled_later_amount) STORED,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'cancelled')),
  attachment_paths jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by uuid NOT NULL REFERENCES public.profiles(id),
  approved_by uuid REFERENCES public.profiles(id),
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT purchases_org_bakery_branch_fkey FOREIGN KEY (organization_id, bakery_id, branch_id)
    REFERENCES public.branches(organization_id, bakery_id, id),
  CONSTRAINT purchases_org_supplier_fkey FOREIGN KEY (organization_id, supplier_id)
    REFERENCES public.suppliers(organization_id, id),
  CONSTRAINT purchases_paid_lte_total_chk CHECK (initial_paid_amount + settled_later_amount <= total_amount),
  CONSTRAINT purchases_branch_sup_inv_unique UNIQUE (branch_id, supplier_id, invoice_number),
  CONSTRAINT purchases_org_id_unique UNIQUE (organization_id, id),
  CONSTRAINT purchases_org_branch_id_unique UNIQUE (organization_id, branch_id, id)
);

CREATE INDEX idx_purchases_org_branch_date ON public.purchases (organization_id, branch_id, purchase_date DESC);
CREATE INDEX idx_purchases_supplier ON public.purchases (supplier_id);
CREATE INDEX idx_purchases_created_by ON public.purchases (created_by);

-- 24. purchase_items
CREATE TABLE public.purchase_items (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL,
  purchase_id uuid NOT NULL,
  raw_material_id uuid NOT NULL,
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL CHECK (unit IN ('sack', 'kg', 'g', 'liter', 'ml', 'piece')),
  actual_weight_kg numeric(14,3),
  base_qty_converted numeric(14,3) NOT NULL CHECK (base_qty_converted > 0),
  unit_price numeric(14,2) NOT NULL CHECK (unit_price >= 0),
  line_total numeric(14,2) NOT NULL CHECK (line_total >= 0),
  CONSTRAINT purchase_items_org_purchase_fkey FOREIGN KEY (organization_id, purchase_id)
    REFERENCES public.purchases(organization_id, id) ON DELETE CASCADE,
  CONSTRAINT purchase_items_org_material_fkey FOREIGN KEY (organization_id, raw_material_id)
    REFERENCES public.raw_materials(organization_id, id),
  CONSTRAINT purchase_items_sack_weight_chk CHECK (unit <> 'sack' OR (actual_weight_kg IS NOT NULL AND actual_weight_kg > 0))
);

CREATE INDEX idx_purchase_items_purchase ON public.purchase_items (purchase_id);
CREATE INDEX idx_purchase_items_material ON public.purchase_items (raw_material_id);

-- 25. supplier_payments (Created cleanly; cash_session_id FK added in 0005 after cash_sessions)
CREATE TABLE public.supplier_payments (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL,
  bakery_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  supplier_id uuid NOT NULL,
  purchase_id uuid,
  cash_session_id uuid,
  payment_source text NOT NULL CHECK (payment_source IN ('branch_cash', 'bank', 'owner_direct')),
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  paid_at timestamptz NOT NULL,
  idempotency_key text UNIQUE NOT NULL,
  status text NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'reversed')),
  notes text,
  created_by uuid NOT NULL REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT supplier_payments_org_bakery_branch_fkey FOREIGN KEY (organization_id, bakery_id, branch_id)
    REFERENCES public.branches(organization_id, bakery_id, id),
  CONSTRAINT supplier_payments_org_supplier_fkey FOREIGN KEY (organization_id, supplier_id)
    REFERENCES public.suppliers(organization_id, id),
  CONSTRAINT supplier_payments_org_branch_purchase_fkey FOREIGN KEY (organization_id, branch_id, purchase_id)
    REFERENCES public.purchases(organization_id, branch_id, id)
);

CREATE INDEX idx_supplier_payments_org_branch ON public.supplier_payments (organization_id, branch_id);
CREATE INDEX idx_supplier_payments_supplier ON public.supplier_payments (supplier_id);
CREATE INDEX idx_supplier_payments_purchase ON public.supplier_payments (purchase_id);
CREATE INDEX idx_supplier_payments_created_by ON public.supplier_payments (created_by);

-- 26. recipes
CREATE TABLE public.recipes (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL,
  product_id uuid NOT NULL,
  name text NOT NULL,
  standard_output_loaves integer NOT NULL CHECK (standard_output_loaves > 0),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT recipes_org_product_fkey FOREIGN KEY (organization_id, product_id)
    REFERENCES public.products(organization_id, id),
  CONSTRAINT recipes_org_id_unique UNIQUE (organization_id, id)
);

CREATE INDEX idx_recipes_org_product ON public.recipes (organization_id, product_id);

-- 27. recipe_items
CREATE TABLE public.recipe_items (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL,
  recipe_id uuid NOT NULL,
  raw_material_id uuid NOT NULL,
  theoretical_qty numeric(14,3) NOT NULL CHECK (theoretical_qty > 0),
  unit text NOT NULL CHECK (unit IN ('kg', 'g', 'liter', 'ml', 'piece')),
  CONSTRAINT recipe_items_org_recipe_fkey FOREIGN KEY (organization_id, recipe_id)
    REFERENCES public.recipes(organization_id, id) ON DELETE CASCADE,
  CONSTRAINT recipe_items_org_material_fkey FOREIGN KEY (organization_id, raw_material_id)
    REFERENCES public.raw_materials(organization_id, id),
  CONSTRAINT recipe_items_recipe_material_unique UNIQUE (recipe_id, raw_material_id)
);

CREATE INDEX idx_recipe_items_recipe ON public.recipe_items (recipe_id);
CREATE INDEX idx_recipe_items_material ON public.recipe_items (raw_material_id);

-- 28. production_batches
CREATE TABLE public.production_batches (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL,
  bakery_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  recipe_id uuid NOT NULL,
  batch_number text NOT NULL,
  produced_at timestamptz NOT NULL,
  supervisor_id uuid NOT NULL REFERENCES public.profiles(id),
  produced_loaves integer NOT NULL CHECK (produced_loaves > 0),
  damaged_loaves integer NOT NULL DEFAULT 0 CHECK (damaged_loaves >= 0),
  sellable_loaves integer GENERATED ALWAYS AS (produced_loaves - damaged_loaves) STORED,
  total_material_cost numeric(14,2) NOT NULL DEFAULT 0 CHECK (total_material_cost >= 0),
  unit_loaf_cost numeric(14,4) NOT NULL DEFAULT 0 CHECK (unit_loaf_cost >= 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'posted', 'cancelled')),
  posted_at timestamptz,
  posted_by uuid REFERENCES public.profiles(id),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT prod_batches_org_bakery_branch_fkey FOREIGN KEY (organization_id, bakery_id, branch_id)
    REFERENCES public.branches(organization_id, bakery_id, id),
  CONSTRAINT prod_batches_org_recipe_fkey FOREIGN KEY (organization_id, recipe_id)
    REFERENCES public.recipes(organization_id, id),
  CONSTRAINT prod_batches_damaged_lte_produced_chk CHECK (damaged_loaves <= produced_loaves),
  CONSTRAINT prod_batches_branch_num_unique UNIQUE (branch_id, batch_number),
  CONSTRAINT prod_batches_org_id_unique UNIQUE (organization_id, id),
  CONSTRAINT prod_batches_org_branch_id_unique UNIQUE (organization_id, branch_id, id)
);

CREATE INDEX idx_prod_batches_org_branch_time ON public.production_batches (organization_id, branch_id, produced_at DESC);
CREATE INDEX idx_prod_batches_recipe ON public.production_batches (recipe_id);
CREATE INDEX idx_prod_batches_supervisor ON public.production_batches (supervisor_id);

-- 29. production_batch_items
CREATE TABLE public.production_batch_items (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL,
  production_batch_id uuid NOT NULL,
  raw_material_id uuid NOT NULL,
  theoretical_qty numeric(14,3) NOT NULL CHECK (theoretical_qty >= 0),
  actual_qty numeric(14,3) NOT NULL CHECK (actual_qty >= 0),
  variance_qty numeric(14,3) GENERATED ALWAYS AS (actual_qty - theoretical_qty) STORED,
  unit_cost numeric(14,4) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  total_cost numeric(14,2) NOT NULL DEFAULT 0 CHECK (total_cost >= 0),
  CONSTRAINT prod_batch_items_org_batch_fkey FOREIGN KEY (organization_id, production_batch_id)
    REFERENCES public.production_batches(organization_id, id) ON DELETE CASCADE,
  CONSTRAINT prod_batch_items_org_material_fkey FOREIGN KEY (organization_id, raw_material_id)
    REFERENCES public.raw_materials(organization_id, id),
  CONSTRAINT prod_batch_items_unique UNIQUE (production_batch_id, raw_material_id)
);

CREATE INDEX idx_prod_batch_items_batch ON public.production_batch_items (production_batch_id);
CREATE INDEX idx_prod_batch_items_material ON public.production_batch_items (raw_material_id);
