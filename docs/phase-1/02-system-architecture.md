# وثيقة معمارية النظام (System Architecture) — BakeManager V2.0 (مراجعة 1.1)

**تاريخ الإصدار:** 2026-12-14  
**الحالة:** النسخة المصححة من المرحلة الأولى (Phase 1.1)

---

## 1. مراجعة بيئة العمل الحالية (Workspace & Environment Audit)

تم فحص مجلد المشروع `c:\Users\R\Downloads\maneger` وبيئة التشغيل المحلية بتاريخ `2026-12-14`:
- **حالة المستودع:** لا توجد شيفرة تطبيق أو قاعدة بيانات بعد (وثائق التصميم في `docs/phase-1/` وتقرير التدقيق في الجذر).
- **أدوات التطوير المحلية على النظام:** أوامر `node` و`npm` و`git` غير متوفرة حالياً في متغير البيئة `PATH` (ولا في المسارات الافتراضية `C:\Program Files\nodejs` و`C:\Program Files\Git`).
- **متطلبات ما قبل Phase 2:**
  1. تثبيت **Node.js (v20 LTS أو أحدث)** و**npm**.
  2. تثبيت **Git** وتهيئة المستودع (`git init`) مع سياسة commits واضحة.
  3. تجهيز مشروع **Supabase** (سحابي أو محلي عبر Supabase CLI) وإعداد ملف `.env.example` ومتغيرات البيئة دون تخزين أي مفاتيح سرية في مستودع الشيفرة أو كود الواجهة.

---

## 2. الرؤية المعمارية (High-Level Architecture)

تعتمد منصة **BakeManager** معمارية **Offline-First Client + Authoritative Cloud Ledger**:
- **العميل (PWA Client):** مسؤول عن تجربة `POS` السريعة وإدارة الفرع عبر React + TypeScript، مع تخزين محلي دائم في `IndexedDB`، ومصادقة محلية طارئة (`Offline PIN Unlock`)، وطابور `outbox_queue` محمي بقفل التبويبات (`Web Locks API`).
- **الخلفية وقاعدة البيانات (Supabase Platform):** تمثل مصدر الحقيقة المركزي (`Source of Truth`) عبر ثلاث آليات تكاملية:
  1. **Supabase Auth + Edge Functions:** المصادقة القياسية وإدارة إنشاء المستخدمين (`admin-create-user`) داخل بيئة خادم محمية باستخدام `SUPABASE_SERVICE_ROLE_KEY`.
  2. **Direct Reads via PostgREST + RLS:** جميع الاستعلامات المقروءة والـ Views (`WITH (security_invoker = true)`) تمر عبر **PostgreSQL Row Level Security (RLS)** الذي يفرض عزل المؤسسة والمخبز والفرع.
  3. **Atomic Transactional RPCs (`SECURITY DEFINER` Hardened):** العمليات المركبة والحساسة (البيع، المزامنة، الشراء، الإنتاج، التحويل، إغلاق الوردية، سداد الموردين، الأجور، عكس القيود) تُنفذ عبر دوال `PL/pgSQL` محمية تبدأ **إلزامياً** بالتحقق من `(select auth.uid())`، وعضوية المؤسسة/المخبز/الفرع، وصلاحية `role_permissions`، ثم تنفذ المعاملة ذرياً مع `SELECT ... FOR UPDATE` ومنع التعديل المباشر على الجداول المالية من المتصفح.

