# تقرير التصحيحات الهندسية للمرحلة الأولى (PHASE-1-CORRECTION-REPORT.md) — BakeManager V2.0

**تاريخ التصحيح:** 2026-12-14  
**المرجع الأساسي:** [PHASE-1-TECHNICAL-AUDIT.md](./PHASE-1-TECHNICAL-AUDIT.md)  
**الوثائق المعدلة:** `01-srs.md` إلى `07-roadmap-and-risk-register.md` (بالإضافة إلى فهرس `docs/phase-1/README.md`)

---

## 1. معالجة المشكلات الحرجة (P0 — جميع البنود السبعة مغلقة)

| الرمز | المشكلة المبلغ عنها | الحل الهندسي المطبق | الوثائق المعدلة |
|---|---|---|---|
| **P0-1** | غياب مخزون الخبز الجاهز (`Finished Goods`) وتعذر حساب `COGS` والهالك بعد الخبز | إضافة جدولَي `product_inventory_balances` و`product_inventory_movements` (حركات: `opening`, `production_in`, `sale_out`, `sale_void_in`, `stale_waste_out`, `adjustment_in/out`) مع حساب `unit_loaf_cost` في `production_batches` وتنبيه `is_negative_alert` عند السالب المؤقت Offline. | `01-srs.md`, `03-database-erd-and-schema.md`, `04-rbac-matrix.md`, `06-workflows-and-wireframes.md`, `07-roadmap-and-risk-register.md` |
| **P0-2** | غياب `Composite Foreign Keys` لعزل المؤسسة والفرع في قاعدة البيانات | إضافة قيود `UNIQUE (organization_id, id)` و`UNIQUE (organization_id, branch_id, id)` على الجداول الأب، وربط جميع الجداول التابعة بمفاتيح أجنبية مركبة تمنع التداخل بين المؤسسات والفروع حتى في حال خطأ التطبيق أو الدوال. | `02-system-architecture.md`, `03-database-erd-and-schema.md`, `07-roadmap-and-risk-register.md` |
| **P0-3** | ثغرة نطاق `Bakery Manager` وكسر التحويلات بين الفروع تحت `RLS` | استحداث جدول `bakery_memberships` لتفويض مدير المخبز على جميع فروع مخبزه الحالية والمستقبلية تلقائياً؛ وتعديل RLS لجدول `branches` لقراءة الأسماء والرموز الأساسية ضمن نفس المؤسسة لإنشاء التحويلات، وفتح RLS `stock_transfers` لكل من المصدر والوجهة مع حصر التنفيذ. | `01-srs.md`, `03-database-erd-and-schema.md`, `04-rbac-matrix.md` |
| **P0-4** | تعارض تدفق `Gateway --> RLS --> RPC` مع `SECURITY DEFINER` وغياب كتالوج RLS وStorage | تصحيح المعمارية للفصل بين القراءة المباشرة عبر `PostgREST + RLS` والكتابة الذرية عبر `SECURITY DEFINER RPCs` (التي تتحقق داخلياً من `auth.uid()` والعضوية والصلاحية و`REVOKE FROM PUBLIC, anon`)، وإضافة كتالوج RLS كامل للـ 44 جدولاً و`Supabase Storage (attachments)`. | `02-system-architecture.md`, `03-database-erd-and-schema.md`, `04-rbac-matrix.md` |
| **P0-5** | خلل معادلة `Expected Cash` عند الدفع المختلط والتحويل البنكي والآجل | فصل حقول الدفع في `sales` إلى `cash_received_amount` و`bank_transfer_amount` (مع عمود `amount_received` محسوب) وإلزام معادلة `(cash_received_amount - change_amount) + bank_transfer_amount + remaining_amount = total_amount` وتوريد الكاش الصافي فقط إلى `cash_transactions`. | `01-srs.md`, `03-database-erd-and-schema.md`, `05-offline-sync-design.md`, `06-workflows-and-wireframes.md` |
| **P0-6** | تعطل فتح وردية #2 Offline عند تعارض إغلاق الوردية #1 (`Offline Shift Chaining`) | تحويل إغلاق الوردية Offline إلى `pending_approval` دائماً على الخادم (ما يحرر قيد `UNIQUE (branch_id, cashier_id) WHERE status = 'open'` لفتح الوردية #2 فوراً) وتسجيل أي فرق بين `client_expected_cash` و`server_expected_cash` كطلب اعتماد `cash_variance` دون إيقاف المبيعات. | `01-srs.md`, `03-database-erd-and-schema.md`, `05-offline-sync-design.md`, `06-workflows-and-wireframes.md`, `07-roadmap-and-risk-register.md` |
| **P0-7** | توليد تعارضات سعرية وهمية (`price_mismatch`) عند تعديل السعر أثناء انقطاع الجهاز | تعديل القاعدة لقبول المبيعات التاريخية المشروعة إذا لم يكن الجهاز قد زامن بعد تفعيل السعر الجديد (`device.last_sync_at < new_price.created_at`) وضمن `price_offline_grace_hours` مع تنبيه معلوماتي للمالك، وحصر العزل في `sync_conflicts` على الإرسال بعد مزامنة السعر الجديد أو التلاعب بالساعة/الحمولة. | `05-offline-sync-design.md`, `03-database-erd-and-schema.md`, `07-roadmap-and-risk-register.md` |

---

## 2. معالجة المشكلات العالية والمتوسطة (P1 & P2 — جميع البنود مغلقة)

