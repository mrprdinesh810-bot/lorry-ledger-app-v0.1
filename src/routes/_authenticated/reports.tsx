import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx-js-style";
import { supabase } from "@/integrations/supabase/client";
import { todayISO } from "@/lib/date";
import { getPlatform } from "@/platform";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Download } from "lucide-react";

export const Route = createFileRoute("/_authenticated/reports")({
  component: ReportsPage,
});

type Lorry = { id: string; reg_number: string; nickname: string | null };
type Trip = {
  id: string;
  trip_number: number;
  date: string;
  from_loc: string | null;
  to_loc: string | null;
  customer_name: string | null;
  freight_income: number;
};
type Leg = { trip_id: string; position: number; from_loc: string; to_loc: string; date: string | null; income: number };
type Exp = {
  id: string;
  trip_id: string | null;
  date: string;
  category: string;
  amount: number;
};
type DocRow = { id: string; doc_type: string; expiry_date: string; amount: number };

const fmtDate = (s: string | null) => {
  if (!s) return "";
  const [y, m, d] = s.split("-");
  return `${d}-${m}-${y.slice(2)}`;
};
const fmtINR = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

const GREEN = "0F5132";
const GREEN_LIGHT = "D1FADF";
const GREEN_SOFT = "A7F3D0";
const ZEBRA = "F6FBF8";

type TripGroup = {
  trip: Trip;
  legs: Leg[];
  expenses: Exp[];
  income: number;
  expense: number;
};

