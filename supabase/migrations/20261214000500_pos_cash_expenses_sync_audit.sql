-- ============================================================================
-- Migration 0005: Group G (POS & Cash), Group H (Expenses & Employees), Group I (Sync & Audit)
-- Tables 30..44 of 44
-- ============================================================================

-- 30. devices (created before cash_sessions and sales so they can reference it)
CREATE TABLE public.devices (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  device_code text NOT NULL,
  device_fingerprint text NOT NULL,
  device_name text NOT NULL,
  platform text NOT NULL CHECK (platform IN ('desktop', 'tablet', 'mobile')),
  registered_by uuid NOT NULL REFERENCES public.profiles(id),
  last_seen_at timestamptz,
  last_sync_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT devices_org_branch_fkey FOREIGN KEY (organization_id, branch_id)
    REFERENCES public.branches(organization_id, id),
  CONSTRAINT devices_branch_fp_unique UNIQUE (branch_id, device_fingerprint),
  CONSTRAINT devices_branch_code_unique UNIQUE (branch_id, device_code),
  CONSTRAINT devices_org_branch_id_unique UNIQUE (organization_id, branch_id, id)
);

CREATE INDEX idx_devices_org_branch ON public.devices (organization_id, branch_id);
CREATE INDEX idx_devices_last_seen ON public.devices (branch_id, last_seen_at DESC) WHERE is_active;

-- 31. cash_sessions
CREATE TABLE public.cash_sessions (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL,
  bakery_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  cashier_id uuid NOT NULL REFERENCES public.profiles(id),
  device_id uuid,
  session_number text NOT NULL,
  opened_at timestamptz NOT NULL,
  closed_at timestamptz,
  opening_cash numeric(14,2) NOT NULL DEFAULT 0 CHECK (opening_cash >= 0),
  client_expected_cash numeric(14,2),
  expected_cash numeric(14,2) NOT NULL DEFAULT 0,
  actual_cash numeric(14,2),
  variance_amount numeric(14,2),
  variance_reason text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'pending_approval', 'closed')),
  manager_approved_by uuid REFERENCES public.profiles(id),
  manager_approved_at timestamptz,
  idempotency_key text UNIQUE,
  sync_status text NOT NULL DEFAULT 'synced' CHECK (sync_status IN ('pending', 'syncing', 'synced', 'failed', 'conflict')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cash_sessions_org_bakery_branch_fkey FOREIGN KEY (organization_id, bakery_id, branch_id)
    REFERENCES public.branches(organization_id, bakery_id, id),
  CONSTRAINT cash_sessions_org_branch_device_fkey FOREIGN KEY (organization_id, branch_id, device_id)
    REFERENCES public.devices(organization_id, branch_id, id),
  CONSTRAINT cash_sessions_branch_num_unique UNIQUE (branch_id, session_number),
  CONSTRAINT cash_sessions_org_branch_id_unique UNIQUE (organization_id, branch_id, id)
);

CREATE UNIQUE INDEX idx_cash_sessions_one_open_per_cashier
  ON public.cash_sessions (branch_id, cashier_id)
  WHERE status = 'open';
CREATE INDEX idx_cash_sessions_org_branch ON public.cash_sessions (organization_id, branch_id, opened_at DESC);
CREATE INDEX idx_cash_sessions_cashier ON public.cash_sessions (cashier_id);

-- Complete FK on supplier_payments -> cash_sessions now that cash_sessions exists
ALTER TABLE public.supplier_payments
  ADD CONSTRAINT supplier_payments_org_branch_session_fkey
  FOREIGN KEY (organization_id, branch_id, cash_session_id)
  REFERENCES public.cash_sessions(organization_id, branch_id, id);
CREATE INDEX idx_supplier_payments_session ON public.supplier_payments (cash_session_id);

