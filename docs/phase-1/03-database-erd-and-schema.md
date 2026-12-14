# تصميم قاعدة البيانات: ERD ومقترح المخطط (Database Schema Proposal) — BakeManager V2.0 (مراجعة 1.1)

**محرك قاعدة البيانات:** PostgreSQL (عبر Supabase)  
**العملة:** `SDG` | **التوقيت المخزن:** `timestamptz` (UTC) مع العرض والتجميع بتوقيت `Africa/Khartoum`  
**عدد الجداول الكلي:** **44 جدولاً** (37 جدولاً أساسياً من Part 13 + 7 جداول تكاملية للعزل والخبز الجاهز والمدفوعات والتفاصيل)

---

## 1. معايير تصميم PostgreSQL وSupabase المعتمدة

1. **استراتيجية المفاتيح الأساسية (Primary Keys):**
   - استخدام `uuid` (بمعيار **UUIDv7** المرتب زمنياً عبر `pg_uuidv7` أو توليد UUIDv7 في العميل للعمليات المنشأة Offline) لتجنب تشتت فهارس B-Tree وتمكين العميل Offline من إنشاء السجلات الأب والابن (`sales` + `sale_items`) بمعرفات قطعية.
2. **عزل المؤسسات والفروع عبر المفاتيح المركبة (`Composite Foreign Keys`):**
   - كل جدول أب يحمل قيداً فريداً مركباً `UNIQUE (organization_id, id)` (والجداول الفرعية الأب مثل `cash_sessions` تحمل أيضاً `UNIQUE (organization_id, branch_id, id)`).
   - كل جدول تابع يربط أبناءه بمفاتيح أجنبية مركبة تضمن **استحالة** ربط سجل في فرع أو مؤسسة بمورد أو وردية أو وصفة من مؤسسة أو فرع آخر حتى لو استُدعيت دالة `SECURITY DEFINER`.
3. **أنواع البيانات الدقيقة:**
   - المبالغ المالية (`SDG`): `NUMERIC(14,2)`.
   - الكميات والأوزان المخزنية: `NUMERIC(14,3)`.
   - تكلفة الوحدة: `NUMERIC(14,4)`.
   - النصوص والحالات: `TEXT` مع قيود `CHECK (...)`.
   - التواريخ والأوقات: `TIMESTAMPTZ` دائماً.
4. **تحويل الوحدات المعياري:**
   - وحدات التخزين للمواد الخام: `kg`, `g`, `liter`, `piece` فقط (يُحظر `'sack'` كوحدة تخزين؛ الجوال وحدة إدخال فقط مقترنة بـ `actual_weight_kg`).
   - التحويل الحتمي في RPCs: `1 kg = 1000 g`، `1 liter = 1000 ml`، وأي شراء أو تحويل بـ `sack` يتحول إلى `kg` باستخدام `actual_weight_kg` المدخل فعلياً.
5. **أمن الصفوف (RLS) والدوال:**
   - تفعيل `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;` على **جميع الجداول الـ 44** في `public`.
   - الدوال المساعدة في مخطط `private` بصيغة `SECURITY DEFINER SET search_path = ''` مع `(select auth.uid())` وإلغاء `EXECUTE` من `PUBLIC, anon, authenticated`.
   - الدوال التشغيلية الحرجة `rpc_*` معرفة بـ `SECURITY DEFINER SET search_path = ''` وتبدأ بالتحقق من `auth.uid()`، والعضوية، والصلاحية، وتُمنح `EXECUTE` لـ `authenticated` فقط.

---

## 2. مخطط العلاقات الكياني (Entity Relationship Diagram — ERD)

```mermaid
erDiagram
    organizations ||--o{ bakeries : "owns"
    organizations ||--o{ branches : "scopes"
    organizations ||--o| organization_settings : "configures"
    organizations ||--o{ organization_memberships : "has_members"
    organizations ||--o{ bakery_memberships : "delegates_bakery"
    organizations ||--o{ branch_memberships : "delegates_branch"
    organizations ||--o{ products : "sells"
    organizations ||--o{ raw_materials : "catalogs"
    organizations ||--o{ suppliers : "buys_from"
    organizations ||--o{ recipes : "defines"
    organizations ||--o{ expense_categories : "categorizes"

    bakeries ||--o{ branches : "contains"
    bakeries ||--o{ bakery_memberships : "managed_by"
    branches ||--o| branch_settings : "configures"
    branches ||--o{ branch_memberships : "assigns"
    branches ||--o{ employees : "employs"
    branches ||--o{ devices : "registers"

    profiles ||--o{ organization_memberships : "belongs_to"
    profiles ||--o{ bakery_memberships : "assigned_bakery"
    profiles ||--o{ branch_memberships : "assigned_branch"
    roles ||--o{ organization_memberships : "grants"
    roles ||--o{ bakery_memberships : "grants"
    roles ||--o{ branch_memberships : "grants"
    roles ||--o{ role_permissions : "maps"
    permissions ||--o{ role_permissions : "included_in"

    products ||--o{ product_prices : "priced_by"
    branches ||--o{ product_prices : "optional_override"
    branches ||--o{ product_inventory_balances : "holds_bread"
    products ||--o{ product_inventory_balances : "tracked_bread"
    branches ||--o{ product_inventory_movements : "bread_ledger"
    products ||--o{ product_inventory_movements : "bread_moved"

    suppliers ||--o{ purchases : "supplies"
    branches ||--o{ purchases : "receives"
    purchases ||--o{ purchase_items : "contains"
    raw_materials ||--o{ purchase_items : "purchased_as"
    suppliers ||--o{ supplier_payments : "paid_to"
    purchases ||--o{ supplier_payments : "settles"

    branches ||--o{ inventory_balances : "holds_raw"
    raw_materials ||--o{ inventory_balances : "tracked_in"
    branches ||--o{ inventory_movements : "raw_ledger"
    raw_materials ||--o{ inventory_movements : "moved_by"

    branches ||--o{ stock_transfers : "source_or_dest"
    stock_transfers ||--o{ stock_transfer_items : "transfers"
    raw_materials ||--o{ stock_transfer_items : "item"

    recipes ||--o{ recipe_items : "requires"
    raw_materials ||--o{ recipe_items : "ingredient"
    branches ||--o{ production_batches : "produces"
    recipes ||--o{ production_batches : "uses_bom"
    production_batches ||--o{ production_batch_items : "consumes"
    raw_materials ||--o{ production_batch_items : "consumed_material"

    branches ||--o{ cash_sessions : "opens"
    profiles ||--o{ cash_sessions : "cashier"
    cash_sessions ||--o{ sales : "records"
    sales ||--o{ sale_items : "details"
    sales ||--o{ customer_credit_receipts : "collected_via"
    products ||--o{ sale_items : "sold_item"
    product_prices ||--o{ sale_items : "historical_price"

    cash_sessions ||--o{ cash_transactions : "tracks"
    cash_sessions ||--o{ cash_handovers : "hands_over"
    branches ||--o{ expenses : "incurs"
    expense_categories ||--o{ expenses : "classifies"
    employees ||--o{ employee_payments : "paid_via"
    employee_payments ||--o| expenses : "posts_wage_expense"

    devices ||--o{ sync_operations : "uploads"
    sync_operations ||--o{ sync_conflicts : "flags"
    branches ||--o{ approvals : "requests"
    organizations ||--o{ audit_logs : "audits"
```

