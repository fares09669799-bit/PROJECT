import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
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
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.tone === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {offlineEnvelope && (
        <Card title={isArabic ? 'حالة تهيئة هذا الجهاز للعمل دون إنترنت' : 'Current Browser Offline Provisioning'}>
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <div>
              <p className="font-bold text-stone-900">
                {offlineEnvelope.device_code} · {offlineEnvelope.branch_name}
              </p>
              <p className="text-xs text-stone-600">
                {isArabic ? 'صلاحية الـ Offline PIN حتى:' : 'Valid until:'}{' '}
                {formatKhartoumDateTime(offlineEnvelope.offline_expires_at, locale)}
              </p>
            </div>
            <Badge tone="success">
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
          <form onSubmit={(e) => void handleProvision(e)} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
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

      <Card title={isArabic ? 'الأجهزة المسجلة وحالة الاتصال' : 'Registered Branch Devices'}>
        {devices.length === 0 ? (
          <p className="text-sm text-stone-500">
            {isArabic ? 'لا توجد أجهزة مهيأة بعد.' : 'No devices provisioned yet.'}
          </p>
        ) : (
          <div className="space-y-3">
            {devices.map((dev) => (
              <div
                key={dev.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-100 bg-amber-50/30 p-3.5 text-sm"
              >
                <div>
                  <p className="font-bold text-stone-900">
                    {dev.device_name}{' '}
                    <span className="font-mono text-xs text-stone-500">({dev.device_code})</span>
                  </p>
                  <p className="text-xs text-stone-600">
                    {branchName(dev.branch_id)} · {dev.platform} ·{' '}
                    {isArabic ? 'آخر نبضة:' : 'Last seen:'}{' '}
                    {dev.last_seen_at ? formatKhartoumDateTime(dev.last_seen_at, locale) : '—'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={dev.is_active ? 'success' : 'danger'}>
                    {dev.is_active ? (isArabic ? 'نشط' : 'Active') : isArabic ? 'معطل' : 'Disabled'}
                  </Badge>
                  <Button variant="secondary" onClick={() => void handlePing(dev)}>
                    {isArabic ? 'فحص النبضة' : 'Heartbeat'}
                  </Button>
                  {canProvision && (
                    <Button variant="ghost" onClick={() => void handleToggle(dev)}>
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
