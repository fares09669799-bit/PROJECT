-- ============================================================================
-- Migration 0012: Phase 4 Operational Atomic RPCs
-- Covers: Online POS Sale, Cash Handover, Credit Sale Receipt Collection,
-- Raw Material Adjustments/Waste, Finished Bread Stale Waste, Sale Void Request
-- All SECURITY DEFINER functions enforce auth.uid() and RBAC permissions internally.
-- ============================================================================

-- 1. Online POS Sale (Atomic: Sales + Sale Items + Finished Bread Deduction + Net Cash Ledger)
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

  SELECT * INTO v_price FROM public.product_prices
  WHERE id = p_product_price_id
    AND organization_id = p_organization_id
    AND product_id = p_product_id
    AND is_active = true
    AND approval_status = 'approved';
  IF NOT FOUND OR v_price.unit_price <> p_unit_price THEN
    RAISE EXCEPTION 'Invalid or mismatched authoritative product price';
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

  -- Deduct finished bread inventory atomically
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

  -- Append net cash only into cash_transactions (STRICTLY excludes bank_transfer)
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

-- 2. Record Cash Handover Online (Atomic: cash_handovers + cash_transactions handover_out)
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
BEGIN
  IF v_uid IS NULL OR NOT (
    private.has_permission(p_organization_id, p_branch_id, 'pos:sell')
    OR private.has_permission(p_organization_id, p_branch_id, 'shift:approve')
  ) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT id INTO v_ho_id FROM public.cash_handovers WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN RETURN v_ho_id; END IF;

  PERFORM 1 FROM public.cash_sessions
  WHERE id = p_cash_session_id AND organization_id = p_organization_id AND branch_id = p_branch_id AND status = 'open'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Open cash session not found';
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

-- 3. Collect Customer Credit Sale Receipt (Preserves immutable sales ledger; cash goes to cash_transactions)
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
  v_already_collected numeric(14,2);
BEGIN
  IF v_uid IS NULL OR NOT (
    private.has_permission(p_organization_id, p_branch_id, 'pos:sell')
    OR private.has_permission(p_organization_id, p_branch_id, 'shift:approve')
  ) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT id INTO v_rec_id FROM public.customer_credit_receipts WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN RETURN v_rec_id; END IF;

  SELECT * INTO v_sale FROM public.sales
  WHERE id = p_sale_id AND organization_id = p_organization_id AND branch_id = p_branch_id
  FOR UPDATE;
  IF NOT FOUND OR v_sale.is_voided THEN
    RAISE EXCEPTION 'Valid non-voided credit sale not found';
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
    p_organization_id, p_branch_id, p_sale_id, p_cash_session_id,
    p_payment_method, p_amount, now(), p_idempotency_key, v_uid
  ) RETURNING id INTO v_rec_id;

  -- Only cash collection enters the physical cash drawer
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

