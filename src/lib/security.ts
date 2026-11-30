const SECURITY_KEY = "mr-ledger:security:v1";

export type SecuritySettings = {
  lockEnabled: boolean;
  passwordHash: string;
  windowsHelloEnabled: boolean;
  backupFolder: string;
  autoBackupToFolder: boolean;
  lastAutoBackupAt?: string;
};

const DEFAULT_SETTINGS: SecuritySettings = {
  lockEnabled: false,
  passwordHash: "",
  windowsHelloEnabled: false,
  backupFolder: "",
  autoBackupToFolder: false,
};

export function getSecuritySettings(): SecuritySettings {
  try {
    const raw = localStorage.getItem(SECURITY_KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {}
  return { ...DEFAULT_SETTINGS };
}

export function saveSecuritySettings(next: SecuritySettings) {
  try {
    localStorage.setItem(SECURITY_KEY, JSON.stringify(next));
  } catch {}
}

export async function hashPassword(password: string): Promise<string> {
  const encoded = new TextEncoder().encode("mr-ledger-salt:" + password);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  if (!hash) return false;
  const computed = await hashPassword(password);
  return computed === hash;
}
