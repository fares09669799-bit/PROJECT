-- ============================================================================
-- Migration 0009: POS, Cash, Expenses, Sync Engine RPCs, Grants & Reporting Views
-- BakeManager V2.0
-- ============================================================================

-- 1. Open Cash Session
CREATE OR REPLACE FUNCTION public.rpc_open_cash_session(
  p_organization_id uuid,
  p_branch_id uuid,
  p_device_id uuid,
  p_session_number text,
  p_opening_cash numeric,
  p_idempotency_key text,
  p_session_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_bakery_id uuid;
  v_id uuid;
BEGIN
  IF v_uid IS NULL OR NOT private.has_permission(p_organization_id, p_branch_id, 'pos:sell') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT id INTO v_id FROM public.cash_sessions WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN
    RETURN v_id;
  END IF;

  SELECT bakery_id INTO v_bakery_id FROM public.branches WHERE id = p_branch_id AND organization_id = p_organization_id AND status = 'active';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active branch not found';
  END IF;

  v_id := COALESCE(p_session_id, private.generate_uuid_v7());

  INSERT INTO public.cash_sessions (
    id, organization_id, bakery_id, branch_id, cashier_id, device_id,
    session_number, opened_at, opening_cash, expected_cash, status, idempotency_key, sync_status
  ) VALUES (
    v_id, p_organization_id, v_bakery_id, p_branch_id, v_uid, p_device_id,
    p_session_number, now(), p_opening_cash, p_opening_cash, 'open', p_idempotency_key, 'synced'
  );

  IF p_opening_cash > 0 THEN
    INSERT INTO public.cash_transactions (
      organization_id, branch_id, cash_session_id, transaction_type, direction,
      amount, reference_type, reference_id, idempotency_key, created_by, local_created_at
    ) VALUES (
      p_organization_id, p_branch_id, v_id, 'opening', 'in',
      p_opening_cash, 'cash_sessions', v_id, 'session_open:' || v_id::text, v_uid, now()
    );
  END IF;

  RETURN v_id;
END;
$$;

-- 2. Compute Expected Cash from Immutable Cash Ledger for a Session
CREATE OR REPLACE FUNCTION private.compute_session_expected_cash(p_session_id uuid)
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(SUM(CASE WHEN direction = 'in' THEN amount ELSE -amount END), 0.00)
  FROM public.cash_transactions
  WHERE cash_session_id = p_session_id;
$$;
REVOKE ALL ON FUNCTION private.compute_session_expected_cash(uuid) FROM PUBLIC, anon, authenticated;

-- 3. Close Cash Session (Online/Manager reconciliation or Cashier close submission)
CREATE OR REPLACE FUNCTION public.rpc_close_cash_session(
  p_session_id uuid,
  p_actual_cash numeric,
  p_reason text DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_cs public.cash_sessions%ROWTYPE;
  v_expected numeric(14,2);
  v_variance numeric(14,2);
  v_threshold numeric(14,2);
  v_is_manager boolean;
  v_next_status text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_cs FROM public.cash_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cash session not found' USING ERRCODE = 'P0002';
  END IF;

  v_is_manager := private.has_permission(v_cs.organization_id, v_cs.branch_id, 'shift:approve');
  IF NOT v_is_manager AND NOT (v_cs.cashier_id = v_uid AND private.has_permission(v_cs.organization_id, v_cs.branch_id, 'pos:sell')) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  IF v_cs.status = 'closed' THEN
    RAISE EXCEPTION 'Cash session % is already closed', p_session_id;
  END IF;

  v_expected := private.compute_session_expected_cash(v_cs.id);
  v_variance := p_actual_cash - v_expected;

  SELECT cash_variance_approval_threshold INTO v_threshold
  FROM public.organization_settings WHERE organization_id = v_cs.organization_id;

  -- Cashier can never self-approve; managers approve directly unless variance exceeds threshold and requires owner review
  IF NOT v_is_manager OR (abs(v_variance) > COALESCE(v_threshold, 5000.00) AND NOT private.is_org_owner(v_cs.organization_id)) THEN
    v_next_status := 'pending_approval';
  ELSE
    v_next_status := 'closed';
  END IF;

  UPDATE public.cash_sessions
  SET closed_at = COALESCE(closed_at, now()),
      expected_cash = v_expected,
      actual_cash = p_actual_cash,
      variance_amount = v_variance,
      variance_reason = COALESCE(p_reason, variance_reason),
      status = v_next_status,
      manager_approved_by = CASE WHEN v_next_status = 'closed' THEN v_uid ELSE manager_approved_by END,
      manager_approved_at = CASE WHEN v_next_status = 'closed' THEN now() ELSE manager_approved_at END
  WHERE id = v_cs.id;

  IF v_next_status = 'pending_approval' THEN
    INSERT INTO public.approvals (organization_id, branch_id, approval_type, entity_type, entity_id, requested_by)
    VALUES (v_cs.organization_id, v_cs.branch_id, 'cash_variance', 'cash_sessions', v_cs.id, v_uid);
  END IF;

  PERFORM private.write_audit_log(v_cs.organization_id, v_cs.branch_id, v_uid, v_cs.device_id, 'CASH_SESSION_CLOSED', 'cash_sessions', v_cs.id, NULL, jsonb_build_object('expected', v_expected, 'actual', p_actual_cash, 'variance', v_variance, 'status', v_next_status));
  RETURN v_next_status;
END;
$$;

-- 4. Record Expense (blocks manual insert into system 'wages' category to prevent double counting)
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
    p_organization_id, v_bakery_id, p_branch_id, p_category_id, p_cash_session_id,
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

-- 5. Record Employee Payment + Linked Wage Expense Atomically (Zero Double Counting)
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

  SELECT bakery_id INTO v_bakery_id FROM public.branches WHERE id = p_branch_id AND organization_id = p_organization_id;
  SELECT full_name INTO v_emp_name FROM public.employees WHERE id = p_employee_id AND branch_id = p_branch_id AND organization_id = p_organization_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Employee not found in branch'; END IF;

  SELECT id INTO v_wages_cat_id FROM public.expense_categories WHERE organization_id = p_organization_id AND code = 'wages';
  IF NOT FOUND THEN RAISE EXCEPTION 'System wages category missing'; END IF;

  INSERT INTO public.employee_payments (
    organization_id, branch_id, employee_id, cash_session_id,
    payment_source, payment_type, amount, paid_at, status, idempotency_key, created_by, notes
  ) VALUES (
    p_organization_id, p_branch_id, p_employee_id, p_cash_session_id,
    p_payment_source, p_payment_type, p_amount, p_paid_at, 'approved', p_idempotency_key, v_uid, p_notes
  ) RETURNING id INTO v_pay_id;

  -- Linked 1:1 expense row so P&L queries expenses cleanly with zero duplication
  INSERT INTO public.expenses (
    organization_id, bakery_id, branch_id, category_id, cash_session_id, employee_payment_id,
    expense_date, amount, payment_source, description, status, idempotency_key, created_by, approved_by
  ) VALUES (
    p_organization_id, v_bakery_id, p_branch_id, v_wages_cat_id, p_cash_session_id, v_pay_id,
    p_paid_at, p_amount, p_payment_source, 'صرف (' || p_payment_type || ') للموظف: ' || v_emp_name,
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

-- 6. Reject Cash Event & Append Reversal in Cash Ledger (P1-9)
CREATE OR REPLACE FUNCTION public.rpc_reject_cash_event(
  p_entity_type text,
  p_entity_id uuid,
  p_reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ho public.cash_handovers%ROWTYPE;
  v_exp public.expenses%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_entity_type = 'cash_handovers' THEN
    SELECT * INTO v_ho FROM public.cash_handovers WHERE id = p_entity_id FOR UPDATE;
    IF NOT FOUND OR v_ho.status = 'rejected' THEN
      RAISE EXCEPTION 'Handover not found or already rejected';
    END IF;
    IF NOT private.has_permission(v_ho.organization_id, v_ho.branch_id, 'shift:approve') THEN
      RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
    END IF;

    UPDATE public.cash_handovers SET status = 'rejected', notes = COALESCE(notes || ' | ', '') || p_reason WHERE id = v_ho.id;

    INSERT INTO public.cash_transactions (
      organization_id, branch_id, cash_session_id, transaction_type, direction,
      amount, reference_type, reference_id, idempotency_key, created_by, notes
    ) VALUES (
      v_ho.organization_id, v_ho.branch_id, v_ho.cash_session_id, 'reversal', 'in',
      v_ho.amount, 'cash_handovers', v_ho.id, 'rev_ho:' || v_ho.id::text, v_uid, 'عكس تسليم مرفوض: ' || p_reason
    );

    PERFORM private.write_audit_log(v_ho.organization_id, v_ho.branch_id, v_uid, NULL, 'HANDOVER_REJECTED', 'cash_handovers', v_ho.id, NULL, jsonb_build_object('reason', p_reason));

  ELSIF p_entity_type = 'expenses' THEN
    SELECT * INTO v_exp FROM public.expenses WHERE id = p_entity_id FOR UPDATE;
    IF NOT FOUND OR v_exp.status = 'rejected' THEN
      RAISE EXCEPTION 'Expense not found or already rejected';
    END IF;
    IF NOT private.has_permission(v_exp.organization_id, v_exp.branch_id, 'expense:manage') THEN
      RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
    END IF;

    UPDATE public.expenses SET status = 'rejected' WHERE id = v_exp.id;

    IF v_exp.employee_payment_id IS NOT NULL THEN
      UPDATE public.employee_payments SET status = 'rejected' WHERE id = v_exp.employee_payment_id;
    END IF;

    IF v_exp.payment_source = 'branch_cash' AND EXISTS (
      SELECT 1 FROM public.cash_transactions WHERE reference_type = 'expenses' AND reference_id = v_exp.id
    ) THEN
      INSERT INTO public.cash_transactions (
        organization_id, branch_id, cash_session_id, transaction_type, direction,
        amount, reference_type, reference_id, idempotency_key, created_by, notes
      ) VALUES (
        v_exp.organization_id, v_exp.branch_id, v_exp.cash_session_id, 'reversal', 'in',
        v_exp.amount, 'expenses', v_exp.id, 'rev_exp:' || v_exp.id::text, v_uid, 'عكس مصروف مرفوض: ' || p_reason
      );
    END IF;

    PERFORM private.write_audit_log(v_exp.organization_id, v_exp.branch_id, v_uid, NULL, 'EXPENSE_REJECTED', 'expenses', v_exp.id, NULL, jsonb_build_object('reason', p_reason));
  ELSE
    RAISE EXCEPTION 'Unsupported entity_type % for cash reversal', p_entity_type;
  END IF;
END;
$$;

-- 7. Decide Approval (Cash Variance, Transfer Discrepancy Loss, Sale Void)
CREATE OR REPLACE FUNCTION public.rpc_decide_approval(
  p_approval_id uuid,
  p_decision text,
  p_notes text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_app public.approvals%ROWTYPE;
  v_item record;
  v_sale public.sales%ROWTYPE;
  v_sitem record;
  v_pbal public.product_inventory_balances%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Invalid decision %', p_decision;
  END IF;

  SELECT * INTO v_app FROM public.approvals WHERE id = p_approval_id FOR UPDATE;
  IF NOT FOUND OR v_app.status <> 'pending' THEN
    RAISE EXCEPTION 'Approval not found or already decided';
  END IF;

  IF NOT (
    private.is_org_owner(v_app.organization_id)
    OR (v_app.branch_id IS NOT NULL AND private.has_branch_access(v_app.organization_id, v_app.branch_id, ARRAY['bakery_manager', 'branch_manager']))
  ) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  UPDATE public.approvals
  SET status = p_decision, decision_by = v_uid, decision_notes = p_notes, decided_at = now()
  WHERE id = v_app.id;

  IF p_decision = 'approved' THEN
    IF v_app.approval_type = 'cash_variance' THEN
      UPDATE public.cash_sessions
      SET status = 'closed', manager_approved_by = v_uid, manager_approved_at = now()
      WHERE id = v_app.entity_id AND status = 'pending_approval';

    ELSIF v_app.approval_type = 'transfer_discrepancy' THEN
      FOR v_item IN
        SELECT sti.*, st.source_branch_id
        FROM public.stock_transfer_items sti
        JOIN public.stock_transfers st ON st.id = sti.transfer_id
        WHERE sti.transfer_id = v_app.entity_id AND sti.discrepancy_status = 'pending_approval'
      LOOP
        IF (v_item.base_dispatched_qty - v_item.base_received_qty) > 0 THEN
          INSERT INTO public.inventory_movements (
            organization_id, branch_id, raw_material_id, movement_type,
            quantity, input_qty, input_unit, unit_cost,
            balance_before, balance_after, reference_type, reference_id,
            idempotency_key, created_by, notes
          ) VALUES (
            v_app.organization_id, v_item.source_branch_id, v_item.raw_material_id, 'transfer_loss',
            (v_item.base_dispatched_qty - v_item.base_received_qty),
            (v_item.base_dispatched_qty - v_item.base_received_qty),
            'kg', v_item.unit_cost, 0, 0, 'stock_transfers', v_app.entity_id,
            'trf_loss:' || v_app.entity_id::text || ':' || v_item.id::text,
            v_uid, COALESCE(p_notes, 'اعتماد فاقد نقل بين الفروع')
          );
        END IF;
        UPDATE public.stock_transfer_items SET discrepancy_status = 'resolved_loss' WHERE id = v_item.id;
      END LOOP;

    ELSIF v_app.approval_type = 'sale_void' THEN
      SELECT * INTO v_sale FROM public.sales WHERE id = v_app.entity_id FOR UPDATE;
      IF FOUND AND NOT v_sale.is_voided THEN
        PERFORM set_config('bakemanager.allow_void_update', 'true', true);
        UPDATE public.sales SET is_voided = true, void_reason = COALESCE(p_notes, 'ملغاة باعتماد الإدارة') WHERE id = v_sale.id;
        PERFORM set_config('bakemanager.allow_void_update', 'false', true);

        FOR v_sitem IN SELECT * FROM public.sale_items WHERE sale_id = v_sale.id LOOP
          SELECT * INTO v_pbal FROM public.product_inventory_balances
          WHERE branch_id = v_sale.branch_id AND product_id = v_sitem.product_id FOR UPDATE;
          IF FOUND THEN
            UPDATE public.product_inventory_balances
            SET in_qty = in_qty + v_sitem.quantity, current_qty = current_qty + v_sitem.quantity
            WHERE id = v_pbal.id;

            INSERT INTO public.product_inventory_movements (
              organization_id, branch_id, product_id, movement_type,
              quantity, unit_cost, balance_before, balance_after,
              reference_type, reference_id, idempotency_key, created_by
            ) VALUES (
              v_sale.organization_id, v_sale.branch_id, v_sitem.product_id, 'sale_void_in',
              v_sitem.quantity, v_pbal.avg_unit_cost, v_pbal.current_qty, v_pbal.current_qty + v_sitem.quantity,
              'sales', v_sale.id, 'void_bread:' || v_sale.id::text || ':' || v_sitem.id::text, v_uid
            );
          END IF;
        END LOOP;

        IF (v_sale.cash_received_amount - v_sale.change_amount) > 0 THEN
          INSERT INTO public.cash_transactions (
            organization_id, branch_id, cash_session_id, transaction_type, direction,
            amount, reference_type, reference_id, idempotency_key, created_by, notes
          ) VALUES (
            v_sale.organization_id, v_sale.branch_id, v_sale.cash_session_id, 'reversal', 'out',
            (v_sale.cash_received_amount - v_sale.change_amount), 'sales', v_sale.id,
            'void_cash:' || v_sale.id::text, v_uid, 'عكس بيع ملغى #' || v_sale.sale_number
          );
        END IF;
      END IF;
    END IF;
  END IF;

  PERFORM private.write_audit_log(v_app.organization_id, v_app.branch_id, v_uid, NULL, 'APPROVAL_' || upper(p_decision), 'approvals', v_app.id, NULL, jsonb_build_object('type', v_app.approval_type, 'notes', p_notes));
END;
$$;

-- 8. Offline Sync Batch Processor (Chunked <= 50, Idempotent, Server Price Verification, Offline Shift Chaining)
CREATE OR REPLACE FUNCTION public.rpc_sync_offline_batch(
  p_device_id uuid,
  p_operations jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_dev public.devices%ROWTYPE;
  v_branch public.branches%ROWTYPE;
  v_settings public.organization_settings%ROWTYPE;
  v_op jsonb;
  v_op_uuid uuid;
  v_op_type text;
  v_entity_id uuid;
  v_local_seq bigint;
  v_local_ts timestamptz;
  v_payload jsonb;
  v_existing_status text;
  v_results jsonb := '[]'::jsonb;
  v_sync_op_id uuid;
  v_conflict_type text;
  v_server_snapshot jsonb;
  -- Sale vars
  v_price public.product_prices%ROWTYPE;
  v_newer_price public.product_prices%ROWTYPE;
  v_qty integer;
  v_unit_price numeric(14,2);
  v_total numeric(14,2);
  v_cash_in numeric(14,2);
  v_bank_in numeric(14,2);
  v_change numeric(14,2);
  v_rem numeric(14,2);
  v_net_cash numeric(14,2);
  v_pbal public.product_inventory_balances%ROWTYPE;
  -- Shift vars
  v_cs public.cash_sessions%ROWTYPE;
  v_server_expected numeric(14,2);
  v_client_expected numeric(14,2);
  v_actual_cash numeric(14,2);
  v_variance numeric(14,2);
  v_now timestamptz := now();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF jsonb_typeof(p_operations) <> 'array' OR jsonb_array_length(p_operations) > 50 THEN
    RAISE EXCEPTION 'p_operations must be a JSON array of at most 50 operations';
  END IF;

  SELECT * INTO v_dev FROM public.devices WHERE id = p_device_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Device not found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT private.has_permission(v_dev.organization_id, v_dev.branch_id, 'pos:sell') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_branch FROM public.branches WHERE id = v_dev.branch_id;
  SELECT * INTO v_settings FROM public.organization_settings WHERE organization_id = v_dev.organization_id;

  FOR v_op IN
    SELECT value FROM jsonb_array_elements(p_operations) ORDER BY (value ->> 'local_seq')::bigint ASC
  LOOP
    v_op_uuid := (v_op ->> 'operation_uuid')::uuid;
    v_op_type := v_op ->> 'operation_type';
    v_entity_id := (v_op ->> 'entity_id')::uuid;
    v_local_seq := (v_op ->> 'local_seq')::bigint;
    v_local_ts := (v_op ->> 'local_timestamp')::timestamptz;
    v_payload := v_op -> 'payload';
    v_conflict_type := NULL;
    v_server_snapshot := '{}'::jsonb;

    -- 1. Idempotency check
    SELECT status INTO v_existing_status FROM public.sync_operations WHERE operation_uuid = v_op_uuid;
    IF FOUND THEN
      v_results := v_results || jsonb_build_object('operation_uuid', v_op_uuid, 'status', 'already_synced');
      CONTINUE;
    END IF;

    -- 2. Check inactive device/branch or severe future clock skew
    IF NOT v_dev.is_active OR v_branch.status <> 'active' THEN
      v_conflict_type := 'inactive_branch_or_user';
      v_server_snapshot := jsonb_build_object('device_active', v_dev.is_active, 'branch_status', v_branch.status);
    ELSIF v_local_ts > v_now + make_interval(mins => v_settings.device_clock_skew_max_minutes) THEN
      v_conflict_type := 'device_clock_skew';
      v_server_snapshot := jsonb_build_object('server_now', v_now, 'local_timestamp', v_local_ts);
    END IF;

    -- 3. Dispatch by operation_type when no pre-flight conflict
    IF v_conflict_type IS NULL THEN
      IF v_op_type = 'SHIFT_OPEN' THEN
        IF EXISTS (SELECT 1 FROM public.cash_sessions WHERE branch_id = v_dev.branch_id AND cashier_id = v_uid AND status = 'open') THEN
          v_conflict_type := 'financial_rule_violation';
          v_server_snapshot := jsonb_build_object('reason', 'Cashier already has an open session on server');
        ELSE
          INSERT INTO public.cash_sessions (
            id, organization_id, bakery_id, branch_id, cashier_id, device_id,
            session_number, opened_at, opening_cash, expected_cash, status, idempotency_key, sync_status
          ) VALUES (
            v_entity_id, v_dev.organization_id, v_branch.bakery_id, v_dev.branch_id, v_uid, v_dev.id,
            v_payload ->> 'session_number', v_local_ts, (v_payload ->> 'opening_cash')::numeric,
            (v_payload ->> 'opening_cash')::numeric, 'open', v_op_uuid::text, 'synced'
          );

          IF (v_payload ->> 'opening_cash')::numeric > 0 THEN
            INSERT INTO public.cash_transactions (
              organization_id, branch_id, cash_session_id, transaction_type, direction,
              amount, reference_type, reference_id, idempotency_key, created_by, local_created_at
            ) VALUES (
              v_dev.organization_id, v_dev.branch_id, v_entity_id, 'opening', 'in',
              (v_payload ->> 'opening_cash')::numeric, 'cash_sessions', v_entity_id,
              'open:' || v_op_uuid::text, v_uid, v_local_ts
            );
          END IF;
        END IF;

      ELSIF v_op_type = 'SALE_CREATE' THEN
        v_qty := (v_payload ->> 'quantity')::integer;
        v_unit_price := (v_payload ->> 'unit_price')::numeric;
        v_total := (v_payload ->> 'total_amount')::numeric;
        v_cash_in := COALESCE((v_payload ->> 'cash_received_amount')::numeric, 0);
        v_bank_in := COALESCE((v_payload ->> 'bank_transfer_amount')::numeric, 0);
        v_change := COALESCE((v_payload ->> 'change_amount')::numeric, 0);
        v_rem := COALESCE((v_payload ->> 'remaining_amount')::numeric, 0);

        SELECT * INTO v_price FROM public.product_prices
        WHERE id = (v_payload ->> 'product_price_id')::uuid AND organization_id = v_dev.organization_id;

        IF NOT FOUND OR v_price.unit_price <> v_unit_price OR v_qty <= 0 OR v_total <> v_qty * v_unit_price
           OR v_change > v_cash_in OR ((v_cash_in - v_change) + v_bank_in + v_rem <> v_total) THEN
          v_conflict_type := 'tampered_payload';
          v_server_snapshot := jsonb_build_object('reason', 'Price or arithmetic mismatch against authoritative product_prices');
        ELSE
          -- Check if device had already synced AFTER a newer price became effective
          SELECT * INTO v_newer_price FROM public.product_prices
          WHERE organization_id = v_dev.organization_id
            AND product_id = v_price.product_id
            AND (branch_id = v_dev.branch_id OR branch_id IS NULL)
            AND is_active = true AND approval_status = 'approved'
            AND effective_from <= v_local_ts
            AND (effective_to IS NULL OR effective_to > v_local_ts)
            AND id <> v_price.id
          ORDER BY branch_id NULLS LAST, effective_from DESC
          LIMIT 1;

          IF FOUND AND v_dev.last_sync_at IS NOT NULL AND v_dev.last_sync_at > v_newer_price.created_at THEN
            v_conflict_type := 'price_mismatch';
            v_server_snapshot := jsonb_build_object('expected_price_id', v_newer_price.id, 'expected_unit_price', v_newer_price.unit_price, 'device_last_sync_at', v_dev.last_sync_at);
          ELSE
            INSERT INTO public.sales (
              id, organization_id, bakery_id, branch_id, cash_session_id, cashier_id, created_by, device_id,
              sale_number, total_quantity, total_amount, cash_received_amount, bank_transfer_amount,
              change_amount, remaining_amount, payment_method, local_created_at, server_received_at,
              idempotency_key, sync_status
            ) VALUES (
              v_entity_id, v_dev.organization_id, v_branch.bakery_id, v_dev.branch_id,
              (v_payload ->> 'cash_session_id')::uuid, v_uid, v_uid, v_dev.id,
              v_payload ->> 'sale_number', v_qty, v_total, v_cash_in, v_bank_in,
              v_change, v_rem, v_payload ->> 'payment_method', v_local_ts, v_now,
              v_op_uuid::text, 'synced'
            );

            INSERT INTO public.sale_items (
              organization_id, sale_id, product_id, product_price_id, quantity, unit_price, line_total
            ) VALUES (
              v_dev.organization_id, v_entity_id, (v_payload ->> 'product_id')::uuid, v_price.id,
              v_qty, v_unit_price, v_total
            );

            -- Deduct finished bread inventory (allows temporary negative alert if production batch posts later)
            INSERT INTO public.product_inventory_balances (organization_id, branch_id, product_id)
            VALUES (v_dev.organization_id, v_dev.branch_id, (v_payload ->> 'product_id')::uuid)
            ON CONFLICT (branch_id, product_id) DO NOTHING;

            SELECT * INTO v_pbal FROM public.product_inventory_balances
            WHERE branch_id = v_dev.branch_id AND product_id = (v_payload ->> 'product_id')::uuid FOR UPDATE;

            UPDATE public.product_inventory_balances
            SET out_qty = out_qty + v_qty, current_qty = current_qty - v_qty
            WHERE id = v_pbal.id;

            INSERT INTO public.product_inventory_movements (
              organization_id, branch_id, product_id, movement_type, quantity, unit_cost,
              balance_before, balance_after, reference_type, reference_id, idempotency_key, created_by
            ) VALUES (
              v_dev.organization_id, v_dev.branch_id, (v_payload ->> 'product_id')::uuid, 'sale_out',
              v_qty, v_pbal.avg_unit_cost, v_pbal.current_qty, v_pbal.current_qty - v_qty,
              'sales', v_entity_id, 'sale_bread:' || v_op_uuid::text, v_uid
            );

            v_net_cash := v_cash_in - v_change;
            IF v_net_cash > 0 THEN
              INSERT INTO public.cash_transactions (
                organization_id, branch_id, cash_session_id, transaction_type, direction,
                amount, reference_type, reference_id, idempotency_key, created_by, local_created_at
              ) VALUES (
                v_dev.organization_id, v_dev.branch_id, (v_payload ->> 'cash_session_id')::uuid,
                'sale_receipt', 'in', v_net_cash, 'sales', v_entity_id,
                'sale_cash:' || v_op_uuid::text, v_uid, v_local_ts
              );
            END IF;
          END IF;
        END IF;

      ELSIF v_op_type = 'CASH_HANDOVER' THEN
        INSERT INTO public.cash_handovers (
          id, organization_id, branch_id, cash_session_id, handed_over_by,
          amount, handover_type, status, idempotency_key, local_created_at, notes
        ) VALUES (
          v_entity_id, v_dev.organization_id, v_dev.branch_id, (v_payload ->> 'cash_session_id')::uuid, v_uid,
          (v_payload ->> 'amount')::numeric, v_payload ->> 'handover_type', 'recorded',
          v_op_uuid::text, v_local_ts, v_payload ->> 'notes'
        );

        INSERT INTO public.cash_transactions (
          organization_id, branch_id, cash_session_id, transaction_type, direction,
          amount, reference_type, reference_id, idempotency_key, created_by, local_created_at, notes
        ) VALUES (
          v_dev.organization_id, v_dev.branch_id, (v_payload ->> 'cash_session_id')::uuid,
          'handover_out', 'out', (v_payload ->> 'amount')::numeric, 'cash_handovers', v_entity_id,
          'ho_cash:' || v_op_uuid::text, v_uid, v_local_ts, v_payload ->> 'notes'
        );

      ELSIF v_op_type = 'SHIFT_CLOSE' THEN
        SELECT * INTO v_cs FROM public.cash_sessions WHERE id = v_entity_id AND branch_id = v_dev.branch_id FOR UPDATE;
        IF NOT FOUND THEN
          v_conflict_type := 'financial_rule_violation';
          v_server_snapshot := jsonb_build_object('reason', 'Target cash session not found');
        ELSIF v_cs.status <> 'open' THEN
          v_conflict_type := 'duplicate_shift_close';
          v_server_snapshot := jsonb_build_object('current_status', v_cs.status, 'closed_at', v_cs.closed_at);
        ELSE
          v_server_expected := private.compute_session_expected_cash(v_cs.id);
          v_client_expected := (v_payload ->> 'client_expected_cash')::numeric;
          v_actual_cash := (v_payload ->> 'actual_cash')::numeric;
          v_variance := v_actual_cash - v_server_expected;

          -- Always transition to pending_approval so SHIFT_OPEN #2 in outbox is unblocked immediately
          UPDATE public.cash_sessions
          SET closed_at = v_local_ts,
              client_expected_cash = v_client_expected,
              expected_cash = v_server_expected,
              actual_cash = v_actual_cash,
              variance_amount = v_variance,
              variance_reason = v_payload ->> 'variance_reason',
              status = 'pending_approval',
              sync_status = 'synced'
          WHERE id = v_cs.id;

          INSERT INTO public.approvals (organization_id, branch_id, approval_type, entity_type, entity_id, requested_by)
          VALUES (v_dev.organization_id, v_dev.branch_id, 'cash_variance', 'cash_sessions', v_cs.id, v_uid);
        END IF;
      END IF;
    END IF;

    IF v_conflict_type IS NULL THEN
      INSERT INTO public.sync_operations (
        organization_id, branch_id, device_id, user_id, operation_uuid,
        operation_type, entity_type, entity_id, local_seq, local_created_at,
        server_received_at, payload, status
      ) VALUES (
        v_dev.organization_id, v_dev.branch_id, v_dev.id, v_uid, v_op_uuid,
        v_op_type, v_op ->> 'entity_type', v_entity_id, v_local_seq, v_local_ts,
        v_now, v_payload, 'synced'
      );
      v_results := v_results || jsonb_build_object('operation_uuid', v_op_uuid, 'status', 'synced');
    ELSE
      INSERT INTO public.sync_operations (
        organization_id, branch_id, device_id, user_id, operation_uuid,
        operation_type, entity_type, entity_id, local_seq, local_created_at,
        server_received_at, payload, status, error_message
      ) VALUES (
        v_dev.organization_id, v_dev.branch_id, v_dev.id, v_uid, v_op_uuid,
        v_op_type, v_op ->> 'entity_type', v_entity_id, v_local_seq, v_local_ts,
        v_now, v_payload, 'conflict', v_conflict_type
      ) RETURNING id INTO v_sync_op_id;

      INSERT INTO public.sync_conflicts (
        organization_id, branch_id, sync_operation_id, conflict_type, server_snapshot, client_payload
      ) VALUES (
        v_dev.organization_id, v_dev.branch_id, v_sync_op_id, v_conflict_type, v_server_snapshot, v_op
      );
      v_results := v_results || jsonb_build_object('operation_uuid', v_op_uuid, 'status', 'conflict', 'conflict_type', v_conflict_type);
    END IF;
  END LOOP;

  UPDATE public.devices SET last_seen_at = v_now, last_sync_at = v_now WHERE id = v_dev.id;
  RETURN v_results;
END;
$$;

-- 9. Resolve Sync Conflict (Owner / Bakery Manager)
CREATE OR REPLACE FUNCTION public.rpc_resolve_sync_conflict(
  p_conflict_id uuid,
  p_resolution_status text,
  p_notes text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_c public.sync_conflicts%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_resolution_status NOT IN ('resolved_accept_client', 'resolved_keep_server', 'resolved_manual_adjustment', 'rejected') THEN
    RAISE EXCEPTION 'Invalid resolution status';
  END IF;

  SELECT * INTO v_c FROM public.sync_conflicts WHERE id = p_conflict_id FOR UPDATE;
  IF NOT FOUND OR v_c.resolution_status <> 'open' THEN
    RAISE EXCEPTION 'Conflict not found or already resolved';
  END IF;

  IF NOT private.has_permission(v_c.organization_id, v_c.branch_id, 'sync:resolve') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  UPDATE public.sync_conflicts
  SET resolution_status = p_resolution_status,
      resolution_notes = p_notes,
      resolved_by = v_uid,
      resolved_at = now()
  WHERE id = v_c.id;

  PERFORM private.write_audit_log(v_c.organization_id, v_c.branch_id, v_uid, NULL, 'SYNC_CONFLICT_RESOLVED', 'sync_conflicts', v_c.id, NULL, jsonb_build_object('status', p_resolution_status, 'notes', p_notes));
END;
$$;

-- Harden RPC execution privileges: revoke from PUBLIC and anon, grant only to authenticated
REVOKE ALL ON FUNCTION public.rpc_create_organization(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_device_heartbeat(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_upsert_product_price(uuid, uuid, uuid, numeric, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_approve_purchase(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_record_supplier_payment(uuid, uuid, uuid, uuid, uuid, text, numeric, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_post_production_batch(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_dispatch_transfer(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_receive_transfer(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_transfer_employee(uuid, uuid, uuid, uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_open_cash_session(uuid, uuid, uuid, text, numeric, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_close_cash_session(uuid, numeric, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_record_expense(uuid, uuid, uuid, uuid, timestamptz, numeric, text, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_record_employee_payment(uuid, uuid, uuid, uuid, text, text, numeric, timestamptz, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_reject_cash_event(text, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_decide_approval(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_sync_offline_batch(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_resolve_sync_conflict(uuid, text, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.rpc_create_organization(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_device_heartbeat(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_upsert_product_price(uuid, uuid, uuid, numeric, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_approve_purchase(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_record_supplier_payment(uuid, uuid, uuid, uuid, uuid, text, numeric, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_post_production_batch(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_dispatch_transfer(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_receive_transfer(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_transfer_employee(uuid, uuid, uuid, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_open_cash_session(uuid, uuid, uuid, text, numeric, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_close_cash_session(uuid, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_record_expense(uuid, uuid, uuid, uuid, timestamptz, numeric, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_record_employee_payment(uuid, uuid, uuid, uuid, text, text, numeric, timestamptz, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_reject_cash_event(text, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_decide_approval(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_sync_offline_batch(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_resolve_sync_conflict(uuid, text, text) TO authenticated;

-- ============================================================================
-- Reporting Views (security_invoker = true + Africa/Khartoum Daily Cutoff)
-- ============================================================================

-- Daily Sales Summary by Branch (Synced, non-voided, Khartoum date)
CREATE OR REPLACE VIEW public.v_daily_branch_sales
WITH (security_invoker = true) AS
SELECT
  s.organization_id,
  s.bakery_id,
  s.branch_id,
  (s.local_created_at AT TIME ZONE 'Africa/Khartoum')::date AS khartoum_date,
  COUNT(*) AS transactions_count,
  COALESCE(SUM(s.total_quantity), 0) AS total_loaves_sold,
  COALESCE(SUM(s.total_amount), 0.00) AS total_sales_sdg,
  COALESCE(SUM(s.cash_received_amount - s.change_amount), 0.00) AS net_cash_receipts_sdg,
  COALESCE(SUM(s.bank_transfer_amount), 0.00) AS bank_transfer_receipts_sdg,
  COALESCE(SUM(s.remaining_amount), 0.00) AS credit_sales_sdg
FROM public.sales s
WHERE NOT s.is_voided
  AND s.sync_status = 'synced'
GROUP BY s.organization_id, s.bakery_id, s.branch_id, (s.local_created_at AT TIME ZONE 'Africa/Khartoum')::date;

-- Branch Connectivity & Offline Status (based on devices.last_seen_at vs threshold)
CREATE OR REPLACE VIEW public.v_branch_connectivity_status
WITH (security_invoker = true) AS
SELECT
  b.organization_id,
  b.bakery_id,
  b.id AS branch_id,
  b.name AS branch_name,
  b.status AS branch_status,
  MAX(d.last_seen_at) AS last_seen_at,
  MAX(d.last_sync_at) AS last_sync_at,
  os.branch_offline_threshold_minutes,
  CASE
    WHEN MAX(d.last_seen_at) IS NULL THEN true
    WHEN MAX(d.last_seen_at) < now() - make_interval(mins => os.branch_offline_threshold_minutes) THEN true
    ELSE false
  END AS is_offline
FROM public.branches b
JOIN public.organization_settings os ON os.organization_id = b.organization_id
LEFT JOIN public.devices d ON d.branch_id = b.id AND d.is_active = true
GROUP BY b.organization_id, b.bakery_id, b.id, b.name, b.status, os.branch_offline_threshold_minutes;

-- Branch Daily P&L Summary (Sales vs COGS vs Operating Expenses — never conflating revenue with profit)
CREATE OR REPLACE VIEW public.v_daily_branch_pnl
WITH (security_invoker = true) AS
WITH daily_sales AS (
  SELECT
    s.organization_id,
    s.branch_id,
    (s.local_created_at AT TIME ZONE 'Africa/Khartoum')::date AS k_date,
    COALESCE(SUM(s.total_amount), 0.00) AS sales_sdg
  FROM public.sales s
  WHERE NOT s.is_voided AND s.sync_status = 'synced'
  GROUP BY s.organization_id, s.branch_id, (s.local_created_at AT TIME ZONE 'Africa/Khartoum')::date
),
daily_cogs AS (
  SELECT
    pim.organization_id,
    pim.branch_id,
    (pim.created_at AT TIME ZONE 'Africa/Khartoum')::date AS k_date,
    COALESCE(SUM(CASE WHEN pim.movement_type = 'sale_out' THEN pim.quantity * pim.unit_cost
                      WHEN pim.movement_type = 'sale_void_in' THEN -(pim.quantity * pim.unit_cost)
                      ELSE 0 END), 0.00) AS cogs_sdg,
    COALESCE(SUM(CASE WHEN pim.movement_type = 'stale_waste_out' THEN pim.quantity * pim.unit_cost ELSE 0 END), 0.00) AS bread_waste_sdg
  FROM public.product_inventory_movements pim
  GROUP BY pim.organization_id, pim.branch_id, (pim.created_at AT TIME ZONE 'Africa/Khartoum')::date
),
daily_exp AS (
  SELECT
    e.organization_id,
    e.branch_id,
    (e.expense_date AT TIME ZONE 'Africa/Khartoum')::date AS k_date,
    COALESCE(SUM(e.amount), 0.00) AS operating_expenses_sdg
  FROM public.expenses e
  WHERE e.status = 'approved'
  GROUP BY e.organization_id, e.branch_id, (e.expense_date AT TIME ZONE 'Africa/Khartoum')::date
),
daily_raw_waste AS (
  SELECT
    im.organization_id,
    im.branch_id,
    (im.created_at AT TIME ZONE 'Africa/Khartoum')::date AS k_date,
    COALESCE(SUM(im.quantity * im.unit_cost), 0.00) AS raw_waste_sdg
  FROM public.inventory_movements im
  WHERE im.movement_type IN ('waste_out', 'transfer_loss')
  GROUP BY im.organization_id, im.branch_id, (im.created_at AT TIME ZONE 'Africa/Khartoum')::date
)
SELECT
  COALESCE(ds.organization_id, dc.organization_id, de.organization_id, dw.organization_id) AS organization_id,
  COALESCE(ds.branch_id, dc.branch_id, de.branch_id, dw.branch_id) AS branch_id,
  COALESCE(ds.k_date, dc.k_date, de.k_date, dw.k_date) AS khartoum_date,
  COALESCE(ds.sales_sdg, 0.00) AS total_sales_sdg,
  round(COALESCE(dc.cogs_sdg, 0.00), 2) AS cogs_sdg,
  round(COALESCE(ds.sales_sdg, 0.00) - COALESCE(dc.cogs_sdg, 0.00), 2) AS gross_profit_sdg,
  COALESCE(de.operating_expenses_sdg, 0.00) AS operating_expenses_sdg,
  round(COALESCE(ds.sales_sdg, 0.00) - COALESCE(dc.cogs_sdg, 0.00) - COALESCE(de.operating_expenses_sdg, 0.00), 2) AS operating_profit_sdg,
  round(COALESCE(dc.bread_waste_sdg, 0.00) + COALESCE(dw.raw_waste_sdg, 0.00), 2) AS post_production_waste_sdg,
  round(COALESCE(ds.sales_sdg, 0.00) - COALESCE(dc.cogs_sdg, 0.00) - COALESCE(de.operating_expenses_sdg, 0.00) - COALESCE(dc.bread_waste_sdg, 0.00) - COALESCE(dw.raw_waste_sdg, 0.00), 2) AS net_profit_sdg
FROM daily_sales ds
FULL OUTER JOIN daily_cogs dc
  ON dc.organization_id = ds.organization_id AND dc.branch_id = ds.branch_id AND dc.k_date = ds.k_date
FULL OUTER JOIN daily_exp de
  ON de.organization_id = COALESCE(ds.organization_id, dc.organization_id)
  AND de.branch_id = COALESCE(ds.branch_id, dc.branch_id)
  AND de.k_date = COALESCE(ds.k_date, dc.k_date)
FULL OUTER JOIN daily_raw_waste dw
  ON dw.organization_id = COALESCE(ds.organization_id, dc.organization_id, de.organization_id)
  AND dw.branch_id = COALESCE(ds.branch_id, dc.branch_id, de.branch_id)
  AND dw.k_date = COALESCE(ds.k_date, dc.k_date, de.k_date);

GRANT SELECT ON public.v_daily_branch_sales TO authenticated;
GRANT SELECT ON public.v_branch_connectivity_status TO authenticated;
GRANT SELECT ON public.v_daily_branch_pnl TO authenticated;
