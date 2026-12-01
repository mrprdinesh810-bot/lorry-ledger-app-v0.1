import type { NotificationScheduleItem, PlatformAdapter } from "./types";
import { createWebPlatform, isNewerVersion } from "./web";

export function createElectronPlatform(): PlatformAdapter {
  const web = createWebPlatform();
  const api = (window as any).electronAPI;
  let scheduledTimers: number[] = [];

  return {
    type: "electron",

    storage: {
      async readDb() {
        const res = await api.dbRead();
        if (res && typeof res === "object" && "ok" in res) {
          if (!res.ok) {
            throw new Error(res.error || "Failed to read desktop database.");
          }
          return res.exists ? res.data : null;
        }
        return res ?? null;
      },
      async writeDb(data) {
        const res = await api.dbWrite(data);
        if (res && res.ok === false) {
          throw new Error(res.error || "Failed to save desktop database.");
        }
      },
    },

    files: {
      async exportJsonBackup(jsonString) {
        const res = await api.exportBackup(jsonString);
        if (res?.canceled) return { canceled: true };
        return { path: res?.filePath };
      },

      async importJsonBackup() {
        const res = await api.importBackup();
        if (res?.canceled) return { canceled: true };
        return {
          text: typeof res?.data === "string" ? res.data : JSON.stringify(res?.data),
          name: res?.filePath,
        };
      },

      saveAndShareXlsx: web.files.saveAndShareXlsx,
      pickLedgerFile: web.files.pickLedgerFile,

      async chooseBackupFolder() {
        const res = await api.chooseBackupFolder();
        if (res?.canceled) return { canceled: true };
        return { folderPath: res?.folderPath };
      },

      async writeBackupToFolder(folderPath, _filename, jsonString) {
        const res = await api.writeBackupToFolder(folderPath, jsonString);
        if (res && res.ok === false) {
          throw new Error(res.error || "Failed to write auto-backup");
        }
        return { path: res?.filePath };
      },
    },

    biometrics: {
      async isAvailable() {
        if (!api?.checkWindowsHello) return false;
        const res = await api.checkWindowsHello();
        return Boolean(res?.available);
      },
      async verify(reason) {
        if (!api?.verifyWindowsHello) return false;
        const res = await api.verifyWindowsHello(reason);
        return Boolean(res?.verified);
      },
    },

    secureStorage: web.secureStorage,

    notifications: {
      async requestPermission() {
        return true;
      },
      async showNow(title, body) {
        if (api?.showNotification) {
          await api.showNotification(title, body);
        } else {
          await web.notifications.showNow(title, body);
        }
      },
      async schedule(items: NotificationScheduleItem[]) {
        scheduledTimers.forEach((id) => clearTimeout(id));
        scheduledTimers = [];
        const now = Date.now();
        for (const item of items) {
          const delay = item.at.getTime() - now;
          if (delay > 0 && delay <= 2_147_483_647) {
            const id = window.setTimeout(() => {
              this.showNow(item.title, item.body);
            }, delay);
            scheduledTimers.push(id);
          }
        }
      },
      async cancelAll() {
        scheduledTimers.forEach((id) => clearTimeout(id));
        scheduledTimers = [];
      },
    },

    privacy: web.privacy,

    updates: {
      async getAppVersion() {
        return (await api.getAppVersion?.()) || "1.0.2";
      },
      async checkForUpdates(sourceUrl) {
        const res = await api.checkForUpdates(sourceUrl);
        if (!res) return null;
        const currentVersion = res.currentVersion || "1.0.2";
        const latestVersion = res.latestVersion || currentVersion;
        return {
          currentVersion,
          latestVersion,
          downloadUrl: res.downloadUrl || "",
          notes: res.notes || "",
          hasUpdate: Boolean(res.latestVersion) && isNewerVersion(latestVersion, currentVersion),
        };
      },
      startAutoUpdate: () => api.startAutoUpdate(),
      installAutoUpdate: () => api.installAutoUpdate(),
      onUpdateEvent: (cb) => api.onUpdateEvent(cb),
      async openExternal(url) {
        await api.openExternal(url);
      },
    },

    lifecycle: web.lifecycle,
  };
}
