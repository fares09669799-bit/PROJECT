# خارطة طريق التنفيذ وسجل المخاطر (Implementation Roadmap & Risk Register) — BakeManager V2.0 (مراجعة 1.1)

---

## الجزء الأول: خارطة طريق التنفيذ (Phases 2–7)

> **شرط الدخول إلى Phase 2:** مراجعة واعتماد النسخ المصححة (V1.1) من وثائق Phase 1 ونتائج `PHASE-1-FINAL-VALIDATION.md` من صاحب المشروع، وتثبيت بيئة التطوير (`Node.js LTS`، `Git`، ومشروع `Supabase`).

### المرحلة 2 — قاعدة البيانات والأمان الأساسي (Database & RLS)
- **المخرجات:**
  - تهيئة مستودع Git، `README.md`، `.env.example`، ومشروع Supabase (`supabase/migrations/`).
  - إنشاء جميع الجداول (**44 جدولاً**) بالمفاتيح الأجنبية المركبة (`Composite FKs`)، والفهارس، وقيود `CHECK` و`UNIQUE` و`EXCLUDE USING gist` على الأسعار.
  - تطبيق دوال `private` الأمنية وسياسات `RLS` على جميع الجداول الـ 44 ومخزن `Supabase Storage (attachments)`.
  - كتابة الدوال الذرية المحصنة `SECURITY DEFINER` (`rpc_sync_offline_batch`, `rpc_approve_purchase`, `rpc_record_supplier_payment`, `rpc_post_production_batch`, `rpc_dispatch_transfer`, `rpc_receive_transfer`, `rpc_close_cash_session`, `rpc_record_employee_payment`, `rpc_reject_cash_event`, `rpc_device_heartbeat`).
  - تفعيل Triggers منع تعديل الدفاتر وحذف الفروع ذات المعاملات، وإعداد `supabase/seed.sql` للتطوير فقط.
- **بوابة الخروج (Exit Gate):** اجتياز `supabase db advisors` دون أخطاء حرجة، واجتياز اختبارات عزل المؤسسات والفروع (`RLS & Composite FK Isolation Tests`).

### المرحلة 3 — الهوية والصلاحيات وإدارة الهيكل (Auth & Org Management)
- **المخرجات:**
  - تهيئة مشروع React + TypeScript + Vite + Tailwind CSS (`dir="rtl"`).
  - نشر `Edge Function: admin-create-user` (محمية بمفتاح `service_role` الخادمي فقط) لإنشاء حسابات المدراء والبنكجية.
  - شاشات إدارة المؤسسة، المخابز، الفروع، تفويض مدير المخبز (`bakery_memberships`)، نقل الموظفين، وتسعير العيش البلدي مع الموافقات والإصدارات التاريخية.
  - وحدة تسجيل الأجهزة (`Device Provisioning`) وتوليد `device_code` وضبط `Offline PIN`.
- **بوابة الخروج:** اختبار دخول كل دور، التحقق من الوصول التلقائي لمدير المخبز لأي فرع جديد بمخبزه، ومنع أي تجاوز صلاحيات من المتصفح.

### المرحلة 4 — العمليات التشغيلية الأساسية (Core ERP & POS Online)
- **المخرجات:**
  - وحدة الموردين والمشتريات (مع الوزن الفعلي للجوال + مرفقات Storage + سداد الآجل عبر `supplier_payments`).
  - وحدة مخزون المواد الخام ومخزون الخبز الجاهز (`product_inventory_balances`) ودفاتر القيود.
  - وحدة الوصفات (`BOM`) وتحويل الوحدات ودفعات الإنتاج وحساب تكلفة الرغيفة والهالك.
  - وحدة الصندوق والورديات (بفصل الكاش عن التحويل البنكي `bank_transfer`، وتحصيل الآجل `customer_credit_receipts`، وعكس القيود المرفوضة `reversal`).
  - وحدة المصروفات والأجور (`employee_payments` مرتبطة ذرياً بـ `expenses` بلا ازدواجية) وشاشة POS السريعة والطباعة الحرارية العربية (`@media print` + `ESC/POS Raster`).
- **بوابة الخروج:** اجتياز اختبارات الوحدة والتكامل للمعادلات المالية والمخزنية و`COGS` دون ازدواجية أو أخطاء تقريب.

