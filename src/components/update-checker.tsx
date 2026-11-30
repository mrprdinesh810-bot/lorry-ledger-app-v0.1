import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Download } from "lucide-react";

const UPDATE_SOURCE_KEY = "mr-ledger:update-source";
export const DEFAULT_UPDATE_SOURCE = "mrprdinesh810-bot/lorry-ledger-app-v0.1";

export function getUpdateSource(): string {
  try {
    const saved = localStorage.getItem(UPDATE_SOURCE_KEY);
    return saved && saved.trim() ? saved : DEFAULT_UPDATE_SOURCE;
  } catch {
    return DEFAULT_UPDATE_SOURCE;
  }
}

export function setUpdateSource(url: string) {
  try {
    localStorage.setItem(UPDATE_SOURCE_KEY, url.trim());
  } catch {}
}

export function isNewerVersion(latest: string, current: string): boolean {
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

export type UpdateInfo = {
  currentVersion: string;
  latestVersion: string;
  downloadUrl: string;
  notes: string;
  hasUpdate: boolean;
};

export async function checkAppUpdate(sourceOverride?: string): Promise<UpdateInfo | null> {
  const api = (window as any).electronAPI;
  if (!api?.checkForUpdates) return null;
  const source = (sourceOverride ?? getUpdateSource()).trim();
  if (!source) return null;
  const res = await api.checkForUpdates(source);
  const hasUpdate =
    Boolean(res?.latestVersion) &&
    isNewerVersion(res.latestVersion, res.currentVersion || "1.0.0");
  return {
    currentVersion: res.currentVersion || "1.0.0",
    latestVersion: res.latestVersion || res.currentVersion || "1.0.0",
    downloadUrl: res.downloadUrl || "",
    notes: res.notes || "",
    hasUpdate,
  };
}

export function UpdateChecker() {
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const runCheck = async () => {
      if (!navigator.onLine) return;
      try {
        const res = await checkAppUpdate();
        if (!cancelled && res?.hasUpdate) {
          setUpdate(res);
          setOpen(true);
        }
      } catch {
        // Silent in background if offline or endpoint unreachable
      }
    };

    runCheck();
    window.addEventListener("online", runCheck);
    return () => {
      cancelled = true;
      window.removeEventListener("online", runCheck);
    };
  }, []);

  if (!update) return null;

  const handleDownload = () => {
    const api = (window as any).electronAPI;
    if (update.downloadUrl && api?.openExternal) {
      api.openExternal(update.downloadUrl);
    } else if (update.downloadUrl) {
      window.open(update.downloadUrl, "_blank");
    }
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New App Update Available (v{update.latestVersion})</DialogTitle>
          <DialogDescription>
            You are currently running v{update.currentVersion}. A newer version is available.
          </DialogDescription>
        </DialogHeader>
        {update.notes && (
          <div className="max-h-48 overflow-auto rounded-md border bg-muted/40 p-3 text-sm whitespace-pre-wrap">
            {update.notes}
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Later
          </Button>
          {update.downloadUrl && (
            <Button onClick={handleDownload}>
              <Download className="h-4 w-4 mr-2" />
              Download Update
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
