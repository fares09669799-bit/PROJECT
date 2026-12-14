# تقرير المراجعة الهندسية المستقلة للمرحلة الأولى (PHASE 1 TECHNICAL AUDIT) — BakeManager V2.0

**تاريخ التدقيق:** 2026-12-14  
**نطاق المراجعة:** جميع وثائق المرحلة الأولى (`01-srs.md` إلى `07-roadmap-and-risk-register.md`)  
**قرار الجاهزية للانتقال إلى Phase 2:** **مرفوض مؤقتاً (NO-GO حتى معالجة بنود P0 وحل التناقضات المعمارية)**

---

## الملخص التنفيذي

تُظهر وثائق المرحلة الأولى تغطية جيدة للأفكار الأساسية ومتطلبات المشروع، لكنها تحتوي على **7 ثغرات حرجة (P0)** و**10 مشكلات عالية الخطورة (P1)** و**7 مشكلات متوسطة (P2)** و**6 تناقضات مباشرة بين الوثائق**. الانتقال إلى Phase 2 وبناء الجداول قبل إغلاق هذه الثغرات سيؤدي إلى:
- عدم إمكانية تتبع مخزون الخبز الجاهز وحساب تكلفة البضاعة المباعة (`COGS`) بدقة.
- كسر عزل البيانات أو السماح بتداخل مراجع بين المؤسسات والفروع عند غياب المفاتيح الأجنبية المركبة وسياسات RLS التفصيلية.
- فشل مزامنة إغلاق الوردية وفتح وردية جديدة أثناء انقطاع الإنترنت وتوليد تعارضات سعرية وهمية عند تغيير السعر مركزياً.
- خلط النقدية الفعلية بالتحويلات البنكية والآجل في معادلة الصندوق، وازدواجية محتملة في احتساب أجور الموظفين.

---

## 1. الأخطاء الحرجة (P0 — Blockers)

### [P0-1] غياب مخزون الخبز الجاهز (المنتج النهائي) وفجوة ربط الإنتاج بالمبيعات والهالك و`COGS`
- **الموقع:** `01-srs.md` (السطور 108، 128-132)، `03-database-erd-and-schema.md` (السطور 143-147، 171-175).
- **المشكلة:** تطلب `01-srs.md` (FR-PRD-04) ربط ترحيل الإنتاج بتوفير الكمية الصالحة للبيع وحساب `COGS` وتقرير الهالك، لكن جدول `inventory_balances` و`inventory_movements` في `03-database-erd-and-schema.md` مرتبطان فقط بـ `raw_material_id`! ولا يوجد أي جدول لرصيد أو حركات المنتج النهائي (`عيش بلدي`). نتيجة ذلك:
  1. لا يمكن تتبع الأرغفة المتوفرة للبيع في الفرع (المنتج الصالح − المباع − الهالك بعد الخبز).
  2. لا يمكن حساب تكلفة البضاعة المباعة (`COGS`) منفصلة عن تكلفة الإنتاج (`Production Cost`) عند ترحيل خبز متبقٍ بين يومين أو إتلاف خبز بائت.
- **الحل المقترح:** إضافة جدولَي `product_inventory_balances` و`product_inventory_movements` (أو تعميم الدفتر مع مرجع واضح لـ `product_id` في حركات المنتج النهائي: `production_in`, `sale_out`, `stale_waste_out`, `adjustment`) مع حساب متوسط تكلفة الرغيفة لكل فرع (`total_material_cost / sellable_loaves`)، والسماح بالسالب المؤقت للخبز الجاهز أثناء البيع Offline مع تنبيه إداري للمطابقة.

### [P0-2] غياب المفاتيح الأجنبية المركبة (`Composite Foreign Keys`) لعزل المؤسسة والفرع في قاعدة البيانات
- **الموقع:** `03-database-erd-and-schema.md` (معظم الجداول التشغيلية: السطور 108-211).
- **المشكلة:** تحتوي الجداول على `organization_id` و`bakery_id` و`branch_id` كمفاتيح أجنبية مستقلة فقط (`REFERENCES organizations(id)`, `REFERENCES branches(id)`). هذا لا يمنع على مستوى Schema ربط `sale` في `Org A / Branch 1` بـ `cash_session` في `Org B / Branch 9`، أو `purchase` في `Org A` بـ `supplier` في `Org B`، أو `production_batch` بوصفة تابعة لمؤسسة أخرى.
- **الحل المقترح:** إضافة قيود فريدة مركبة مثل `UNIQUE (organization_id, id)` و`UNIQUE (organization_id, bakery_id, id)` على الجداول الأب (`bakeries`, `branches`, `suppliers`, `raw_materials`, `products`, `recipes`, `cash_sessions`, `devices`)، وتحويل المفاتيح الأجنبية في الجداول التابعة إلى **Composite Foreign Keys** مثل:
  `FOREIGN KEY (organization_id, branch_id) REFERENCES branches(organization_id, id)` و`FOREIGN KEY (organization_id, branch_id, cash_session_id) REFERENCES cash_sessions(organization_id, branch_id, id)`.