-- 4. Raw Material Inventory Adjustment / Opening / Waste (Atomic Ledger)
CREATE OR REPLACE FUNCTION public.rpc_record_inventory_adjustment(
  p_organization_id uuid,
  p_branch_id uuid,
  p_raw_material_id uuid,
  p_movement_type text,
  p_input_qty numeric,
  p_input_unit text,
  p_actual_weight_kg numeric,
  p_unit_cost numeric,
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
  v_mov_id uuid;
  v_rm public.raw_materials%ROWTYPE;
  v_bal public.inventory_balances%ROWTYPE;
  v_base_qty numeric(14,3);
  v_new_qty numeric(14,3);
  v_new_avg numeric(14,4);
  v_effective_cost numeric(14,4);
BEGIN
  IF v_uid IS NULL OR NOT private.has_permission(p_organization_id, p_branch_id, 'inventory:adjust') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_movement_type NOT IN ('opening', 'waste_out', 'adjustment_in', 'adjustment_out') THEN
    RAISE EXCEPTION 'Unsupported movement_type %', p_movement_type;
  END IF;

  SELECT id INTO v_mov_id FROM public.inventory_movements WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN RETURN v_mov_id; END IF;

  SELECT * INTO v_rm FROM public.raw_materials
  WHERE id = p_raw_material_id AND organization_id = p_organization_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Raw material not found'; END IF;

  v_base_qty := private.convert_to_base_unit(p_input_qty, p_input_unit, v_rm.base_unit, p_actual_weight_kg);

  INSERT INTO public.inventory_balances (organization_id, branch_id, raw_material_id, reorder_level)
  VALUES (p_organization_id, p_branch_id, p_raw_material_id, v_rm.reorder_level_default)
  ON CONFLICT (branch_id, raw_material_id) DO NOTHING;

  SELECT * INTO v_bal FROM public.inventory_balances
  WHERE branch_id = p_branch_id AND raw_material_id = p_raw_material_id FOR UPDATE;

  IF p_movement_type IN ('opening', 'adjustment_in') THEN
    v_effective_cost := COALESCE(NULLIF(p_unit_cost, 0), v_bal.avg_unit_cost, 0);
    v_new_qty := v_bal.current_qty + v_base_qty;
    v_new_avg := CASE
      WHEN v_new_qty > 0 THEN round(((v_bal.current_qty * v_bal.avg_unit_cost) + (v_base_qty * v_effective_cost)) / v_new_qty, 4)
      ELSE v_effective_cost
    END;

    IF p_movement_type = 'opening' THEN
      UPDATE public.inventory_balances
      SET opening_qty = opening_qty + v_base_qty, current_qty = v_new_qty, avg_unit_cost = v_new_avg
      WHERE id = v_bal.id;
    ELSE
      UPDATE public.inventory_balances
      SET in_qty = in_qty + v_base_qty, current_qty = v_new_qty, avg_unit_cost = v_new_avg
      WHERE id = v_bal.id;
    END IF;
  ELSE
    IF v_bal.current_qty < v_base_qty THEN
      RAISE EXCEPTION 'Insufficient raw material balance for %', p_movement_type;
    END IF;
    v_effective_cost := v_bal.avg_unit_cost;
    v_new_qty := v_bal.current_qty - v_base_qty;
    UPDATE public.inventory_balances
    SET out_qty = out_qty + v_base_qty, current_qty = v_new_qty
    WHERE id = v_bal.id;
  END IF;

  INSERT INTO public.inventory_movements (
    organization_id, branch_id, raw_material_id, movement_type,
    quantity, input_qty, input_unit, actual_weight_kg, unit_cost,
    balance_before, balance_after, reference_type, reference_id,
    idempotency_key, created_by, notes
  ) VALUES (
    p_organization_id, p_branch_id, p_raw_material_id, p_movement_type,
    v_base_qty, p_input_qty, p_input_unit, p_actual_weight_kg, v_effective_cost,
    v_bal.current_qty, v_new_qty, 'inventory_adjustments', v_bal.id,
    p_idempotency_key, v_uid, p_notes
  ) RETURNING id INTO v_mov_id;

  PERFORM private.write_audit_log(
    p_organization_id, p_branch_id, v_uid, NULL,
    'INVENTORY_ADJUSTMENT', 'inventory_movements', v_mov_id, NULL,
    jsonb_build_object('movement_type', p_movement_type, 'base_qty', v_base_qty)
  );

  RETURN v_mov_id;
END;
$$;

-- 5. Finished Bread Stale Waste / Adjustment (Atomic Product Inventory Ledger)
CREATE OR REPLACE FUNCTION public.rpc_record_bread_waste(
  p_organization_id uuid,
  p_branch_id uuid,
  p_product_id uuid,
  p_movement_type text,
  p_quantity integer,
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
  v_mov_id uuid;
  v_pbal public.product_inventory_balances%ROWTYPE;
  v_new_qty integer;
BEGIN
  IF v_uid IS NULL OR NOT private.has_permission(p_organization_id, p_branch_id, 'inventory:adjust') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_movement_type NOT IN ('stale_waste_out', 'adjustment_in', 'adjustment_out', 'opening') THEN
    RAISE EXCEPTION 'Unsupported bread movement_type %', p_movement_type;
  END IF;

  IF p_quantity <= 0 THEN
    RAISE EXCEPTION 'Quantity must be positive';
  END IF;

  SELECT id INTO v_mov_id FROM public.product_inventory_movements WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN RETURN v_mov_id; END IF;

  INSERT INTO public.product_inventory_balances (organization_id, branch_id, product_id)
  VALUES (p_organization_id, p_branch_id, p_product_id)
  ON CONFLICT (branch_id, product_id) DO NOTHING;

  SELECT * INTO v_pbal FROM public.product_inventory_balances
  WHERE branch_id = p_branch_id AND product_id = p_product_id FOR UPDATE;

  IF p_movement_type IN ('opening', 'adjustment_in') THEN
    v_new_qty := v_pbal.current_qty + p_quantity;
    IF p_movement_type = 'opening' THEN
      UPDATE public.product_inventory_balances
      SET opening_qty = opening_qty + p_quantity, current_qty = v_new_qty
      WHERE id = v_pbal.id;
    ELSE
      UPDATE public.product_inventory_balances
      SET in_qty = in_qty + p_quantity, current_qty = v_new_qty
      WHERE id = v_pbal.id;
    END IF;
  ELSE
    v_new_qty := v_pbal.current_qty - p_quantity;
    UPDATE public.product_inventory_balances
    SET out_qty = out_qty + p_quantity, current_qty = v_new_qty
    WHERE id = v_pbal.id;
  END IF;

  INSERT INTO public.product_inventory_movements (
    organization_id, branch_id, product_id, movement_type,
    quantity, unit_cost, balance_before, balance_after,
    reference_type, reference_id, idempotency_key, created_by, notes
  ) VALUES (
    p_organization_id, p_branch_id, p_product_id, p_movement_type,
    p_quantity, v_pbal.avg_unit_cost, v_pbal.current_qty, v_new_qty,
    'product_adjustments', v_pbal.id, p_idempotency_key, v_uid, p_notes
  ) RETURNING id INTO v_mov_id;

  PERFORM private.write_audit_log(
    p_organization_id, p_branch_id, v_uid, NULL,
    'BREAD_INVENTORY_MOVEMENT', 'product_inventory_movements', v_mov_id, NULL,
    jsonb_build_object('movement_type', p_movement_type, 'quantity', p_quantity)
  );

  RETURN v_mov_id;
END;
$$;

-- 6. Request Sale Void Approval (Decided via rpc_decide_approval)
CREATE OR REPLACE FUNCTION public.rpc_request_sale_void(
  p_sale_id uuid,
  p_reason text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_sale public.sales%ROWTYPE;
  v_app_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_sale FROM public.sales WHERE id = p_sale_id;
  IF NOT FOUND OR v_sale.is_voided THEN
    RAISE EXCEPTION 'Sale not found or already voided';
  END IF;

  IF NOT (
    private.has_permission(v_sale.organization_id, v_sale.branch_id, 'shift:approve')
    OR (v_sale.cashier_id = v_uid AND private.has_permission(v_sale.organization_id, v_sale.branch_id, 'pos:sell'))
  ) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.approvals (
    organization_id, branch_id, approval_type, entity_type, entity_id, requested_by, decision_notes
  ) VALUES (
    v_sale.organization_id, v_sale.branch_id, 'sale_void', 'sales', v_sale.id, v_uid, p_reason
  ) RETURNING id INTO v_app_id;

  PERFORM private.write_audit_log(
    v_sale.organization_id, v_sale.branch_id, v_uid, NULL,
    'SALE_VOID_REQUESTED', 'approvals', v_app_id, NULL,
    jsonb_build_object('sale_id', v_sale.id, 'reason', p_reason)
  );

  RETURN v_app_id;
END;
$$;

-- Harden execution privileges
REVOKE ALL ON FUNCTION public.rpc_create_pos_sale(uuid, uuid, uuid, uuid, uuid, integer, numeric, text, numeric, numeric, numeric, numeric, text, text, uuid, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_record_cash_handover(uuid, uuid, uuid, numeric, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_record_customer_credit_receipt(uuid, uuid, uuid, uuid, text, numeric, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_record_inventory_adjustment(uuid, uuid, uuid, text, numeric, text, numeric, numeric, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_record_bread_waste(uuid, uuid, uuid, text, integer, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_request_sale_void(uuid, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.rpc_create_pos_sale(uuid, uuid, uuid, uuid, uuid, integer, numeric, text, numeric, numeric, numeric, numeric, text, text, uuid, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_record_cash_handover(uuid, uuid, uuid, numeric, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_record_customer_credit_receipt(uuid, uuid, uuid, uuid, text, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_record_inventory_adjustment(uuid, uuid, uuid, text, numeric, text, numeric, numeric, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_record_bread_waste(uuid, uuid, uuid, text, integer, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_request_sale_void(uuid, text) TO authenticated;
