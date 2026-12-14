import type { OfflineAuthEnvelope } from '../../types/auth';
import type { ProvisionedBootstrapCache } from '../../types/org';
import { generateUuidV7 } from '../../utils/uuid';
import { openLocalDatabase } from './indexedDb';

const PBKDF2_ITERATIONS = 100_000;
const BOOTSTRAP_META_DEVICE_FP_KEY = 'device_fingerprint';
const BOOTSTRAP_META_ACTIVE_OFFLINE_USER_KEY = 'active_offline_user_id';
const REF_CACHE_PROVISION_KEY = 'provisioned_bootstrap';

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.trim();
  const buffer = new ArrayBuffer(clean.length / 2);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export async function hashOfflinePin(
  pin: string,
  existingSaltHex?: string,
): Promise<{ hashHex: string; saltHex: string }> {
  const trimmedPin = pin.trim();
  if (!/^\d{4,8}$/.test(trimmedPin)) {
    throw new Error('Offline PIN must be 4 to 8 digits.');
  }

  let saltBytes: Uint8Array<ArrayBuffer>;
  if (existingSaltHex) {
    saltBytes = hexToBytes(existingSaltHex);
  } else {
    const saltBuffer = new ArrayBuffer(16);
    saltBytes = new Uint8Array(saltBuffer);
    crypto.getRandomValues(saltBytes);
  }

  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(trimmedPin),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  );

  return {
    hashHex: bytesToHex(new Uint8Array(derivedBits)),
    saltHex: bytesToHex(saltBytes),
  };
}

export async function verifyOfflinePinHash(
  pin: string,
  saltHex: string,
  expectedHashHex: string,
): Promise<boolean> {
  try {
    const { hashHex } = await hashOfflinePin(pin, saltHex);
    if (hashHex.length !== expectedHashHex.length) {
      return false;
    }
    let diff = 0;
    for (let i = 0; i < hashHex.length; i += 1) {
      diff |= hashHex.charCodeAt(i) ^ expectedHashHex.charCodeAt(i);
    }
    return diff === 0;
  } catch {
    return false;
  }
}

export async function getOrCreateLocalDeviceFingerprint(): Promise<string> {
  const db = await openLocalDatabase();
  const existing = await db.get('bootstrap_meta', BOOTSTRAP_META_DEVICE_FP_KEY);
  if (existing && typeof existing.value === 'string' && existing.value.length > 0) {
    return existing.value;
  }

  const fingerprint = `bm-dev-${generateUuidV7()}`;
  await db.put('bootstrap_meta', {
    key: BOOTSTRAP_META_DEVICE_FP_KEY,
    value: fingerprint,
    updated_at: new Date().toISOString(),
  });
  return fingerprint;
}

export async function saveProvisionedOfflineContext(
  envelope: OfflineAuthEnvelope,
  bootstrap: ProvisionedBootstrapCache,
): Promise<void> {
  const db = await openLocalDatabase();
  const tx = db.transaction(['auth_context', 'bootstrap_meta', 'reference_cache'], 'readwrite');

  await tx.objectStore('auth_context').put({
    user_id: envelope.user_id,
    payload: envelope,
    offline_expires_at: envelope.offline_expires_at,
  });

  await tx.objectStore('bootstrap_meta').put({
    key: BOOTSTRAP_META_ACTIVE_OFFLINE_USER_KEY,
    value: envelope.user_id,
    updated_at: new Date().toISOString(),
  });

  await tx.objectStore('reference_cache').put({
    entity_key: REF_CACHE_PROVISION_KEY,
    payload: bootstrap,
    updated_at: bootstrap.cached_at,
  });

  await tx.done;
}

