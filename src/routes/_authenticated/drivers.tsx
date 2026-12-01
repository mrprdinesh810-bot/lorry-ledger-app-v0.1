import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { todayISO } from "@/lib/date";
import { syncReminders } from "@/lib/reminders";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Pencil, Trash2, Plus, Phone } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/drivers")({
  component: DriversPage,
});

type Driver = {
  id: string;
  name: string;
  phone: string | null;
  license_number: string | null;
  license_expiry: string | null;
};

function daysUntil(date: string) {
  const d = new Date(date).getTime();
  const now = new Date().setHours(0, 0, 0, 0);
  return Math.ceil((d - now) / (1000 * 60 * 60 * 24));
}

function DriversPage() {
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Driver | null>(null);
  const [open, setOpen] = useState(false);

  async function load() {
    setLoading(true);
    const { data, error } = await supabase.from("drivers").select("*").order("name");
    if (error) toast.error(error.message);
    setDrivers(data ?? []);
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  async function handleDelete(id: string) {
    const { error } = await supabase.from("drivers").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Driver deleted");
    load();
  }

  return (
    <div className="p-4 md:p-6 space-y-4 md:space-y-6">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl md:text-2xl font-semibold">Drivers</h1>
          <p className="text-sm text-muted-foreground">Driver pool, assigned per trip.</p>
        </div>
        <Button className="min-h-11" onClick={() => { setEditing(null); setOpen(true); }}>
          <Plus className="h-4 w-4 mr-1" /> Add Driver
        </Button>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-2.5">
        {loading ? (
          <div className="text-center py-8 text-sm text-muted-foreground">Loading…</div>
        ) : drivers.length === 0 ? (
          <div className="text-center py-8 text-sm text-muted-foreground border rounded-lg bg-card">No drivers yet.</div>
        ) : (
          drivers.map((d) => {
            const days = d.license_expiry ? daysUntil(d.license_expiry) : null;
            return (
              <div key={d.id} className="rounded-lg border bg-card p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-base">{d.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {d.license_number ? `Licence: ${d.license_number}` : "No licence number"}
                      {d.license_expiry ? ` · Exp: ${new Date(d.license_expiry).toLocaleDateString("en-IN")}` : ""}
                    </div>
                  </div>
                  {days !== null && days < 0 && <Badge variant="destructive">Expired</Badge>}
                  {days !== null && days >= 0 && days <= 30 && <Badge variant="destructive">{days}d</Badge>}
                </div>
                <div className="flex items-center justify-between pt-2 border-t">
                  {d.phone ? (
                    <a
                      href={`tel:${d.phone.replace(/\s+/g, "")}`}
                      className="inline-flex items-center gap-1.5 text-sm font-medium text-primary min-h-10 px-2"
                    >
                      <Phone className="h-4 w-4" />
                      {d.phone}
                    </a>
                  ) : (
                    <span className="text-xs text-muted-foreground">No phone</span>
                  )}
                  <div className="flex gap-1">
                    <Button size="sm" variant="ghost" className="min-h-10 min-w-10" onClick={() => { setEditing(d); setOpen(true); }}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button size="sm" variant="ghost" className="min-h-10 min-w-10">
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Delete {d.name}?</AlertDialogTitle>
                          <AlertDialogDescription>
                            Trips referencing this driver will be kept but unlinked.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction onClick={() => handleDelete(d.id)}>Delete</AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="hidden md:block border rounded-md">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Phone</TableHead>
              <TableHead>License No.</TableHead>
              <TableHead>License Expiry</TableHead>
              <TableHead className="w-32 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow><TableCell colSpan={5} className="text-center py-8 text-muted-foreground">Loading…</TableCell></TableRow>
            ) : drivers.length === 0 ? (
              <TableRow><TableCell colSpan={5} className="text-center py-8 text-muted-foreground">No drivers yet.</TableCell></TableRow>
            ) : drivers.map((d) => {
              const days = d.license_expiry ? daysUntil(d.license_expiry) : null;
              return (
                <TableRow key={d.id}>
                  <TableCell className="font-medium">{d.name}</TableCell>
                  <TableCell>{d.phone || "—"}</TableCell>
                  <TableCell>{d.license_number || "—"}</TableCell>
                  <TableCell>
                    {d.license_expiry ? (
                      <div className="flex items-center gap-2">
                        <span>{new Date(d.license_expiry).toLocaleDateString()}</span>
                        {days !== null && days < 0 && <Badge variant="destructive">Expired</Badge>}
                        {days !== null && days >= 0 && days <= 30 && <Badge variant="destructive">{days}d</Badge>}
                      </div>
                    ) : "—"}
                  </TableCell>
                  <TableCell className="text-right space-x-1">
                    <Button size="sm" variant="ghost" onClick={() => { setEditing(d); setOpen(true); }}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button size="sm" variant="ghost"><Trash2 className="h-4 w-4 text-destructive" /></Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Delete {d.name}?</AlertDialogTitle>
                          <AlertDialogDescription>
                            Trips referencing this driver will be kept but unlinked.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction onClick={() => handleDelete(d.id)}>Delete</AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <DriverFormDialog open={open} onOpenChange={setOpen} driver={editing} onSaved={load} />
    </div>
  );
}

function DriverFormDialog({
  open, onOpenChange, driver, onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  driver: Driver | null;
  onSaved: () => void;
}) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [lic, setLic] = useState("");
  const [exp, setExp] = useState(todayISO);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(driver?.name ?? "");
    setPhone(driver?.phone ?? "");
    setLic(driver?.license_number ?? "");
    setExp(driver?.license_expiry ?? todayISO());
  }, [driver, open]);

  async function save() {
    if (!name.trim()) return toast.error("Name is required");
    setSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setSaving(false); return; }
    const payload = {
      name: name.trim(),
      phone: phone.trim() || null,
      license_number: lic.trim() || null,
      license_expiry: exp || null,
      user_id: user.id,
    };
    const { error } = driver
      ? await supabase.from("drivers").update(payload).eq("id", driver.id)
      : await supabase.from("drivers").insert(payload);
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success(driver ? "Driver updated" : "Driver added");
    onOpenChange(false);
    onSaved();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{driver ? "Edit Driver" : "Add Driver"}</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2 col-span-2">
            <Label>Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Phone</Label>
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>License Number</Label>
            <Input value={lic} onChange={(e) => setLic(e.target.value)} />
          </div>
          <div className="space-y-2 col-span-2">
            <Label>License Expiry</Label>
            <Input type="date" value={exp} onChange={(e) => setExp(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
