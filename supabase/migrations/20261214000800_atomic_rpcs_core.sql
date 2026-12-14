-- ============================================================================
-- Migration 0008: Core Atomic RPCs (Org Bootstrap, Pricing, Purchasing, Production, Transfers)
-- All SECURITY DEFINER functions enforce auth.uid(), membership & permission checks internally.
-- ============================================================================

-- 1. Bootstrap a new Organization (creates org, settings, owner membership, system expense categories, default product)
CREATE OR REPLACE FUNCTION public.rpc_create_organization(
  p_name text,
  p_code text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_org_id uuid;
  v_owner_role_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  -- Ensure profile row exists
  INSERT INTO public.profiles (id, full_name)
  VALUES (v_uid, 'Organization Owner')
  ON CONFLICT (id) DO NOTHING;

  SELECT id INTO v_owner_role_id FROM public.roles WHERE code = 'organization_owner';

  INSERT INTO public.organizations (name, code, currency, timezone, status, created_by)
  VALUES (trim(p_name), upper(trim(p_code)), 'SDG', 'Africa/Khartoum', 'active', v_uid)
  RETURNING id INTO v_org_id;

  INSERT INTO public.organization_settings (organization_id) VALUES (v_org_id);

  INSERT INTO public.organization_memberships (organization_id, user_id, role_id, status, assigned_by)
  VALUES (v_org_id, v_uid, v_owner_role_id, 'active', v_uid);

  UPDATE public.profiles SET default_organization_id = v_org_id
  WHERE id = v_uid AND default_organization_id IS NULL;

  -- Default Baladi Bread product (sole unit = loaf)
  INSERT INTO public.products (organization_id, code, name, unit_name, is_active)
  VALUES (v_org_id, 'BALADI-BREAD', 'عيش بلدي', 'loaf', true);

  -- Default Expense Categories (including system 'wages' category)
  INSERT INTO public.expense_categories (organization_id, code, name_ar, is_system) VALUES
    (v_org_id, 'wages', 'الأجور والرواتب', true),
    (v_org_id, 'electricity', 'الكهرباء', true),
    (v_org_id, 'water', 'المياه', true),
    (v_org_id, 'fuel', 'الوقود', true),
    (v_org_id, 'maintenance', 'الصيانة', true),
    (v_org_id, 'transport', 'النقل', true),
    (v_org_id, 'rent', 'الإيجار', true),
    (v_org_id, 'other', 'مصروفات أخرى', true);

  PERFORM private.write_audit_log(v_org_id, NULL, v_uid, NULL, 'ORG_CREATED', 'organizations', v_org_id, NULL, jsonb_build_object('name', p_name, 'code', p_code));
  RETURN v_org_id;
END;
$$;

-- 2. Device Heartbeat (updates last_seen_at for branch connectivity monitoring)
CREATE OR REPLACE FUNCTION public.rpc_device_heartbeat(p_device_id uuid)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_dev public.devices%ROWTYPE;
  v_now timestamptz := now();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_dev FROM public.devices WHERE id = p_device_id;
  IF NOT FOUND OR NOT v_dev.is_active THEN
    RAISE EXCEPTION 'Device not found or inactive' USING ERRCODE = 'P0002';
  END IF;

  IF NOT private.has_branch_access(v_dev.organization_id, v_dev.branch_id) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  UPDATE public.devices SET last_seen_at = v_now WHERE id = p_device_id;
  RETURN v_now;
END;
$$;

-- 3. Upsert Product Price (versioned, closes previous open range, honors approval settings)
CREATE OR REPLACE FUNCTION public.rpc_upsert_product_price(
  p_organization_id uuid,
  p_product_id uuid,
  p_branch_id uuid,
  p_unit_price numeric,
  p_effective_from timestamptz DEFAULT now()
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_next_version integer;
  v_price_id uuid;
BEGIN
  IF v_uid IS NULL OR NOT private.is_org_owner(p_organization_id) THEN
    RAISE EXCEPTION 'Only organization owner can manage prices' USING ERRCODE = '42501';
  END IF;

  IF p_unit_price <= 0 THEN
    RAISE EXCEPTION 'Unit price must be positive';
  END IF;

  -- Close prior open-ended active price for same scope
  UPDATE public.product_prices
  SET effective_to = p_effective_from
  WHERE organization_id = p_organization_id
    AND product_id = p_product_id
    AND branch_id IS NOT DISTINCT FROM p_branch_id
    AND is_active = true
    AND approval_status = 'approved'
    AND effective_to IS NULL
    AND effective_from < p_effective_from;

  SELECT COALESCE(MAX(version), 0) + 1
  INTO v_next_version
  FROM public.product_prices
  WHERE organization_id = p_organization_id
    AND product_id = p_product_id
    AND branch_id IS NOT DISTINCT FROM p_branch_id;

  INSERT INTO public.product_prices (
    organization_id, product_id, branch_id, unit_price, version,
    effective_from, approval_status, is_active, approved_by
  ) VALUES (
    p_organization_id, p_product_id, p_branch_id, p_unit_price, v_next_version,
    p_effective_from, 'approved', true, v_uid
  )
  RETURNING id INTO v_price_id;

  PERFORM private.write_audit_log(
    p_organization_id, p_branch_id, v_uid, NULL,
    'PRICE_UPDATED', 'product_prices', v_price_id, NULL,
    jsonb_build_object('unit_price', p_unit_price, 'version', v_next_version, 'effective_from', p_effective_from)
  );
  RETURN v_price_id;
END;
$$;

-- 4. Approve Purchase Atomically (Inventory + Weighted Avg Cost + Supplier Balance + Cash Ledger)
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

  -- Process each line item in deterministic raw_material_id order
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

  -- Cash outflow if initial_paid_amount > 0
  IF v_p.initial_paid_amount > 0 THEN
    IF p_cash_session_id IS NOT NULL THEN
      PERFORM 1 FROM public.cash_sessions
      WHERE id = p_cash_session_id AND organization_id = v_p.organization_id AND branch_id = v_p.branch_id AND status = 'open'
      FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Open cash session % not found for branch', p_cash_session_id;
      END IF;
    END IF;

    INSERT INTO public.cash_transactions (
      organization_id, branch_id, cash_session_id, transaction_type, direction,
      amount, reference_type, reference_id, idempotency_key, created_by, notes
    ) VALUES (
      v_p.organization_id, v_p.branch_id, p_cash_session_id, 'purchase_payment', 'out',
      v_p.initial_paid_amount, 'purchases', v_p.id, 'purchase_cash:' || v_p.id::text,
      v_uid, 'سداد فاتورة شراء ' || v_p.invoice_number
    );
  END IF;

  -- Increase supplier payable if remaining > 0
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

-- 5. Record Supplier Payment (for credit/partial invoices settled later)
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

  -- Idempotency return if already recorded
  SELECT id INTO v_pay_id FROM public.supplier_payments WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN
    RETURN v_pay_id;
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
    p_organization_id, v_bakery_id, p_branch_id, p_supplier_id, p_purchase_id, p_cash_session_id,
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

-- 6. Post Production Batch Atomically (Deduct Raw Materials -> Compute Cost -> Add Sellable Loaves to Finished Bread)
CREATE OR REPLACE FUNCTION public.rpc_post_production_batch(p_batch_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_b public.production_batches%ROWTYPE;
  v_recipe public.recipes%ROWTYPE;
  v_item record;
  v_bal public.inventory_balances%ROWTYPE;
  v_allow_neg boolean;
  v_total_cost numeric(14,2) := 0;
  v_item_cost numeric(14,2);
  v_new_qty numeric(14,3);
  v_prod_bal public.product_inventory_balances%ROWTYPE;
  v_sellable integer;
  v_unit_loaf_cost numeric(14,4);
  v_new_prod_qty integer;
  v_new_prod_avg numeric(14,4);
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_b FROM public.production_batches WHERE id = p_batch_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Production batch not found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT private.has_permission(v_b.organization_id, v_b.branch_id, 'production:manage') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  IF v_b.status <> 'draft' THEN
    RAISE EXCEPTION 'Production batch % is already %', p_batch_id, v_b.status;
  END IF;

  SELECT * INTO v_recipe FROM public.recipes WHERE id = v_b.recipe_id;
  SELECT allow_negative_inventory INTO v_allow_neg FROM public.organization_settings WHERE organization_id = v_b.organization_id;

  FOR v_item IN
    SELECT pbi.*, rm.base_unit
    FROM public.production_batch_items pbi
    JOIN public.raw_materials rm ON rm.id = pbi.raw_material_id
    WHERE pbi.production_batch_id = p_batch_id
    ORDER BY pbi.raw_material_id
  LOOP
    IF v_item.actual_qty > 0 THEN
      SELECT * INTO v_bal
      FROM public.inventory_balances
      WHERE branch_id = v_b.branch_id AND raw_material_id = v_item.raw_material_id
      FOR UPDATE;

      IF NOT FOUND OR (NOT COALESCE(v_allow_neg, false) AND v_bal.current_qty < v_item.actual_qty) THEN
        RAISE EXCEPTION 'Insufficient raw material % in branch %', v_item.raw_material_id, v_b.branch_id;
      END IF;

      v_new_qty := v_bal.current_qty - v_item.actual_qty;
      v_item_cost := round(v_item.actual_qty * v_bal.avg_unit_cost, 2);
      v_total_cost := v_total_cost + v_item_cost;

      UPDATE public.inventory_balances
      SET out_qty = out_qty + v_item.actual_qty,
          current_qty = v_new_qty
      WHERE id = v_bal.id;

      UPDATE public.production_batch_items
      SET unit_cost = v_bal.avg_unit_cost,
          total_cost = v_item_cost
      WHERE id = v_item.id;

      INSERT INTO public.inventory_movements (
        organization_id, branch_id, raw_material_id, movement_type,
        quantity, input_qty, input_unit, unit_cost,
        balance_before, balance_after, reference_type, reference_id,
        idempotency_key, created_by
      ) VALUES (
        v_b.organization_id, v_b.branch_id, v_item.raw_material_id, 'production_out',
        v_item.actual_qty, v_item.actual_qty, v_item.base_unit, v_bal.avg_unit_cost,
        v_bal.current_qty, v_new_qty, 'production_batches', v_b.id,
        'prod:' || v_b.id::text || ':mat:' || v_item.raw_material_id::text, v_uid
      );
    END IF;
  END LOOP;

  v_sellable := v_b.produced_loaves - v_b.damaged_loaves;
  IF v_sellable > 0 THEN
    v_unit_loaf_cost := round(v_total_cost / v_sellable, 4);

    INSERT INTO public.product_inventory_balances (organization_id, branch_id, product_id)
    VALUES (v_b.organization_id, v_b.branch_id, v_recipe.product_id)
    ON CONFLICT (branch_id, product_id) DO NOTHING;

    SELECT * INTO v_prod_bal
    FROM public.product_inventory_balances
    WHERE branch_id = v_b.branch_id AND product_id = v_recipe.product_id
    FOR UPDATE;

    v_new_prod_qty := v_prod_bal.current_qty + v_sellable;
    IF v_new_prod_qty > 0 AND v_prod_bal.current_qty > 0 THEN
      v_new_prod_avg := round(((v_prod_bal.current_qty * v_prod_bal.avg_unit_cost) + v_total_cost) / v_new_prod_qty, 4);
    ELSE
      v_new_prod_avg := v_unit_loaf_cost;
    END IF;

    UPDATE public.product_inventory_balances
    SET in_qty = in_qty + v_sellable,
        current_qty = v_new_prod_qty,
        avg_unit_cost = v_new_prod_avg
    WHERE id = v_prod_bal.id;

    INSERT INTO public.product_inventory_movements (
      organization_id, branch_id, product_id, movement_type,
      quantity, unit_cost, balance_before, balance_after,
      reference_type, reference_id, idempotency_key, created_by
    ) VALUES (
      v_b.organization_id, v_b.branch_id, v_recipe.product_id, 'production_in',
      v_sellable, v_unit_loaf_cost, v_prod_bal.current_qty, v_new_prod_qty,
      'production_batches', v_b.id, 'prod_bread:' || v_b.id::text, v_uid
    );
  ELSE
    v_unit_loaf_cost := 0;
  END IF;

  UPDATE public.production_batches
  SET total_material_cost = v_total_cost,
      unit_loaf_cost = v_unit_loaf_cost,
      status = 'posted',
      posted_at = now(),
      posted_by = v_uid
  WHERE id = v_b.id;

  PERFORM private.write_audit_log(
    v_b.organization_id, v_b.branch_id, v_uid, NULL,
    'PRODUCTION_POSTED', 'production_batches', v_b.id, NULL,
    jsonb_build_object('sellable_loaves', v_sellable, 'total_material_cost', v_total_cost, 'unit_loaf_cost', v_unit_loaf_cost)
  );
END;
$$;

-- 7. Dispatch Stock Transfer (Deducts from Source Branch ONLY when moving to in_transit)
CREATE OR REPLACE FUNCTION public.rpc_dispatch_transfer(
  p_transfer_id uuid,
  p_items jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_t public.stock_transfers%ROWTYPE;
  v_elem jsonb;
  v_item public.stock_transfer_items%ROWTYPE;
  v_rm public.raw_materials%ROWTYPE;
  v_bal public.inventory_balances%ROWTYPE;
  v_disp_qty numeric(14,3);
  v_weight_kg numeric(14,3);
  v_base_qty numeric(14,3);
  v_new_qty numeric(14,3);
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_t FROM public.stock_transfers WHERE id = p_transfer_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transfer not found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT private.has_permission(v_t.organization_id, v_t.source_branch_id, 'transfer:manage') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  IF v_t.status NOT IN ('draft', 'approved') THEN
    RAISE EXCEPTION 'Transfer % cannot be dispatched from status %', p_transfer_id, v_t.status;
  END IF;

  FOR v_elem IN SELECT * FROM jsonb_array_elements(p_items) ORDER BY (value ->> 'raw_material_id')
  LOOP
    SELECT * INTO v_item FROM public.stock_transfer_items
    WHERE transfer_id = v_t.id AND raw_material_id = (v_elem ->> 'raw_material_id')::uuid FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Transfer item not found';
    END IF;

    SELECT * INTO v_rm FROM public.raw_materials WHERE id = v_item.raw_material_id;
    v_disp_qty := (v_elem ->> 'dispatched_qty')::numeric;
    v_weight_kg := NULLIF(v_elem ->> 'actual_weight_kg', '')::numeric;
    v_base_qty := private.convert_to_base_unit(v_disp_qty, v_item.unit, v_rm.base_unit, v_weight_kg);

    SELECT * INTO v_bal FROM public.inventory_balances
    WHERE branch_id = v_t.source_branch_id AND raw_material_id = v_item.raw_material_id FOR UPDATE;
    IF NOT FOUND OR v_bal.current_qty < v_base_qty THEN
      RAISE EXCEPTION 'Insufficient source stock for material %', v_item.raw_material_id;
    END IF;

    v_new_qty := v_bal.current_qty - v_base_qty;
    UPDATE public.inventory_balances SET out_qty = out_qty + v_base_qty, current_qty = v_new_qty WHERE id = v_bal.id;

    UPDATE public.stock_transfer_items
    SET dispatched_qty = v_disp_qty,
        actual_weight_kg = v_weight_kg,
        base_dispatched_qty = v_base_qty,
        unit_cost = v_bal.avg_unit_cost
    WHERE id = v_item.id;

    INSERT INTO public.inventory_movements (
      organization_id, branch_id, raw_material_id, movement_type,
      quantity, input_qty, input_unit, actual_weight_kg, unit_cost,
      balance_before, balance_after, reference_type, reference_id,
      idempotency_key, created_by
    ) VALUES (
      v_t.organization_id, v_t.source_branch_id, v_item.raw_material_id, 'transfer_out',
      v_base_qty, v_disp_qty, v_item.unit, v_weight_kg, v_bal.avg_unit_cost,
      v_bal.current_qty, v_new_qty, 'stock_transfers', v_t.id,
      'trf_out:' || v_t.id::text || ':' || v_item.id::text, v_uid
    );
  END LOOP;

  UPDATE public.stock_transfers
  SET status = 'in_transit',
      approved_by = COALESCE(approved_by, v_uid),
      dispatched_by = v_uid,
      dispatched_at = now()
  WHERE id = v_t.id;

  PERFORM private.write_audit_log(v_t.organization_id, v_t.source_branch_id, v_uid, NULL, 'TRANSFER_DISPATCHED', 'stock_transfers', v_t.id, NULL, p_items);
END;
$$;

-- 8. Receive Stock Transfer (Destination Branch ONLY after physical receipt)
CREATE OR REPLACE FUNCTION public.rpc_receive_transfer(
  p_transfer_id uuid,
  p_items jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_t public.stock_transfers%ROWTYPE;
  v_elem jsonb;
  v_item public.stock_transfer_items%ROWTYPE;
  v_rm public.raw_materials%ROWTYPE;
  v_bal public.inventory_balances%ROWTYPE;
  v_rec_qty numeric(14,3);
  v_weight_kg numeric(14,3);
  v_base_rec numeric(14,3);
  v_new_qty numeric(14,3);
  v_new_avg numeric(14,4);
  v_has_discrepancy boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_t FROM public.stock_transfers WHERE id = p_transfer_id FOR UPDATE;
  IF NOT FOUND OR v_t.status <> 'in_transit' THEN
    RAISE EXCEPTION 'Transfer % is not in_transit', p_transfer_id;
  END IF;

  IF NOT private.has_permission(v_t.organization_id, v_t.destination_branch_id, 'transfer:receive') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  FOR v_elem IN SELECT * FROM jsonb_array_elements(p_items) ORDER BY (value ->> 'raw_material_id')
  LOOP
    SELECT * INTO v_item FROM public.stock_transfer_items
    WHERE transfer_id = v_t.id AND raw_material_id = (v_elem ->> 'raw_material_id')::uuid FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Transfer item not found';
    END IF;

    SELECT * INTO v_rm FROM public.raw_materials WHERE id = v_item.raw_material_id;
    v_rec_qty := (v_elem ->> 'received_qty')::numeric;
    v_weight_kg := COALESCE(NULLIF(v_elem ->> 'actual_weight_kg', '')::numeric, v_item.actual_weight_kg);
    v_base_rec := CASE WHEN v_rec_qty = 0 THEN 0 ELSE private.convert_to_base_unit(v_rec_qty, v_item.unit, v_rm.base_unit, v_weight_kg) END;

    IF v_rec_qty > v_item.dispatched_qty THEN
      RAISE EXCEPTION 'Received qty cannot exceed dispatched qty';
    END IF;

    IF v_base_rec > 0 THEN
      INSERT INTO public.inventory_balances (organization_id, branch_id, raw_material_id)
      VALUES (v_t.organization_id, v_t.destination_branch_id, v_item.raw_material_id)
      ON CONFLICT (branch_id, raw_material_id) DO NOTHING;

      SELECT * INTO v_bal FROM public.inventory_balances
      WHERE branch_id = v_t.destination_branch_id AND raw_material_id = v_item.raw_material_id FOR UPDATE;

      v_new_qty := v_bal.current_qty + v_base_rec;
      v_new_avg := round(((v_bal.current_qty * v_bal.avg_unit_cost) + (v_base_rec * v_item.unit_cost)) / v_new_qty, 4);

      UPDATE public.inventory_balances
      SET in_qty = in_qty + v_base_rec, current_qty = v_new_qty, avg_unit_cost = v_new_avg
      WHERE id = v_bal.id;

      INSERT INTO public.inventory_movements (
        organization_id, branch_id, raw_material_id, movement_type,
        quantity, input_qty, input_unit, actual_weight_kg, unit_cost,
        balance_before, balance_after, reference_type, reference_id,
        idempotency_key, created_by
      ) VALUES (
        v_t.organization_id, v_t.destination_branch_id, v_item.raw_material_id, 'transfer_in',
        v_base_rec, v_rec_qty, v_item.unit, v_weight_kg, v_item.unit_cost,
        v_bal.current_qty, v_new_qty, 'stock_transfers', v_t.id,
        'trf_in:' || v_t.id::text || ':' || v_item.id::text, v_uid
      );
    END IF;

    IF v_rec_qty < v_item.dispatched_qty THEN
      v_has_discrepancy := true;
      UPDATE public.stock_transfer_items
      SET received_qty = v_rec_qty,
          base_received_qty = v_base_rec,
          discrepancy_status = 'pending_approval',
          discrepancy_reason = v_elem ->> 'discrepancy_reason'
      WHERE id = v_item.id;
    ELSE
      UPDATE public.stock_transfer_items
      SET received_qty = v_rec_qty,
          base_received_qty = v_base_rec,
          discrepancy_status = 'none'
      WHERE id = v_item.id;
    END IF;
  END LOOP;

  UPDATE public.stock_transfers
  SET status = CASE WHEN v_has_discrepancy THEN 'partially_received' ELSE 'received' END,
      received_by = v_uid,
      received_at = now()
  WHERE id = v_t.id;

  IF v_has_discrepancy THEN
    INSERT INTO public.approvals (organization_id, branch_id, approval_type, entity_type, entity_id, requested_by)
    VALUES (v_t.organization_id, v_t.destination_branch_id, 'transfer_discrepancy', 'stock_transfers', v_t.id, v_uid);
  END IF;

  PERFORM private.write_audit_log(v_t.organization_id, v_t.destination_branch_id, v_uid, NULL, 'TRANSFER_RECEIVED', 'stock_transfers', v_t.id, NULL, p_items);
END;
$$;

-- 9. Transfer Employee Between Branches (Preserves historical membership)
CREATE OR REPLACE FUNCTION public.rpc_transfer_employee(
  p_organization_id uuid,
  p_user_id uuid,
  p_from_branch_id uuid,
  p_to_branch_id uuid,
  p_role_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_to_bakery_id uuid;
  v_new_id uuid;
BEGIN
  IF v_uid IS NULL OR NOT private.has_permission(p_organization_id, p_from_branch_id, 'user:manage')
     OR NOT private.has_permission(p_organization_id, p_to_branch_id, 'user:manage') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT bakery_id INTO v_to_bakery_id FROM public.branches WHERE id = p_to_branch_id AND organization_id = p_organization_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Destination branch not found' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.branch_memberships
  SET status = 'transferred', effective_to = now()
  WHERE organization_id = p_organization_id
    AND branch_id = p_from_branch_id
    AND user_id = p_user_id
    AND status = 'active';

  INSERT INTO public.branch_memberships (organization_id, bakery_id, branch_id, user_id, role_id, is_primary, status)
  VALUES (p_organization_id, v_to_bakery_id, p_to_branch_id, p_user_id, p_role_id, true, 'active')
  RETURNING id INTO v_new_id;

  PERFORM private.write_audit_log(p_organization_id, p_to_branch_id, v_uid, NULL, 'EMPLOYEE_TRANSFERRED', 'branch_memberships', v_new_id, jsonb_build_object('from_branch_id', p_from_branch_id), jsonb_build_object('to_branch_id', p_to_branch_id, 'user_id', p_user_id));
  RETURN v_new_id;
END;
$$;
