import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";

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

function startOfMonthISO() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10);
}

function daysUntil(date: string) {
  const ms = new Date(date).getTime() - Date.now();
  return Math.ceil(ms / (1000 * 60 * 60 * 24));
}

function Dashboard() {
  const [stat, setStat] = useState<Stat>({ income: 0, expenses: 0, pending: 0, tripCount: 0 });
  const [docs, setDocs] = useState<DocRow[]>([]);
  const [recent, setRecent] = useState<RecentTrip[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const monthStart = startOfMonthISO();
      const in30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

      const [tripsRes, expRes, payRes, docRes, lorriesRes, recentRes] = await Promise.all([
        supabase.from("trips")
          .select("id, freight_income, date")
          .gte("date", monthStart),
        supabase.from("expenses")
          .select("amount, date")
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
      ]);

      const trips = tripsRes.data ?? [];
      const expenses = expRes.data ?? [];
      const payments = payRes.data ?? [];
      const lorries = lorriesRes.data ?? [];

      const income = trips.reduce((s, t) => s + Number(t.freight_income || 0), 0);
      const totalExp = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);

      // Pending across ALL trips (not just this month)
      const { data: allTrips } = await supabase
        .from("trips")
        .select("id, freight_income");
      const payByTrip = new Map<string, number>();
      payments.forEach((p) => {
        payByTrip.set(p.trip_id, (payByTrip.get(p.trip_id) ?? 0) + Number(p.amount));
      });
      const pending = (allTrips ?? []).reduce((s, t) => {
        const received = payByTrip.get(t.id) ?? 0;
        return s + Math.max(0, Number(t.freight_income || 0) - received);
      }, 0);

      const lorryMap = new Map(lorries.map((l) => [l.id, l.reg_number]));
      const docRows: DocRow[] = (docRes.data ?? []).map((d) => ({
        ...d,
        reg_number: lorryMap.get(d.lorry_id) ?? "—",
      }));

      setStat({ income, expenses: totalExp, pending, tripCount: trips.length });
      setDocs(docRows);
      setRecent(recentRes.data ?? []);
      setLoading(false);
    })();
  }, []);

  const net = stat.income - stat.expenses;
  const cards = [
    { label: "Income (this month)", value: stat.income },
    { label: "Expenses (this month)", value: stat.expenses },
    { label: "Net (this month)", value: net, tone: net >= 0 ? "text-emerald-600" : "text-red-600" },
    { label: "Pending payments (all trips)", value: stat.pending, tone: "text-amber-600" },
  ];

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          {loading ? "Loading…" : `${stat.tripCount} trip${stat.tripCount === 1 ? "" : "s"} this month`}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((c) => (
          <Card key={c.label}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">{c.label}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className={`text-2xl font-semibold ${c.tone ?? ""}`}>
                {Number(c.value).toLocaleString()}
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
                    const tone = days < 0 ? "destructive" : days <= 7 ? "destructive" : "secondary";
                    const label = days < 0 ? `Expired ${-days}d ago` : `${days}d left`;
                    return (
                      <TableRow key={d.id}>
                        <TableCell className="font-medium">
                          <Link to="/lorries" className="hover:underline">{d.reg_number}</Link>
                        </TableCell>
                        <TableCell>{d.doc_type}</TableCell>
                        <TableCell>{new Date(d.expiry_date).toLocaleDateString()}</TableCell>
                        <TableCell><Badge variant={tone as "destructive" | "secondary"}>{label}</Badge></TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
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
                      <TableCell>{new Date(t.date).toLocaleDateString()}</TableCell>
                      <TableCell className="max-w-[140px] truncate">{t.customer_name ?? "—"}</TableCell>
                      <TableCell className="text-right">{Number(t.freight_income).toLocaleString()}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