### [P0-3] ثغرة في صلاحيات `Bakery Manager` وعزله في `branch_memberships` + كسر التحويلات بين الفروع تحت RLS
- **الموقع:** `03-database-erd-and-schema.md` (السطر 128)، `04-rbac-matrix.md` (السطور 10، 23، 25، 34-35).
- **المشكلة:**
  1. تم ربط `bakery_manager` بـ `branch_memberships` حيث `branch_id NOT NULL`؛ إذا أنشأ المالك فرعاً جديداً داخل المخبز فلن يراه مدير المخبز تلقائياً، كما أن المصفوفة تمنحه صلاحية نقل موظف ورؤية مخبزه بالكامل.
  2. في `stock_transfers`، إذا فُرض RLS على `branches` و`stock_transfers` بناءً على `branch_memberships` فقط، فلن يتمكن مدير الفرع المصدر من رؤية الفرع المستلم لإنشاء طلب التحويل إليه!
- **الحل المقترح:**
  1. إضافة جدول `bakery_memberships` (أو جعل `scope_type` يدعم المخبز `bakery_id` لمدير المخبز بحيث يشمل تلقائياً كل فروع ذلك المخبز).
  2. في RLS لجدول `branches`: السماح لأي عضو نشط في المؤسسة بقراءة المعرف والاسم والرمز الأساسي لفروع **نفس المؤسسة** (لغرض اختيار وجهة التحويل فقط) أو عبر View/RPC محدود الأعمدة، مع عزل كافة الجداول التشغيلية الأخرى (`sales`, `inventory`, `cash`, `purchases`) صراحةً بالفرع.
  3. في RLS لجدول `stock_transfers`: السماح بالوصول إذا كان للمستخدم صلاحية على `source_branch_id` **أو** `destination_branch_id` (مع حصر تنفيذ `dispatch` في المصدر و`receive` في الوجهة).

### [P0-4] عدم اكتمال نموذج أمان `RLS` وتعارض تدفق `Gateway --> RLS --> RPC` مع `SECURITY DEFINER`
- **الموقع:** `02-system-architecture.md` (السطر 60، 96)، `03-database-erd-and-schema.md` (السطور 19-22، 217-226)، `04-rbac-matrix.md` (السطور 58-67).
- **المشكلة:**
  1. المخطط في `02-system-architecture.md` يصور `Gateway --> RLS --> RPC --> Tables`؛ وهذا غير دقيق في PostgreSQL: إذا كانت دالة `rpc_*` معرفة بـ `SECURITY DEFINER` فهي **تتجاوز RLS تماماً**، وإذا كانت `SECURITY INVOKER` فسيمنعها RLS من الكتابة في الجداول المحمية مثل `inventory_balances` أو `sales` (المقيدة ضد التعديل المباشر)!
  2. لا توجد مصفوفة سياسات `RLS` صريحة لكل من الجداول الـ 39 (خاصة `Supabase Storage` لمرفقات الفواتير والمصروفات، و`sync_operations`، و`audit_logs`، و`approvals`).
- **الحل المقترح:**
  - توثيق سياسات RLS لكل جدول (`SELECT / INSERT / UPDATE / DELETE`).
  - تعريف كافة الدوال التشغيلية الحرجة `rpc_*` في مخطط محكم (`public` مع `SECURITY DEFINER SET search_path = ''` أو في `api` schema) بحيث تبدأ **إلزامياً** بالتحقق من `(select auth.uid())`، وعضوية المؤسسة والفرع، والصلاحية المطلوبة من `role_permissions`، وحالة الفرع/الجهاز النشطة، مع `REVOKE EXECUTE FROM PUBLIC, anon` و`GRANT EXECUTE TO authenticated`.
  - إضافة سياسات `Storage` صريحة (`bucket: attachments`) مقيدة بمسار `<organization_id>/<branch_id>/...` مع دعم `INSERT + SELECT + UPDATE` حسب الحاجة.

