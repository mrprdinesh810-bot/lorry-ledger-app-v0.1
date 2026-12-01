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
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Pencil, Trash2, Plus, FileText, X } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/lorries")({
  component: LorriesPage,
});

type Lorry = {
  id: string;
  reg_number: string;
  nickname: string | null;
};

type LorryDoc = {
  id: string;
  lorry_id: string;
  doc_type: string;
  expiry_date: string;
  amount?: number;
};

function daysUntil(date: string) {
  const d = new Date(date).getTime();
  const now = new Date().setHours(0, 0, 0, 0);
  return Math.ceil((d - now) / (1000 * 60 * 60 * 24));
}

function LorriesPage() {
  const [lorries, setLorries] = useState<Lorry[]>([]);
  const [docs, setDocs] = useState<LorryDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Lorry | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [docsFor, setDocsFor] = useState<Lorry | null>(null);

  async function load() {
    setLoading(true);
    const [{ data: l, error: e1 }, { data: d, error: e2 }] = await Promise.all([
      supabase.from("lorries").select("*").order("created_at", { ascending: false }),
      supabase.from("lorry_documents").select("*").order("expiry_date"),
    ]);
    if (e1 || e2) toast.error(e1?.message || e2?.message || "Failed to load lorries");
    setLorries(l ?? []);
    setDocs(d ?? []);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  async function handleDelete(id: string) {
    const { error } = await supabase.from("lorries").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Lorry deleted");
    load();
  }

  return (
    <div className="p-4 md:p-6 space-y-4 md:space-y-6">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl md:text-2xl font-semibold">Lorries</h1>
          <p className="text-sm text-muted-foreground">Manage vehicles and their documents.</p>
        </div>
        <Button className="min-h-11" onClick={() => { setEditing(null); setFormOpen(true); }}>
          <Plus className="h-4 w-4 mr-1" /> Add Lorry
        </Button>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-2.5">
        {loading ? (
          <div className="text-center py-8 text-sm text-muted-foreground">Loading…</div>
        ) : lorries.length === 0 ? (
          <div className="text-center py-8 text-sm text-muted-foreground border rounded-lg bg-card">
            No lorries yet. Add your first one.
          </div>
        ) : (
          lorries.map((l) => {
            const ldocs = docs.filter((d) => d.lorry_id === l.id);
            const expiring = ldocs.filter((d) => daysUntil(d.expiry_date) <= 30);
            return (
              <div key={l.id} className="rounded-lg border bg-card p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-base">{l.reg_number}</div>
                    {l.nickname && <div className="text-xs text-muted-foreground">{l.nickname}</div>}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="outline">{ldocs.length} docs</Badge>
                    {expiring.length > 0 && (
                      <Badge variant="destructive">{expiring.length} expiring</Badge>
                    )}
                  </div>
                </div>
                <div className="flex justify-end gap-1 pt-2 border-t">
                  <Button size="sm" variant="outline" className="min-h-10" onClick={() => setDocsFor(l)}>
                    <FileText className="h-4 w-4 mr-1" /> Docs
                  </Button>
                  <Button size="sm" variant="ghost" className="min-h-10 min-w-10" onClick={() => { setEditing(l); setFormOpen(true); }}>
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
                        <AlertDialogTitle>Delete {l.reg_number}?</AlertDialogTitle>
                        <AlertDialogDescription>
                          This will also delete its documents. Trips referencing it will be kept but unlinked.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={() => handleDelete(l.id)}>Delete</AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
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
              <TableHead>Reg. Number</TableHead>
              <TableHead>Nickname</TableHead>
              <TableHead>Documents</TableHead>
              <TableHead className="w-40 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow><TableCell colSpan={4} className="text-center py-8 text-muted-foreground">Loading…</TableCell></TableRow>
            ) : lorries.length === 0 ? (
              <TableRow><TableCell colSpan={4} className="text-center py-8 text-muted-foreground">No lorries yet. Add your first one.</TableCell></TableRow>
            ) : lorries.map((l) => {
              const ldocs = docs.filter((d) => d.lorry_id === l.id);
              const expiring = ldocs.filter((d) => daysUntil(d.expiry_date) <= 30);
              return (
                <TableRow key={l.id}>
                  <TableCell className="font-medium">{l.reg_number}</TableCell>
                  <TableCell>{l.nickname || "—"}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline">{ldocs.length}</Badge>
                      {expiring.length > 0 && (
                        <Badge variant="destructive">{expiring.length} expiring</Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right space-x-1">
                    <Button size="sm" variant="ghost" onClick={() => setDocsFor(l)}>
                      <FileText className="h-4 w-4" />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => { setEditing(l); setFormOpen(true); }}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button size="sm" variant="ghost"><Trash2 className="h-4 w-4 text-destructive" /></Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Delete {l.reg_number}?</AlertDialogTitle>
                          <AlertDialogDescription>
                            This will also delete its documents. Trips referencing it will be kept but unlinked.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction onClick={() => handleDelete(l.id)}>Delete</AlertDialogAction>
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

      <LorryFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        lorry={editing}
        onSaved={load}
      />

      <DocsDialog
        lorry={docsFor}
        onClose={() => setDocsFor(null)}
        docs={docs.filter((d) => d.lorry_id === docsFor?.id)}
        onChanged={load}
      />
    </div>
  );
}

function LorryFormDialog({
  open, onOpenChange, lorry, onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  lorry: Lorry | null;
  onSaved: () => void;
}) {
  const [reg, setReg] = useState("");
  const [nick, setNick] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setReg(lorry?.reg_number ?? "");
    setNick(lorry?.nickname ?? "");
  }, [lorry, open]);

  async function save() {
    if (!reg.trim()) return toast.error("Reg. number is required");
    setSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setSaving(false); return; }
    const payload = { reg_number: reg.trim(), nickname: nick.trim() || null, user_id: user.id };
    const { error } = lorry
      ? await supabase.from("lorries").update(payload).eq("id", lorry.id)
      : await supabase.from("lorries").insert(payload);
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success(lorry ? "Lorry updated" : "Lorry added");
    onOpenChange(false);
    onSaved();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{lorry ? "Edit Lorry" : "Add Lorry"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="reg">Registration Number</Label>
            <Input id="reg" value={reg} onChange={(e) => setReg(e.target.value)} placeholder="MH-12-AB-1234" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="nick">Nickname (optional)</Label>
            <Input id="nick" value={nick} onChange={(e) => setNick(e.target.value)} placeholder="Big Truck" />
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

const DEFAULT_DOC_TYPES = ["Insurance", "Fitness", "Permit", "PUC", "Road Tax", "Registration"];
const todayStr = () => todayISO();

function DocsDialog({
  lorry, onClose, docs, onChanged,
}: {
  lorry: Lorry | null;
  onClose: () => void;
  docs: LorryDoc[];
  onChanged: () => void;
}) {
  const [type, setType] = useState(DEFAULT_DOC_TYPES[0]);
  const [customType, setCustomType] = useState("");
  const [expiry, setExpiry] = useState(todayStr());
  const [amount, setAmount] = useState("");
  const [saving, setSaving] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);

  useEffect(() => {
    setType(DEFAULT_DOC_TYPES[0]);
    setCustomType("");
    setExpiry(todayStr());
    setAmount("");
    setEditId(null);
  }, [lorry]);

  if (!lorry) return null;

  function startEdit(d: LorryDoc) {
    setEditId(d.id);
    if (DEFAULT_DOC_TYPES.includes(d.doc_type)) {
      setType(d.doc_type);
      setCustomType("");
    } else {
      setType("__custom");
      setCustomType(d.doc_type);
    }
    setExpiry(d.expiry_date);
    setAmount(d.amount ? String(d.amount) : "");
  }

  function cancelEdit() {
    setEditId(null);
    setType(DEFAULT_DOC_TYPES[0]);
    setCustomType("");
    setExpiry(todayStr());
    setAmount("");
  }

  async function save() {
    const finalType = type === "__custom" ? customType.trim() : type;
    if (!finalType) return toast.error("Document type required");
    if (!expiry) return toast.error("Expiry date required");
    const parsedAmount = Number(amount) || 0;
    setSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setSaving(false); return; }
    const { error } = editId
      ? await supabase.from("lorry_documents")
          .update({ doc_type: finalType, expiry_date: expiry, amount: parsedAmount })
          .eq("id", editId)
      : await supabase.from("lorry_documents").insert({
          lorry_id: lorry!.id, doc_type: finalType, expiry_date: expiry, amount: parsedAmount, user_id: user.id,
        });
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success(editId ? "Document updated" : "Document added");
    cancelEdit();
    onChanged();
    syncReminders().catch(() => {});
  }

  async function remove(id: string) {
    const { error } = await supabase.from("lorry_documents").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Document removed");
    if (editId === id) cancelEdit();
    onChanged();
    syncReminders().catch(() => {});
  }

  return (
    <Dialog open={!!lorry} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Documents — {lorry.reg_number}</DialogTitle>
        </DialogHeader>

        <div className="border rounded-md max-h-72 overflow-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Type</TableHead>
                <TableHead>Expiry</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-24"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {docs.length === 0 ? (
                <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground py-4">No documents yet.</TableCell></TableRow>
              ) : docs.map((d) => {
                const days = daysUntil(d.expiry_date);
                return (
                  <TableRow key={d.id} className={editId === d.id ? "bg-muted/50" : ""}>
                    <TableCell>{d.doc_type}</TableCell>
                    <TableCell>{new Date(d.expiry_date).toLocaleDateString()}</TableCell>
                    <TableCell>
                      {days < 0 ? <Badge variant="destructive">Expired</Badge>
                        : days <= 30 ? <Badge variant="destructive">{days}d left</Badge>
                        : <Badge variant="outline">{days}d left</Badge>}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="ghost" onClick={() => startEdit(d)}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => remove(d.id)}>
                        <X className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2">
          <div className="space-y-2">
            <Label>Type</Label>
            <select
              className="w-full h-9 rounded-md border bg-background px-3 text-sm"
              value={type}
              onChange={(e) => setType(e.target.value)}
            >
              {DEFAULT_DOC_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              <option value="__custom">Custom…</option>
            </select>
            {type === "__custom" && (
              <Input
                placeholder="Custom type"
                value={customType}
                onChange={(e) => setCustomType(e.target.value)}
              />
            )}
          </div>
          <div className="space-y-2">
            <Label>Expiry Date</Label>
            <Input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Amount (₹)</Label>
            <Input
              type="text"
              inputMode="decimal"
              placeholder="0"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
            />
          </div>
          <div className="flex items-end gap-2">
            <Button className="flex-1" onClick={save} disabled={saving}>
              <Plus className="h-4 w-4 mr-1" /> {editId ? "Update" : "Add"}
            </Button>
            {editId && (
              <Button variant="outline" onClick={cancelEdit}>Cancel</Button>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
