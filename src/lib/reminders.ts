import { supabase } from "@/integrations/supabase/client";
import { getPlatform } from "@/platform";
import type { NotificationScheduleItem } from "@/platform/types";
import { daysUntil, todayISO } from "./date";

const REMINDERS_KEY = "mr-ledger:reminders:v1";

export type ReminderSettings = {
  enabled: boolean;
  docExpiryDaysBefore: number;
  backupReminderEnabled: boolean;
  lastDesktopNotifiedDate?: string;
};

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  enabled: true,
  docExpiryDaysBefore: 30,
  backupReminderEnabled: true,
};

export async function getReminderSettings(): Promise<ReminderSettings> {
  try {
    const raw = await getPlatform().secureStorage.get(REMINDERS_KEY);
    if (raw) return { ...DEFAULT_REMINDER_SETTINGS, ...JSON.parse(raw) };
  } catch {}
  return { ...DEFAULT_REMINDER_SETTINGS };
}

export async function saveReminderSettings(next: ReminderSettings): Promise<void> {
  await getPlatform().secureStorage.set(REMINDERS_KEY, JSON.stringify(next));
}

function atNineAM(dateStr: string, offsetDays = 0): Date | null {
  const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) - offsetDays, 9, 0, 0);
}

/**
 * Checks lorry documents & driver licences and schedules/shows reminders
 * on both Android (LocalNotifications) and Windows Desktop (Electron Notification).
 */
export async function syncReminders(options?: { forceDesktopNotify?: boolean }): Promise<void> {
  const settings = await getReminderSettings();
  const platform = getPlatform();

  if (!settings.enabled) {
    await platform.notifications.cancelAll();
    return;
  }

  const [{ data: docs }, { data: drivers }, { data: lorries }] = await Promise.all([
    supabase.from("lorry_documents").select("id, lorry_id, doc_type, expiry_date"),
    supabase.from("drivers").select("id, name, license_expiry"),
    supabase.from("lorries").select("id, reg_number"),
  ]);

  const lorryMap = new Map((lorries ?? []).map((l: any) => [l.id, l.reg_number]));
  const now = new Date();
  const scheduleItems: NotificationScheduleItem[] = [];
  const urgentMessages: string[] = [];
  let nextId = 1001;

  for (const d of docs ?? []) {
    if (!d.expiry_date) continue;
    const reg = lorryMap.get(d.lorry_id) || "Lorry";
    const days = daysUntil(d.expiry_date);
    if (days <= settings.docExpiryDaysBefore) {
      urgentMessages.push(
        days < 0
          ? `${reg} ${d.doc_type} expired ${-days}d ago`
          : days === 0
            ? `${reg} ${d.doc_type} expires today`
            : `${reg} ${d.doc_type} expires in ${days}d`
      );
    }
    const offsets = Array.from(new Set([settings.docExpiryDaysBefore, 7, 0]));
    for (const offset of offsets) {
      const target = atNineAM(d.expiry_date, offset);
      if (target && target.getTime() > now.getTime()) {
        scheduleItems.push({
          id: nextId++,
          title: `${reg} — ${d.doc_type}`,
          body: offset === 0 ? "Document expires today." : `Document expires in ${offset} days.`,
          at: target,
        });
      }
    }
  }

  for (const drv of drivers ?? []) {
    if (!drv.license_expiry) continue;
    const days = daysUntil(drv.license_expiry);
    if (days <= settings.docExpiryDaysBefore) {
      urgentMessages.push(
        days < 0
          ? `${drv.name} licence expired ${-days}d ago`
          : days === 0
            ? `${drv.name} licence expires today`
            : `${drv.name} licence expires in ${days}d`
      );
    }
    const offsets = Array.from(new Set([settings.docExpiryDaysBefore, 7, 0]));
    for (const offset of offsets) {
      const target = atNineAM(drv.license_expiry, offset);
      if (target && target.getTime() > now.getTime()) {
        scheduleItems.push({
          id: nextId++,
          title: `Driver Licence — ${drv.name}`,
          body: offset === 0 ? "Driver licence expires today." : `Driver licence expires in ${offset} days.`,
          at: target,
        });
      }
    }
  }

  if (settings.backupReminderEnabled) {
    const nextWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7, 19, 0, 0);
    scheduleItems.push({
      id: 9999,
      title: "Backup Reminder",
      body: "Export a fresh backup of your MR Transport Ledger.",
      at: nextWeek,
    });
  }

  if (platform.type === "android") {
    const granted = await platform.notifications.requestPermission();
    if (granted) {
      await platform.notifications.schedule(scheduleItems.slice(0, 50));
    }
  } else {
    // Desktop Electron / Web: notify once per day when urgent expiries exist
    const today = todayISO();
    const shouldNotify =
      urgentMessages.length > 0 &&
      (options?.forceDesktopNotify || settings.lastDesktopNotifiedDate !== today);
    if (shouldNotify) {
      const granted = await platform.notifications.requestPermission();
      if (granted) {
        const summary =
          urgentMessages.length === 1
            ? urgentMessages[0]
            : `${urgentMessages.length} documents/licences need attention (${urgentMessages[0]}).`;
        await platform.notifications.showNow("Expiry Alert — MR Transport Ledger", summary);
        await saveReminderSettings({ ...settings, lastDesktopNotifiedDate: today });
      }
    }
  }
}
