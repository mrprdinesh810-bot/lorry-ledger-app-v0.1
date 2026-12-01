import { beforeEach, describe, expect, it } from "vitest";
import { setPlatformAdapter } from "@/platform";
import { createWebPlatform } from "@/platform/web";
import { decryptBackupJson, encryptBackupJson, isEncryptedBackup } from "../backup-crypto";
import {
  resetPasswordWithRecoveryCode,
  setupAppPassword,
  verifyAndTrackUnlockAttempt,
} from "../security";

describe("security & encrypted backups", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    const web = createWebPlatform();
    setPlatformAdapter({
      ...web,
      secureStorage: {
        async get(k) {
          return store.get(k) ?? null;
        },
        async set(k, v) {
          store.set(k, v);
        },
        async remove(k) {
          store.delete(k);
        },
      },
    });
  });

  it("hashes password with PBKDF2, verifies, and locks out after 5 failures", async () => {
    const { recoveryCode } = await setupAppPassword("secret123");
    expect(recoveryCode).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);

    const good = await verifyAndTrackUnlockAttempt("secret123");
    expect(good.ok).toBe(true);

    for (let i = 0; i < 4; i++) {
      const bad = await verifyAndTrackUnlockAttempt("wrong");
      expect(bad.ok).toBe(false);
      expect(bad.remainingWaitSec).toBe(0);
    }

    const fifth = await verifyAndTrackUnlockAttempt("wrong");
    expect(fifth.ok).toBe(false);
    expect(fifth.remainingWaitSec).toBeGreaterThanOrEqual(29);

    // Recovery code resets password
    const reset = await resetPasswordWithRecoveryCode(recoveryCode, "newpass456");
    expect(reset.settings.lockEnabled).toBe(true);
    const afterReset = await verifyAndTrackUnlockAttempt("newpass456");
    expect(afterReset.ok).toBe(true);
  });

  it("encrypts and decrypts backup JSON with AES-GCM and rejects wrong password", async () => {
    const sample = JSON.stringify({ version: 1, updated_at: "2026-12-01T00:00:00Z", tables: { lorries: [] } });
    const encryptedText = await encryptBackupJson(sample, "backupPass99");
    const parsedEnvelope = JSON.parse(encryptedText);
    expect(isEncryptedBackup(parsedEnvelope)).toBe(true);

    const decrypted = await decryptBackupJson(parsedEnvelope, "backupPass99");
    expect(decrypted).toEqual(JSON.parse(sample));

    await expect(decryptBackupJson(parsedEnvelope, "wrongPassword")).rejects.toThrow();
  });
});
