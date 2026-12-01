import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/documents")({
  component: DocumentsPage,
});

type Row = {
  id: string;
  docId: string | null; // lorry_documents.id when kind === "Lorry"
  kind: "Lorry" | "Driver";
  owner: string;
  doc_type: string;
  expiry: string;
  daysLeft: number;
  amount: number; // only meaningful for Lorry docs
};

function statusOf(days: number) {
  if (days < 0) return { label: "Expired", variant: "destructive" as const };
  if (days <= 7) return { label: `${days}d left`, variant: "destructive" as const };
  if (days <= 30) return { label: `${days}d left`, variant: "secondary" as const };
  return { label: `${days}d left`, variant: "outline" as const };
}

const fmtINR = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

function DocumentsPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [threshold, setThreshold] = useState("30");
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const load = async () => {
    setLoading(true);
    const [{ data: lDocs, error: e1 }, { data: drvs, error: e2 }] = await Promise.all([
      supabase.from("lorry_documents").select("id, doc_type, expiry_date, amount, lorries(reg_number, nickname)"),
      supabase.from("drivers").select("id, name, license_number, license_expiry"),
    ]);
    if (e1 || e2) {
      toast.error(e1?.message || e2?.message || "Failed to load");
      setLoading(false);
      return;
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const out: Row[] = [];
    (lDocs ?? []).forEach((d: any) => {
      const exp = new Date(d.expiry_date);
      const days = Math.ceil((exp.getTime() - today.getTime()) / 86400000);
      const l = d.lorries;
      out.push({
        id: `l-${d.id}`,
        docId: d.id,
        kind: "Lorry",
        owner: l ? `${l.reg_number}${l.nickname ? ` (${l.nickname})` : ""}` : "—",
        doc_type: d.doc_type,
        expiry: d.expiry_date,
        daysLeft: days,
        amount: Number(d.amount) || 0,
      });
    });
    (drvs ?? []).forEach((d: any) => {
      if (!d.license_expiry) return;
      const exp = new Date(d.license_expiry);
      const days = Math.ceil((exp.getTime() - today.getTime()) / 86400000);
      out.push({
        id: `d-${d.id}`,
        docId: null,
        kind: "Driver",
        owner: d.name,
        doc_type: `License${d.license_number ? ` (${d.license_number})` : ""}`,
        expiry: d.license_expiry,
        daysLeft: days,
        amount: 0,
      });
    });
    out.sort((a, b) => a.daysLeft - b.daysLeft);
    setRows(out);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const t = parseInt(threshold || "30", 10) || 30;
  const expiring = useMemo(() => rows.filter((r) => r.daysLeft >= 0 && r.daysLeft <= t), [rows, t]);
  const expired = useMemo(() => rows.filter((r) => r.daysLeft < 0), [rows]);
  const totalDocSpend = useMemo(() => rows.reduce((s, r) => s + (r.kind === "Lorry" ? r.amount : 0), 0), [rows]);

  const saveAmount = async (r: Row) => {
    if (!r.docId) return;
    const raw = drafts[r.id];
    if (raw === undefined) return;
    const val = parseFloat(raw.replace(/[^0-9.]/g, "")) || 0;
    if (val === r.amount) {
      setDrafts((d) => { const c = { ...d }; delete c[r.id]; return c; });
      return;
    }
    const { error } = await supabase.from("lorry_documents").update({ amount: val }).eq("id", r.docId);
    if (error) { toast.error(error.message); return; }
    setRows((rs) => rs.map((x) => x.id === r.id ? { ...x, amount: val } : x));
    setDrafts((d) => { const c = { ...d }; delete c[r.id]; return c; });
    toast.success("Amount saved");
  };

  const renderMatrix = () => {
    const lorryRows = rows.filter((r) => r.kind === "Lorry");
    const lorries = Array.from(new Set(lorryRows.map((r) => r.owner))).sort();
    const docTypes = Array.from(new Set(lorryRows.map((r) => r.doc_type))).sort();
    const byKey = new Map(lorryRows.map((r) => [`${r.owner}__${r.doc_type}`, r]));
    if (lorries.length === 0 || docTypes.length === 0) {
      return <div className="text-center text-muted-foreground py-8">{loading ? "Loading..." : "No lorry documents yet."}</div>;
    }
    return (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="sticky left-0 bg-background z-10">Lorry</TableHead>
            {docTypes.map((dt) => (
              <TableHead key={dt} className="text-right min-w-[140px]">{dt} (₹)</TableHead>
            ))}
            <TableHead className="text-right">Total (₹)</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {lorries.map((owner) => {
            const rowTotal = docTypes.reduce((s, dt) => s + (byKey.get(`${owner}__${dt}`)?.amount ?? 0), 0);
            return (
              <TableRow key={owner}>
                <TableCell className="sticky left-0 bg-background z-10 font-medium">{owner}</TableCell>
                {docTypes.map((dt) => {
                  const r = byKey.get(`${owner}__${dt}`);
                  if (!r) return <TableCell key={dt} className="text-right text-muted-foreground">—</TableCell>;
                  const s = statusOf(r.daysLeft);
                  const draftVal = drafts[r.id];
                  const shown = draftVal !== undefined ? draftVal : (r.amount ? String(r.amount) : "");
                  return (
                    <TableCell key={dt} className="text-right align-top">
                      <Input
                        type="text"
                        inputMode="decimal"
                        value={shown}
                        placeholder="0"
                        onChange={(e) => setDrafts((d) => ({ ...d, [r.id]: e.target.value.replace(/[^0-9.]/g, "") }))}
                        onBlur={() => saveAmount(r)}
                        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                        className="w-28 ml-auto text-right tabular-nums"
                      />
                      <div className="mt-1 flex justify-end gap-2 text-[10px] text-muted-foreground">
                        <span>{new Date(r.expiry).toLocaleDateString()}</span>
                        <Badge variant={s.variant} className="text-[10px] px-1 py-0">{s.label}</Badge>
                      </div>
                    </TableCell>
                  );
                })}
                <TableCell className="text-right font-semibold tabular-nums">{fmtINR(rowTotal)}</TableCell>
              </TableRow>
            );
          })}
          <TableRow>
            <TableCell className="sticky left-0 bg-background z-10 font-semibold">Total</TableCell>
            {docTypes.map((dt) => {
              const colTotal = lorries.reduce((s, owner) => s + (byKey.get(`${owner}__${dt}`)?.amount ?? 0), 0);
              return <TableCell key={dt} className="text-right font-semibold tabular-nums">{fmtINR(colTotal)}</TableCell>;
            })}
            <TableCell className="text-right font-semibold tabular-nums">{fmtINR(totalDocSpend)}</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    );
  };

  const renderTable = (data: Row[]) => (
    <>
      <div className="md:hidden space-y-2.5">
        {data.length === 0 ? (
          <div className="text-center text-muted-foreground py-8 border rounded-lg bg-card">
            {loading ? "Loading..." : "Nothing here."}
          </div>
        ) : (
          data.map((r) => {
            const s = statusOf(r.daysLeft);
            const draftVal = drafts[r.id];
            const shown = draftVal !== undefined ? draftVal : (r.amount ? String(r.amount) : "");
            return (
              <div key={r.id} className="rounded-lg border bg-card p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-sm">{r.owner}</div>
                    <div className="text-xs text-muted-foreground">
                      {r.kind} · {r.doc_type} · {new Date(r.expiry).toLocaleDateString("en-IN")}
                    </div>
                  </div>
                  <Badge variant={s.variant}>{s.label}</Badge>
                </div>
                {r.kind === "Lorry" && (
                  <div className="flex items-center justify-between gap-3 pt-2 border-t">
                    <span className="text-xs text-muted-foreground">Amount Paid (₹)</span>
                    <Input
                      type="text"
                      inputMode="decimal"
                      value={shown}
                      placeholder="0"
                      onChange={(e) => setDrafts((d) => ({ ...d, [r.id]: e.target.value.replace(/[^0-9.]/g, "") }))}
                      onBlur={() => saveAmount(r)}
                      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                      className="w-32 text-right tabular-nums"
                    />
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="hidden md:block">
        <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Type</TableHead>
          <TableHead>Owner</TableHead>
          <TableHead>Document</TableHead>
          <TableHead>Expiry</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="text-right">Amount Paid (₹)</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {data.length === 0 ? (
          <TableRow>
            <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
              {loading ? "Loading..." : "Nothing here."}
            </TableCell>
          </TableRow>
        ) : (
          data.map((r) => {
            const s = statusOf(r.daysLeft);
            const draftVal = drafts[r.id];
            const shown = draftVal !== undefined ? draftVal : (r.amount ? String(r.amount) : "");
            return (
              <TableRow key={r.id}>
                <TableCell>{r.kind}</TableCell>
                <TableCell>{r.owner}</TableCell>
                <TableCell>{r.doc_type}</TableCell>
                <TableCell>{new Date(r.expiry).toLocaleDateString()}</TableCell>
                <TableCell><Badge variant={s.variant}>{s.label}</Badge></TableCell>
                <TableCell className="text-right">
                  {r.kind === "Lorry" ? (
                    <Input
                      type="text"
                      inputMode="decimal"
                      value={shown}
                      placeholder="0"
                      onChange={(e) => setDrafts((d) => ({ ...d, [r.id]: e.target.value.replace(/[^0-9.]/g, "") }))}
                      onBlur={() => saveAmount(r)}
                      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                      className="w-28 ml-auto text-right tabular-nums"
                    />
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
              </TableRow>
            );
          })
        )}
      </TableBody>
      </Table>
      </div>
    </>
  );

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Documents & Reminders</h1>
          <p className="text-sm text-muted-foreground">Track expiry of lorry documents, driver licenses, and record what you paid for each document.</p>
        </div>
        <div className="flex items-end gap-2">
          <div>
            <Label htmlFor="threshold" className="text-xs">Alert within (days)</Label>
            <Input
              id="threshold"
              type="text"
              inputMode="numeric"
              value={threshold}
              onChange={(e) => setThreshold(e.target.value.replace(/[^0-9]/g, ""))}
              className="w-32"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">Expired</CardTitle></CardHeader><CardContent className="text-2xl font-semibold text-destructive">{expired.length}</CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">Expiring within {t}d</CardTitle></CardHeader><CardContent className="text-2xl font-semibold">{expiring.length}</CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">Total tracked</CardTitle></CardHeader><CardContent className="text-2xl font-semibold">{rows.length}</CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">Total document spend</CardTitle></CardHeader><CardContent className="text-2xl font-semibold">{fmtINR(totalDocSpend)}</CardContent></Card>
      </div>

      <Tabs defaultValue="matrix">
        <TabsList>
          <TabsTrigger value="matrix">By Lorry</TabsTrigger>
          <TabsTrigger value="expiring">Expiring ({expiring.length})</TabsTrigger>
          <TabsTrigger value="expired">Expired ({expired.length})</TabsTrigger>
          <TabsTrigger value="all">All ({rows.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="matrix"><Card><CardContent className="p-0 overflow-x-auto">{renderMatrix()}</CardContent></Card></TabsContent>
        <TabsContent value="expiring"><Card><CardContent className="p-0">{renderTable(expiring)}</CardContent></Card></TabsContent>
        <TabsContent value="expired"><Card><CardContent className="p-0">{renderTable(expired)}</CardContent></Card></TabsContent>
        <TabsContent value="all"><Card><CardContent className="p-0">{renderTable(rows)}</CardContent></Card></TabsContent>
      </Tabs>
    </div>
  );
}
