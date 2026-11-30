const STORAGE_KEY = "mr-transport-ledger:db:v1";
const LOCAL_USER_ID = "local-user";

export type TableName =
  | "lorries"
  | "lorry_documents"
  | "drivers"
  | "trips"
  | "trip_legs"
  | "trip_payments"
  | "trip_counters"
  | "expenses"
  | "expense_categories"
  | "diesel_entries"
  | "profiles"
  | "report_templates";

export interface LocalDatabase {
  version: number;
  updated_at: string;
  tables: Record<TableName, Record<string, any>[]>;
}

const DEFAULT_CATEGORIES = [
  "Diesel",
  "Toll",
  "Driver Bata",
  "Maintenance",
  "Loading / Unloading",
  "RTO / Fine",
  "Permit / Tax",
  "Other",
];

function createEmptyDb(): LocalDatabase {
  const now = new Date().toISOString();
  return {
    version: 1,
    updated_at: now,
    tables: {
      lorries: [],
      lorry_documents: [],
      drivers: [],
      trips: [],
      trip_legs: [],
      trip_payments: [],
      trip_counters: [],
      expenses: [],
      expense_categories: DEFAULT_CATEGORIES.map((name) => ({
        id: crypto.randomUUID(),
        user_id: LOCAL_USER_ID,
        name,
        is_default: true,
        created_at: now,
        updated_at: now,
      })),
      diesel_entries: [],
      profiles: [
        {
          id: LOCAL_USER_ID,
          full_name: "MR Transport",
          created_at: now,
          updated_at: now,
        },
      ],
      report_templates: [],
    },
  };
}

let memoryDb: LocalDatabase | null = null;
let initPromise: Promise<LocalDatabase> | null = null;

function getElectronAPI(): any {
  return typeof window !== "undefined" ? (window as any).electronAPI : undefined;
}

async function loadDb(): Promise<LocalDatabase> {
  if (memoryDb) return memoryDb;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const api = getElectronAPI();
    let loaded: LocalDatabase | null = null;

    if (api?.dbRead) {
      loaded = await api.dbRead();
    }

    if (!loaded && typeof localStorage !== "undefined") {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) loaded = JSON.parse(raw);
      } catch {
        // ignore corrupt localStorage
      }
    }

    if (!loaded || !loaded.tables) {
      loaded = createEmptyDb();
      await persistDb(loaded);
    } else {
      // Ensure all table keys exist
      const empty = createEmptyDb();
      for (const k of Object.keys(empty.tables) as TableName[]) {
        if (!Array.isArray(loaded.tables[k])) {
          loaded.tables[k] = empty.tables[k];
        }
      }
    }

    memoryDb = loaded;
    return loaded;
  })();

  return initPromise;
}

async function persistDb(db: LocalDatabase): Promise<void> {
  db.updated_at = new Date().toISOString();
  memoryDb = db;

  if (typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch {
      // ignore quota errors
    }
  }

  const api = getElectronAPI();
  if (api?.dbWrite) {
    await api.dbWrite(db);
  }

  // Auto-backup to user-chosen folder if enabled
  if (api?.writeBackupToFolder && typeof localStorage !== "undefined") {
    try {
      const rawSec = localStorage.getItem("mr-ledger:security:v1");
      if (rawSec) {
        const sec = JSON.parse(rawSec);
        if (sec?.autoBackupToFolder && sec?.backupFolder) {
          await api.writeBackupToFolder(sec.backupFolder, JSON.stringify(db, null, 2));
          sec.lastAutoBackupAt = new Date().toISOString();
          localStorage.setItem("mr-ledger:security:v1", JSON.stringify(sec));
        }
      }
    } catch {
      // non-fatal
    }
  }
}

export async function exportDatabaseJson(): Promise<string> {
  const db = await loadDb();
  return JSON.stringify(db, null, 2);
}

export async function importDatabaseJson(data: unknown): Promise<void> {
  if (!data || typeof data !== "object" || !("tables" in data)) {
    throw new Error("Invalid backup file format.");
  }
  const incoming = data as LocalDatabase;
  const empty = createEmptyDb();
  const merged: LocalDatabase = {
    version: incoming.version || 1,
    updated_at: new Date().toISOString(),
    tables: { ...empty.tables },
  };
  for (const k of Object.keys(empty.tables) as TableName[]) {
    if (Array.isArray(incoming.tables[k])) {
      merged.tables[k] = incoming.tables[k];
    }
  }
  initPromise = Promise.resolve(merged);
  await persistDb(merged);
}

