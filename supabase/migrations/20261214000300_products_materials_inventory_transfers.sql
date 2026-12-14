-- ============================================================================
-- Migration 0003: Group C (Products/Pricing/Materials) & Group D (Inventory/Transfers)
-- Tables 13..21 of 44
-- ============================================================================

-- 13. products
CREATE TABLE public.products (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  code text NOT NULL,
  name text NOT NULL,
  unit_name text NOT NULL DEFAULT 'loaf' CHECK (unit_name = 'loaf'),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT products_org_code_unique UNIQUE (organization_id, code),
  CONSTRAINT products_org_id_unique UNIQUE (organization_id, id)
);

CREATE INDEX idx_products_org ON public.products (organization_id);

-- 14. product_prices
CREATE TABLE public.product_prices (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL,
  product_id uuid NOT NULL,
  branch_id uuid,
  unit_price numeric(14,2) NOT NULL CHECK (unit_price > 0),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  effective_from timestamptz NOT NULL,
  effective_to timestamptz,
  approval_status text NOT NULL DEFAULT 'approved' CHECK (approval_status IN ('pending_approval', 'approved', 'rejected')),
  is_active boolean NOT NULL DEFAULT true,
  approved_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_prices_org_product_fkey FOREIGN KEY (organization_id, product_id)
    REFERENCES public.products(organization_id, id),
  CONSTRAINT product_prices_org_branch_fkey FOREIGN KEY (organization_id, branch_id)
    REFERENCES public.branches(organization_id, id),
  CONSTRAINT product_prices_org_id_unique UNIQUE (organization_id, id),
  CONSTRAINT product_prices_effective_range_chk CHECK (effective_to IS NULL OR effective_to > effective_from),
  CONSTRAINT product_prices_no_overlap EXCLUDE USING gist (
    organization_id extensions.gist_uuid_ops WITH =,
    product_id extensions.gist_uuid_ops WITH =,
    (COALESCE(branch_id, '00000000-0000-0000-0000-000000000000'::uuid)) extensions.gist_uuid_ops WITH =,
    tstzrange(effective_from, COALESCE(effective_to, 'infinity'::timestamptz), '[)') WITH &&
  ) WHERE (is_active AND approval_status = 'approved')
);

CREATE INDEX idx_product_prices_lookup ON public.product_prices (organization_id, product_id, branch_id, effective_from DESC);
CREATE INDEX idx_product_prices_approved_by ON public.product_prices (approved_by);

