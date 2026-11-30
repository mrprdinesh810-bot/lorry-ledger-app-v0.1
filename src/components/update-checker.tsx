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
import { Download, RefreshCw } from "lucide-react";
import { toast } from "sonner";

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
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [downloaded, setDownloaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const api = (window as any).electronAPI;

    const unsub = api?.onUpdateEvent?.((ev: any) => {
      if (ev?.type === "progress") {
        setProgress(ev.percent ?? 0);
      } else if (ev?.type === "downloaded") {
        setDownloading(false);
        setDownloaded(true);
        setProgress(100);
        toast.success("Update downloaded! Click Restart & Install.");
      } else if (ev?.type === "error") {
        setDownloading(false);
        if (update?.downloadUrl && api?.openExternal) {
          api.openExternal(update.downloadUrl);
        } else {
          toast.error(ev?.message || "Auto-update failed");
        }
      }
    });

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
      if (typeof unsub === "function") unsub();
    };
  }, [update?.downloadUrl]);

  if (!update) return null;

  const handleUpdateNow = async () => {
    const api = (window as any).electronAPI;
    if (api?.startAutoUpdate) {
      setDownloading(true);
      setProgress(0);
      try {
        const res = await api.startAutoUpdate();
        if (res?.fallback) {
          setDownloading(false);
          if (update.downloadUrl && api?.openExternal) {
            api.openExternal(update.downloadUrl);
          }
          setOpen(false);
        }
      } catch {
        setDownloading(false);
        if (update.downloadUrl && api?.openExternal) {
          api.openExternal(update.downloadUrl);
        }
      }
    } else if (update.downloadUrl) {
      window.open(update.downloadUrl, "_blank");
      setOpen(false);
    }
  };

  const handleInstall = () => {
    const api = (window as any).electronAPI;
    api?.installAutoUpdate?.();
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New App Update Available (v{update.latestVersion})</DialogTitle>
          <DialogDescription>
            You are currently running v{update.currentVersion}. A newer version is ready.
          </DialogDescription>
        </DialogHeader>
        {update.notes && (
          <div className="max-h-48 overflow-auto rounded-md border bg-muted/40 p-3 text-sm whitespace-pre-wrap">
            {update.notes}
          </div>
        )}
        {downloading && (
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Downloading update…</span>
              <span>{progress}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
              <div
                className="h-full bg-primary transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={downloading}>
            Later
          </Button>
          {downloaded ? (
            <Button onClick={handleInstall}>
              <RefreshCw className="h-4 w-4 mr-2" />
              Restart &amp; Install Now
            </Button>
          ) : (
            <Button onClick={handleUpdateNow} disabled={downloading}>
              <Download className="h-4 w-4 mr-2" />
              {downloading ? `Downloading ${progress}%…` : "Update Now"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
