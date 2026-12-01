import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Fingerprint, KeyRound, Lock, Truck } from "lucide-react";
import {
  getSecuritySettings,
  resetPasswordWithRecoveryCode,
  verifyAndTrackUnlockAttempt,
} from "@/lib/security";
import { supabase } from "@/integrations/supabase/client";
import { getPlatform } from "@/platform";
import { toast } from "sonner";

export function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const [password, setPassword] = useState("");
  const [profileName, setProfileName] = useState("MR Transport Ledger");
  const [checking, setChecking] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [waitSec, setWaitSec] = useState(() => {
    const until = getSecuritySettings().lockoutUntil || 0;
    return until > Date.now() ? Math.ceil((until - Date.now()) / 1000) : 0;
  });

  const [recoveryMode, setRecoveryMode] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [newRecoveryShown, setNewRecoveryShown] = useState("");

  const settings = getSecuritySettings();

  useEffect(() => {
    supabase
      .from("profiles")
      .select("full_name")
      .eq("id", "local-user")
      .maybeSingle()
      .then(({ data }) => {
        if (data?.full_name) setProfileName(data.full_name);
      });

    getPlatform()
      .biometrics.isAvailable()
      .then((avail) => setBiometricAvailable(avail))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (waitSec <= 0) return;
    const t = window.setInterval(() => {
      setWaitSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [waitSec]);

  const handlePasswordUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (waitSec > 0) return;
    setChecking(true);
    try {
      const res = await verifyAndTrackUnlockAttempt(password);
      if (res.ok) {
        onUnlock();
      } else if (res.remainingWaitSec > 0) {
        setWaitSec(res.remainingWaitSec);
        setPassword("");
        toast.error(`Too many wrong attempts. Try again in ${res.remainingWaitSec}s.`);
      } else {
        toast.error("Incorrect password");
        setPassword("");
      }
    } finally {
      setChecking(false);
    }
  };

  const handleFingerprintUnlock = async () => {
    if (waitSec > 0) return;
    const platform = getPlatform();
    const available = await platform.biometrics.isAvailable();
    if (!available) {
      toast.error("Biometric unlock is not available on this device.");
      return;
    }
    setChecking(true);
    try {
      const verified = await platform.biometrics.verify(`Unlock ${profileName}`);
      if (verified) {
        onUnlock();
      } else {
        toast.error("Biometric verification was not completed.");
      }
    } catch {
      toast.error("Biometric verification failed.");
    } finally {
      setChecking(false);
    }
  };

  const handleRecoveryReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPwd.length < 6) {
      toast.error("New password must be at least 6 characters.");
      return;
    }
    setChecking(true);
    try {
      const res = await resetPasswordWithRecoveryCode(recoveryCode, newPwd);
      setNewRecoveryShown(res.nextRecoveryCode);
      setRecoveryCode("");
      setNewPwd("");
      toast.success("Password reset! Save your new recovery code.");
    } catch (err: any) {
      toast.error(err?.message || "Invalid recovery code");
    } finally {
      setChecking(false);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center bg-background px-4 safe-top safe-bottom">
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 inline-flex h-12 w-12 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Truck className="h-6 w-6" />
          </div>
          <CardTitle>{profileName}</CardTitle>
          <CardDescription>
            {recoveryMode
              ? "Reset your password using your recovery code"
              : waitSec > 0
                ? `Too many wrong attempts — wait ${waitSec}s`
                : "Locked — verify to open your ledger"}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {newRecoveryShown ? (
            <div className="space-y-3">
              <div className="rounded-md border p-3 bg-muted/40 text-center space-y-1">
                <p className="text-xs text-muted-foreground">New Recovery Code (save this once)</p>
                <p className="font-mono font-semibold text-base tracking-wider">{newRecoveryShown}</p>
              </div>
              <Button className="w-full min-h-11" onClick={onUnlock}>
                Continue to Ledger
              </Button>
            </div>
          ) : recoveryMode ? (
            <form onSubmit={handleRecoveryReset} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="rec-code">Recovery Code</Label>
                <Input
                  id="rec-code"
                  required
                  value={recoveryCode}
                  onChange={(e) => setRecoveryCode(e.target.value)}
                  placeholder="XXXX-XXXX-XXXX-XXXX"
                  className="font-mono uppercase"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="new-pwd">New Password (min 6 chars)</Label>
                <Input
                  id="new-pwd"
                  type="password"
                  required
                  minLength={6}
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  placeholder="Enter new password"
                />
              </div>
              <Button type="submit" className="w-full min-h-11" disabled={checking}>
                <KeyRound className="h-4 w-4 mr-2" />
                {checking ? "Resetting…" : "Reset Password"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="w-full min-h-11"
                onClick={() => setRecoveryMode(false)}
              >
                Back to Unlock
              </Button>
            </form>
          ) : (
            <>
              <form onSubmit={handlePasswordUnlock} className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="unlock-pwd">App Password</Label>
                  <Input
                    id="unlock-pwd"
                    type="password"
                    autoFocus
                    required
                    disabled={waitSec > 0}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={waitSec > 0 ? `Locked for ${waitSec}s` : "Enter your password"}
                  />
                </div>
                <Button type="submit" className="w-full min-h-11" disabled={checking || waitSec > 0}>
                  <Lock className="h-4 w-4 mr-2" />
                  {waitSec > 0 ? `Wait ${waitSec}s` : checking ? "Checking…" : "Unlock"}
                </Button>
              </form>

              {settings.windowsHelloEnabled && biometricAvailable && (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full min-h-11"
                  onClick={handleFingerprintUnlock}
                  disabled={checking || waitSec > 0}
                >
                  <Fingerprint className="h-4 w-4 mr-2" />
                  Unlock with Biometrics
                </Button>
              )}

              {settings.recoveryCodeHash && (
                <Button
                  type="button"
                  variant="ghost"
                  className="w-full text-xs text-muted-foreground min-h-11"
                  onClick={() => setRecoveryMode(true)}
                >
                  Forgot password? Use recovery code
                </Button>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
