# التقرير الهندسي الشامل لمراجعة وإصلاح المستودع (GITHUB-AUDIT-AND-REPAIR-REPORT.md)

**المستودع:** `https://github.com/fares09669799-bit/PROJECT.git`  
**الفرع:** `main`  
**آخر Commit من GitHub قبل الإصلاح:** `3ae0cde` (`feat: integrate Lucide icons and update navigation layout`)  
**تاريخ المراجعة:** 2026-12-14

---

## 1. حالة المستودع قبل الفحص والملفات المراجعة

- عند الفحص الأولي عبر `git fetch --all --prune` و`git pull --ff-only origin main`:
  - كان المستودع يحتوي على Commit جديد على GitHub (`3ae0cde`, 33 ملفاً، `+11,967 / -131` سطراً) فوق Commit المرحلة الثالثة (`4ce874b`).
  - لا توجد فروع أخرى أو Pull Requests/Issues فُحصت via CLI لعدم توفر أداة `gh` محلياً (`Get-Command gh` لم يجدها)، وتحققت حالة المستودع كاملة عبر `git` وأدوات Supabase المباشرة.
  - كان هناك تعديل محلي في `package-lock.json` ناتجاً عن تثبيت `lucide-react@^1.91.0` المضاف في `package.json` ضمن `3ae0cde`.
- **نطاق المراجعة:** تم فحص جميع الملفات الـ 33 في التحديث `3ae0cde` وربطها بالبنية التحتية في المراحل 1–3 وحالة Supabase الفعلية (`zymcgqofhoxwotamfcbm`).

---

## 2. ملخص التعديلات المكتشفة في `3ae0cde`

- **ما أُضيف:** 17 ملفاً جديداً تغطي المرحلة الرابعة: منطق الحسابات (`src/domain/erpMath.ts`, `posReceipt.ts`) + اختباراتها، 6 شاشات ERP/POS (`src/features/erp/`), طبقة الخدمات (`src/services/erp/erpService.ts`), وضع معاينة محلي (`src/services/erp/sandboxStore.ts`), مكونا اختيار الفرع والإيصال الحراري (`BranchSelector.tsx`, `ThermalReceiptModal.tsx`), وترحيل SQL (`20261214001200_phase4_operational_rpcs.sql`)، إضافة إلى `bun.lock`.
- **ما عُدّل:** تحديث `package.json` (`lucide-react`), `App.tsx`, `AuthPage.tsx`, `authContext.tsx`, `app.config.ts`, `TopBar.tsx`, `Sidebar.tsx`, `MobileBottomNav.tsx`, `globals.css`, `tsconfig.app.json`, و`.env.example`.

---

## 3. جدول المشكلات المكتشفة والإصلاحات المنفذة

| المشكلة | مستوى الخطورة | الإجراء | النتيجة |
|---|---|---|---|
| **1. عدم تطبيق ترحيل SQL للمرحلة الرابعة (`0012`) على قاعدة Supabase الفعلية وتقادم `database.types.ts`** (وجود التحويلات في Git فقط دون تطبيق + استخدام `as unknown as` في `erpService.ts`) | Critical | تم تطبيق `20261214001200_phase4_operational_rpcs.sql` على Supabase ثم توليد `src/types/database.types.ts` وإزالة جميع Type casts غير الآمنة في `erpService.ts`. | Verified |
| **2. ثغرة تجاوز المصادقة عبر `?autostart=1` وتمرير `sandboxStore.ts` الوهمي حتى مع توفر Supabase أو في الإنتاج** | Critical | إزالة `isAutostartUrl()` من `authContext.tsx` بالكامل، وحصر `enterSandboxMode` و`shouldUseSandbox()` على `import.meta.env.DEV && !envConfig.isSupabaseConfigured` فقط، وإظهار خطأ تهيئة صريح في الإنتاج عند غياب المفاتيح، ورفع استثناءات صريحة من `requireSupabase()`. | Verified |
| **3. ثغرة تسعير وصلاحية الوردية في `rpc_create_pos_sale` و`rpc_record_cash_handover`** (عدم التحقق من انتماء السعر للفرع أو سريانه الزمني، وإمكانية تمرير سعر المؤسسة رغم وجود سعر فرعي خاص، وعدم قصر استخدام الوردية على صاحبها أو مدير الصندوق، وعدم رفض القيم السالبة) | Critical | إنشاء وتطبيق الترحيل `20261214001300_harden_phase4_rpcs_and_cash_session_checks.sql` لفحص `(branch_id IS NULL OR branch_id = p_branch_id)` والفترة `[effective_from, effective_to)` وأولوية سعر الفرع، وملكية الوردية، والقيم غير السالبة. | Verified |
| **4. إمكانية تمرير `p_cash_session_id = NULL` في عمليات النقدية (`rpc_approve_purchase`, `rpc_record_supplier_payment`, `rpc_record_expense`, `rpc_record_employee_payment`, `rpc_record_customer_credit_receipt`)** مما يُفقد دفتر الصندوق المتوقع تسويات الكاش | High | تشديد الدوال الخمس في الترحيل `0013` لإلزام وجود وردية مفتوحة (`status = 'open'`) تابعة للفرع والمؤسسة عند أي تدفق أو صرف من صندوق الفرع. | Verified |
| **5. فشل تشغيل اختبارات الوحدة `node --test --experimental-strip-types`** (`ERR_MODULE_NOT_FOUND`) وغياب سكريبت `test` | High | تحديث الاستيرادات النسبية بامتداد `.ts` في `posReceipt.ts` وملفات `.test.ts` وإضافة `"test"` في `package.json`. | Verified |
| **6. تعارض واجهات الإنشاء مع سياسات RLS (`42501`)** في `InventoryLedgersView` (كتالوج المواد للمدراء غير الملاك)، و`RecipesProductionView` (إنشاء الوصفات لغير المالك)، و`ExpensesPayrollView` (إضافة الموظفين لمدير الفرع) | High | توحيد فحص الصلاحيات في الواجهات الثلاث لتطابق سياسات RLS في `0006` (`org:manage` للخام، `pricing:manage \|\| org:manage` للوصفات، والمالك أو مدير المخبز للموظفين). | Verified |
| **7. إخفاء حقل رفع مرفق الفاتورة عند الدفع الجزئي `partial`، ومخاطر تصادم أرقام الفواتير (`Date.now().slice(-5)` كل 100 ثانية)، واستعلامات جدولية غير مقيدة في `erpService.ts`، وتجاهل `cash_variance_approval_threshold` و`receipt_footer_text`** | High / Medium | إتاحة المرفقات لكل طرق الدفع في `SuppliersPurchasesView`، استبدال الترقيم بـ `generateDocumentNumber`، قصر استرجاع الابناء على `.in(...)` وجلب فاتورة البيع المنفردة مباشرة، وتمرير عتبة الفرق وتذييل الإيصال من `organization_settings`. | Verified |

