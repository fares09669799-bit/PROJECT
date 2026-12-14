# BakeManager V2.0 — منصة إدارة المخابز البلدية متعددة الفروع

منصة **ERP/POS** مركزية لإدارة المخابز البلدية متعددة المؤسسات والمخابز والفروع، بالواجهة العربية (`RTL`)، والعملة الوحيدة (`SDG`)، ووحدة البيع بالرغيفة الواحدة للعيش البلدي، والتوقيت المعتمد `Africa/Khartoum`، مع الجاهزية المعمارية للعمل دون إنترنت (**Offline-First PWA**).

> **الحالة الحالية:** اكتمال **Phase 1 (التصميم والتدقيق)** و**Phase 2 (تأسيس المشروع وهيكل الواجهة والحدود التقنية)**.  
> لا توجد وحدات تشغيلية أو جداول قاعدة بيانات أو مصادقة مطبقة بعد.

---

## الوثائق والتقارير المعتمدة

- **وثائق التصميم (Phase 1.1):** [docs/phase-1/README.md](./docs/phase-1/README.md)
- **تقارير التدقيق والاعتماد (Phase 1):** [PHASE-1-TECHNICAL-AUDIT.md](./PHASE-1-TECHNICAL-AUDIT.md) · [PHASE-1-CORRECTION-REPORT.md](./PHASE-1-CORRECTION-REPORT.md) · [PHASE-1-TRACEABILITY-MATRIX.md](./PHASE-1-TRACEABILITY-MATRIX.md) · [PHASE-1-FINAL-VALIDATION.md](./PHASE-1-FINAL-VALIDATION.md)
- **تقارير التأسيس (Phase 2):** [PHASE-2-ENVIRONMENT-REPORT.md](./PHASE-2-ENVIRONMENT-REPORT.md) · [PHASE-2-PROJECT-STRUCTURE.md](./PHASE-2-PROJECT-STRUCTURE.md) · [PHASE-2-IMPLEMENTATION-REPORT.md](./PHASE-2-IMPLEMENTATION-REPORT.md) · [PHASE-2-VALIDATION-REPORT.md](./PHASE-2-VALIDATION-REPORT.md)

---

## متطلبات التشغيل المحلي

- **Node.js** `v20+` (مختبر على `v26.15.0`)
- **npm** (مختبر على `11.21.3`)
- **Git** (مختبر على `2.56.1.windows.2`)

> **ملاحظة Windows PowerShell:** إذا كانت سياسة تنفيذ السكربتات تحظر `npm.ps1`، استخدم `npm.cmd` (مثل `npm.cmd run build`).

---

## البدء السريع (Phase 2 Foundation)

1. انسخ ملف البيئة المرجعي وأدخل قيم Supabase العامة فقط عند توفرها لاحقاً:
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

---

## تهيئة أول Commit في Git

بعد ضبط اسمك وبريدك الإلكتروني في Git:
```powershell
git config user.name "Your Name"
git config user.email "you@example.com"
git add .
git commit -m "chore: complete phase 2 project foundation"
```
