# تصميم العمل دون إنترنت والمزامنة (Offline-First & Sync Design) — BakeManager V2.0 (مراجعة 1.1)

---

## 1. فلسفة التصميم (Offline-First PWA Architecture)

صُمم **BakeManager** بحيث تعمل شاشة البيع والوردية بصورة مستقلة ومستمرة أثناء انقطاع الإنترنت بعد تهيئة الجهاز (`Device Provisioning`)، مع الحفاظ التام على سلامة الدفاتر المركزية ومنع التكرار أو فقدان البيانات أو تعطل الورديات المتعاقبة.

### الطبقات المحلية على جهاز العميل:
1. **Service Worker (Workbox):** يخزن ملفات التطبيق الثابتة (`HTML`, `JS`, `CSS`, `RTL Arabic Fonts`, `Icons`) استراتيجياً لفتح التطبيق بدون إنترنت، ويستمع لحدث `sync` (Background Sync API) في المتصفحات الداعمة.
2. **IndexedDB (`bakemanager_local_db`):** محمية بطلب التخزين الدائم `navigator.storage.persist()` لمنع الإخلاء التلقائي من المتصفح، ومُحظّر استخدامها في التصفح الخفي (`Incognito`).
3. **Sync Engine:** محرك مزامنة محمي بقفل التبويبات (`navigator.locks.request('bakemanager_sync_lock')`) لمنع تشغيل أكثر من عامل مزامنة متزامن على نفس الجهاز، ويتعافى آلياً من أي توقف مفاجئ.

---

## 2. هيكل المخازن في IndexedDB (`bakemanager_local_db`)

| المخزن (`Object Store`) | المحتوى والغرض | المفتاح الأساسي |
|---|---|---|
| `bootstrap_meta` | `device_id`, `device_code`, `device_fingerprint`, `organization_id`, `branch_id`, `last_bootstrap_at`, `last_sync_at`, `last_local_seq` | `key` |
| `auth_context` | ملف المستخدم، الدور، الصلاحيات، `offline_pin_hash` (مشتق عبر WebCrypto PBKDF2 + Salt)، و`offline_expires_at` (`offline_max_hours`) | `user_id` |
| `reference_cache` | بيانات الفرع، `branch_settings`، المنتج (العيش البلدي)، جدول الأسعار (`product_prices` مع `version`, `effective_from`, `effective_to`) | `entity_key` |
| `local_cash_sessions` | الورديات المفتوحة والمغلقة محلياً (`open`, `pending_approval`) والأرصدة المتوقعة المحلية | `id` (UUIDv7) |
| `local_sales` | عمليات البيع المنشأة محلياً (للعرض الفوري، الطباعة، وتقارير البنكجي المحلية) | `id` (UUIDv7) |
| `local_cash_events` | المقبوضات النقدية للآجل (`customer_credit_receipts`) والتسليمات (`cash_handovers`) المنشأة محلياً | `id` (UUIDv7) |
| `outbox_queue` | طابور المزامنة المرتب زمنياً وتسلسلياً، ويمثل سجل الإرسال الإلزامي | `operation_uuid` |
| `sync_history_log` | سجل نتائج المزامنة والأخطاء والتعارضات | `id` |

---

## 3. المصادقة المحلية Offline وإدارة انتهاء صلاحية JWT (حل P1-6)

1. **أثناء التهيئة المتصلة (Online Provisioning):**
   - يسجل المدير/المالك دخول الجهاز ويربطه بالفرع (`devices`).
   - يضبط البنكجي المصرح له رمزاً محلياً (`Offline Unlock PIN` من 6 أرقام). يُشتق منه Hash مملّح بـ `WebCrypto PBKDF2` ويُخزن في `auth_context` مع مدة صلاحية قصوى (`organization_settings.offline_max_hours`، الافتراضي 72 ساعة).
2. **أثناء انقطاع الإنترنت (حتى بعد إغلاق المتصفح أو انتهاء JWT):**
   - إذا انتهى `access_token` (ساعة واحدة في Supabase) ولا يوجد إنترنت، يفتح البنكجي شاشة البيع عبر إدخال `Offline PIN` (بحد أقصى 5 محاولات خاطئة ثم قفل مؤقت).
   - تبقى العمليات موقعة بمحليتها (`cashier_id`, `device_id`) ومصنفة بوضوح كعمليات محلية حتى عودة الاتصال.