-- 32. sales
CREATE TABLE public.sales (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL,
  bakery_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  cash_session_id uuid NOT NULL,
  cashier_id uuid NOT NULL REFERENCES public.profiles(id),
  created_by uuid NOT NULL REFERENCES public.profiles(id),
  device_id uuid,
  sale_number text NOT NULL,
  total_quantity integer NOT NULL CHECK (total_quantity > 0),
  total_amount numeric(14,2) NOT NULL CHECK (total_amount >= 0),
  cash_received_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (cash_received_amount >= 0),
  bank_transfer_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (bank_transfer_amount >= 0),
  amount_received numeric(14,2) GENERATED ALWAYS AS (cash_received_amount + bank_transfer_amount) STORED,
  change_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (change_amount >= 0),
  remaining_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (remaining_amount >= 0),
  payment_method text NOT NULL CHECK (payment_method IN ('cash', 'bank_transfer', 'credit', 'mixed')),
  local_created_at timestamptz NOT NULL,
  server_received_at timestamptz NOT NULL DEFAULT now(),
  idempotency_key text UNIQUE NOT NULL,
  sync_status text NOT NULL DEFAULT 'synced' CHECK (sync_status IN ('pending', 'syncing', 'synced', 'failed', 'conflict')),
  is_voided boolean NOT NULL DEFAULT false,
  void_reason text,
  CONSTRAINT sales_org_bakery_branch_fkey FOREIGN KEY (organization_id, bakery_id, branch_id)
    REFERENCES public.branches(organization_id, bakery_id, id),
  CONSTRAINT sales_org_branch_session_fkey FOREIGN KEY (organization_id, branch_id, cash_session_id)
    REFERENCES public.cash_sessions(organization_id, branch_id, id),
  CONSTRAINT sales_org_branch_device_fkey FOREIGN KEY (organization_id, branch_id, device_id)
    REFERENCES public.devices(organization_id, branch_id, id),
  CONSTRAINT sales_branch_number_unique UNIQUE (branch_id, sale_number),
  CONSTRAINT sales_org_id_unique UNIQUE (organization_id, id),
  CONSTRAINT sales_org_branch_id_unique UNIQUE (organization_id, branch_id, id),
  CONSTRAINT sales_change_lte_cash_chk CHECK (change_amount <= cash_received_amount),
  CONSTRAINT sales_payment_balance_chk CHECK ((cash_received_amount - change_amount) + bank_transfer_amount + remaining_amount = total_amount)
);

CREATE INDEX idx_sales_org_branch_time_cover
  ON public.sales (organization_id, branch_id, local_created_at DESC)
  INCLUDE (total_quantity, total_amount, cash_received_amount, bank_transfer_amount, change_amount)
  WHERE NOT is_voided;
CREATE INDEX idx_sales_session ON public.sales (cash_session_id);
CREATE INDEX idx_sales_cashier ON public.sales (cashier_id);
CREATE INDEX idx_sales_device ON public.sales (device_id);

-- 33. sale_items
CREATE TABLE public.sale_items (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL,
  sale_id uuid NOT NULL,
  product_id uuid NOT NULL,
  product_price_id uuid NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price numeric(14,2) NOT NULL CHECK (unit_price > 0),
  line_total numeric(14,2) NOT NULL CHECK (line_total = quantity * unit_price),
  CONSTRAINT sale_items_org_sale_fkey FOREIGN KEY (organization_id, sale_id)
    REFERENCES public.sales(organization_id, id) ON DELETE CASCADE,
  CONSTRAINT sale_items_org_product_fkey FOREIGN KEY (organization_id, product_id)
    REFERENCES public.products(organization_id, id),
  CONSTRAINT sale_items_org_price_fkey FOREIGN KEY (organization_id, product_price_id)
    REFERENCES public.product_prices(organization_id, id)
);

CREATE INDEX idx_sale_items_sale ON public.sale_items (sale_id);
CREATE INDEX idx_sale_items_product ON public.sale_items (product_id);
CREATE INDEX idx_sale_items_price ON public.sale_items (product_price_id);

