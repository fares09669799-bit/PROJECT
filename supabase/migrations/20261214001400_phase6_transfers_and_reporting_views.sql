-- ============================================================================
-- Migration 0014: Phase 6 — Transfer Discrepancy Resolution RPC & Reporting Views
-- ============================================================================

-- 1. Resolve Inter-Branch Transfer Discrepancy Atomically
-- Allows owner/manager to either post the missing quantity as 'transfer_loss' (resolved_loss)
-- or return the missing quantity back to source branch inventory (resolved_returned).
CREATE OR REPLACE FUNCTION public.rpc_resolve_transfer_discrepancy(
  p_transfer_item_id uuid,
  p_resolution text,
  p_notes text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_item public.stock_transfer_items%ROWTYPE;
  v_t public.stock_transfers%ROWTYPE;
  v_missing_base numeric(14,3);
  v_bal public.inventory_balances%ROWTYPE;
  v_new_qty numeric(14,3);
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_resolution NOT IN ('resolved_loss', 'resolved_returned') THEN
    RAISE EXCEPTION 'Invalid discrepancy resolution: %', p_resolution;
  END IF;

  SELECT * INTO v_item FROM public.stock_transfer_items WHERE id = p_transfer_item_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transfer item not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_item.discrepancy_status <> 'pending_approval' THEN
    RAISE EXCEPTION 'Discrepancy is already in status %', v_item.discrepancy_status;
  END IF;

  SELECT * INTO v_t FROM public.stock_transfers WHERE id = v_item.transfer_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Parent transfer not found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT private.has_permission(v_t.organization_id, v_t.destination_branch_id, 'transfer:manage')
     AND NOT private.is_org_owner(v_t.organization_id) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  v_missing_base := GREATEST(0, v_item.base_dispatched_qty - v_item.base_received_qty);

  IF p_resolution = 'resolved_loss' AND v_missing_base > 0 THEN
    -- Record explicit transfer_loss audit movement on destination branch (0 balance delta since stock never entered)
    SELECT * INTO v_bal
    FROM public.inventory_balances
    WHERE branch_id = v_t.destination_branch_id AND raw_material_id = v_item.raw_material_id
    FOR UPDATE;

    INSERT INTO public.inventory_movements (
      organization_id, branch_id, raw_material_id, movement_type,
      quantity, input_qty, input_unit, unit_cost,
      balance_before, balance_after, reference_type, reference_id,
      idempotency_key, created_by, notes
    ) VALUES (
      v_t.organization_id, v_t.destination_branch_id, v_item.raw_material_id, 'transfer_loss',
      v_missing_base, v_item.dispatched_qty - v_item.received_qty, v_item.unit, v_item.unit_cost,
      COALESCE(v_bal.current_qty, 0), COALESCE(v_bal.current_qty, 0), 'stock_transfers', v_t.id,
      'trf_loss:' || v_item.id::text, v_uid,
      COALESCE(p_notes, v_item.discrepancy_reason, 'فاقد تحويل بين الفروع')
    );
  ELSIF p_resolution = 'resolved_returned' AND v_missing_base > 0 THEN
    -- Return the unreceived quantity back to source branch
    INSERT INTO public.inventory_balances (organization_id, branch_id, raw_material_id)
    VALUES (v_t.organization_id, v_t.source_branch_id, v_item.raw_material_id)
    ON CONFLICT (branch_id, raw_material_id) DO NOTHING;

    SELECT * INTO v_bal
    FROM public.inventory_balances
    WHERE branch_id = v_t.source_branch_id AND raw_material_id = v_item.raw_material_id
    FOR UPDATE;

    v_new_qty := v_bal.current_qty + v_missing_base;

    UPDATE public.inventory_balances
    SET in_qty = in_qty + v_missing_base,
        current_qty = v_new_qty
    WHERE id = v_bal.id;

    INSERT INTO public.inventory_movements (
      organization_id, branch_id, raw_material_id, movement_type,
      quantity, input_qty, input_unit, unit_cost,
      balance_before, balance_after, reference_type, reference_id,
      idempotency_key, created_by, notes
    ) VALUES (
      v_t.organization_id, v_t.source_branch_id, v_item.raw_material_id, 'adjustment_in',
      v_missing_base, v_item.dispatched_qty - v_item.received_qty, v_item.unit, v_item.unit_cost,
      v_bal.current_qty, v_new_qty, 'stock_transfers', v_t.id,
      'trf_return:' || v_item.id::text, v_uid,
      COALESCE(p_notes, 'إرجاع فرق تحويل للفرع المصدر')
    );
  END IF;

  UPDATE public.stock_transfer_items
  SET discrepancy_status = p_resolution,
      discrepancy_reason = COALESCE(NULLIF(trim(p_notes), ''), discrepancy_reason)
  WHERE id = v_item.id;

  -- Close pending transfer_discrepancy approval if all items resolved
  IF NOT EXISTS (
    SELECT 1 FROM public.stock_transfer_items
    WHERE transfer_id = v_t.id AND discrepancy_status = 'pending_approval'
  ) THEN
    UPDATE public.approvals
    SET status = 'approved',
        decision_by = v_uid,
        decided_at = now(),
        decision_notes = COALESCE(p_notes, 'تمت معالجة فروق التحويل')
    WHERE organization_id = v_t.organization_id
      AND entity_type = 'stock_transfers'
      AND entity_id = v_t.id
      AND approval_type = 'transfer_discrepancy'
      AND status = 'pending';
  END IF;

  PERFORM private.write_audit_log(
    v_t.organization_id, v_t.destination_branch_id, v_uid, NULL,
    'TRANSFER_DISCREPANCY_RESOLVED', 'stock_transfer_items', v_item.id,
    jsonb_build_object('discrepancy_status', v_item.discrepancy_status),
    jsonb_build_object('discrepancy_status', p_resolution, 'missing_base_qty', v_missing_base, 'notes', p_notes)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_resolve_transfer_discrepancy(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_resolve_transfer_discrepancy(uuid, text, text) TO authenticated;

-- 2. In-Transit Stock Valuation View (security_invoker = true)
CREATE OR REPLACE VIEW public.v_in_transit_stock
WITH (security_invoker = true) AS
SELECT
  t.organization_id,
  t.id AS transfer_id,
  t.transfer_number,
  t.source_branch_id,
  t.destination_branch_id,
  t.dispatched_at,
  ti.id AS transfer_item_id,
  ti.raw_material_id,
  rm.name AS raw_material_name,
  rm.base_unit,
  ti.base_dispatched_qty,
  ti.unit_cost,
  ROUND(ti.base_dispatched_qty * ti.unit_cost, 2) AS in_transit_value_sdg
FROM public.stock_transfers t
JOIN public.stock_transfer_items ti ON ti.transfer_id = t.id
JOIN public.raw_materials rm ON rm.id = ti.raw_material_id
WHERE t.status = 'in_transit';

GRANT SELECT ON public.v_in_transit_stock TO authenticated;
