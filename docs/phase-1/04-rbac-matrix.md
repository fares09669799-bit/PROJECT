# مصفوفة الصلاحيات وعزل البيانات (RBAC Matrix & RLS Policy Catalog) — BakeManager V2.0 (مراجعة 1.1)

---

## 1. الأدوار المعتمدة ونطاق البيانات

| الدور | الكود البرمجي | جدول التفويض | نطاق البيانات |
|---|---|---|---|
| **مالك المؤسسة** (`Organization Owner`) | `organization_owner` | `organization_memberships` | جميع المخابز والفروع داخل مؤسسته (`organization_id`) فقط. |
| **مدير المخبز** (`Bakery Manager`) | `bakery_manager` | `bakery_memberships` | المخبز/المخابز المفوضة له وكافة فروعها الحالية والمستقبلية تلقائياً. |
| **مدير الفرع** (`Branch Manager`) | `branch_manager` | `branch_memberships` | الفرع أو الفروع المعين عليها فقط في `branch_memberships`. |
| **البنكجي** (`Cashier / Bread Seller`) | `cashier` | `branch_memberships` | فرعه المعين فقط، مع حصر البيع والوردية في معاملاته ووردياته. |

---

## 2. مصفوفة الصلاحيات التفصيلية (Permission Matrix)

الرموز: `C` = إنشاء | `R` = عرض | `U` = تعديل | `A` = اعتماد/ترحيل | `X` = غير مصرح به | `(Bk)` = على مستوى مخبزه المفوض | `(B)` = على مستوى فرعه المفوض فقط | `(S)` = ورديته/مبيعاته فقط

| الوحدة / العملية | Organization Owner | Bakery Manager | Branch Manager | Cashier |
|---|:---:|:---:|:---:|:---:|
| **المؤسسة وإعداداتها** | C / R / U | R | R (للفرع) | X |
| **إنشاء/إيقاف المخابز والفروع** | C / R / U | R (Bk) | R (B + أسماء الفروع للتحويل) | X |
| **إنشاء المستخدمين (`Edge Function: admin-create-user`)** | C / R / U | R (Bk) | X | X |
| **نقل موظف بين الفروع** | C / R / U | C / R (ضمن Bk) | X | X |
| **إدارة المنتجات والأسعار والوصفات (BOM)** | C / R / U / A | R | R | R (السعر الساري فقط) |
| **لوحة المالك المركزية والمقارنة بين الفروع** | R (الكل) | R (فروع Bk) | X | X |
| **لوحة أداء الفرع** | R | R (Bk) | R (B) | X |
| **الموردون وسداد مستحقاتهم (`supplier_payments`)** | C / R / U / A | C / R / U / A (Bk) | R / C (سداد من الفرع B) | X |
| **فواتير الشراء (إنشاء مسودة)** | C / R / U | C / R / U (Bk) | C / R / U (B) | X |
| **اعتماد الشراء (ترحيل للمخزون والصندوق)** | A | A (Bk) | A (B، حسب الإعدادات) | X |
| **مخزون الخام والخبز الجاهز (الأرصدة والدفتر)** | R | R (Bk) | R (B) | X |
| **تسوية جردية / هالك خام أو خبز بائت** | C / A | C / A (Bk) | C (طلب) | X |
| **التحويل بين الفروع (طلب واعتماد وخروج)** | C / R / A | C / R / A (Bk) | C / R (طلب/خروج من B) | X |
| **استلام التحويل في الفرع الوجهة** | R / A | R / A (Bk) | R / A (B) | X |
| **تسجيل دفعة إنتاج وترحيلها** | C / R / A | C / R / A (Bk) | C / R / A (B) | X |
| **فتح وردية / بيع POS / تحصيل آجل / تسليمات / طباعة** | R | R (Bk) | R (B) | C / R (S) |
| **إغلاق الوردية (تقديم الجرد الفعلي)** | R | R (Bk) | R (B) | C (S) |
| **اعتماد إغلاق الوردية ومطابقة الصندوق** | A | A (Bk) | A (B) | X (فصل مهام) |
| **المصروفات ورواتب الموظفين (`employee_payments`)** | C / R / U / A | C / R / U / A (Bk) | C / R (B) | X |
| **اعتماد العمليات الحساسة ومعالجة التعارضات** | A | A (بحدود Bk غير السعرية) | X | X |
| **التقارير الموحدة لكل الفروع** | R / Export | R / Export (Bk) | X | X |
| **تقارير الفرع (المبيعات/المخزون/الصندوق/الهالك)** | R / Export | R / Export (Bk) | R / Export (B) | R (تقريره اليومي S) |
| **سجل التدقيق (`audit_logs`)** | R | R (Bk) | X | X |
| **تهيئة جهاز POS للعمل Offline** | C / R / U | C / R (Bk) | C / R (B) | استخدام الجهاز المهيأ + PIN |