-- 34. customer_credit_receipts
CREATE TABLE public.customer_credit_receipts (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  sale_id uuid NOT NULL,
  cash_session_id uuid,
  payment_method text NOT NULL CHECK (payment_method IN ('cash', 'bank_transfer')),
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  local_created_at timestamptz NOT NULL,
  idempotency_key text UNIQUE NOT NULL,
  created_by uuid NOT NULL REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT credit_receipts_org_branch_sale_fkey FOREIGN KEY (organization_id, branch_id, sale_id)
    REFERENCES public.sales(organization_id, branch_id, id),
  CONSTRAINT credit_receipts_org_branch_session_fkey FOREIGN KEY (organization_id, branch_id, cash_session_id)
    REFERENCES public.cash_sessions(organization_id, branch_id, id)
);

CREATE INDEX idx_credit_receipts_org_branch ON public.customer_credit_receipts (organization_id, branch_id);
CREATE INDEX idx_credit_receipts_sale ON public.customer_credit_receipts (sale_id);
CREATE INDEX idx_credit_receipts_session ON public.customer_credit_receipts (cash_session_id);

-- 35. cash_transactions (Append-Only Cash Ledger)
CREATE TABLE public.cash_transactions (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  cash_session_id uuid,
  transaction_type text NOT NULL CHECK (transaction_type IN (
    'opening', 'sale_receipt', 'credit_sale_receipt', 'other_receipt',
    'purchase_payment', 'supplier_payment', 'expense_payment',
    'handover_out', 'employee_payment', 'reversal', 'adjustment'
  )),
  direction text NOT NULL CHECK (direction IN ('in', 'out')),
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  reference_type text NOT NULL,
  reference_id uuid NOT NULL,
  idempotency_key text UNIQUE,
  created_by uuid NOT NULL REFERENCES public.profiles(id),
  local_created_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  notes text,
  CONSTRAINT cash_tx_org_branch_fkey FOREIGN KEY (organization_id, branch_id)
    REFERENCES public.branches(organization_id, id),
  CONSTRAINT cash_tx_org_branch_session_fkey FOREIGN KEY (organization_id, branch_id, cash_session_id)
    REFERENCES public.cash_sessions(organization_id, branch_id, id)
);

CREATE INDEX idx_cash_tx_org_branch_time ON public.cash_transactions (organization_id, branch_id, created_at DESC);
CREATE INDEX idx_cash_tx_session ON public.cash_transactions (cash_session_id);
CREATE INDEX idx_cash_tx_ref ON public.cash_transactions (reference_type, reference_id);

-- 36. cash_handovers
CREATE TABLE public.cash_handovers (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  cash_session_id uuid NOT NULL,
  handed_over_by uuid NOT NULL REFERENCES public.profiles(id),
  received_by uuid REFERENCES public.profiles(id),
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  handover_type text NOT NULL CHECK (handover_type IN ('safe_drop', 'bank_deposit', 'manager_collection')),
  status text NOT NULL DEFAULT 'recorded' CHECK (status IN ('recorded', 'verified', 'rejected')),
  idempotency_key text UNIQUE NOT NULL,
  local_created_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  notes text,
  CONSTRAINT cash_handovers_org_branch_session_fkey FOREIGN KEY (organization_id, branch_id, cash_session_id)
    REFERENCES public.cash_sessions(organization_id, branch_id, id)
);

CREATE INDEX idx_cash_handovers_org_branch ON public.cash_handovers (organization_id, branch_id);
CREATE INDEX idx_cash_handovers_session ON public.cash_handovers (cash_session_id);

-- 37. expense_categories
CREATE TABLE public.expense_categories (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  code text NOT NULL,
  name_ar text NOT NULL,
  is_system boolean NOT NULL DEFAULT false,
  CONSTRAINT expense_cat_org_code_unique UNIQUE (organization_id, code),
  CONSTRAINT expense_cat_org_id_unique UNIQUE (organization_id, id)
);

CREATE INDEX idx_expense_categories_org ON public.expense_categories (organization_id);

