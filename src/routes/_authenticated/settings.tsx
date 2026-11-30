import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  supabase,
  exportDatabaseJson,
  importDatabaseJson,
} from "@/integrations/supabase/client";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import {
  Download,
  Upload,
  Cloud,
  CloudUpload,
  CloudDownload,
  HardDrive,
  CheckCircle2,
  Unlink,
  RefreshCw,
  Lock,
  Fingerprint,
  FolderOpen,
} from "lucide-react";
import {
  checkAppUpdate,
  getUpdateSource,
  setUpdateSource,
} from "@/components/update-checker";
import {
  getSecuritySettings,
  saveSecuritySettings,
  hashPassword,
  type SecuritySettings,
} from "@/lib/security";

export const Route = createFileRoute("/_authenticated/settings")({
  component: SettingsPage,
});

const GDRIVE_CFG_KEY = "mr-ledger:gdrive-config";

type GDriveConfig = {
  clientId: string;
  clientSecret: string;
  accessToken?: string;
  refreshToken?: string;
  email?: string;
  lastSyncedAt?: string;
};

function loadGDriveConfig(): GDriveConfig {
  try {
    const raw = localStorage.getItem(GDRIVE_CFG_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { clientId: "", clientSecret: "" };
}

function saveGDriveConfig(cfg: GDriveConfig) {
  try {
    localStorage.setItem(GDRIVE_CFG_KEY, JSON.stringify(cfg));
  } catch {}
}

function SettingsPage() {
  const [fullName, setFullName] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  const [gdrive, setGdrive] = useState<GDriveConfig>(loadGDriveConfig);
  const [syncing, setSyncing] = useState(false);
  const [hasBundledGoogle, setHasBundledGoogle] = useState(false);
  const [showOAuthSetup, setShowOAuthSetup] = useState(false);
  const [restorePromptOpen, setRestorePromptOpen] = useState(false);
  const [backupModifiedTime, setBackupModifiedTime] = useState("");

  const [updateSourceInput, setUpdateSourceInput] = useState(getUpdateSource);
  const [appVersion, setAppVersion] = useState("1.0.0");
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const [security, setSecurity] = useState<SecuritySettings>(getSecuritySettings);
  const [newAppPwd, setNewAppPwd] = useState("");
  const [helloAvailable, setHelloAvailable] = useState(false);

  const electronAPI =
    typeof window !== "undefined" ? (window as any).electronAPI : undefined;

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from("profiles")
        .select("full_name")
        .eq("id", "local-user")
        .maybeSingle();
      setFullName(data?.full_name ?? "MR Transport");
      if (electronAPI?.getAppVersion) {
        const v = await electronAPI.getAppVersion();
        if (v) setAppVersion(v);
      }
      if (electronAPI?.googleDriveHasConfig) {
        const bundled = await electronAPI.googleDriveHasConfig();
        setHasBundledGoogle(Boolean(bundled));
        if (!bundled && !gdrive.clientId) setShowOAuthSetup(true);
      }
      if (electronAPI?.checkWindowsHello) {
        const hello = await electronAPI.checkWindowsHello();
        setHelloAvailable(Boolean(hello?.available));
      }
    })();
  }, []);

  const saveProfile = async () => {
    setSavingProfile(true);
    const { error } = await supabase
      .from("profiles")
      .update({ full_name: fullName })
      .eq("id", "local-user");
    setSavingProfile(false);
    if (error) toast.error(error.message);
    else toast.success("Business profile updated");
  };

  const handleLocalExport = async () => {
    try {
      const json = await exportDatabaseJson();
      if (electronAPI?.exportBackup) {
        const res = await electronAPI.exportBackup(json);
        if (!res?.canceled) toast.success("Backup saved successfully");
      } else {
        const blob = new Blob([json], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `mr-transport-backup-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
        toast.success("Backup downloaded");
      }
    } catch (err: any) {
      toast.error(err?.message || "Export failed");
    }
  };

  const handleLocalImport = async () => {
    try {
      if (electronAPI?.importBackup) {
        const res = await electronAPI.importBackup();
        if (res?.canceled) return;
        await importDatabaseJson(res.data);
        toast.success("Backup restored! Reloading data…");
        setTimeout(() => window.location.reload(), 600);
      } else {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = ".json,application/json";
        input.onchange = async () => {
          const file = input.files?.[0];
          if (!file) return;
          const text = await file.text();
          await importDatabaseJson(JSON.parse(text));
          toast.success("Backup restored! Reloading data…");
          setTimeout(() => window.location.reload(), 600);
        };
        input.click();
      }
    } catch (err: any) {
      toast.error(err?.message || "Invalid backup file");
    }
  };

  const connectGoogleDrive = async () => {
    if (!electronAPI?.googleDriveAuth) {
      toast.error("Google Drive OAuth is available in the Windows Desktop app.");
      return;
    }
    if (!hasBundledGoogle && !gdrive.clientId.trim()) {
      setShowOAuthSetup(true);
      toast.error("Enter your Google OAuth Client ID below first (or add it to electron/google-config.json).");
      return;
    }
    setSyncing(true);
    try {
      const res = await electronAPI.googleDriveAuth(
        gdrive.clientId.trim(),
        gdrive.clientSecret.trim()
      );
      const next: GDriveConfig = {
        ...gdrive,
        accessToken: res.access_token,
        refreshToken: res.refresh_token || gdrive.refreshToken,
        email: res.email || "Connected Google Account",
      };
      setGdrive(next);
      saveGDriveConfig(next);
      toast.success(`Connected Google Drive (${next.email})`);

      // Check if an existing backup exists in their Google Drive
      if (electronAPI?.googleDriveCheckBackup && res.access_token) {
        const check = await electronAPI.googleDriveCheckBackup(res.access_token);
        if (check?.found) {
          setBackupModifiedTime(check.modifiedTime || "");
          setRestorePromptOpen(true);
        }
      }
    } catch (err: any) {
      toast.error(err?.message || "Google Drive connection failed");
    } finally {
      setSyncing(false);
    }
  };

  const getValidAccessToken = async (): Promise<string> => {
    if (gdrive.refreshToken && electronAPI?.googleDriveRefresh && (hasBundledGoogle || gdrive.clientId)) {
      try {
        const refreshed = await electronAPI.googleDriveRefresh(
          gdrive.clientId.trim(),
          gdrive.clientSecret.trim(),
          gdrive.refreshToken
        );
        if (refreshed?.access_token) {
          const next = { ...gdrive, accessToken: refreshed.access_token };
          setGdrive(next);
          saveGDriveConfig(next);
          return refreshed.access_token;
        }
      } catch {
        // fallback to existing accessToken
      }
    }
    if (!gdrive.accessToken) throw new Error("Not connected to Google Drive");
    return gdrive.accessToken;
  };

  const backupToDrive = async () => {
    if (!electronAPI?.googleDriveBackup) return;
    setSyncing(true);
    try {
      const token = await getValidAccessToken();
      const json = await exportDatabaseJson();
      await electronAPI.googleDriveBackup(token, json);
      const next = { ...gdrive, lastSyncedAt: new Date().toISOString() };
      setGdrive(next);
      saveGDriveConfig(next);
      toast.success("Backed up to your Google Drive!");
    } catch (err: any) {
      toast.error(err?.message || "Google Drive backup failed");
    } finally {
      setSyncing(false);
    }
  };

  const restoreFromDrive = async () => {
    if (!electronAPI?.googleDriveRestore) return;
    setSyncing(true);
    try {
      const token = await getValidAccessToken();
      const res = await electronAPI.googleDriveRestore(token);
      await importDatabaseJson(res.data);
      toast.success("Restored from Google Drive! Reloading…");
      setTimeout(() => window.location.reload(), 600);
    } catch (err: any) {
      toast.error(err?.message || "Google Drive restore failed");
    } finally {
      setSyncing(false);
    }
  };

  const disconnectDrive = () => {
    const next: GDriveConfig = {
      clientId: gdrive.clientId,
      clientSecret: gdrive.clientSecret,
    };
    setGdrive(next);
    saveGDriveConfig(next);
    toast.success("Disconnected Google Drive");
  };

  const saveAppPassword = async () => {
    if (newAppPwd.length < 4) {
      toast.error("Password must be at least 4 characters.");
      return;
    }
    const passwordHash = await hashPassword(newAppPwd);
    const next: SecuritySettings = {
      ...security,
      lockEnabled: true,
      passwordHash,
    };
    setSecurity(next);
    saveSecuritySettings(next);
    setNewAppPwd("");
    toast.success("App password lock enabled.");
  };

  const disableAppLock = () => {
    const next: SecuritySettings = {
      ...security,
      lockEnabled: false,
      passwordHash: "",
      windowsHelloEnabled: false,
    };
    setSecurity(next);
    saveSecuritySettings(next);
    toast.success("App lock disabled.");
  };

  const toggleWindowsHello = (enabled: boolean) => {
    if (enabled && !security.lockEnabled) {
      toast.error("Set an App Password first (used as fallback).");
      return;
    }
    const next: SecuritySettings = { ...security, windowsHelloEnabled: enabled };
    setSecurity(next);
    saveSecuritySettings(next);
    toast.success(enabled ? "Fingerprint / Windows Hello unlock enabled." : "Fingerprint unlock disabled.");
  };

  const chooseBackupFolder = async () => {
    if (!electronAPI?.chooseBackupFolder) {
      toast.error("Folder selection is available in the Windows Desktop app.");
      return;
    }
    const res = await electronAPI.chooseBackupFolder();
    if (res?.canceled || !res?.folderPath) return;
    const next: SecuritySettings = {
      ...security,
      backupFolder: res.folderPath,
      autoBackupToFolder: true,
    };
    setSecurity(next);
    saveSecuritySettings(next);
    const json = await exportDatabaseJson();
    await electronAPI.writeBackupToFolder(res.folderPath, json);
    toast.success(`Auto-backup enabled to ${res.folderPath}`);
  };

  const toggleAutoBackup = async (enabled: boolean) => {
    if (enabled && !security.backupFolder) {
      await chooseBackupFolder();
      return;
    }
    const next: SecuritySettings = { ...security, autoBackupToFolder: enabled };
    setSecurity(next);
    saveSecuritySettings(next);
  };

  const handleCheckUpdate = async () => {
    if (!updateSourceInput.trim()) {
      toast.error("Enter a GitHub repo (owner/repo) or version.json URL first.");
      return;
    }
    setUpdateSource(updateSourceInput);
    setCheckingUpdate(true);
    try {
      const res = await checkAppUpdate(updateSourceInput);
      if (!res) {
        toast.info("Update check is available in the Windows Desktop app.");
      } else if (res.hasUpdate) {
        toast.success(`Update available: v${res.latestVersion}`, {
          action: res.downloadUrl
            ? {
                label: "Download",
                onClick: () => electronAPI?.openExternal?.(res.downloadUrl),
              }
            : undefined,
        });
      } else {
        toast.success(`You are on the latest version (v${res.currentVersion}).`);
      }
    } catch (err: any) {
      toast.error(err?.message || "Could not check for updates");
    } finally {
      setCheckingUpdate(false);
    }
  };

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Manage your offline ledger profile, local backups, and Google Drive sync.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Business Profile</CardTitle>
          <CardDescription>Displayed in your local ledger.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="fullName">Company / Owner Name</Label>
            <div className="flex gap-2">
              <Input
                id="fullName"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="MR Transport"
              />
              <Button onClick={saveProfile} disabled={savingProfile}>
                {savingProfile ? "Saving…" : "Save"}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Lock className="h-5 w-5" />
            Security &amp; App Lock
          </CardTitle>
          <CardDescription>
            Protect your ledger on this PC with a password (default) and optional Windows Hello
            fingerprint unlock.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="appPwd">
              {security.lockEnabled ? "Change App Password" : "Set App Password"}
            </Label>
            <div className="flex gap-2">
              <Input
                id="appPwd"
                type="password"
                value={newAppPwd}
                onChange={(e) => setNewAppPwd(e.target.value)}
                placeholder="Enter at least 4 characters"
              />
              <Button onClick={saveAppPassword}>
                {security.lockEnabled ? "Update Password" : "Enable Lock"}
              </Button>
              {security.lockEnabled && (
                <Button variant="ghost" onClick={disableAppLock}>
                  Disable
                </Button>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between rounded-md border p-3">
            <div className="flex items-center gap-2.5">
              <Fingerprint className="h-5 w-5 text-muted-foreground" />
              <div>
                <div className="text-sm font-medium">Fingerprint / Windows Hello Unlock</div>
                <div className="text-xs text-muted-foreground">
                  {helloAvailable
                    ? "Windows Hello is available on this PC."
                    : "Requires Windows Hello (Fingerprint/PIN) configured in Windows Settings."}
                </div>
              </div>
            </div>
            <Switch
              checked={security.windowsHelloEnabled}
              onCheckedChange={toggleWindowsHello}
              disabled={!helloAvailable && !security.windowsHelloEnabled}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <HardDrive className="h-5 w-5" />
            Local Storage &amp; Backup Folder
          </CardTitle>
          <CardDescription>
            Primary data is stored locally on this PC. Choose a backup folder for automatic backups,
            or export/restore a `.json` file manually.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between rounded-md border p-3 gap-3">
            <div className="min-w-0">
              <div className="text-sm font-medium">Auto-Backup to Chosen Folder</div>
              <div className="text-xs text-muted-foreground truncate">
                {security.backupFolder || "No backup folder chosen yet"}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button variant="outline" size="sm" onClick={chooseBackupFolder}>
                <FolderOpen className="h-4 w-4 mr-1.5" />
                Choose Folder
              </Button>
              <Switch
                checked={security.autoBackupToFolder}
                onCheckedChange={toggleAutoBackup}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <Button variant="outline" onClick={handleLocalExport}>
              <Download className="h-4 w-4 mr-2" />
              Export Backup (.json)
            </Button>
            <Button variant="outline" onClick={handleLocalImport}>
              <Upload className="h-4 w-4 mr-2" />
              Restore from File
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Cloud className="h-5 w-5" />
            Google Account &amp; Drive Sync
          </CardTitle>
          <CardDescription>
            Sign in with Google to connect your Google Drive and back up or restore your ledger
            (`mr-transport-ledger-backup.json`).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {gdrive.accessToken ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between rounded-md border p-3 bg-muted/40">
                <div className="flex items-center gap-2 text-sm">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <span>
                    Connected as <strong>{gdrive.email || "Google User"}</strong>
                  </span>
                </div>
                {gdrive.lastSyncedAt && (
                  <span className="text-xs text-muted-foreground">
                    Last backup: {new Date(gdrive.lastSyncedAt).toLocaleString()}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button onClick={backupToDrive} disabled={syncing}>
                  <CloudUpload className="h-4 w-4 mr-2" />
                  {syncing ? "Syncing…" : "Back up to Google Drive"}
                </Button>
                <Button variant="outline" onClick={restoreFromDrive} disabled={syncing}>
                  <CloudDownload className="h-4 w-4 mr-2" />
                  Restore from Google Drive
                </Button>
                <Button variant="ghost" onClick={disconnectDrive} disabled={syncing}>
                  <Unlink className="h-4 w-4 mr-2" />
                  Disconnect
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <Button onClick={connectGoogleDrive} disabled={syncing}>
                <Cloud className="h-4 w-4 mr-2" />
                {syncing ? "Connecting to Google…" : "Continue with Google (Connect Drive)"}
              </Button>
              {!hasBundledGoogle && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowOAuthSetup((v) => !v)}
                    className="text-xs text-muted-foreground hover:underline"
                  >
                    {showOAuthSetup ? "Hide OAuth Client setup" : "Configure Google OAuth Client ID"}
                  </button>
                </div>
              )}
              {showOAuthSetup && (
                <div className="grid sm:grid-cols-2 gap-3 pt-2 border-t">
                  <div className="space-y-1.5">
                    <Label htmlFor="gClientId">Google OAuth Client ID (Desktop)</Label>
                    <Input
                      id="gClientId"
                      value={gdrive.clientId}
                      onChange={(e) => {
                        const next = { ...gdrive, clientId: e.target.value };
                        setGdrive(next);
                        saveGDriveConfig(next);
                      }}
                      placeholder="xxxx.apps.googleusercontent.com"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="gClientSecret">Client Secret (optional for Desktop)</Label>
                    <Input
                      id="gClientSecret"
                      type="password"
                      value={gdrive.clientSecret}
                      onChange={(e) => {
                        const next = { ...gdrive, clientSecret: e.target.value };
                        setGdrive(next);
                        saveGDriveConfig(next);
                      }}
                      placeholder="GOCSPX-..."
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <RefreshCw className="h-5 w-5" />
            App Updates (Online)
          </CardTitle>
          <CardDescription>
            Current version: <strong>v{appVersion}</strong>. When connected to the internet, the
            app automatically checks for updates and shows a popup if a newer version is published.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="updateSource">GitHub Repo (owner/repo) or version.json URL</Label>
            <div className="flex gap-2">
              <Input
                id="updateSource"
                value={updateSourceInput}
                onChange={(e) => {
                  setUpdateSourceInput(e.target.value);
                  setUpdateSource(e.target.value);
                }}
                placeholder="e.g. yourname/mr-transport-ledger"
              />
              <Button variant="outline" onClick={handleCheckUpdate} disabled={checkingUpdate}>
                <RefreshCw className="h-4 w-4 mr-2" />
                {checkingUpdate ? "Checking…" : "Check Now"}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <AlertDialog open={restorePromptOpen} onOpenChange={setRestorePromptOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Google Drive Backup Found</AlertDialogTitle>
            <AlertDialogDescription>
              A backup (`mr-transport-ledger-backup.json`) was found in your Google Drive
              {backupModifiedTime
                ? ` (last updated ${new Date(backupModifiedTime).toLocaleString()})`
                : ""}
              . Would you like to restore it now, or keep your current local data?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep Local Data</AlertDialogCancel>
            <AlertDialogAction onClick={restoreFromDrive}>
              Restore from Google Drive
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
