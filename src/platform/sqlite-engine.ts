import { CapacitorSQLite, SQLiteConnection, type SQLiteDBConnection } from "@capacitor-community/sqlite";
import { SecureStorage } from "@aparajita/capacitor-secure-storage";

const DB_NAME = "mr_transport_ledger";
const DB_KEY_STORAGE = "mr_ledger_sqlcipher_key_v1";

const ALL_TABLES = [
  "lorries",
  "lorry_documents",
  "drivers",
  "trips",
  "trip_legs",
  "trip_payments",
  "trip_counters",
  "expenses",
  "expense_categories",
  "diesel_entries",
  "profiles",
  "report_templates",
] as const;

let dbConn: SQLiteDBConnection | null = null;
const sqlite = new SQLiteConnection(CapacitorSQLite);

async function getOrCreateEncryptionKey(): Promise<string> {
  const existing = await SecureStorage.getItem(DB_KEY_STORAGE);
  if (typeof existing === "string" && existing.length >= 32) {
    return existing;
  }
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const key = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  await SecureStorage.setItem(DB_KEY_STORAGE, key);
  return key;
}

async function getDbConnection(): Promise<SQLiteDBConnection> {
  if (dbConn) return dbConn;

  const key = await getOrCreateEncryptionKey();
  const isSecretStored = await sqlite.isSecretStored();
  if (!isSecretStored.result) {
    await sqlite.setEncryptionSecret(key);
  }

  const ret = await sqlite.checkConnectionsConsistency();
  const isConn = (await sqlite.isConnection(DB_NAME, false)).result;

  const conn =
    ret.result && isConn
      ? await sqlite.retrieveConnection(DB_NAME, false)
      : await sqlite.createConnection(DB_NAME, true, "secret", 1, false);

  const isOpen = await conn.isDBOpen();
  if (!isOpen.result) {
    await conn.open();
  }

  const createStatements = [
    `CREATE TABLE IF NOT EXISTS schema_meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);`,
    ...ALL_TABLES.map(
      (tbl) =>
        `CREATE TABLE IF NOT EXISTS ${tbl} (id TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL);`
    ),
  ].join("\n");

  await conn.execute(createStatements, false);

  dbConn = conn;
  return conn;
}

export async function readSqliteDb(): Promise<unknown | null> {
  const conn = await getDbConnection();
  const metaRes = await conn.query("SELECT value FROM schema_meta WHERE key = 'initialized'");
  if (!metaRes.values || metaRes.values.length === 0) {
    return null;
  }

  const versionRes = await conn.query("SELECT value FROM schema_meta WHERE key = 'version'");
  const updatedRes = await conn.query("SELECT value FROM schema_meta WHERE key = 'updated_at'");

  const tables: Record<string, Record<string, unknown>[]> = {};
  for (const tbl of ALL_TABLES) {
    const res = await conn.query(`SELECT data FROM ${tbl}`);
    tables[tbl] = (res.values ?? []).map((row) => JSON.parse(row.data));
  }

  return {
    version: Number(versionRes.values?.[0]?.value ?? 1),
    updated_at: String(updatedRes.values?.[0]?.value ?? new Date().toISOString()),
    tables,
  };
}

export async function writeSqliteDb(db: {
  version: number;
  updated_at: string;
  tables: Record<string, Record<string, any>[]>;
}): Promise<void> {
  const conn = await getDbConnection();
  const statements: { statement: string; values?: any[] }[] = [];

  statements.push({
    statement: "INSERT OR REPLACE INTO schema_meta (key, value) VALUES (?, ?)",
    values: ["initialized", "1"],
  });
  statements.push({
    statement: "INSERT OR REPLACE INTO schema_meta (key, value) VALUES (?, ?)",
    values: ["version", String(db.version || 1)],
  });
  statements.push({
    statement: "INSERT OR REPLACE INTO schema_meta (key, value) VALUES (?, ?)",
    values: ["updated_at", String(db.updated_at || new Date().toISOString())],
  });

  for (const tbl of ALL_TABLES) {
    statements.push({ statement: `DELETE FROM ${tbl}`, values: [] });
    const rows = db.tables[tbl] ?? [];
    for (const row of rows) {
      const id = String(row.id || crypto.randomUUID());
      statements.push({
        statement: `INSERT INTO ${tbl} (id, data) VALUES (?, ?)`,
        values: [id, JSON.stringify(row)],
      });
    }
  }

  await conn.executeSet(statements, true);
}