-- 38. employees
CREATE TABLE public.employees (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL,
  bakery_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  profile_id uuid REFERENCES public.profiles(id),
  full_name text NOT NULL,
  job_title text NOT NULL,
  phone text,
  salary_type text NOT NULL CHECK (salary_type IN ('daily', 'weekly', 'monthly', 'per_shift')),
  base_rate numeric(14,2) NOT NULL CHECK (base_rate >= 0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  hired_at date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT employees_org_bakery_branch_fkey FOREIGN KEY (organization_id, bakery_id, branch_id)
    REFERENCES public.branches(organization_id, bakery_id, id),
  CONSTRAINT employees_org_branch_id_unique UNIQUE (organization_id, branch_id, id)
);

CREATE INDEX idx_employees_org_branch ON public.employees (organization_id, branch_id);
CREATE INDEX idx_employees_profile ON public.employees (profile_id);

-- 39. employee_payments
CREATE TABLE public.employee_payments (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  employee_id uuid NOT NULL,
  cash_session_id uuid,
  payment_source text NOT NULL CHECK (payment_source IN ('branch_cash', 'bank', 'owner_direct')),
  payment_type text NOT NULL CHECK (payment_type IN ('salary', 'advance', 'bonus', 'overtime')),
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  paid_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'approved' CHECK (status IN ('recorded', 'approved', 'rejected')),
  idempotency_key text UNIQUE NOT NULL,
  created_by uuid NOT NULL REFERENCES public.profiles(id),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT emp_payments_org_branch_emp_fkey FOREIGN KEY (organization_id, branch_id, employee_id)
    REFERENCES public.employees(organization_id, branch_id, id),
  CONSTRAINT emp_payments_org_branch_session_fkey FOREIGN KEY (organization_id, branch_id, cash_session_id)
    REFERENCES public.cash_sessions(organization_id, branch_id, id),
  CONSTRAINT emp_payments_org_branch_id_unique UNIQUE (organization_id, branch_id, id)
);

CREATE INDEX idx_emp_payments_org_branch ON public.employee_payments (organization_id, branch_id, paid_at DESC);
CREATE INDEX idx_emp_payments_employee ON public.employee_payments (employee_id);
CREATE INDEX idx_emp_payments_session ON public.employee_payments (cash_session_id);

-- 40. expenses (linked uniquely to employee_payments for wage payments to prevent double counting)
CREATE TABLE public.expenses (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL,
  bakery_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  category_id uuid NOT NULL,
  cash_session_id uuid,
  employee_payment_id uuid UNIQUE,
  expense_date timestamptz NOT NULL,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  payment_source text NOT NULL CHECK (payment_source IN ('branch_cash', 'bank', 'owner_direct')),
  description text NOT NULL,
  attachment_path text,
  status text NOT NULL DEFAULT 'recorded' CHECK (status IN ('recorded', 'approved', 'rejected')),
  idempotency_key text UNIQUE,
  created_by uuid NOT NULL REFERENCES public.profiles(id),
  approved_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT expenses_org_bakery_branch_fkey FOREIGN KEY (organization_id, bakery_id, branch_id)
    REFERENCES public.branches(organization_id, bakery_id, id),
  CONSTRAINT expenses_org_cat_fkey FOREIGN KEY (organization_id, category_id)
    REFERENCES public.expense_categories(organization_id, id),
  CONSTRAINT expenses_org_branch_session_fkey FOREIGN KEY (organization_id, branch_id, cash_session_id)
    REFERENCES public.cash_sessions(organization_id, branch_id, id),
  CONSTRAINT expenses_org_branch_emp_pay_fkey FOREIGN KEY (organization_id, branch_id, employee_payment_id)
    REFERENCES public.employee_payments(organization_id, branch_id, id)
);

CREATE INDEX idx_expenses_org_branch_date ON public.expenses (organization_id, branch_id, expense_date DESC);
CREATE INDEX idx_expenses_category ON public.expenses (category_id);
CREATE INDEX idx_expenses_session ON public.expenses (cash_session_id);

-- 41. sync_operations
CREATE TABLE public.sync_operations (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  device_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(id),
  operation_uuid uuid UNIQUE NOT NULL,
  operation_type text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  local_seq bigint NOT NULL,
  local_created_at timestamptz NOT NULL,
  server_received_at timestamptz NOT NULL DEFAULT now(),
  payload jsonb NOT NULL,
  status text NOT NULL CHECK (status IN ('synced', 'conflict')),
  retry_count integer NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
  error_message text,
  CONSTRAINT sync_ops_org_branch_device_fkey FOREIGN KEY (organization_id, branch_id, device_id)
    REFERENCES public.devices(organization_id, branch_id, id),
  CONSTRAINT sync_ops_org_id_unique UNIQUE (organization_id, id)
);

CREATE INDEX idx_sync_ops_org_branch_time ON public.sync_operations (organization_id, branch_id, server_received_at DESC);
CREATE INDEX idx_sync_ops_device_seq ON public.sync_operations (device_id, local_seq DESC);

-- 42. sync_conflicts
CREATE TABLE public.sync_conflicts (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  sync_operation_id uuid NOT NULL,
  conflict_type text NOT NULL CHECK (conflict_type IN (
    'price_mismatch', 'duplicate_shift_close', 'insufficient_stock',
    'device_clock_skew', 'inactive_branch_or_user', 'financial_rule_violation', 'tampered_payload'
  )),
  server_snapshot jsonb NOT NULL,
  client_payload jsonb NOT NULL,
  resolution_status text NOT NULL DEFAULT 'open' CHECK (resolution_status IN (
    'open', 'resolved_accept_client', 'resolved_keep_server', 'resolved_manual_adjustment', 'rejected'
  )),
  resolution_notes text,
  resolved_by uuid REFERENCES public.profiles(id),
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sync_conflicts_org_branch_fkey FOREIGN KEY (organization_id, branch_id)
    REFERENCES public.branches(organization_id, id),
  CONSTRAINT sync_conflicts_org_sync_op_fkey FOREIGN KEY (organization_id, sync_operation_id)
    REFERENCES public.sync_operations(organization_id, id)
);

CREATE INDEX idx_sync_conflicts_open ON public.sync_conflicts (organization_id, branch_id) WHERE resolution_status = 'open';
CREATE INDEX idx_sync_conflicts_op ON public.sync_conflicts (sync_operation_id);

-- 43. approvals
CREATE TABLE public.approvals (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  branch_id uuid,
  approval_type text NOT NULL CHECK (approval_type IN (
    'cash_variance', 'price_change', 'sale_void',
    'stock_adjustment', 'transfer_discrepancy', 'sync_conflict'
  )),
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  requested_by uuid NOT NULL REFERENCES public.profiles(id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  decision_by uuid REFERENCES public.profiles(id),
  decision_notes text,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT approvals_org_branch_fkey FOREIGN KEY (organization_id, branch_id)
    REFERENCES public.branches(organization_id, id)
);

CREATE INDEX idx_approvals_pending ON public.approvals (organization_id, branch_id) WHERE status = 'pending';
CREATE INDEX idx_approvals_entity ON public.approvals (entity_type, entity_id);

-- 44. audit_logs (Append-Only Immutable)
CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT private.generate_uuid_v7(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  branch_id uuid,
  actor_user_id uuid REFERENCES public.profiles(id),
  device_id uuid REFERENCES public.devices(id),
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  old_values jsonb,
  new_values jsonb,
  ip_address inet,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT audit_logs_org_branch_fkey FOREIGN KEY (organization_id, branch_id)
    REFERENCES public.branches(organization_id, id)
);

CREATE INDEX idx_audit_logs_org_branch_time ON public.audit_logs (organization_id, branch_id, created_at DESC);
CREATE INDEX idx_audit_logs_actor ON public.audit_logs (actor_user_id);
CREATE INDEX idx_audit_logs_entity ON public.audit_logs (entity_type, entity_id);
