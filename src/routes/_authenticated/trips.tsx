import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { todayISO } from "@/lib/date";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import { Checkbox } from "@/components/ui/checkbox";
import { Pencil, Trash2, Plus, Wallet, X, Upload, Search, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { ImportLedgerDialog } from "@/components/import-ledger-dialog";

export const Route = createFileRoute("/_authenticated/trips")({
  component: TripsPage,
});

type Trip = {
  id: string;
  trip_number: number;
  date: string;
  lorry_id: string | null;
  driver1_id: string | null;
  driver2_id: string | null;
  from_loc: string | null;
  to_loc: string | null;
  material: string | null;
  customer_name: string | null;
  freight_income: number;
  payment_status: string;
  notes: string | null;
};
type Lorry = { id: string; reg_number: string; nickname: string | null };
type Driver = { id: string; name: string };
type Payment = { id: string; trip_id: string; amount: number; date: string };
type Leg = {
  id: string;
  trip_id: string;
  position: number;
  from_loc: string | null;
  to_loc: string | null;
  material: string | null;
  income: number;
  date: string | null;
};

function Select({ value, onChange, children }: { value: string; onChange: (v: string) => void; children: React.ReactNode }) {
  return (
    <select
      className="w-full h-9 rounded-md border bg-background px-3 text-sm"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {children}
    </select>
  );
}

function TripsPage() {
  const [trips, setTrips] = useState<Trip[]>([]);
  const [lorries, setLorries] = useState<Lorry[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [legs, setLegs] = useState<Leg[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Trip | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [paymentsFor, setPaymentsFor] = useState<Trip | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [markPaidModal, setMarkPaidModal] = useState<{ tripIds: string[]; paidDate: string } | null>(null);
  const [unpaidConfirmTrip, setUnpaidConfirmTrip] = useState<Trip | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filterLorry, setFilterLorry] = useState("");
  const [filterDriver, setFilterDriver] = useState("");
  const [filterStatus, setFilterStatus] = useState<"" | "paid" | "unpaid">("");
  const [filterFrom, setFilterFrom] = useState("");
  const [filterTo, setFilterTo] = useState("");

  async function load() {
    setLoading(true);
    const [t, l, d, p, lg] = await Promise.all([
      supabase.from("trips").select("*").order("date", { ascending: false }),
      supabase.from("lorries").select("id, reg_number, nickname"),
      supabase.from("drivers").select("id, name").order("name"),
      supabase.from("trip_payments").select("*"),
      supabase.from("trip_legs").select("*").order("position"),
    ]);
    const err = t.error || l.error || d.error || p.error || lg.error;
    if (err) toast.error(err.message);
    setTrips((t.data ?? []) as Trip[]);
    setLorries(l.data ?? []);
    setDrivers(d.data ?? []);
    setPayments(p.data ?? []);
    setLegs((lg.data ?? []) as Leg[]);
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  const paidByTrip = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of payments) m.set(p.trip_id, (m.get(p.trip_id) ?? 0) + Number(p.amount));
    return m;
  }, [payments]);

  const paidDateByTrip = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of payments) {
      const prev = m.get(p.trip_id);
      if (!prev || p.date > prev) m.set(p.trip_id, p.date);
    }
    return m;
  }, [payments]);

  const legsByTrip = useMemo(() => {
    const m = new Map<string, Leg[]>();
    for (const l of legs) {
      const arr = m.get(l.trip_id) ?? [];
      arr.push(l);
      m.set(l.trip_id, arr);
    }
    return m;
  }, [legs]);

  async function handleDelete(id: string) {
    const { error } = await supabase.from("trips").delete().eq("id", id);
    if (error) return toast.error(error.message);
    await renumberTrips();
    toast.success("Trip deleted & renumbered");
    load();
  }

  async function togglePaidStatus(t: Trip) {
    const received = paidByTrip.get(t.id) ?? 0;
    const isCurrentlyPaid =
      t.payment_status === "paid" || (Number(t.freight_income) > 0 && received >= Number(t.freight_income));

    if (isCurrentlyPaid) {
      setUnpaidConfirmTrip(t);
    } else {
      setMarkPaidModal({
        tripIds: [t.id],
        paidDate: todayISO(),
      });
    }
  }

  async function confirmMarkUnpaid() {
    if (!unpaidConfirmTrip) return;
    const t = unpaidConfirmTrip;
    const { error: delErr } = await supabase.from("trip_payments").delete().eq("trip_id", t.id);
    if (delErr) return toast.error(delErr.message);
    const { error: updErr } = await supabase.from("trips").update({ payment_status: "pending" }).eq("id", t.id);
    if (updErr) return toast.error(updErr.message);
    toast.success(`Trip #${t.trip_number} marked Unpaid (pending)`);
    setUnpaidConfirmTrip(null);
    load();
  }

  async function confirmMarkPaid() {
    if (!markPaidModal) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { tripIds, paidDate } = markPaidModal;
    for (const id of tripIds) {
      const t = trips.find((x) => x.id === id);
      if (!t) continue;
      const received = paidByTrip.get(id) ?? 0;
      const remaining = Math.max(0, Number(t.freight_income) - received);
      if (remaining > 0) {
        await supabase.from("trip_payments").insert({
          user_id: user.id,
          trip_id: id,
          amount: remaining,
          date: paidDate || todayISO(),
          notes: "Marked paid",
        });
      }
      await supabase.from("trips").update({ payment_status: "paid" }).eq("id", id);
    }
    toast.success(`Marked ${tripIds.length} trip${tripIds.length > 1 ? "s" : ""} Paid`);
    setMarkPaidModal(null);
    setSelected(new Set());
    load();
  }

  async function bulkMarkUnpaid() {
    if (selected.size === 0) return;
    for (const id of selected) {
      await supabase.from("trip_payments").delete().eq("trip_id", id);
      await supabase.from("trips").update({ payment_status: "pending" }).eq("id", id);
    }
    toast.success(`Marked ${selected.size} trip${selected.size > 1 ? "s" : ""} Unpaid`);
    setSelected(new Set());
    load();
  }

  async function bulkDeleteSelected() {
    if (selected.size === 0) return;
    for (const id of selected) {
      await supabase.from("trips").delete().eq("id", id);
    }
    await renumberTrips();
    toast.success(`Deleted ${selected.size} trip${selected.size > 1 ? "s" : ""}`);
    setSelected(new Set());
    load();
  }

  async function renumberTrips() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data: remaining } = await supabase
      .from("trips")
      .select("id, trip_number")
      .order("date", { ascending: true })
      .order("created_at", { ascending: true });
    if (!remaining) return;
    for (let i = 0; i < remaining.length; i++) {
      await supabase.from("trips").update({ trip_number: -(i + 1) }).eq("id", remaining[i].id);
    }
    for (let i = 0; i < remaining.length; i++) {
      await supabase.from("trips").update({ trip_number: i + 1 }).eq("id", remaining[i].id);
    }
    await supabase
      .from("trip_counters")
      .upsert({ user_id: user.id, last_number: remaining.length }, { onConflict: "user_id" });
  }

  function lorryLabel(id: string | null) {
    const l = lorries.find((x) => x.id === id);
    return l ? (l.nickname ? `${l.reg_number} (${l.nickname})` : l.reg_number) : "—";
  }
  function driverLabel(id: string | null) {
    return drivers.find((x) => x.id === id)?.name ?? "—";
  }

  function routeLabel(t: Trip): string {
    const tripLegs = legsByTrip.get(t.id) ?? [];
    if (tripLegs.length > 0) {
      const pts: string[] = [];
      tripLegs.forEach((l, i) => {
        if (i === 0 && l.from_loc) pts.push(l.from_loc);
        if (l.to_loc) pts.push(l.to_loc);
      });
      return pts.filter(Boolean).join(" → ") || "—";
    }
    return [t.from_loc, t.to_loc].filter(Boolean).join(" → ") || "—";
  }

  function materialLabel(t: Trip): string {
    const tripLegs = legsByTrip.get(t.id) ?? [];
    if (tripLegs.length > 0) {
      const mats = Array.from(new Set(tripLegs.map((l) => l.material).filter(Boolean) as string[]));
      return mats.join(", ") || (t.material ?? "—");
    }
    return t.material ?? "—";
  }

  const filteredTrips = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return trips.filter((t) => {
      if (filterLorry && t.lorry_id !== filterLorry) return false;
      if (filterDriver && t.driver1_id !== filterDriver && t.driver2_id !== filterDriver) return false;
      if (filterFrom && t.date < filterFrom) return false;
      if (filterTo && t.date > filterTo) return false;

      const received = paidByTrip.get(t.id) ?? 0;
      const pending = Math.max(0, Number(t.freight_income) - received);
      const isPaid = t.payment_status === "paid" || (Number(t.freight_income) > 0 && pending === 0);
      if (filterStatus === "paid" && !isPaid) return false;
      if (filterStatus === "unpaid" && isPaid) return false;

      if (q) {
        const numMatch = String(t.trip_number).includes(q.replace(/^#/, ""));
        const custMatch = (t.customer_name || "").toLowerCase().includes(q);
        const routeMatch = routeLabel(t).toLowerCase().includes(q);
        const matMatch = materialLabel(t).toLowerCase().includes(q);
        if (!numMatch && !custMatch && !routeMatch && !matMatch) return false;
      }
      return true;
    });
  }, [trips, searchQuery, filterLorry, filterDriver, filterStatus, filterFrom, filterTo, paidByTrip, legsByTrip]);

  const activeFilterCount = [filterLorry, filterDriver, filterStatus, filterFrom, filterTo].filter(Boolean).length;

  return (
    <div className="p-4 md:p-6 space-y-4 md:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-semibold">Trips</h1>
          <p className="text-sm text-muted-foreground">Each trip can have multiple legs (from → to stops).</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" className="min-h-11" onClick={() => setImportOpen(true)}>
            <Upload className="h-4 w-4 mr-1" /> Import
          </Button>
          <Button className="min-h-11" onClick={() => { setEditing(null); setFormOpen(true); }}>
            <Plus className="h-4 w-4 mr-1" /> Add Trip
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search #trip, customer, place…"
            className="pl-9 min-h-11"
          />
        </div>
        <Button
          variant={activeFilterCount > 0 ? "default" : "outline"}
          className="min-h-11 shrink-0"
          onClick={() => setFiltersOpen((v) => !v)}
        >
          <SlidersHorizontal className="h-4 w-4 mr-1.5" />
          Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
        </Button>
      </div>

      {filtersOpen && (
        <div className="rounded-lg border bg-card p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="space-y-1">
            <Label className="text-xs">Lorry</Label>
            <Select value={filterLorry} onChange={setFilterLorry}>
              <option value="">All lorries</option>
              {lorries.map((l) => (
                <option key={l.id} value={l.id}>{l.reg_number}</option>
              ))}
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Driver</Label>
            <Select value={filterDriver} onChange={setFilterDriver}>
              <option value="">All drivers</option>
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Payment</Label>
            <Select value={filterStatus} onChange={(v) => setFilterStatus(v as any)}>
              <option value="">All</option>
              <option value="paid">Paid</option>
              <option value="unpaid">Unpaid</option>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">From Date</Label>
            <Input type="date" value={filterFrom} onChange={(e) => setFilterFrom(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">To Date</Label>
            <div className="flex gap-2">
              <Input type="date" value={filterTo} onChange={(e) => setFilterTo(e.target.value)} />
              {activeFilterCount > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setFilterLorry("");
                    setFilterDriver("");
                    setFilterStatus("");
                    setFilterFrom("");
                    setFilterTo("");
                  }}
                >
                  Clear
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {selected.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/40 px-4 py-2.5">
          <span className="text-sm font-medium">{selected.size} trip{selected.size > 1 ? "s" : ""} selected</span>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                setMarkPaidModal({
                  tripIds: Array.from(selected),
                  paidDate: todayISO(),
                })
              }
            >
              Mark Selected Paid
            </Button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button size="sm" variant="outline">Mark Selected Unpaid</Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Mark {selected.size} trip(s) as Unpaid?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This will delete all recorded payments for the selected trips.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={bulkMarkUnpaid}>Mark Unpaid</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button size="sm" variant="destructive">Delete Selected</Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete {selected.size} selected trip(s)?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This will permanently delete the selected trips and their legs/payments.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={bulkDeleteSelected}>Delete</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </div>
      )}

      {/* Mobile Card List */}
      <div className="md:hidden space-y-3">
        {loading ? (
          <div className="text-center py-8 text-sm text-muted-foreground">Loading…</div>
        ) : filteredTrips.length === 0 ? (
          <div className="text-center py-8 text-sm text-muted-foreground border rounded-lg bg-card">
            {trips.length === 0 ? "No trips yet." : "No trips match your search or filters."}
          </div>
        ) : (
          filteredTrips.map((t) => {
            const received = paidByTrip.get(t.id) ?? 0;
            const pending = Math.max(0, Number(t.freight_income) - received);
            const isPaid = t.payment_status === "paid" || (Number(t.freight_income) > 0 && pending === 0);
            const tripLegs = legsByTrip.get(t.id) ?? [];
            return (
              <div key={t.id} className="rounded-lg border bg-card p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Checkbox
                      className="mt-1"
                      checked={selected.has(t.id)}
                      onCheckedChange={(v) => {
                        const next = new Set(selected);
                        if (v === true) next.add(t.id);
                        else next.delete(t.id);
                        setSelected(next);
                      }}
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-sm">
                        #{t.trip_number} · {lorryLabel(t.lorry_id)}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {new Date(t.date).toLocaleDateString("en-IN")}
                        {t.customer_name ? ` · ${t.customer_name}` : ""}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => togglePaidStatus(t)}
                    className="min-h-8 shrink-0"
                  >
                    <Badge variant={isPaid ? "default" : "destructive"}>
                      {isPaid ? "Paid" : "Unpaid"}
                    </Badge>
                  </button>
                </div>

                <div className="text-sm font-medium">
                  {routeLabel(t)}
                  {tripLegs.length > 0 && (
                    <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                      ({tripLegs.length} leg{tripLegs.length > 1 ? "s" : ""})
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2 border-t text-sm">
                  <div>
                    <span className="font-semibold tabular-nums">
                      ₹{Number(t.freight_income).toLocaleString("en-IN")}
                    </span>
                    {pending > 0 && (
                      <span className="ml-2 text-xs text-destructive tabular-nums">
                        Pending ₹{pending.toLocaleString("en-IN")}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <Button size="sm" variant="ghost" className="min-h-10 min-w-10" onClick={() => setPaymentsFor(t)}>
                      <Wallet className="h-4 w-4" />
                    </Button>
                    <Button size="sm" variant="ghost" className="min-h-10 min-w-10" onClick={() => { setEditing(t); setFormOpen(true); }}>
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
                          <AlertDialogTitle>Delete trip #{t.trip_number}?</AlertDialogTitle>
                          <AlertDialogDescription>This also removes its legs and payments. Linked expenses are unlinked.</AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction onClick={() => handleDelete(t.id)}>Delete</AlertDialogAction>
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

      {/* Desktop Table */}
      <div className="hidden md:block border rounded-md overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <Checkbox
                  checked={filteredTrips.length > 0 && selected.size === filteredTrips.length}
                  onCheckedChange={(v) => {
                    if (v === true) setSelected(new Set(filteredTrips.map((t) => t.id)));
                    else setSelected(new Set());
                  }}
                />
              </TableHead>
              <TableHead>#</TableHead>
              <TableHead>Trip Date</TableHead>
              <TableHead>Lorry</TableHead>
              <TableHead>Route (legs)</TableHead>
              <TableHead>Material</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Driver(s)</TableHead>
              <TableHead className="text-right">Income</TableHead>
              <TableHead className="text-right">Received</TableHead>
              <TableHead className="text-right">Pending</TableHead>
              <TableHead>Payment</TableHead>
              <TableHead>Paid Date</TableHead>

              <TableHead className="w-32 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow><TableCell colSpan={14} className="text-center py-8 text-muted-foreground">Loading…</TableCell></TableRow>
            ) : filteredTrips.length === 0 ? (
              <TableRow><TableCell colSpan={14} className="text-center py-8 text-muted-foreground">{trips.length === 0 ? "No trips yet." : "No trips match your search or filters."}</TableCell></TableRow>
            ) : filteredTrips.map((t) => {
              const received = paidByTrip.get(t.id) ?? 0;
              const pending = Math.max(0, Number(t.freight_income) - received);
              const isPaid = t.payment_status === "paid" || (Number(t.freight_income) > 0 && pending === 0);
              const paidDate = paidDateByTrip.get(t.id);
              const tripLegs = legsByTrip.get(t.id) ?? [];
              return (
                <TableRow key={t.id}>
                  <TableCell>
                    <Checkbox
                      checked={selected.has(t.id)}
                      onCheckedChange={(v) => {
                        const next = new Set(selected);
                        if (v === true) next.add(t.id);
                        else next.delete(t.id);
                        setSelected(next);
                      }}
                    />
                  </TableCell>
                  <TableCell className="font-medium">#{t.trip_number}</TableCell>
                  <TableCell>{new Date(t.date).toLocaleDateString()}</TableCell>
                  <TableCell>{lorryLabel(t.lorry_id)}</TableCell>
                  <TableCell>
                    <div>{routeLabel(t)}</div>
                    {tripLegs.length > 0 && (
                      <div className="text-xs text-muted-foreground">{tripLegs.length} leg{tripLegs.length > 1 ? "s" : ""}</div>
                    )}
                  </TableCell>
                  <TableCell>{materialLabel(t)}</TableCell>
                  <TableCell>{t.customer_name || "—"}</TableCell>
                  <TableCell>{[driverLabel(t.driver1_id), t.driver2_id ? driverLabel(t.driver2_id) : null].filter((x) => x && x !== "—").join(", ") || "—"}</TableCell>
                  <TableCell className="text-right">{Number(t.freight_income).toLocaleString()}</TableCell>
                  <TableCell className="text-right">{received.toLocaleString()}</TableCell>
                  <TableCell className="text-right font-medium">{pending.toLocaleString()}</TableCell>
                  <TableCell>
                    <button
                      type="button"
                      onClick={() => togglePaidStatus(t)}
                      title={isPaid ? "Click to mark Unpaid" : "Click to mark Paid"}
                    >
                      <Badge variant={isPaid ? "default" : "destructive"} className="cursor-pointer">
                        {isPaid ? "Paid" : "Unpaid"}
                      </Badge>
                    </button>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {isPaid && paidDate ? new Date(paidDate).toLocaleDateString() : "—"}
                  </TableCell>
                  <TableCell className="text-right space-x-1">
                    <Button size="sm" variant="ghost" onClick={() => setPaymentsFor(t)}>
                      <Wallet className="h-4 w-4" />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => { setEditing(t); setFormOpen(true); }}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button size="sm" variant="ghost"><Trash2 className="h-4 w-4 text-destructive" /></Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Delete trip #{t.trip_number}?</AlertDialogTitle>
                          <AlertDialogDescription>This also removes its legs and payments. Linked expenses are unlinked.</AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction onClick={() => handleDelete(t.id)}>Delete</AlertDialogAction>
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

      <TripForm
        open={formOpen}
        onOpenChange={setFormOpen}
        trip={editing}
        existingLegs={editing ? (legsByTrip.get(editing.id) ?? []) : []}
        lorries={lorries}
        drivers={drivers}
        onSaved={async () => { await renumberTrips(); load(); }}
      />

      <ImportLedgerDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={async () => { await renumberTrips(); load(); }}
      />

      <Dialog open={!!markPaidModal} onOpenChange={(v) => { if (!v) setMarkPaidModal(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Mark as Paid</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="paid-date-input">Paid Date (separate from Trip Date)</Label>
              <Input
                id="paid-date-input"
                type="date"
                value={markPaidModal?.paidDate || ""}
                onChange={(e) =>
                  setMarkPaidModal((m) => (m ? { ...m, paidDate: e.target.value } : null))
                }
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMarkPaidModal(null)}>Cancel</Button>
            <Button onClick={confirmMarkPaid}>Confirm Paid</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!unpaidConfirmTrip} onOpenChange={(v) => { if (!v) setUnpaidConfirmTrip(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Mark Trip #{unpaidConfirmTrip?.trip_number} as Unpaid?</AlertDialogTitle>
            <AlertDialogDescription>
              This will delete all recorded payments for this trip and set its status to pending.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmMarkUnpaid}>Mark Unpaid</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <PaymentsDialog
        trip={paymentsFor}
        onClose={() => setPaymentsFor(null)}
        payments={payments.filter((p) => p.trip_id === paymentsFor?.id)}
        onChanged={load}
      />
    </div>
  );
}

type LegDraft = { id?: string; from_loc: string; to_loc: string; material: string; income: string; date: string };

function TripForm({
  open, onOpenChange, trip, existingLegs, lorries, drivers, onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  trip: Trip | null;
  existingLegs: Leg[];
  lorries: Lorry[];
  drivers: Driver[];
  onSaved: () => void;
}) {
  const today = todayISO();
  const [date, setDate] = useState(today);
  const [lorryId, setLorryId] = useState("");
  const [d1, setD1] = useState("");
  const [d2, setD2] = useState("");
  const [customer, setCustomer] = useState("");
  const [notes, setNotes] = useState("");
  const [legDrafts, setLegDrafts] = useState<LegDraft[]>([{ from_loc: "", to_loc: "", material: "", income: "", date: today }]);
  const [saving, setSaving] = useState(false);

  const totalIncome = useMemo(
    () => legDrafts.reduce((s, l) => s + (Number(l.income) || 0), 0),
    [legDrafts],
  );

  useEffect(() => {
    setDate(trip?.date ?? today);
    setLorryId(trip?.lorry_id ?? "");
    setD1(trip?.driver1_id ?? "");
    setD2(trip?.driver2_id ?? "");
    setCustomer(trip?.customer_name ?? "");

    setNotes(trip?.notes ?? "");
    if (existingLegs.length > 0) {
      setLegDrafts(existingLegs.map((l) => ({
        id: l.id,
        from_loc: l.from_loc ?? "",
        to_loc: l.to_loc ?? "",
        material: l.material ?? "",
        income: l.income != null ? String(l.income) : "",
        date: l.date ?? (trip?.date ?? today),
      })));
    } else if (trip && (trip.from_loc || trip.to_loc || trip.material)) {
      // legacy fallback: seed legs from trip-level fields
      setLegDrafts([{ from_loc: trip.from_loc ?? "", to_loc: trip.to_loc ?? "", material: trip.material ?? "", income: String(trip.freight_income ?? ""), date: trip.date ?? today }]);
    } else {
      setLegDrafts([{ from_loc: "", to_loc: "", material: "", income: "", date: trip?.date ?? today }]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip, open]);

  function updateLeg(idx: number, patch: Partial<LegDraft>) {
    setLegDrafts((arr) => arr.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  }
  function addLeg() {
    setLegDrafts((arr) => [...arr, { from_loc: "", to_loc: "", material: "", income: "", date: arr[arr.length - 1]?.date ?? today }]);
  }
  function removeLeg(idx: number) {
    setLegDrafts((arr) => (arr.length === 1 ? arr : arr.filter((_, i) => i !== idx)));
  }

  async function save() {
    if (trip && date !== trip.date) {
      const ok = window.confirm(
        `You changed Trip #${trip.trip_number}'s date from ${trip.date} to ${date}. Are you sure you want to update the trip date?`
      );
      if (!ok) return;
    }
    setSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setSaving(false); return; }

    const cleanedLegs = legDrafts
      .map((l) => ({
        id: l.id,
        from_loc: l.from_loc.trim(),
        to_loc: l.to_loc.trim(),
        material: l.material.trim(),
        income: Number(l.income) || 0,
        date: l.date || null,
      }))
      .filter((l) => l.from_loc || l.to_loc || l.material || l.income);

    const first = cleanedLegs[0];
    const payload = {
      user_id: user.id,
      date,
      lorry_id: lorryId || null,
      driver1_id: d1 || null,
      driver2_id: d2 || null,
      // keep legacy summary fields populated from the first leg for compatibility
      from_loc: first?.from_loc || null,
      to_loc: cleanedLegs[cleanedLegs.length - 1]?.to_loc || null,
      material: first?.material || null,
      customer_name: customer.trim() || null,
      freight_income: totalIncome,
      notes: notes.trim() || null,
    };

    let tripId = trip?.id;
    if (trip) {
      const { error } = await supabase.from("trips").update(payload).eq("id", trip.id);
      if (error) { setSaving(false); return toast.error(error.message); }
    } else {
      const { data, error } = await supabase
        .from("trips")
        .insert({ ...payload, trip_number: 0, payment_status: "paid" })
        .select("id")
        .single();
      if (error || !data) { setSaving(false); return toast.error(error?.message ?? "Failed"); }
      tripId = data.id;
      if (totalIncome > 0) {
        await supabase.from("trip_payments").insert({
          user_id: user.id,
          trip_id: tripId,
          amount: totalIncome,
          date,
          notes: "Default paid",
        });
      }
    }

    if (tripId) {
      // wipe and re-insert legs for simplicity
      await supabase.from("trip_legs").delete().eq("trip_id", tripId);
      if (cleanedLegs.length > 0) {
        const rows = cleanedLegs.map((l, i) => ({
          trip_id: tripId!,
          user_id: user.id,
          position: i,
          from_loc: l.from_loc || null,
          to_loc: l.to_loc || null,
          material: l.material || null,
          income: l.income,
          date: l.date,
        }));
        const { error: legErr } = await supabase.from("trip_legs").insert(rows);
        if (legErr) { setSaving(false); return toast.error(legErr.message); }
      }
    }

    setSaving(false);
    toast.success(trip ? "Trip updated" : "Trip added");
    onOpenChange(false);
    onSaved();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader className="text-left pr-8">
          <DialogTitle>{trip ? `Edit Trip #${trip.trip_number}` : "Add Trip"}</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
          <div className="space-y-1.5">
            <Label>Date</Label>
            <Input type="date" className="min-h-11" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Lorry</Label>
            <Select value={lorryId} onChange={setLorryId}>
              <option value="">— select —</option>
              {lorries.map((l) => <option key={l.id} value={l.id}>{l.nickname ? `${l.reg_number} (${l.nickname})` : l.reg_number}</option>)}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Driver 1</Label>
            <Select value={d1} onChange={setD1}>
              <option value="">— select —</option>
              {drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Driver 2 (optional)</Label>
            <Select value={d2} onChange={setD2}>
              <option value="">—</option>
              {drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Customer</Label>
            <Input className="min-h-11" value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="Customer name" />
          </div>
          <div className="space-y-1.5">
            <Label>Freight Income (auto from legs)</Label>
            <Input type="text" value={`₹${totalIncome.toLocaleString("en-IN")}`} readOnly className="min-h-11 bg-muted font-semibold tabular-nums" />
          </div>
        </div>

        <div className="space-y-3 pt-4 border-t">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold">Legs</h3>
              <p className="text-xs text-muted-foreground">Add each from → to stop in this trip.</p>
            </div>
            <Button type="button" size="sm" variant="outline" className="min-h-10 shrink-0" onClick={addLeg}>
              <Plus className="h-4 w-4 mr-1" /> Add leg
            </Button>
          </div>
          <div className="space-y-3">
            {legDrafts.map((leg, idx) => (
              <div key={idx}>
                {/* Mobile Leg Card */}
                <div className="md:hidden rounded-lg border bg-card p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-muted-foreground">Leg {idx + 1}</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-8 px-2 text-xs text-destructive"
                      onClick={() => removeLeg(idx)}
                      disabled={legDrafts.length === 1}
                    >
                      <X className="h-4 w-4 mr-1" /> Remove
                    </Button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs">From</Label>
                      <Input className="min-h-11" value={leg.from_loc} onChange={(e) => updateLeg(idx, { from_loc: e.target.value })} placeholder="From" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">To</Label>
                      <Input className="min-h-11" value={leg.to_loc} onChange={(e) => updateLeg(idx, { to_loc: e.target.value })} placeholder="To" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs">Material</Label>
                      <Input className="min-h-11" value={leg.material} onChange={(e) => updateLeg(idx, { material: e.target.value })} placeholder="Material" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Income (₹)</Label>
                      <Input className="min-h-11 tabular-nums" type="text" inputMode="decimal" value={leg.income} onChange={(e) => updateLeg(idx, { income: e.target.value })} placeholder="0" />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Leg Date</Label>
                    <Input className="min-h-11" type="date" value={leg.date} onChange={(e) => updateLeg(idx, { date: e.target.value })} />
                  </div>
                </div>

                {/* Desktop Leg Row */}
                <div className="hidden md:grid grid-cols-[28px_140px_1fr_1fr_1fr_120px_36px] gap-2 items-end">
                  <div className="text-xs text-muted-foreground pb-2 text-center">{idx + 1}</div>
                  <div className="space-y-1">
                    {idx === 0 && <Label className="text-xs">Date</Label>}
                    <Input type="date" value={leg.date} onChange={(e) => updateLeg(idx, { date: e.target.value })} />
                  </div>
                  <div className="space-y-1">
                    {idx === 0 && <Label className="text-xs">From</Label>}
                    <Input value={leg.from_loc} onChange={(e) => updateLeg(idx, { from_loc: e.target.value })} placeholder="From" />
                  </div>
                  <div className="space-y-1">
                    {idx === 0 && <Label className="text-xs">To</Label>}
                    <Input value={leg.to_loc} onChange={(e) => updateLeg(idx, { to_loc: e.target.value })} placeholder="To" />
                  </div>
                  <div className="space-y-1">
                    {idx === 0 && <Label className="text-xs">Material</Label>}
                    <Input value={leg.material} onChange={(e) => updateLeg(idx, { material: e.target.value })} placeholder="Material" />
                  </div>
                  <div className="space-y-1">
                    {idx === 0 && <Label className="text-xs">Income</Label>}
                    <Input type="text" inputMode="decimal" value={leg.income} onChange={(e) => updateLeg(idx, { income: e.target.value })} placeholder="0" />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => removeLeg(idx)}
                    disabled={legDrafts.length === 1}
                    title="Remove leg"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
            <div className="flex justify-end pt-2 border-t mt-2">
              <div className="text-sm">Total income: <span className="font-semibold text-base tabular-nums">₹{totalIncome.toLocaleString("en-IN")}</span></div>
            </div>
          </div>
        </div>

        <div className="space-y-1.5 pt-2">
          <Label>Notes</Label>
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Optional notes" />
        </div>

        <DialogFooter className="gap-2 pt-2">
          <Button variant="outline" className="min-h-11 w-full sm:w-auto" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button className="min-h-11 w-full sm:w-auto" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save Trip"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PaymentsDialog({
  trip, onClose, payments, onChanged,
}: {
  trip: Trip | null;
  onClose: () => void;
  payments: Payment[];
  onChanged: () => void;
}) {
  const today = todayISO();
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setAmount("");
    setDate(today);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip]);

  if (!trip) return null;
  const totalReceived = payments.reduce((s, p) => s + Number(p.amount), 0);
  const pending = Number(trip.freight_income) - totalReceived;

  async function add() {
    const amt = Number(amount);
    if (!amt || amt <= 0) return toast.error("Enter a valid amount");
    setSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setSaving(false); return; }
    const { error } = await supabase.from("trip_payments").insert({
      trip_id: trip!.id, user_id: user.id, amount: amt, date,
    });
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success("Payment recorded");
    setAmount("");
    onChanged();
  }

  async function remove(id: string) {
    const { error } = await supabase.from("trip_payments").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Payment removed");
    onChanged();
  }

  return (
    <Dialog open={!!trip} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Payments — Trip #{trip.trip_number}</DialogTitle>
        </DialogHeader>

        <div className="grid grid-cols-3 gap-3 text-sm">
          <div className="p-3 rounded-md border"><div className="text-muted-foreground">Income</div><div className="font-semibold text-base">{Number(trip.freight_income).toLocaleString()}</div></div>
          <div className="p-3 rounded-md border"><div className="text-muted-foreground">Received</div><div className="font-semibold text-base">{totalReceived.toLocaleString()}</div></div>
          <div className="p-3 rounded-md border"><div className="text-muted-foreground">Pending</div><div className="font-semibold text-base">{pending.toLocaleString()}</div></div>
        </div>

        <div className="border rounded-md max-h-60 overflow-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="w-12"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {payments.length === 0 ? (
                <TableRow><TableCell colSpan={3} className="text-center text-muted-foreground py-4">No payments yet.</TableCell></TableRow>
              ) : payments.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>{new Date(p.date).toLocaleDateString()}</TableCell>
                  <TableCell className="text-right">{Number(p.amount).toLocaleString()}</TableCell>
                  <TableCell>
                    <Button size="sm" variant="ghost" onClick={() => remove(p.id)}><X className="h-4 w-4" /></Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        <div className="grid grid-cols-3 gap-3 pt-2">
          <div className="space-y-2">
            <Label>Amount</Label>
            <Input type="text" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Date</Label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="flex items-end">
            <Button className="w-full" onClick={add} disabled={saving}>
              <Plus className="h-4 w-4 mr-1" /> Record
            </Button>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