### [P0-5] خلل معادلة `Expected Cash` عند الدفع المختلط أو التحويل البنكي أو الآجل
- **الموقع:** `01-srs.md` (السطور 77، 115)، `03-database-erd-and-schema.md` (السطر 182).
- **المشكلة:** جدول `sales` يدعم `payment_method IN ('cash','bank_transfer','credit','mixed')` ويحوي فقط `amount_received` و`change_amount` و`remaining_amount`. لا يوجد تفصيل لمقدار **النقد الكاش الفعلي** مقابل **التحويل البنكي (بنكك)**. عند اختيار `mixed`، لا يمكن للنظام معرفة الجزء الذي يدخل فعلياً في درج الصندوق لحساب `Expected Cash`.
- **الحل المقترح:** إضافة عمودين صريحين في جدول `sales`: `cash_received_amount numeric(14,2)` و`bank_transfer_amount numeric(14,2)` (أو جدول `sale_payments`) مع قيد `CHECK`:
  `(cash_received_amount - change_amount) + bank_transfer_amount + remaining_amount = total_amount`، وإدراج قيد `cash_transactions` بقيمة صافي الكاش المستلم `(cash_received_amount - change_amount)` فقط!

### [P0-6] ثغرة إغلاق الوردية وفتح وردية جديدة أثناء انقطاع الإنترنت (`Offline Shift Chaining`)
- **الموقع:** `03-database-erd-and-schema.md` (السطر 180)، `05-offline-sync-design.md` (السطور 96-97، 124).
- **المشكلة:**
  1. إذا أغلق البنكجي الوردية #1 Offline ثم فتح الوردية #2 Offline على نفس الجهاز قبل عودة الإنترنت، فإن قيد `UNIQUE (branch_id, cashier_id) WHERE status = 'open'` على الخادم سيرفض `SHIFT_OPEN` للوردية #2 إذا فشل أو تعارض `SHIFT_CLOSE` للوردية #1 (مثلاً بسبب مصروف أو سحب سجله المدير Online أثناء الانقطاع).
  2. إغلاق الوردية بتغيير `status` إلى `'pending_approval'` يبقى عرضة لقيد `WHERE status = 'open'` (جيد)، لكن إذا علقت `SHIFT_CLOSE` في `sync_conflicts` فستتعطل كل مبيعات الوردية #2 التالية!
- **الحل المقترح:**
  - عند إغلاق الوردية Offline (`SHIFT_CLOSE`)، يتم إغلاقها على الخادم بصيغة `pending_approval` دائماً (لا يُسمح أن يعتمد البنكجي إغلاق نفسه)، مع تسجيل الفرق بين `client_expected_cash` و`server_expected_cash` (إن وجدت حركات Online من المدير) كـ `approval` من نوع `cash_variance` بدلاً من رفض الإغلاق وإسقاط الوردية التالية!
  - السماح بربط الوردية #2 في `local_cash_sessions` بترتيب تسلسلي مع الوردية #1، وعند وصول `SHIFT_CLOSE #1` يتم فك قفل الوردية #1 (`status = 'pending_approval'`) فوراً لتمكين `SHIFT_OPEN #2`.

### [P0-7] منطق تعارض السعر (`price_mismatch`) يولّد تعارضات وهمية أثناء الانقطاع الطويل
- **الموقع:** `05-offline-sync-design.md` (السطر 108).
- **المشكلة:** تنص الوثيقة على أن السعر يُقبل فقط إذا كان `effective_from <= local_created_at` وكان سارياً؛ لكن بمجرد أن يرفع المالك السعر من 150 إلى 200 ج.س الساعة 09:00 صباحاً (`effective_to` للسعر القديم تصبح 09:00)، فإن جميع المبيعات المشروعة على جهاز منقطع بين 09:00 و12:00 بسعر 150 ستُعتبر "غير سارية" وتُحوَّل إلى `sync_conflicts`!
- **الحل المقترح:** قاعدة التحقق الصحيحة للسعر في `rpc_sync_offline_batch`:
  1. التحقق أن `product_price_id` حقيقي ويتبع لنفس المؤسسة/الفرع، وأن `unit_price` يطابق تماماً السجل في `product_prices`.
  2. قبول البيع بالسعر التاريخي **تلقائياً** إذا كان السعر سارياً في آخر وقت مزامنة معروف للجهاز (`price.effective_from <= GREATEST(device.last_sync_at, local_created_at)` ولم يسبق للجهاز تنزيل السعر الجديد `price_new.created_at > device.last_sync_at`) — مع تسجيل **تنبيه معلوماتي للمالك** دون تعطيل المبيعات.
  3. عزل العملية في `sync_conflicts` **فقط** إذا كان الجهاز قد زامن بالفعل بعد تفعيل السعر الجديد ومع ذلك أرسل السعر القديم، أو عند وجود تلاعب واضح بساعة الجهاز (`local_created_at` أقدم من `device.last_sync_at` أو متقدم على الخادم بأكثر من الحد المسموح).

