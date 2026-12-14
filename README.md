# BakeManager V2.0 — منصة إدارة المخابز البلدية متعددة الفروع

منصة **ERP/POS** مركزية لإدارة المخابز البلدية متعددة المؤسسات والمخابز والفروع، بالواجهة العربية (`RTL`)، والعملة الوحيدة (`SDG`)، ووحدة البيع بالرغيفة الواحدة (`loaf`) للعيش البلدي، والتوقيت المعتمد `Africa/Khartoum`، مع دعم كامل للعمل دون إنترنت (**Offline-First PWA**) والمزامنة الحتمية والتقارير المالية المعتمدة.

> **الحالة الحالية:** اكتمال جميع المراحل التنفيذية **من المرحلة الأولى حتى المرحلة السادسة (Phases 1 → 6)** واجتياز بوابات الخروج (`21/21` اختبار وحدة، `0` أخطاء TypeScript، `0` أخطاء ESLint، وبناء PWA كامل).

---

## الوثائق والتقارير المعتمدة

- **وثائق التصميم (Phase 1.1):** [docs/phase-1/README.md](./docs/phase-1/README.md)
- **تقارير التدقيق والاعتماد (Phase 1):** [PHASE-1-TECHNICAL-AUDIT.md](./PHASE-1-TECHNICAL-AUDIT.md) · [PHASE-1-CORRECTION-REPORT.md](./PHASE-1-CORRECTION-REPORT.md) · [PHASE-1-TRACEABILITY-MATRIX.md](./PHASE-1-TRACEABILITY-MATRIX.md) · [PHASE-1-FINAL-VALIDATION.md](./PHASE-1-FINAL-VALIDATION.md)
- **تقرير قاعدة البيانات والأمان (Database):** [DATABASE-PHASE-REPORT.md](./DATABASE-PHASE-REPORT.md)
- **تقارير التأسيس (Phase 2):** [PHASE-2-ENVIRONMENT-REPORT.md](./PHASE-2-ENVIRONMENT-REPORT.md) · [PHASE-2-PROJECT-STRUCTURE.md](./PHASE-2-PROJECT-STRUCTURE.md) · [PHASE-2-IMPLEMENTATION-REPORT.md](./PHASE-2-IMPLEMENTATION-REPORT.md) · [PHASE-2-VALIDATION-REPORT.md](./PHASE-2-VALIDATION-REPORT.md)
- **تقرير الهوية والصلاحيات وإدارة الهيكل (Phase 3):** [PHASE-3-VERIFICATION-REPORT.md](./PHASE-3-VERIFICATION-REPORT.md)
- **تقرير العمليات الأساسية ونقطة البيع والصندوق (Phase 4):** [PHASE-4-VERIFICATION-REPORT.md](./PHASE-4-VERIFICATION-REPORT.md)
- **تقرير العمل المنقطع ومحرك المزامنة والتعارضات (Phase 5):** [PHASE-5-VERIFICATION-REPORT.md](./PHASE-5-VERIFICATION-REPORT.md)
- **تقرير لوحة المالك والتحويلات والتقارير الـ 15 والتصدير (Phase 6):** [PHASE-6-VERIFICATION-REPORT.md](./PHASE-6-VERIFICATION-REPORT.md)

---

## متطلبات التشغيل المحلي

- **Node.js** `v20+`
- **npm**
- **Git**

> **ملاحظة Windows PowerShell:** إذا كانت سياسة تنفيذ السكربتات تحظر `npm.ps1`، استخدم `npm.cmd` (مثل `npm.cmd run build`).

---

## البدء السريع

1. انسخ ملف البيئة المرجعي وأدخل قيم Supabase العامة فقط عند الربط بمشروع Supabase حي (أو شغّل وضع المعاينة المحلية مباشرة):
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
   - `npm.cmd run build` — فحص الأنواع وبناء الإنتاج مع توليد ملفات PWA في `dist/`
   - `npm.cmd run preview` — معاينة بناء الإنتاج
   - `npx tsx --test src/domain/*.test.ts` — تشغيل جميع اختبارات وحدة المجال (`21` اختباراً)

---

## الترحيلات الخادمية (`supabase/migrations/`)

تحتوي `supabase/migrations/` على 14 ترحيلاً متسلسلاً (`0001` حتى `0014`) تغطي الجداول، سياسات RLS، المشغلات غير القابلة للتعديل، الدوال الذرية للعمليات اليومية (`0012`)، محرك المزامنة المنقطعة (`0013`)، ومعالجة فروقات التحويل ومنظور المخزون قيد النقل (`0014`).
