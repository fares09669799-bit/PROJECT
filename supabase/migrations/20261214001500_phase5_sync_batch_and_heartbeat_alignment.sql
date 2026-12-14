-- ============================================================================
-- Migration 0015: Phase 5 — Offline Sync Batch Alignment, Credit Receipts & Grace Window
-- Aligns public.rpc_sync_offline_batch with client offline contracts, supports
-- CREDIT_RECEIPT, enforces price_offline_grace_hours, isolates per-operation exceptions,
-- and returns structured { device_id, processed_count, server_time, results } JSONB.
-- ============================================================================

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
  v_entity_type text;
  v_entity_id uuid;
  v_local_seq bigint;
  v_local_ts timestamptz;
  v_payload jsonb;
  v_existing_status text;
  v_results jsonb := '[]'::jsonb;
  v_sync_op_id uuid;
  v_conflict_id uuid;
  v_conflict_type text;
  v_server_snapshot jsonb;
  v_err text;
  -- Sale vars
  v_price public.product_prices%ROWTYPE;
  v_newer_price public.product_prices%ROWTYPE;
  v_product_id uuid;
  v_price_id uuid;
  v_shift_id uuid;
  v_qty integer;
  v_unit_price numeric(14,2);
  v_total numeric(14,2);
  v_cash_in numeric(14,2);
  v_bank_in numeric(14,2);
  v_change numeric(14,2);
  v_rem numeric(14,2);
  v_net_cash numeric(14,2);
  v_pay_method text;
  v_pbal public.product_inventory_balances%ROWTYPE;
  -- Credit / handover vars
  v_amt numeric(14,2);
  v_sale public.sales%ROWTYPE;
  v_already_collected numeric(14,2);
  -- Shift vars
  v_cs public.cash_sessions%ROWTYPE;
  v_opening_cash numeric(14,2);
  v_server_expected numeric(14,2);
  v_client_expected numeric(14,2);
  v_actual_cash numeric(14,2);
  v_variance numeric(14,2);
  v_now timestamptz := now();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_operations IS NULL OR jsonb_typeof(p_operations) <> 'array' OR jsonb_array_length(p_operations) > 50 THEN
    RAISE EXCEPTION 'p_operations must be a JSON array of at most 50 operations';
  END IF;

  SELECT * INTO v_dev FROM public.devices WHERE id = p_device_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Device not found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT private.has_branch_access(v_dev.organization_id, v_dev.branch_id)
     OR NOT (
       private.has_permission(v_dev.organization_id, v_dev.branch_id, 'pos:sell')
       OR private.has_permission(v_dev.organization_id, v_dev.branch_id, 'shift:approve')
       OR private.has_permission(v_dev.organization_id, v_dev.branch_id, 'sync:resolve')
     ) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_branch FROM public.branches WHERE id = v_dev.branch_id;
  SELECT * INTO v_settings FROM public.organization_settings WHERE organization_id = v_dev.organization_id;

  FOR v_op IN
    SELECT value FROM jsonb_array_elements(p_operations) ORDER BY COALESCE((value ->> 'local_seq')::bigint, 0) ASC
  LOOP
    v_op_uuid := (v_op ->> 'operation_uuid')::uuid;
    v_op_type := UPPER(COALESCE(v_op ->> 'operation_type', ''));
    v_entity_type := COALESCE(NULLIF(v_op ->> 'entity_type', ''), 'unknown');
    v_entity_id := COALESCE(NULLIF(v_op ->> 'entity_id', '')::uuid, private.generate_uuid_v7());
    v_local_seq := COALESCE((v_op ->> 'local_seq')::bigint, 0);
    v_local_ts := COALESCE((v_op ->> 'local_timestamp')::timestamptz, v_now);
    v_payload := COALESCE(v_op -> 'payload', '{}'::jsonb);
    v_conflict_type := NULL;
    v_server_snapshot := '{}'::jsonb;
    v_conflict_id := NULL;
    v_err := NULL;

    -- 1. Server-side idempotency check
    SELECT status INTO v_existing_status FROM public.sync_operations WHERE operation_uuid = v_op_uuid;
    IF FOUND THEN
      v_results := v_results || jsonb_build_object(
        'operation_uuid', v_op_uuid,
        'status', 'already_synced'
      );
      CONTINUE;
    END IF;

    -- 2. Inactive device/branch or severe future clock skew check
    IF NOT v_dev.is_active OR v_branch.status <> 'active' THEN
      v_conflict_type := 'inactive_branch_or_user';
      v_server_snapshot := jsonb_build_object('device_active', v_dev.is_active, 'branch_status', v_branch.status);
      v_err := 'Device or branch is inactive';
    ELSIF v_local_ts > v_now + make_interval(mins => COALESCE(v_settings.device_clock_skew_max_minutes, 15)) THEN
      v_conflict_type := 'device_clock_skew';
      v_server_snapshot := jsonb_build_object(
        'server_time', v_now,
        'local_timestamp', v_local_ts,
        'max_allowed_minutes', COALESCE(v_settings.device_clock_skew_max_minutes, 15)
      );
      v_err := 'Device clock exceeds allowed future skew threshold';
    END IF;

    -- 3. Dispatch atomic operation inside isolated subtransaction savepoint
    IF v_conflict_type IS NULL THEN
      BEGIN
        IF v_op_type = 'SHIFT_OPEN' THEN
          v_shift_id := COALESCE(v_entity_id, NULLIF(v_payload ->> 'cash_session_id', '')::uuid);
          v_opening_cash := COALESCE((v_payload ->> 'opening_cash')::numeric, (v_payload ->> 'opening_float_sdg')::numeric, 0);

          IF v_opening_cash < 0 THEN
            v_conflict_type := 'financial_rule_violation';
            v_server_snapshot := jsonb_build_object('reason', 'Negative opening cash');
            v_err := 'Opening cash cannot be negative';
          ELSIF EXISTS (
            SELECT 1 FROM public.cash_sessions
            WHERE branch_id = v_dev.branch_id AND cashier_id = v_uid AND status = 'open'
          ) THEN
            v_conflict_type := 'financial_rule_violation';
            v_server_snapshot := jsonb_build_object('reason', 'Cashier already has an open session on server');
            v_err := 'Cashier already has an open session on server';
          ELSE
            INSERT INTO public.cash_sessions (
              id, organization_id, bakery_id, branch_id, cashier_id, device_id,
              session_number, opened_at, opening_cash, expected_cash, status, idempotency_key, sync_status
            ) VALUES (
              v_shift_id, v_dev.organization_id, v_branch.bakery_id, v_dev.branch_id, v_uid, v_dev.id,
              v_payload ->> 'session_number', v_local_ts, v_opening_cash,
              v_opening_cash, 'open', v_op_uuid::text, 'synced'
            );

            IF v_opening_cash > 0 THEN
              INSERT INTO public.cash_transactions (
                organization_id, branch_id, cash_session_id, transaction_type, direction,
                amount, reference_type, reference_id, idempotency_key, created_by, local_created_at
              ) VALUES (
                v_dev.organization_id, v_dev.branch_id, v_shift_id, 'opening', 'in',
                v_opening_cash, 'cash_sessions', v_shift_id,
                'open:' || v_op_uuid::text, v_uid, v_local_ts
              );
            END IF;
          END IF;

        ELSIF v_op_type = 'SALE_CREATE' THEN
          v_shift_id := (v_payload ->> 'cash_session_id')::uuid;
          v_product_id := (v_payload ->> 'product_id')::uuid;
          v_price_id := NULLIF(v_payload ->> 'product_price_id', '')::uuid;
          v_qty := COALESCE((v_payload ->> 'quantity')::integer, (v_payload ->> 'quantity_loaves')::integer);
          v_unit_price := COALESCE((v_payload ->> 'unit_price')::numeric, (v_payload ->> 'unit_price_sdg')::numeric);
          v_total := COALESCE((v_payload ->> 'total_amount')::numeric, (v_payload ->> 'total_amount_sdg')::numeric);
          v_cash_in := COALESCE((v_payload ->> 'cash_received_amount')::numeric, 0);
          v_bank_in := COALESCE((v_payload ->> 'bank_transfer_amount')::numeric, 0);
          v_change := COALESCE((v_payload ->> 'change_amount')::numeric, 0);
          v_rem := COALESCE((v_payload ->> 'remaining_amount')::numeric, 0);
          v_pay_method := COALESCE(NULLIF(v_payload ->> 'payment_method', ''), 'cash');

          IF v_price_id IS NOT NULL THEN
            SELECT * INTO v_price FROM public.product_prices
            WHERE id = v_price_id
              AND organization_id = v_dev.organization_id
              AND product_id = v_product_id
              AND approval_status = 'approved';
          ELSE
            SELECT * INTO v_price FROM public.product_prices
            WHERE organization_id = v_dev.organization_id
              AND product_id = v_product_id
              AND (branch_id = v_dev.branch_id OR branch_id IS NULL)
              AND approval_status = 'approved'
              AND unit_price = v_unit_price
              AND effective_from <= v_local_ts
            ORDER BY branch_id NULLS LAST, effective_from DESC
            LIMIT 1;
          END IF;

          IF NOT FOUND OR v_price.unit_price <> v_unit_price OR v_qty IS NULL OR v_qty <= 0
             OR ROUND(v_qty * v_unit_price, 2) <> ROUND(v_total, 2)
             OR v_price.effective_from > v_local_ts
             OR v_change > v_cash_in
             OR ROUND((v_cash_in - v_change) + v_bank_in + v_rem, 2) <> ROUND(v_total, 2) THEN
            v_conflict_type := 'tampered_payload';
            v_server_snapshot := jsonb_build_object(
              'reason', 'Submitted price, price version, or arithmetic mismatch against authoritative product_prices',
              'expected_total', ROUND(COALESCE(v_qty, 0) * COALESCE(v_unit_price, 0), 2)
            );
            v_err := 'Price or arithmetic mismatch against authoritative product_prices';
          ELSE
            -- Check newer effective approved price at local_timestamp + offline grace window
            SELECT * INTO v_newer_price FROM public.product_prices
            WHERE organization_id = v_dev.organization_id
              AND product_id = v_price.product_id
              AND (branch_id = v_dev.branch_id OR branch_id IS NULL)
              AND is_active = true
              AND approval_status = 'approved'
              AND effective_from <= v_local_ts
              AND effective_from > v_price.effective_from
              AND (effective_to IS NULL OR effective_to > v_local_ts)
              AND id <> v_price.id
            ORDER BY branch_id NULLS LAST, effective_from DESC
            LIMIT 1;

            IF FOUND AND (
              (v_dev.last_sync_at IS NOT NULL AND v_dev.last_sync_at > v_newer_price.created_at)
              OR v_local_ts > (v_newer_price.effective_from + make_interval(hours => COALESCE(v_settings.price_offline_grace_hours, 24)))
            ) THEN
              v_conflict_type := 'price_mismatch';
              v_server_snapshot := jsonb_build_object(
                'expected_price_id', v_newer_price.id,
                'expected_unit_price', v_newer_price.unit_price,
                'effective_from', v_newer_price.effective_from,
                'grace_hours', COALESCE(v_settings.price_offline_grace_hours, 24),
                'device_last_sync_at', v_dev.last_sync_at
              );
              v_err := 'Newer authoritative price was already known or offline grace period expired';
            ELSE
              SELECT * INTO v_cs FROM public.cash_sessions
              WHERE id = v_shift_id AND branch_id = v_dev.branch_id AND status = 'open'
              FOR UPDATE;
              IF NOT FOUND THEN
                v_conflict_type := 'financial_rule_violation';
                v_server_snapshot := jsonb_build_object('reason', 'Target cash session not open in branch', 'cash_session_id', v_shift_id);
                v_err := 'Target cash session not open in branch';
              ELSE
                INSERT INTO public.sales (
                  id, organization_id, bakery_id, branch_id, cash_session_id, cashier_id, created_by, device_id,
                  sale_number, total_quantity, total_amount, cash_received_amount, bank_transfer_amount,
                  change_amount, remaining_amount, payment_method, local_created_at, server_received_at,
                  idempotency_key, sync_status
                ) VALUES (
                  v_entity_id, v_dev.organization_id, v_branch.bakery_id, v_dev.branch_id,
                  v_shift_id, v_uid, v_uid, v_dev.id,
                  v_payload ->> 'sale_number', v_qty, v_total, v_cash_in, v_bank_in,
                  v_change, v_rem, v_pay_method, v_local_ts, v_now,
                  v_op_uuid::text, 'synced'
                );

                INSERT INTO public.sale_items (
                  organization_id, sale_id, product_id, product_price_id, quantity, unit_price, line_total
                ) VALUES (
                  v_dev.organization_id, v_entity_id, v_product_id, v_price.id,
                  v_qty, v_unit_price, v_total
                );

                INSERT INTO public.product_inventory_balances (organization_id, branch_id, product_id)
                VALUES (v_dev.organization_id, v_dev.branch_id, v_product_id)
                ON CONFLICT (branch_id, product_id) DO NOTHING;

                SELECT * INTO v_pbal FROM public.product_inventory_balances
                WHERE branch_id = v_dev.branch_id AND product_id = v_product_id FOR UPDATE;

                UPDATE public.product_inventory_balances
                SET out_qty = out_qty + v_qty, current_qty = current_qty - v_qty
                WHERE id = v_pbal.id;

                INSERT INTO public.product_inventory_movements (
                  organization_id, branch_id, product_id, movement_type, quantity, unit_cost,
                  balance_before, balance_after, reference_type, reference_id, idempotency_key, created_by
                ) VALUES (
                  v_dev.organization_id, v_dev.branch_id, v_product_id, 'sale_out',
                  v_qty, v_pbal.avg_unit_cost, v_pbal.current_qty, v_pbal.current_qty - v_qty,
                  'sales', v_entity_id, 'sale_bread:' || v_op_uuid::text, v_uid
                );

                v_net_cash := v_cash_in - v_change;
                IF v_net_cash > 0 THEN
                  INSERT INTO public.cash_transactions (
                    organization_id, branch_id, cash_session_id, transaction_type, direction,
                    amount, reference_type, reference_id, idempotency_key, created_by, local_created_at
                  ) VALUES (
                    v_dev.organization_id, v_dev.branch_id, v_shift_id,
                    'sale_receipt', 'in', v_net_cash, 'sales', v_entity_id,
                    'sale_cash:' || v_op_uuid::text, v_uid, v_local_ts
                  );
                END IF;
              END IF;
            END IF;
          END IF;

        ELSIF v_op_type = 'CASH_HANDOVER' THEN
          v_shift_id := (v_payload ->> 'cash_session_id')::uuid;
          v_amt := COALESCE((v_payload ->> 'amount')::numeric, (v_payload ->> 'amount_sdg')::numeric, 0);

          SELECT * INTO v_cs FROM public.cash_sessions
          WHERE id = v_shift_id AND branch_id = v_dev.branch_id AND status = 'open'
          FOR UPDATE;
          IF NOT FOUND OR v_amt <= 0 THEN
            v_conflict_type := 'financial_rule_violation';
            v_server_snapshot := jsonb_build_object('reason', 'Open cash session required and handover amount must be > 0');
            v_err := 'Invalid session or handover amount';
          ELSE
            INSERT INTO public.cash_handovers (
              id, organization_id, branch_id, cash_session_id, handed_over_by,
              amount, handover_type, status, idempotency_key, local_created_at, notes
            ) VALUES (
              v_entity_id, v_dev.organization_id, v_dev.branch_id, v_shift_id, v_uid,
              v_amt, v_payload ->> 'handover_type', 'recorded',
              v_op_uuid::text, v_local_ts, v_payload ->> 'notes'
            );

            INSERT INTO public.cash_transactions (
              organization_id, branch_id, cash_session_id, transaction_type, direction,
              amount, reference_type, reference_id, idempotency_key, created_by, local_created_at, notes
            ) VALUES (
              v_dev.organization_id, v_dev.branch_id, v_shift_id,
              'handover_out', 'out', v_amt, 'cash_handovers', v_entity_id,
              'ho_cash:' || v_op_uuid::text, v_uid, v_local_ts, v_payload ->> 'notes'
            );
          END IF;

        ELSIF v_op_type = 'CREDIT_RECEIPT' THEN
          v_shift_id := NULLIF(v_payload ->> 'cash_session_id', '')::uuid;
          v_amt := COALESCE((v_payload ->> 'amount')::numeric, (v_payload ->> 'amount_sdg')::numeric, 0);
          v_pay_method := COALESCE(NULLIF(v_payload ->> 'payment_method', ''), 'cash');

          SELECT * INTO v_sale FROM public.sales
          WHERE id = (v_payload ->> 'sale_id')::uuid
            AND organization_id = v_dev.organization_id
            AND branch_id = v_dev.branch_id
          FOR UPDATE;

          IF NOT FOUND OR v_sale.is_voided THEN
            v_conflict_type := 'financial_rule_violation';
            v_server_snapshot := jsonb_build_object('reason', 'Credit sale not found or voided');
            v_err := 'Valid non-voided credit sale not found';
          ELSIF v_pay_method NOT IN ('cash', 'bank_transfer') THEN
            v_conflict_type := 'financial_rule_violation';
            v_server_snapshot := jsonb_build_object('reason', 'Unsupported credit receipt payment method');
            v_err := 'Unsupported credit receipt payment method';
          ELSE
            SELECT COALESCE(SUM(amount), 0.00) INTO v_already_collected
            FROM public.customer_credit_receipts WHERE sale_id = v_sale.id;

            IF v_amt <= 0 OR (v_already_collected + v_amt) > v_sale.remaining_amount THEN
              v_conflict_type := 'financial_rule_violation';
              v_server_snapshot := jsonb_build_object(
                'remaining_amount', v_sale.remaining_amount,
                'already_collected', v_already_collected,
                'submitted_amount', v_amt
              );
              v_err := 'Receipt amount exceeds uncollected credit balance';
            ELSIF v_pay_method = 'cash' AND NOT EXISTS (
              SELECT 1 FROM public.cash_sessions
              WHERE id = v_shift_id AND branch_id = v_dev.branch_id AND status = 'open'
            ) THEN
              v_conflict_type := 'financial_rule_violation';
              v_server_snapshot := jsonb_build_object('reason', 'Open cash session required for cash credit receipt');
              v_err := 'Open cash session required for cash credit receipt';
            ELSE
              INSERT INTO public.customer_credit_receipts (
                id, organization_id, branch_id, sale_id, cash_session_id,
                payment_method, amount, local_created_at, idempotency_key, created_by
              ) VALUES (
                v_entity_id, v_dev.organization_id, v_dev.branch_id, v_sale.id,
                CASE WHEN v_pay_method = 'cash' THEN v_shift_id ELSE NULL END,
                v_pay_method, v_amt, v_local_ts, v_op_uuid::text, v_uid
              );

              IF v_pay_method = 'cash' THEN
                INSERT INTO public.cash_transactions (
                  organization_id, branch_id, cash_session_id, transaction_type, direction,
                  amount, reference_type, reference_id, idempotency_key, created_by, local_created_at, notes
                ) VALUES (
                  v_dev.organization_id, v_dev.branch_id, v_shift_id, 'credit_sale_receipt', 'in',
                  v_amt, 'customer_credit_receipts', v_entity_id, 'credit_rec:' || v_op_uuid::text,
                  v_uid, v_local_ts, 'تحصيل مبيعات آجل #' || v_sale.sale_number
                );
              END IF;
            END IF;
          END IF;

        ELSIF v_op_type = 'SHIFT_CLOSE' THEN
          v_shift_id := COALESCE(NULLIF(v_payload ->> 'cash_session_id', '')::uuid, v_entity_id);
          SELECT * INTO v_cs FROM public.cash_sessions
          WHERE id = v_shift_id AND branch_id = v_dev.branch_id
          FOR UPDATE;

          IF NOT FOUND THEN
            v_conflict_type := 'financial_rule_violation';
            v_server_snapshot := jsonb_build_object('reason', 'Target cash session not found');
            v_err := 'Target cash session not found';
          ELSIF v_cs.status <> 'open' THEN
            v_conflict_type := 'duplicate_shift_close';
            v_server_snapshot := jsonb_build_object('current_status', v_cs.status, 'closed_at', v_cs.closed_at);
            v_err := 'Cash session already closed or pending approval';
          ELSE
            v_server_expected := private.compute_session_expected_cash(v_cs.id);
            v_client_expected := (v_payload ->> 'client_expected_cash')::numeric;
            v_actual_cash := COALESCE(
              (v_payload ->> 'actual_cash')::numeric,
              (v_payload ->> 'actual_cash_counted_sdg')::numeric
            );
            v_variance := v_actual_cash - v_server_expected;

            -- Transition to pending_approval so Offline Shift Chaining unblocks Shift #2 immediately
            UPDATE public.cash_sessions
            SET closed_at = v_local_ts,
                client_expected_cash = v_client_expected,
                expected_cash = v_server_expected,
                actual_cash = v_actual_cash,
                variance_amount = v_variance,
                variance_reason = COALESCE(v_payload ->> 'variance_reason', v_payload ->> 'variance_notes'),
                status = 'pending_approval',
                sync_status = 'synced'
            WHERE id = v_cs.id;

            INSERT INTO public.approvals (
              organization_id, branch_id, approval_type, entity_type, entity_id, requested_by
            ) VALUES (
              v_dev.organization_id, v_dev.branch_id, 'cash_variance', 'cash_sessions', v_cs.id, v_uid
            );
          END IF;

        ELSE
          v_conflict_type := 'financial_rule_violation';
          v_server_snapshot := jsonb_build_object('reason', 'Unsupported operation_type', 'operation_type', v_op_type);
          v_err := 'Unsupported operation_type: ' || v_op_type;
        END IF;

      EXCEPTION WHEN OTHERS THEN
        GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;
        v_conflict_type := CASE
          WHEN v_err ILIKE '%not open%' OR v_err ILIKE '%already%' THEN 'duplicate_shift_close'
          WHEN v_err ILIKE '%inactive%' OR v_err ILIKE '%forbidden%' THEN 'inactive_branch_or_user'
          ELSE 'financial_rule_violation'
        END;
        v_server_snapshot := jsonb_build_object('error', v_err);
      END;
    END IF;

    IF v_conflict_type IS NULL THEN
      INSERT INTO public.sync_operations (
        organization_id, branch_id, device_id, user_id, operation_uuid,
        operation_type, entity_type, entity_id, local_seq, local_created_at,
        server_received_at, payload, status
      ) VALUES (
        v_dev.organization_id, v_dev.branch_id, v_dev.id, v_uid, v_op_uuid,
        v_op_type, v_entity_type, v_entity_id, v_local_seq, v_local_ts,
        v_now, v_payload, 'synced'
      );

      v_results := v_results || jsonb_build_object(
        'operation_uuid', v_op_uuid,
        'status', 'synced'
      );
    ELSE
      INSERT INTO public.sync_operations (
        organization_id, branch_id, device_id, user_id, operation_uuid,
        operation_type, entity_type, entity_id, local_seq, local_created_at,
        server_received_at, payload, status, error_message
      ) VALUES (
        v_dev.organization_id, v_dev.branch_id, v_dev.id, v_uid, v_op_uuid,
        v_op_type, v_entity_type, v_entity_id, v_local_seq, v_local_ts,
        v_now, v_payload, 'conflict', COALESCE(v_err, v_conflict_type)
      ) RETURNING id INTO v_sync_op_id;

      INSERT INTO public.sync_conflicts (
        organization_id, branch_id, sync_operation_id, conflict_type, server_snapshot, client_payload
      ) VALUES (
        v_dev.organization_id, v_dev.branch_id, v_sync_op_id, v_conflict_type, v_server_snapshot, v_op
      ) RETURNING id INTO v_conflict_id;

      v_results := v_results || jsonb_build_object(
        'operation_uuid', v_op_uuid,
        'status', 'conflict',
        'conflict_type', v_conflict_type,
        'conflict_id', v_conflict_id,
        'error_message', COALESCE(v_err, v_conflict_type)
      );
    END IF;
  END LOOP;

  UPDATE public.devices SET last_seen_at = v_now, last_sync_at = v_now WHERE id = v_dev.id;

  RETURN jsonb_build_object(
    'device_id', v_dev.id,
    'processed_count', jsonb_array_length(v_results),
    'server_time', v_now,
    'results', v_results
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_sync_offline_batch(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_sync_offline_batch(uuid, jsonb) TO authenticated;