type FilterFn = (row: Record<string, any>) => boolean;

class QueryBuilder implements PromiseLike<{ data: any; error: { message: string } | null }> {
  private table: TableName;
  private op: "select" | "insert" | "upsert" | "update" | "delete" = "select";
  private selectCols = "*";
  private payload: any = null;
  private filters: FilterFn[] = [];
  private orders: { col: string; ascending: boolean }[] = [];
  private limitCount: number | null = null;
  private returnMode: "many" | "single" | "maybeSingle" = "many";
  private wantsReturnAfterWrite = false;

  constructor(table: TableName) {
    this.table = table;
  }

  select(cols = "*") {
    if (this.op === "insert" || this.op === "update" || this.op === "delete") {
      this.wantsReturnAfterWrite = true;
    } else {
      this.op = "select";
    }
    this.selectCols = cols;
    return this;
  }

  insert(payload: Record<string, any> | Record<string, any>[]) {
    this.op = "insert";
    this.payload = payload;
    return this;
  }

  upsert(payload: Record<string, any> | Record<string, any>[], _opts?: { onConflict?: string }) {
    this.op = "upsert";
    this.payload = payload;
    return this;
  }

  update(payload: Record<string, any>) {
    this.op = "update";
    this.payload = payload;
    return this;
  }

  delete() {
    this.op = "delete";
    return this;
  }

  eq(col: string, val: any) {
    this.filters.push((row) => row[col] === val);
    return this;
  }

  gte(col: string, val: any) {
    this.filters.push((row) => row[col] != null && row[col] >= val);
    return this;
  }

  lte(col: string, val: any) {
    this.filters.push((row) => row[col] != null && row[col] <= val);
    return this;
  }

  in(col: string, vals: any[]) {
    const set = new Set(vals);
    this.filters.push((row) => set.has(row[col]));
    return this;
  }

  order(col: string, opts?: { ascending?: boolean }) {
    this.orders.push({ col, ascending: opts?.ascending ?? true });
    return this;
  }

  limit(n: number) {
    this.limitCount = n;
    return this;
  }

  single() {
    this.returnMode = "single";
    return this;
  }

  maybeSingle() {
    this.returnMode = "maybeSingle";
    return this;
  }