3. **عند عودة الاتصال بالإنترنت:**
   - يستدعي `Sync Engine` دالة `supabase.auth.refreshSession()` قبل رفع الطابور.
   - إذا استجاب الخادم بـ `401 Unauthorized` (انتهاء `refresh_token` أو إبطال الجلسة)، يتوقف الرفع مؤقتاً بحالة `auth_required` **دون مسح أي سجل من `outbox_queue`** ويُطلب من البنكجي إدخال كلمة مروره لتجديد الجلسة ثم تُستكمل المزامنة فوراً.

---

## 4. سجل العملية المحلية وطابور الإرسال (Local Outbox Record)

```json
{
  "operation_uuid": "0193f1a2-7c40-7b12-9e11-4a8c9012b301",
  "device_id": "dev-uuid",
  "organization_id": "org-uuid",
  "bakery_id": "bakery-uuid",
  "branch_id": "branch-uuid",
  "user_id": "cashier-uuid",
  "local_seq": 1042,
  "operation_type": "SALE_CREATE",
  "entity_type": "sales",
  "entity_id": "0193f1a2-7c40-7b12-9e11-4a8c9012b301",
  "depends_on_uuid": "shift-open-uuid",
  "local_timestamp": "2026-12-14T10:15:30+02:00",
  "created_at": "2026-12-14T08:15:30Z",
  "payload": {
    "cash_session_id": "shift-open-uuid",
    "sale_number": "B1F1-D01-00042",
    "product_id": "prod-bread-uuid",
    "product_price_id": "price-v3-uuid",
    "quantity": 100,
    "unit_price": 150.00,
    "total_amount": 15000.00,
    "cash_received_amount": 10000.00,
    "bank_transfer_amount": 5000.00,
    "change_amount": 0.00,
    "remaining_amount": 0.00,
    "payment_method": "mixed"
  },
  "sync_status": "Pending",
  "retry_count": 0,
  "last_error": null
}
```

### حالات المزامنة الخمس المعتمدة والتعافي من الأعطال (حل P1-8):
1. **`Pending`:** محفوظة محلياً وتنتظر الإرسال.
2. **`Syncing`:** قيد الإرسال حالياً. **قاعدة التعافي:** عند بدء تشغيل التطبيق أو فك قفل التبويب، يقوم `Sync Engine` بمسح أي سجلات بقيت على حالة `Syncing` لأكثر من 60 ثانية (بسبب إغلاق المتصفح أو انقطاع الكهرباء) ويعيدها إلى `Pending` تلقائياً.
3. **`Synced`:** تم تأكيد حفظها في PostgreSQL وإدراجها في `sync_operations`.
4. **`Failed`:** فشل شبكة أو Timeout أو 5xx؛ تُعاد المحاولة آلياً بـ Exponential Backoff (`5s, 15s, 45s, 2m, 5m`).
5. **`Conflict`:** عُزلت في `sync_conflicts` على الخادم لمخالفة قاعدة زمنية أو أمنية؛ ولا تُعاد محاولتها تلقائياً.

---

## 5. قواعد المزامنة، تقسيم الدفعات، والتحقق الخادمي

1. **تقسيم الدفعات (`Batch Chunking`):** يرسل `Sync Engine` الطابور في حزم صغيرة (25 إلى 50 عملية لكل استدعاء لـ `rpc_sync_offline_batch`) لتفادي تجاوز مهلة HTTP أو حجم الطلب عند تكدس مئات الفواتير، مع استرجاع مصفوفة نتائج لكل `operation_uuid` على حدة.
2. **Idempotency المطلق:** تفحص `rpc_sync_offline_batch` وجود `operation_uuid` في `sync_operations`؛ فإذا وُجدت تُرجع `already_synced` دون تكرار أي أثر مالي أو مخزني.
3. **الترتيب السببي (`local_seq` + `depends_on_uuid`):**
   `SHIFT_OPEN` ← (`SALE_CREATE` / `CREDIT_RECEIPT` / `CASH_HANDOVER`) ← `SHIFT_CLOSE` ← `SHIFT_OPEN #2`.
4. **التحقق الخادمي من التلاعب (`Server-Side Tamper Validation`):**
   - التحقق أن `auth.uid()` يطابق المستخدم أو أن الجلسة مصرح لها، وأن `device_id` نشط ويتبع `branch_id`.
   - التحقق في الخادم من أن `unit_price` يطابق فعلياً جدول `product_prices` للمعرف `product_price_id`، وأن `line_total = quantity * unit_price`، وأن `(cash_received_amount - change_amount) + bank_transfer_amount + remaining_amount = total_amount`. أي تلاعب يُعزل فوراً في `sync_conflicts` بنوع `tampered_payload`.
