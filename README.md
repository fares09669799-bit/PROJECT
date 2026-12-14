# BakeManager V2.0 — منصة إدارة المخابز البلدية متعددة الفروع

منصة **ERP/POS** مركزية لإدارة المخابز البلدية متعددة المؤسسات والمخابز والفروع، بالواجهة العربية (`RTL`)، والعملة الوحيدة (`SDG`)، ووحدة البيع بالرغيفة الواحدة (`loaf`) للعيش البلدي، والتوقيت المعتمد `Africa/Khartoum`، مع دعم كامل للعمل دون إنترنت (**Offline-First PWA**) والمزامنة الحتمية والتقارير المالية المعتمدة.

> **الحالة الحالية:** اكتمال جميع المراحل التنفيذية والختامية **من المرحلة الأولى حتى المرحلة السابعة (Phases 1 → 7)** مع جاهزية الإنتاج والنشر (`22/22` اختباراً، `0` أخطاء TypeScript، `0` أخطاء ESLint، وبناء PWA كامل مع تهيئة Vercel وأدلة التشغيل والنسخ الاحتياطي).

---

## الوثائق والأدلة المعتمدة

- **وثائق التصميم (Phase 1):** [docs/phase-1/README.md](./docs/phase-1/README.md) · [PHASE-1-TECHNICAL-AUDIT.md](./PHASE-1-TECHNICAL-AUDIT.md) · [PHASE-1-CORRECTION-REPORT.md](./PHASE-1-CORRECTION-REPORT.md) · [PHASE-1-TRACEABILITY-MATRIX.md](./PHASE-1-TRACEABILITY-MATRIX.md) · [PHASE-1-FINAL-VALIDATION.md](./PHASE-1-FINAL-VALIDATION.md)
- **تقارير قاعدة البيانات والتأسيس والعمليات (Phases 2 → 6):** [DATABASE-PHASE-REPORT.md](./DATABASE-PHASE-REPORT.md) · [PHASE-2-VALIDATION-REPORT.md](./PHASE-2-VALIDATION-REPORT.md) · [PHASE-3-VERIFICATION-REPORT.md](./PHASE-3-VERIFICATION-REPORT.md) · [PHASE-4-VERIFICATION-REPORT.md](./PHASE-4-VERIFICATION-REPORT.md) · [PHASE-5-VERIFICATION-REPORT.md](./PHASE-5-VERIFICATION-REPORT.md) · [PHASE-6-VERIFICATION-REPORT.md](./PHASE-6-VERIFICATION-REPORT.md)
- **تقرير الاعتماد النهائي والجودة والأمان والنشر (Phase 7):** [PHASE-7-QA-SECURITY-AND-DEPLOYMENT-REPORT.md](./PHASE-7-QA-SECURITY-AND-DEPLOYMENT-REPORT.md)
- **دليل المستخدم والتشغيل العربي:** [docs/USER-MANUAL-AR.md](./docs/USER-MANUAL-AR.md)
- **دليل النشر والإنتاج والنسخ الاحتياطي:** [docs/DEPLOYMENT-AND-BACKUP-RUNBOOK.md](./docs/DEPLOYMENT-AND-BACKUP-RUNBOOK.md)
- **إعدادات الاستضافة والأمان (Vercel):** [vercel.json](./vercel.json)

---

## متطلبات التشغيل المحلي

- **Node.js** `v20+` (تم التحقق على `v26.15.0`)
- **npm**
- **Git**

> **ملاحظة Windows PowerShell:** إذا كانت سياسة تنفيذ السكربتات تحظر `npm.ps1`، استخدم `npm.cmd` (مثل `npm.cmd run build`).

---

## البدء السريع

1. انسخ ملف البيئة المرجعي وأدخل قيم Supabase العامة فقط:
   ```powershell
   Copy-Item .env.example .env.local
   ```
   > **تحذير أمني:** يُمنع وضع `SUPABASE_SERVICE_ROLE_KEY` أو أي أسرار في `.env.local` أو متغيرات `VITE_*`.

2. ثبّت التبعيات:
   ```powershell
   npm.cmd install
   ```

3. الأوامر المتاحة:
   - `npm.cmd run dev` — تشغيل خادم التطوير Vite
   - `npm.cmd run typecheck` — فحص TypeScript الصارم (`tsc -b`)
   - `npm.cmd run lint` — فحص ESLint
   - `npm.cmd test` — تشغيل جميع اختبارات الوحدة والتكامل وسيناريو PART 17 ذي الـ 20 خطوة (`22` اختباراً)
   - `npm.cmd run build` — فحص الأنواع وبناء الإنتاج مع توليد ملفات PWA في `dist/`
   - `npm.cmd run preview` — معاينة بناء الإنتاج

---

## الترحيلات الخادمية (`supabase/migrations/`)

تحتوي `supabase/migrations/` على **15 ترحيلاً متسلسلاً (`0001` حتى `0015`)** مطبّقة بالكامل على قاعدة بيانات Supabase (`zymcgqofhoxwotamfcbm`):
- الجداول الـ **44** مع سياسات `RLS` والعزل متعدد المؤسسات والفروع (`0001`–`0006`، `0010`–`0011`).
- المشغلات غير القابلة للتعديل والدوال الذرية الأساسية والمشتريات والإنتاج والمبيعات والصندوق (`0007`–`0009`، `0012`–`0013`).
- معالجة فروقات التحويل بين الفروع ومنظور `v_in_transit_stock` (`0014`).
- محرك المزامنة المنقطعة الموحّد `rpc_sync_offline_batch` (`CREDIT_RECEIPT`، نافذة السماح للسعر `price_offline_grace_hours`، وعزل التعارضات) (`0015`).
