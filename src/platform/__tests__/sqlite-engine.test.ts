import { describe, expect, it, vi, beforeEach } from "vitest";

const executedSets: any[][] = [];
const tableStore = new Map<string, Map<string, string>>();
const metaStore = new Map<string, string>();
const secureMap = new Map<string, string>();

const mockConn = {
  isDBOpen: vi.fn(async () => ({ result: true })),
  open: vi.fn(async () => {}),
  execute: vi.fn(async () => {}),
  query: vi.fn(async (sql: string) => {
    if (sql.includes("FROM schema_meta")) {
      const m = sql.match(/key = '([^']+)'/);
      const val = m ? metaStore.get(m[1]) : undefined;
      return { values: val !== undefined ? [{ value: val }] : [] };
    }
    const m = sql.match(/FROM (\w+)/);
    if (m) {
      const tbl = tableStore.get(m[1]) ?? new Map();
      return { values: Array.from(tbl.values()).map((data) => ({ data })) };
    }
    return { values: [] };
  }),
  executeSet: vi.fn(async (set: any[]) => {
    // Enforce Android Database.java contract: every item MUST have an array `values`!
    for (const item of set) {
      if (!Array.isArray(item.values)) {
        throw new Error(`JSONException: No value for values in statement: ${item.statement}`);
      }
    }
    executedSets.push(set);
    for (const item of set) {
      const stmt: string = item.statement;
      if (stmt.startsWith("INSERT OR REPLACE INTO schema_meta")) {
        metaStore.set(item.values[0], item.values[1]);
      } else if (stmt.startsWith("DELETE FROM ")) {
        const tbl = stmt.replace("DELETE FROM ", "").trim();
        tableStore.set(tbl, new Map());
      } else if (stmt.startsWith("INSERT INTO ")) {
        const m = stmt.match(/INSERT INTO (\w+)/);
        if (m) {
          const tbl = tableStore.get(m[1]) ?? new Map();
          tbl.set(item.values[0], item.values[1]);
          tableStore.set(m[1], tbl);
        }
      }
    }
    return { changes: { changes: set.length } };
  }),
};

vi.mock("@capacitor-community/sqlite", () => ({
  CapacitorSQLite: {
    isSecretStored: vi.fn(async () => ({ result: false })),
    setEncryptionSecret: vi.fn(async () => {}),
    checkConnectionsConsistency: vi.fn(async () => ({ result: false })),
    isConnection: vi.fn(async () => ({ result: false })),
    createConnection: vi.fn(async () => mockConn),
  },
  SQLiteConnection: class {
    isSecretStored = async () => ({ result: false });
    setEncryptionSecret = async () => {};
    checkConnectionsConsistency = async () => ({ result: false });
    isConnection = async () => ({ result: false });
    createConnection = async () => mockConn;
    retrieveConnection = async () => mockConn;
  },
}));

vi.mock("@aparajita/capacitor-secure-storage", () => ({
  SecureStorage: {
    getItem: vi.fn(async (k: string) => secureMap.get(k) ?? null),
    setItem: vi.fn(async (k: string, v: string) => {
      secureMap.set(k, v);
    }),
  },
}));

import { readSqliteDb, writeSqliteDb } from "../sqlite-engine";

describe("sqlite-engine Android contract", () => {
  beforeEach(() => {
    executedSets.length = 0;
    tableStore.clear();
    metaStore.clear();
    secureMap.clear();
  });

  it("returns null before initialization and round-trips writes with valid values arrays", async () => {
    expect(await readSqliteDb()).toBeNull();

    await writeSqliteDb({
      version: 1,
      updated_at: "2026-12-01T10:00:00Z",
      tables: {
        lorries: [{ id: "l1", reg_number: "KA52B7748", nickname: "Ashok" }],
        drivers: [{ id: "d1", name: "Ravi", phone: "9876543210" }],
      },
    });

    expect(executedSets).toHaveLength(1);
    const loaded = (await readSqliteDb()) as any;
    expect(loaded).not.toBeNull();
    expect(loaded.tables.lorries).toHaveLength(1);
    expect(loaded.tables.lorries[0].reg_number).toBe("KA52B7748");
    expect(loaded.tables.drivers[0].name).toBe("Ravi");
    expect(secureMap.get("mr_ledger_sqlcipher_key_v1")).toHaveLength(64);
  });
});
