import { deriveAesGcmKey, fromBase64, randomBytes, toBase64 } from "./crypto";

export const ENCRYPTED_BACKUP_FORMAT = "mr-ledger-encrypted-backup";
const BACKUP_VERSION = 1;
const BACKUP_ITERATIONS = 210_000;

export interface EncryptedBackupEnvelope {
  format: typeof ENCRYPTED_BACKUP_FORMAT;
  version: number;
  kdf: "PBKDF2-SHA256";
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
}

export function isEncryptedBackup(data: unknown): data is EncryptedBackupEnvelope {
  return Boolean(
    data &&
      typeof data === "object" &&
      (data as any).format === ENCRYPTED_BACKUP_FORMAT &&
      typeof (data as any).ciphertext === "string" &&
      typeof (data as any).salt === "string" &&
      typeof (data as any).iv === "string"
  );
}

export async function encryptBackupJson(plainJson: string, password: string): Promise<string> {
  if (password.length < 8) {
    throw new Error("Backup password must be at least 8 characters.");
  }
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await deriveAesGcmKey(password, salt, BACKUP_ITERATIONS);
  const encoded = new TextEncoder().encode(plainJson);
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    key,
    encoded
  );

  const envelope: EncryptedBackupEnvelope = {
    format: ENCRYPTED_BACKUP_FORMAT,
    version: BACKUP_VERSION,
    kdf: "PBKDF2-SHA256",
    iterations: BACKUP_ITERATIONS,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(encrypted)),
  };
  return JSON.stringify(envelope, null, 2);
}

export async function decryptBackupJson(
  envelope: EncryptedBackupEnvelope,
  password: string
): Promise<unknown> {
  if (envelope.version !== 1) {
    throw new Error(`Unsupported backup version: ${envelope.version}`);
  }
  const salt = fromBase64(envelope.salt);
  const iv = fromBase64(envelope.iv);
  const ciphertext = fromBase64(envelope.ciphertext);
  const key = await deriveAesGcmKey(
    password,
    salt,
    envelope.iterations || BACKUP_ITERATIONS
  );
  try {
    const plainBytes = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv as BufferSource },
      key,
      ciphertext as BufferSource
    );
    const jsonText = new TextDecoder().decode(plainBytes);
    return JSON.parse(jsonText);
  } catch {
    throw new Error("Incorrect backup password or corrupted backup file.");
  }
}
