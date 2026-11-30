import { createFileRoute, Outlet } from "@tanstack/react-router";
import { useState } from "react";
import { AppSidebar } from "@/components/app-sidebar";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { UpdateChecker } from "@/components/update-checker";
import { LockScreen } from "@/components/lock-screen";
import { getSecuritySettings } from "@/lib/security";
import { Button } from "@/components/ui/button";
import { Lock } from "lucide-react";

export const Route = createFileRoute("/_authenticated")({
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const [unlocked, setUnlocked] = useState(() => !getSecuritySettings().lockEnabled);
  const lockEnabled = getSecuritySettings().lockEnabled;

  if (!unlocked) {
    return <LockScreen onUnlock={() => setUnlocked(true)} />;
  }

  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full bg-background">
        <AppSidebar />
        <div className="flex-1 flex flex-col min-w-0">
          <header className="h-14 flex items-center justify-between border-b px-4 gap-3">
            <div className="flex items-center gap-3">
              <SidebarTrigger />
              <h1 className="text-sm font-medium text-muted-foreground">MR Transport Ledger</h1>
            </div>
            {lockEnabled && (
              <Button variant="ghost" size="sm" onClick={() => setUnlocked(false)}>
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
