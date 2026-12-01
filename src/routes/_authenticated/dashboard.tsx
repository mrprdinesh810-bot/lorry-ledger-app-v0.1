import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { addDaysISO, daysUntil, startOfMonthISO } from "@/lib/date";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Plus, Wallet } from "lucide-react";

export const Route = createFileRoute("/_authenticated/dashboard")({
  component: Dashboard,
});

type Stat = {
  income: number;
  expenses: number;
  pending: number;
  tripCount: number;
};

type DocRow = {
  id: string;
  doc_type: string;
  expiry_date: string;
  lorry_id: string;
  reg_number: string;
};

type RecentTrip = {
  id: string;
  trip_number: number;
  date: string;
  customer_name: string | null;
  freight_income: number;
  payment_status: string;
};

const fmtINR = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

function Dashboard() {
  const [stat, setStat] = useState<Stat>({ income: 0, expenses: 0, pending: 0, tripCount: 0 });
  const [docs, setDocs] = useState<DocRow[]>([]);
  const [recent, setRecent] = useState<RecentTrip[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const monthStart = startOfMonthISO();
        const in30 = addDaysISO(30);

        const [tripsRes, expRes, payRes, docRes, lorriesRes, recentRes, allTripsRes] = await Promise.all([
          supabase.from("trips")
            .select("id, freight_income, date")
            .gte("date", monthStart),
          supabase.from("expenses")
            .select("amount, date, trip_id")
            .gte("date", monthStart),
          supabase.from("trip_payments").select("amount, trip_id"),
          supabase.from("lorry_documents")
            .select("id, doc_type, expiry_date, lorry_id")
            .lte("expiry_date", in30)
            .order("expiry_date"),
          supabase.from("lorries").select("id, reg_number"),
          supabase.from("trips")
            .select("id, trip_number, date, customer_name, freight_income, payment_status")
            .order("date", { ascending: false })
            .limit(5),
          supabase.from("trips").select("id, freight_income"),
        ]);

        const firstErr =
          tripsRes.error ||
          expRes.error ||
          payRes.error ||
          docRes.error ||
          lorriesRes.error ||
          recentRes.error ||
          allTripsRes.error;
        if (firstErr) throw new Error(firstErr.message);

        const trips = tripsRes.data ?? [];
        const expenses = expRes.data ?? [];
        const payments = payRes.data ?? [];
        const lorries = lorriesRes.data ?? [];

        const income = trips.reduce((s: number, t: any) => s + Number(t.freight_income || 0), 0);
        const totalExp = expenses
          .filter((e: any) => Boolean(e.trip_id))
          .reduce((s: number, e: any) => s + Number(e.amount || 0), 0);

        const payByTrip = new Map<string, number>();
        payments.forEach((p: any) => {
          payByTrip.set(p.trip_id, (payByTrip.get(p.trip_id) ?? 0) + Number(p.amount));
        });
        const pending = (allTripsRes.data ?? []).reduce((s: number, t: any) => {
          const received = payByTrip.get(t.id) ?? 0;
          return s + Math.max(0, Number(t.freight_income || 0) - received);
        }, 0);

        const lorryMap = new Map(lorries.map((l: any) => [l.id, l.reg_number]));
        const docRows: DocRow[] = (docRes.data ?? []).map((d: any) => ({
          ...d,
          reg_number: lorryMap.get(d.lorry_id) ?? "—",
        }));

        setStat({ income, expenses: totalExp, pending, tripCount: trips.length });
        setDocs(docRows);
        setRecent(recentRes.data ?? []);
      } catch (err: any) {
        setError(err?.message || "Failed to load dashboard data");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const net = stat.income - stat.expenses;
  const cards = [
    { label: "Income (this month)", value: stat.income },
    { label: "Expenses (this month)", value: stat.expenses },
    {
      label: "Net (this month · trips only)",
      value: net,
      tone: net >= 0 ? "text-primary" : "text-destructive",
    },
    { label: "Pending payments (all trips)", value: stat.pending, tone: "text-amber-700 dark:text-amber-400" },
  ];

  return (
    <div className="p-4 md:p-6 space-y-4 md:space-y-6 pb-24 md:pb-6">
      <div>
        <h1 className="text-xl md:text-2xl font-semibold">Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          {loading ? "Loading…" : `${stat.tripCount} trip${stat.tripCount === 1 ? "" : "s"} this month`}
        </p>
      </div>

      {error && (
        <Card className="border-destructive">
          <CardContent className="pt-4 text-sm text-destructive">{error}</CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        {cards.map((c) => (
          <Card key={c.label}>
            <CardHeader className="pb-1.5">
              <CardTitle className="text-xs md:text-sm font-medium text-muted-foreground">{c.label}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className={`text-2xl font-semibold tabular-nums ${c.tone ?? ""}`}>
                {fmtINR(Number(c.value))}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Documents expiring soon</CardTitle>
          </CardHeader>
          <CardContent>
            {docs.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing expiring in the next 30 days.</p>
            ) : (
              <>
                <div className="md:hidden divide-y">
                  {docs.map((d) => {
                    const days = daysUntil(d.expiry_date);
                    const tone = days <= 7 ? "destructive" : "secondary";
                    const label = days < 0 ? `Expired ${-days}d ago` : `${days}d left`;
                    return (
                      <Link key={d.id} to="/documents" className="flex items-center justify-between py-3 min-h-11 gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-sm truncate">{d.reg_number}</div>
                          <div className="text-xs text-muted-foreground">
                            {d.doc_type} · {new Date(d.expiry_date).toLocaleDateString("en-IN")}
                          </div>
                        </div>
                        <Badge variant={tone as "destructive" | "secondary"}>{label}</Badge>
                      </Link>
                    );
                  })}
                </div>
                <div className="hidden md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Lorry</TableHead>
                        <TableHead>Document</TableHead>
                        <TableHead>Expiry</TableHead>
                        <TableHead></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {docs.map((d) => {
                        const days = daysUntil(d.expiry_date);
                        const tone = days <= 7 ? "destructive" : "secondary";
                        const label = days < 0 ? `Expired ${-days}d ago` : `${days}d left`;
                        return (
                          <TableRow key={d.id}>
                            <TableCell className="font-medium">
                              <Link to="/lorries" className="hover:underline">{d.reg_number}</Link>
                            </TableCell>
                            <TableCell>{d.doc_type}</TableCell>
                            <TableCell>{new Date(d.expiry_date).toLocaleDateString("en-IN")}</TableCell>
                            <TableCell><Badge variant={tone as "destructive" | "secondary"}>{label}</Badge></TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Recent trips</CardTitle>
          </CardHeader>
          <CardContent>
            {recent.length === 0 ? (
              <p className="text-sm text-muted-foreground">No trips yet.</p>
            ) : (
              <>
                <div className="md:hidden divide-y">
                  {recent.map((t) => (
                    <Link key={t.id} to="/trips" className="flex items-center justify-between py-3 min-h-11 gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-sm truncate">
                          #{t.trip_number} · {t.customer_name ?? "—"}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {new Date(t.date).toLocaleDateString("en-IN")}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-semibold text-sm tabular-nums">{fmtINR(Number(t.freight_income))}</div>
                        <div className="text-xs text-muted-foreground capitalize">{t.payment_status}</div>
                      </div>
                    </Link>
                  ))}
                </div>
                <div className="hidden md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>#</TableHead>
                        <TableHead>Date</TableHead>
                        <TableHead>Customer</TableHead>
                        <TableHead className="text-right">Income</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {recent.map((t) => (
                        <TableRow key={t.id}>
                          <TableCell className="font-medium">
                            <Link to="/trips" className="hover:underline">#{t.trip_number}</Link>
                          </TableCell>
                          <TableCell>{new Date(t.date).toLocaleDateString("en-IN")}</TableCell>
                          <TableCell className="max-w-[140px] truncate">{t.customer_name ?? "—"}</TableCell>
                          <TableCell className="text-right tabular-nums">{fmtINR(Number(t.freight_income))}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Mobile bottom quick-action bar matching mobile/design/light/Main.html */}
      <div className="md:hidden fixed bottom-0 inset-x-0 bg-card border-t px-4 py-3 flex gap-2 safe-bottom z-20">
        <Button asChild variant="outline" className="flex-1 min-h-12">
          <Link to="/expenses">
            <Wallet className="h-4 w-4 mr-1.5" /> Add expense
          </Link>
        </Button>
        <Button asChild className="flex-1 min-h-12">
          <Link to="/trips">
            <Plus className="h-4 w-4 mr-1.5" /> Add trip
          </Link>
        </Button>
      </div>
    </div>
  );
}