5. **التمييز البصري والنسخ الطارئ:** تعرض شاشة الجهاز المحلي الوسم `محلي — بانتظار المزامنة` على العمليات غير المتزامنة، وتتيح للمدير تصدير نسخة JSON طارئة للعمليات المعلقة عند تعطل المتصفح.

---

## 6. معالجة تسلسل الورديات Offline وتعارض الأسعار

### 6.1 تسلسل إغلاق وفتح الورديات Offline (`Offline Shift Chaining` — حل P0-6)
- عند تنفيذ `SHIFT_CLOSE` Offline على الوردية #1:
  1. تنتقل الوردية #1 محلياً إلى `pending_approval`، ما يسمح للبنكجي بفتح الوردية #2 (`SHIFT_OPEN #2`) ومواصلة البيع حتى أثناء استمرار الانقطاع.
  2. عند عودة الإنترنت، تنفذ `rpc_sync_offline_batch` عملية `SHIFT_CLOSE #1` بتحويل حالة الوردية #1 إلى `pending_approval` (وليس `open`)؛ وبما أن القيد الفريد `UNIQUE (branch_id, cashier_id) WHERE status = 'open'` محصور بالحالة `open` فقط، يتحرر القفل فوراً وتُقبل `SHIFT_OPEN #2` ومبيعاتها بسلاسة!
  3. إذا كان مدير الفرع قد سجل مصروفاً أو دفعة شراء نقدية Online من صندوق الوردية #1 أثناء انقطاع جهاز البنكجي، تحسب الدالة `server_expected_cash` بدقة وتقارنه بـ `client_expected_cash` وترفع طلب اعتماد تلقائي (`approvals: cash_variance`) دون تعطيل إغلاق الوردية #1 أو مبيعات الوردية #2.

### 6.2 مصفوفة معالجة التعارضات (Conflict Resolution Rules — حل P0-7)

| نوع التعارض | السبب المحتمل | سلوك الخادم التلقائي | المعالجة الإدارية |
|---|---|---|---|
| **تعارض السعر (`price_mismatch`)** | تغيّر السعر مركزياً أثناء انقطاع الجهاز | **القبول التاريخي المشروع:** إذا كان `product_price_id` سارياً عند آخر مزامنة للجهاز (`device.last_sync_at < new_price.created_at`) وضمن نافذة `price_offline_grace_hours`، يُقبل البيع بالسعر التاريخي **دون تعارض** مع تنبيه معلوماتي للمالك. أما إذا كان الجهاز قد زامن بعد تفعيل السعر الجديد وباع بالسعر القديم، أو كانت الساعة متلاعباً بها، يُعزل في `sync_conflicts`. | يراجع المالك السعر والوقت ويقرر اعتماد العملية أو قيد تسوية. |
| **تكرار إغلاق الوردية (`duplicate_shift_close`)** | إغلاق الوردية من جهازين أو بعد اعتمادها | يُرفض الإغلاق الثاني ويُحفظ في `sync_conflicts` دون المساس بالإغلاق الأول. | مراجعة واعتماد المدير/المالك. |
| **تعطل فرع/مستخدم أثناء الانقطاع (`inactive_branch_or_user`)** | إيقاف فرع أو حساب مركزياً أثناء الانقطاع | عزل المعاملات في `sync_conflicts` (`open`) لحين قرار المالك بدلاً من ضياعها. | اعتماد المبيعات الفعلية السابقة للإبلاغ أو رفضها مع التدقيق. |
| **انحراف ساعة الجهاز (`device_clock_skew`)** | فرق ساعة الجهاز > `device_clock_skew_max_minutes` (15 دقيقة) | تثبيت `server_received_at = now()` وعزل العملية إذا أثرت على فترة تسعير أو إغلاق يومية. | ضبط ساعة الجهاز واعتماد المالك. |
| **تلاعب بالحمولة (`tampered_payload`)** | تعديل السعر أو المجموع في المتصفح | رفض القيد المالي وعزله في `sync_conflicts` + تسجيل `audit_logs` أمني. | تدقيق أمني وإداري من المالك. |
