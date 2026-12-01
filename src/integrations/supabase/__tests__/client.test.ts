import { beforeEach, describe, expect, it } from "vitest";
import {
  exportDatabaseJson,
  importDatabaseJson,
  resetMemoryDbForTesting,
  supabase,
} from "@/integrations/supabase/client";
import { setPlatformAdapter } from "@/platform";
import type { PlatformAdapter } from "@/platform/types";
import { createWebPlatform } from "@/platform/web";

function createMemoryPlatform(initialRaw: unknown = null): {
  adapter: PlatformAdapter;
  setFailWrite: (fail: boolean) => void;
  setRaw: (raw: unknown) => void;
} {
  let stored: unknown = initialRaw;
  let failWrite = false;
  const web = createWebPlatform();

  const adapter: PlatformAdapter = {
    ...web,
    storage: {
      async readDb() {
        return stored === null ? null : JSON.parse(JSON.stringify(stored));
      },
      async writeDb(data) {
        if (failWrite) throw new Error("Disk full");
        stored = JSON.parse(JSON.stringify(data));
      },
    },
  };

  return {
    adapter,
    setFailWrite: (v) => {
      failWrite = v;
    },
    setRaw: (v) => {
      stored = v;
    },
  };
}

describe("LocalDatabase & QueryBuilder", () => {
  let mem: ReturnType<typeof createMemoryPlatform>;

  beforeEach(() => {
    mem = createMemoryPlatform(null);
    setPlatformAdapter(mem.adapter);
    resetMemoryDbForTesting();
  });

  it("seeds default expense categories and profile on fresh init", async () => {
    const { data: cats } = await supabase.from("expense_categories").select("*");
    expect(cats.length).toBeGreaterThanOrEqual(8);
    expect(cats.some((c: any) => c.name === "Diesel")).toBe(true);
  });

  it("rolls back memory state and returns error when writeDb fails", async () => {
    await supabase.from("lorries").insert({ reg_number: "KA52B7748", nickname: "Ashok" });
    mem.setFailWrite(true);

    const res = await supabase.from("lorries").insert({ reg_number: "TN29AK4021" });
    expect(res.error?.message).toContain("Disk full");

    mem.setFailWrite(false);
    const { data: lorries } = await supabase.from("lorries").select("*");
    expect(lorries).toHaveLength(1);
    expect(lorries[0].reg_number).toBe("KA52B7748");
  });

  it("throws on corrupted database instead of overwriting with empty DB", async () => {
    mem.setRaw({ bad: "data" });
    resetMemoryDbForTesting();

    const res = await supabase.from("lorries").select("*");
    expect(res.error?.message).toContain("corrupted");
  });

  it("cascades delete on lorry and trip accurately", async () => {
    const { data: lorry } = await supabase
      .from("lorries")
      .insert({ reg_number: "KA01AA1111" })
      .select("id")
      .single();
    await supabase.from("lorry_documents").insert({
      lorry_id: lorry.id,
      doc_type: "Insurance",
      expiry_date: "2027-01-01",
      amount: 12000,
    });
    const { data: trip } = await supabase
      .from("trips")
      .insert({ trip_number: 1, date: "2026-12-01", lorry_id: lorry.id, freight_income: 50000 })
      .select("id")
      .single();
    await supabase.from("trip_legs").insert({
      trip_id: trip.id,
      position: 0,
      from_loc: "Salem",
      to_loc: "Chennai",
      income: 50000,
    });
    await supabase.from("trip_payments").insert({
      trip_id: trip.id,
      amount: 50000,
      date: "2026-12-01",
    });

    await supabase.from("trips").delete().eq("id", trip.id);
    expect((await supabase.from("trip_legs").select("*")).data).toHaveLength(0);
    expect((await supabase.from("trip_payments").select("*")).data).toHaveLength(0);

    await supabase.from("lorries").delete().eq("id", lorry.id);
    expect((await supabase.from("lorry_documents").select("*")).data).toHaveLength(0);
  });

  it("supports full business flow: lorries, drivers, multi-leg trips, diesel expenses, and JSON backup round-trip", async () => {
    const { data: lorry } = await supabase
      .from("lorries")
      .insert({ reg_number: "TN29AK4021", nickname: "BharatBenz" })
      .select("id")
      .single();
    const { data: driver } = await supabase
      .from("drivers")
      .insert({ name: "Kumar", phone: "9998887776", license_number: "TN29-1234", license_expiry: "2027-05-01" })
      .select("id")
      .single();

    const { data: trip } = await supabase
      .from("trips")
      .insert({
        trip_number: 1,
        date: "2026-12-01",
        lorry_id: lorry.id,
        driver1_id: driver.id,
        freight_income: 40000,
        payment_status: "paid",
      })
      .select("id")
      .single();

    await supabase.from("trip_legs").insert([
      { trip_id: trip.id, position: 0, from_loc: "Salem", to_loc: "Chennai", income: 25000, date: "2026-12-01" },
      { trip_id: trip.id, position: 1, from_loc: "Chennai", to_loc: "Hosur", income: 15000, date: "2026-12-02" },
    ]);

    const { data: dieselCat } = await supabase
      .from("expense_categories")
      .select("id")
      .eq("name", "Diesel")
      .single();

    const { data: exp } = await supabase
      .from("expenses")
      .insert({
        date: "2026-12-01",
        amount: 9000,
        category_id: dieselCat.id,
        lorry_id: lorry.id,
        trip_id: trip.id,
      })
      .select("id")
      .single();

    await supabase.from("diesel_entries").insert({
      expense_id: exp.id,
      litres: 100,
      rate: 90,
    });

    const exported = await exportDatabaseJson();
    resetMemoryDbForTesting();
    await importDatabaseJson(JSON.parse(exported));

    expect((await supabase.from("lorries").select("*")).data).toHaveLength(1);
    expect((await supabase.from("drivers").select("*")).data).toHaveLength(1);
    expect((await supabase.from("trip_legs").select("*")).data).toHaveLength(2);
    expect((await supabase.from("diesel_entries").select("*")).data[0].rate).toBe(90);
  });
});
