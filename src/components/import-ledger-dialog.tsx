import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Upload, AlertCircle, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  importParsedLedger,
  parseLedgerCsvText,
  parseLedgerFile,
  type ParsedLedger,
} from "@/lib/ledger-importer";

type Lorry = { id: string; reg_number: string; nickname: string | null };

const fmtINR = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

export function ImportLedgerDialog({
  open,
  onOpenChange,
  onImported,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onImported: () => void;
}) {
  const [lorries, setLorries] = useState<Lorry[]>([]);
  const [pasteText, setPasteText] = useState("");
  const [parsed, setParsed] = useState<ParsedLedger | null>(null);
  const [matchedLorry, setMatchedLorry] = useState<Lorry | null>(null);
  const [lorryMode, setLorryMode] = useState<"create" | "existing">("create");
  const [newReg, setNewReg] = useState("");
  const [newNickname, setNewNickname] = useState("");
  const [selectedExistingId, setSelectedExistingId] = useState("");
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    if (!open) return;
    supabase
      .from("lorries")
      .select("id, reg_number, nickname")
      .order("reg_number")
      .then(({ data }) => {
        setLorries((data ?? []) as Lorry[]);
      });
  }, [open]);

  const applyParsed = (res: ParsedLedger) => {
    if (!res.trips.length) {
      toast.error("No trips found in this ledger data.");
      return;
    }
    setParsed(res);
    const normalized = res.regNumber.replace(/\s+/g, "").toUpperCase();
    const match = lorries.find(
      (l) => l.reg_number.replace(/\s+/g, "").toUpperCase() === normalized
    );
    if (match) {
      setMatchedLorry(match);
      setLorryMode("existing");
      setSelectedExistingId(match.id);
    } else {
      setMatchedLorry(null);
      setLorryMode("create");
      setNewReg(res.regNumber || "");
      setNewNickname("");
    }
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await parseLedgerFile(file);
      applyParsed(res);
    } catch (err: any) {
      toast.error(err?.message || "Failed to read file");
    }
  };

  const handleParseText = () => {
    if (!pasteText.trim()) return toast.error("Paste CSV ledger data first");
    try {
      const res = parseLedgerCsvText(pasteText);
      applyParsed(res);
    } catch (err: any) {
      toast.error(err?.message || "Failed to parse ledger data");
    }
  };

  const handleImport = async () => {
    if (!parsed) return;
    if (lorryMode === "create" && !newReg.trim()) {
      return toast.error("Enter a lorry registration number.");
    }
    if (lorryMode === "existing" && !selectedExistingId) {
      return toast.error("Select an existing lorry.");
    }

    setImporting(true);
    try {
      const res = await importParsedLedger(
        parsed,
        lorryMode === "create"
          ? { mode: "create", regNumber: newReg, nickname: newNickname }
          : { mode: "existing", lorryId: selectedExistingId }
      );
      toast.success(
        `Imported ${res.tripsAdded} trips & ${res.expensesAdded} expenses` +
          (res.categoriesCreated > 0 ? ` (${res.categoriesCreated} new categories added)` : "")
      );
      setParsed(null);
      setPasteText("");
      onOpenChange(false);
      onImported();
    } catch (err: any) {
      toast.error(err?.message || "Import failed");
    } finally {
      setImporting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Import Lorry Ledger (CSV / Excel)</DialogTitle>
          <DialogDescription>
            Upload a `.csv` / `.xlsx` Lorry Ledger file or paste the CSV ledger text below to import
            all trips, freight legs, diesel entries, and expenses.
          </DialogDescription>
        </DialogHeader>

        {!parsed ? (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="ledger-file">Upload CSV or Excel File</Label>
              <Input
                id="ledger-file"
                type="file"
                accept=".csv,.xlsx,.xls,.txt"
                onChange={handleFile}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ledger-paste">Or Paste Ledger CSV Data</Label>
              <Textarea
                id="ledger-paste"
                rows={8}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder="Lorry Ledger — KA52 B 7748&#10;TRIP #1 • 10-02-25 • ..."
              />
              <Button type="button" variant="secondary" onClick={handleParseText}>
                <Upload className="h-4 w-4 mr-2" />
                Preview Ledger Data
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Lorry confirmation / New lorry prompt */}
            <div className="rounded-md border p-3 space-y-3 bg-muted/30">
              {matchedLorry ? (
                <div className="flex items-center gap-2 text-sm">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span>
                    Matched existing lorry: <strong>{matchedLorry.reg_number}</strong>
                    {matchedLorry.nickname ? ` (${matchedLorry.nickname})` : ""}
                  </span>
                </div>
              ) : (
                <div className="flex items-start gap-2 text-sm text-amber-700 dark:text-amber-400">
                  <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                  <span>
                    Lorry <strong>{parsed.regNumber || "(unknown)"}</strong> is not in your fleet
                    yet. Create it as a new lorry or assign to an existing one:
                  </span>
                </div>
              )}

              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={lorryMode === "create" ? "default" : "outline"}
                  onClick={() => setLorryMode("create")}
                >
                  Create New Lorry
                </Button>
                {lorries.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant={lorryMode === "existing" ? "default" : "outline"}
                    onClick={() => setLorryMode("existing")}
                  >
                    Use Existing Lorry
                  </Button>
                )}
              </div>

              {lorryMode === "create" ? (
                <div className="grid sm:grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Reg. Number *</Label>
                    <Input
                      value={newReg}
                      onChange={(e) => setNewReg(e.target.value)}
                      placeholder="e.g. KA52 B 7748"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Nickname (optional)</Label>
                    <Input
                      value={newNickname}
                      onChange={(e) => setNewNickname(e.target.value)}
                      placeholder="e.g. BharatBenz"
                    />
                  </div>
                </div>
              ) : (
                <select
                  className="w-full h-9 rounded-md border bg-background px-3 text-sm"
                  value={selectedExistingId}
                  onChange={(e) => setSelectedExistingId(e.target.value)}
                >
                  <option value="">Select a lorry…</option>
                  {lorries.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.reg_number} {l.nickname ? `(${l.nickname})` : ""}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Summary */}
            <div className="grid grid-cols-3 gap-3 text-sm">
              <div className="rounded-md border p-3">
                <div className="text-muted-foreground text-xs">Trips</div>
                <div className="text-lg font-semibold">{parsed.trips.length}</div>
              </div>
              <div className="rounded-md border p-3">
                <div className="text-muted-foreground text-xs">Total Freight Income</div>
                <div className="text-lg font-semibold text-emerald-600">
                  {fmtINR(parsed.totalIncome)}
                </div>
              </div>
              <div className="rounded-md border p-3">
                <div className="text-muted-foreground text-xs">Total Expenses</div>
                <div className="text-lg font-semibold text-red-600">
                  {fmtINR(parsed.totalExpenses)}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs text-muted-foreground">
                Expense categories detected ({parsed.categories.length}):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {parsed.categories.map((c) => (
                  <Badge key={c} variant="secondary">
                    {c}
                  </Badge>
                ))}
              </div>
            </div>
          </div>
        )}

        <DialogFooter>
          {parsed && (
            <Button variant="ghost" onClick={() => setParsed(null)} disabled={importing}>
              Back
            </Button>
          )}
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={importing}>
            Cancel
          </Button>
          {parsed && (
            <Button onClick={handleImport} disabled={importing}>
              {importing ? "Importing…" : `Import ${parsed.trips.length} Trips & Expenses`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