### المرحلة 5 — المعمارية المنقطعة والمزامنة (Offline-First & Sync Engine)
- **المخرجات:**
  - تهيئة `PWA` (`vite-plugin-pwa` + `navigator.storage.persist()`)، و`IndexedDB` (`bakemanager_local_db`)، و`Offline PIN Unlock`.
  - بناء `Sync Engine` بقفل التبويبات (`Web Locks API`)، واستعادة حالات `Syncing` العالقة، وتجديد JWT، وتقسيم الدفعات (25–50 عملية).
  - دعم `Offline Shift Chaining` (إغلاق وردية #1 وفتح #2 Offline)، وقبول الأسعار التاريخية المشروعة حسب `device.last_sync_at`.
  - شاشة مراقبة المزامنة، تصدير النسخ الطارئة للـ Outbox، وواجهة المالك/مدير المخبز لحل `sync_conflicts`.
- **بوابة الخروج:** اجتياز اختبارات الانقطاع الكامل، تكرار المزامنة، انقطاع الاتصال منتصف الرفع، انتهاء JWT أثناء الانقطاع، ومحاولة التلاعب بالأسعار.

### المرحلة 6 — تعدد الفروع والتحويلات والتقارير (Multi-Branch & Reporting)
- **المخرجات:**
  - لوحة المالك المركزية (البيانات المتزامنة المؤكدة فقط + نبضة الاتصال + الفروع المنقطعة + مخزون `In-Transit` + تعارضات المزامنة).
  - مقارنة الفروع المستقلة عبر `Recharts`، ووحدة التحويلات بين الفروع ومعالجة الفروقات (`transfer_loss`).
  - جميع التقارير الخمسة عشر بتوقيت `Africa/Khartoum` (Views `security_invoker = true`) والتصدير إلى **PDF (خطوط عربية RTL مضمنة)** و**Excel**.
- **بوابة الخروج:** مطابقة أرقام التقارير الموحدة لمجموع تقارير الفروع، والتحقق من جودة عرض PDF العربي.

### المرحلة 7 — الاختبار الشامل والأمن والنشر (QA, Security Audit & Deployment)
- **المخرجات:**
  - تنفيذ جميع اختبارات القبول (بما فيها سيناريو Part 17 الـ 20 خطوة + الـ 10 اختبارات الواردة في `PHASE-1-TECHNICAL-AUDIT.md`).
  - تدقيق أمني شامل (RLS، Rate Limiting، `Edge Functions`، منع تعديل القيود المعتمدة).
  - تفعيل النسخ الاحتياطي وتنفيذ اختبار استعادة (`Restore Drill`)، وتوثيق دليل المستخدم العربي، ونشر الإنتاج.
- **بوابة الخروج:** 100% نجاح لجميع الاختبارات دون تجاوز أي اختبار فاشل.

---

## الجزء الثاني: سجل المخاطر المحدّث (Risk Register)

| الرمز | الخطر | الفئة | الاحتمالية | الأثر | خطة التخفيف والمعالجة (Mitigation) |
|---|---|---|:---:|:---:|---|
| **R-01** | تكرار تسجيل المبيعات أو خصم المخزون مرتين عند انقطاع الاتصال أثناء المزامنة | Offline/Sync | عالية | حرج | `operation_uuid` فريد في `sync_operations` + `idempotency_key` + تقسيم دفعات + `Web Locks API` + تعافي `Syncing` العالقة. |
| **R-02** | التلاعب بساعة جهاز البنكجي أو حمولة `IndexedDB` لتمرير سعر منخفض | مالي / أمني | متوسطة | عالٍ | التحقق الخادمي من `product_price_id` و`unit_price` و`line_total` ومعادلة الدفع، ومقارنة `device.last_sync_at` و`server_received_at`، وعزل أي تلاعب في `sync_conflicts`. |
| **R-03** | تسرب بيانات بين المؤسسات أو الفروع أو تجاوز صلاحيات في الدوال | أمني | منخفضة | حرج | تفعيل `RLS` على الجداول الـ 44، `Composite Foreign Keys`، وفحص `auth.uid()` والصلاحية داخل كل دالة `SECURITY DEFINER`، واختبارات RLS آلية. |
| **R-04** | انتهاء صلاحية JWT أو إغلاق المتصفح أثناء الانقطاع الطويل وفقدان `IndexedDB` | تشغيلي | متوسطة | عالٍ | `Offline PIN Unlock` + تجديد الجلسة تلقائياً عند العودة دون حذف الـ Outbox + `navigator.storage.persist()` + تصدير طارئ للـ Outbox. |
| **R-05** | اختلاف أوزان جوالات الدقيق الفعلية عن 50 كجم وغياب تتبع الخبز الجاهز | محاسبي | عالية | عالٍ | حظر `sack` كوحدة تخزين، إلزام `actual_weight_kg`، وتتبع `product_inventory_balances` لحساب `COGS` والهالك البائت بدقة. |
| **R-06** | خلط التحويلات البنكية (بنكك) مع الكاش أو ازدواجية الأجور في المصروفات | محاسبي | متوسطة | عالٍ | فصل `cash_received_amount` عن `bank_transfer_amount` في `sales`، وربط `employee_payments` تلقائياً بـ `expenses` لمنع الإدخال المزدوج. |
| **R-07** | فشل طباعة الإيصال العربي RTL أو تشوه الحروف في PDF المصدر | أجهزة / تقارير | عالية | متوسط | استخدام `@media print` مضبوط وESC/POS **Raster Bitmap** للطابعات الحرارية، وخط عربي مضمن (`Cairo`/`Amiri`) مع `bidi` أو HTML-to-PDF. |
| **R-08** | تعارض إغلاق الوردية Offline مع حركات مدير Online ومنع فتح الوردية التالية | Offline/Sync | متوسطة | عالٍ | تحويل إغلاق الوردية Offline إلى `pending_approval` دائماً لتحرير قيد الوردية المفتوحة، ورفع فرق التوقع في `approvals` دون تعطيل الوردية الجديدة. |
| **R-09** | عدم توفر `Node.js` و`Git` حالياً على بيئة Windows المحلية | بيئة العمل | مؤكدة | متوسط | تثبيت `Node.js LTS` و`Git` وربط `Supabase` كمتطلب إجباري قبل بدء Phase 2. |
