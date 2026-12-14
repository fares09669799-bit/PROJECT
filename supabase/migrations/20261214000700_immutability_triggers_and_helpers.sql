-- ============================================================================
-- Migration 0007: Immutability Triggers, Auth Profile Sync & Internal Helpers
-- BakeManager V2.0
-- ============================================================================

-- 1. Auto-create profile row when a new auth.users row is created
CREATE OR REPLACE FUNCTION private.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, phone, email)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(trim(NEW.raw_app_meta_data ->> 'full_name'), ''), split_part(COALESCE(NEW.email, NEW.phone, 'User'), '@', 1)),
    NEW.phone,
    NEW.email
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.handle_new_auth_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION private.handle_new_auth_user();

-- 2. Prevent mutation/deletion on immutable financial and inventory ledgers
CREATE OR REPLACE FUNCTION private.prevent_immutable_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_TABLE_NAME = 'sales' AND TG_OP = 'UPDATE' THEN
    IF current_setting('bakemanager.allow_void_update', true) = 'true'
       AND OLD.is_voided = false
       AND NEW.is_voided = true
       AND NEW.total_amount = OLD.total_amount
       AND NEW.total_quantity = OLD.total_quantity
       AND NEW.cash_received_amount = OLD.cash_received_amount
       AND NEW.bank_transfer_amount = OLD.bank_transfer_amount
       AND NEW.branch_id = OLD.branch_id
       AND NEW.organization_id = OLD.organization_id THEN
      RETURN NEW;
    END IF;
  END IF;

  RAISE EXCEPTION 'Direct % on immutable ledger table %.% is prohibited', TG_OP, TG_TABLE_SCHEMA, TG_TABLE_NAME
    USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION private.prevent_immutable_mutation() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_inv_mov_immutable BEFORE UPDATE OR DELETE ON public.inventory_movements FOR EACH ROW EXECUTE FUNCTION private.prevent_immutable_mutation();
CREATE TRIGGER trg_prod_inv_mov_immutable BEFORE UPDATE OR DELETE ON public.product_inventory_movements FOR EACH ROW EXECUTE FUNCTION private.prevent_immutable_mutation();
CREATE TRIGGER trg_cash_tx_immutable BEFORE UPDATE OR DELETE ON public.cash_transactions FOR EACH ROW EXECUTE FUNCTION private.prevent_immutable_mutation();
CREATE TRIGGER trg_audit_logs_immutable BEFORE UPDATE OR DELETE ON public.audit_logs FOR EACH ROW EXECUTE FUNCTION private.prevent_immutable_mutation();
CREATE TRIGGER trg_sales_immutable BEFORE UPDATE OR DELETE ON public.sales FOR EACH ROW EXECUTE FUNCTION private.prevent_immutable_mutation();
CREATE TRIGGER trg_sale_items_immutable BEFORE UPDATE OR DELETE ON public.sale_items FOR EACH ROW EXECUTE FUNCTION private.prevent_immutable_mutation();

-- 3. Prevent deleting branches or bakeries with existing financial/inventory history
CREATE OR REPLACE FUNCTION private.prevent_branch_delete_with_tx()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.sales WHERE branch_id = OLD.id)
     OR EXISTS (SELECT 1 FROM public.purchases WHERE branch_id = OLD.id)
     OR EXISTS (SELECT 1 FROM public.inventory_movements WHERE branch_id = OLD.id)
     OR EXISTS (SELECT 1 FROM public.product_inventory_movements WHERE branch_id = OLD.id)
     OR EXISTS (SELECT 1 FROM public.cash_transactions WHERE branch_id = OLD.id)
     OR EXISTS (SELECT 1 FROM public.production_batches WHERE branch_id = OLD.id)
     OR EXISTS (SELECT 1 FROM public.expenses WHERE branch_id = OLD.id) THEN
    RAISE EXCEPTION 'Cannot delete branch % with historical transactions; deactivate instead', OLD.id
      USING ERRCODE = '23503';
  END IF;
  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION private.prevent_branch_delete_with_tx() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_branches_prevent_delete
  BEFORE DELETE ON public.branches
  FOR EACH ROW EXECUTE FUNCTION private.prevent_branch_delete_with_tx();

-- 4. Deterministic unit converter to material base_unit
CREATE OR REPLACE FUNCTION private.convert_to_base_unit(
  p_input_qty numeric,
  p_input_unit text,
  p_base_unit text,
  p_actual_weight_kg numeric DEFAULT NULL
)
RETURNS numeric
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_qty_in_kg numeric;
BEGIN
  IF p_input_qty IS NULL OR p_input_qty <= 0 THEN
    RAISE EXCEPTION 'Input quantity must be positive';
  END IF;

  IF p_input_unit = 'sack' THEN
    IF p_actual_weight_kg IS NULL OR p_actual_weight_kg <= 0 THEN
      RAISE EXCEPTION 'actual_weight_kg is mandatory and must be positive when unit is sack';
    END IF;
    v_qty_in_kg := p_actual_weight_kg;
    IF p_base_unit = 'kg' THEN
      RETURN round(v_qty_in_kg, 3);
    ELSIF p_base_unit = 'g' THEN
      RETURN round(v_qty_in_kg * 1000.0, 3);
    ELSE
      RAISE EXCEPTION 'Cannot convert sack weight to base_unit %', p_base_unit;
    END IF;
  END IF;

  IF p_input_unit = p_base_unit THEN
    RETURN round(p_input_qty, 3);
  ELSIF p_input_unit = 'g' AND p_base_unit = 'kg' THEN
    RETURN round(p_input_qty / 1000.0, 3);
  ELSIF p_input_unit = 'kg' AND p_base_unit = 'g' THEN
    RETURN round(p_input_qty * 1000.0, 3);
  ELSIF p_input_unit = 'ml' AND p_base_unit = 'liter' THEN
    RETURN round(p_input_qty / 1000.0, 3);
  ELSIF p_input_unit = 'liter' AND p_base_unit = 'ml' THEN
    RETURN round(p_input_qty * 1000.0, 3);
  ELSE
    RAISE EXCEPTION 'Unsupported unit conversion from % to %', p_input_unit, p_base_unit;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION private.convert_to_base_unit(numeric, text, text, numeric) FROM PUBLIC, anon, authenticated;

-- 5. Internal Audit Logger
CREATE OR REPLACE FUNCTION private.write_audit_log(
  p_org_id uuid,
  p_branch_id uuid,
  p_actor_user_id uuid,
  p_device_id uuid,
  p_action text,
  p_entity_type text,
  p_entity_id uuid,
  p_old_values jsonb DEFAULT NULL,
  p_new_values jsonb DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.audit_logs (
    organization_id, branch_id, actor_user_id, device_id,
    action, entity_type, entity_id, old_values, new_values
  ) VALUES (
    p_org_id, p_branch_id, p_actor_user_id, p_device_id,
    p_action, p_entity_type, p_entity_id, p_old_values, p_new_values
  );
END;
$$;

REVOKE ALL ON FUNCTION private.write_audit_log(uuid, uuid, uuid, uuid, text, text, uuid, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