---

## 3. مقترح الجداول التفصيلي (44 جدولاً)

### المجموعة (أ): المؤسسة والمخابز والفروع والإعدادات (5 جداول)
1. **`organizations`**:
   - `id uuid PK`, `name text NOT NULL`, `code text UNIQUE NOT NULL`, `currency text NOT NULL DEFAULT 'SDG' CHECK (currency = 'SDG')`, `timezone text NOT NULL DEFAULT 'Africa/Khartoum' CHECK (timezone = 'Africa/Khartoum')`, `status text NOT NULL CHECK (status IN ('active','suspended'))`, `created_by uuid REFERENCES profiles(id)`, `created_at timestamptz NOT NULL DEFAULT now()`, `updated_at timestamptz NOT NULL DEFAULT now()`.
2. **`bakeries`**:
   - `id uuid PK`, `organization_id uuid NOT NULL REFERENCES organizations(id)`, `name text NOT NULL`, `code text NOT NULL`, `address text`, `phone text`, `email text`, `status text NOT NULL CHECK (status IN ('active','inactive'))`, `created_at timestamptz NOT NULL DEFAULT now()`, `updated_at timestamptz NOT NULL DEFAULT now()`.
   - قيود: `UNIQUE (organization_id, code)`, `UNIQUE (organization_id, id)`.
3. **`branches`**:
   - `id uuid PK`, `organization_id uuid NOT NULL`, `bakery_id uuid NOT NULL`, `name text NOT NULL`, `code text NOT NULL`, `address text`, `manager_name text`, `phone text`, `status text NOT NULL CHECK (status IN ('active','suspended','closed'))`, `working_hours jsonb NOT NULL DEFAULT '{}'::jsonb`, `created_at timestamptz NOT NULL DEFAULT now()`, `updated_at timestamptz NOT NULL DEFAULT now()`.
   - مفاتيح مركبة وقيود: `FOREIGN KEY (organization_id, bakery_id) REFERENCES bakeries(organization_id, id)`, `UNIQUE (organization_id, code)`, `UNIQUE (organization_id, id)`, `UNIQUE (organization_id, bakery_id, id)`.
4. **`organization_settings`**:
   - `id uuid PK`, `organization_id uuid UNIQUE NOT NULL REFERENCES organizations(id)`, `require_approval_for_price_change boolean NOT NULL DEFAULT true`, `cash_variance_approval_threshold numeric(14,2) NOT NULL DEFAULT 5000.00`, `allow_negative_inventory boolean NOT NULL DEFAULT false`, `offline_max_hours integer NOT NULL DEFAULT 72`, `branch_offline_threshold_minutes integer NOT NULL DEFAULT 15`, `price_offline_grace_hours integer NOT NULL DEFAULT 24`, `device_clock_skew_max_minutes integer NOT NULL DEFAULT 15`, `receipt_footer_text text`, `updated_at timestamptz NOT NULL DEFAULT now()`.
5. **`branch_settings`**:
   - `id uuid PK`, `organization_id uuid NOT NULL`, `branch_id uuid UNIQUE NOT NULL`, `allow_credit_sales boolean NOT NULL DEFAULT false`, `allow_bank_transfer_pos boolean NOT NULL DEFAULT true`, `require_open_shift_for_pos boolean NOT NULL DEFAULT true`, `thermal_paper_width text NOT NULL DEFAULT '80mm' CHECK (thermal_paper_width IN ('58mm','80mm'))`, `auto_print_receipt boolean NOT NULL DEFAULT false`, `updated_at timestamptz NOT NULL DEFAULT now()`.
   - مفتاح مركب: `FOREIGN KEY (organization_id, branch_id) REFERENCES branches(organization_id, id)`.

### المجموعة (ب): الهوية والعضويات والصلاحيات RBAC (7 جداول)
6. **`profiles`**:
   - `id uuid PK REFERENCES auth.users(id) ON DELETE CASCADE`, `full_name text NOT NULL`, `phone text`, `email text`, `is_active boolean NOT NULL DEFAULT true`, `default_organization_id uuid REFERENCES organizations(id)`, `created_at timestamptz NOT NULL DEFAULT now()`, `updated_at timestamptz NOT NULL DEFAULT now()`.
7. **`roles`** *(مرجعي عام على مستوى المنصة)*:
   - `id uuid PK`, `code text UNIQUE NOT NULL CHECK (code IN ('organization_owner','bakery_manager','branch_manager','cashier'))`, `name_ar text NOT NULL`, `description text`.
8. **`permissions`**:
   - `id uuid PK`, `code text UNIQUE NOT NULL`, `module text NOT NULL`, `name_ar text NOT NULL`.
9. **`role_permissions`**:
   - `role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE`, `permission_id uuid NOT NULL REFERENCES permissions(id) ON DELETE CASCADE`, `PRIMARY KEY (role_id, permission_id)`.
10. **`organization_memberships`**:
    - `id uuid PK`, `organization_id uuid NOT NULL REFERENCES organizations(id)`, `user_id uuid NOT NULL REFERENCES profiles(id)`, `role_id uuid NOT NULL REFERENCES roles(id)`, `status text NOT NULL CHECK (status IN ('active','suspended'))`, `assigned_by uuid REFERENCES profiles(id)`, `created_at timestamptz NOT NULL DEFAULT now()`.
    - قيود: `UNIQUE (organization_id, user_id)`.
11. **`bakery_memberships`** *(لتفويض مدير المخبز على كامل فروع المخبز الحالية والمستقبلية)*:
    - `id uuid PK`, `organization_id uuid NOT NULL`, `bakery_id uuid NOT NULL`, `user_id uuid NOT NULL REFERENCES profiles(id)`, `role_id uuid NOT NULL REFERENCES roles(id)`, `status text NOT NULL CHECK (status IN ('active','suspended'))`, `assigned_by uuid REFERENCES profiles(id)`, `created_at timestamptz NOT NULL DEFAULT now()`.
    - مفاتيح مركبة وقيود: `FOREIGN KEY (organization_id, bakery_id) REFERENCES bakeries(organization_id, id)`, `UNIQUE (bakery_id, user_id) WHERE status = 'active'`.
