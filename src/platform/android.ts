import { App } from "@capacitor/app";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { LocalNotifications } from "@capacitor/local-notifications";
import { Share } from "@capacitor/share";
import { registerPlugin } from "@capacitor/core";
import { BiometricAuth } from "@aparajita/capacitor-biometric-auth";
import { SecureStorage } from "@aparajita/capacitor-secure-storage";
import { FilePicker } from "@capawesome/capacitor-file-picker";
import { readSqliteDb, writeSqliteDb } from "./sqlite-engine";
import type { NotificationScheduleItem, PlatformAdapter, PlatformPickedFile } from "./types";
import { isNewerVersion } from "./web";

const PrivacyPlugin = registerPlugin<{
  setScreenPrivacy(opts: { enabled: boolean }): Promise<void>;
}>("PrivacyPlugin");

const AppUpdaterPlugin = registerPlugin<{
  downloadAndInstall(opts: { apkUrl: string; sha256Url?: string }): Promise<{ ok: boolean }>;
}>("AppUpdaterPlugin");

const GITHUB_LATEST_URL =
  "https://api.github.com/repos/mrprdinesh810-bot/lorry-ledger-app-v0.1/releases/latest";

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function base64ToUtf8(b64: string): string {
  return new TextDecoder().decode(base64ToArrayBuffer(b64));
}