---

## 2. المشكلات العالية (P1 — High Priority)

1. **[P1-1] غياب جدول سداد مستحقات الموردين (`supplier_payments`):**
   - `03-database-erd-and-schema.md` (السطور 156-160) يدعم الشراء الآجل والجزئي ويزيد `suppliers.outstanding_balance`، ولكن `remaining_amount` في `purchases` عمود محسوب (`GENERATED ALWAYS AS (total_amount - paid_amount)`) ولا يوجد جدول `supplier_payments` لتسجيل سداد الديون لاحقاً من الصندوق أو البنك!
   - **الحل:** إضافة جدول `supplier_payments` (و`supplier_payment_allocations` إذا لزم) وتحديث `rpc_record_supplier_payment` لتسجيل `cash_transactions` وإنقاص `suppliers.outstanding_balance` دون المساس بإجمالي الفاتورة الأصلية.

2. **[P1-2] خطر الازدواجية المحاسبية بين `expenses` (فئة الأجور) و`employee_payments`:**
   - `03-database-erd-and-schema.md` (السطور 192-198): فئة الأجور موجودة في `expense_categories` و`expenses`، وهناك أيضاً جدول `employee_payments` مرتبط بـ `cash_session_id` دون `payment_source` أو `status` أو ربط بـ `expenses`.
   - **الحل:** إما اعتبار `employee_payments` مصدراً ينشئ تلقائياً قيد `expenses` تحت فئة الأجور (ومنع الإدخال اليدوي المباشر لفئة الأجور النظامية)، وإضافة `payment_source` و`status` و`idempotency_key` إلى `employee_payments`.

3. **[P1-3] وحدة القياس `'sack'` في `raw_materials.base_unit` وغياب جدول تحويل الوحدات:**
   - `03-database-erd-and-schema.md` (السطور 139، 147، 168): السماح بـ `base_unit = 'sack'` يناقض قاعدة عدم افتراض وزن الجوال؛ كما أن `inventory_movements` لا يميز بوضوح بين `input_qty` و`base_qty_converted`، و`recipe_items.unit` بلا قيد `CHECK` أو قاعدة تحويل موثقة إلى `base_unit`.
   - **الحل:** حظر `'sack'` كوحدة تخزين أساسية (`base_unit IN ('kg','g','liter','piece')`) وقصر `'sack'` على وحدات الشراء والتحويل مع إلزام `actual_weight_kg`؛ وإضافة عمودَي `input_qty` و`input_unit` إلى `inventory_movements` مع جعل `quantity` دائماً بوحدة المخزون الأساسية (`base_unit`).

4. **[P1-4] عدم تغطية معالجة العجز/الفارق في التحويل بين الفروع مالياً ومخزنياً:**
   - `03-database-erd-and-schema.md` (السطر 152، 223): `stock_transfer_items` يفتقر لعمود `unit`، وعند `partially_received` يفتح `approval` فقط دون تحديد الأثر المحاسبي لقيمة الكمية المفقودة (`discrepancy_qty * unit_cost`).
   - **الحل:** إضافة `unit` و`discrepancy_status` في `stock_transfer_items`، وربط اعتماد فرق التحويل بتسجيل حركة `waste_out` / `transfer_loss` وقيد تكلفة فاقد نقل في تقرير الهالك والأرباح، وإظهار `In-Transit Inventory Value` كبند مستقل في لوحة المالك.

5. **[P1-5] غياب التحقق من تساوي رؤوس المبيعات مع بنودها، وغياب تفرد رقم الفاتورة والوردية:**
   - `03-database-erd-and-schema.md` (السطور 179-184): لا يوجد `UNIQUE (branch_id, sale_number)` في `sales`، ولا `UNIQUE (branch_id, session_number)` في `cash_sessions`، ولا تحقق ذري يضمن `sales.total_quantity = SUM(sale_items.quantity)` و`sales.total_amount = SUM(sale_items.line_total)`.
   - **الحل:** إضافة قيود `UNIQUE` المركبة، وتوليد `sale_number` و`session_number` بصيغة تتضمن رمز الجهاز القصير (`device_code`) والتسلسل المحلي لمنع التصادم، مع تحقق صريح داخل `rpc_sync_offline_batch` و`rpc_create_sale`.

