import { createFileRoute, Outlet } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { AppSidebar } from "@/components/app-sidebar";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { UpdateChecker } from "@/components/update-checker";
import { LockScreen } from "@/components/lock-screen";
import { getSecuritySettings, hydrateSecuritySettings } from "@/lib/security";
import { syncReminders } from "@/lib/reminders";
import { getPlatform } from "@/platform";
import { Button } from "@/components/ui/button";
import { Lock } from "lucide-react";

export const Route = createFileRoute("/_authenticated")({
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const [hydrated, setHydrated] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const lockTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    hydrateSecuritySettings().then((sec) => {
      if (!active) return;
      setUnlocked(!sec.lockEnabled);
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!hydrated || !unlocked) return;
    syncReminders().catch(() => {});

    const platform = getPlatform();
    const unsubBg = platform.lifecycle.onBackground(() => {
      const sec = getSecuritySettings();
      if (!sec.lockEnabled) return;
      if (lockTimerRef.current) clearTimeout(lockTimerRef.current);
      if (sec.autoLockMinutes === 0) {
        setUnlocked(false);
      } else {
        lockTimerRef.current = window.setTimeout(() => {
          setUnlocked(false);
        }, sec.autoLockMinutes * 60_000);
      }
    });

    const unsubBack = platform.lifecycle.onBackButton(() => {
      // Close any open Radix dialog/sheet first if present
      const closeBtn = document.querySelector<HTMLElement>(
        '[data-state="open"] [aria-label="Close"], [role="dialog"] button[data-slot="dialog-close"]'
      );
      if (closeBtn) {
        closeBtn.click();
        return true;
      }
      return false;
    });

    return () => {
      unsubBg();
      unsubBack();
      if (lockTimerRef.current) clearTimeout(lockTimerRef.current);
    };
  }, [hydrated, unlocked]);

  if (!hydrated) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-background text-sm text-muted-foreground">
        Loading…
      </main>
    );
  }

  const lockEnabled = getSecuritySettings().lockEnabled;

  if (!unlocked) {
    return <LockScreen onUnlock={() => setUnlocked(true)} />;
  }

  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full bg-background safe-bottom">
        <AppSidebar />
        <div className="flex-1 flex flex-col min-w-0">
          <header className="min-h-14 flex items-center justify-between border-b bg-card px-3 md:px-4 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] gap-3">
            <div className="flex items-center gap-2 md:gap-3">
              <SidebarTrigger className="min-h-11 min-w-11" />
              <h1 className="text-sm font-medium text-muted-foreground truncate">
                MR Transport Ledger
              </h1>
            </div>
            {lockEnabled && (
              <Button variant="ghost" size="sm" className="min-h-10" onClick={() => setUnlocked(false)}>
                <Lock className="h-4 w-4 mr-1.5" />
                Lock
              </Button>
            )}
          </header>
          <main className="flex-1 overflow-auto">
            <Outlet />
          </main>
        </div>
      </div>
      <UpdateChecker />
    </SidebarProvider>
  );
}