-- 15. raw_materials (base_unit strictly excludes 'sack'; 'sack' is input-only with actual_weight_kg)
CREATE TABLE public.raw_materials (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  code text NOT NULL,
  name text NOT NULL,
  category text NOT NULL CHECK (category IN ('flour', 'oil', 'yeast', 'salt', 'sugar', 'fuel', 'packaging', 'other')),
  base_unit text NOT NULL CHECK (base_unit IN ('kg', 'g', 'liter', 'piece')),
  requires_actual_weight boolean NOT NULL DEFAULT false,
  reorder_level_default numeric(14,3) NOT NULL DEFAULT 0 CHECK (reorder_level_default >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT raw_materials_org_code_unique UNIQUE (organization_id, code),
  CONSTRAINT raw_materials_org_id_unique UNIQUE (organization_id, id)
);

CREATE INDEX idx_raw_materials_org ON public.raw_materials (organization_id);

-- 16. inventory_balances (Raw Materials per Branch)
CREATE TABLE public.inventory_balances (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  raw_material_id uuid NOT NULL,
  opening_qty numeric(14,3) NOT NULL DEFAULT 0 CHECK (opening_qty >= 0),
  in_qty numeric(14,3) NOT NULL DEFAULT 0 CHECK (in_qty >= 0),
  out_qty numeric(14,3) NOT NULL DEFAULT 0 CHECK (out_qty >= 0),
  current_qty numeric(14,3) NOT NULL DEFAULT 0 CHECK (current_qty >= 0),
  reorder_level numeric(14,3) NOT NULL DEFAULT 0 CHECK (reorder_level >= 0),
  avg_unit_cost numeric(14,4) NOT NULL DEFAULT 0 CHECK (avg_unit_cost >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT inv_bal_org_branch_fkey FOREIGN KEY (organization_id, branch_id)
    REFERENCES public.branches(organization_id, id),
  CONSTRAINT inv_bal_org_material_fkey FOREIGN KEY (organization_id, raw_material_id)
    REFERENCES public.raw_materials(organization_id, id),
  CONSTRAINT inv_bal_branch_material_unique UNIQUE (branch_id, raw_material_id),
  CONSTRAINT inv_bal_equation_chk CHECK (current_qty = opening_qty + in_qty - out_qty)
);

CREATE INDEX idx_inv_bal_org_branch ON public.inventory_balances (organization_id, branch_id);
CREATE INDEX idx_inv_bal_material ON public.inventory_balances (raw_material_id);

-- 17. inventory_movements (Raw Materials Ledger — Append-Only)
CREATE TABLE public.inventory_movements (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  raw_material_id uuid NOT NULL,
  movement_type text NOT NULL CHECK (movement_type IN (
    'opening', 'purchase_in', 'production_out', 'transfer_out', 'transfer_in',
    'transfer_loss', 'waste_out', 'adjustment_in', 'adjustment_out'
  )),
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
  input_qty numeric(14,3) NOT NULL CHECK (input_qty > 0),
  input_unit text NOT NULL CHECK (input_unit IN ('sack', 'kg', 'g', 'liter', 'ml', 'piece')),
  actual_weight_kg numeric(14,3),
  unit_cost numeric(14,4) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  balance_before numeric(14,3) NOT NULL,
  balance_after numeric(14,3) NOT NULL,
  reference_type text NOT NULL,
  reference_id uuid NOT NULL,
  idempotency_key text UNIQUE,
  created_by uuid NOT NULL REFERENCES public.profiles(id),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT inv_mov_org_branch_fkey FOREIGN KEY (organization_id, branch_id)
    REFERENCES public.branches(organization_id, id),
  CONSTRAINT inv_mov_org_material_fkey FOREIGN KEY (organization_id, raw_material_id)
    REFERENCES public.raw_materials(organization_id, id)
);

CREATE INDEX idx_inv_mov_org_branch_time ON public.inventory_movements (organization_id, branch_id, created_at DESC);
CREATE INDEX idx_inv_mov_material ON public.inventory_movements (raw_material_id);
CREATE INDEX idx_inv_mov_created_by ON public.inventory_movements (created_by);
CREATE INDEX idx_inv_mov_ref ON public.inventory_movements (reference_type, reference_id);

-- 18. product_inventory_balances (Finished Bread Stock per Branch — P0-1)
CREATE TABLE public.product_inventory_balances (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  product_id uuid NOT NULL,
  opening_qty integer NOT NULL DEFAULT 0,
  in_qty integer NOT NULL DEFAULT 0 CHECK (in_qty >= 0),
  out_qty integer NOT NULL DEFAULT 0 CHECK (out_qty >= 0),
  current_qty integer NOT NULL DEFAULT 0,
  is_negative_alert boolean GENERATED ALWAYS AS (current_qty < 0) STORED,
  avg_unit_cost numeric(14,4) NOT NULL DEFAULT 0 CHECK (avg_unit_cost >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT prod_inv_bal_org_branch_fkey FOREIGN KEY (organization_id, branch_id)
    REFERENCES public.branches(organization_id, id),
  CONSTRAINT prod_inv_bal_org_product_fkey FOREIGN KEY (organization_id, product_id)
    REFERENCES public.products(organization_id, id),
  CONSTRAINT prod_inv_bal_branch_product_unique UNIQUE (branch_id, product_id),
  CONSTRAINT prod_inv_bal_equation_chk CHECK (current_qty = opening_qty + in_qty - out_qty)
);

CREATE INDEX idx_prod_inv_bal_org_branch ON public.product_inventory_balances (organization_id, branch_id);
CREATE INDEX idx_prod_inv_bal_product ON public.product_inventory_balances (product_id);

-- 19. product_inventory_movements (Finished Bread Ledger — Append-Only)
CREATE TABLE public.product_inventory_movements (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  product_id uuid NOT NULL,
  movement_type text NOT NULL CHECK (movement_type IN (
    'opening', 'production_in', 'sale_out', 'sale_void_in',
    'stale_waste_out', 'adjustment_in', 'adjustment_out'
  )),
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_cost numeric(14,4) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  balance_before integer NOT NULL,
  balance_after integer NOT NULL,
  reference_type text NOT NULL,
  reference_id uuid NOT NULL,
  idempotency_key text UNIQUE,
  created_by uuid NOT NULL REFERENCES public.profiles(id),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT prod_inv_mov_org_branch_fkey FOREIGN KEY (organization_id, branch_id)
    REFERENCES public.branches(organization_id, id),
  CONSTRAINT prod_inv_mov_org_product_fkey FOREIGN KEY (organization_id, product_id)
    REFERENCES public.products(organization_id, id)
);

CREATE INDEX idx_prod_inv_mov_org_branch_time ON public.product_inventory_movements (organization_id, branch_id, created_at DESC);
CREATE INDEX idx_prod_inv_mov_product ON public.product_inventory_movements (product_id);
CREATE INDEX idx_prod_inv_mov_created_by ON public.product_inventory_movements (created_by);

-- 20. stock_transfers
CREATE TABLE public.stock_transfers (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  transfer_number text NOT NULL,
  source_branch_id uuid NOT NULL,
  destination_branch_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'in_transit', 'received', 'partially_received', 'cancelled')),
  requested_by uuid NOT NULL REFERENCES public.profiles(id),
  approved_by uuid REFERENCES public.profiles(id),
  dispatched_by uuid REFERENCES public.profiles(id),
  received_by uuid REFERENCES public.profiles(id),
  dispatched_at timestamptz,
  received_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT stock_transfers_src_fkey FOREIGN KEY (organization_id, source_branch_id)
    REFERENCES public.branches(organization_id, id),
  CONSTRAINT stock_transfers_dst_fkey FOREIGN KEY (organization_id, destination_branch_id)
    REFERENCES public.branches(organization_id, id),
  CONSTRAINT stock_transfers_diff_branches_chk CHECK (source_branch_id <> destination_branch_id),
  CONSTRAINT stock_transfers_org_num_unique UNIQUE (organization_id, transfer_number),
  CONSTRAINT stock_transfers_org_id_unique UNIQUE (organization_id, id)
);

CREATE INDEX idx_stock_transfers_org_src ON public.stock_transfers (organization_id, source_branch_id);
CREATE INDEX idx_stock_transfers_org_dst ON public.stock_transfers (organization_id, destination_branch_id);
CREATE INDEX idx_stock_transfers_requested_by ON public.stock_transfers (requested_by);

-- 21. stock_transfer_items
CREATE TABLE public.stock_transfer_items (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL,
  transfer_id uuid NOT NULL,
  raw_material_id uuid NOT NULL,
  unit text NOT NULL CHECK (unit IN ('sack', 'kg', 'g', 'liter', 'ml', 'piece')),
  requested_qty numeric(14,3) NOT NULL CHECK (requested_qty > 0),
  dispatched_qty numeric(14,3) NOT NULL DEFAULT 0 CHECK (dispatched_qty >= 0),
  received_qty numeric(14,3) NOT NULL DEFAULT 0 CHECK (received_qty >= 0),
  discrepancy_qty numeric(14,3) GENERATED ALWAYS AS (dispatched_qty - received_qty) STORED,
  actual_weight_kg numeric(14,3),
  base_dispatched_qty numeric(14,3) NOT NULL DEFAULT 0 CHECK (base_dispatched_qty >= 0),
  base_received_qty numeric(14,3) NOT NULL DEFAULT 0 CHECK (base_received_qty >= 0),
  unit_cost numeric(14,4) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  discrepancy_status text NOT NULL DEFAULT 'none' CHECK (discrepancy_status IN ('none', 'pending_approval', 'resolved_loss', 'resolved_returned')),
  discrepancy_reason text,
  CONSTRAINT transfer_items_org_transfer_fkey FOREIGN KEY (organization_id, transfer_id)
    REFERENCES public.stock_transfers(organization_id, id) ON DELETE CASCADE,
  CONSTRAINT transfer_items_org_material_fkey FOREIGN KEY (organization_id, raw_material_id)
    REFERENCES public.raw_materials(organization_id, id),
  CONSTRAINT transfer_items_unique_material UNIQUE (transfer_id, raw_material_id)
);

CREATE INDEX idx_transfer_items_transfer ON public.stock_transfer_items (transfer_id);
CREATE INDEX idx_transfer_items_material ON public.stock_transfer_items (raw_material_id);

CREATE TRIGGER trg_inv_bal_updated_at BEFORE UPDATE ON public.inventory_balances FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_prod_inv_bal_updated_at BEFORE UPDATE ON public.product_inventory_balances FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_stock_transfers_updated_at BEFORE UPDATE ON public.stock_transfers FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