6. **[P1-6] غياب تصميم آلية المصادقة أثناء انقطاع الإنترنت وتجديد التوكن بعد الانقطاع:**
   - `02-system-architecture.md` و`05-offline-sync-design.md` (السطر 21): لم يُحدد كيف يسجل البنكجي دخوله أو يفتح شاشة POS بعد إغلاق المتصفح أو انتهاء صلاحية JWT (ساعة واحدة افتراضياً في Supabase) أثناء انقطاع الإنترنت، ولا كيف يتعامل `Sync Engine` مع انتهاء `refresh_token` عند عودة الاتصال.
   - **الحل:** تصميم آلية **Offline Unlock PIN** (يُضبط لكل مستخدم على الجهاز المهيأ ويُخزن بصيغة Salted Hash / WebCrypto مشتق محلياً مع صلاحية زمنية `offline_max_hours` من `organization_settings`)، وتعامل `Sync Engine` مع خطأ `401` بإظهار تنبيه إعادة مصادقة دون مسح الـ `outbox_queue`.

7. **[P1-7] نقص تصميم مسار إنشاء حسابات المستخدمين (`Auth Admin Provisioning`) بدون تسريب `service_role`:**
   - `01-srs.md` (Part 17 خطوة 4 و5) و`02-system-architecture.md` (السطر 96): إنشاء المالك لحسابات المدراء والبنكجية يتطلب صلاحية `supabase.auth.admin.createUser` التي تحتاج `service_role` ولا يمكن تنفيذها من المتصفح أو PL/pgSQL العادي.
   - **الحل:** تصميم **Supabase Edge Function** مخصصة (`admin-create-user`) تتحقق من JWT المالك ودوره `organization_owner`، وتستخدم `SUPABASE_SERVICE_ROLE_KEY` داخل بيئة الخادم المعزولة فقط مع تسجيل `audit_logs`.

8. **[P1-8] التحقق من التلاعب بحمولة `Offline Sync` وقفل `Syncing` العالق وتقسيم الدفعات:**
   - `05-offline-sync-design.md` (السطور 84، 93): لا يوجد تعافٍ تلقائي لحالة `Syncing` إذا انقطعت الكهرباء أثناء الإرسال، ولا آلية قفل بين التبويبات (`Web Locks API` / `BroadcastChannel`)، ولا تقسيم للدفعات (`Batch Chunking`: مثل 25–50 عملية لكل طلب)، ولا توثيق لفحص تطابق `user_id` و`unit_price` و`line_total` داخل `rpc_sync_offline_batch`.
   - **الحل:** إضافة هذه الضوابط صراحةً في `05-offline-sync-design.md` و`03-database-erd-and-schema.md`.

9. **[P1-9] رفض التسليم النقدي (`cash_handovers.status = 'rejected'`) والمصروفات المرفوضة (`expenses.status = 'rejected'`):**
   - `03-database-erd-and-schema.md` (السطور 188، 194): عند تسجيل `cash_handover` أو `expense` من صندوق الوردية، إذا رفضه المدير لاحقاً، فكيف يُعكس أثره في `cash_transactions` و`expected_cash`؟
   - **الحل:** توحيد قاعدة دفتر الصندوق: إما عدم احتساب التسليم المخفض للصندوق أو المصروف إلا عند عدم الرفض مع توليد قيد عكسي (`reversal`) في `cash_transactions` فور الرفض داخل دالة `rpc_reject_cash_event`.

10. **[P1-10] غياب تعريف نبضة اتصال الفرع (`Heartbeat`) ودعم الطباعة الحرارية العربية وتصدير PDF RTL:**
    - `01-srs.md` (السطر 58) يعتمد على `last_seen_at` لاكتشاف الفروع غير المتصلة دون تحديد دورية النبضة أو عتبة الانقطاع في `organization_settings`، كما أن تصدير PDF RTL والطباعة الحرارية باللغة العربية يحتاجان حلاً تقنياً محدداً (تضمين خط عربي + تشكيل/HTML-to-PDF أو تحويل الإيصال لـ Raster Bitmap لطابعات Bluetooth ESC/POS).

---

