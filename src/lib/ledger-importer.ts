import * as XLSX from "xlsx-js-style";
import { supabase } from "@/integrations/supabase/client";

export type ParsedLeg = {
  date: string;
  from_loc: string;
  to_loc: string;
  material: string;
  income: number;
};

export type ParsedExpense = {
  date: string;
  category: string;
  amount: number;
  diesel?: { litres: number; rate: number };
};

export type ParsedTrip = {
  trip_number: number;
  date: string;
  paid: boolean;
  paidDate: string;
  legs: ParsedLeg[];
  expenses: ParsedExpense[];
  totalIncome: number;
  totalExpense: number;
};

export type ParsedLedger = {
  regNumber: string;
  period: string;
  trips: ParsedTrip[];
  totalIncome: number;
  totalExpenses: number;
  categories: string[];
};

function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

/** Converts DD-MM-YY or DD-MM-YYYY or YYYY-MM-DD to YYYY-MM-DD */
function normalizeDate(raw: string): string {
  const s = (raw || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (m) {
    const d = m[1].padStart(2, "0");
    const mo = m[2].padStart(2, "0");
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${y}-${mo}-${d}`;
  }
  return new Date().toISOString().slice(0, 10);
}

function parseAmount(raw: unknown): number {
  if (typeof raw === "number") return raw;
  const cleaned = String(raw ?? "").replace(/[₹,\s]/g, "");
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function parseDiesel(categoryText: string): { litres: number; rate: number } | undefined {
  // Matches e.g. "Diesel (1373L @ ₹90.25/L)" or "Diesel (1373L @ 90.25/L)"
  const m = categoryText.match(/diesel\s*\(\s*([\d.]+)\s*l\s*@\s*₹?\s*([\d.]+)\s*\/?\s*l?\s*\)/i);
  if (!m) return undefined;
  return {
    litres: Number(m[1]) || 0,
    rate: Number(m[2]) || 0,
  };
}

export function parseLedgerRows(rows: string[][]): ParsedLedger {
  let regNumber = "";
  let period = "";
  const trips: ParsedTrip[] = [];
  let currentTrip: ParsedTrip | null = null;
  let section: "none" | "legs" | "expenses" = "none";
  const categorySet = new Set<string>();

  for (const rawRow of rows) {
    const row = rawRow.map((c) => String(c ?? "").trim());
    const first = row[0] || "";
    if (!first && row.every((c) => !c)) continue;

    // Header: "Lorry Ledger — KA52 B 7748" or "Lorry Ledger - KA52 B 7748"
    if (/^lorry\s+ledger/i.test(first)) {
      const m = first.match(/lorry\s+ledger\s*[—–\-:]\s*(.+)$/i);
      if (m) regNumber = m[1].trim();
      continue;
    }

    if (/^period:/i.test(first)) {
      period = first.replace(/^period:\s*/i, "").trim();
      continue;
    }

    if (/^grand\s+totals/i.test(first)) {
      section = "none";
      continue;
    }

    // Trip header: "TRIP #1  •  10-02-25  •  DHARMAPURI → ..."
    const tripMatch = first.match(/^TRIP\s*#\s*(\d+)/i);
    if (tripMatch) {
      if (currentTrip) trips.push(currentTrip);
      const rowText = row.join(" ");
      const isMarkedUnpaid = /\b(unpaid|pending)\b/i.test(rowText);
      const dateMatch = first.match(/(\d{4}-\d{2}-\d{2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4})/);
      const parsedTripDate = dateMatch ? normalizeDate(dateMatch[1]) : new Date().toISOString().slice(0, 10);
      currentTrip = {
        trip_number: parseInt(tripMatch[1], 10),
        date: parsedTripDate,
        paid: !isMarkedUnpaid,
        paidDate: parsedTripDate,
        legs: [],
        expenses: [],
        totalIncome: 0,
        totalExpense: 0,
      };
      section = "none";
      continue;
    }

    if (!currentTrip) continue;

    // Section headers
    if (/^date$/i.test(first) && /^from$/i.test(row[1] || "")) {
      section = "legs";
      continue;
    }
    if (/^date$/i.test(first) && /^category$/i.test(row[1] || "")) {
      section = "expenses";
      continue;
    }

    // Summary rows inside a trip
    if (/^(trip\s+income|trip\s+expenses|trip\s+profit)$/i.test(first)) {
      section = "none";
      continue;
    }

    if (section === "legs" && first) {
      const amount = parseAmount(row[4] || row[row.length - 1]);
      const legDate = normalizeDate(first);
      const leg: ParsedLeg = {
        date: legDate,
        from_loc: row[1] || "",
        to_loc: row[2] || "",
        material: row[3] && !/^freight$/i.test(row[3]) ? row[3] : "",
        income: amount,
      };
      currentTrip.legs.push(leg);
      currentTrip.totalIncome += amount;
      // Default paidDate to the latest leg date (still editable in preview)
      if (legDate) currentTrip.paidDate = legDate;
    } else if (section === "expenses" && first) {
      const catRaw = row[1] || "Other";
      const amount = parseAmount(row[4] || row[row.length - 1]);
      const diesel = parseDiesel(catRaw);
      const category = diesel ? "Diesel" : catRaw;
      categorySet.add(category);
      currentTrip.expenses.push({
        date: normalizeDate(first),
        category,
        amount,
        diesel,
      });
      currentTrip.totalExpense += amount;
    }
  }

  if (currentTrip) trips.push(currentTrip);

  const totalIncome = trips.reduce((s, t) => s + t.totalIncome, 0);
  const totalExpenses = trips.reduce((s, t) => s + t.totalExpense, 0);

  return {
    regNumber,
    period,
    trips,
    totalIncome,
    totalExpenses,
    categories: Array.from(categorySet),
  };
}

export function parseLedgerCsvText(csvText: string): ParsedLedger {
  const lines = csvText.split(/\r?\n/);
  const rows = lines.map(parseCSVLine);
  return parseLedgerRows(rows);
}

export async function parseLedgerFile(file: File): Promise<ParsedLedger> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv") || name.endsWith(".txt")) {
    const text = await file.text();
    return parseLedgerCsvText(text);
  }
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, raw: false }) as string[][];
  return parseLedgerRows(rows);
}

export async function importParsedLedger(
  parsed: ParsedLedger,
  lorryChoice: { mode: "create"; regNumber: string; nickname?: string } | { mode: "existing"; lorryId: string }
): Promise<{ tripsAdded: number; expensesAdded: number; categoriesCreated: number }> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const userId = user?.id || "local-user";

  // 1. Resolve or create lorry
  let lorryId = "";
  if (lorryChoice.mode === "existing") {
    lorryId = lorryChoice.lorryId;
  } else {
    const { data: createdLorry, error: lErr } = await supabase
      .from("lorries")
      .insert({
        user_id: userId,
        reg_number: lorryChoice.regNumber.trim().toUpperCase(),
        nickname: lorryChoice.nickname?.trim() || null,
      })
      .select("id")
      .single();
    if (lErr || !createdLorry) throw new Error(lErr?.message || "Failed to create lorry");
    lorryId = createdLorry.id;
  }

  // 2. Load & create missing expense categories
  const { data: existingCats } = await supabase.from("expense_categories").select("id, name");
  const catMap = new Map<string, string>();
  for (const c of existingCats ?? []) {
    catMap.set(String(c.name).trim().toLowerCase(), c.id);
  }

  let categoriesCreated = 0;
  for (const catName of parsed.categories) {
    const key = catName.trim().toLowerCase();
    if (!catMap.has(key)) {
      const { data: newCat } = await supabase
        .from("expense_categories")
        .insert({ user_id: userId, name: catName.trim(), is_default: false })
        .select("id, name")
        .single();
      if (newCat) {
        catMap.set(key, newCat.id);
        categoriesCreated++;
      }
    }
  }

  // 3. Determine starting trip number
  const { data: existingTrips } = await supabase
    .from("trips")
    .select("trip_number")
    .order("trip_number", { ascending: false })
    .limit(1);
  let nextTripNumber = (existingTrips?.[0]?.trip_number ?? 0) + 1;

  // 4. Insert trips, legs, expenses, and diesel entries
  let tripsAdded = 0;
  let expensesAdded = 0;

  for (const t of parsed.trips) {
    const firstLeg = t.legs[0];
    const lastLeg = t.legs[t.legs.length - 1];
    const { data: createdTrip, error: tErr } = await supabase
      .from("trips")
      .insert({
        user_id: userId,
        trip_number: nextTripNumber++,
        date: t.date,
        lorry_id: lorryId,
        from_loc: firstLeg?.from_loc || null,
        to_loc: lastLeg?.to_loc || null,
        material: firstLeg?.material || null,
        freight_income: t.totalIncome,
        payment_status: t.paid ? "paid" : "pending",
      })
      .select("id")
      .single();

    if (tErr || !createdTrip) throw new Error(tErr?.message || "Failed to insert trip");
    tripsAdded++;

    if (t.paid && t.totalIncome > 0) {
      await supabase.from("trip_payments").insert({
        user_id: userId,
        trip_id: createdTrip.id,
        amount: t.totalIncome,
        date: t.paidDate || new Date().toISOString().slice(0, 10),
        notes: "Paid on import",
      });
    }

    if (t.legs.length > 0) {
      const legRows = t.legs.map((l, idx) => ({
        user_id: userId,
        trip_id: createdTrip.id,
        position: idx,
        date: l.date,
        from_loc: l.from_loc || null,
        to_loc: l.to_loc || null,
        material: l.material || null,
        income: l.income,
      }));
      await supabase.from("trip_legs").insert(legRows);
    }

    for (const e of t.expenses) {
      const categoryId = catMap.get(e.category.trim().toLowerCase()) ?? null;
      const { data: createdExp, error: eErr } = await supabase
        .from("expenses")
        .insert({
          user_id: userId,
          date: e.date,
          amount: e.amount,
          category_id: categoryId,
          lorry_id: lorryId,
          trip_id: createdTrip.id,
          notes: e.diesel ? `${e.diesel.litres}L @ ₹${e.diesel.rate}/L` : null,
        })
        .select("id")
        .single();

      if (eErr) throw new Error(eErr.message);
      expensesAdded++;

      if (e.diesel && createdExp) {
        await supabase.from("diesel_entries").insert({
          user_id: userId,
          expense_id: createdExp.id,
          litres: e.diesel.litres,
          rate: e.diesel.rate,
        });
      }
    }
  }

  return { tripsAdded, expensesAdded, categoriesCreated };
}