```mermaid
flowchart TB
    subgraph Clients["تطبيق العميل — PWA (كمبيوتر / تابلت / هاتف — RTL)"]
        UI["React + TypeScript + Tailwind CSS + Recharts"]
        AuthClient["Supabase Auth + Offline PIN Unlock"]
        POS["وحدة نقطة البيع السريعة (POS) + الطباعة الحرارية"]
        SyncEngine["محرك المزامنة (Web Locks + Batch Chunking + Retry/Backoff)"]
        Heartbeat["خدمة نبضة الاتصال (Heartbeat كل 5 دقائق)"]
        IDB[("IndexedDB: Reference Cache + Outbox Queue + Local Ledger")]
        SW["Service Worker (Workbox App Shell + Background Sync)"]
    end

    subgraph Supabase["منصة Supabase (الخلفية المركزية)"]
        Gateway["Supabase API Gateway + Rate Limiting"]
        Auth["Supabase Auth (JWT + app_metadata)"]
        Edge["Supabase Edge Functions (admin-create-user — service_role معزول)"]
        Storage["Supabase Storage (bucket: attachments مع RLS حسب المسار)"]
        subgraph Postgres["PostgreSQL Database"]
            RLS["طبقة RLS للقراءة المباشرة والواجهات الآمنة"]
            RPC["دوال RPC الذرية المحصنة (SECURITY DEFINER + فحص الصلاحيات داخلياً)"]
            Tables[("44 جدولاً + Composite FKs + Ledgers غير قابلة للتعديل")]
        end
    end

    UI --> POS
    UI --> AuthClient
    POS --> IDB
    SyncEngine <--> IDB
    Heartbeat -->|"rpc_device_heartbeat"| Gateway
    SW --> UI
    SW -.->|"Background Sync"| SyncEngine
    AuthClient -->|"HTTPS / TLS"| Auth
    UI -->|"مستخدمون جدد (المالك فقط)"| Edge
    Edge --> Auth
    Edge --> Tables
    UI -->|"Direct SELECT (Protected by RLS)"| Gateway --> RLS --> Tables
    SyncEngine -->|"Chunked Batch Sync RPC"| Gateway --> RPC --> Tables
    UI -->|"Transactional Writes (RPC)"| Gateway --> RPC
    UI -->|"رفع مرفقات الفواتير والمصروفات"| Storage
```

---

## 3. المكونات التقنية المعتمدة (Technology Stack)

| الطبقة | التقنية المعتمدة | مبررات الاختيار |
|---|---|---|
| **الواجهة الأمامية** | React 18+ / TypeScript / Vite | سرعة البناء والتطوير، أمان الأنواع (`Strict TypeScript`) لمنع أخطاء الحسابات، دعم ممتاز للـ PWA. |
| **التنسيق والـ RTL** | Tailwind CSS (مع Logical Properties مثل `ms-`, `me-`, `ps-`, `pe-`) | دعم أصيل لاتجاه `dir="rtl"` والواجهة العربية المتجاوبة للهاتف والتابلت والكمبيوتر. |
| **الرسوم والتقارير** | Recharts + `pdfmake` (مع خط عربي مضمن مثل `Cairo`/`Amiri` و`bidi` / أو HTML Print-to-PDF) + SheetJS (`xlsx`) | مقارنات بصرية واضحة، وضمان سلامة اتصال الحروف العربية RTL في ملفات PDF وExcel دون تقطع. |
| **التخزين المحلي والـ PWA** | `vite-plugin-pwa` (Workbox) + `idb` + Web Locks API (`navigator.locks`) | تخزين App Shell للعمل دون إنترنت، ومنع تزامن تبويبين على نفس الـ Outbox. |
| **قاعدة البيانات والمصادقة** | Supabase (PostgreSQL 15+/17+, Supabase Auth, Edge Functions, Supabase Storage) | دعم RLS القوي، الدوال الذرية PL/pgSQL، التوثيق الآمن، وإدارة المستخدمين من الخادم. |
| **الطباعة الحرارية** | Web Print CSS (`@media print` لورق 58mm و80mm RTL) + محول اختياري ESC/POS **Raster Bitmap** لـ WebUSB/Bluetooth | ضمان طباعة عربية سليمة 100% حتى على الطابعات الحرارية الرخيصة التي لا تدعم ترميز UTF-8 العربي نصياً. |
| **الجودة والاختبارات** | Vitest + React Testing Library + Playwright (E2E & Offline Network Emulation) + SQL RLS/Integration Tests | التحقق الآلي من الحسابات، المزامنة، العزل الأمني، وسيناريوهات الانقطاع. |

---

## 4. المبادئ المعمارية الحرجة

