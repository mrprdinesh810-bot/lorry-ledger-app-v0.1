import type { PlatformAdapter } from "./types";
import { createAndroidPlatform } from "./android";
import { createElectronPlatform } from "./electron";
import { createWebPlatform } from "./web";

let cachedPlatform: PlatformAdapter | null = null;

export function isCapacitorNative(): boolean {
  if (typeof window === "undefined") return false;
  const cap = (window as any).Capacitor;
  return Boolean(cap?.isNativePlatform?.() || cap?.getPlatform?.() === "android");
}

export function isElectronApp(): boolean {
  return typeof window !== "undefined" && Boolean((window as any).electronAPI?.isElectron);
}

export function getPlatform(): PlatformAdapter {
  if (cachedPlatform) return cachedPlatform;
  if (isElectronApp()) {
    cachedPlatform = createElectronPlatform();
  } else if (isCapacitorNative()) {
    cachedPlatform = createAndroidPlatform();
  } else {
    cachedPlatform = createWebPlatform();
  }
  return cachedPlatform;
}

export function setPlatformAdapter(adapter: PlatformAdapter) {
  cachedPlatform = adapter;
}

export type { PlatformAdapter, PlatformType, NotificationScheduleItem, UpdateCheckResult } from "./types";