12. **`branch_memberships`**:
    - `id uuid PK`, `organization_id uuid NOT NULL`, `bakery_id uuid NOT NULL`, `branch_id uuid NOT NULL`, `user_id uuid NOT NULL REFERENCES profiles(id)`, `role_id uuid NOT NULL REFERENCES roles(id)`, `is_primary boolean NOT NULL DEFAULT false`, `status text NOT NULL CHECK (status IN ('active','transferred','suspended'))`, `effective_from timestamptz NOT NULL DEFAULT now()`, `effective_to timestamptz`, `created_at timestamptz NOT NULL DEFAULT now()`.
    - مفاتيح مركبة وقيود: `FOREIGN KEY (organization_id, bakery_id, branch_id) REFERENCES branches(organization_id, bakery_id, id)`, قيد فريد جزئي: `UNIQUE (branch_id, user_id) WHERE status = 'active'`.

### المجموعة (ج): المنتجات والتسعير والمواد الخام (3 جداول)
13. **`products`**:
    - `id uuid PK`, `organization_id uuid NOT NULL REFERENCES organizations(id)`, `code text NOT NULL`, `name text NOT NULL`, `unit_name text NOT NULL DEFAULT 'loaf' CHECK (unit_name = 'loaf')`, `is_active boolean NOT NULL DEFAULT true`, `created_at timestamptz NOT NULL DEFAULT now()`.
    - قيود: `UNIQUE (organization_id, code)`, `UNIQUE (organization_id, id)`.
14. **`product_prices`**:
    - `id uuid PK`, `organization_id uuid NOT NULL`, `product_id uuid NOT NULL`, `branch_id uuid`, `unit_price numeric(14,2) NOT NULL CHECK (unit_price > 0)`, `version integer NOT NULL DEFAULT 1`, `effective_from timestamptz NOT NULL`, `effective_to timestamptz`, `approval_status text NOT NULL DEFAULT 'approved' CHECK (approval_status IN ('pending_approval','approved','rejected'))`, `is_active boolean NOT NULL DEFAULT true`, `approved_by uuid REFERENCES profiles(id)`, `created_at timestamptz NOT NULL DEFAULT now()`.
    - مفاتيح مركبة وقيود: `FOREIGN KEY (organization_id, product_id) REFERENCES products(organization_id, id)`, `FOREIGN KEY (organization_id, branch_id) REFERENCES branches(organization_id, id)`, `UNIQUE (organization_id, id)`, `CHECK (effective_to IS NULL OR effective_to > effective_from)`.
    - قيد عدم التداخل (`btree_gist`): `EXCLUDE USING gist (organization_id WITH =, product_id WITH =, COALESCE(branch_id, '00000000-0000-0000-0000-000000000000'::uuid) WITH =, tstzrange(effective_from, COALESCE(effective_to, 'infinity'::timestamptz), '[)') WITH &&) WHERE (is_active AND approval_status = 'approved')`.
15. **`raw_materials`**:
    - `id uuid PK`, `organization_id uuid NOT NULL REFERENCES organizations(id)`, `code text NOT NULL`, `name text NOT NULL`, `category text NOT NULL CHECK (category IN ('flour','oil','yeast','salt','sugar','fuel','packaging','other'))`, `base_unit text NOT NULL CHECK (base_unit IN ('kg','g','liter','piece'))`, `requires_actual_weight boolean NOT NULL DEFAULT false`, `reorder_level_default numeric(14,3) NOT NULL DEFAULT 0`, `is_active boolean NOT NULL DEFAULT true`, `created_at timestamptz NOT NULL DEFAULT now()`.
    - قيود: `UNIQUE (organization_id, code)`, `UNIQUE (organization_id, id)`.

### المجموعة (د): المخزون (الخام والخبز الجاهز) والتحويلات (6 جداول)
16. **`inventory_balances`** *(المواد الخام لكل فرع)*:
    - `id uuid PK`, `organization_id uuid NOT NULL`, `branch_id uuid NOT NULL`, `raw_material_id uuid NOT NULL`, `opening_qty numeric(14,3) NOT NULL DEFAULT 0`, `in_qty numeric(14,3) NOT NULL DEFAULT 0`, `out_qty numeric(14,3) NOT NULL DEFAULT 0`, `current_qty numeric(14,3) NOT NULL DEFAULT 0 CHECK (current_qty >= 0)`, `reorder_level numeric(14,3) NOT NULL DEFAULT 0`, `avg_unit_cost numeric(14,4) NOT NULL DEFAULT 0`, `updated_at timestamptz NOT NULL DEFAULT now()`.
    - مفاتيح وقيود: `FOREIGN KEY (organization_id, branch_id) REFERENCES branches(organization_id, id)`, `FOREIGN KEY (organization_id, raw_material_id) REFERENCES raw_materials(organization_id, id)`, `UNIQUE (branch_id, raw_material_id)`, `CHECK (current_qty = opening_qty + in_qty - out_qty)`.
17. **`inventory_movements`** *(دفتر المواد الخام Append-Only)*:
    - `id uuid PK`, `organization_id uuid NOT NULL`, `branch_id uuid NOT NULL`, `raw_material_id uuid NOT NULL`, `movement_type text NOT NULL CHECK (movement_type IN ('opening','purchase_in','production_out','transfer_out','transfer_in','transfer_loss','waste_out','adjustment_in','adjustment_out'))`, `quantity numeric(14,3) NOT NULL CHECK (quantity > 0)` (بالوحدة الأساسية للمادة دائماً), `input_qty numeric(14,3) NOT NULL CHECK (input_qty > 0)`, `input_unit text NOT NULL CHECK (input_unit IN ('sack','kg','g','liter','ml','piece'))`, `actual_weight_kg numeric(14,3)`, `unit_cost numeric(14,4) NOT NULL DEFAULT 0`, `balance_before numeric(14,3) NOT NULL`, `balance_after numeric(14,3) NOT NULL`, `reference_type text NOT NULL`, `reference_id uuid NOT NULL`, `idempotency_key text UNIQUE`, `created_by uuid NOT NULL REFERENCES profiles(id)`, `notes text`, `created_at timestamptz NOT NULL DEFAULT now()`.
    - مفاتيح مركبة: `FOREIGN KEY (organization_id, branch_id) REFERENCES branches(organization_id, id)`, `FOREIGN KEY (organization_id, raw_material_id) REFERENCES raw_materials(organization_id, id)`.
18. **`product_inventory_balances`** *(مخزون الخبز الجاهز لكل فرع — حل P0-1)*:
    - `id uuid PK`, `organization_id uuid NOT NULL`, `branch_id uuid NOT NULL`, `product_id uuid NOT NULL`, `opening_qty integer NOT NULL DEFAULT 0`, `in_qty integer NOT NULL DEFAULT 0`, `out_qty integer NOT NULL DEFAULT 0`, `current_qty integer NOT NULL DEFAULT 0`, `is_negative_alert boolean GENERATED ALWAYS AS (current_qty < 0) STORED`, `avg_unit_cost numeric(14,4) NOT NULL DEFAULT 0`, `updated_at timestamptz NOT NULL DEFAULT now()`.
    - مفاتيح وقيود: `FOREIGN KEY (organization_id, branch_id) REFERENCES branches(organization_id, id)`, `FOREIGN KEY (organization_id, product_id) REFERENCES products(organization_id, id)`, `UNIQUE (branch_id, product_id)`, `CHECK (current_qty = opening_qty + in_qty - out_qty)`.
    - ملاحظة هندسية: يُسمح بانخفاض `current_qty` تحت الصفر مؤقتاً عند مزامنة مبيعات Offline قبل ترحيل دفعة الإنتاج، مع تفعيل `is_negative_alert = true` كتنبيه فوري للمدير والمالك.
