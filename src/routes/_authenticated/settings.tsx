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
  Bell,
  Shield,
  Sun,
  Info,
} from "lucide-react";
import {
  checkAppUpdate,
  getUpdateSource,
  setUpdateSource,
} from "@/components/update-checker";
import {
  getSecuritySettings,
  hydrateSecuritySettings,
  saveSecuritySettings,
  setupAppPassword,
  verifyPassword,
  type AutoLockMinutes,
  type SecuritySettings,
} from "@/lib/security";
import { decryptBackupJson, encryptBackupJson, isEncryptedBackup } from "@/lib/backup-crypto";
import { applyTheme, getSavedTheme, type ThemeMode } from "@/lib/theme";
import {
  DEFAULT_REMINDER_SETTINGS,
  getReminderSettings,
  saveReminderSettings,
  syncReminders,
  type ReminderSettings,
} from "@/lib/reminders";
import { todayISO } from "@/lib/date";
import { getPlatform } from "@/platform";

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
  const [shownRecoveryCode, setShownRecoveryCode] = useState("");
  const [helloAvailable, setHelloAvailable] = useState(false);

  const [theme, setTheme] = useState<ThemeMode>(getSavedTheme);
  const [reminders, setReminders] = useState<ReminderSettings>(DEFAULT_REMINDER_SETTINGS);

  const [backupPwd, setBackupPwd] = useState("");
  const [backupDialogOpen, setBackupDialogOpen] = useState(false);
  const [restoreDecryptOpen, setRestoreDecryptOpen] = useState(false);
  const [pendingRestoreRaw, setPendingRestoreRaw] = useState<any>(null);
  const [restorePwd, setRestorePwd] = useState("");
  const [restoreAppPwd, setRestoreAppPwd] = useState("");

  const platform = getPlatform();
  const isAndroid = platform.type === "android";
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
      const [sec, rem, ver, bioAvail] = await Promise.all([
        hydrateSecuritySettings(),
        getReminderSettings(),
        platform.updates.getAppVersion(),
        platform.biometrics.isAvailable(),
      ]);
      setSecurity(sec);
      setReminders(rem);
      if (ver) setAppVersion(ver);
      setHelloAvailable(bioAvail);

      if (electronAPI?.googleDriveHasConfig) {
        const bundled = await electronAPI.googleDriveHasConfig();
        setHasBundledGoogle(Boolean(bundled));
        if (!bundled && !gdrive.clientId) setShowOAuthSetup(true);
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
      const res = await platform.files.exportJsonBackup(
        json,
        `mr-transport-backup-${todayISO()}.json`
      );
      if (!res?.canceled) toast.success("Backup saved successfully");
    } catch (err: any) {
      toast.error(err?.message || "Export failed");
    }
  };

  const handleProtectedExport = async () => {
    if (backupPwd.length < 8) {
      toast.error("Backup password must be at least 8 characters.");
      return;
    }
    try {
      const json = await exportDatabaseJson();
      const encrypted = await encryptBackupJson(json, backupPwd);
      const res = await platform.files.exportJsonBackup(
        encrypted,
        `mr-transport-backup-${todayISO()}.mrledger`
      );
      if (!res?.canceled) {
        toast.success("Protected backup exported");
        setBackupDialogOpen(false);
        setBackupPwd("");
      }
    } catch (err: any) {
      toast.error(err?.message || "Protected export failed");
    }
  };

  const handleLocalImport = async () => {
    try {
      const res = await platform.files.importJsonBackup();
      if (res?.canceled || !res?.text) return;
      const parsed = JSON.parse(res.text);
      if (isEncryptedBackup(parsed) || security.lockEnabled) {
        setPendingRestoreRaw(parsed);
        setRestorePwd("");
        setRestoreAppPwd("");
        setRestoreDecryptOpen(true);
        return;
      }
      await importDatabaseJson(parsed);
      toast.success("Backup restored! Reloading data…");
      setTimeout(() => window.location.reload(), 600);
    } catch (err: any) {
      toast.error(err?.message || "Invalid backup file");
    }
  };

  const confirmRestoreBackup = async () => {
    if (!pendingRestoreRaw) return;
    try {
      if (security.lockEnabled) {
        const ok = await verifyPassword(restoreAppPwd, security.passwordHash);
        if (!ok) {
          toast.error("Incorrect app password.");
          return;
        }
      }
      let dataToImport = pendingRestoreRaw;
      if (isEncryptedBackup(pendingRestoreRaw)) {
        if (!restorePwd) {
          toast.error("Enter the backup password.");
          return;
        }
        dataToImport = await decryptBackupJson(pendingRestoreRaw, restorePwd);
      }
      await importDatabaseJson(dataToImport);
      setRestoreDecryptOpen(false);
      setPendingRestoreRaw(null);
      toast.success("Backup restored! Reloading data…");
      setTimeout(() => window.location.reload(), 600);
    } catch (err: any) {
      toast.error(err?.message || "Restore failed");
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
    if (newAppPwd.length < 6) {
      toast.error("Password must be at least 6 characters.");
      return;
    }
    const { settings: next, recoveryCode } = await setupAppPassword(newAppPwd);
    setSecurity(next);
    setNewAppPwd("");
    setShownRecoveryCode(recoveryCode);
    toast.success("App password lock enabled. Save your recovery code!");
  };

  const disableAppLock = async () => {
    const next: SecuritySettings = {
      ...security,
      lockEnabled: false,
      passwordHash: "",
      recoveryCodeHash: "",
      windowsHelloEnabled: false,
      failedAttempts: 0,
      lockoutUntil: 0,
    };
    setSecurity(next);
    setShownRecoveryCode("");
    await saveSecuritySettings(next);
    toast.success("App lock disabled.");
  };

  const toggleWindowsHello = async (enabled: boolean) => {
    if (enabled && !security.lockEnabled) {
      toast.error("Set an App Password first (used as fallback).");
      return;
    }
    const next: SecuritySettings = { ...security, windowsHelloEnabled: enabled };
    setSecurity(next);
    await saveSecuritySettings(next);
    toast.success(enabled ? "Biometric unlock enabled." : "Biometric unlock disabled.");
  };

  const chooseBackupFolder = async () => {
    if (!platform.files.chooseBackupFolder) {
      toast.error("Folder selection is not available on this device.");
      return;
    }
    const res = await platform.files.chooseBackupFolder();
    if (res?.canceled || !res?.folderPath) return;
    const next: SecuritySettings = {
      ...security,
      backupFolder: res.folderPath,
      autoBackupToFolder: true,
    };
    setSecurity(next);
    await saveSecuritySettings(next);
    const json = await exportDatabaseJson();
    await platform.files.writeBackupToFolder?.(
      res.folderPath,
      "mr-transport-ledger-backup.json",
      json
    );
    toast.success(`Auto-backup enabled to ${res.folderPath}`);
  };

  const toggleAutoBackup = async (enabled: boolean) => {
    if (enabled && !security.backupFolder) {
      await chooseBackupFolder();
      return;
    }
    const next: SecuritySettings = { ...security, autoBackupToFolder: enabled };
    setSecurity(next);
    await saveSecuritySettings(next);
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
    <div className="p-4 md:p-6 max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-xl md:text-2xl font-semibold">Settings</h1>
        <p className="text-sm text-muted-foreground">
          {isAndroid
            ? "Manage your offline ledger, security, reminders, and encrypted backups."
            : "Manage your offline ledger profile, security, notifications, backups, and Google Drive sync."}
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sun className="h-5 w-5" />
            Appearance
          </CardTitle>
          <CardDescription>Choose Light, Dark, or follow your device theme.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            {(["system", "light", "dark"] as ThemeMode[]).map((mode) => (
              <Button
                key={mode}
                type="button"
                variant={theme === mode ? "default" : "outline"}
                className="min-h-11 capitalize"
                onClick={() => {
                  setTheme(mode);
                  applyTheme(mode);
                }}
              >
                {mode === "system" ? "Same as device" : mode}
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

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
            Protect your ledger with a PBKDF2 password (min 6 characters), recovery code, and optional biometric unlock.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="appPwd">
              {security.lockEnabled ? "Change App Password" : "Set App Password"}
            </Label>
            <div className="flex flex-wrap gap-2">
              <Input
                id="appPwd"
                type="password"
                value={newAppPwd}
                onChange={(e) => setNewAppPwd(e.target.value)}
                placeholder="Enter at least 6 characters"
                className="flex-1 min-w-[180px]"
              />
              <Button className="min-h-10" onClick={saveAppPassword}>
                {security.lockEnabled ? "Update Password" : "Enable Lock"}
              </Button>
              {security.lockEnabled && (
                <Button variant="ghost" className="min-h-10" onClick={disableAppLock}>
                  Disable
                </Button>
              )}
            </div>
          </div>

          {shownRecoveryCode && (
            <div className="rounded-md border border-amber-500/50 bg-amber-500/10 p-3 space-y-1">
              <div className="text-xs font-medium">Save your Recovery Code (shown once)</div>
              <div className="font-mono text-base font-semibold tracking-wider">{shownRecoveryCode}</div>
              <div className="text-xs text-muted-foreground">
                Use this code on the lock screen if you ever forget your app password.
              </div>
            </div>
          )}

          <div className="flex items-center justify-between rounded-md border p-3">
            <div className="flex items-center gap-2.5">
              <Fingerprint className="h-5 w-5 text-muted-foreground" />
              <div>
                <div className="text-sm font-medium">Biometric Unlock (Fingerprint / Face)</div>
                <div className="text-xs text-muted-foreground">
                  {helloAvailable
                    ? "Biometric verification is available on this device."
                    : "Configure biometrics in device Settings first."}
                </div>
              </div>
            </div>
            <Switch
              checked={security.windowsHelloEnabled}
              onCheckedChange={toggleWindowsHello}
              disabled={!helloAvailable && !security.windowsHelloEnabled}
            />
          </div>

          {security.lockEnabled && (
            <div className="flex items-center justify-between rounded-md border p-3 gap-3">
              <div>
                <div className="text-sm font-medium">Auto-Lock After Leaving App</div>
                <div className="text-xs text-muted-foreground">Lock automatically when backgrounded.</div>
              </div>
              <div className="flex gap-1.5">
                {([0, 1, 5] as AutoLockMinutes[]).map((mins) => (
                  <Button
                    key={mins}
                    type="button"
                    size="sm"
                    variant={security.autoLockMinutes === mins ? "default" : "outline"}
                    onClick={async () => {
                      const next = { ...security, autoLockMinutes: mins };
                      setSecurity(next);
                      await saveSecuritySettings(next);
                    }}
                  >
                    {mins === 0 ? "Now" : `${mins}m`}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {isAndroid && (
            <div className="flex items-center justify-between rounded-md border p-3 gap-3">
              <div className="flex items-center gap-2.5">
                <Shield className="h-5 w-5 text-muted-foreground" />
                <div>
                  <div className="text-sm font-medium">Hide Recents Preview &amp; Block Screenshots</div>
                  <div className="text-xs text-muted-foreground">Prevents screenshots and blurs app switcher preview.</div>
                </div>
              </div>
              <Switch
                checked={security.hideRecentsAndScreenshots}
                onCheckedChange={async (checked) => {
                  const next = { ...security, hideRecentsAndScreenshots: checked };
                  setSecurity(next);
                  await saveSecuritySettings(next);
                }}
              />
            </div>
          )}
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
            <Button variant="outline" className="min-h-11" onClick={() => setBackupDialogOpen(true)}>
              <Lock className="h-4 w-4 mr-2" />
              Protected Backup (.mrledger)
            </Button>
            <Button variant="outline" className="min-h-11" onClick={handleLocalExport}>
              <Download className="h-4 w-4 mr-2" />
              Export Plain JSON
            </Button>
            <Button variant="outline" className="min-h-11" onClick={handleLocalImport}>
              <Upload className="h-4 w-4 mr-2" />
              Restore from File
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bell className="h-5 w-5" />
            Notifications &amp; Reminders
          </CardTitle>
          <CardDescription>
            Receive alerts for expiring lorry documents, driver licences, and weekly backups.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between rounded-md border p-3">
            <div>
              <div className="text-sm font-medium">Enable Expiry &amp; Backup Reminders</div>
              <div className="text-xs text-muted-foreground">
                {isAndroid ? "Scheduled locally on this phone." : "Shows Windows desktop notifications when opened."}
              </div>
            </div>
            <Switch
              checked={reminders.enabled}
              onCheckedChange={async (checked) => {
                const next = { ...reminders, enabled: checked };
                setReminders(next);
                await saveReminderSettings(next);
                await syncReminders();
              }}
            />
          </div>
          {reminders.enabled && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
              <div>
                <div className="text-sm font-medium">Notify Days Before Expiry</div>
                <div className="text-xs text-muted-foreground">Also reminds at 7 days &amp; expiry day.</div>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  min={1}
                  max={90}
                  className="w-20"
                  value={reminders.docExpiryDaysBefore}
                  onChange={async (e) => {
                    const days = Math.max(1, Math.min(90, Number(e.target.value) || 30));
                    const next = { ...reminders, docExpiryDaysBefore: days };
                    setReminders(next);
                    await saveReminderSettings(next);
                    await syncReminders();
                  }}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    const ok = await platform.notifications.requestPermission();
                    if (!ok) return toast.error("Notification permission denied.");
                    await platform.notifications.showNow(
                      "MR Transport Ledger",
                      "Notifications are working!"
                    );
                    toast.success("Test notification sent");
                  }}
                >
                  Test
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {!isAndroid && (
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
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <RefreshCw className="h-5 w-5" />
            App Updates (Online)
          </CardTitle>
          <CardDescription>
            Current version: <strong>v{appVersion}</strong>. Checks GitHub Releases when online.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {!isAndroid && (
            <div className="space-y-1.5">
              <Label htmlFor="updateSource">GitHub Repo (owner/repo) or version.json URL</Label>
              <Input
                id="updateSource"
                value={updateSourceInput}
                onChange={(e) => {
                  setUpdateSourceInput(e.target.value);
                  setUpdateSource(e.target.value);
                }}
                placeholder="e.g. mrprdinesh810-bot/lorry-ledger-app-v0.1"
              />
            </div>
          )}
          <Button variant="outline" className="min-h-11" onClick={handleCheckUpdate} disabled={checkingUpdate}>
            <RefreshCw className="h-4 w-4 mr-2" />
            {checkingUpdate ? "Checking…" : "Check for Updates Now"}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Info className="h-5 w-5" />
            About &amp; Open-Source Licences
          </CardTitle>
          <CardDescription>MR Transport Ledger v{appVersion} — Offline-first ledger</CardDescription>
        </CardHeader>
        <CardContent className="text-xs text-muted-foreground space-y-2">
          <p>
            <strong>Data &amp; Security Limits:</strong> Uninstalling the app removes local device data.
            Forgotten protected-backup passwords cannot be recovered. Exported Excel (.xlsx) files are
            not encrypted. Rooted/unlocked devices provide weaker OS isolation.
          </p>
          <p>
            <strong>Open-Source Components:</strong> React (MIT), TanStack Router (MIT), Tailwind CSS
            (MIT), Radix UI (MIT), Capacitor (MIT), @capacitor-community/sqlite &amp; SQLCipher
            (MIT / BSD), xlsx-js-style (Apache-2.0), Inter Font (OFL-1.1).
          </p>
        </CardContent>
      </Card>

      <AlertDialog open={backupDialogOpen} onOpenChange={setBackupDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Create Protected Backup</AlertDialogTitle>
            <AlertDialogDescription>
              Encrypts your ledger with AES-GCM. Remember this password — it cannot be recovered if lost.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="enc-bak-pwd">Backup Password (min 8 characters)</Label>
            <Input
              id="enc-bak-pwd"
              type="password"
              value={backupPwd}
              onChange={(e) => setBackupPwd(e.target.value)}
              placeholder="At least 8 characters"
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); handleProtectedExport(); }}>
              Export Encrypted
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={restoreDecryptOpen} onOpenChange={setRestoreDecryptOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm Backup Restore</AlertDialogTitle>
            <AlertDialogDescription>
              This replaces your current ledger data after validating the backup file.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-3 py-2">
            {isEncryptedBackup(pendingRestoreRaw) && (
              <div className="space-y-1.5">
                <Label htmlFor="dec-bak-pwd">Backup Password</Label>
                <Input
                  id="dec-bak-pwd"
                  type="password"
                  value={restorePwd}
                  onChange={(e) => setRestorePwd(e.target.value)}
                  placeholder="Enter backup password"
                />
              </div>
            )}
            {security.lockEnabled && (
              <div className="space-y-1.5">
                <Label htmlFor="rest-app-pwd">App Password</Label>
                <Input
                  id="rest-app-pwd"
                  type="password"
                  value={restoreAppPwd}
                  onChange={(e) => setRestoreAppPwd(e.target.value)}
                  placeholder="Enter app password"
                />
              </div>
            )}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); confirmRestoreBackup(); }}>
              Restore Backup
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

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
