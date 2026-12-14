# هيكل المشروع للمرحلة الثانية (PHASE-2-PROJECT-STRUCTURE.md) — BakeManager V2.0

**تاريخ التوثيق:** 2026-12-14

---

## 1. شجرة الملفات والمجلدات الفعلية

```text
c:\Users\R\Downloads\maneger\
├── docs/
│   └── phase-1/                       # وثائق التصميم المعتمدة من Phase 1 (محفوظة بالكامل)
│       ├── 01-srs.md
│       ├── 02-system-architecture.md
│       ├── 03-database-erd-and-schema.md
│       ├── 04-rbac-matrix.md
│       ├── 05-offline-sync-design.md
│       ├── 06-workflows-and-wireframes.md
│       ├── 07-roadmap-and-risk-register.md
│       └── README.md
├── public/
│   └── icons/                         # أيقونات الـ PWA (SVG + PNG 192 & 512)
│       ├── icon-192.png
│       ├── icon-512.png
│       └── icon.svg
├── src/
│   ├── app/                           # نقطة تركيب التطبيق ومزودات الجذر
│   │   ├── App.tsx
│   │   └── AppProviders.tsx
│   ├── assets/                        # أصول ثابتة مستقبلية
│   │   └── .gitkeep
│   ├── components/
│   │   ├── layout/                    # غلاف التطبيق العربي RTL المتجاوب
│   │   │   ├── AppShell.tsx
│   │   │   ├── MobileBottomNav.tsx
│   │   │   ├── Sidebar.tsx
│   │   │   └── TopBar.tsx
│   │   └── ui/                        # عناصر واجهة أساسية قابلة لإعادة الاستخدام
│   │       ├── Badge.tsx
│   │       ├── Button.tsx
│   │       └── Card.tsx
│   ├── config/                        # إعدادات التطبيق والبيئة واللغة والسمة
│   │   ├── app.config.ts
│   │   ├── env.ts
│   │   ├── i18n.config.ts
│   │   └── theme.config.ts
│   ├── features/                      # مجلد محجوز لوحدات الأعمال (Phases 3–6)
│   │   └── README.md
│   ├── hooks/                         # React Hooks للأساس فقط
│   │   ├── useDirection.ts
│   │   ├── useNetworkStatus.ts
│   │   └── usePwaInstall.ts
│   ├── lib/                           # أدوات مساعدة منخفضة المستوى
│   │   ├── logger.ts
│   │   └── storage.ts
│   ├── services/
│   │   ├── offline/                   # حدود IndexedDB وOutbox وSync والشبكة
│   │   │   ├── indexedDb.ts
│   │   │   ├── localDatabase.ts
│   │   │   ├── network.ts
│   │   │   ├── outbox.ts
│   │   │   └── sync.ts
│   │   └── supabase/                  # حدود إعدادات وعميل Supabase العام فقط
│   │       ├── client.ts
│   │       └── config.ts
│   ├── styles/
│   │   └── globals.css                # استيراد Tailwind CSS v4 وإعدادات الخط والسمة
│   ├── types/                         # أنواع TypeScript الصارمة
│   │   ├── common.ts
│   │   ├── env.ts
│   │   ├── offline.ts
│   │   └── pwa.ts
│   ├── utils/                         # دوال العملة SDG والتوقيت Africa/Khartoum وUUIDv7
│   │   ├── currency.ts
│   │   ├── datetime.ts
│   │   └── uuid.ts
│   └── main.tsx                       # نقطة دخول React
├── .env.example                       # قالب المتغيرات العامة فقط
├── .gitignore                         # استبعاد node_modules وdist والأسرار المحلية
├── eslint.config.js                   # إعدادات ESLint Flat Config
├── index.html                         # مستند HTML مضبوط افتراضياً على lang="ar" dir="rtl"
├── package.json
├── package-lock.json
├── README.md
├── tsconfig.json
├── tsconfig.app.json
├── tsconfig.node.json
├── vite.config.ts                     # Vite + Tailwind v4 + VitePWA (Workbox)
├── PHASE-1-*.md                       # تقارير المرحلة الأولى (محفوظة بالكامل)
└── PHASE-2-*.md                       # تقارير المرحلة الثانية
```

*(المجلدات `node_modules/` و`dist/` مُولّدة محلياً ومستثناة من Git عبر `.gitignore`.)*

---

## 2. الانحرافات الموثقة عن الهيكل المقترح

| البند | الهيكل المقترح / الملاحظة | ما تم تنفيذه وسبب القرار |
|---|---|---|
| **إعدادات Tailwind CSS v4** | استخدام إعدادات Tailwind تقليدية (`tailwind.config.js` + `postcss.config.js`) | استخدام `@tailwindcss/vite` (`v4.3.5`) مع `@import "tailwindcss";` و`@theme` داخل `src/styles/globals.css`؛ وهو النهج الرسمي الأخف والأسرع مع Vite 8 وTailwind v4 دون ملفات PostCSS إضافية. |
| **تقسيم ملفات TypeScript** | ملف `tsconfig.json` واحد | تقسيم قياسي إلى `tsconfig.json` (Project References) + `tsconfig.app.json` + `tsconfig.node.json` لعزل إعدادات المتصفح عن إعدادات بيئة بناء Vite/ESLint. |
| **عدم إدراج `Recharts` / `xlsx` / `pdfmake`** | ذُكرت في تقنيات Phase 1 الشاملة | أُجِّلت عمداً إلى Phase 6 التزاماً بقاعدة Phase 2 (*"No unnecessary dependencies"*). |