export function createAndroidPlatform(): PlatformAdapter {
  return {
    type: "android",

    storage: {
      readDb: readSqliteDb,
      writeDb: (data) => writeSqliteDb(data as any),
    },

    files: {
      async exportJsonBackup(jsonString, filename) {
        const res = await Filesystem.writeFile({
          path: filename,
          data: jsonString,
          directory: Directory.Cache,
          encoding: Encoding.UTF8,
        });
        await Share.share({
          title: "MR Transport Ledger Backup",
          url: res.uri,
          dialogTitle: "Save or share backup",
        });
        return { path: res.uri };
      },

      async importJsonBackup() {
        const picked = await FilePicker.pickFiles({
          limit: 1,
          readData: true,
        });
        const file = picked.files[0];
        if (!file) return { canceled: true };
        if (!file.data) throw new Error("Could not read selected file.");
        return {
          text: base64ToUtf8(file.data),
          name: file.name,
        };
      },

      async saveAndShareXlsx(bytes, filename) {
        const res = await Filesystem.writeFile({
          path: filename,
          data: bytesToBase64(bytes),
          directory: Directory.Cache,
        });
        await Share.share({
          title: filename,
          url: res.uri,
          dialogTitle: "Share Excel report",
        });
        return { shared: true, path: res.uri };
      },

      async pickLedgerFile(): Promise<PlatformPickedFile | null> {
        const picked = await FilePicker.pickFiles({
          limit: 1,
          readData: true,
        });
        const file = picked.files[0];
        if (!file || !file.data) return null;
        return {
          name: file.name,
          mimeType: file.mimeType,
          data: base64ToArrayBuffer(file.data),
        };
      },

      async chooseBackupFolder() {
        const res = await FilePicker.pickDirectory();
        if (!res?.path) return { canceled: true };
        return { folderPath: res.path };
      },

      async writeBackupToFolder(folderPath, filename, jsonString) {
        const target = folderPath.endsWith("/") ? `${folderPath}${filename}` : `${folderPath}/${filename}`;
        await Filesystem.writeFile({
          path: target,
          data: jsonString,
          encoding: Encoding.UTF8,
        });
        return { path: target };
      },
    },

    biometrics: {
      async isAvailable() {
        try {
          const res = await BiometricAuth.checkBiometry();
          return Boolean(res.isAvailable);
        } catch {
          return false;
        }
      },
      async verify(reason) {
        try {
          await BiometricAuth.authenticate({
            reason,
            cancelTitle: "Use Password",
            allowDeviceCredential: false,
          });
          return true;
        } catch {
          return false;
        }
      },
    },

    secureStorage: {
      async get(key) {
        return SecureStorage.getItem(key);
      },
      async set(key, value) {
        await SecureStorage.setItem(key, value);
      },
      async remove(key) {
        await SecureStorage.removeItem(key);
      },
    },

    notifications: {
      async requestPermission() {
        const res = await LocalNotifications.requestPermissions();
        return res.display === "granted";
      },
      async showNow(title, body) {
        await LocalNotifications.schedule({
          notifications: [
            {
              id: Math.floor(Date.now() % 2_000_000_000),
              title,
              body,
              schedule: { at: new Date(Date.now() + 1000) },
            },
          ],
        });
      },
      async schedule(items: NotificationScheduleItem[]) {
        const pending = await LocalNotifications.getPending();
        if (pending.notifications.length > 0) {
          await LocalNotifications.cancel({ notifications: pending.notifications });
        }
        if (items.length === 0) return;
        await LocalNotifications.schedule({
          notifications: items.map((item) => ({
            id: item.id,
            title: item.title,
            body: item.body,
            schedule: { at: item.at, allowWhileIdle: true },
          })),
        });
      },
      async cancelAll() {
        const pending = await LocalNotifications.getPending();
        if (pending.notifications.length > 0) {
          await LocalNotifications.cancel({ notifications: pending.notifications });
        }
      },
    },

    privacy: {
      async setScreenPrivacy(enabled) {
        try {
          await PrivacyPlugin.setScreenPrivacy({ enabled });
        } catch {
          // Native plugin registered in Android MainActivity
        }
      },
    },

    updates: {
      async getAppVersion() {
        const info = await App.getInfo();
        return info.version || "1.0.2";
      },
      async checkForUpdates() {
        const info = await App.getInfo();
        const currentVersion = info.version || "1.0.2";
        const resp = await fetch(GITHUB_LATEST_URL, {
          headers: { Accept: "application/vnd.github+json" },
        });
        if (!resp.ok) throw new Error(`GitHub check failed (HTTP ${resp.status})`);
        const data = await resp.json();
        const latestVersion = String(data.tag_name || "").replace(/^v/i, "") || currentVersion;
        const assets: any[] = Array.isArray(data.assets) ? data.assets : [];
        const apkAsset = assets.find((a) => /\.apk$/i.test(String(a?.name || "")));
        const shaAsset = assets.find((a) => /\.sha256$/i.test(String(a?.name || "")));
        return {
          currentVersion,
          latestVersion,
          downloadUrl: apkAsset?.browser_download_url || data.html_url || "",
          sha256Url: shaAsset?.browser_download_url || "",
          notes: String(data.body || ""),
          hasUpdate: isNewerVersion(latestVersion, currentVersion),
        };
      },
      async startAutoUpdate(downloadUrl, sha256Url) {
        if (!downloadUrl || !/\.apk(\?|$)/i.test(downloadUrl)) {
          return { fallback: true, reason: "No APK asset found in release." };
        }
        await AppUpdaterPlugin.downloadAndInstall({ apkUrl: downloadUrl, sha256Url });
        return { ok: true };
      },
      async openExternal(url) {
        window.open(url, "_system");
      },
    },

    lifecycle: {
      onBackground(cb) {
        let removed = false;
        const handlePromise = App.addListener("appStateChange", ({ isActive }) => {
          if (!isActive) cb();
        });
        return () => {
          if (!removed) {
            removed = true;
            handlePromise.then((h) => h.remove());
          }
        };
      },
      onBackButton(cb) {
        let removed = false;
        const handlePromise = App.addListener("backButton", ({ canGoBack }) => {
          const handled = cb();
          if (!handled) {
            if (canGoBack) window.history.back();
            else App.exitApp();
          }
        });
        return () => {
          if (!removed) {
            removed = true;
            handlePromise.then((h) => h.remove());
          }
        };
      },
    },
  };
}