function ReportsPage() {
  const [lorries, setLorries] = useState<Lorry[]>([]);
  const [lorryId, setLorryId] = useState("");
  const [from, setFrom] = useState(todayISO);
  const [to, setTo] = useState(todayISO);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [legs, setLegs] = useState<Leg[]>([]);
  const [expenses, setExpenses] = useState<Exp[]>([]);
  const [docs, setDocs] = useState<DocRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from("lorries")
        .select("id,reg_number,nickname")
        .order("reg_number");
      setLorries((data as Lorry[]) || []);
    })();
  }, []);

  const lorry = useMemo(() => lorries.find((l) => l.id === lorryId), [lorries, lorryId]);

  async function loadData() {
    if (!lorryId) return;
    setLoading(true);
    try {
      const range = (col: string, q: any) => {
        if (from) q = q.gte(col, from);
        if (to) q = q.lte(col, to);
        return q;
      };
      let tQ: any = supabase.from("trips").select("*").eq("lorry_id", lorryId).order("trip_number");
      tQ = range("date", tQ);
      let eQ: any = supabase.from("expenses").select("*").eq("lorry_id", lorryId).order("date");
      eQ = range("date", eQ);
      const docsQ = supabase
        .from("lorry_documents")
        .select("id,doc_type,expiry_date,amount")
        .eq("lorry_id", lorryId)
        .order("expiry_date");
      const [tR, eR, dR] = await Promise.all([tQ, eQ, docsQ]);
      const tripData = (tR.data || []) as any[];
      const expData = (eR.data || []) as any[];
      setDocs(
        (((dR as any).data) || [])
          .map((d: any) => ({
            id: d.id,
            doc_type: d.doc_type,
            expiry_date: d.expiry_date,
            amount: Number(d.amount) || 0,
          }))
          .filter((d: DocRow) => d.amount > 0),
      );

      const tripIds = tripData.map((t) => t.id);
      const catIds = [...new Set(expData.map((e) => e.category_id).filter(Boolean))] as string[];
      const expIds = expData.map((e) => e.id);

      const [legsR, catsR, dieselR] = await Promise.all([
        tripIds.length
          ? supabase.from("trip_legs").select("trip_id,position,from_loc,to_loc,date,income").in("trip_id", tripIds).order("position")
          : Promise.resolve({ data: [] as any[] }),
        catIds.length
          ? supabase.from("expense_categories").select("id,name").in("id", catIds)
          : Promise.resolve({ data: [] as any[] }),
        expIds.length
          ? supabase.from("diesel_entries").select("expense_id,litres,rate").in("expense_id", expIds)
          : Promise.resolve({ data: [] as any[] }),
      ]);
      const catMap = new Map(((catsR as any).data || []).map((c: any) => [c.id, c.name]));
      const dieselMap = new Map(((dieselR as any).data || []).map((d: any) => [d.expense_id, d]));

      setTrips(
        tripData.map((t) => ({
          id: t.id,
          trip_number: t.trip_number,
          date: t.date,
          from_loc: t.from_loc,
          to_loc: t.to_loc,
          customer_name: t.customer_name,
          freight_income: Number(t.freight_income) || 0,
        })),
      );
      setLegs(
        ((legsR as any).data || []).map((l: any) => ({
          trip_id: l.trip_id,
          position: l.position,
          from_loc: l.from_loc || "",
          to_loc: l.to_loc || "",
          date: l.date,
          income: Number(l.income) || 0,
        })),
      );
      setExpenses(
        expData.map((e) => {
          const d = dieselMap.get(e.id) as any;
          const baseCat = d ? "Diesel" : (catMap.get(e.category_id) || e.notes || "Other");
          const category = d
            ? `${baseCat} (${Number(d.litres)}L @ ₹${Number(d.rate).toFixed(2)}/L)`
            : baseCat;
          return {
            id: e.id,
            trip_id: e.trip_id || null,
            date: e.date,
            category,
            amount: Number(e.amount) || 0,
          };
        }),
      );
    } catch (e: any) {
      toast.error(e.message || "Failed to load");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (lorryId) loadData();
    else {
      setTrips([]);
      setLegs([]);
      setExpenses([]);
      setDocs([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lorryId, from, to]);

  const groups = useMemo<TripGroup[]>(() => {
    const expByTrip = new Map<string, Exp[]>();
    expenses.forEach((e) => {
      if (!e.trip_id) return;
      if (!expByTrip.has(e.trip_id)) expByTrip.set(e.trip_id, []);
      expByTrip.get(e.trip_id)!.push(e);
    });
    const legsByTrip = new Map<string, Leg[]>();
    legs.forEach((l) => {
      if (!legsByTrip.has(l.trip_id)) legsByTrip.set(l.trip_id, []);
      legsByTrip.get(l.trip_id)!.push(l);
    });
    return trips.map((t) => {
      const tLegs = (legsByTrip.get(t.id) ?? []).sort((a, b) => a.position - b.position);
      const tExp = expByTrip.get(t.id) ?? [];
      return {
        trip: t,
        legs: tLegs,
        expenses: tExp,
        income: t.freight_income,
        expense: tExp.reduce((s, e) => s + e.amount, 0),
      };
    });
  }, [trips, legs, expenses]);

  const unlinkedExpenses = useMemo(() => expenses.filter((e) => !e.trip_id), [expenses]);
  const documentExpenses = docs; // sourced from lorry_documents.amount
  const documentTotal = useMemo(() => documentExpenses.reduce((s, d) => s + d.amount, 0), [documentExpenses]);
  const tripExpenseTotal = useMemo(() => groups.reduce((s, g) => s + g.expense, 0), [groups]);
  const totals = useMemo(() => {
    const income = groups.reduce((s, g) => s + g.income, 0);
    return { income, expense: tripExpenseTotal, net: income - tripExpenseTotal };
  }, [groups, tripExpenseTotal]);

  async function exportExcel() {
    if (!lorryId) return toast.error("Select a lorry");
    if (!groups.length && !unlinkedExpenses.length && !documentExpenses.length) return toast.error("No data to export");
    setBusy(true);
    try {
      const thin = { style: "thin", color: { rgb: "000000" } } as const;
      const borderAll = { top: thin, bottom: thin, left: thin, right: thin };
      const font = { name: "Calibri", sz: 11, color: { rgb: "000000" } };
      const bold = { ...font, bold: true };
      const moneyFmt = "₹#,##0;[Red]-₹#,##0;-";

      const titleStyle = {
        font: { name: "Calibri", sz: 18, bold: true, color: { rgb: "FFFFFF" } },
        fill: { fgColor: { rgb: GREEN } },
        alignment: { horizontal: "center", vertical: "center" },
        border: borderAll,
      };
      const periodStyle = {
        font: { name: "Calibri", sz: 12, italic: true, color: { rgb: "555555" } },
        alignment: { horizontal: "center", vertical: "center" },
        border: borderAll,
      };
      const tripHeaderStyle = {
        font: { name: "Calibri", sz: 13, bold: true, color: { rgb: "FFFFFF" } },
        fill: { fgColor: { rgb: GREEN } },
        alignment: { horizontal: "left", vertical: "center", indent: 1 },
        border: borderAll,
      };
      const subHeaderStyle = {
        font: { name: "Calibri", sz: 11, bold: true, color: { rgb: "FFFFFF" } },
        fill: { fgColor: { rgb: GREEN } },
        alignment: { horizontal: "center", vertical: "center" },
        border: borderAll,
      };
      const totalStyle = {
        font: { ...bold, color: { rgb: GREEN } },
        fill: { fgColor: { rgb: GREEN_LIGHT } },
        alignment: { vertical: "center" },
        border: borderAll,
      };
      const totalNumStyle = {
        font: { ...bold, color: { rgb: GREEN } },
        fill: { fgColor: { rgb: GREEN_LIGHT } },
        alignment: { horizontal: "right", vertical: "center" },
        border: borderAll,
        numFmt: moneyFmt,
      };
      const netLabelStyle = {
        font: { name: "Calibri", sz: 14, bold: true, color: { rgb: "FFFFFF" } },
        fill: { fgColor: { rgb: GREEN } },
        alignment: { horizontal: "left", vertical: "center", indent: 1 },
        border: borderAll,
      };
      const netNumStyle = (positive: boolean) => ({
        font: { name: "Calibri", sz: 14, bold: true, color: { rgb: positive ? GREEN : "B91C1C" } },
        fill: { fgColor: { rgb: GREEN_SOFT } },
        alignment: { horizontal: "right", vertical: "center" },
        border: borderAll,
        numFmt: moneyFmt,
      });
      const blankFill = (rgb: string) => ({ s: { fill: { fgColor: { rgb } }, border: borderAll }, v: "" });
      const cell = (v: any, opts: { zebra?: boolean; align?: "left" | "right" | "center"; numFmt?: string; bold?: boolean } = {}) => {
        const f: any = { ...font };
        if (opts.bold) f.bold = true;
        const s: any = {
          font: f,
          border: borderAll,
          alignment: { vertical: "center", horizontal: opts.align || (typeof v === "number" ? "right" : "left") },
        };
        if (opts.zebra) s.fill = { fgColor: { rgb: ZEBRA } };
        if (opts.numFmt) s.numFmt = opts.numFmt;
        return { v, t: typeof v === "number" ? "n" : "s", s };
      };

      const data: any[][] = [];
      const merges: { s: { r: number; c: number }; e: { r: number; c: number } }[] = [];
      const COLS = 5;
      const blankRow = () => Array(COLS).fill("");

      // ===== TITLE =====
      const titleText = lorry
        ? `Lorry Ledger — ${lorry.reg_number}${lorry.nickname ? ` (${lorry.nickname})` : ""}`
        : "Lorry Ledger";
      data.push([{ v: titleText, s: titleStyle }, blankFill(GREEN), blankFill(GREEN), blankFill(GREEN), blankFill(GREEN)]);
      merges.push({ s: { r: data.length - 1, c: 0 }, e: { r: data.length - 1, c: 4 } });

      data.push([{ v: `Period: ${from || "—"} to ${to || "—"}`, s: periodStyle }, { v: "", s: periodStyle }, { v: "", s: periodStyle }, { v: "", s: periodStyle }, { v: "", s: periodStyle }]);
      merges.push({ s: { r: data.length - 1, c: 0 }, e: { r: data.length - 1, c: 4 } });

      data.push(blankRow());

      // ===== PER TRIP =====
      groups.forEach((g) => {
        const route = g.legs.length
          ? g.legs.map((l) => l.from_loc).concat(g.legs[g.legs.length - 1].to_loc).join(" → ")
          : `${g.trip.from_loc || ""}${g.trip.to_loc ? " → " + g.trip.to_loc : ""}`;
        const header = `TRIP #${g.trip.trip_number}  •  ${fmtDate(g.trip.date)}  •  ${route}${g.trip.customer_name ? "  •  " + g.trip.customer_name : ""}`;
        data.push([{ v: header, s: tripHeaderStyle }, blankFill(GREEN), blankFill(GREEN), blankFill(GREEN), blankFill(GREEN)]);
        merges.push({ s: { r: data.length - 1, c: 0 }, e: { r: data.length - 1, c: 4 } });

        // Income sub-header
        data.push([
          { v: "Date", s: subHeaderStyle },
          { v: "From", s: subHeaderStyle },
          { v: "To", s: subHeaderStyle },
          { v: "Income", s: subHeaderStyle },
          { v: "Amount (₹)", s: subHeaderStyle },
        ]);
        if (g.legs.length) {
          g.legs.forEach((l, i) => {
            const z = i % 2 === 1;
            data.push([
              cell(fmtDate(l.date || g.trip.date), { zebra: z }),
              cell(l.from_loc, { zebra: z }),
              cell(l.to_loc, { zebra: z }),
              cell("Freight", { zebra: z }),
              cell(l.income, { zebra: z, align: "right", numFmt: moneyFmt }),
            ]);
          });
        } else {
          data.push([
            cell(fmtDate(g.trip.date)),
            cell(g.trip.from_loc || ""),
            cell(g.trip.to_loc || ""),
            cell("Freight"),
            cell(g.income, { align: "right", numFmt: moneyFmt }),
          ]);
        }
        data.push([
          { v: "Trip Income", s: totalStyle },
          { v: "", s: totalStyle },
          { v: "", s: totalStyle },
          { v: "", s: totalStyle },
          { v: g.income, t: "n", s: totalNumStyle },
        ]);
        merges.push({ s: { r: data.length - 1, c: 0 }, e: { r: data.length - 1, c: 3 } });

        // Expenses sub-header
        data.push([
          { v: "Date", s: subHeaderStyle },
          { v: "Category", s: subHeaderStyle },
          { v: "", s: subHeaderStyle },
          { v: "", s: subHeaderStyle },
          { v: "Amount (₹)", s: subHeaderStyle },
        ]);
        merges.push({ s: { r: data.length - 1, c: 1 }, e: { r: data.length - 1, c: 3 } });

        if (g.expenses.length) {
          g.expenses.forEach((e, i) => {
            const z = i % 2 === 1;
            const rowIdx = data.length;
            data.push([
              cell(fmtDate(e.date), { zebra: z }),
              cell(e.category, { zebra: z }),
              { v: "", s: { fill: z ? { fgColor: { rgb: ZEBRA } } : undefined, border: borderAll } },
              { v: "", s: { fill: z ? { fgColor: { rgb: ZEBRA } } : undefined, border: borderAll } },
              cell(e.amount, { zebra: z, align: "right", numFmt: moneyFmt }),
            ]);
            merges.push({ s: { r: rowIdx, c: 1 }, e: { r: rowIdx, c: 3 } });
          });
        } else {
          const rowIdx = data.length;
          data.push([
            cell("—"),
            cell("No expenses for this trip"),
            { v: "", s: { border: borderAll } },
            { v: "", s: { border: borderAll } },
            cell(0, { align: "right", numFmt: moneyFmt }),
          ]);
          merges.push({ s: { r: rowIdx, c: 1 }, e: { r: rowIdx, c: 3 } });
        }
        data.push([
          { v: "Trip Expenses", s: totalStyle },
          { v: "", s: totalStyle },
          { v: "", s: totalStyle },
          { v: "", s: totalStyle },
          { v: g.expense, t: "n", s: totalNumStyle },
        ]);
        merges.push({ s: { r: data.length - 1, c: 0 }, e: { r: data.length - 1, c: 3 } });

        // Trip net
        const tripNet = g.income - g.expense;
        data.push([
          { v: "Trip Profit", s: netLabelStyle },
          { v: "", s: netLabelStyle },
          { v: "", s: netLabelStyle },
          { v: "", s: netLabelStyle },
          { v: tripNet, t: "n", s: netNumStyle(tripNet >= 0) },
        ]);
        merges.push({ s: { r: data.length - 1, c: 0 }, e: { r: data.length - 1, c: 3 } });

        data.push(blankRow());
      });

      // ===== DOCUMENT EXPENSES =====
      const renderExpenseSection = (title: string, items: Exp[], totalLabel: string) => {
        data.push([{ v: title, s: tripHeaderStyle }, blankFill(GREEN), blankFill(GREEN), blankFill(GREEN), blankFill(GREEN)]);
        merges.push({ s: { r: data.length - 1, c: 0 }, e: { r: data.length - 1, c: 4 } });
        data.push([
          { v: "Date", s: subHeaderStyle },
          { v: "Document / Category", s: subHeaderStyle },
          { v: "", s: subHeaderStyle },
          { v: "", s: subHeaderStyle },
          { v: "Amount (₹)", s: subHeaderStyle },
        ]);
        merges.push({ s: { r: data.length - 1, c: 1 }, e: { r: data.length - 1, c: 3 } });
        items.forEach((e, i) => {
          const z = i % 2 === 1;
          const rowIdx = data.length;
          data.push([
            cell(fmtDate(e.date), { zebra: z }),
            cell(e.category, { zebra: z }),
            { v: "", s: { fill: z ? { fgColor: { rgb: ZEBRA } } : undefined, border: borderAll } },
            { v: "", s: { fill: z ? { fgColor: { rgb: ZEBRA } } : undefined, border: borderAll } },
            cell(e.amount, { zebra: z, align: "right", numFmt: moneyFmt }),
          ]);
          merges.push({ s: { r: rowIdx, c: 1 }, e: { r: rowIdx, c: 3 } });
        });
        const sum = items.reduce((s, e) => s + e.amount, 0);
        data.push([
          { v: totalLabel, s: totalStyle },
          { v: "", s: totalStyle },
          { v: "", s: totalStyle },
          { v: "", s: totalStyle },
          { v: sum, t: "n", s: totalNumStyle },
        ]);
        merges.push({ s: { r: data.length - 1, c: 0 }, e: { r: data.length - 1, c: 3 } });
        data.push(blankRow());
      };

      // Document expenses are rendered as a side block (columns G..K) after the sheet is built.


      // ===== UNLINKED EXPENSES =====
      if (unlinkedExpenses.length) {
        renderExpenseSection("OTHER EXPENSES (not linked to any trip)", unlinkedExpenses, "Other Expenses Total");
      }

      // ===== GRAND TOTALS =====
      data.push([{ v: "GRAND TOTALS", s: tripHeaderStyle }, blankFill(GREEN), blankFill(GREEN), blankFill(GREEN), blankFill(GREEN)]);
      merges.push({ s: { r: data.length - 1, c: 0 }, e: { r: data.length - 1, c: 4 } });
      data.push([
        { v: "Total Income", s: totalStyle },
        { v: "", s: totalStyle },
        { v: "", s: totalStyle },
        { v: "", s: totalStyle },
        { v: totals.income, t: "n", s: totalNumStyle },
      ]);
      merges.push({ s: { r: data.length - 1, c: 0 }, e: { r: data.length - 1, c: 3 } });
      data.push([
        { v: "Total Expenses", s: totalStyle },
        { v: "", s: totalStyle },
        { v: "", s: totalStyle },
        { v: "", s: totalStyle },
        { v: totals.expense, t: "n", s: totalNumStyle },
      ]);
      merges.push({ s: { r: data.length - 1, c: 0 }, e: { r: data.length - 1, c: 3 } });
      data.push([
        { v: "Net Profit", s: netLabelStyle },
        { v: "", s: netLabelStyle },
        { v: "", s: netLabelStyle },
        { v: "", s: netLabelStyle },
        { v: totals.net, t: "n", s: netNumStyle(totals.net >= 0) },
      ]);
      merges.push({ s: { r: data.length - 1, c: 0 }, e: { r: data.length - 1, c: 3 } });

      const ws = XLSX.utils.aoa_to_sheet(data);
      ws["!cols"] = [
        { wch: 14 }, { wch: 24 }, { wch: 16 }, { wch: 18 }, { wch: 18 },
        { wch: 3 }, // F: gap
        { wch: 22 }, { wch: 14 }, { wch: 8 }, { wch: 8 }, { wch: 16 }, // G..K
      ];
      ws["!rows"] = [{ hpt: 32 }, { hpt: 22 }];

      // ===== DOCUMENT EXPENSES (side block in columns G..K, starting at row 2) =====
      if (documentExpenses.length) {
        const startRow = 1; // 0-indexed → Excel row 2
        const writeCell = (r: number, c: number, value: any, style: any, type: "s" | "n" = "s", numFmt?: string) => {
          const addr = XLSX.utils.encode_cell({ r, c });
          const s = numFmt ? { ...style, numFmt } : style;
          ws[addr] = { v: value, t: type, s };
        };
        // Title row G..K merged
        for (let c = 6; c <= 10; c++) writeCell(startRow, c, c === 6 ? "DOCUMENT EXPENSES (Insurance, FC, Permit, Tax, PUC, etc.)" : "", tripHeaderStyle);
        merges.push({ s: { r: startRow, c: 6 }, e: { r: startRow, c: 10 } });
        // Sub-header row
        const subRow = startRow + 1;
        writeCell(subRow, 6, "Document Type", subHeaderStyle);
        writeCell(subRow, 7, "Validity / Expiry", subHeaderStyle);
        writeCell(subRow, 8, "", subHeaderStyle);
        writeCell(subRow, 9, "", subHeaderStyle);
        writeCell(subRow, 10, "Amount (₹)", subHeaderStyle);
        merges.push({ s: { r: subRow, c: 7 }, e: { r: subRow, c: 9 } });
        // Data rows
        documentExpenses.forEach((d, i) => {
          const r = subRow + 1 + i;
          const z = i % 2 === 1;
          const baseStyle: any = { font, border: borderAll, alignment: { vertical: "center", horizontal: "left" } };
          if (z) baseStyle.fill = { fgColor: { rgb: ZEBRA } };
          const numStyle: any = { ...baseStyle, alignment: { vertical: "center", horizontal: "right" } };
          writeCell(r, 6, d.doc_type, baseStyle);
          writeCell(r, 7, fmtDate(d.expiry_date), baseStyle);
          writeCell(r, 8, "", baseStyle);
          writeCell(r, 9, "", baseStyle);
          writeCell(r, 10, d.amount, numStyle, "n", moneyFmt);
          merges.push({ s: { r, c: 7 }, e: { r, c: 9 } });
        });
        // Total row
        const totRow = subRow + 1 + documentExpenses.length;
        writeCell(totRow, 6, "Document Expenses Total", totalStyle);
        writeCell(totRow, 7, "", totalStyle);
        writeCell(totRow, 8, "", totalStyle);
        writeCell(totRow, 9, "", totalStyle);
        writeCell(totRow, 10, documentTotal, totalNumStyle, "n", moneyFmt);
        merges.push({ s: { r: totRow, c: 6 }, e: { r: totRow, c: 9 } });

        // Extend sheet range to include the side block
        const endRow = Math.max(data.length - 1, totRow);
        ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: endRow, c: 10 } });
      }

      ws["!merges"] = merges;


      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Ledger");
      const safe = (lorry?.reg_number || "lorry").replace(/[^a-z0-9]/gi, "_");
      const fname = `Lorry_${safe}${from ? `_${from}` : ""}${to ? `_to_${to}` : ""}.xlsx`;
      const out = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
      await getPlatform().files.saveAndShareXlsx(new Uint8Array(out), fname);
      toast.success("Exported");
    } catch (e: any) {
      toast.error(e.message || "Export failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Lorry Ledger</h1>
        <p className="text-sm text-muted-foreground">
          Pick a lorry and date range. Each trip is exported with its own income and its own expenses, followed by a per-trip profit, then grand totals at the bottom.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Filters</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>Lorry</Label>
              <Select value={lorryId} onValueChange={setLorryId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select lorry" />
                </SelectTrigger>
                <SelectContent>
                  {lorries.length === 0 ? (
                    <SelectItem value="_none" disabled>No lorries</SelectItem>
                  ) : (
                    lorries.map((l) => (
                      <SelectItem key={l.id} value={l.id}>
                        {l.reg_number}{l.nickname ? ` — ${l.nickname}` : ""}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>From date</Label>
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>To date</Label>
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
          </div>
          <div className="flex justify-end">
            <Button onClick={exportExcel} disabled={busy || !lorryId || (!groups.length && !unlinkedExpenses.length && !documentExpenses.length)}>
              <Download className="w-4 h-4 mr-2" />
              {busy ? "Exporting..." : "Export to Excel"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="rounded-md border bg-card overflow-hidden">
        <div className="px-4 py-4 text-center bg-[#0f5132] text-white">
          <div className="text-xl font-bold tracking-tight">
            {lorry ? `Lorry Ledger — ${lorry.reg_number}${lorry.nickname ? ` (${lorry.nickname})` : ""}` : "Lorry Ledger"}
          </div>
          <div className="text-sm italic mt-1 opacity-90">Period: {from || "—"} to {to || "—"}</div>
        </div>

        {loading ? (
          <div className="text-center text-muted-foreground py-8">Loading…</div>
        ) : !lorryId ? (
          <div className="text-center text-muted-foreground py-8">Select a lorry to preview.</div>
        ) : (
          <div className="p-4 space-y-6">
            {groups.length === 0 && unlinkedExpenses.length === 0 && documentExpenses.length === 0 && (
              <div className="text-center text-muted-foreground py-4">No data in range.</div>
            )}

            {groups.map((g) => {
              const route = g.legs.length
                ? g.legs.map((l) => l.from_loc).concat(g.legs[g.legs.length - 1].to_loc).join(" → ")
                : `${g.trip.from_loc || ""}${g.trip.to_loc ? " → " + g.trip.to_loc : ""}`;
              const tripNet = g.income - g.expense;
              return (
                <section key={g.trip.id} className="space-y-0">
                  <div className="bg-[#0f5132] text-white font-bold px-3 py-2 border border-border">
                    TRIP #{g.trip.trip_number} • {fmtDate(g.trip.date)} • {route}
                    {g.trip.customer_name ? ` • ${g.trip.customer_name}` : ""}
                  </div>
                  <table className="w-full text-sm border-collapse">
                    <thead>
                      <tr className="bg-[#0f5132] text-white">
                        <th className="border border-border px-3 py-2 text-center w-28">Date</th>
                        <th className="border border-border px-3 py-2 text-center">From</th>
                        <th className="border border-border px-3 py-2 text-center">To</th>
                        <th className="border border-border px-3 py-2 text-center w-32">Income</th>
                        <th className="border border-border px-3 py-2 text-center w-32">Amount (₹)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {g.legs.length ? g.legs.map((l, i) => (
                        <tr key={i} className={i % 2 ? "bg-[#f6fbf8]" : ""}>
                          <td className="border border-border px-3 py-1.5">{fmtDate(l.date || g.trip.date)}</td>
                          <td className="border border-border px-3 py-1.5">{l.from_loc}</td>
                          <td className="border border-border px-3 py-1.5">{l.to_loc}</td>
                          <td className="border border-border px-3 py-1.5">Freight</td>
                          <td className="border border-border px-3 py-1.5 text-right tabular-nums">{fmtINR(l.income)}</td>
                        </tr>
                      )) : (
                        <tr>
                          <td className="border border-border px-3 py-1.5">{fmtDate(g.trip.date)}</td>
                          <td className="border border-border px-3 py-1.5">{g.trip.from_loc}</td>
                          <td className="border border-border px-3 py-1.5">{g.trip.to_loc}</td>
                          <td className="border border-border px-3 py-1.5">Freight</td>
                          <td className="border border-border px-3 py-1.5 text-right tabular-nums">{fmtINR(g.income)}</td>
                        </tr>
                      )}
                      <tr className="bg-emerald-100 font-bold text-[#0f5132]">
                        <td className="border border-border px-3 py-2" colSpan={4}>Trip Income</td>
                        <td className="border border-border px-3 py-2 text-right tabular-nums">{fmtINR(g.income)}</td>
                      </tr>
                    </tbody>
                  </table>

                  <table className="w-full text-sm border-collapse mt-2">
                    <thead>
                      <tr className="bg-[#0f5132] text-white">
                        <th className="border border-border px-3 py-2 text-center w-28">Date</th>
                        <th className="border border-border px-3 py-2 text-center" colSpan={3}>Category</th>
                        <th className="border border-border px-3 py-2 text-center w-32">Amount (₹)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {g.expenses.length === 0 ? (
                        <tr><td colSpan={5} className="border border-border text-center py-2 text-muted-foreground">No expenses for this trip.</td></tr>
                      ) : g.expenses.map((e, i) => (
                        <tr key={e.id} className={i % 2 ? "bg-[#f6fbf8]" : ""}>
                          <td className="border border-border px-3 py-1.5">{fmtDate(e.date)}</td>
                          <td className="border border-border px-3 py-1.5" colSpan={3}>{e.category}</td>
                          <td className="border border-border px-3 py-1.5 text-right tabular-nums">{fmtINR(e.amount)}</td>
                        </tr>
                      ))}
                      <tr className="bg-emerald-100 font-bold text-[#0f5132]">
                        <td className="border border-border px-3 py-2" colSpan={4}>Trip Expenses</td>
                        <td className="border border-border px-3 py-2 text-right tabular-nums">{fmtINR(g.expense)}</td>
                      </tr>
                      <tr className="bg-emerald-200 font-bold">
                        <td className="border border-border px-3 py-2 text-[#0f5132]" colSpan={4}>Trip Profit</td>
                        <td className={`border border-border px-3 py-2 text-right tabular-nums ${tripNet >= 0 ? "text-[#0f5132]" : "text-red-700"}`}>{fmtINR(tripNet)}</td>
                      </tr>
                    </tbody>
                  </table>
                </section>
              );
            })}

            {documentExpenses.length > 0 && (
              <section>
                <div className="bg-[#0f5132] text-white font-bold px-3 py-2 border border-border">DOCUMENT EXPENSES (Insurance, FC, Permit, Tax, PUC, etc.)</div>
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="bg-[#0f5132] text-white">
                      <th className="border border-border px-3 py-2 text-center">Document Type</th>
                      <th className="border border-border px-3 py-2 text-center w-40" colSpan={3}>Validity / Expiry</th>
                      <th className="border border-border px-3 py-2 text-center w-32">Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {documentExpenses.map((d, i) => (
                      <tr key={d.id} className={i % 2 ? "bg-[#f6fbf8]" : ""}>
                        <td className="border border-border px-3 py-1.5">{d.doc_type}</td>
                        <td className="border border-border px-3 py-1.5" colSpan={3}>{fmtDate(d.expiry_date)}</td>
                        <td className="border border-border px-3 py-1.5 text-right tabular-nums">{fmtINR(d.amount)}</td>
                      </tr>
                    ))}
                    <tr className="bg-emerald-100 font-bold text-[#0f5132]">
                      <td className="border border-border px-3 py-2" colSpan={4}>Document Expenses Total</td>
                      <td className="border border-border px-3 py-2 text-right tabular-nums">{fmtINR(documentTotal)}</td>
                    </tr>
                  </tbody>
                </table>
              </section>
            )}

            {unlinkedExpenses.length > 0 && (
              <section>
                <div className="bg-[#0f5132] text-white font-bold px-3 py-2 border border-border">OTHER EXPENSES (not linked to any trip)</div>
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="bg-[#0f5132] text-white">
                      <th className="border border-border px-3 py-2 text-center w-28">Date</th>
                      <th className="border border-border px-3 py-2 text-center" colSpan={3}>Category</th>
                      <th className="border border-border px-3 py-2 text-center w-32">Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {unlinkedExpenses.map((e, i) => (
                      <tr key={e.id} className={i % 2 ? "bg-[#f6fbf8]" : ""}>
                        <td className="border border-border px-3 py-1.5">{fmtDate(e.date)}</td>
                        <td className="border border-border px-3 py-1.5" colSpan={3}>{e.category}</td>
                        <td className="border border-border px-3 py-1.5 text-right tabular-nums">{fmtINR(e.amount)}</td>
                      </tr>
                    ))}
                    <tr className="bg-emerald-100 font-bold text-[#0f5132]">
                      <td className="border border-border px-3 py-2" colSpan={4}>Other Expenses Total</td>
                      <td className="border border-border px-3 py-2 text-right tabular-nums">{fmtINR(unlinkedExpenses.reduce((s, e) => s + e.amount, 0))}</td>
                    </tr>
                  </tbody>
                </table>
              </section>
            )}

            <section>
              <div className="bg-[#0f5132] text-white font-bold px-3 py-2 border border-border">GRAND TOTALS</div>
              <table className="w-full text-sm border-collapse">
                <tbody>
                  <tr className="bg-emerald-100 font-bold text-[#0f5132]">
                    <td className="border border-border px-3 py-2" colSpan={4}>Total Income</td>
                    <td className="border border-border px-3 py-2 text-right tabular-nums w-32">{fmtINR(totals.income)}</td>
                  </tr>
                  <tr className="bg-emerald-100 font-bold text-[#0f5132]">
                    <td className="border border-border px-3 py-2" colSpan={4}>Total Expenses</td>
                    <td className="border border-border px-3 py-2 text-right tabular-nums w-32">{fmtINR(totals.expense)}</td>
                  </tr>
                  <tr className="bg-emerald-200 font-bold">
                    <td className="border border-border px-3 py-2 text-base text-[#0f5132]" colSpan={4}>Net Profit</td>
                    <td className={`border border-border px-3 py-2 text-base text-right tabular-nums w-32 ${totals.net >= 0 ? "text-[#0f5132]" : "text-red-700"}`}>
                      {fmtINR(totals.net)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