19. **`product_inventory_movements`** *(دفتر الخبز الجاهز Append-Only)*:
    - `id uuid PK`, `organization_id uuid NOT NULL`, `branch_id uuid NOT NULL`, `product_id uuid NOT NULL`, `movement_type text NOT NULL CHECK (movement_type IN ('opening','production_in','sale_out','sale_void_in','stale_waste_out','adjustment_in','adjustment_out'))`, `quantity integer NOT NULL CHECK (quantity > 0)`, `unit_cost numeric(14,4) NOT NULL DEFAULT 0`, `balance_before integer NOT NULL`, `balance_after integer NOT NULL`, `reference_type text NOT NULL`, `reference_id uuid NOT NULL`, `idempotency_key text UNIQUE`, `created_by uuid NOT NULL REFERENCES profiles(id)`, `notes text`, `created_at timestamptz NOT NULL DEFAULT now()`.
    - مفاتيح مركبة: `FOREIGN KEY (organization_id, branch_id) REFERENCES branches(organization_id, id)`, `FOREIGN KEY (organization_id, product_id) REFERENCES products(organization_id, id)`.
20. **`stock_transfers`**:
    - `id uuid PK`, `organization_id uuid NOT NULL REFERENCES organizations(id)`, `transfer_number text NOT NULL`, `source_branch_id uuid NOT NULL`, `destination_branch_id uuid NOT NULL`, `status text NOT NULL CHECK (status IN ('draft','approved','in_transit','received','partially_received','cancelled'))`, `requested_by uuid NOT NULL REFERENCES profiles(id)`, `approved_by uuid REFERENCES profiles(id)`, `dispatched_by uuid REFERENCES profiles(id)`, `received_by uuid REFERENCES profiles(id)`, `dispatched_at timestamptz`, `received_at timestamptz`, `notes text`, `created_at timestamptz NOT NULL DEFAULT now()`, `updated_at timestamptz NOT NULL DEFAULT now()`.
    - مفاتيح مركبة وقيود: `FOREIGN KEY (organization_id, source_branch_id) REFERENCES branches(organization_id, id)`, `FOREIGN KEY (organization_id, destination_branch_id) REFERENCES branches(organization_id, id)`, `CHECK (source_branch_id <> destination_branch_id)`, `UNIQUE (organization_id, transfer_number)`, `UNIQUE (organization_id, id)`.
21. **`stock_transfer_items`**:
    - `id uuid PK`, `organization_id uuid NOT NULL`, `transfer_id uuid NOT NULL`, `raw_material_id uuid NOT NULL`, `unit text NOT NULL CHECK (unit IN ('sack','kg','g','liter','ml','piece'))`, `requested_qty numeric(14,3) NOT NULL CHECK (requested_qty > 0)`, `dispatched_qty numeric(14,3) NOT NULL DEFAULT 0`, `received_qty numeric(14,3) NOT NULL DEFAULT 0`, `discrepancy_qty numeric(14,3) GENERATED ALWAYS AS (dispatched_qty - received_qty) STORED`, `actual_weight_kg numeric(14,3)`, `base_dispatched_qty numeric(14,3) NOT NULL DEFAULT 0`, `base_received_qty numeric(14,3) NOT NULL DEFAULT 0`, `unit_cost numeric(14,4) NOT NULL DEFAULT 0`, `discrepancy_status text NOT NULL DEFAULT 'none' CHECK (discrepancy_status IN ('none','pending_approval','resolved_loss','resolved_returned'))`, `discrepancy_reason text`.
    - مفاتيح مركبة: `FOREIGN KEY (organization_id, transfer_id) REFERENCES stock_transfers(organization_id, id) ON DELETE CASCADE`, `FOREIGN KEY (organization_id, raw_material_id) REFERENCES raw_materials(organization_id, id)`.

### المجموعة (هـ): الموردون والمشتريات والمدفوعات (4 جداول)
22. **`suppliers`**:
    - `id uuid PK`, `organization_id uuid NOT NULL REFERENCES organizations(id)`, `code text NOT NULL`, `name text NOT NULL`, `phone text`, `address text`, `outstanding_balance numeric(14,2) NOT NULL DEFAULT 0 CHECK (outstanding_balance >= 0)`, `is_active boolean NOT NULL DEFAULT true`, `created_at timestamptz NOT NULL DEFAULT now()`.
    - قيود: `UNIQUE (organization_id, code)`, `UNIQUE (organization_id, id)`.
23. **`purchases`**:
    - `id uuid PK`, `organization_id uuid NOT NULL`, `bakery_id uuid NOT NULL`, `branch_id uuid NOT NULL`, `supplier_id uuid NOT NULL`, `invoice_number text NOT NULL`, `purchase_date timestamptz NOT NULL`, `payment_method text NOT NULL CHECK (payment_method IN ('cash','credit','partial'))`, `total_amount numeric(14,2) NOT NULL CHECK (total_amount >= 0)`, `initial_paid_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (initial_paid_amount >= 0)`, `settled_later_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (settled_later_amount >= 0)`, `remaining_amount numeric(14,2) GENERATED ALWAYS AS (total_amount - initial_paid_amount - settled_later_amount) STORED`, `status text NOT NULL CHECK (status IN ('draft','approved','cancelled'))`, `attachment_paths jsonb NOT NULL DEFAULT '[]'::jsonb`, `created_by uuid NOT NULL REFERENCES profiles(id)`, `approved_by uuid REFERENCES profiles(id)`, `approved_at timestamptz`, `created_at timestamptz NOT NULL DEFAULT now()`.
    - مفاتيح مركبة وقيود: `FOREIGN KEY (organization_id, bakery_id, branch_id) REFERENCES branches(organization_id, bakery_id, id)`, `FOREIGN KEY (organization_id, supplier_id) REFERENCES suppliers(organization_id, id)`, `CHECK (initial_paid_amount + settled_later_amount <= total_amount)`, `UNIQUE (branch_id, supplier_id, invoice_number)`, `UNIQUE (organization_id, branch_id, id)`.