### 4.1 التوقيت والعملة والوحدات
- **التوقيت (`Africa/Khartoum`):** جميع أعمدة الوقت في PostgreSQL من نوع `timestamptz` تُخزن بـ `UTC`. تُحسب الحدود اليومية للتقارير باستخدام `timezone('Africa/Khartoum', ...)` (`UTC+2`).
- **توقيت الأجهزة غير الموثوق:** كل عملية محلية تحتفظ بـ `local_created_at` و`local_seq`، بينما يسجل الخادم `server_received_at = now()` ولا يعتمد على ساعة الجهاز وحدها لترتيب القيود المحاسبية أو فترات التسعير المغلقة.
- **العملة:** `SDG` فقط؛ تُخزن المبالغ بـ `NUMERIC(14,2)` وتُعرض منسقة بالعربية.
- **المنتج الأساسي:** العيش البلدي، ووحدة البيع الرغيفة الواحدة فقط (`loaf`).
- **وحدات المواد الخام:** وحدات التخزين الأساسية هي `kg`, `g`, `liter`, `piece` فقط. الجوال (`sack`) وحدة إدخال/شراء/تحويل مقترنة إلزامياً بالوزن الفعلي (`actual_weight_kg`).

### 4.2 الذرية ومنع التضارب (Atomicity, Security & Concurrency)
- **نموذج الأمان في الدوال (`SECURITY DEFINER`):**
  - بما أن الجداول المالية والمخزنية تمنع `INSERT/UPDATE/DELETE` المباشر من العميل عبر سياسات `RLS`، فإن التعديل يتم حصراً عبر دوال `RPC` معرفة بـ `SECURITY DEFINER SET search_path = ''` مع إلغاء الإذن من `PUBLIC, anon` ومنحه لـ `authenticated` فقط.
  - تبدأ كل دالة `RPC` بالتحقق من `auth.uid() IS NOT NULL`، ثم استدعاء دوال الفحص في مخطط `private` للتحقق من عضوية المؤسسة والمخبز/الفرع والصلاحية المطلوبة من `role_permissions`، ثم قفل الصفوف المعنية بـ `SELECT ... FOR UPDATE` بترتيب ثابت.
- **منع التكرار (`Idempotency`):**
  - كل عملية منشأة في العميل تحمل `operation_uuid` (UUIDv7) فريد على جدول `sync_operations` ومفتاح `idempotency_key` في الجداول التشغيلية.

### 4.3 العزل الأمني وفصل المفاتيح
- الواجهة الأمامية تستخدم حصراً `VITE_SUPABASE_URL` و`VITE_SUPABASE_PUBLISHABLE_KEY` (أو `anon` key العام).
- **يُمنع منعاً باتاً** وضع `SUPABASE_SERVICE_ROLE_KEY` في كود الواجهة الأمامية أو مستودع Git؛ ويُحفظ حصراً في متغيرات بيئة **Supabase Edge Functions**.

### 4.4 نبضة اتصال الفروع (`Branch Heartbeat`)
- ترسل أجهزة الفروع المتصلة نبضة خفيفة (`rpc_device_heartbeat`) كل 5 دقائق وعند كل مزامنة لتحديث `devices.last_seen_at`.
- يُعد الفرع غير متصل (`Offline`) في لوحة المالك إذا لم يسجل أي جهاز نشط تابع للفرع نبضة خلال `organization_settings.branch_offline_threshold_minutes` (الافتراضي 15 دقيقة).

---

## 5. معمارية النشر والتشغيل (Deployment Topology)

```
[أجهزة البنكجية والمدراء: Desktop / Tablet / Mobile PWA]
                     │
         HTTPS (TLS) │ Offline -> IndexedDB + Offline PIN + SW
                     ▼
   [Static CDN Hosting (Vercel / Cloudflare / Nginx)]
        (يخدم حزمة React PWA الثابتة فقط)
                     │
         HTTPS / JWT │
                     ▼
         [Supabase Cloud Platform]
     ┌───────────────┼───────────────┬───────────────┐
     ▼               ▼               ▼               ▼
[Auth Service] [PostgREST/RPC] [Edge Functions] [Storage]
     │               │               │               │
     └───────────────┴───────┬───────┴───────────────┘
                             ▼
            [PostgreSQL + RLS + Composite FKs + Backups]
```