## 3. المشكلات المتوسطة (P2 — Medium Priority)

1. **[P2-1] غياب قيد منع تداخل فترات الأسعار في `product_prices`:** يجب إضافة قيد `EXCLUDE USING gist` (مع امتداد `btree_gist`) أو Trigger يمنع وجود سعرين نشطين متداخلين زمنياً لنفس المنتج والفرع.
2. **[P2-2] غياب قيد سلامة الرصيد في `inventory_balances`:** إضافة `CHECK (current_qty = opening_qty + in_qty - out_qty)` وتوضيح معادلة إعادة حساب `avg_unit_cost` عند `purchase_in` و`transfer_in` و`adjustment_in`.
3. **[P2-3] غياب ربط التسويات الجردية/الآجل للعملاء (`credit_sales` settlement):** إذا فُعل `allow_credit_sales` في فرع، لا توجد آلية موثقة لتسديد مبيعات الآجل (`remaining_amount > 0`) وربطها بمقبوضات الوردية وتقارير الذمم.
4. **[P2-4] غياب عمود `unit` وقيد القيم في `recipe_items`:** في `03-database-erd-and-schema.md` (السطر 168) عمود `unit text NOT NULL` بلا قيد `CHECK`، بينما `purchase_items.unit` مقيدة.
5. **[P2-5] عدم وجود مخطط/تعريف Views التقارير الـ 15 وتوقيت القطع اليومي (`Africa/Khartoum`):** يجب توثيق مصدر كل تقرير من التقارير الـ 15 وهل يعتمد على `local_created_at` أم `server_received_at` بتوقيت الخرطوم، وكيف يستبعد الفواتير الملغاة (`is_voided = true`) والمشتريات/الدفعات الملغاة (`cancelled`).
6. **[P2-6] إحصائيات `sync_operations` وإعادة المحاولة للعمليات الفاشلة من جهة الخادم vs العميل:** في `03-database-erd-and-schema.md` (السطر 205) `sync_operations.status` يشمل `'failed'`؛ بينما إذا فشل الاتصال بالشبكة فالخادم لا يستلم الطلب أصلاً، وإن فشل منطقياً في الخادم فيجب التفريق الواضح بين الفشل المؤقت (`transient`) ورفض القواعد (`sync_conflicts`).
7. **[P2-7] مسار تعديل السعر (`approvals`) غير مربوط صراحةً بتفعيل `product_prices`:** `organization_settings` يحوي `require_approval_for_price_change` و`approvals` يحوي `price_change`، لكن لا يوجد جدول أو حالة `pending_approval` في `product_prices` لربط مسار الاعتماد بتفعيل السعر الجديد.

---

## 4. التحسينات المقترحة (P3 — Nice-to-Have / Scalability)

1. **إضافة `device_code` قصير لكل جهاز** (مثل `D01`) في جدول `devices` لتوليد أرقام إيصالات مقروءة وقصيرة ومضمونة التفرد.
2. **فهارس تغطية (`Covering Indexes`) وفهارس تقارير:** مثل `INDEX idx_sales_org_date_synced ON sales (organization_id, branch_id, local_created_at DESC) INCLUDE (total_quantity, total_amount) WHERE NOT is_voided`.
3. **إضافة `offline_backup_export` في شاشة المزامنة:** السماح لمدير الفرع بتصدير حزمة `outbox_queue` المشفرة كملف JSON احتياطي عند تعطل الجهاز أو قبل استبداله.
4. **تقسيم الجداول (`Table Partitioning`) مستقبلاً:** تجهيز خطة أرشفة/تقسيم سنوي أو شهري لـ `sales` و`audit_logs` و`inventory_movements` عند نمو المؤسسات.
5. **توضيح شاشة `Offline Sync` عند تعدد البنود:** إضافة مؤشر مساحة التخزين المتاحة (`navigator.storage.estimate()`) وتحذير عند انخفاض المساحة.

---

## 5. التناقضات المرصودة بين الوثائق