24. **`purchase_items`**:
    - `id uuid PK`, `organization_id uuid NOT NULL`, `purchase_id uuid NOT NULL`, `raw_material_id uuid NOT NULL`, `quantity numeric(14,3) NOT NULL CHECK (quantity > 0)`, `unit text NOT NULL CHECK (unit IN ('sack','kg','g','liter','ml','piece'))`, `actual_weight_kg numeric(14,3)`, `base_qty_converted numeric(14,3) NOT NULL CHECK (base_qty_converted > 0)`, `unit_price numeric(14,2) NOT NULL CHECK (unit_price >= 0)`, `line_total numeric(14,2) NOT NULL CHECK (line_total >= 0)`.
    - مفاتيح مركبة وقيود: `FOREIGN KEY (organization_id, purchase_id) REFERENCES purchases(organization_id, id) ON DELETE CASCADE`, `FOREIGN KEY (organization_id, raw_material_id) REFERENCES raw_materials(organization_id, id)`, `CHECK (unit <> 'sack' OR (actual_weight_kg IS NOT NULL AND actual_weight_kg > 0))`.
25. **`supplier_payments`** *(لسداد فواتير الآجل والجزئي لاحقاً — حل P1-1)*:
    - `id uuid PK`, `organization_id uuid NOT NULL`, `bakery_id uuid NOT NULL`, `branch_id uuid NOT NULL`, `supplier_id uuid NOT NULL`, `purchase_id uuid`, `cash_session_id uuid`, `payment_source text NOT NULL CHECK (payment_source IN ('branch_cash','bank','owner_direct'))`, `amount numeric(14,2) NOT NULL CHECK (amount > 0)`, `paid_at timestamptz NOT NULL`, `idempotency_key text UNIQUE NOT NULL`, `status text NOT NULL DEFAULT 'posted' CHECK (status IN ('posted','reversed'))`, `notes text`, `created_by uuid NOT NULL REFERENCES profiles(id)`, `created_at timestamptz NOT NULL DEFAULT now()`.
    - مفاتيح مركبة: `FOREIGN KEY (organization_id, bakery_id, branch_id) REFERENCES branches(organization_id, bakery_id, id)`, `FOREIGN KEY (organization_id, supplier_id) REFERENCES suppliers(organization_id, id)`, `FOREIGN KEY (organization_id, branch_id, purchase_id) REFERENCES purchases(organization_id, branch_id, id)`, `FOREIGN KEY (organization_id, branch_id, cash_session_id) REFERENCES cash_sessions(organization_id, branch_id, id)`.

### المجموعة (و): الوصفات والإنتاج (4 جداول)
26. **`recipes`**:
    - `id uuid PK`, `organization_id uuid NOT NULL`, `product_id uuid NOT NULL`, `name text NOT NULL`, `standard_output_loaves integer NOT NULL CHECK (standard_output_loaves > 0)`, `version integer NOT NULL DEFAULT 1`, `is_active boolean NOT NULL DEFAULT true`, `created_by uuid NOT NULL REFERENCES profiles(id)`, `created_at timestamptz NOT NULL DEFAULT now()`.
    - مفاتيح مركبة: `FOREIGN KEY (organization_id, product_id) REFERENCES products(organization_id, id)`, `UNIQUE (organization_id, id)`.
27. **`recipe_items`**:
    - `id uuid PK`, `organization_id uuid NOT NULL`, `recipe_id uuid NOT NULL`, `raw_material_id uuid NOT NULL`, `theoretical_qty numeric(14,3) NOT NULL CHECK (theoretical_qty > 0)`, `unit text NOT NULL CHECK (unit IN ('kg','g','liter','ml','piece'))`.
    - مفاتيح مركبة وقيود: `FOREIGN KEY (organization_id, recipe_id) REFERENCES recipes(organization_id, id) ON DELETE CASCADE`, `FOREIGN KEY (organization_id, raw_material_id) REFERENCES raw_materials(organization_id, id)`, `UNIQUE (recipe_id, raw_material_id)`.
28. **`production_batches`**:
    - `id uuid PK`, `organization_id uuid NOT NULL`, `bakery_id uuid NOT NULL`, `branch_id uuid NOT NULL`, `recipe_id uuid NOT NULL`, `batch_number text NOT NULL`, `produced_at timestamptz NOT NULL`, `supervisor_id uuid NOT NULL REFERENCES profiles(id)`, `produced_loaves integer NOT NULL CHECK (produced_loaves > 0)`, `damaged_loaves integer NOT NULL DEFAULT 0 CHECK (damaged_loaves >= 0)`, `sellable_loaves integer GENERATED ALWAYS AS (produced_loaves - damaged_loaves) STORED`, `total_material_cost numeric(14,2) NOT NULL DEFAULT 0`, `unit_loaf_cost numeric(14,4) NOT NULL DEFAULT 0`, `status text NOT NULL CHECK (status IN ('draft','posted','cancelled'))`, `posted_at timestamptz`, `posted_by uuid REFERENCES profiles(id)`, `notes text`, `created_at timestamptz NOT NULL DEFAULT now()`.
    - مفاتيح مركبة وقيود: `FOREIGN KEY (organization_id, bakery_id, branch_id) REFERENCES branches(organization_id, bakery_id, id)`, `FOREIGN KEY (organization_id, recipe_id) REFERENCES recipes(organization_id, id)`, `CHECK (damaged_loaves <= produced_loaves)`, `UNIQUE (branch_id, batch_number)`, `UNIQUE (organization_id, branch_id, id)`.
29. **`production_batch_items`**:
    - `id uuid PK`, `organization_id uuid NOT NULL`, `production_batch_id uuid NOT NULL`, `raw_material_id uuid NOT NULL`, `theoretical_qty numeric(14,3) NOT NULL`, `actual_qty numeric(14,3) NOT NULL CHECK (actual_qty >= 0)`, `variance_qty numeric(14,3) GENERATED ALWAYS AS (actual_qty - theoretical_qty) STORED`, `unit_cost numeric(14,4) NOT NULL DEFAULT 0`, `total_cost numeric(14,2) NOT NULL DEFAULT 0`.
    - مفاتيح مركبة: `FOREIGN KEY (organization_id, production_batch_id) REFERENCES production_batches(organization_id, id) ON DELETE CASCADE`, `FOREIGN KEY (organization_id, raw_material_id) REFERENCES raw_materials(organization_id, id)`, `UNIQUE (production_batch_id, raw_material_id)`.

### المجموعة (ز): نقاط البيع والصندوق والورديات والتحصيل الآجل (6 جداول)
30. **`cash_sessions`**:
    - `id uuid PK`, `organization_id uuid NOT NULL`, `bakery_id uuid NOT NULL`, `branch_id uuid NOT NULL`, `cashier_id uuid NOT NULL REFERENCES profiles(id)`, `device_id uuid`, `session_number text NOT NULL`, `opened_at timestamptz NOT NULL`, `closed_at timestamptz`, `opening_cash numeric(14,2) NOT NULL DEFAULT 0 CHECK (opening_cash >= 0)`, `client_expected_cash numeric(14,2)`, `expected_cash numeric(14,2) NOT NULL DEFAULT 0`, `actual_cash numeric(14,2)`, `variance_amount numeric(14,2)`, `variance_reason text`, `status text NOT NULL CHECK (status IN ('open','pending_approval','closed'))`, `manager_approved_by uuid REFERENCES profiles(id)`, `manager_approved_at timestamptz`, `idempotency_key text UNIQUE`, `sync_status text NOT NULL DEFAULT 'synced' CHECK (sync_status IN ('pending','syncing','synced','failed','conflict'))`, `created_at timestamptz NOT NULL DEFAULT now()`.
    - مفاتيح مركبة وقيود: `FOREIGN KEY (organization_id, bakery_id, branch_id) REFERENCES branches(organization_id, bakery_id, id)`, `FOREIGN KEY (organization_id, branch_id, device_id) REFERENCES devices(organization_id, branch_id, id)`, `UNIQUE (branch_id, session_number)`, `UNIQUE (organization_id, branch_id, id)`, قيد فريد جزئي: `UNIQUE (branch_id, cashier_id) WHERE status = 'open'`.