export async function loadProvisionedOfflineContext(): Promise<{
  envelope: OfflineAuthEnvelope | null;
  bootstrap: ProvisionedBootstrapCache | null;
  isExpired: boolean;
}> {
  try {
    const db = await openLocalDatabase();
    const activeMeta = await db.get('bootstrap_meta', BOOTSTRAP_META_ACTIVE_OFFLINE_USER_KEY);
    if (!activeMeta || typeof activeMeta.value !== 'string') {
      return { envelope: null, bootstrap: null, isExpired: false };
    }

    const authRecord = await db.get('auth_context', activeMeta.value);
    const refRecord = await db.get('reference_cache', REF_CACHE_PROVISION_KEY);
    const envelope = (authRecord?.payload as OfflineAuthEnvelope | undefined) ?? null;
    const bootstrap = (refRecord?.payload as ProvisionedBootstrapCache | undefined) ?? null;

    if (!envelope) {
      return { envelope: null, bootstrap, isExpired: false };
    }

    const isExpired = new Date(envelope.offline_expires_at).getTime() <= Date.now();
    return { envelope, bootstrap, isExpired };
  } catch {
    return { envelope: null, bootstrap: null, isExpired: false };
  }
}

const BOOTSTRAP_META_PIN_LOCK_KEY = 'offline_pin_lockout';
const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCKOUT_MS = 5 * 60_000;

interface PinLockState {
  failedAttempts: number;
  lockedUntilMs: number | null;
}

async function readPinLockState(): Promise<PinLockState> {
  try {
    const db = await openLocalDatabase();
    const row = await db.get('bootstrap_meta', BOOTSTRAP_META_PIN_LOCK_KEY);
    const val = row?.value as Partial<PinLockState> | undefined;
    return {
      failedAttempts: typeof val?.failedAttempts === 'number' ? val.failedAttempts : 0,
      lockedUntilMs: typeof val?.lockedUntilMs === 'number' ? val.lockedUntilMs : null,
    };
  } catch {
    return { failedAttempts: 0, lockedUntilMs: null };
  }
}

async function writePinLockState(state: PinLockState): Promise<void> {
  try {
    const db = await openLocalDatabase();
    await db.put('bootstrap_meta', {
      key: BOOTSTRAP_META_PIN_LOCK_KEY,
      value: state,
      updated_at: new Date().toISOString(),
    });
  } catch {
    // ignore storage error
  }
}

export async function unlockWithOfflinePin(pin: string): Promise<{
  ok: boolean;
  envelope: OfflineAuthEnvelope | null;
  error?: string;
}> {
  const { envelope, isExpired } = await loadProvisionedOfflineContext();
  if (!envelope) {
    return { ok: false, envelope: null, error: 'لا توجد بيانات تهيئة مخزنة على هذا الجهاز.' };
  }
  if (isExpired) {
    return {
      ok: false,
      envelope: null,
      error: 'انتهت مدة صلاحية العمل دون إنترنت لهذا الجهاز؛ يلزم تسجيل الدخول بالإنترنت.',
    };
  }

  const nowMs = Date.now();
  const lockState = await readPinLockState();
  if (lockState.lockedUntilMs && lockState.lockedUntilMs > nowMs) {
    const remainingSec = Math.ceil((lockState.lockedUntilMs - nowMs) / 1000);
    const remainingMin = Math.max(1, Math.ceil(remainingSec / 60));
    return {
      ok: false,
      envelope: null,
      error: `تم قفل رمز PIN مؤقتاً بعد ${MAX_PIN_ATTEMPTS} محاولات خاطئة. يرجى المحاولة بعد ${remainingMin} دقيقة.`,
    };
  }

  const valid = await verifyOfflinePinHash(pin, envelope.pin_salt_hex, envelope.pin_hash_hex);
  if (!valid) {
    const nextAttempts = lockState.failedAttempts + 1;
    if (nextAttempts >= MAX_PIN_ATTEMPTS) {
      await writePinLockState({
        failedAttempts: 0,
        lockedUntilMs: nowMs + PIN_LOCKOUT_MS,
      });
      return {
        ok: false,
        envelope: null,
        error: `تم تجاوز الحد الأقصى (${MAX_PIN_ATTEMPTS} محاولات). تم قفل رمز PIN المحلي لمدة 5 دقائق.`,
      };
    }
    await writePinLockState({
      failedAttempts: nextAttempts,
      lockedUntilMs: null,
    });
    return {
      ok: false,
      envelope: null,
      error: `رمز PIN المحلي غير صحيح (تبقى ${MAX_PIN_ATTEMPTS - nextAttempts} محاولات).`,
    };
  }

  await writePinLockState({ failedAttempts: 0, lockedUntilMs: null });
  return { ok: true, envelope };
}
