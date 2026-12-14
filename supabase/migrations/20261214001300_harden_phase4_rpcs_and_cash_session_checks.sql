-- ============================================================================
-- Migration 0013: Harden Phase 4 RPCs & Cash Session Reconciliation Invariants
-- Fixes:
--   1. rpc_create_pos_sale: branch/date scope, branch override priority,
--      cashier session ownership, and non-negative payment amount checks.
--   2. rpc_record_cash_handover: cashier session ownership check.
--   3. rpc_record_customer_credit_receipt: mandatory open cash_session_id when cash.
--   4. rpc_approve_purchase & rpc_record_supplier_payment: mandatory open
--      cash_session_id whenever branch cash outflow occurs.
--   5. rpc_record_expense & rpc_record_employee_payment: mandatory open
--      cash_session_id whenever p_payment_source = 'branch_cash'.
-- ============================================================================

-- 1. Hardened rpc_create_pos_sale
CREATE OR REPLACE FUNCTION public.rpc_create_pos_sale(
  p_organization_id uuid,
  p_branch_id uuid,
  p_cash_session_id uuid,
  p_product_id uuid,
  p_product_price_id uuid,
  p_quantity integer,
  p_unit_price numeric,
  p_payment_method text,
  p_cash_received_amount numeric,
  p_bank_transfer_amount numeric,
  p_change_amount numeric,
  p_remaining_amount numeric,
  p_sale_number text,
  p_idempotency_key text,
  p_device_id uuid DEFAULT NULL,
  p_local_created_at timestamptz DEFAULT now()
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_sale_id uuid;
  v_branch public.branches%ROWTYPE;
  v_br_settings public.branch_settings%ROWTYPE;
  v_cs public.cash_sessions%ROWTYPE;
  v_price public.product_prices%ROWTYPE;
  v_total numeric(14,2);
  v_net_cash numeric(14,2);
  v_pbal public.product_inventory_balances%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT private.has_permission(p_organization_id, p_branch_id, 'pos:sell') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_cash_received_amount < 0 OR p_bank_transfer_amount < 0 OR p_change_amount < 0 OR p_remaining_amount < 0 THEN
    RAISE EXCEPTION 'Payment amounts cannot be negative';
  END IF;

  -- Idempotency check
  SELECT id INTO v_sale_id FROM public.sales WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN
    RETURN v_sale_id;
  END IF;

  SELECT * INTO v_branch FROM public.branches
  WHERE id = p_branch_id AND organization_id = p_organization_id AND status = 'active';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active branch not found';
  END IF;

  SELECT * INTO v_br_settings FROM public.branch_settings
  WHERE organization_id = p_organization_id AND branch_id = p_branch_id;

  IF p_payment_method IN ('bank_transfer', 'mixed') AND p_bank_transfer_amount > 0 AND NOT COALESCE(v_br_settings.allow_bank_transfer_pos, true) THEN
    RAISE EXCEPTION 'Bank transfer POS is disabled for this branch';
  END IF;
  IF (p_payment_method = 'credit' OR p_remaining_amount > 0) AND NOT COALESCE(v_br_settings.allow_credit_sales, false) THEN
    RAISE EXCEPTION 'Credit sales are disabled for this branch';
  END IF;

  SELECT * INTO v_cs FROM public.cash_sessions
  WHERE id = p_cash_session_id AND organization_id = p_organization_id AND branch_id = p_branch_id AND status = 'open'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Open cash session not found for this branch';
  END IF;

  IF v_cs.cashier_id <> v_uid AND NOT private.has_permission(p_organization_id, p_branch_id, 'shift:approve') THEN
    RAISE EXCEPTION 'Cash session belongs to another cashier' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_price FROM public.product_prices
  WHERE id = p_product_price_id
    AND organization_id = p_organization_id
    AND product_id = p_product_id
    AND (branch_id IS NULL OR branch_id = p_branch_id)
    AND is_active = true
    AND approval_status = 'approved'
    AND effective_from <= p_local_created_at
    AND (effective_to IS NULL OR effective_to > p_local_created_at);
  IF NOT FOUND OR v_price.unit_price <> p_unit_price THEN
    RAISE EXCEPTION 'Invalid, expired, wrong-branch, or mismatched authoritative product price';
  END IF;

  IF v_price.branch_id IS NULL AND EXISTS (
    SELECT 1 FROM public.product_prices bp
    WHERE bp.organization_id = p_organization_id
      AND bp.product_id = p_product_id
      AND bp.branch_id = p_branch_id
      AND bp.is_active = true
      AND bp.approval_status = 'approved'
      AND bp.effective_from <= p_local_created_at
      AND (bp.effective_to IS NULL OR bp.effective_to > p_local_created_at)
  ) THEN
    RAISE EXCEPTION 'Branch has an active branch-specific price override that must be used';
  END IF;

  IF p_quantity <= 0 THEN
    RAISE EXCEPTION 'Quantity must be positive';
  END IF;

  v_total := round(p_quantity * p_unit_price, 2);
  IF p_change_amount > p_cash_received_amount THEN
    RAISE EXCEPTION 'Change amount cannot exceed cash received';
  END IF;

  v_net_cash := round(p_cash_received_amount - p_change_amount, 2);
  IF round(v_net_cash + p_bank_transfer_amount + p_remaining_amount, 2) <> v_total THEN
    RAISE EXCEPTION 'Payment breakdown does not balance total sale amount';
  END IF;

  v_sale_id := private.generate_uuid_v7();

  INSERT INTO public.sales (
    id, organization_id, bakery_id, branch_id, cash_session_id, cashier_id, created_by, device_id,
    sale_number, total_quantity, total_amount, cash_received_amount, bank_transfer_amount,
    change_amount, remaining_amount, payment_method, local_created_at, server_received_at,
    idempotency_key, sync_status
  ) VALUES (
    v_sale_id, p_organization_id, v_branch.bakery_id, p_branch_id, p_cash_session_id, v_uid, v_uid, p_device_id,
    p_sale_number, p_quantity, v_total, p_cash_received_amount, p_bank_transfer_amount,
    p_change_amount, p_remaining_amount, p_payment_method, p_local_created_at, now(),
    p_idempotency_key, 'synced'
  );

  INSERT INTO public.sale_items (
    organization_id, sale_id, product_id, product_price_id, quantity, unit_price, line_total
  ) VALUES (
    p_organization_id, v_sale_id, p_product_id, v_price.id, p_quantity, p_unit_price, v_total
  );

  INSERT INTO public.product_inventory_balances (organization_id, branch_id, product_id)
  VALUES (p_organization_id, p_branch_id, p_product_id)
  ON CONFLICT (branch_id, product_id) DO NOTHING;

  SELECT * INTO v_pbal FROM public.product_inventory_balances
  WHERE branch_id = p_branch_id AND product_id = p_product_id FOR UPDATE;

  UPDATE public.product_inventory_balances
  SET out_qty = out_qty + p_quantity, current_qty = current_qty - p_quantity
  WHERE id = v_pbal.id;

  INSERT INTO public.product_inventory_movements (
    organization_id, branch_id, product_id, movement_type, quantity, unit_cost,
    balance_before, balance_after, reference_type, reference_id, idempotency_key, created_by
  ) VALUES (
    p_organization_id, p_branch_id, p_product_id, 'sale_out', p_quantity, v_pbal.avg_unit_cost,
    v_pbal.current_qty, v_pbal.current_qty - p_quantity, 'sales', v_sale_id,
    'sale_bread:' || p_idempotency_key, v_uid
  );

  IF v_net_cash > 0 THEN
    INSERT INTO public.cash_transactions (
      organization_id, branch_id, cash_session_id, transaction_type, direction,
      amount, reference_type, reference_id, idempotency_key, created_by, local_created_at
    ) VALUES (
      p_organization_id, p_branch_id, p_cash_session_id, 'sale_receipt', 'in',
      v_net_cash, 'sales', v_sale_id, 'sale_cash:' || p_idempotency_key, v_uid, p_local_created_at
    );
  END IF;

  PERFORM private.write_audit_log(
    p_organization_id, p_branch_id, v_uid, p_device_id,
    'POS_SALE_CREATED', 'sales', v_sale_id, NULL,
    jsonb_build_object('sale_number', p_sale_number, 'quantity', p_quantity, 'total', v_total, 'method', p_payment_method)
  );

  RETURN v_sale_id;
END;
$$;

-- 2. Hardened rpc_record_cash_handover (session ownership)
CREATE OR REPLACE FUNCTION public.rpc_record_cash_handover(
  p_organization_id uuid,
  p_branch_id uuid,
  p_cash_session_id uuid,
  p_amount numeric,
  p_handover_type text,
  p_idempotency_key text,
  p_notes text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ho_id uuid;
  v_cs public.cash_sessions%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT (
    private.has_permission(p_organization_id, p_branch_id, 'pos:sell')
    OR private.has_permission(p_organization_id, p_branch_id, 'shift:approve')
  ) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT id INTO v_ho_id FROM public.cash_handovers WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN RETURN v_ho_id; END IF;

  SELECT * INTO v_cs FROM public.cash_sessions
  WHERE id = p_cash_session_id AND organization_id = p_organization_id AND branch_id = p_branch_id AND status = 'open'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Open cash session not found';
  END IF;

  IF v_cs.cashier_id <> v_uid AND NOT private.has_permission(p_organization_id, p_branch_id, 'shift:approve') THEN
    RAISE EXCEPTION 'Cash session belongs to another cashier' USING ERRCODE = '42501';
  END IF;

  IF p_amount <= 0 THEN
    RAISE EXCEPTION 'Handover amount must be positive';
  END IF;

  INSERT INTO public.cash_handovers (
    organization_id, branch_id, cash_session_id, handed_over_by,
    amount, handover_type, status, idempotency_key, local_created_at, notes
  ) VALUES (
    p_organization_id, p_branch_id, p_cash_session_id, v_uid,
    p_amount, p_handover_type, 'recorded', p_idempotency_key, now(), p_notes
  ) RETURNING id INTO v_ho_id;

  INSERT INTO public.cash_transactions (
    organization_id, branch_id, cash_session_id, transaction_type, direction,
    amount, reference_type, reference_id, idempotency_key, created_by, local_created_at, notes
  ) VALUES (
    p_organization_id, p_branch_id, p_cash_session_id, 'handover_out', 'out',
    p_amount, 'cash_handovers', v_ho_id, 'ho_cash:' || p_idempotency_key, v_uid, now(), p_notes
  );

  PERFORM private.write_audit_log(
    p_organization_id, p_branch_id, v_uid, NULL,
    'CASH_HANDOVER_RECORDED', 'cash_handovers', v_ho_id, NULL,
    jsonb_build_object('amount', p_amount, 'handover_type', p_handover_type)
  );

  RETURN v_ho_id;
END;
$$;

-- 3. Hardened rpc_record_customer_credit_receipt (open session required when cash)
CREATE OR REPLACE FUNCTION public.rpc_record_customer_credit_receipt(
  p_organization_id uuid,
  p_branch_id uuid,
  p_sale_id uuid,
  p_cash_session_id uuid,
  p_payment_method text,
  p_amount numeric,
  p_idempotency_key text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_rec_id uuid;
  v_sale public.sales%ROWTYPE;
  v_cs public.cash_sessions%ROWTYPE;
  v_already_collected numeric(14,2);
BEGIN
  IF v_uid IS NULL OR NOT (
    private.has_permission(p_organization_id, p_branch_id, 'pos:sell')
    OR private.has_permission(p_organization_id, p_branch_id, 'shift:approve')
  ) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_payment_method NOT IN ('cash', 'bank_transfer') THEN
    RAISE EXCEPTION 'Unsupported credit receipt payment method %', p_payment_method;
  END IF;

  SELECT id INTO v_rec_id FROM public.customer_credit_receipts WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN RETURN v_rec_id; END IF;

  SELECT * INTO v_sale FROM public.sales
  WHERE id = p_sale_id AND organization_id = p_organization_id AND branch_id = p_branch_id
  FOR UPDATE;
  IF NOT FOUND OR v_sale.is_voided THEN
    RAISE EXCEPTION 'Valid non-voided credit sale not found';
  END IF;

  IF p_payment_method = 'cash' THEN
    IF p_cash_session_id IS NULL THEN
      RAISE EXCEPTION 'Open cash_session_id is required when collecting credit in cash';
    END IF;
    SELECT * INTO v_cs FROM public.cash_sessions
    WHERE id = p_cash_session_id AND organization_id = p_organization_id AND branch_id = p_branch_id AND status = 'open'
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Open cash session % not found for branch', p_cash_session_id;
    END IF;
    IF v_cs.cashier_id <> v_uid AND NOT private.has_permission(p_organization_id, p_branch_id, 'shift:approve') THEN
      RAISE EXCEPTION 'Cash session belongs to another cashier' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT COALESCE(SUM(amount), 0.00) INTO v_already_collected
  FROM public.customer_credit_receipts WHERE sale_id = p_sale_id;

  IF p_amount <= 0 OR (v_already_collected + p_amount) > v_sale.remaining_amount THEN
    RAISE EXCEPTION 'Receipt amount exceeds uncollected credit balance';
  END IF;

  INSERT INTO public.customer_credit_receipts (
    organization_id, branch_id, sale_id, cash_session_id,
    payment_method, amount, local_created_at, idempotency_key, created_by
  ) VALUES (
    p_organization_id, p_branch_id, p_sale_id,
    CASE WHEN p_payment_method = 'cash' THEN p_cash_session_id ELSE NULL END,
    p_payment_method, p_amount, now(), p_idempotency_key, v_uid
  ) RETURNING id INTO v_rec_id;

  IF p_payment_method = 'cash' THEN
    INSERT INTO public.cash_transactions (
      organization_id, branch_id, cash_session_id, transaction_type, direction,
      amount, reference_type, reference_id, idempotency_key, created_by, local_created_at, notes
    ) VALUES (
      p_organization_id, p_branch_id, p_cash_session_id, 'credit_sale_receipt', 'in',
      p_amount, 'customer_credit_receipts', v_rec_id, 'credit_rec:' || p_idempotency_key,
      v_uid, now(), 'تحصيل مبيعات آجل #' || v_sale.sale_number
    );
  END IF;

  PERFORM private.write_audit_log(
    p_organization_id, p_branch_id, v_uid, NULL,
    'CREDIT_RECEIPT_RECORDED', 'customer_credit_receipts', v_rec_id, NULL,
    jsonb_build_object('sale_id', p_sale_id, 'amount', p_amount, 'payment_method', p_payment_method)
  );

  RETURN v_rec_id;
END;
$$;

-- 4. Hardened rpc_approve_purchase (open cash session required if initial_paid_amount > 0)
CREATE OR REPLACE FUNCTION public.rpc_approve_purchase(
  p_purchase_id uuid,
  p_cash_session_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_p public.purchases%ROWTYPE;
  v_item record;
  v_bal public.inventory_balances%ROWTYPE;
  v_base_qty numeric(14,3);
  v_unit_cost_base numeric(14,4);
  v_new_qty numeric(14,3);
  v_new_avg_cost numeric(14,4);
  v_remaining numeric(14,2);
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_p FROM public.purchases WHERE id = p_purchase_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Purchase not found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT private.has_permission(v_p.organization_id, v_p.branch_id, 'purchase:approve') THEN
    RAISE EXCEPTION 'Missing purchase:approve permission' USING ERRCODE = '42501';
  END IF;

  IF v_p.status <> 'draft' THEN
    RAISE EXCEPTION 'Purchase % is already %', p_purchase_id, v_p.status;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.purchase_items WHERE purchase_id = p_purchase_id) THEN
    RAISE EXCEPTION 'Purchase must have at least one item';
  END IF;

  IF v_p.initial_paid_amount > 0 THEN
    IF p_cash_session_id IS NULL THEN
      RAISE EXCEPTION 'Open cash_session_id is required when initial_paid_amount > 0';
    END IF;
    PERFORM 1 FROM public.cash_sessions
    WHERE id = p_cash_session_id AND organization_id = v_p.organization_id AND branch_id = v_p.branch_id AND status = 'open'
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Open cash session % not found for branch', p_cash_session_id;
    END IF;
  END IF;

  FOR v_item IN
    SELECT pi.*, rm.base_unit, rm.requires_actual_weight
    FROM public.purchase_items pi
    JOIN public.raw_materials rm ON rm.id = pi.raw_material_id
    WHERE pi.purchase_id = p_purchase_id
    ORDER BY pi.raw_material_id
  LOOP
    IF v_item.requires_actual_weight AND v_item.unit = 'sack' AND (v_item.actual_weight_kg IS NULL OR v_item.actual_weight_kg <= 0) THEN
      RAISE EXCEPTION 'Actual weight in kg is required for sack material %', v_item.raw_material_id;
    END IF;

    v_base_qty := private.convert_to_base_unit(v_item.quantity, v_item.unit, v_item.base_unit, v_item.actual_weight_kg);
    v_unit_cost_base := round(v_item.line_total / v_base_qty, 4);

    INSERT INTO public.inventory_balances (organization_id, branch_id, raw_material_id)
    VALUES (v_p.organization_id, v_p.branch_id, v_item.raw_material_id)
    ON CONFLICT (branch_id, raw_material_id) DO NOTHING;

    SELECT * INTO v_bal
    FROM public.inventory_balances
    WHERE branch_id = v_p.branch_id AND raw_material_id = v_item.raw_material_id
    FOR UPDATE;

    v_new_qty := v_bal.current_qty + v_base_qty;
    IF v_new_qty > 0 THEN
      v_new_avg_cost := round(((v_bal.current_qty * v_bal.avg_unit_cost) + v_item.line_total) / v_new_qty, 4);
    ELSE
      v_new_avg_cost := v_unit_cost_base;
    END IF;

    UPDATE public.inventory_balances
    SET in_qty = in_qty + v_base_qty,
        current_qty = v_new_qty,
        avg_unit_cost = v_new_avg_cost
    WHERE id = v_bal.id;

    INSERT INTO public.inventory_movements (
      organization_id, branch_id, raw_material_id, movement_type,
      quantity, input_qty, input_unit, actual_weight_kg, unit_cost,
      balance_before, balance_after, reference_type, reference_id,
      idempotency_key, created_by
    ) VALUES (
      v_p.organization_id, v_p.branch_id, v_item.raw_material_id, 'purchase_in',
      v_base_qty, v_item.quantity, v_item.unit, v_item.actual_weight_kg, v_unit_cost_base,
      v_bal.current_qty, v_new_qty, 'purchases', v_p.id,
      'purchase:' || v_p.id::text || ':item:' || v_item.id::text, v_uid
    );
  END LOOP;

  IF v_p.initial_paid_amount > 0 THEN
    INSERT INTO public.cash_transactions (
      organization_id, branch_id, cash_session_id, transaction_type, direction,
      amount, reference_type, reference_id, idempotency_key, created_by, notes
    ) VALUES (
      v_p.organization_id, v_p.branch_id, p_cash_session_id, 'purchase_payment', 'out',
      v_p.initial_paid_amount, 'purchases', v_p.id, 'purchase_cash:' || v_p.id::text,
      v_uid, 'سداد فاتورة شراء ' || v_p.invoice_number
    );
  END IF;

  v_remaining := v_p.total_amount - v_p.initial_paid_amount;
  IF v_remaining > 0 THEN
    UPDATE public.suppliers
    SET outstanding_balance = outstanding_balance + v_remaining
    WHERE id = v_p.supplier_id AND organization_id = v_p.organization_id;
  END IF;

  UPDATE public.purchases
  SET status = 'approved', approved_by = v_uid, approved_at = now()
  WHERE id = v_p.id;

  PERFORM private.write_audit_log(
    v_p.organization_id, v_p.branch_id, v_uid, NULL,
    'PURCHASE_APPROVED', 'purchases', v_p.id, NULL,
    jsonb_build_object('total_amount', v_p.total_amount, 'initial_paid', v_p.initial_paid_amount, 'remaining', v_remaining)
  );
END;
$$;

-- 5. Hardened rpc_record_supplier_payment (open cash session required when branch_cash)
CREATE OR REPLACE FUNCTION public.rpc_record_supplier_payment(
  p_organization_id uuid,
  p_branch_id uuid,
  p_supplier_id uuid,
  p_purchase_id uuid,
  p_cash_session_id uuid,
  p_payment_source text,
  p_amount numeric,
  p_idempotency_key text,
  p_notes text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_bakery_id uuid;
  v_sup public.suppliers%ROWTYPE;
  v_pur public.purchases%ROWTYPE;
  v_pay_id uuid;
BEGIN
  IF v_uid IS NULL OR NOT private.has_permission(p_organization_id, p_branch_id, 'purchase:approve') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT id INTO v_pay_id FROM public.supplier_payments WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN
    RETURN v_pay_id;
  END IF;

  IF p_payment_source = 'branch_cash' THEN
    IF p_cash_session_id IS NULL THEN
      RAISE EXCEPTION 'Open cash_session_id is required when paying supplier from branch_cash';
    END IF;
    PERFORM 1 FROM public.cash_sessions
    WHERE id = p_cash_session_id AND organization_id = p_organization_id AND branch_id = p_branch_id AND status = 'open'
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Open cash session % not found for branch', p_cash_session_id;
    END IF;
  END IF;

  SELECT bakery_id INTO v_bakery_id FROM public.branches WHERE id = p_branch_id AND organization_id = p_organization_id;
  SELECT * INTO v_sup FROM public.suppliers WHERE id = p_supplier_id AND organization_id = p_organization_id FOR UPDATE;
  IF NOT FOUND OR v_sup.outstanding_balance < p_amount THEN
    RAISE EXCEPTION 'Payment amount exceeds supplier outstanding balance';
  END IF;

  IF p_purchase_id IS NOT NULL THEN
    SELECT * INTO v_pur FROM public.purchases WHERE id = p_purchase_id AND branch_id = p_branch_id AND supplier_id = p_supplier_id FOR UPDATE;
    IF NOT FOUND OR v_pur.status <> 'approved' OR v_pur.remaining_amount < p_amount THEN
      RAISE EXCEPTION 'Invalid purchase or amount exceeds purchase remaining balance';
    END IF;
    UPDATE public.purchases SET settled_later_amount = settled_later_amount + p_amount WHERE id = v_pur.id;
  END IF;

  INSERT INTO public.supplier_payments (
    organization_id, bakery_id, branch_id, supplier_id, purchase_id, cash_session_id,
    payment_source, amount, paid_at, idempotency_key, created_by, notes
  ) VALUES (
    p_organization_id, v_bakery_id, p_branch_id, p_supplier_id, p_purchase_id,
    CASE WHEN p_payment_source = 'branch_cash' THEN p_cash_session_id ELSE NULL END,
    p_payment_source, p_amount, now(), p_idempotency_key, v_uid, p_notes
  ) RETURNING id INTO v_pay_id;

  UPDATE public.suppliers SET outstanding_balance = outstanding_balance - p_amount WHERE id = v_sup.id;

  IF p_payment_source = 'branch_cash' THEN
    INSERT INTO public.cash_transactions (
      organization_id, branch_id, cash_session_id, transaction_type, direction,
      amount, reference_type, reference_id, idempotency_key, created_by, notes
    ) VALUES (
      p_organization_id, p_branch_id, p_cash_session_id, 'supplier_payment', 'out',
      p_amount, 'supplier_payments', v_pay_id, 'sup_pay:' || p_idempotency_key, v_uid, p_notes
    );
  END IF;

  PERFORM private.write_audit_log(p_org_id := p_organization_id, p_branch_id := p_branch_id, p_actor_user_id := v_uid, p_device_id := NULL, p_action := 'SUPPLIER_PAYMENT', p_entity_type := 'supplier_payments', p_entity_id := v_pay_id, p_old_values := NULL, p_new_values := jsonb_build_object('amount', p_amount, 'supplier_id', p_supplier_id));
  RETURN v_pay_id;
END;
$$;

-- 6. Hardened rpc_record_expense (open cash session required when branch_cash)
CREATE OR REPLACE FUNCTION public.rpc_record_expense(
  p_organization_id uuid,
  p_branch_id uuid,
  p_category_id uuid,
  p_cash_session_id uuid,
  p_expense_date timestamptz,
  p_amount numeric,
  p_payment_source text,
  p_description text,
  p_idempotency_key text,
  p_attachment_path text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_bakery_id uuid;
  v_cat_code text;
  v_exp_id uuid;
BEGIN
  IF v_uid IS NULL OR NOT private.has_permission(p_organization_id, p_branch_id, 'expense:manage') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT id INTO v_exp_id FROM public.expenses WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN RETURN v_exp_id; END IF;

  IF p_payment_source = 'branch_cash' THEN
    IF p_cash_session_id IS NULL THEN
      RAISE EXCEPTION 'Open cash_session_id is required for branch_cash expense';
    END IF;
    PERFORM 1 FROM public.cash_sessions
    WHERE id = p_cash_session_id AND organization_id = p_organization_id AND branch_id = p_branch_id AND status = 'open'
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Open cash session % not found for branch', p_cash_session_id;
    END IF;
  END IF;

  SELECT code INTO v_cat_code FROM public.expense_categories WHERE id = p_category_id AND organization_id = p_organization_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Expense category not found'; END IF;
  IF v_cat_code = 'wages' THEN
    RAISE EXCEPTION 'Wages must be recorded via rpc_record_employee_payment to avoid double counting';
  END IF;

  SELECT bakery_id INTO v_bakery_id FROM public.branches WHERE id = p_branch_id AND organization_id = p_organization_id;

  INSERT INTO public.expenses (
    organization_id, bakery_id, branch_id, category_id, cash_session_id,
    expense_date, amount, payment_source, description, attachment_path,
    status, idempotency_key, created_by, approved_by
  ) VALUES (
    p_organization_id, v_bakery_id, p_branch_id, p_category_id,
    CASE WHEN p_payment_source = 'branch_cash' THEN p_cash_session_id ELSE NULL END,
    p_expense_date, p_amount, p_payment_source, p_description, p_attachment_path,
    'approved', p_idempotency_key, v_uid, v_uid
  ) RETURNING id INTO v_exp_id;

  IF p_payment_source = 'branch_cash' THEN
    INSERT INTO public.cash_transactions (
      organization_id, branch_id, cash_session_id, transaction_type, direction,
      amount, reference_type, reference_id, idempotency_key, created_by, local_created_at, notes
    ) VALUES (
      p_organization_id, p_branch_id, p_cash_session_id, 'expense_payment', 'out',
      p_amount, 'expenses', v_exp_id, 'exp_cash:' || p_idempotency_key, v_uid, p_expense_date, p_description
    );
  END IF;

  PERFORM private.write_audit_log(p_organization_id, p_branch_id, v_uid, NULL, 'EXPENSE_RECORDED', 'expenses', v_exp_id, NULL, jsonb_build_object('amount', p_amount, 'source', p_payment_source));
  RETURN v_exp_id;
END;
$$;

-- 7. Hardened rpc_record_employee_payment (open cash session required when branch_cash)
CREATE OR REPLACE FUNCTION public.rpc_record_employee_payment(
  p_organization_id uuid,
  p_branch_id uuid,
  p_employee_id uuid,
  p_cash_session_id uuid,
  p_payment_source text,
  p_payment_type text,
  p_amount numeric,
  p_paid_at timestamptz,
  p_idempotency_key text,
  p_notes text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_bakery_id uuid;
  v_wages_cat_id uuid;
  v_emp_name text;
  v_pay_id uuid;
BEGIN
  IF v_uid IS NULL OR NOT private.has_permission(p_organization_id, p_branch_id, 'expense:manage') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT id INTO v_pay_id FROM public.employee_payments WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN RETURN v_pay_id; END IF;

  IF p_payment_source = 'branch_cash' THEN
    IF p_cash_session_id IS NULL THEN
      RAISE EXCEPTION 'Open cash_session_id is required for branch_cash employee payment';
    END IF;
    PERFORM 1 FROM public.cash_sessions
    WHERE id = p_cash_session_id AND organization_id = p_organization_id AND branch_id = p_branch_id AND status = 'open'
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Open cash session % not found for branch', p_cash_session_id;
    END IF;
  END IF;

  SELECT bakery_id INTO v_bakery_id FROM public.branches WHERE id = p_branch_id AND organization_id = p_organization_id;
  SELECT full_name INTO v_emp_name FROM public.employees WHERE id = p_employee_id AND branch_id = p_branch_id AND organization_id = p_organization_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Employee not found in branch'; END IF;

  SELECT id INTO v_wages_cat_id FROM public.expense_categories WHERE organization_id = p_organization_id AND code = 'wages';
  IF NOT FOUND THEN RAISE EXCEPTION 'System wages category missing'; END IF;

  INSERT INTO public.employee_payments (
    organization_id, branch_id, employee_id, cash_session_id,
    payment_source, payment_type, amount, paid_at, status, idempotency_key, created_by, notes
  ) VALUES (
    p_organization_id, p_branch_id, p_employee_id,
    CASE WHEN p_payment_source = 'branch_cash' THEN p_cash_session_id ELSE NULL END,
    p_payment_source, p_payment_type, p_amount, p_paid_at, 'approved', p_idempotency_key, v_uid, p_notes
  ) RETURNING id INTO v_pay_id;

  INSERT INTO public.expenses (
    organization_id, bakery_id, branch_id, category_id, cash_session_id, employee_payment_id,
    expense_date, amount, payment_source, description, status, idempotency_key, created_by, approved_by
  ) VALUES (
    p_organization_id, v_bakery_id, p_branch_id, v_wages_cat_id,
    CASE WHEN p_payment_source = 'branch_cash' THEN p_cash_session_id ELSE NULL END,
    v_pay_id, p_paid_at, p_amount, p_payment_source, 'صرف (' || p_payment_type || ') للموظف: ' || v_emp_name,
    'approved', 'emp_exp:' || p_idempotency_key, v_uid, v_uid
  );

  IF p_payment_source = 'branch_cash' THEN
    INSERT INTO public.cash_transactions (
      organization_id, branch_id, cash_session_id, transaction_type, direction,
      amount, reference_type, reference_id, idempotency_key, created_by, local_created_at, notes
    ) VALUES (
      p_organization_id, p_branch_id, p_cash_session_id, 'employee_payment', 'out',
      p_amount, 'employee_payments', v_pay_id, 'emp_cash:' || p_idempotency_key, v_uid, p_paid_at, p_notes
    );
  END IF;

  PERFORM private.write_audit_log(p_organization_id, p_branch_id, v_uid, NULL, 'EMPLOYEE_PAYMENT', 'employee_payments', v_pay_id, NULL, jsonb_build_object('employee_id', p_employee_id, 'amount', p_amount));
  RETURN v_pay_id;
END;
$$;