| # | الوثائق المتعارضة | تفاصيل التناقض |
|---|---|---|
| **C-1** | `06-workflows-and-wireframes.md` (سطر 107، 125) مقابل `05-offline-sync-design.md` (سطر 100) | لوحة المالك المركزية في Wireframe تعرض `+ [معلق محلي: 45,000 ج.س]` ومبيعات فرع بحري غير المتصل! بينما عند انقطاع الفرع، هذه المبيعات ما زالت داخل `IndexedDB` على جهاز الفرع ولا يمكن للوحة المركزية معرفتها قبل المزامنة (ما يمكنها عرضه مركزياً هو فقط: المؤكد المتزامن + التعارضات الواصلة `sync_conflicts` + تنبيه بأن الفرع غير متصل). |
| **C-2** | `03-database-erd-and-schema.md` (سطر 34 في ERD) مقابل `03-database-erd-and-schema.md` (سطر 119 في Schema) | مخطط ERD يربط `organizations ||--o{ roles : "defines_or_uses"` بينما جدول `roles` في المخطط التفصيلي لا يحتوي على `organization_id`. |
| **C-3** | `03-database-erd-and-schema.md` (سطر 99) مقابل الترقيم الفعلي في نفس الملف و`07-roadmap` (سطر 12) | العنوان في `03-database-erd-and-schema.md` يذكر `(38 جدولاً)` بينما الترقيم الفعلي يصل إلى `39` جدولاً و`07-roadmap` يذكر `39 جدولاً`. |
| **C-4** | `02-system-architecture.md` (سطر 60) مقابل قواعد PostgreSQL و`04-rbac-matrix.md` | المخطط يعرض `Gateway --> RLS --> RPC --> Tables`، بينما في الواقع الدوال الذرية `SECURITY DEFINER` تتجاوز `RLS` وتنفذ الفحص داخلياً (والعكس إذا كانت `SECURITY INVOKER` فلن تستطيع تجاوز منع الكتابة المباشر في `RLS`). |
| **C-5** | `01-srs.md` (سطر 74، 77) مقابل `03-database-erd-and-schema.md` (سطر 182) | `01-srs.md` يستخدم اسم العمود `user_id` وطريقة الدفع `bankak_transfer`، بينما `03-database-erd-and-schema.md` يستخدم `cashier_id` و`bank_transfer`. |
| **C-6** | `05-offline-sync-design.md` (سطر 124) مقابل `06-workflows-and-wireframes.md` (سطر 192) و`03-database-erd-and-schema.md` (سطر 180) | السماح بتقديم إغلاق الوردية Offline مع عجز يتطلب اعتماداً مركزياً دون حل أثر ذلك على فتح الوردية التالية Offline وقيد `UNIQUE (branch_id, cashier_id) WHERE status = 'open'`. |

---

## 6. الملفات التي تحتاج إلى تعديل قبل بدء Phase 2

| الملف | التعديلات المطلوبة |
|---|---|
| `01-srs.md` | إضافة متطلب مخزون الخبز الجاهز والهالك بعد الإنتاج، توضيح `supplier_payments` وسداد الآجل، توحيد مسميات `cashier_id` و`bank_transfer`، وتحديد معادلة `Net Profit` ونبضة الاتصال `Heartbeat`. |
| `02-system-architecture.md` | تصحيح تدفق `RPC / RLS` (`SECURITY DEFINER` + فحوصات الصلاحية الداخلية)، إضافة **Edge Function** لإنشاء المستخدمين (`Auth Admin`)، وتفصيل حل الطباعة الحرارية العربية وتصدير PDF RTL. |
| `03-database-erd-and-schema.md` | تصحيح عدد الجداول، إزالة ربط `organizations -> roles` من ERD أو حسمه، إضافة `product_inventory_balances` و`product_inventory_movements` و`bakery_memberships` و`supplier_payments`، إضافة **Composite FKs**، حقول `cash_received_amount` و`bank_transfer_amount` في `sales`، قصر `base_unit` على غير `'sack'`، إضافة `UNIQUE` على `sale_number`/`session_number`، ومنع تداخل `product_prices`. |
| `04-rbac-matrix.md` | معالجة نطاق `bakery_manager` عبر `bakery_memberships`، توضيح RLS لرؤية فروع المؤسسة في التحويلات، وتوثيق جدول سياسات `RLS` لجميع الجداول ومخازن `Storage`. |
| `05-offline-sync-design.md` | إضافة آلية `Offline PIN Unlock` وانتهاء صلاحية JWT، تعافي حالة `Syncing` و`Web Locks` وتقسيم الدفعات، تعديل قاعدة `price_mismatch` وفق `device.last_sync_at`، وحل تسلسل `SHIFT_CLOSE` ← `SHIFT_OPEN #2` Offline، وتوضيح التحقق الخادمي من حمولة المزامنة. |
| `06-workflows-and-wireframes.md` | تصحيح لوحة المالك المركزية لإزالة "المعلق المحلي" المجهول من الأجهزة المنقطعة واستبداله بـ "فروع غير متصلة + تعارضات مزامنة"، وتحديث نموذج POS للدفع المختلط/البنكي وإغلاق الوردية Offline. |
| `07-roadmap-and-risk-register.md` | تحديث عدد الجداول النهائي بعد الإضافات، إدراج التحقق من بنود المراجعة في بوابات الخروج (`Exit Gates`)، وإضافة مخاطر انتهاء التوكن Offline وازدواجية الأجور. |

