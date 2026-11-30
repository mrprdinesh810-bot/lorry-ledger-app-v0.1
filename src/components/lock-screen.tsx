import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Fingerprint, Lock, Truck } from "lucide-react";
import { getSecuritySettings, verifyPassword } from "@/lib/security";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const [password, setPassword] = useState("");
  const [profileName, setProfileName] = useState("MR Transport Ledger");
  const [checking, setChecking] = useState(false);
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
  }, []);

  const handlePasswordUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setChecking(true);
    const ok = await verifyPassword(password, settings.passwordHash);
    setChecking(false);
    if (ok) {
      onUnlock();
    } else {
      toast.error("Incorrect password");
      setPassword("");
    }
  };

  const handleFingerprintUnlock = async () => {
    const api = (window as any).electronAPI;
    if (!api?.verifyWindowsHello) {
      toast.error("Windows Hello is only available in the Windows Desktop app.");
      return;
    }
    setChecking(true);
    try {
      const res = await api.verifyWindowsHello(`Unlock ${profileName}`);
      if (res?.verified) {
        onUnlock();
      } else {
        toast.error("Fingerprint / Windows Hello verification was not completed.");
      }
    } catch {
      toast.error("Windows Hello verification failed.");
    } finally {
      setChecking(false);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center bg-muted/30 px-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 inline-flex h-12 w-12 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Truck className="h-6 w-6" />
          </div>
          <CardTitle>{profileName}</CardTitle>
          <CardDescription>Locked — verify to open your ledger</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handlePasswordUnlock} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="unlock-pwd">App Password</Label>
              <Input
                id="unlock-pwd"
                type="password"
                autoFocus
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
              />
            </div>
            <Button type="submit" className="w-full" disabled={checking}>
              <Lock className="h-4 w-4 mr-2" />
              {checking ? "Checking…" : "Unlock"}
            </Button>
          </form>

          {settings.windowsHelloEnabled && (
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={handleFingerprintUnlock}
              disabled={checking}
            >
              <Fingerprint className="h-4 w-4 mr-2" />
              Unlock with Fingerprint / Windows Hello
            </Button>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