| البند | المعالجة المنفذة |
|---|---|
| **P1-1 (`supplier_payments`)** | إضافة جدول `supplier_payments`، وعمود `settled_later_amount` في `purchases`، ودالة `rpc_record_supplier_payment` لتسديد الآجل والجزئي لاحقاً وربطه بـ `cash_transactions` و`suppliers.outstanding_balance`. |
| **P1-2 (منع ازدواجية الأجور)** | ربط `expenses.employee_payment_id` بـ `employee_payments` بعلاقة `UNIQUE` وإنشاء قيد المصروف ذرياً عبر `rpc_record_employee_payment` تحت فئة الأجور النظامية (`code = 'wages'`)، وإضافة `payment_source` و`status` لـ `employee_payments`. |
| **P1-3 (الوحدات وتحويلاتها)** | إزالة `'sack'` من `raw_materials.base_unit` وقصرها على وحدات الإدخال/الشراء/التحويل مع فرض `actual_weight_kg > 0`، وإضافة `input_qty` و`input_unit` في `inventory_movements` ووضع `CHECK` على `recipe_items.unit` مع قواعد تحويل حتمية (`1 kg = 1000 g`, `1 liter = 1000 ml`). |
| **P1-4 (فاقد التحويلات)** | إضافة `unit`, `base_dispatched_qty`, `base_received_qty`, `discrepancy_status` في `stock_transfer_items`، ومعالجة العجز بقيد `transfer_loss` عند اعتماد الفرق، وإظهار قيمة المخزون `In-Transit` في لوحة المالك. |
| **P1-5 (تفرد الأرقام وتطابق البنود)** | إضافة `UNIQUE (branch_id, sale_number)` و`UNIQUE (branch_id, session_number)`، و`device_code` في `devices`، والتحقق في RPC من تساوي رأس الفاتورة مع مجموع `sale_items`. |
| **P1-6 (Offline Auth & JWT)** | إضافة آلية `Offline Unlock PIN` (PBKDF2 Salted Hash محلياً بمدة `offline_max_hours`)، وتجديد JWT قبل المزامنة مع تعليق الرفع بأمان عند `401` (`auth_required`) دون حذف الـ Outbox. |
| **P1-7 (إنشاء مستخدمي Auth)** | تحديد `Supabase Edge Function: admin-create-user` (محمية بدور `organization_owner` وتستخدم `SUPABASE_SERVICE_ROLE_KEY` خادمياً فقط). |
| **P1-8 (استعادة Syncing، قفل التبويبات، الدفعات، ومنع التلاعب)** | اعتماد `navigator.locks.request('bakemanager_sync_lock')`، استعادة سجلات `Syncing` العالقة > 60 ثانية، تقسيم الدفعات (25–50 عملية)، والتحقق الخادمي من `product_price_id` و`unit_price` و`line_total` وعزل `tampered_payload`. |
| **P1-9 (عكس القيود المرفوضة)** | إضافة `rpc_reject_cash_event` و`transaction_type = 'reversal'` في `cash_transactions` لعكس أثر التسليمات أو المصروفات أو البيوع الملغاة. |
| **P1-10 (Heartbeat والطباعة والعربية)** | إضافة `rpc_device_heartbeat` كل 5 دقائق وعتبة `branch_offline_threshold_minutes`، وتحديد `pdfmake` بالخطوط العربية المضمنة وESC/POS **Raster Bitmap** للطابعات الحرارية. |
| **P2 (التداخل، الرصيد، الآجل، التقارير)** | إضافة `EXCLUDE USING gist` على `product_prices`، و`CHECK (current_qty = opening_qty + in_qty - out_qty)`، وجدول `customer_credit_receipts` لتحصيل الآجل، و`approval_status` للأسعار، وتوحيد استعلامات التقارير الـ 15 بتوقيت `Africa/Khartoum` واستبعاد الملغاة. |

---

## 3. معالجة التناقضات الستة (`C-1` إلى `C-6`)

1. **C-1 (لوحة المالك vs المعلق المحلي):** أزيل رقم `[معلق محلي: 45,000 ج.س]` من Wireframe لوحة المالك المركزية في `06-workflows-and-wireframes.md`؛ وباتت اللوحة تعرض المؤكد المتزامن فقط مع تمييز الفروع المنقطعة ومدة انقطاعها والتعارضات الواصلة، بينما يظهر المعلق المحلي على جهاز الفرع نفسه.
2. **C-2 (`roles` في ERD vs Schema):** أُزيلت علاقة `organizations ||--o{ roles` من مخطط ERD في `03-database-erd-and-schema.md` لتوحيد كون `roles` جدولاً مرجعياً عاماً للمنصة.
3. **C-3 (عدد الجداول):** توحد العدد الدقيق في جميع الوثائق ليصبح **44 جدولاً** (`1` إلى `44`).
4. **C-4 (`RLS --> RPC`):** تم تصحيح الرسم والنص في `02-system-architecture.md` لبيان مسار القراءة عبر `RLS` ومسار الكتابة الذرية عبر `SECURITY DEFINER RPCs` المحصنة داخلياً.
5. **C-5 (`user_id` و`bankak_transfer`):** تم توحيد اسم عمود البنكجي في `sales` ليصبح `cashier_id`، وطريقة الدفع المصرفية لتصبح `bank_transfer` عبر كل الوثائق (مع التسمية العربية `تحويل بنكي (بنكك)` في الواجهة).
6. **C-6 (إغلاق الوردية Offline):** تم حل التعارض بين `05-offline-sync-design.md` و`06-workflows-and-wireframes.md` و`03-database-erd-and-schema.md` عبر آلية `Offline Shift Chaining`.