---

## 3. دوال التحقق الأمني في مخطط `private`

جميع الدوال تُنشأ بـ `SECURITY DEFINER SET search_path = ''` مع `REVOKE EXECUTE FROM PUBLIC, anon, authenticated` وتُستدعى داخل سياسات RLS مغلفة بـ `(select ...)`:

1. `private.is_org_owner(p_org_id uuid)`: يتحقق من وجود سجل نشط في `organization_memberships` لدور `organization_owner` حيث `user_id = (select auth.uid())`.
2. `private.is_org_member(p_org_id uuid)`: يتحقق من أن المستخدم عضو نشط في المؤسسة (مالك أو مدير مخبز أو مدير فرع أو بنكجي) — يُستخدم فقط لقراءة بيانات مرجعية مشتركة داخل نفس المؤسسة (مثل قائمة فروع المؤسسة لإنشاء تحويل، أو المنتجات والوصفات).
3. `private.has_bakery_access(p_org_id uuid, p_bakery_id uuid)`: يتحقق من `is_org_owner(p_org_id)` أو وجود عضوية نشطة في `bakery_memberships` لـ `(p_bakery_id, auth.uid())`.
4. `private.has_branch_access(p_org_id uuid, p_branch_id uuid, p_allowed_roles text[])`: يتحقق من:
   - `is_org_owner(p_org_id)` (إذا شمل `organization_owner`)، أو
   - `bakery_memberships` للفرع التابع لمخبز المستخدم (`branches.bakery_id = bakery_memberships.bakery_id`)، أو
   - `branch_memberships` النشط لـ `(p_branch_id, auth.uid())` بالدور المطلوب.
5. `private.has_permission(p_org_id uuid, p_branch_id uuid, p_perm_code text)`: يتحقق من `role_permissions` بناءً على دور المستخدم الفعلي في النطاق.

---

## 4. كتالوج سياسات `RLS` الشامل لجميع الجداول الـ 44 ومخازن Storage

> **القاعدة العامة:** جميع الجداول الـ 44 في `public` مفعّل عليها `ENABLE ROW LEVEL SECURITY`. كل سياسة تستخدم `TO authenticated` (ولا تستخدم `auth.role()` أو `user_metadata` مطلقاً). أي جدول قيد/دفتر أو مالي يمنع `INSERT/UPDATE/DELETE` المباشر من العميل وتتم كتابته حصراً عبر دوال `rpc_*` المحصنة.