---

## 4. نتائج الاختبارات والتحقق بعد الإصلاحات

1. **فحص TypeScript (`npm.cmd run typecheck`):** نجح (`TC=0`).
2. **فحص ESLint (`npm.cmd run lint`):** نجح (`LINT=0` — 0 أخطاء و0 تحذيرات).
3. **اختبارات الوحدة (`npm.cmd test`):** `9/9` اختبارات ناجحة (`TEST=0`, 230ms) تشمل تحويل وحدات الجوال، متوسط التكلفة المرجح، BOM وتكلفة الرغيفة، معادلات POS والبنكك، عكس قيود الصندوق، وحساب الأرباح والخسائر، وترميز `ESC/POS Raster`.
4. **بناء الإنتاج وPWA (`npm.cmd run build`):** نجح (`BUILD=0` — `vite v8.4.3` خلال `1.34s` مع توليد `dist/sw.js` و11 عنصر precache).
5. **اختبار التكامل والانحدار على PostgreSQL / RLS (`ROLLBACK`):**
   - اجتياز سيناريو `PHASE4_REPAIR_VERIFIED`: التحقق من حظر سعر فرع آخر، حظر تجاوز السعر الفرعي المخصص، حظر بيع بنكجي على وردية بنكجي آخر (`42501`)، حظر الشراء/التحصيل/الأجور النقدية بدون وردية مفتوحة، حظر الأجور اليدوية في المصروفات، صحة حساب `Expected Cash = 7,600.00 SDG` بعد بيع مختلط + تحصيل آجل + عكس تسليم + صرف أجر 1:1 + إلغاء بيع، وتحديث مخزون الخبز الجاهز (`-10`).
6. **Supabase Security Advisor:** `0` أخطاء RLS أو `search_path` (تنبيه `WARN` فقط للدوال الـ 23 المحصنة داخلياً بـ `auth.uid()` و`private.has_permission`).

---

## 5. المشكلات المتبقية، المخاطر التقنية، والخطوة التالية

- **المشكلات المتبقية (خارج المرحلة الرابعة بطبيعة خارطة الطريق المعتمدة):**
  - وظائف **المرحلة 5** (محرك المزامنة الكامل من `IndexedDB` Outbox وإعادة المحاولة ومعالجة `sync_conflicts` عبر `rpc_sync_offline_batch`) و**المرحلة 6** (لوحة المالك المركزية المقارنة، التحويلات بين الفروع في الواجهة، وتصدير PDF/Excel) لم تُنفذ بعد ومجدولة في مرحلتيهما.
  - الاختبار التفاعلي الكامل داخل المتصفح المدمج لـ `http://localhost:5173` لم يُستكمل مسبقاً بسبب حظر أصل المتصفح (`NAVIGATION_NEEDS_PERMISSION` عند التحويل من أصل غير محلي)، بينما تم التحقق من قاعدة البيانات والدوال الحية وبناء Vite/PWA واختبارات الوحدة بالكامل.
- **مخاطر تقنية متبقية:** حجم حزمة الواجهة (`740.45 kB` بعد إضافة `lucide-react`) يتجاوز حد تنبيه Vite الافتراضي (`500 kB`)؛ يُنصح في المرحلة 5/6 بتفعيل `React.lazy()` لفصل الشاشات. كما يلزم فحص حالة PRs/Issues مباشرة على GitHub أو تثبيت `gh` CLI عند الحاجة.
- **الخطوة التالية:** مراجعة `git diff` والـ Commit المحلي المُعد أدناه والموافقة على تنفيذ `git push origin main` (وتأكيد البدء في **المرحلة 5 — Offline Sync Engine** إذا رغبت).
