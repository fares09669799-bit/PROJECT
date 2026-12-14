# BakeManager V2.0 — دليل النشر والإنتاج والنسخ الاحتياطي والاستعادة

---

## 1. البنية الإنتاجية (Deployment Architecture)

| المكون | المنصة المستهدفة | ملاحظات الأمان والتشغيل |
|---|---|---|
| **واجهة الويب + PWA** | Vercel (Vite + React Static/SPA Build) | ملف [vercel.json](../vercel.json) يضبط ترويسات الأمان (`CSP`, `HSTS`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`)، وتحديث فوري لـ `/sw.js` (`Cache-Control: no-cache`) |
| **قاعدة البيانات والمصادقة** | Supabase (`zymcgqofhoxwotamfcbm`) | عزل متعدد المؤسسات والفروع عبر `RLS` على جميع الجداول الـ **44** + دوال `SECURITY DEFINER` محمية بـ `auth.uid()` |
| **الوظائف الخادمية** | Supabase Edge Function (`admin-create-user`) | مفعّلة بالتحقق من `JWT` (`verify_jwt: true`) وتستخدم `SUPABASE_SERVICE_ROLE_KEY` داخل الخادم فقط |

---

## 2. متغيرات البيئة المطلوبة في الإنتاج

### أ) في استضافة Vercel (Frontend Public Env)
> **تنبيه أمني صارم:** لا تضع أبداً `SUPABASE_SERVICE_ROLE_KEY` أو أي مفتاح سري في متغيرات `VITE_*`.

| المتغير | الوصف | مثال |
|---|---|---|
| `VITE_SUPABASE_URL` | رابط مشروع Supabase العام | `https://<project-ref>.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | المفتاح العام `publishable / anon` | `sb_publishable_...` |
| `VITE_APP_NAME` | اسم التطبيق | `BakeManager` |
| `VITE_DEFAULT_LOCALE` | اللغة الافتراضية | `ar` |
| `VITE_DEFAULT_DIRECTION` | الاتجاه الافتراضي | `rtl` |
| `VITE_APP_TIMEZONE` | المنطقة الزمنية | `Africa/Khartoum` |
| `VITE_APP_CURRENCY` | العملة الوحيدة | `SDG` |

### ب) في أسرار Supabase Edge Functions (`Secrets`)
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (تُدار عبر `supabase secrets set` حصراً ولا تُحفظ في مستودع Git).

---

## 3. خطوات النشر والتحديث (Deployment Checklist)

1. التحقق من قاعدة البيانات وترحيلاتها (`supabase/migrations/20261214000100` حتى `20261214001500`).
2. التحقق محلياً قبل أي رفع:
   ```powershell
   npm.cmd run typecheck
   npm.cmd run lint
   npm.cmd test
   npm.cmd run build
   ```
3. عند النشر عبر Vercel CLI أو GitHub Integration:
   - أمر البناء: `npm run build`
   - مجلد الإخراج: `dist`
   - تفعيل متغيرات `VITE_*` في بيئة `Production` و`Preview`.
4. التأكد بعد النشر من:
   - تحميل `/manifest.webmanifest` و`/sw.js` مع استجابة `Cache-Control: no-cache` للـ Service Worker.
   - عدم إتاحة وضع المعاينة المحلي التجريبي في الإنتاج (`import.meta.env.DEV === false`).

---

## 4. خطة النسخ الاحتياطي واختبار الاستعادة (Backup & Recovery)

### أ) النسخ الاحتياطي لقاعدة البيانات المركزية (PostgreSQL / Supabase)
1. **النسخ التلقائي المدار (Supabase Automated Backups / PITR):**
   - يُنصح بتفعيل **Point-in-Time Recovery (PITR)** في خطة الإنتاج لضمان الاستعادة إلى الثانية عند أي حادث تشغيلي.
2. **أخذ نسخة منطقية يدوية مشفرة (`pg_dump`):**
   ```bash
   pg_dump "$SUPABASE_DB_URL" \
     --format=custom \
     --no-owner \
     --no-privileges \
     --schema=public \
     --schema=private \
     --file="bakemanager_backup_$(date +%Y%m%d_%H%M).dump"
   ```
3. **بروتوكول اختبار الاستعادة الدوري (Recovery Drill — شهرياً على بيئة staging):**
   - استعادة الملف إلى قاعدة بيانات اختبارية معزولة:
     ```bash
     pg_restore --dbname="$STAGING_DB_URL" --clean --if-exists bakemanager_backup_YYYYMMDD_HHMM.dump
     ```
   - التحقق فوراً من سلامة القيود ومطابقة الأرصدة (`inventory_balances`, `product_inventory_balances`, `cash_transactions`, `sync_operations`) وتفعيل `RLS` على كافة الجداول.

### ب) النسخ الاحتياطي واستعادة الأجهزة الميدانية (Offline Outbox Recovery)
1. في حال تعطل متصفح فرع أو الحاجة لتفريغ جهاز قبل الفرمتة وعنده عمليات لم تُزامَن (`Pending` / `Failed`):
   - افتح شاشة **المزامنة والتعارضات** -> اضغط **تصدير طارئ JSON (`Emergency JSON Export`)**.
   - ينتج ملف بصيغة موحدة `bakemanager.outbox.v1` يحوي `device_id` و`organization_id` وجميع العمليات مرتبة حسب `local_seq` ومعرّفات `operation_uuid`.
2. لإعادة الترحيل بعد استعادة الاتصال أو التبديل الإداري:
   - تُرسل العمليات عبر `rpc_sync_offline_batch` بنفس `operation_uuid` الأصلي؛ ويضمن الخادم عدم التكرار (`already_synced`) لأي عملية كانت قد وصلت مسبقاً.

### ج) معايير زمن الاستعادة المستهدف (RTO / RPO)
- **RPO للبيانات المركزية المتزامنة:** ≤ 24 ساعة (مع النسخ اليومي) أو ≤ دقائق عند تفعيل PITR.
- **RPO للمعاملات الأوفلاين على جهاز الفرع:** محفوظة محلياً في `IndexedDB` + قابلية تصدير `Emergency JSON Export`.
- **RTO المتوقع للاستعادة:** ≤ 30 دقيقة لنشر واجهة الويب + استعادة لقطة قاعدة البيانات.