| المجموعة / الجداول | `SELECT` Policy | `INSERT / UPDATE / DELETE` Policy |
|---|---|---|
| `organizations` | `private.is_org_member(id)` | `UPDATE` للمالك فقط (`is_org_owner`); لا `DELETE`; الإنشاء عبر `rpc_create_organization`. |
| `bakeries` | `is_org_owner` أو `has_bakery_access` أو عضو بأحد فروع المخبز | `INSERT/UPDATE` للمالك فقط; لا `DELETE`. |
| `branches` | `is_org_member(organization_id)` (بحدود البيانات الأساسية لأسماء الفروع في التحويلات، بينما البيانات الحساسة في `branch_settings`) | `INSERT/UPDATE` للمالك فقط; لا `DELETE` (مع Trigger الحماية). |
| `organization_settings` | `is_org_member(organization_id)` | `UPDATE` للمالك فقط. |
| `branch_settings` | `has_branch_access(organization_id, branch_id)` | `INSERT/UPDATE` للمالك فقط. |
| `profiles` | المستخدم لنفسه (`id = (select auth.uid())`) أو المالك/المدير لأعضاء مؤسسته | `UPDATE` محدود للاسم/الهاتف لنفسه; إنشاء الحسابات عبر Edge Function `admin-create-user`. |
| `roles`, `permissions`, `role_permissions` | متاح للقراءة `TO authenticated` | للقراءة فقط من العميل (`false` للكتابة). |
| `organization_memberships`, `bakery_memberships`, `branch_memberships` | المستخدم لعضوياته + المالك لمؤسسته + مدير المخبز لنطاق مخبزه | المالك (أو مدير المخبز لنقل الموظف ضمن مخبزه عبر `rpc_transfer_employee`). |
| `products`, `product_prices`, `raw_materials`, `recipes`, `recipe_items`, `expense_categories` | `is_org_member(organization_id)` | المالك فقط (`is_org_owner`); الأسعار عبر `rpc_upsert_product_price` لدعم `approvals`. |
| `inventory_balances`, `product_inventory_balances`, `inventory_movements`, `product_inventory_movements` | `has_branch_access(organization_id, branch_id, {'organization_owner','bakery_manager','branch_manager'})` | الكتابة المباشرة محظورة (`false`)؛ التحديث حصراً عبر `rpc_approve_purchase`, `rpc_post_production_batch`, `rpc_dispatch_transfer`, `rpc_receive_transfer`, `rpc_sync_offline_batch`, `rpc_record_adjustment`. |
| `stock_transfers`, `stock_transfer_items` | `has_branch_access` على `source_branch_id` **أو** `destination_branch_id` | إنشاء مسودة للمصدر؛ الاعتماد والخروج والاستلام حصراً عبر `rpc_dispatch_transfer` و`rpc_receive_transfer`. |
| `suppliers` | `has_branch_access` لأي فرع للمدراء والمالك | المالك ومدير المخبز. |
| `purchases`, `purchase_items`, `supplier_payments` | `has_branch_access(organization_id, branch_id, {'organization_owner','bakery_manager','branch_manager'})` | إنشاء مسودة شراء للمدراء/المالك؛ الاعتماد والسداد حصراً عبر `rpc_approve_purchase` و`rpc_record_supplier_payment`. |
| `production_batches`, `production_batch_items` | `has_branch_access(organization_id, branch_id, {'organization_owner','bakery_manager','branch_manager'})` | إنشاء مسودة للفرع؛ الترحيل حصراً عبر `rpc_post_production_batch`. |
| `cash_sessions` | المدراء والمالك بالفرع؛ البنكجي لوردياته (`cashier_id = (select auth.uid())`) | الفتح والإغلاق عبر `rpc_open_cash_session`, `rpc_close_cash_session`, `rpc_sync_offline_batch`. |
| `sales`, `sale_items`, `customer_credit_receipts` | المدراء والمالك بالفرع؛ البنكجي لمبيعاته فقط (`cashier_id = (select auth.uid())`) | الإدراج عبر `rpc_sync_offline_batch` / `rpc_create_sale`؛ لا تعديل ولا حذف. |
| `cash_transactions`, `cash_handovers` | المدراء والمالك بالفرع؛ البنكجي لحركات ورديته | عبر RPCs المخصصة فقط (`rpc_record_handover`, `rpc_reject_cash_event`, `rpc_sync_offline_batch`). |
| `expenses`, `employees`, `employee_payments` | `has_branch_access(organization_id, branch_id, {'organization_owner','bakery_manager','branch_manager'})` | عبر `rpc_record_expense`, `rpc_record_employee_payment`، والرفض عبر `rpc_reject_cash_event`. |
| `devices` | `has_branch_access(organization_id, branch_id)` | التسجيل للمدراء/المالك؛ تحديث `last_seen_at` عبر `rpc_device_heartbeat`. |
| `sync_operations`, `sync_conflicts` | المالك/مدير المخبز لنطاقه؛ البنكجي لعمليات جهازه/ورديته | الإدراج عبر `rpc_sync_offline_batch`؛ حل التعارضات عبر `rpc_resolve_sync_conflict` (للمالك/مدير المخبز). |
| `approvals` | المالك، مدير المخبز لنطاقه، مدير الفرع لفرعه | القرار (`approved`/`rejected`) عبر `rpc_decide_approval` مع فحص الصلاحية. |
| `audit_logs` | المالك لمؤسسته + مدير المخبز لفروعه فقط | الكتابة المباشرة محظورة (`false`)؛ تُكتب داخلياً من الدوال الذرية فقط؛ لا `UPDATE`/`DELETE`. |

### سياسات Supabase Storage (`bucket: attachments` — خاص / Private)
- مسار الملف الإلزامي: `<organization_id>/<branch_id>/<module>/<entity_id>/<filename>`.
- `SELECT`: للمستخدمين المصرح لهم بـ `private.has_branch_access((storage.foldername(name))[1]::uuid, (storage.foldername(name))[2]::uuid, {'organization_owner','bakery_manager','branch_manager'})`.
- `INSERT` + `UPDATE` (مطلوبان لنجاح Upload/Upsert): للمالك ومديري المخبز/الفرع ضمن نفس مسار `(org_id, branch_id)`.
- `DELETE`: للمالك فقط أو محظور للمرفقات المرتبطة بسجلات معتمدة.
