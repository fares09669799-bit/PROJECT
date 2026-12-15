import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { FieldWrapper, SelectInput, TextInput } from '../../components/ui/Field';
import { useAuth } from '../../services/auth/useAuth';
import {
  listDevices,
  pingDeviceHeartbeat,
  provisionCurrentDeviceAndOfflinePin,
  toggleDeviceActiveStatus,
} from '../../services/org/orgService';
import type { AppLocale } from '../../types/common';
import type { DeviceRow } from '../../types/org';
import { formatKhartoumDateTime } from '../../utils/datetime';

interface DevicesProvisioningViewProps {
  locale: AppLocale;
}

export function DevicesProvisioningView({ locale }: DevicesProvisioningViewProps) {
  const { access, hasPermission, offlineEnvelope, refreshAccessContext } = useAuth();
  const isArabic = locale === 'ar';
  const orgId = access?.activeOrganization?.id ?? '';
  const canProvision = hasPermission('device:provision');
  const branches = useMemo(() => access?.accessibleBranches ?? [], [access?.accessibleBranches]);

  const [devices, setDevices] = useState<DeviceRow[]>([]);
  const [branchId, setBranchId] = useState('');
  const effectiveBranchId = branchId || branches[0]?.id || '';
  const [deviceCode, setDeviceCode] = useState('POS-01');
  const [deviceName, setDeviceName] = useState('');
  const [platform, setPlatform] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [offlinePin, setOfflinePin] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  const loadDevices = useCallback(async () => {
    if (!orgId) return;
    try {
      const rows = await listDevices(orgId);
      setDevices(rows);
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'تعذر تحميل الأجهزة المسجلة.',
      });
    }
  }, [orgId]);

  useEffect(() => {
    let active = true;
    if (!orgId) return () => { active = false; };
    void listDevices(orgId)
      .then((rows) => {
        if (active) setDevices(rows);
      })
      .catch((err) => {
        if (active) {
          setFeedback({
            tone: 'error',
            text: err instanceof Error ? err.message : 'تعذر تحميل الأجهزة المسجلة.',
          });
        }
      });
    return () => {
      active = false;
    };
  }, [orgId]);

  const handleProvision = async (e: FormEvent) => {
    e.preventDefault();
    if (!access || !effectiveBranchId) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await provisionCurrentDeviceAndOfflinePin({
        access,
        branchId: effectiveBranchId,
        deviceCode,
        deviceName,
        platform,
        offlinePin,
      });
      setOfflinePin('');
      await Promise.all([loadDevices(), refreshAccessContext()]);
      setFeedback({
        tone: 'success',
        text: isArabic
          ? `تمت تهيئة الجهاز ${res.device.device_code} وحفظ حزمة Offline ورمز PIN المشفر (PBKDF2) داخل IndexedDB.`
          : `Device ${res.device.device_code} provisioned with PBKDF2 Offline PIN in IndexedDB.`,
      });
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'خطأ' });
    } finally {
      setBusy(false);
    }
  };

  const handlePing = async (device: DeviceRow) => {
    setFeedback(null);
    try {
      const ts = await pingDeviceHeartbeat(device.id);
      await loadDevices();
      setFeedback({
        tone: 'success',
        text: isArabic
          ? `تم تحديث نبضة الاتصال للجهاز ${device.device_code}: ${formatKhartoumDateTime(ts, locale)}`
          : `Heartbeat updated for ${device.device_code}.`,
      });
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'خطأ' });
    }
  };

  const handleToggle = async (device: DeviceRow) => {
    try {
      await toggleDeviceActiveStatus(device.id, !device.is_active);
      await loadDevices();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'خطأ' });
    }
  };

  const branchName = (id: string) => branches.find((b) => b.id === id)?.name ?? id;

  return (
    <div className="space-y-6">
      {feedback && (
        <AlertBanner tone={feedback.tone === 'success' ? 'success' : 'error'}>
          {feedback.text}
        </AlertBanner>
      )}

      {offlineEnvelope && (
        <Card title={isArabic ? 'حالة تهيئة هذا الجهاز للعمل دون إنترنت' : 'Current Browser Offline Provisioning'}>
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <div>
              <p className="font-mono font-semibold text-[var(--bm-fg)]">
                {offlineEnvelope.device_code} · {offlineEnvelope.branch_name}
              </p>
              <p className="mt-0.5 text-xs text-[var(--bm-fg-muted)]">
                {isArabic ? 'صلاحية الـ Offline PIN حتى:' : 'Valid until:'}{' '}
                {formatKhartoumDateTime(offlineEnvelope.offline_expires_at, locale)}
              </p>
            </div>
            <Badge tone="success" dot>
              {isArabic ? 'مهيأ بـ PBKDF2 + IndexedDB' : 'Provisioned'}
            </Badge>
          </div>
        </Card>
      )}

      {canProvision && (
        <Card
          title={isArabic ? 'تهيئة الجهاز الحالي وضبط Offline PIN' : 'Provision This Device & Offline PIN'}
          subtitle={
            isArabic
              ? 'يسجل بصمة المتصفح في جدول devices ويحمّل بيانات الفرع والأسعار إلى IndexedDB مع تشفير PIN محلياً.'
              : 'Registers browser fingerprint in devices and caches branch bootstrap + PBKDF2 PIN in IndexedDB.'
          }
        >
          <form onSubmit={(e) => void handleProvision(e)} className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            <FieldWrapper label={isArabic ? 'الفرع المرتبط' : 'Branch'}>
              <SelectInput
                required
                value={effectiveBranchId}
                onChange={(e) => setBranchId(e.target.value)}
              >
                <option value="">{isArabic ? '-- اختر الفرع --' : '-- Select --'}</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </SelectInput>
            </FieldWrapper>
            <FieldWrapper label={isArabic ? 'رمز الجهاز' : 'Device Code'}>
              <TextInput
                required
                value={deviceCode}
                onChange={(e) => setDeviceCode(e.target.value.toUpperCase())}
                placeholder="POS-01"
                className="font-mono"
              />
            </FieldWrapper>
            <FieldWrapper label={isArabic ? 'اسم الجهاز' : 'Device Name'}>
              <TextInput
                required
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                placeholder={isArabic ? 'كاشير الصالة الأمامية' : 'Front Counter POS'}
              />
            </FieldWrapper>
            <FieldWrapper label={isArabic ? 'نوع الجهاز' : 'Platform'}>
              <SelectInput
                value={platform}
                onChange={(e) => setPlatform(e.target.value as 'desktop' | 'tablet' | 'mobile')}
              >
                <option value="desktop">{isArabic ? 'كمبيوتر (Desktop)' : 'Desktop'}</option>
                <option value="tablet">{isArabic ? 'تابلت (Tablet)' : 'Tablet'}</option>
                <option value="mobile">{isArabic ? 'هاتف (Mobile)' : 'Mobile'}</option>
              </SelectInput>
            </FieldWrapper>
            <FieldWrapper
              label={isArabic ? 'رمز Offline PIN (4–8 أرقام)' : 'Offline PIN (4-8 digits)'}
              hint={isArabic ? 'لا يُخزن كنص صريح؛ يشتق بـ PBKDF2-SHA256.' : 'Hashed with PBKDF2-SHA256.'}
            >
              <TextInput
                type="password"
                inputMode="numeric"
                pattern="\d{4,8}"
                required
                value={offlinePin}
                onChange={(e) => setOfflinePin(e.target.value)}
                placeholder="1234"
                className="font-mono"
              />
            </FieldWrapper>
            <div className="flex items-end">
              <Button type="submit" disabled={busy || !effectiveBranchId} className="w-full">
                {busy
                  ? isArabic
                    ? 'جاري التهيئة...'
                    : 'Provisioning...'
                  : isArabic
                    ? 'تهيئة الجهاز وحفظ البيانات'
                    : 'Provision Device'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      <Card title={isArabic ? 'الأجهزة المسجلة وحالة الاتصال' : 'Registered Branch Devices'} noPadding>
        {devices.length === 0 ? (
          <p className="p-5 text-xs text-[var(--bm-fg-muted)]">
            {isArabic ? 'لا توجد أجهزة مهيأة بعد.' : 'No devices provisioned yet.'}
          </p>
        ) : (
          <div className="divide-y divide-[var(--bm-border-subtle)]">
            {devices.map((dev) => (
              <div
                key={dev.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm transition-colors hover:bg-[var(--bm-surface-subtle)]"
              >
                <div>
                  <p className="font-semibold text-[var(--bm-fg)]">
                    {dev.device_name}{' '}
                    <span className="font-mono text-xs font-normal text-[var(--bm-fg-subtle)]">
                      ({dev.device_code})
                    </span>
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--bm-fg-muted)]">
                    {branchName(dev.branch_id)} · {dev.platform} ·{' '}
                    {isArabic ? 'آخر نبضة:' : 'Last seen:'}{' '}
                    {dev.last_seen_at ? formatKhartoumDateTime(dev.last_seen_at, locale) : '—'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={dev.is_active ? 'success' : 'danger'} dot>
                    {dev.is_active ? (isArabic ? 'نشط' : 'Active') : isArabic ? 'معطل' : 'Disabled'}
                  </Badge>
                  <Button variant="secondary" size="sm" onClick={() => void handlePing(dev)}>
                    {isArabic ? 'فحص النبضة' : 'Heartbeat'}
                  </Button>
                  {canProvision && (
                    <Button variant="ghost" size="sm" onClick={() => void handleToggle(dev)}>
                      {dev.is_active
                        ? isArabic
                          ? 'تعطيل'
                          : 'Disable'
                        : isArabic
                          ? 'تفعيل'
                          : 'Enable'}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