---

## 7. قائمة اختبارات القبول الإلزامية قبل اعتماد Phase 2 وPhase 7 (Acceptance & Verification Checklist)

1. **اختبار العزل متعدد المستأجرين (`RLS & Composite FK`):** محاولة قراءة أو إدراج أو ربط `branch_id` أو `supplier_id` أو `cash_session_id` من مؤسسة أو فرع غير مصرح به عبر PostgREST وRPC مباشرة — يجب أن يُرفض بـ `403/42501` أو فشل القيد المركب.
2. **اختبار صلاحيات مدير المخبز (`Bakery Manager Scope`):** إنشاء فرع جديد تحت مخبز مديره معين مسبقاً والتحقق من وصوله التلقائي للفرع الجديد دون الوصول لمخبز آخر.
3. **اختبار دورة المخزون الكاملة (`Raw -> Production -> Finished Bread -> Sale -> Waste`):** شراء 20 جوال دقيق بأوزان فعلية مختلفة (مثلاً 48 كجم و50 كجم)، ترحيل إنتاج 1000 رغيفة مع 20 تالفاً، بيع 900 رغيفة، إتلاف 30 رغيفة بائتة، والتحقق من تساوي رصيد الدقيق ورصيد الخبز المتبقي (50 رغيفة) وصحة `COGS` مقابل `Production Cost`.
4. **اختبار التحويل بين الفروع مع العجز (`Transfer Partial Receipt`):** إرسال 500 كجم من فرع 1 إلى فرع 2، استلام 480 كجم، التحقق من بقاء 20 كجم كفاقد موثق لا يُضاف لفرع 2 ويُعالج مالياً عبر اعتماد المدير.
5. **اختبار الدفع المختلط وسداد المورد (`Mixed Payment & AP`):** بيع فاتورة بدفع مختلط (كاش + تحويل بنكي) والتحقق من زيادة `Expected Cash` بجزء الكاش فقط؛ وشراء فاتورة آجلة ثم سدادها لاحقاً عبر `supplier_payments` والتحقق من تحديث `suppliers.outstanding_balance` و`cash_transactions`.
6. **اختبار المزامنة والانقطاع المتكرر (`Offline Stress & Idempotency`):**
   - فتح وردية #1 Offline، بيع 3000 رغيفة، إغلاق وردية #1 Offline، ثم فتح وردية #2 Offline والبيع فيها.
   - تغيير السعر مركزياً أثناء انقطاع الجهاز والتحقق من قبول المبيعات السابقة للمزامنة بالسعر التاريخي دون تعارضات وهمية.
   - تكرار إرسال نفس حزمة المزامنة 3 مرات، وقطع الشبكة في منتصف الرفع، وإغلاق المتصفح أثناء حالة `Syncing` — والتحقق من عدم تكرار أي بيع أو قيد صندوق أو خصم مخزون.
7. **اختبار التلاعب الزمني والحمولة (`Tampering Test`):** محاولة إرسال حمولة `rpc_sync_offline_batch` بسعر معدل يدوياً (`unit_price = 1`) أو `line_total` لا يساوي `quantity × unit_price` أو بـ `user_id` مزور — يجب أن يرفضها الخادم أو يعزلها في `sync_conflicts`.
8. **اختبار الأجور والمصروفات:** تسجيل راتب موظف في `employee_payments` والتحقق من عدم ازدواجيته في P&L أو خصم الصندوق.
9. **اختبار فصل البيانات المتزامنة عن غير المتزامنة:** التحقق أن التقارير المركزية تعرض المؤكد فقط وتُظهر بوضوح الفروع المنقطعة وآخر وقت اتصال، بينما يعرض الجهاز المحلي عملياته المعلقة بوسم مستقل.
10. **اختبار استعادة النسخ الاحتياطي وتدقيق `supabase db advisors`:** اجتياز مستشاري الأمان والأداء في Supabase دون أي تحذيرات حرجة وتنفيذ تمرين استعادة قاعدة البيانات بنجاح.