31. **`sales`** *(الاسم الموحد: `cashier_id`، `bank_transfer`، وفصل الكاش عن التحويل)*:
    - `id uuid PK`, `organization_id uuid NOT NULL`, `bakery_id uuid NOT NULL`, `branch_id uuid NOT NULL`, `cash_session_id uuid NOT NULL`, `cashier_id uuid NOT NULL REFERENCES profiles(id)`, `created_by uuid NOT NULL REFERENCES profiles(id)`, `device_id uuid`, `sale_number text NOT NULL`, `total_quantity integer NOT NULL CHECK (total_quantity > 0)`, `total_amount numeric(14,2) NOT NULL CHECK (total_amount >= 0)`, `cash_received_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (cash_received_amount >= 0)`, `bank_transfer_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (bank_transfer_amount >= 0)`, `amount_received numeric(14,2) GENERATED ALWAYS AS (cash_received_amount + bank_transfer_amount) STORED`, `change_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (change_amount >= 0)`, `remaining_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (remaining_amount >= 0)`, `payment_method text NOT NULL CHECK (payment_method IN ('cash','bank_transfer','credit','mixed'))`, `local_created_at timestamptz NOT NULL`, `server_received_at timestamptz NOT NULL DEFAULT now()`, `idempotency_key text UNIQUE NOT NULL`, `sync_status text NOT NULL DEFAULT 'synced' CHECK (sync_status IN ('pending','syncing','synced','failed','conflict'))`, `is_voided boolean NOT NULL DEFAULT false`, `void_reason text`.
    - مفاتيح مركبة وقيود: `FOREIGN KEY (organization_id, bakery_id, branch_id) REFERENCES branches(organization_id, bakery_id, id)`, `FOREIGN KEY (organization_id, branch_id, cash_session_id) REFERENCES cash_sessions(organization_id, branch_id, id)`, `FOREIGN KEY (organization_id, branch_id, device_id) REFERENCES devices(organization_id, branch_id, id)`, `UNIQUE (branch_id, sale_number)`, `UNIQUE (organization_id, branch_id, id)`, `CHECK (change_amount <= cash_received_amount)`, `CHECK ((cash_received_amount - change_amount) + bank_transfer_amount + remaining_amount = total_amount)`.
32. **`sale_items`**:
    - `id uuid PK`, `organization_id uuid NOT NULL`, `sale_id uuid NOT NULL`, `product_id uuid NOT NULL`, `product_price_id uuid NOT NULL`, `quantity integer NOT NULL CHECK (quantity > 0)`, `unit_price numeric(14,2) NOT NULL CHECK (unit_price > 0)`, `line_total numeric(14,2) NOT NULL CHECK (line_total = quantity * unit_price)`.
    - مفاتيح مركبة: `FOREIGN KEY (organization_id, sale_id) REFERENCES sales(organization_id, id) ON DELETE CASCADE`, `FOREIGN KEY (organization_id, product_id) REFERENCES products(organization_id, id)`, `FOREIGN KEY (organization_id, product_price_id) REFERENCES product_prices(organization_id, id)`.
33. **`customer_credit_receipts`** *(لتحصيل فواتير البيع الآجل لاحقاً)*:
    - `id uuid PK`, `organization_id uuid NOT NULL`, `branch_id uuid NOT NULL`, `sale_id uuid NOT NULL`, `cash_session_id uuid`, `payment_method text NOT NULL CHECK (payment_method IN ('cash','bank_transfer'))`, `amount numeric(14,2) NOT NULL CHECK (amount > 0)`, `local_created_at timestamptz NOT NULL`, `idempotency_key text UNIQUE NOT NULL`, `created_by uuid NOT NULL REFERENCES profiles(id)`, `created_at timestamptz NOT NULL DEFAULT now()`.
    - مفاتيح مركبة: `FOREIGN KEY (organization_id, branch_id, sale_id) REFERENCES sales(organization_id, branch_id, id)`, `FOREIGN KEY (organization_id, branch_id, cash_session_id) REFERENCES cash_sessions(organization_id, branch_id, id)`.
34. **`cash_transactions`** *(دفتر حركات الصندوق Append-Only)*:
    - `id uuid PK`, `organization_id uuid NOT NULL`, `branch_id uuid NOT NULL`, `cash_session_id uuid`, `transaction_type text NOT NULL CHECK (transaction_type IN ('opening','sale_receipt','credit_sale_receipt','other_receipt','purchase_payment','supplier_payment','expense_payment','handover_out','employee_payment','reversal','adjustment'))`, `direction text NOT NULL CHECK (direction IN ('in','out'))`, `amount numeric(14,2) NOT NULL CHECK (amount > 0)`, `reference_type text NOT NULL`, `reference_id uuid NOT NULL`, `idempotency_key text UNIQUE`, `created_by uuid NOT NULL REFERENCES profiles(id)`, `local_created_at timestamptz`, `created_at timestamptz NOT NULL DEFAULT now()`, `notes text`.
    - مفاتيح مركبة: `FOREIGN KEY (organization_id, branch_id) REFERENCES branches(organization_id, id)`, `FOREIGN KEY (organization_id, branch_id, cash_session_id) REFERENCES cash_sessions(organization_id, branch_id, id)`.
35. **`cash_handovers`**:
    - `id uuid PK`, `organization_id uuid NOT NULL`, `branch_id uuid NOT NULL`, `cash_session_id uuid NOT NULL`, `handed_over_by uuid NOT NULL REFERENCES profiles(id)`, `received_by uuid REFERENCES profiles(id)`, `amount numeric(14,2) NOT NULL CHECK (amount > 0)`, `handover_type text NOT NULL CHECK (handover_type IN ('safe_drop','bank_deposit','manager_collection'))`, `status text NOT NULL CHECK (status IN ('recorded','verified','rejected'))`, `idempotency_key text UNIQUE NOT NULL`, `local_created_at timestamptz NOT NULL`, `created_at timestamptz NOT NULL DEFAULT now()`, `notes text`.
    - مفاتيح مركبة: `FOREIGN KEY (organization_id, branch_id, cash_session_id) REFERENCES cash_sessions(organization_id, branch_id, id)`.