  private async execute(): Promise<{ data: any; error: { message: string } | null }> {
    try {
      const db = await loadDb();
      const rows = db.tables[this.table];
      const matches = (r: Record<string, any>) => this.filters.every((f) => f(r));

      if (this.op === "select") {
        let result = rows.filter(matches).map((r) => ({ ...r }));

        // Support lorry_documents -> lorries(...) join
        if (this.table === "lorry_documents" && this.selectCols.includes("lorries(")) {
          const lorryMap = new Map(db.tables.lorries.map((l) => [l.id, l]));
          result = result.map((r) => {
            const l = lorryMap.get(r.lorry_id);
            return {
              ...r,
              lorries: l ? { reg_number: l.reg_number, nickname: l.nickname } : null,
            };
          });
        }

        if (this.orders.length > 0) {
          result.sort((a, b) => {
            for (const { col, ascending } of this.orders) {
              const av = a[col];
              const bv = b[col];
              if (av === bv) continue;
              if (av == null) return ascending ? 1 : -1;
              if (bv == null) return ascending ? -1 : 1;
              const cmp = av < bv ? -1 : 1;
              return ascending ? cmp : -cmp;
            }
            return 0;
          });
        }

        if (this.limitCount != null) {
          result = result.slice(0, this.limitCount);
        }

        if (this.returnMode === "single") {
          if (result.length === 0) return { data: null, error: { message: "Row not found" } };
          return { data: result[0], error: null };
        }
        if (this.returnMode === "maybeSingle") {
          return { data: result[0] ?? null, error: null };
        }
        return { data: result, error: null };
      }

      const now = new Date().toISOString();

      if (this.op === "insert") {
        const items = Array.isArray(this.payload) ? this.payload : [this.payload];
        const inserted = items.map((item) => ({
          id: item.id || crypto.randomUUID(),
          user_id: item.user_id || LOCAL_USER_ID,
          created_at: item.created_at || now,
          updated_at: item.updated_at || now,
          ...item,
        }));
        db.tables[this.table].push(...inserted);
        await persistDb(db);

        if (!this.wantsReturnAfterWrite) return { data: null, error: null };
        if (this.returnMode === "single") return { data: inserted[0], error: null };
        if (this.returnMode === "maybeSingle") return { data: inserted[0] ?? null, error: null };
        return { data: inserted, error: null };
      }

      if (this.op === "upsert") {
        const items = Array.isArray(this.payload) ? this.payload : [this.payload];
        const results: any[] = [];
        for (const item of items) {
          const idx = rows.findIndex(
            (r) =>
              (item.id && r.id === item.id) ||
              (this.table === "trip_counters" && r.user_id === (item.user_id || LOCAL_USER_ID))
          );
          if (idx >= 0) {
            rows[idx] = { ...rows[idx], ...item, updated_at: now };
            results.push(rows[idx]);
          } else {
            const inserted = {
              id: item.id || crypto.randomUUID(),
              user_id: item.user_id || LOCAL_USER_ID,
              created_at: item.created_at || now,
              updated_at: item.updated_at || now,
              ...item,
            };
            rows.push(inserted);
            results.push(inserted);
          }
        }
        await persistDb(db);
        if (!this.wantsReturnAfterWrite) return { data: null, error: null };
        if (this.returnMode === "single") return { data: results[0] ?? null, error: null };
        return { data: results, error: null };
      }

      if (this.op === "update") {
        const updated: any[] = [];
        db.tables[this.table] = rows.map((r) => {
          if (!matches(r)) return r;
          const next = { ...r, ...this.payload, updated_at: now };
          updated.push(next);
          return next;
        });
        await persistDb(db);

        if (!this.wantsReturnAfterWrite) return { data: null, error: null };
        if (this.returnMode === "single") return { data: updated[0] ?? null, error: null };
        return { data: updated, error: null };
      }

      if (this.op === "delete") {
        const removedIds = new Set<string>();
        db.tables[this.table] = rows.filter((r) => {
          if (matches(r)) {
            if (r.id) removedIds.add(r.id);
            return false;
          }
          return true;
        });

        // Cascade / unlink relational data
        if (removedIds.size > 0) {
          if (this.table === "lorries") {
            db.tables.lorry_documents = db.tables.lorry_documents.filter(
              (d) => !removedIds.has(d.lorry_id)
            );
            db.tables.trips = db.tables.trips.map((t) =>
              removedIds.has(t.lorry_id) ? { ...t, lorry_id: null } : t
            );
            db.tables.expenses = db.tables.expenses.map((e) =>
              removedIds.has(e.lorry_id) ? { ...e, lorry_id: null } : e
            );
          } else if (this.table === "drivers") {
            db.tables.trips = db.tables.trips.map((t) => ({
              ...t,
              driver1_id: removedIds.has(t.driver1_id) ? null : t.driver1_id,
              driver2_id: removedIds.has(t.driver2_id) ? null : t.driver2_id,
            }));
          } else if (this.table === "trips") {
            db.tables.trip_legs = db.tables.trip_legs.filter((l) => !removedIds.has(l.trip_id));
            db.tables.trip_payments = db.tables.trip_payments.filter(
              (p) => !removedIds.has(p.trip_id)
            );
            db.tables.expenses = db.tables.expenses.map((e) =>
              removedIds.has(e.trip_id) ? { ...e, trip_id: null } : e
            );
          } else if (this.table === "expenses") {
            db.tables.diesel_entries = db.tables.diesel_entries.filter(
              (d) => !removedIds.has(d.expense_id)
            );
          } else if (this.table === "expense_categories") {
            db.tables.expenses = db.tables.expenses.map((e) =>
              removedIds.has(e.category_id) ? { ...e, category_id: null } : e
            );
          }
        }

        await persistDb(db);
        return { data: null, error: null };
      }

      return { data: null, error: null };
    } catch (err: any) {
      return { data: null, error: { message: err?.message || "Local DB error" } };
    }
  }

  then<TResult1 = { data: any; error: { message: string } | null }, TResult2 = never>(
    onfulfilled?: ((value: { data: any; error: { message: string } | null }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

export const supabase = {
  from(table: TableName) {
    return new QueryBuilder(table);
  },
  auth: {
    async getUser() {
      const db = await loadDb();
      const profile = db.tables.profiles[0];
      return {
        data: {
          user: {
            id: LOCAL_USER_ID,
            email: "local@mr-transport.app",
            created_at: profile?.created_at || new Date().toISOString(),
            app_metadata: { provider: "local-offline" },
          },
        },
        error: null,
      };
    },
    async signOut() {
      return { error: null };
    },
    async updateUser(_attrs: { password?: string }) {
      return { error: null };
    },
  },
};
