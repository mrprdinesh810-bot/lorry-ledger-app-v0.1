import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { todayISO } from "@/lib/date";
import { getSecuritySettings, verifyPassword } from "@/lib/security";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import { Plus, Trash2, Fuel, Pencil } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/expenses")({
  component: ExpensesPage,
});

type Category = { id: string; name: string; is_default: boolean };
type Lorry = { id: string; reg_number: string; nickname: string | null };
type Trip = { id: string; trip_number: number; from_loc: string | null; to_loc: string | null };
type Expense = {
  id: string;
  date: string;
  amount: number;
  category_id: string | null;
  lorry_id: string | null;
  trip_id: string | null;
  notes: string | null;
};
type Diesel = { expense_id: string; litres: number; rate: number };

function NativeSelect({ value, onChange, children }: { value: string; onChange: (v: string) => void; children: React.ReactNode }) {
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

type Row = {
  key: string;
  date: string;
  category_id: string;
  lorry_id: string;
  trip_id: string;
  amount: string;
  notes: string;
};

const emptyRow = (): Row => ({
  key: crypto.randomUUID(),
  date: todayISO(),
  category_id: "",
  lorry_id: "",
  trip_id: "",
  amount: "",
  notes: "",
});

function ExpensesPage() {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [diesel, setDiesel] = useState<Record<string, Diesel>>({});
  const [categories, setCategories] = useState<Category[]>([]);
  const [lorries, setLorries] = useState<Lorry[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [loading, setLoading] = useState(true);

  // Bulk add dialog
  const [bulkOpen, setBulkOpen] = useState(false);
  const [rows, setRows] = useState<Row[]>([emptyRow()]);

  // Diesel dialog
  const [dieselOpen, setDieselOpen] = useState(false);
  const [dDate, setDDate] = useState(todayISO);
  const [dLorry, setDLorry] = useState("");
  const [dTrip, setDTrip] = useState("");
  const [dLitres, setDLitres] = useState("");
  const [dAmount, setDAmount] = useState("");
  const [dNotes, setDNotes] = useState("");

  // Category manager
  const [catName, setCatName] = useState("");

  // Quick inline add
  const [qDate, setQDate] = useState(todayISO);
  const [qAmount, setQAmount] = useState("");
  const [qCategory, setQCategory] = useState("");
  const [qLorry, setQLorry] = useState("");
  const [qTrip, setQTrip] = useState("");
  const [qNotes, setQNotes] = useState("");
  const [qSaving, setQSaving] = useState(false);
  const [newQuickCat, setNewQuickCat] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  // Edit single expense
  const [editing, setEditing] = useState<Expense | null>(null);
  const [expenseLimit, setExpenseLimit] = useState(200);
  const [hasMoreExpenses, setHasMoreExpenses] = useState(false);
  const [deleteAllPwd, setDeleteAllPwd] = useState("");
  const [deleteAllOpen, setDeleteAllOpen] = useState(false);

  const dieselCat = useMemo(
    () => categories.find((c) => c.name.toLowerCase() === "diesel"),
    [categories]
  );

  async function load(limitOverride?: number) {
    setLoading(true);
    const limit = limitOverride ?? expenseLimit;
    const [eRes, cRes, lRes, tRes, dRes] = await Promise.all([
      supabase.from("expenses").select("*").order("date", { ascending: false }).limit(limit),
      supabase.from("expense_categories").select("*").order("name"),
      supabase.from("lorries").select("id, reg_number, nickname").order("reg_number"),
      supabase.from("trips").select("id, trip_number, from_loc, to_loc").order("trip_number", { ascending: false }),
      supabase.from("diesel_entries").select("expense_id, litres, rate"),
    ]);
    if (eRes.error) toast.error(eRes.error.message);
    const loadedExpenses = eRes.data ?? [];
    setExpenses(loadedExpenses);
    setHasMoreExpenses(loadedExpenses.length >= limit);
    setCategories(cRes.data ?? []);
    setLorries(lRes.data ?? []);
    setTrips(tRes.data ?? []);
    const dMap: Record<string, Diesel> = {};
    (dRes.data ?? []).forEach((d: Diesel) => { dMap[d.expense_id] = d; });
    setDiesel(dMap);
    setLoading(false);
  }
  useEffect(() => { load(); }, []);

  const catName_ = (id: string | null) => categories.find((c) => c.id === id)?.name ?? "—";
  const lorryLabel = (id: string | null) => {
    const l = lorries.find((x) => x.id === id);
    return l ? (l.nickname ? `${l.reg_number} (${l.nickname})` : l.reg_number) : "—";
  };
  const tripLabel = (id: string | null) => {
    const t = trips.find((x) => x.id === id);
    return t ? `#${t.trip_number}` : "—";
  };

  async function saveBulk() {
    const valid = rows.filter((r) => r.amount && Number(r.amount) > 0);
    if (!valid.length) { toast.error("Add at least one row with an amount"); return; }
    if (valid.some((r) => !r.trip_id)) { toast.error("Trip is required for every expense"); return; }
    if (valid.some((r) => !r.lorry_id)) { toast.error("Lorry is required for every expense"); return; }
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const payload = valid.map((r) => ({
      user_id: user.id,
      date: r.date,
      amount: Number(r.amount),
      category_id: r.category_id || null,
      lorry_id: r.lorry_id,
      trip_id: r.trip_id,
      notes: r.notes || null,
    }));
    const { error } = await supabase.from("expenses").insert(payload);
    if (error) { toast.error(error.message); return; }
    toast.success(`Added ${valid.length} expense${valid.length > 1 ? "s" : ""}`);
    setBulkOpen(false);
    setRows([emptyRow()]);
    load();
  }

  async function quickAdd() {
    if (!qLorry) { toast.error("Select lorry"); return; }
    if (!qTrip) { toast.error("Select trip"); return; }
    if (!qAmount || Number(qAmount) <= 0) { toast.error("Enter amount"); return; }
    setQSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setQSaving(false); return; }
    const { error } = await supabase.from("expenses").insert({
      user_id: user.id,
      date: qDate,
      amount: Number(qAmount),
      category_id: qCategory || null,
      lorry_id: qLorry,
      trip_id: qTrip,
      notes: qNotes || null,
    });
    setQSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Added");
    setQAmount(""); setQNotes("");
    // keep date, category, lorry, trip as sticky defaults
    load();
  }

  async function addQuickCategory() {
    const name = newQuickCat.trim();
    if (!name) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data, error } = await supabase.from("expense_categories")
      .insert({ user_id: user.id, name, is_default: false }).select().single();
    if (error) { toast.error(error.message); return; }
    setNewQuickCat("");
    toast.success(`Added "${name}"`);
    if (data) setQCategory(data.id);
    load();
  }

  async function saveDiesel() {
    if (!dLorry || !dTrip || !dLitres || !dAmount) { toast.error("Lorry, trip, litres and amount are required"); return; }
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const litres = Number(dLitres);
    const amount = Number(dAmount);
    const rate = litres > 0 ? amount / litres : 0;
    let categoryId = dieselCat?.id ?? null;
    if (!categoryId) {
      const { data: c } = await supabase.from("expense_categories")
        .insert({ user_id: user.id, name: "Diesel", is_default: true })
        .select().single();
      categoryId = c?.id ?? null;
    }
    const { data: exp, error } = await supabase.from("expenses").insert({
      user_id: user.id, date: dDate, amount, category_id: categoryId,
      lorry_id: dLorry, trip_id: dTrip, notes: dNotes || null,
    }).select().single();
    if (error || !exp) { toast.error(error?.message || "Failed"); return; }
    const { error: e2 } = await supabase.from("diesel_entries").insert({
      user_id: user.id, expense_id: exp.id,
      litres, rate,
    });
    if (e2) { toast.error(e2.message); return; }
    toast.success(`Diesel saved · avg rate ₹${rate.toFixed(2)}/L`);
    setDieselOpen(false);
    setDLitres(""); setDAmount(""); setDNotes(""); setDLorry(""); setDTrip("");
    load();
  }

  async function addCategory() {
    const name = catName.trim();
    if (!name) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { error } = await supabase.from("expense_categories")
      .insert({ user_id: user.id, name, is_default: false });
    if (error) { toast.error(error.message); return; }
    setCatName(""); load();
  }

  async function removeCategory(id: string) {
    const { error } = await supabase.from("expense_categories").delete().eq("id", id);
    if (error) { toast.error(error.message); return; }
    load();
  }

  async function removeExpense(id: string) {
    const { error } = await supabase.from("expenses").delete().eq("id", id);
    if (error) { toast.error(error.message); return; }
    toast.success("Deleted");
    load();
  }

  function toggleSel(id: string) {
    setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }
  function toggleSelAll() {
    setSelected((s) => s.size === expenses.length ? new Set() : new Set(expenses.map((e) => e.id)));
  }
  async function deleteSelected() {
    if (!selected.size) return;
    const ids = Array.from(selected);
    const { error } = await supabase.from("expenses").delete().in("id", ids);
    if (error) { toast.error(error.message); return; }
    toast.success(`Deleted ${ids.length}`);
    setSelected(new Set());
    load();
  }
  async function deleteAll() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { error } = await supabase.from("expenses").delete().eq("user_id", user.id);
    if (error) { toast.error(error.message); return; }
    toast.success("All expenses deleted");
    setSelected(new Set());
    load();
  }

  async function saveEdit() {
    if (!editing) return;
    if (!editing.trip_id) { toast.error("Trip is required"); return; }
    if (!editing.lorry_id) { toast.error("Lorry is required"); return; }
    const { error } = await supabase.from("expenses").update({
      date: editing.date,
      amount: editing.amount,
      category_id: editing.category_id,
      lorry_id: editing.lorry_id,
      trip_id: editing.trip_id,
      notes: editing.notes,
    }).eq("id", editing.id);
    if (error) { toast.error(error.message); return; }
    toast.success("Updated");
    setEditing(null);
    load();
  }

  const total = expenses.reduce((s, e) => s + Number(e.amount), 0);

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="text-2xl font-semibold">Expenses</h1>
          <p className="text-sm text-muted-foreground">
            {expenses.length} entries loaded · Total: ₹{Math.round(total).toLocaleString("en-IN")}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setDieselOpen(true)}>
            <Fuel className="h-4 w-4 mr-1" /> Diesel
          </Button>
          <Button onClick={() => { setRows([emptyRow()]); setBulkOpen(true); }}>
            <Plus className="h-4 w-4 mr-1" /> Add expense
          </Button>

        </div>
      </div>

      <Tabs defaultValue="list">
        <TabsList>
          <TabsTrigger value="list">Entries</TabsTrigger>
          <TabsTrigger value="categories">Categories</TabsTrigger>
        </TabsList>

        <TabsContent value="list" className="mt-4 space-y-3">
          <div className="border rounded-md p-3 bg-muted/30 space-y-3">
            <div className="text-xs font-medium text-muted-foreground">Quick add — pick lorry, tap a category, type amount, hit Enter</div>

            {/* Main row: Lorry (required) + Trip (optional) + Date */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <div>
                <Label className="text-xs">Lorry <span className="text-destructive">*</span></Label>
                <NativeSelect value={qLorry} onChange={setQLorry}>
                  <option value="">— Select lorry —</option>
                  {lorries.map((l) => <option key={l.id} value={l.id}>{l.reg_number}{l.nickname ? ` (${l.nickname})` : ""}</option>)}
                </NativeSelect>
              </div>
              <div>
                <Label className="text-xs">Trip <span className="text-destructive">*</span></Label>
                <NativeSelect value={qTrip} onChange={setQTrip}>
                  <option value="">— Select trip —</option>
                  {trips.map((t) => <option key={t.id} value={t.id}>#{t.trip_number}{t.from_loc ? ` ${t.from_loc}→${t.to_loc ?? ""}` : ""}</option>)}
                </NativeSelect>
              </div>
              <div>
                <Label className="text-xs">Date</Label>
                <Input type="date" value={qDate} onChange={(e) => setQDate(e.target.value)} />
              </div>
            </div>

            {/* Quick category chips */}
            <div>
              <Label className="text-xs">Category</Label>
              <div className="flex flex-wrap gap-1.5 mt-1">
                {categories.map((c) => (
                  <Button
                    key={c.id}
                    type="button"
                    size="sm"
                    variant={qCategory === c.id ? "default" : "outline"}
                    onClick={() => setQCategory(c.id)}
                  >
                    {c.name}
                  </Button>
                ))}
                {qCategory && (
                  <Button type="button" size="sm" variant="ghost" onClick={() => setQCategory("")}>Clear</Button>
                )}
                <div className="flex items-center gap-1 ml-1">
                  <Input
                    className="h-8 w-32"
                    placeholder="+ custom"
                    value={newQuickCat}
                    onChange={(e) => setNewQuickCat(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addQuickCategory(); } }}
                  />
                  <Button type="button" size="sm" variant="secondary" onClick={addQuickCategory}>Add</Button>
                </div>
              </div>
            </div>

            {/* Amount + notes + save */}
            <div className="grid grid-cols-1 md:grid-cols-[1fr_2fr_auto] gap-2">
              <Input
                type="text"
                inputMode="decimal"
                placeholder="Amount ₹"
                value={qAmount}
                onChange={(e) => setQAmount(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") quickAdd(); }}
              />
              <Input
                placeholder="Notes (optional)"
                value={qNotes}
                onChange={(e) => setQNotes(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") quickAdd(); }}
              />
              <Button onClick={quickAdd} disabled={qSaving}>
                <Plus className="h-4 w-4 mr-1" /> Add expense
              </Button>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="text-sm text-muted-foreground">
              {selected.size > 0 ? `${selected.size} selected` : `${expenses.length} entries`}
            </div>
            <div className="flex gap-2">
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button size="sm" variant="outline" disabled={!selected.size}>
                    <Trash2 className="h-4 w-4 mr-1" /> Delete selected
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete {selected.size} expense{selected.size > 1 ? "s" : ""}?</AlertDialogTitle>
                    <AlertDialogDescription>This cannot be undone.</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction onClick={deleteSelected}>Delete</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
              <AlertDialog open={deleteAllOpen} onOpenChange={(v) => { setDeleteAllOpen(v); if (!v) setDeleteAllPwd(""); }}>
                <AlertDialogTrigger asChild>
                  <Button size="sm" variant="destructive" disabled={!expenses.length}>
                    <Trash2 className="h-4 w-4 mr-1" /> Delete all
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete ALL expenses?</AlertDialogTitle>
                    <AlertDialogDescription>This permanently removes every expense entry. This cannot be undone.</AlertDialogDescription>
                  </AlertDialogHeader>
                  {getSecuritySettings().lockEnabled && (
                    <div className="space-y-1.5 py-2">
                      <Label htmlFor="del-all-pwd">Enter app password to confirm</Label>
                      <Input
                        id="del-all-pwd"
                        type="password"
                        value={deleteAllPwd}
                        onChange={(e) => setDeleteAllPwd(e.target.value)}
                        placeholder="App password"
                      />
                    </div>
                  )}
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={async (ev) => {
                        const sec = getSecuritySettings();
                        if (sec.lockEnabled) {
                          ev.preventDefault();
                          const ok = await verifyPassword(deleteAllPwd, sec.passwordHash);
                          if (!ok) {
                            toast.error("Incorrect app password");
                            return;
                          }
                          setDeleteAllOpen(false);
                          setDeleteAllPwd("");
                        }
                        deleteAll();
                      }}
                    >
                      Delete all
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </div>

          {/* Mobile Expense Cards */}
          <div className="md:hidden space-y-2.5">
            {loading ? (
              <div className="text-center py-6 text-sm text-muted-foreground">Loading…</div>
            ) : expenses.length === 0 ? (
              <div className="text-center py-6 text-sm text-muted-foreground border rounded-lg bg-card">No expenses yet.</div>
            ) : (
              expenses.map((e) => {
                const d = diesel[e.id];
                return (
                  <div key={e.id} className="rounded-lg border bg-card p-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <Checkbox
                          className="mt-1"
                          checked={selected.has(e.id)}
                          onCheckedChange={() => toggleSel(e.id)}
                          aria-label="Select row"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-sm truncate">{catName_(e.category_id)}</div>
                          <div className="text-xs text-muted-foreground">
                            {new Date(e.date).toLocaleDateString("en-IN")} · {lorryLabel(e.lorry_id)} · {tripLabel(e.trip_id)}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-semibold text-sm tabular-nums">₹{Number(e.amount).toLocaleString("en-IN")}</div>
                        {d && <div className="text-xs text-muted-foreground">{d.litres}L × ₹{d.rate}</div>}
                      </div>
                    </div>
                    {e.notes && <div className="text-xs text-muted-foreground truncate">{e.notes}</div>}
                    <div className="flex justify-end gap-1 pt-1 border-t">
                      <Button size="sm" variant="ghost" className="min-h-10 min-w-10" onClick={() => setEditing(e)}>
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
                            <AlertDialogTitle>Delete this expense?</AlertDialogTitle>
                            <AlertDialogDescription>This cannot be undone.</AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction onClick={() => removeExpense(e.id)}>Delete</AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="hidden md:block border rounded-md overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <Checkbox
                      checked={expenses.length > 0 && selected.size === expenses.length}
                      onCheckedChange={toggleSelAll}
                      aria-label="Select all"
                    />
                  </TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Lorry</TableHead>
                  <TableHead>Trip</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Notes</TableHead>
                  <TableHead className="w-24"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow><TableCell colSpan={8} className="text-center py-6 text-muted-foreground">Loading…</TableCell></TableRow>
                ) : expenses.length === 0 ? (
                  <TableRow><TableCell colSpan={8} className="text-center py-6 text-muted-foreground">No expenses yet.</TableCell></TableRow>
                ) : expenses.map((e) => {
                  const d = diesel[e.id];
                  return (
                    <TableRow key={e.id} data-state={selected.has(e.id) ? "selected" : undefined}>
                      <TableCell>
                        <Checkbox
                          checked={selected.has(e.id)}
                          onCheckedChange={() => toggleSel(e.id)}
                          aria-label="Select row"
                        />
                      </TableCell>
                      <TableCell>{new Date(e.date).toLocaleDateString()}</TableCell>
                      <TableCell>{catName_(e.category_id)}</TableCell>
                      <TableCell>{lorryLabel(e.lorry_id)}</TableCell>
                      <TableCell>{tripLabel(e.trip_id)}</TableCell>
                      <TableCell className="text-right font-medium">
                        {Number(e.amount).toLocaleString()}
                        {d && (
                          <div className="text-xs text-muted-foreground">
                            {d.litres}L × {d.rate}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="max-w-[200px] truncate">{e.notes ?? ""}</TableCell>
                      <TableCell>
                        <div className="flex gap-1 justify-end">
                          <Button size="icon" variant="ghost" onClick={() => setEditing(e)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button size="icon" variant="ghost"><Trash2 className="h-4 w-4" /></Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Delete this expense?</AlertDialogTitle>
                                <AlertDialogDescription>This cannot be undone.</AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction onClick={() => removeExpense(e.id)}>Delete</AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          {hasMoreExpenses && (
            <div className="flex justify-center pt-2">
              <Button
                variant="outline"
                className="min-h-11"
                onClick={() => {
                  const nextLimit = expenseLimit + 200;
                  setExpenseLimit(nextLimit);
                  load(nextLimit);
                }}
              >
                Load older expenses (+200)
              </Button>
            </div>
          )}
        </TabsContent>

        <TabsContent value="categories" className="mt-4 space-y-4">
          <div className="flex gap-2 max-w-md">
            <Input placeholder="New category name" value={catName} onChange={(e) => setCatName(e.target.value)} />
            <Button onClick={addCategory}>Add</Button>
          </div>
          <div className="border rounded-md max-w-md">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead className="w-20"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {categories.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>{c.name}{c.is_default && <span className="text-xs text-muted-foreground ml-2">default</span>}</TableCell>
                    <TableCell>
                      <Button size="icon" variant="ghost" onClick={() => removeCategory(c.id)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {hasMoreExpenses && (
            <div className="flex justify-center pt-2">
              <Button
                variant="outline"
                className="min-h-11"
                onClick={() => {
                  const nextLimit = expenseLimit + 200;
                  setExpenseLimit(nextLimit);
                  load(nextLimit);
                }}
              >
                Load older expenses (+200)
              </Button>
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Add expense dialog — simple single-entry form */}
      <Dialog open={bulkOpen} onOpenChange={setBulkOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Add expense</DialogTitle></DialogHeader>
          {rows[0] && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Date</Label>
                <Input type="date" value={rows[0].date}
                  onChange={(e) => setRows([{ ...rows[0], date: e.target.value }])} />
              </div>
              <div>
                <Label>Amount</Label>
                <Input type="text" inputMode="decimal" placeholder="0" value={rows[0].amount}
                  onChange={(e) => setRows([{ ...rows[0], amount: e.target.value }])} />
              </div>
              <div className="col-span-2">
                <Label>Category</Label>
                <NativeSelect value={rows[0].category_id}
                  onChange={(v) => setRows([{ ...rows[0], category_id: v }])}>
                  <option value="">— Select category —</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </NativeSelect>
              </div>
              <div>
                <Label>Lorry <span className="text-destructive">*</span></Label>
                <NativeSelect value={rows[0].lorry_id}
                  onChange={(v) => setRows([{ ...rows[0], lorry_id: v }])}>
                  <option value="">— Select lorry —</option>
                  {lorries.map((l) => <option key={l.id} value={l.id}>{l.reg_number}</option>)}
                </NativeSelect>
              </div>
              <div>
                <Label>Trip <span className="text-destructive">*</span></Label>
                <NativeSelect value={rows[0].trip_id}
                  onChange={(v) => setRows([{ ...rows[0], trip_id: v }])}>
                  <option value="">— Select trip —</option>
                  {trips.map((t) => <option key={t.id} value={t.id}>#{t.trip_number}</option>)}
                </NativeSelect>
              </div>
              <div className="col-span-2">
                <Label>Notes <span className="text-muted-foreground text-xs">(optional)</span></Label>
                <Textarea value={rows[0].notes}
                  onChange={(e) => setRows([{ ...rows[0], notes: e.target.value }])} />
              </div>
            </div>
          )}
          <DialogFooter className="flex-col-reverse sm:flex-row gap-2">
            <Button variant="outline" onClick={() => setBulkOpen(false)}>Cancel</Button>
            <Button variant="secondary" onClick={async () => { await saveBulk(); setBulkOpen(true); setRows([emptyRow()]); }}>
              Save & add another
            </Button>
            <Button onClick={saveBulk}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>


      {/* Diesel dialog */}
      <Dialog open={dieselOpen} onOpenChange={setDieselOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Diesel entry</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Date</Label>
              <Input type="date" value={dDate} onChange={(e) => setDDate(e.target.value)} />
            </div>
            <div>
              <Label>Lorry <span className="text-destructive">*</span></Label>
              <NativeSelect value={dLorry} onChange={setDLorry}>
                <option value="">Select lorry</option>
                {lorries.map((l) => <option key={l.id} value={l.id}>{l.reg_number}</option>)}
              </NativeSelect>
            </div>
            <div className="col-span-2">
              <Label>Trip <span className="text-destructive">*</span></Label>
              <NativeSelect value={dTrip} onChange={setDTrip}>
                <option value="">— Select trip —</option>
                {trips.map((t) => <option key={t.id} value={t.id}>#{t.trip_number}{t.from_loc ? ` ${t.from_loc}→${t.to_loc ?? ""}` : ""}</option>)}
              </NativeSelect>
            </div>
            <div>
              <Label>Litres</Label>
              <Input type="text" inputMode="decimal" value={dLitres} onChange={(e) => setDLitres(e.target.value)} />
            </div>
            <div>
              <Label>Amount (₹)</Label>
              <Input type="text" inputMode="decimal" value={dAmount} onChange={(e) => setDAmount(e.target.value)} />
            </div>
            <div className="col-span-2">
              <Label>Average rate (₹/L) — auto</Label>
              <Input value={dLitres && dAmount && Number(dLitres) > 0 ? (Number(dAmount) / Number(dLitres)).toFixed(2) : ""} readOnly />
            </div>
            <div className="col-span-2">
              <Label>Notes</Label>
              <Textarea value={dNotes} onChange={(e) => setDNotes(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDieselOpen(false)}>Cancel</Button>
            <Button onClick={saveDiesel}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit dialog */}
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit expense</DialogTitle></DialogHeader>
          {editing && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Date</Label>
                <Input type="date" value={editing.date} onChange={(e) => setEditing({ ...editing, date: e.target.value })} />
              </div>
              <div>
                <Label>Amount</Label>
                <Input type="text" inputMode="decimal" value={String(editing.amount)}
                  onChange={(e) => setEditing({ ...editing, amount: Number(e.target.value) || 0 })} />
              </div>
              <div>
                <Label>Category</Label>
                <NativeSelect value={editing.category_id ?? ""} onChange={(v) => setEditing({ ...editing, category_id: v || null })}>
                  <option value="">—</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </NativeSelect>
              </div>
              <div>
                <Label>Lorry <span className="text-destructive">*</span></Label>
                <NativeSelect value={editing.lorry_id ?? ""} onChange={(v) => setEditing({ ...editing, lorry_id: v || null })}>
                  <option value="">— Select lorry —</option>
                  {lorries.map((l) => <option key={l.id} value={l.id}>{l.reg_number}</option>)}
                </NativeSelect>
              </div>
              <div className="col-span-2">
                <Label>Trip <span className="text-destructive">*</span></Label>
                <NativeSelect value={editing.trip_id ?? ""} onChange={(v) => setEditing({ ...editing, trip_id: v || null })}>
                  <option value="">— Select trip —</option>
                  {trips.map((t) => <option key={t.id} value={t.id}>#{t.trip_number}</option>)}
                </NativeSelect>
              </div>
              <div className="col-span-2">
                <Label>Notes</Label>
                <Textarea value={editing.notes ?? ""} onChange={(e) => setEditing({ ...editing, notes: e.target.value })} />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={saveEdit}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
