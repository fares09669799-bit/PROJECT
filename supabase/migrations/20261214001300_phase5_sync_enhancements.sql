-- ============================================================================
-- BakeManager V2.0 — Phase 5 Offline Sync Enhancements
-- Adds CREDIT_RECEIPT support and enforces price_offline_grace_hours in
-- public.rpc_sync_offline_batch while preserving strict RLS/RBAC security.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.rpc_sync_offline_batch(
  p_device_id UUID,
  p_operations JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_dev public.devices%ROWTYPE;
  v_settings public.bakery_settings%ROWTYPE;
  v_op JSONB;
  v_op_uuid UUID;
  v_op_type TEXT;
  v_entity_type TEXT;
  v_entity_id UUID;
  v_local_seq BIGINT;
  v_local_ts TIMESTAMPTZ;
  v_payload JSONB;
  v_results JSONB := '[]'::jsonb;
  v_skew_minutes NUMERIC;
  v_sale_qty NUMERIC(14,3);
  v_sale_price NUMERIC(14,2);
  v_sale_total NUMERIC(14,2);
  v_product_id UUID;
  v_price_row public.product_prices%ROWTYPE;
  v_newer_price public.product_prices%ROWTYPE;
  v_shift_id UUID;
  v_payment_method TEXT;
  v_res JSONB;
  v_conflict_id UUID;
  v_err TEXT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Unauthenticated';
  END IF;

  IF p_operations IS NULL OR jsonb_typeof(p_operations) <> 'array' THEN
    RAISE EXCEPTION 'p_operations must be a JSON array';
  END IF;

  SELECT * INTO v_dev FROM public.devices WHERE id = p_device_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Device not found';
  END IF;

  IF NOT v_dev.is_active OR v_dev.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'Device is inactive or revoked';
  END IF;

  IF NOT public.auth_has_permission(v_dev.organization_id, 'pos:sell')
     AND NOT public.auth_has_permission(v_dev.organization_id, 'shift:open')
     AND NOT public.auth_has_permission(v_dev.organization_id, 'sync:resolve') THEN
    RAISE EXCEPTION 'Permission denied for offline sync';
  END IF;

  IF NOT public.auth_can_access_branch(v_dev.organization_id, v_dev.bakery_id, v_dev.branch_id) THEN
    RAISE EXCEPTION 'Device branch scope violation';
  END IF;

  SELECT * INTO v_settings FROM public.bakery_settings WHERE bakery_id = v_dev.bakery_id;

  FOR v_op IN
    SELECT elem
    FROM jsonb_array_elements(p_operations) AS elem
    ORDER BY COALESCE((elem->>'local_seq')::BIGINT, 0) ASC
  LOOP
    v_op_uuid := (v_op->>'operation_uuid')::UUID;
    v_op_type := UPPER(COALESCE(v_op->>'operation_type', ''));
    v_entity_type := COALESCE(v_op->>'entity_type', 'unknown');
    v_entity_id := NULLIF(v_op->>'entity_id', '')::UUID;
    v_local_seq := COALESCE((v_op->>'local_seq')::BIGINT, 0);
    v_local_ts := COALESCE((v_op->>'local_timestamp')::TIMESTAMPTZ, timezone('utc', now()));
    v_payload := COALESCE(v_op->'payload', '{}'::jsonb);

    -- 1. Idempotency check
    IF EXISTS (SELECT 1 FROM public.sync_operation_logs WHERE operation_uuid = v_op_uuid) THEN
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'operation_uuid', v_op_uuid,
        'status', 'already_synced'
      ));
      CONTINUE;
    END IF;

    -- 2. Clock skew validation (future timestamps beyond threshold)
    v_skew_minutes := EXTRACT(EPOCH FROM (v_local_ts - timezone('utc', now()))) / 60.0;
    IF v_skew_minutes > COALESCE(v_settings.device_clock_skew_max_minutes, 15) THEN
      INSERT INTO public.sync_conflicts (
        organization_id, bakery_id, branch_id, device_id, operation_uuid,
        conflict_type, entity_type, entity_id, client_payload, server_snapshot, status
      )
      VALUES (
        v_dev.organization_id, v_dev.bakery_id, v_dev.branch_id, v_dev.id, v_op_uuid,
        'device_clock_skew', v_entity_type, v_entity_id, v_op,
        jsonb_build_object(
          'server_time', timezone('utc', now()),
          'skew_minutes', v_skew_minutes,
          'max_allowed_minutes', COALESCE(v_settings.device_clock_skew_max_minutes, 15)
        ),
        'open'
      )
      RETURNING id INTO v_conflict_id;

      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'operation_uuid', v_op_uuid,
        'status', 'conflict',
        'conflict_type', 'device_clock_skew',
        'conflict_id', v_conflict_id,
        'error_message', 'Device clock exceeds allowed future skew threshold'
      ));
      CONTINUE;
    END IF;

    BEGIN
      IF v_op_type = 'SHIFT_OPEN' THEN
        v_res := public.rpc_open_cash_session(
          v_dev.branch_id,
          v_dev.id,
          COALESCE((v_payload->>'opening_float_sdg')::NUMERIC, 0),
          COALESCE(v_entity_id, NULLIF(v_payload->>'cash_session_id', '')::UUID),
          v_local_ts,
          v_payload->>'notes'
        );

      ELSIF v_op_type = 'SALE_CREATE' THEN
        v_shift_id := (v_payload->>'cash_session_id')::UUID;
        v_product_id := (v_payload->>'product_id')::UUID;
        v_sale_qty := (v_payload->>'quantity_loaves')::NUMERIC;
        v_sale_price := (v_payload->>'unit_price_sdg')::NUMERIC;
        v_sale_total := (v_payload->>'total_amount_sdg')::NUMERIC;
        v_payment_method := COALESCE(v_payload->>'payment_method', 'cash');

        -- Verify submitted price existed at local_timestamp (anti-tamper)
        SELECT * INTO v_price_row
        FROM public.product_prices
        WHERE organization_id = v_dev.organization_id
          AND product_id = v_product_id
          AND (branch_id = v_dev.branch_id OR (branch_id IS NULL AND bakery_id = v_dev.bakery_id))
          AND unit_price_sdg = v_sale_price
          AND effective_from <= v_local_ts
        ORDER BY branch_id NULLS LAST, effective_from DESC
        LIMIT 1;

        IF NOT FOUND OR ROUND(v_sale_qty * v_sale_price, 2) <> ROUND(v_sale_total, 2) THEN
          INSERT INTO public.sync_conflicts (
            organization_id, bakery_id, branch_id, device_id, operation_uuid,
            conflict_type, entity_type, entity_id, client_payload, server_snapshot, status
          )
          VALUES (
            v_dev.organization_id, v_dev.bakery_id, v_dev.branch_id, v_dev.id, v_op_uuid,
            'tampered_payload', 'sale', v_entity_id, v_op,
            jsonb_build_object(
              'reason', 'Submitted unit_price_sdg or total_amount_sdg does not match authoritative pricing history',
              'expected_total', ROUND(v_sale_qty * v_sale_price, 2)
            ),
            'open'
          )
          RETURNING id INTO v_conflict_id;

          v_results := v_results || jsonb_build_array(jsonb_build_object(
            'operation_uuid', v_op_uuid,
            'status', 'conflict',
            'conflict_type', 'tampered_payload',
            'conflict_id', v_conflict_id,
            'error_message', 'Tampered price or arithmetic mismatch detected'
          ));
          CONTINUE;
        END IF;

        -- Check if device had already synced AFTER a newer price OR exceeded grace window
        SELECT * INTO v_newer_price
        FROM public.product_prices
        WHERE organization_id = v_dev.organization_id
          AND product_id = v_product_id
          AND (branch_id = v_dev.branch_id OR (branch_id IS NULL AND bakery_id = v_dev.bakery_id))
          AND effective_from > v_price_row.effective_from
          AND effective_from <= v_local_ts
        ORDER BY effective_from DESC
        LIMIT 1;

        IF FOUND AND (
          (v_dev.last_sync_at IS NOT NULL AND v_dev.last_sync_at > v_newer_price.created_at)
          OR v_local_ts > (v_newer_price.effective_from + make_interval(hours => COALESCE(v_settings.price_offline_grace_hours, 24)))
        ) THEN
          INSERT INTO public.sync_conflicts (
            organization_id, bakery_id, branch_id, device_id, operation_uuid,
            conflict_type, entity_type, entity_id, client_payload, server_snapshot, status
          )
          VALUES (
            v_dev.organization_id, v_dev.bakery_id, v_dev.branch_id, v_dev.id, v_op_uuid,
            'price_mismatch', 'sale', v_entity_id, v_op,
            jsonb_build_object(
              'expected_price_sdg', v_newer_price.unit_price_sdg,
              'effective_from', v_newer_price.effective_from,
              'grace_hours', COALESCE(v_settings.price_offline_grace_hours, 24),
              'device_last_sync_at', v_dev.last_sync_at
            ),
            'open'
          )
          RETURNING id INTO v_conflict_id;

          v_results := v_results || jsonb_build_array(jsonb_build_object(
            'operation_uuid', v_op_uuid,
            'status', 'conflict',
            'conflict_type', 'price_mismatch',
            'conflict_id', v_conflict_id,
            'error_message', 'Newer authoritative price was already known or offline grace period expired'
          ));
          CONTINUE;
        END IF;

        v_res := public.rpc_create_sale(
          v_dev.branch_id,
          v_shift_id,
          v_dev.id,
          v_product_id,
          v_sale_qty,
          v_payment_method,
          v_payload->>'payment_reference',
          v_payload->>'customer_name',
          v_payload->>'notes',
          v_op_uuid,
          COALESCE(v_entity_id, NULLIF(v_payload->>'sale_id', '')::UUID),
          v_local_ts,
          TRUE,
          v_sale_price
        );

      ELSIF v_op_type = 'CASH_HANDOVER' THEN
        v_res := public.rpc_record_cash_handover(
          (v_payload->>'cash_session_id')::UUID,
          (v_payload->>'amount_sdg')::NUMERIC,
          v_payload->>'recipient_name',
          v_payload->>'notes',
          v_op_uuid
        );

      ELSIF v_op_type = 'CREDIT_RECEIPT' THEN
        v_res := public.rpc_record_credit_receipt(
          (v_payload->>'cash_session_id')::UUID,
          (v_payload->>'amount_sdg')::NUMERIC,
          COALESCE(v_payload->>'customer_name', 'عميل آجل'),
          v_payload->>'reference_code',
          v_payload->>'notes',
          v_op_uuid
        );

      ELSIF v_op_type = 'SHIFT_CLOSE' THEN
        v_res := public.rpc_close_cash_session(
          (v_payload->>'cash_session_id')::UUID,
          (v_payload->>'actual_cash_counted_sdg')::NUMERIC,
          v_payload->>'variance_notes'
        );

      ELSE
        RAISE EXCEPTION 'Unsupported operation_type: %', v_op_type;
      END IF;

      -- Record idempotency log
      INSERT INTO public.sync_operation_logs (
        organization_id, bakery_id, branch_id, device_id, user_id,
        operation_uuid, local_seq, operation_type, entity_type, entity_id,
        local_timestamp, status
      )
      VALUES (
        v_dev.organization_id, v_dev.bakery_id, v_dev.branch_id, v_dev.id, v_user_id,
        v_op_uuid, v_local_seq, v_op_type, v_entity_type, v_entity_id,
        v_local_ts, 'synced'
      );

      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'operation_uuid', v_op_uuid,
        'status', 'synced',
        'result', v_res
      ));

    EXCEPTION WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;

      INSERT INTO public.sync_conflicts (
        organization_id, bakery_id, branch_id, device_id, operation_uuid,
        conflict_type, entity_type, entity_id, client_payload, server_snapshot, status
      )
      VALUES (
        v_dev.organization_id, v_dev.bakery_id, v_dev.branch_id, v_dev.id, v_op_uuid,
        CASE
          WHEN v_err ILIKE '%not open%' OR v_err ILIKE '%already%' THEN 'duplicate_shift_close'
          WHEN v_err ILIKE '%inactive%' OR v_err ILIKE '%scope%' THEN 'inactive_branch_or_user'
          ELSE 'financial_rule_violation'
        END,
        v_entity_type, v_entity_id, v_op,
        jsonb_build_object('error', v_err),
        'open'
      )
      RETURNING id INTO v_conflict_id;

      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'operation_uuid', v_op_uuid,
        'status', 'conflict',
        'conflict_id', v_conflict_id,
        'error_message', v_err
      ));
    END;
  END LOOP;

  UPDATE public.devices
  SET last_sync_at = timezone('utc', now()),
      last_seen_at = timezone('utc', now()),
      updated_at = timezone('utc', now())
  WHERE id = v_dev.id;

  RETURN jsonb_build_object(
    'device_id', v_dev.id,
    'processed_count', jsonb_array_length(v_results),
    'server_time', timezone('utc', now()),
    'results', v_results
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_sync_offline_batch(UUID, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_sync_offline_batch(UUID, JSONB) TO authenticated;
