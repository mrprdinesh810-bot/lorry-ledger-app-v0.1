import { getPlatform } from "@/platform";
import { generateRecoveryCode, hashSecretPbkdf2, verifySecretPbkdf2 } from "./crypto";

const SECURITY_KEY = "mr-ledger:security:v1";

export type AutoLockMinutes = 0 | 1 | 5;

export type SecuritySettings = {
  lockEnabled: boolean;
  passwordHash: string;
  recoveryCodeHash: string;
  windowsHelloEnabled: boolean;
  autoLockMinutes: AutoLockMinutes;
  hideRecentsAndScreenshots: boolean;
  failedAttempts: number;
  lockoutUntil: number; // epoch ms
  backupFolder: string;
  autoBackupToFolder: boolean;
  lastAutoBackupAt?: string;
};

const DEFAULT_SETTINGS: SecuritySettings = {
  lockEnabled: false,
  passwordHash: "",
  recoveryCodeHash: "",
  windowsHelloEnabled: false,
  autoLockMinutes: 0,
  hideRecentsAndScreenshots: false,
  failedAttempts: 0,
  lockoutUntil: 0,
  backupFolder: "",
  autoBackupToFolder: false,
};

let cachedSettings: SecuritySettings | null = null;

export async function hydrateSecuritySettings(): Promise<SecuritySettings> {
  try {
    const raw = await getPlatform().secureStorage.get(SECURITY_KEY);
    if (raw) {
      const parsed: SecuritySettings = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
      cachedSettings = parsed;
      await getPlatform().privacy.setScreenPrivacy(Boolean(parsed.hideRecentsAndScreenshots));
      return parsed;
    }
  } catch {
    // Fallback to defaults if unreadable
  }
  const fallback = { ...DEFAULT_SETTINGS };
  cachedSettings = fallback;
  return fallback;
}

export function getSecuritySettings(): SecuritySettings {
  if (cachedSettings) return cachedSettings;
  // Synchronous fallback for initial web/electron render before hydrate completes
  try {
    if (typeof localStorage !== "undefined" && getPlatform().type !== "android") {
      const raw = localStorage.getItem(SECURITY_KEY);
      if (raw) {
        const parsed: SecuritySettings = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
        cachedSettings = parsed;
        return parsed;
      }
    }
  } catch {}
  return { ...DEFAULT_SETTINGS };
}

export async function saveSecuritySettings(next: SecuritySettings): Promise<void> {
  cachedSettings = next;
  await getPlatform().secureStorage.set(SECURITY_KEY, JSON.stringify(next));
  await getPlatform().privacy.setScreenPrivacy(Boolean(next.hideRecentsAndScreenshots));
}

export async function hashPassword(password: string): Promise<string> {
  return hashSecretPbkdf2(password);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return verifySecretPbkdf2(password, hash);
}

export async function setupAppPassword(newPassword: string): Promise<{
  settings: SecuritySettings;
  recoveryCode: string;
}> {
  if (newPassword.length < 6) {
    throw new Error("Password must be at least 6 characters.");
  }
  const passwordHash = await hashSecretPbkdf2(newPassword);
  const recoveryCode = generateRecoveryCode();
  const recoveryCodeHash = await hashSecretPbkdf2(recoveryCode.replace(/-/g, "").toUpperCase());
  const current = getSecuritySettings();
  const next: SecuritySettings = {
    ...current,
    lockEnabled: true,
    passwordHash,
    recoveryCodeHash,
    failedAttempts: 0,
    lockoutUntil: 0,
  };
  await saveSecuritySettings(next);
  return { settings: next, recoveryCode };
}

export async function verifyAndTrackUnlockAttempt(password: string): Promise<{
  ok: boolean;
  remainingWaitSec: number;
  settings: SecuritySettings;
}> {
  const current = await hydrateSecuritySettings();
  const now = Date.now();
  if (current.lockoutUntil > now) {
    return {
      ok: false,
      remainingWaitSec: Math.ceil((current.lockoutUntil - now) / 1000),
      settings: current,
    };
  }

  const ok = await verifySecretPbkdf2(password, current.passwordHash);
  if (ok) {
    // Upgrade legacy SHA-256 hash to PBKDF2 transparently
    const upgradedHash = current.passwordHash.startsWith("pbkdf2_sha256$")
      ? current.passwordHash
      : await hashSecretPbkdf2(password);
    const next: SecuritySettings = {
      ...current,
      passwordHash: upgradedHash,
      failedAttempts: 0,
      lockoutUntil: 0,
    };
    await saveSecuritySettings(next);
    return { ok: true, remainingWaitSec: 0, settings: next };
  }

  const attempts = (current.failedAttempts || 0) + 1;
  let lockoutUntil = 0;
  let remainingWaitSec = 0;
  if (attempts >= 5) {
    const penaltySec = Math.min(3600, 30 * Math.pow(2, attempts - 5));
    lockoutUntil = now + penaltySec * 1000;
    remainingWaitSec = penaltySec;
  }
  const next: SecuritySettings = {
    ...current,
    failedAttempts: attempts,
    lockoutUntil,
  };
  await saveSecuritySettings(next);
  return { ok: false, remainingWaitSec, settings: next };
}

export async function resetPasswordWithRecoveryCode(
  code: string,
  newPassword: string
): Promise<{ settings: SecuritySettings; nextRecoveryCode: string }> {
  const current = await hydrateSecuritySettings();
  if (!current.recoveryCodeHash) {
    throw new Error("No recovery code is configured.");
  }
  const normalized = code.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  const valid = await verifySecretPbkdf2(normalized, current.recoveryCodeHash);
  if (!valid) {
    throw new Error("Invalid recovery code.");
  }
  const res = await setupAppPassword(newPassword);
  return { settings: res.settings, nextRecoveryCode: res.recoveryCode };
}
