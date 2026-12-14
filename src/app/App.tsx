import { useEffect, useState } from 'react';
import { AppShell } from '../components/layout/AppShell';
import { Badge } from '../components/ui/Badge';
import { Card } from '../components/ui/Card';
import { APP_CONFIG } from '../config/app.config';
import { envConfig } from '../config/env';
import { useDirection } from '../hooks/useDirection';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { usePwaInstall } from '../hooks/usePwaInstall';
import {
  LOCAL_DB_NAME,
  LOCAL_DB_STORES,
  LOCAL_DB_VERSION,
} from '../services/offline/indexedDb';
import { localDatabaseService } from '../services/offline/localDatabase';
import { SYNC_BATCH_CHUNK_SIZE, SYNC_LOCK_NAME, syncService } from '../services/offline/sync';
import { getSupabasePublicConfig } from '../services/supabase/config';
import type { ShellNavSectionId } from '../types/common';
import type { IndexedDbStatusSnapshot } from '../types/offline';
import { formatSdgCurrency } from '../utils/currency';
import { formatKhartoumDateTime } from '../utils/datetime';
import { generateUuidV7 } from '../utils/uuid';

export function App() {
  const { locale, direction, toggleLocale } = useDirection();
  const networkStatus = useNetworkStatus();
  const pwaState = usePwaInstall();
  const [activeSection, setActiveSection] = useState<ShellNavSectionId>('foundation-overview');
  const [dbSnapshot, setDbSnapshot] = useState<IndexedDbStatusSnapshot | null>(null);
  const [sampleUuid] = useState<string>(() => generateUuidV7());

  const isArabic = locale === 'ar';
  const supabaseConfig = getSupabasePublicConfig();

  useEffect(() => {
    let active = true;
    void localDatabaseService
      .initializeBoundary()
      .then((snapshot) => {
        if (active) {
          setDbSnapshot(snapshot);
        }
      })
      .catch(() => {
        if (active) {
          setDbSnapshot({
            isSupported: false,
            databaseName: LOCAL_DB_NAME,
            schemaVersion: LOCAL_DB_VERSION,
            isPersistentStorageGranted: null,
          });
        }
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <AppShell
      locale={locale}
      direction={direction}
      activeSection={activeSection}
      networkStatus={networkStatus}
      pwaState={pwaState}
      onSelectSection={setActiveSection}
      onToggleLocale={toggleLocale}
    >
      <div className="space-y-6">
        <Card
          title={
            isArabic
              ? 'أساس منصة BakeManager — المرحلة الثانية (Project Foundation)'
              : 'BakeManager Foundation — Phase 2 Shell'
          }
          subtitle={
            isArabic
              ? 'هيكل التطبيق العربي، إعدادات PWA، وحدود التخزين المحلي وSupabase فقط دون شاشات تشغيلية أو بيانات وهمية.'
              : 'Arabic RTL shell, PWA manifest/SW, IndexedDB boundary, and Supabase config boundary only.'
          }
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-amber-100 bg-amber-50/50 p-3.5">
              <p className="text-xs text-stone-500">{isArabic ? 'الاتجاه واللغة' : 'Locale & Dir'}</p>
              <p className="mt-1 text-sm font-bold text-stone-900">
                {locale.toUpperCase()} / {direction.toUpperCase()}
              </p>
            </div>
            <div className="rounded-xl border border-amber-100 bg-amber-50/50 p-3.5">
              <p className="text-xs text-stone-500">{isArabic ? 'المنطقة الزمنية' : 'Timezone'}</p>
              <p className="mt-1 text-sm font-bold text-stone-900">{APP_CONFIG.timezone}</p>
            </div>
            <div className="rounded-xl border border-amber-100 bg-amber-50/50 p-3.5">
              <p className="text-xs text-stone-500">{isArabic ? 'العملة المعتمدة' : 'Sole Currency'}</p>
              <p className="mt-1 text-sm font-bold text-stone-900">{APP_CONFIG.currency}</p>
            </div>
            <div className="rounded-xl border border-amber-100 bg-amber-50/50 p-3.5">
              <p className="text-xs text-stone-500">{isArabic ? 'وحدة البيع' : 'Sale Unit'}</p>
              <p className="mt-1 text-sm font-bold text-stone-900">
                {isArabic ? `${APP_CONFIG.productNameAr} (بالرغيفة)` : 'Baladi Bread (1 loaf)'}
              </p>
            </div>
          </div>
        </Card>

        {activeSection === 'foundation-overview' && (
          <div className="grid gap-4 md:grid-cols-2">
            <Card
              title={isArabic ? 'حالة نواة الواجهة والـ PWA' : 'Frontend & PWA Shell Status'}
            >
              <dl className="space-y-2.5 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-stone-500">{isArabic ? 'وضع التشغيل' : 'Standalone Mode'}</dt>
                  <dd>
                    <Badge tone={pwaState.isStandalone ? 'success' : 'neutral'}>
                      {pwaState.isStandalone
                        ? isArabic
                          ? 'تطبيق مثبت'
                          : 'Standalone'
                        : isArabic
                          ? 'متصفح ويب'
                          : 'Browser Tab'}
                    </Badge>
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-stone-500">
                    {isArabic ? 'جاهزية Service Worker' : 'Service Worker Ready'}
                  </dt>
                  <dd>
                    <Badge tone={pwaState.offlineReady ? 'success' : 'warning'}>
                      {pwaState.offlineReady
                        ? isArabic
                          ? 'جاهز'
                          : 'Ready'
                        : isArabic
                          ? 'يعمل في بناء الإنتاج'
                          : 'Active in production build'}
                    </Badge>
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-stone-500">{isArabic ? 'حالة الشبكة' : 'Network State'}</dt>
                  <dd>
                    <Badge tone={networkStatus.isBrowserOnline ? 'success' : 'danger'}>
                      {networkStatus.isBrowserOnline ? 'navigator.onLine = true' : 'Offline'}
                    </Badge>
                  </dd>
                </div>
              </dl>
            </Card>

            <Card
              title={isArabic ? 'نطاق المرحلة الثانية' : 'Phase 2 Governance Boundaries'}
            >
              <ul className="list-disc space-y-2 ps-5 text-sm text-stone-700">
                <li>
                  {isArabic
                    ? 'لا توجد شاشات مبيعات أو مخزون أو مصادقة أو بيانات وهمية في هذه المرحلة.'
                    : 'No business modules, auth flows, or mock ERP data are included.'}
                </li>
                <li>
                  {isArabic
                    ? 'لا توجد جداول أو ترحيلات قاعدة بيانات في هذه المرحلة.'
                    : 'No database tables, migrations, RLS, or RPCs are executed yet.'}
                </li>
                <li>
                  {isArabic
                    ? 'الحدود التقنية مجهزة للانتقال المنظم إلى المرحلة الثالثة بعد الاعتماد.'
                    : 'Clean boundaries prepared for Phase 3+ implementation.'}
                </li>
              </ul>
            </Card>
          </div>
        )}

        {activeSection === 'regional-settings' && (
          <Card
            title={isArabic ? 'تنسيق العملة والتوقيت ومعرف UUIDv7' : 'Currency, Timezone & UUIDv7 Utilities'}
            subtitle={
              isArabic
                ? 'اختبار دوال التنسيق الإقليمي المعتمدة في Phase 1 (بدون بيانات عمليات)'
                : 'Formatting utilities verification (non-operational preview)'
            }
          >
            <dl className="space-y-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-100 pb-2">
                <dt className="text-stone-500">
                  {isArabic ? 'الوقت الحالي بتوقيت الخرطوم' : 'Current Africa/Khartoum Time'}
                </dt>
                <dd className="font-mono font-semibold text-stone-900">
                  {formatKhartoumDateTime(new Date(), locale)}
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-100 pb-2">
                <dt className="text-stone-500">
                  {isArabic ? 'تنسيق الصفر القياسي (SDG)' : 'Zero Amount Formatting (SDG)'}
                </dt>
                <dd className="font-semibold text-stone-900">{formatSdgCurrency(0, locale)}</dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <dt className="text-stone-500">
                  {isArabic ? 'معرف UUIDv7 مولّد محلياً' : 'Generated UUIDv7 Sample'}
                </dt>
                <dd className="font-mono text-xs text-stone-800">{sampleUuid}</dd>
              </div>
            </dl>
          </Card>
        )}

        {activeSection === 'offline-boundaries' && (
          <Card
            title={isArabic ? 'حدود IndexedDB وطابور المزامنة' : 'IndexedDB & Sync Service Boundaries'}
            subtitle={
              isArabic
                ? 'تهيئة مخازن IndexedDB الثمانية وحدود Outbox/Sync بدون تنفيذ مزامنة فعلية'
                : '8 IndexedDB object stores & Sync interface boundary (no sync execution in Phase 2)'
            }
          >
            <div className="space-y-4 text-sm">
              <div className="flex flex-wrap gap-2">
                <Badge tone={dbSnapshot?.isSupported ? 'success' : 'danger'}>
                  IndexedDB: {dbSnapshot?.isSupported ? LOCAL_DB_NAME : 'Unavailable'} (v
                  {LOCAL_DB_VERSION})
                </Badge>
                <Badge tone={syncService.isSyncLockSupported() ? 'success' : 'warning'}>
                  Web Locks ({SYNC_LOCK_NAME}):{' '}
                  {syncService.isSyncLockSupported() ? 'Supported' : 'Fallback Needed'}
                </Badge>
                <Badge tone="neutral">Batch Chunk Size: {SYNC_BATCH_CHUNK_SIZE}</Badge>
              </div>

              <div>
                <p className="mb-2 font-semibold text-stone-800">
                  {isArabic ? 'المخازن المعرفة في IndexedDB:' : 'Declared IndexedDB Object Stores:'}
                </p>
                <div className="flex flex-wrap gap-2">
                  {LOCAL_DB_STORES.map((storeName) => (
                    <code
                      key={storeName}
                      className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs text-amber-950"
                    >
                      {storeName}
                    </code>
                  ))}
                </div>
              </div>
            </div>
          </Card>
        )}

        {activeSection === 'supabase-boundary' && (
          <Card
            title={isArabic ? 'حدود إعدادات Supabase' : 'Supabase Public Configuration Boundary'}
            subtitle={
              isArabic
                ? 'فصل المتغيرات العامة فقط في المتصفح ومنع أي مفاتيح سرية'
                : 'Public URL & publishable key boundary only; service_role strictly prohibited'
            }
          >
            <dl className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-stone-500">
                  {isArabic ? 'حالة التهيئة المحلية (.env.local)' : 'Local Env Configuration'}
                </dt>
                <dd>
                  <Badge tone={supabaseConfig.isConfigured ? 'success' : 'warning'}>
                    {supabaseConfig.isConfigured
                      ? isArabic
                        ? 'مهيأ'
                        : 'Configured'
                      : isArabic
                        ? 'غير مهيأ بعد (متوقع في Phase 2)'
                        : 'Not configured (expected in Phase 2)'}
                  </Badge>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-stone-500">VITE_SUPABASE_URL</dt>
                <dd className="font-mono text-xs text-stone-700">
                  {envConfig.supabaseUrl ?? '—'}
                </dd>
              </div>
            </dl>
          </Card>
        )}
      </div>
    </AppShell>
  );
}