### المجموعة (ح): المصروفات والموظفون (4 جداول)
36. **`expense_categories`**:
    - `id uuid PK`, `organization_id uuid NOT NULL REFERENCES organizations(id)`, `code text NOT NULL`, `name_ar text NOT NULL`, `is_system boolean NOT NULL DEFAULT false`.
    - قيود: `UNIQUE (organization_id, code)`, `UNIQUE (organization_id, id)`.
37. **`expenses`**:
    - `id uuid PK`, `organization_id uuid NOT NULL`, `bakery_id uuid NOT NULL`, `branch_id uuid NOT NULL`, `category_id uuid NOT NULL`, `cash_session_id uuid`, `employee_payment_id uuid UNIQUE`, `expense_date timestamptz NOT NULL`, `amount numeric(14,2) NOT NULL CHECK (amount > 0)`, `payment_source text NOT NULL CHECK (payment_source IN ('branch_cash','bank','owner_direct'))`, `description text NOT NULL`, `attachment_path text`, `status text NOT NULL CHECK (status IN ('recorded','approved','rejected'))`, `idempotency_key text UNIQUE`, `created_by uuid NOT NULL REFERENCES profiles(id)`, `approved_by uuid REFERENCES profiles(id)`, `created_at timestamptz NOT NULL DEFAULT now()`.
    - مفاتيح مركبة: `FOREIGN KEY (organization_id, bakery_id, branch_id) REFERENCES branches(organization_id, bakery_id, id)`, `FOREIGN KEY (organization_id, category_id) REFERENCES expense_categories(organization_id, id)`, `FOREIGN KEY (organization_id, branch_id, cash_session_id) REFERENCES cash_sessions(organization_id, branch_id, id)`, `FOREIGN KEY (organization_id, branch_id, employee_payment_id) REFERENCES employee_payments(organization_id, branch_id, id)`.
    - قاعدة منع الازدواجية: فئة الأجور النظامية (`code = 'wages'`) يُنشأ قيدها حصراً عبر `rpc_record_employee_payment` المرتبط بـ `employee_payment_id`.
38. **`employees`**:
    - `id uuid PK`, `organization_id uuid NOT NULL`, `bakery_id uuid NOT NULL`, `branch_id uuid NOT NULL`, `profile_id uuid REFERENCES profiles(id)`, `full_name text NOT NULL`, `job_title text NOT NULL`, `phone text`, `salary_type text NOT NULL CHECK (salary_type IN ('daily','weekly','monthly','per_shift'))`, `base_rate numeric(14,2) NOT NULL CHECK (base_rate >= 0)`, `status text NOT NULL CHECK (status IN ('active','inactive'))`, `hired_at date NOT NULL`, `created_at timestamptz NOT NULL DEFAULT now()`.
    - مفاتيح مركبة: `FOREIGN KEY (organization_id, bakery_id, branch_id) REFERENCES branches(organization_id, bakery_id, id)`, `UNIQUE (organization_id, branch_id, id)`.
39. **`employee_payments`**:
    - `id uuid PK`, `organization_id uuid NOT NULL`, `branch_id uuid NOT NULL`, `employee_id uuid NOT NULL`, `cash_session_id uuid`, `payment_source text NOT NULL CHECK (payment_source IN ('branch_cash','bank','owner_direct'))`, `payment_type text NOT NULL CHECK (payment_type IN ('salary','advance','bonus','overtime'))`, `amount numeric(14,2) NOT NULL CHECK (amount > 0)`, `paid_at timestamptz NOT NULL`, `status text NOT NULL DEFAULT 'approved' CHECK (status IN ('recorded','approved','rejected'))`, `idempotency_key text UNIQUE NOT NULL`, `created_by uuid NOT NULL REFERENCES profiles(id)`, `notes text`, `created_at timestamptz NOT NULL DEFAULT now()`.
    - مفاتيح مركبة: `FOREIGN KEY (organization_id, branch_id, employee_id) REFERENCES employees(organization_id, branch_id, id)`, `FOREIGN KEY (organization_id, branch_id, cash_session_id) REFERENCES cash_sessions(organization_id, branch_id, id)`, `UNIQUE (organization_id, branch_id, id)`.

### المجموعة (ط): المزامنة والأجهزة والاعتمادات والتدقيق (5 جداول)
40. **`devices`**:
    - `id uuid PK`, `organization_id uuid NOT NULL`, `branch_id uuid NOT NULL`, `device_code text NOT NULL`, `device_fingerprint text NOT NULL`, `device_name text NOT NULL`, `platform text NOT NULL CHECK (platform IN ('desktop','tablet','mobile'))`, `registered_by uuid NOT NULL REFERENCES profiles(id)`, `last_seen_at timestamptz`, `last_sync_at timestamptz`, `is_active boolean NOT NULL DEFAULT true`, `created_at timestamptz NOT NULL DEFAULT now()`.
    - مفاتيح مركبة وقيود: `FOREIGN KEY (organization_id, branch_id) REFERENCES branches(organization_id, id)`, `UNIQUE (branch_id, device_fingerprint)`, `UNIQUE (branch_id, device_code)`, `UNIQUE (organization_id, branch_id, id)`.
41. **`sync_operations`**:
    - `id uuid PK`, `organization_id uuid NOT NULL`, `branch_id uuid NOT NULL`, `device_id uuid NOT NULL`, `user_id uuid NOT NULL REFERENCES profiles(id)`, `operation_uuid uuid UNIQUE NOT NULL`, `operation_type text NOT NULL`, `entity_type text NOT NULL`, `entity_id uuid NOT NULL`, `local_seq bigint NOT NULL`, `local_created_at timestamptz NOT NULL`, `server_received_at timestamptz NOT NULL DEFAULT now()`, `payload jsonb NOT NULL`, `status text NOT NULL CHECK (status IN ('synced','conflict'))`, `retry_count integer NOT NULL DEFAULT 0`, `error_message text`.
    - مفاتيح مركبة: `FOREIGN KEY (organization_id, branch_id, device_id) REFERENCES devices(organization_id, branch_id, id)`, `UNIQUE (organization_id, id)`.
42. **`sync_conflicts`**:
    - `id uuid PK`, `organization_id uuid NOT NULL`, `branch_id uuid NOT NULL`, `sync_operation_id uuid NOT NULL`, `conflict_type text NOT NULL CHECK (conflict_type IN ('price_mismatch','duplicate_shift_close','insufficient_stock','device_clock_skew','inactive_branch_or_user','financial_rule_violation','tampered_payload'))`, `server_snapshot jsonb NOT NULL`, `client_payload jsonb NOT NULL`, `resolution_status text NOT NULL DEFAULT 'open' CHECK (resolution_status IN ('open','resolved_accept_client','resolved_keep_server','resolved_manual_adjustment','rejected'))`, `resolution_notes text`, `resolved_by uuid REFERENCES profiles(id)`, `resolved_at timestamptz`, `created_at timestamptz NOT NULL DEFAULT now()`.
    - مفاتيح مركبة: `FOREIGN KEY (organization_id, branch_id) REFERENCES branches(organization_id, id)`, `FOREIGN KEY (organization_id, sync_operation_id) REFERENCES sync_operations(organization_id, id)`.
