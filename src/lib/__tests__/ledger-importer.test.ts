import { beforeEach, describe, expect, it } from "vitest";
import { resetMemoryDbForTesting, supabase } from "@/integrations/supabase/client";
import { setPlatformAdapter } from "@/platform";
import { createWebPlatform } from "@/platform/web";
import { importParsedLedger, parseLedgerCsvText } from "../ledger-importer";

describe("ledger-importer", () => {
  beforeEach(() => {
    let stored: unknown = null;
    const web = createWebPlatform();
    setPlatformAdapter({
      ...web,
      storage: {
        async readDb() {
          return stored === null ? null : JSON.parse(JSON.stringify(stored));
        },
        async writeDb(data) {
          stored = JSON.parse(JSON.stringify(data));
        },
      },
    });
    resetMemoryDbForTesting();
  });

  it("parses multi-leg trips, diesel entries, and unpaid markers from CSV", () => {
    const csv = [
      "Lorry Ledger — KA52 B 7748",
      "Period: 01-11-26 to 30-11-26",
      "",
      "TRIP #1  •  10-11-26  •  SALEM → CHENNAI  •  UNPAID",
      "Date,From,To,Material,Amount",
      "10-11-26,Salem,Chennai,Steel,\"₹30,000\"",
      "11-11-26,Chennai,Hosur,Cement,\"₹15,000\"",
      "Trip Income,,,,45000",
      "Date,Category,Notes,Extra,Amount",
      "10-11-26,Diesel (100L @ ₹90.50/L),,,9050",
      "11-11-26,Toll,,,1200",
      "Trip Expenses,,,,10250",
    ].join("\n");

    const parsed = parseLedgerCsvText(csv);
    expect(parsed.regNumber).toBe("KA52 B 7748");
    expect(parsed.trips).toHaveLength(1);
    expect(parsed.trips[0].paid).toBe(false);
    expect(parsed.trips[0].date).toBe("2026-11-10");
    expect(parsed.trips[0].legs).toHaveLength(2);
    expect(parsed.trips[0].totalIncome).toBe(45000);
    expect(parsed.trips[0].totalExpense).toBe(10250);
    expect(parsed.trips[0].expenses[0].diesel).toEqual({ litres: 100, rate: 90.5 });
  });

  it("imports parsed ledger into database with auto-created lorry and diesel entry", async () => {
    const csv = [
      "Lorry Ledger — TN29 AK 4021",
      "TRIP #1  •  15-11-26",
      "Date,From,To,Material,Amount",
      "15-11-26,Dharmapuri,Bengaluru,Granite,25000",
      "Date,Category,Notes,Extra,Amount",
      "15-11-26,Diesel (50L @ ₹92.00/L),,,4600",
    ].join("\n");

    const parsed = parseLedgerCsvText(csv);
    const res = await importParsedLedger(parsed, { mode: "create", regNumber: "TN29 AK 4021" });

    expect(res.tripsAdded).toBe(1);
    expect(res.expensesAdded).toBe(1);

    const { data: trips } = await supabase.from("trips").select("*");
    expect(trips).toHaveLength(1);
    expect(trips[0].freight_income).toBe(25000);
    expect(trips[0].payment_status).toBe("paid");

    const { data: payments } = await supabase.from("trip_payments").select("*");
    expect(payments).toHaveLength(1);
    expect(payments[0].amount).toBe(25000);

    const { data: diesel } = await supabase.from("diesel_entries").select("*");
    expect(diesel).toHaveLength(1);
    expect(diesel[0].litres).toBe(50);
    expect(diesel[0].rate).toBe(92);
  });
});
