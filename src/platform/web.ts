import type { NotificationScheduleItem, PlatformAdapter, PlatformPickedFile } from "./types";

const WEB_DB_KEY = "mr-transport-ledger:db:v1";

function isNewerVersion(latest: string, current: string): boolean {
  const a = latest.split(".").map((n) => parseInt(n, 10) || 0);
  const b = current.split(".").map((n) => parseInt(n, 10) || 0);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av > bv) return true;
    if (av < bv) return false;
  }
  return false;
}

export { isNewerVersion };

export function createWebPlatform(): PlatformAdapter {
  let scheduledTimers: number[] = [];

  return {
    type: "web",

    storage: {
      async readDb() {
        if (typeof localStorage === "undefined") return null;
        const raw = localStorage.getItem(WEB_DB_KEY);
        if (!raw) return null;
        return JSON.parse(raw);
      },
      async writeDb(data) {
        if (typeof localStorage === "undefined") return;
        localStorage.setItem(WEB_DB_KEY, JSON.stringify(data));
      },
    },

    files: {
      async exportJsonBackup(jsonString, filename) {
        const blob = new Blob([jsonString], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
        return { path: filename };
      },

      async importJsonBackup() {
        return new Promise((resolve, reject) => {
          const input = document.createElement("input");
          input.type = "file";
          input.accept = ".json,.mrledger,application/json";
          input.onchange = async () => {
            const file = input.files?.[0];
            if (!file) return resolve({ canceled: true });
            try {
              const text = await file.text();
              resolve({ text, name: file.name });
            } catch (err) {
              reject(err);
            }
          };
          input.oncancel = () => resolve({ canceled: true });
          input.click();
        });
      },

      async saveAndShareXlsx(bytes, filename) {
        const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
        const blob = new Blob([ab], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
        return { shared: false, path: filename };
      },

      async pickLedgerFile(): Promise<PlatformPickedFile | null> {
        return new Promise((resolve, reject) => {
          const input = document.createElement("input");
          input.type = "file";
          input.accept = ".xlsx,.xls,.csv,.txt";
          input.onchange = async () => {
            const file = input.files?.[0];
            if (!file) return resolve(null);
            try {
              const data = await file.arrayBuffer();
              resolve({ name: file.name, mimeType: file.type, data });
            } catch (err) {
              reject(err);
            }
          };
          input.oncancel = () => resolve(null);
          input.click();
        });
      },
    },

    biometrics: {
      async isAvailable() {
        return false;
      },
      async verify() {
        return false;
      },
    },

    secureStorage: {
      async get(key) {
        try {
          return typeof localStorage !== "undefined" ? localStorage.getItem(key) : null;
        } catch {
          return null;
        }
      },
      async set(key, value) {
        if (typeof localStorage !== "undefined") {
          localStorage.setItem(key, value);
        }
      },
      async remove(key) {
        if (typeof localStorage !== "undefined") {
          localStorage.removeItem(key);
        }
      },
    },

    notifications: {
      async requestPermission() {
        if (typeof Notification === "undefined") return false;
        if (Notification.permission === "granted") return true;
        const res = await Notification.requestPermission();
        return res === "granted";
      },
      async showNow(title, body) {
        if (typeof Notification !== "undefined" && Notification.permission === "granted") {
          new Notification(title, { body });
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

    privacy: {
      async setScreenPrivacy() {},
    },

    updates: {
      async getAppVersion() {
        return "1.0.2";
      },
      async checkForUpdates() {
        return null;
      },
      async openExternal(url) {
        window.open(url, "_blank", "noopener,noreferrer");
      },
    },

    lifecycle: {
      onBackground(cb) {
        const handler = () => {
          if (document.visibilityState === "hidden") cb();
        };
        document.addEventListener("visibilitychange", handler);
        return () => document.removeEventListener("visibilitychange", handler);
      },
      onBackButton() {
        return () => {};
      },
    },
  };
}