43. **`approvals`**:
    - `id uuid PK`, `organization_id uuid NOT NULL REFERENCES organizations(id)`, `branch_id uuid`, `approval_type text NOT NULL CHECK (approval_type IN ('cash_variance','price_change','sale_void','stock_adjustment','transfer_discrepancy','sync_conflict'))`, `entity_type text NOT NULL`, `entity_id uuid NOT NULL`, `requested_by uuid NOT NULL REFERENCES profiles(id)`, `status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected'))`, `decision_by uuid REFERENCES profiles(id)`, `decision_notes text`, `decided_at timestamptz`, `created_at timestamptz NOT NULL DEFAULT now()`.
    - مفتاح مركب: `FOREIGN KEY (organization_id, branch_id) REFERENCES branches(organization_id, id)`.
44. **`audit_logs`** *(Append-Only Immutable)*:
    - `id uuid PK`, `organization_id uuid NOT NULL REFERENCES organizations(id)`, `branch_id uuid`, `actor_user_id uuid REFERENCES profiles(id)`, `device_id uuid REFERENCES devices(id)`, `action text NOT NULL`, `entity_type text NOT NULL`, `entity_id uuid`, `old_values jsonb`, `new_values jsonb`, `ip_address inet`, `created_at timestamptz NOT NULL DEFAULT now()`.

---

## 4. الدوال الذرية المحصنة (`SECURITY DEFINER`) والـ Triggers

> **قواعد الأمان الإلزامية في كل دالة `rpc_*`:** `SECURITY DEFINER SET search_path = ''` + `REVOKE ALL FROM PUBLIC, anon` + `GRANT EXECUTE TO authenticated` + التحقق الصريح في بداية الدالة من `auth.uid()`، صلاحية المستخدم من `private.user_has_permission`، نشاط الفرع، والربط بالـ `organization_id`.

| الدالة / الـ Trigger | الوظيفة الذرية التفصيلية |
|---|---|
| `rpc_sync_offline_batch(p_device_id uuid, p_operations jsonb)` | التحقق من `auth.uid()` ونشاط الجهاز/الفرع، فرز الدفعة (حتى 50 عملية) بـ `local_seq`، التحقق من `operation_uuid` في `sync_operations` (Idempotency)، التحقق الخادمي من `product_price_id` و`unit_price` و`line_total = quantity * unit_price` وتفصيل النقد/التحويل، ترحيل `SHIFT_OPEN`, `SALE_CREATE` (+ خصم `product_inventory_balances`), `CASH_HANDOVER`, `SHIFT_CLOSE` (`pending_approval` دائماً عند الإغلاق Offline مع مقارنة `client_expected_cash` بـ `server_expected_cash`)، وعزل أي مخالفة في `sync_conflicts` دون إسقاط بقية الطابور. |
| `rpc_approve_purchase(p_purchase_id uuid)` | قفل الشراء، التحديث لـ `approved`، تحويل الوحدات للوحدة الأساسية، إدراج `inventory_movements` (`purchase_in`)، تحديث `inventory_balances` ومتوسط التكلفة المرجح، خصم النقد من `cash_transactions` (إن وجد) وزيادة `suppliers.outstanding_balance` بالمتبقي. |
| `rpc_record_supplier_payment(p_supplier_id uuid, p_branch_id uuid, ...)` | التحقق من الصلاحية، تسجيل `supplier_payments`، تحديث `purchases.settled_later_amount` (إذا رُبطت بفاتورة)، إنقاص `suppliers.outstanding_balance`، وإدراج `cash_transactions` إن كان من صندوق الفرع. |
| `rpc_post_production_batch(p_batch_id uuid)` | قفل الدفعة (`status = 'draft'`)، قفل أرصدة المواد بترتيب `raw_material_id` لمنع Deadlocks، تحويل وحدات الوصفة وخصم الفعلي عبر `inventory_movements` (`production_out`)، حساب `total_material_cost` و`unit_loaf_cost`، وإضافة `sellable_loaves` إلى `product_inventory_balances` عبر `product_inventory_movements` (`production_in`). |
| `rpc_dispatch_transfer(p_transfer_id uuid, p_items jsonb)` | خصم الكميات الفعلية من مخزون الفرع المصدر (`transfer_out`) والانتقال إلى `in_transit`. |
| `rpc_receive_transfer(p_transfer_id uuid, p_items jsonb)` | إضافة المستلم فعلياً إلى مخزون الوجهة (`transfer_in`)، والانتقال إلى `received` أو `partially_received` مع إنشاء `approvals` (`transfer_discrepancy`) عند وجود عجز ومعالجته بقيد `transfer_loss` عند الاعتماد. |
| `rpc_close_cash_session(p_session_id uuid, p_actual_cash numeric, p_reason text)` | حساب `expected_cash` من `cash_transactions` (النقد الفعلي فقط دون التحويلات البنكية ودون القيود المعكوسة)، حساب الفرق، منع الإغلاق المكرر، والتحويل إلى `pending_approval` أو `closed`. |
| `rpc_record_employee_payment(...)` | إنشاء سجل `employee_payments` + إنشاء سجل مقابل مرتبط في `expenses` (فئة `wages`) + `cash_transactions` (إذا كان `branch_cash`) في معاملة واحدة مانعة للازدواجية. |
| `rpc_reject_cash_event(p_entity_type text, p_entity_id uuid, p_reason text)` | عكس الأثر النقدي في `cash_transactions` بقيد `reversal` عند رفض `cash_handover` أو `expense` أو إلغاء `sale` معتمد. |
| `rpc_device_heartbeat(p_device_id uuid)` | تحديث `devices.last_seen_at = now()` للفرع المصرح به. |
| `trg_prevent_immutable_mutation` | Trigger على `inventory_movements`, `product_inventory_movements`, `cash_transactions`, `audit_logs`, والبيوع المتزامنة لمنع `UPDATE`/`DELETE`. |
| `trg_prevent_branch_delete_with_tx` | Trigger على `branches` يمنع الحذف عند وجود أي معاملات مالية أو مخزنية. |

---

## 5. استراتيجية الفهرسة والتقارير (Indexes & Reporting Views)

- فهارس الأداء على الأعمدة المرجعية والـ RLS: `(organization_id, branch_id)`، وفهرس `sales (organization_id, branch_id, local_created_at DESC) INCLUDE (total_quantity, total_amount) WHERE NOT is_voided`.
- جميع Views التقارير الـ 15 تُنشأ بخيار `WITH (security_invoker = true)`، وتستخدم توقيت `timezone('Africa/Khartoum', local_created_at)` للقطع اليومي مع استبعاد `is_voided = true` و`status = 'cancelled'`.
