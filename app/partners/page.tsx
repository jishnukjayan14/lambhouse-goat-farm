"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import {
  supabase,
  getStudMatings,
  getPartnerLedgerEntries,
  savePartnerLedgerEntries,
  upsertGoat,
} from "@/lib/supabase";
import {
  parseExpensePartner,
  encodeExpensePartner,
  parsePartnerNotes,
  composePartnerNotes,
  parseGoatSaleNotes,
  composeGoatSaleNotes,
} from "@/lib/partners";
import { formatCurrency, formatDate, getTodayString } from "@/lib/utils";
import { FARM_PARTNERS } from "@/lib/constants";
import type {
  Expense,
  Invoice,
  ManureSale,
  Goat,
  PartnerLedgerEntry,
} from "@/lib/types";
import { PartnerBadge } from "@/components/ui/PartnerSelect";
import {
  Wallet,
  ArrowLeftRight,
  PlusCircle,
  Trash2,
  X,
  ArrowDownLeft,
  ArrowUpRight,
  AlertCircle,
  CheckCircle2,
  Filter,
} from "lucide-react";

type TxSourceType =
  | "milk_payment"
  | "manure"
  | "goat_sale"
  | "mating"
  | "expense"
  | "transfer"
  | "capital_in"
  | "withdrawal";

interface UnifiedTx {
  uid: string;
  sourceId: string;
  sourceType: TxSourceType;
  date: string;
  title: string;
  subtitle: string;
  amount: number;
  partner: string | null; // for in/out/capital/withdrawal
  fromPartner?: string | null; // for transfer
  toPartner?: string | null; // for transfer
  rawObject?: unknown;
}

const SOURCE_LABELS: Record<TxSourceType, { label: string; color: string }> = {
  milk_payment: { label: "Milk Payment", color: "bg-blue-100 text-blue-800" },
  manure: { label: "Manure Sale", color: "bg-lime-100 text-lime-800" },
  goat_sale: { label: "Goat Sale", color: "bg-teal-100 text-teal-800" },
  mating: { label: "Stud Mating", color: "bg-purple-100 text-purple-800" },
  expense: { label: "Farm Expense", color: "bg-rose-100 text-rose-800" },
  transfer: { label: "Partner Transfer", color: "bg-indigo-100 text-indigo-800" },
  capital_in: { label: "Capital Added", color: "bg-emerald-100 text-emerald-800" },
  withdrawal: { label: "Profit Withdrawal", color: "bg-amber-100 text-amber-800" },
};

export default function PartnersPage() {
  const today = getTodayString();
  const [loading, setLoading] = useState(true);
  const [transactions, setTransactions] = useState<UnifiedTx[]>([]);
  const [ledgerEntries, setLedgerEntries] = useState<PartnerLedgerEntry[]>([]);

  // Filters
  const [filterPartner, setFilterPartner] = useState<string>("all");
  const [filterType, setFilterType] = useState<string>("all");

  // Modal State
  const [modalMode, setModalMode] = useState<"transfer" | "capital" | null>(null);
  const [saving, setSaving] = useState(false);

  // Transfer / Capital Form
  const [txDate, setTxDate] = useState(today);
  const [txType, setTxType] = useState<"transfer" | "capital_in" | "withdrawal">("transfer");
  const [fromPartner, setFromPartner] = useState<string>(FARM_PARTNERS[0]);
  const [toPartner, setToPartner] = useState<string>(FARM_PARTNERS[1]);
  const [capitalPartner, setCapitalPartner] = useState<string>(FARM_PARTNERS[0]);
  const [txAmount, setTxAmount] = useState("");
  const [txNotes, setTxNotes] = useState("");

  // Quick Assign Modal for unassigned items
  const [assigningTx, setAssigningTx] = useState<UnifiedTx | null>(null);
  const [assignPartnerValue, setAssignPartnerValue] = useState<string>(FARM_PARTNERS[0]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [expRes, invRes, manRes, goatRes, matings, ledger] = await Promise.all([
        supabase.from("expenses").select("*").order("date", { ascending: false }),
        supabase
          .from("invoices")
          .select("*, customer:customers(name)")
          .gt("paid_amount", 0)
          .order("paid_date", { ascending: false }),
        supabase.from("manure_sales").select("*, customer:customers(name)").order("date", { ascending: false }),
        supabase.from("goats").select("*").eq("status", "sold").order("sold_date", { ascending: false }),
        getStudMatings(),
        getPartnerLedgerEntries(),
      ]);

      setLedgerEntries(ledger);
      const list: UnifiedTx[] = [];

      // 1. Expenses (Outflow)
      for (const exp of (expRes.data || []) as Expense[]) {
        const partner = parseExpensePartner(exp.receipt_url);
        list.push({
          uid: `exp-${exp.id}`,
          sourceId: exp.id,
          sourceType: "expense",
          date: exp.date,
          title: exp.description,
          subtitle: exp.vendor ? `Vendor: ${exp.vendor} (${exp.category})` : `Category: ${exp.category}`,
          amount: Number(exp.amount) || 0,
          partner,
          rawObject: exp,
        });
      }

      // 2. Milk Payments (Inflow)
      for (const inv of (invRes.data || []) as (Invoice & { customer?: { name: string } })[]) {
        const { partner, cleanNotes } = parsePartnerNotes(inv.notes);
        list.push({
          uid: `inv-${inv.id}`,
          sourceId: inv.id,
          sourceType: "milk_payment",
          date: inv.paid_date || inv.created_at.slice(0, 10),
          title: `Milk Bill: ${inv.customer?.name || "Customer"} (${inv.month}/${inv.year})`,
          subtitle: cleanNotes || `Invoice #${inv.invoice_number}`,
          amount: Number(inv.paid_amount) || 0,
          partner,
          rawObject: inv,
        });
      }

      // 3. Manure Sales (Inflow)
      for (const man of (manRes.data || []) as (ManureSale & { customer?: { name: string } })[]) {
        const { partner, cleanNotes } = parsePartnerNotes(man.notes);
        list.push({
          uid: `man-${man.id}`,
          sourceId: man.id,
          sourceType: "manure",
          date: man.date,
          title: `Manure: ${man.buyer_name || man.customer?.name || "Cash Buyer"}`,
          subtitle: `${man.quantity} ${man.unit} ${man.product_type}${cleanNotes ? ` • ${cleanNotes}` : ""}`,
          amount: Number(man.amount) || 0,
          partner,
          rawObject: man,
        });
      }

      // 4. Goat Sales (Inflow)
      for (const g of (goatRes.data || []) as Goat[]) {
        const parsed = parseGoatSaleNotes(g.notes);
        list.push({
          uid: `goat-${g.id}`,
          sourceId: g.id,
          sourceType: "goat_sale",
          date: g.sold_date || g.updated_at.slice(0, 10),
          title: `Goat Sold: ${g.name}`,
          subtitle: parsed.buyerName ? `Buyer: ${parsed.buyerName}` : `${g.breed} (${g.sex})`,
          amount: Number(g.sold_price) || 0,
          partner: parsed.collectedBy,
          rawObject: g,
        });
      }

      // 5. Stud Mating Revenue (Inflow)
      for (const m of matings) {
        list.push({
          uid: `mat-${m.id}`,
          sourceId: m.id,
          sourceType: "mating",
          date: m.date,
          title: `Stud Mating: ${m.client_name}`,
          subtitle: `Buck: ${m.buck_name}${m.female_details ? ` • ${m.female_details}` : ""}`,
          amount: Number(m.fee_amount) || 0,
          partner: m.collected_by || null,
          rawObject: m,
        });
      }

      // 6. Direct Partner Ledger Entries (Transfers / Capital / Withdrawals)
      for (const entry of ledger) {
        if (entry.type === "transfer") {
          list.push({
            uid: `led-${entry.id}`,
            sourceId: entry.id,
            sourceType: "transfer",
            date: entry.date,
            title: `${entry.from_partner} → ${entry.to_partner}`,
            subtitle: entry.notes || "Cash handover / settlement",
            amount: Number(entry.amount) || 0,
            partner: null,
            fromPartner: entry.from_partner,
            toPartner: entry.to_partner,
            rawObject: entry,
          });
        } else if (entry.type === "capital_in") {
          list.push({
            uid: `led-${entry.id}`,
            sourceId: entry.id,
            sourceType: "capital_in",
            date: entry.date,
            title: `Capital Added by ${entry.to_partner}`,
            subtitle: entry.notes || "Personal cash added to farm pool",
            amount: Number(entry.amount) || 0,
            partner: entry.to_partner || null,
            rawObject: entry,
          });
        } else {
          list.push({
            uid: `led-${entry.id}`,
            sourceId: entry.id,
            sourceType: "withdrawal",
            date: entry.date,
            title: `Profit Withdrawal by ${entry.from_partner}`,
            subtitle: entry.notes || "Partner profit share withdrawal",
            amount: Number(entry.amount) || 0,
            partner: entry.from_partner || null,
            rawObject: entry,
          });
        }
      }

      list.sort((a, b) => b.date.localeCompare(a.date));
      setTransactions(list);
    } catch (err) {
      console.error("Failed to load partner funds:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Compute Per-Partner Stats
  const partnerStats = useMemo(() => {
    return FARM_PARTNERS.map(name => {
      let collections = 0;
      let capitalIn = 0;
      let transfersIn = 0;
      let expensesPaid = 0;
      let withdrawals = 0;
      let transfersOut = 0;

      for (const tx of transactions) {
        if (
          (tx.sourceType === "milk_payment" ||
            tx.sourceType === "manure" ||
            tx.sourceType === "goat_sale" ||
            tx.sourceType === "mating") &&
          tx.partner === name
        ) {
          collections += tx.amount;
        } else if (tx.sourceType === "capital_in" && tx.partner === name) {
          capitalIn += tx.amount;
        } else if (tx.sourceType === "expense" && tx.partner === name) {
          expensesPaid += tx.amount;
        } else if (tx.sourceType === "withdrawal" && tx.partner === name) {
          withdrawals += tx.amount;
        } else if (tx.sourceType === "transfer") {
          if (tx.toPartner === name) transfersIn += tx.amount;
          if (tx.fromPartner === name) transfersOut += tx.amount;
        }
      }

      const totalIn = collections + capitalIn + transfersIn;
      const totalOut = expensesPaid + withdrawals + transfersOut;
      const netBalance = totalIn - totalOut; // + = Cash in hand, - = Spent extra from own pocket

      return {
        name,
        collections,
        capitalIn,
        transfersIn,
        expensesPaid,
        withdrawals,
        transfersOut,
        totalIn,
        totalOut,
        netBalance,
      };
    });
  }, [transactions]);

  const unassignedCount = useMemo(
    () =>
      transactions.filter(
        t => t.sourceType !== "transfer" && !t.partner
      ).length,
    [transactions]
  );

  const totalCashPool = partnerStats.reduce((s, p) => s + p.netBalance, 0);

  const openModal = (mode: "transfer" | "capital") => {
    setModalMode(mode);
    setTxDate(today);
    setTxAmount("");
    setTxNotes("");
    if (mode === "transfer") {
      setTxType("transfer");
      setFromPartner(FARM_PARTNERS[0]);
      setToPartner(FARM_PARTNERS[1]);
    } else {
      setTxType("capital_in");
      setCapitalPartner(FARM_PARTNERS[0]);
    }
  };

  const handleSaveLedgerEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(txAmount);
    if (isNaN(amt) || amt <= 0) {
      alert("Please enter a valid positive amount.");
      return;
    }
    if (txType === "transfer" && fromPartner === toPartner) {
      alert("From Partner and To Partner must be different.");
      return;
    }

    setSaving(true);
    try {
      const newEntry: PartnerLedgerEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        date: txDate,
        type: txType,
        amount: amt,
        from_partner: txType === "transfer" || txType === "withdrawal" ? (txType === "transfer" ? fromPartner : capitalPartner) : null,
        to_partner: txType === "transfer" || txType === "capital_in" ? (txType === "transfer" ? toPartner : capitalPartner) : null,
        notes: txNotes.trim() || null,
        created_at: new Date().toISOString(),
      };
      await savePartnerLedgerEntries([newEntry, ...ledgerEntries]);
      setModalMode(null);
      await loadAll();
    } catch (err) {
      console.error("Failed to save partner ledger entry:", err);
      alert("Failed to save entry.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLedgerEntry = async (entryId: string) => {
    if (!confirm("Delete this partner transfer/capital entry?")) return;
    try {
      const next = ledgerEntries.filter(e => e.id !== entryId);
      await savePartnerLedgerEntries(next);
      await loadAll();
    } catch (err) {
      console.error("Failed to delete entry:", err);
      alert("Failed to delete.");
    }
  };

  const handleAssignPartner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assigningTx) return;
    setSaving(true);
    try {
      const targetPartner = assignPartnerValue || null;
      if (assigningTx.sourceType === "expense") {
        await supabase
          .from("expenses")
          .update({ receipt_url: encodeExpensePartner(targetPartner) })
          .eq("id", assigningTx.sourceId);
      } else if (assigningTx.sourceType === "milk_payment") {
        const inv = assigningTx.rawObject as Invoice;
        const { cleanNotes } = parsePartnerNotes(inv.notes);
        await supabase
          .from("invoices")
          .update({ notes: composePartnerNotes(targetPartner, cleanNotes) })
          .eq("id", inv.id);
      } else if (assigningTx.sourceType === "manure") {
        const man = assigningTx.rawObject as ManureSale;
        const { cleanNotes } = parsePartnerNotes(man.notes);
        await supabase
          .from("manure_sales")
          .update({ notes: composePartnerNotes(targetPartner, cleanNotes) })
          .eq("id", man.id);
      } else if (assigningTx.sourceType === "goat_sale") {
        const g = assigningTx.rawObject as Goat;
        const parsed = parseGoatSaleNotes(g.notes);
        await upsertGoat({
          id: g.id,
          notes: composeGoatSaleNotes({
            buyerName: parsed.buyerName,
            buyerPhone: parsed.buyerPhone,
            collectedBy: targetPartner,
            cleanNotes: parsed.cleanNotes,
          }),
        });
      } else if (assigningTx.sourceType === "mating") {
        const { data: ev } = await supabase
          .from("goat_events")
          .select("notes")
          .eq("id", assigningTx.sourceId)
          .single();
        const { cleanNotes } = parsePartnerNotes(ev?.notes);
        await supabase
          .from("goat_events")
          .update({ notes: composePartnerNotes(targetPartner, cleanNotes) })
          .eq("id", assigningTx.sourceId);
      }
      setAssigningTx(null);
      await loadAll();
    } catch (err) {
      console.error("Assign partner failed:", err);
      alert("Failed to update partner.");
    } finally {
      setSaving(false);
    }
  };

  // Filtered Ledger Rows
  const filteredTx = useMemo(() => {
    return transactions.filter(tx => {
      if (filterPartner === "unassigned") {
        if (tx.sourceType === "transfer" || tx.partner) return false;
      } else if (filterPartner !== "all") {
        const matchesPartner =
          tx.partner === filterPartner ||
          tx.fromPartner === filterPartner ||
          tx.toPartner === filterPartner;
        if (!matchesPartner) return false;
      }
      if (filterType !== "all" && tx.sourceType !== filterType) return false;
      return true;
    });
  }, [transactions, filterPartner, filterType]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-emerald-950/10 pb-4">
        <div>
          <h1 className="text-2xl font-black text-gray-900 tracking-tight flex items-center gap-2">
            <span>Partner Funds & Cash-in-Hand</span>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
              Jishnu • Amal • Sudhev
            </span>
          </h1>
          <p className="text-xs text-gray-500 mt-0.5 font-medium">
            Track who collected farm income, who paid expenses, and each partner&apos;s live Cash-in-Hand or Excess Spent
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => openModal("transfer")}
            className="inline-flex items-center gap-1.5 bg-indigo-700 hover:bg-indigo-800 text-white px-4 py-2.5 rounded-xl text-xs font-bold shadow-sm transition-all"
          >
            <ArrowLeftRight className="w-4 h-4" />
            <span>Partner Transfer</span>
          </button>
          <button
            onClick={() => openModal("capital")}
            className="inline-flex items-center gap-1.5 bg-gradient-to-r from-emerald-700 to-green-700 hover:from-emerald-800 hover:to-green-800 text-white px-4 py-2.5 rounded-xl text-xs font-bold shadow-md transition-all"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Capital / Profit Share</span>
          </button>
        </div>
      </div>

      {/* 3 Partner Balance Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {partnerStats.map(p => {
          const isHoldingCash = p.netBalance > 0;
          const isExcessSpent = p.netBalance < 0;
          return (
            <div
              key={p.name}
              className={`bg-white rounded-2xl shadow-sm border-2 p-5 flex flex-col justify-between transition-all ${
                isHoldingCash
                  ? "border-emerald-200"
                  : isExcessSpent
                  ? "border-amber-300"
                  : "border-gray-200"
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-xl bg-emerald-900 text-white flex items-center justify-center font-black text-base shadow-sm">
                      {p.name.charAt(0)}
                    </div>
                    <div>
                      <h2 className="text-lg font-black text-gray-900">{p.name}</h2>
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                          isHoldingCash
                            ? "bg-emerald-100 text-emerald-800"
                            : isExcessSpent
                            ? "bg-amber-100 text-amber-800"
                            : "bg-gray-100 text-gray-600"
                        }`}
                      >
                        {isHoldingCash
                          ? "Holding Farm Cash"
                          : isExcessSpent
                          ? "Excess Spent (Farm Owes)"
                          : "Settled"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Big Balance Number */}
                <div className="mt-4 pt-3 border-t border-gray-100">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                    {isExcessSpent ? "Spent Extra From Pocket" : "Net Cash in Hand"}
                  </p>
                  <p
                    className={`text-3xl font-black mt-0.5 ${
                      isHoldingCash
                        ? "text-emerald-700"
                        : isExcessSpent
                        ? "text-amber-700"
                        : "text-gray-700"
                    }`}
                  >
                    {isExcessSpent ? "-" : ""}
                    {formatCurrency(Math.abs(p.netBalance))}
                  </p>
                </div>
              </div>

              {/* Breakdown */}
              <div className="mt-4 pt-3 border-t border-gray-100 grid grid-cols-2 gap-2 text-xs">
                <div className="bg-emerald-50/70 rounded-xl p-2.5">
                  <span className="text-[10px] font-bold text-emerald-700 uppercase flex items-center gap-1">
                    <ArrowDownLeft className="w-3 h-3" /> Total In
                  </span>
                  <p className="font-black text-emerald-900 mt-0.5">{formatCurrency(p.totalIn)}</p>
                  <p className="text-[10px] text-gray-500 mt-0.5">
                    Sales: {formatCurrency(p.collections)}
                  </p>
                </div>
                <div className="bg-rose-50/70 rounded-xl p-2.5">
                  <span className="text-[10px] font-bold text-rose-700 uppercase flex items-center gap-1">
                    <ArrowUpRight className="w-3 h-3" /> Total Out
                  </span>
                  <p className="font-black text-rose-900 mt-0.5">{formatCurrency(p.totalOut)}</p>
                  <p className="text-[10px] text-gray-500 mt-0.5">
                    Exp: {formatCurrency(p.expensesPaid)}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Total Pool + Unassigned Reminder Bar */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-gradient-to-r from-emerald-900 to-green-950 text-white rounded-2xl p-4 flex items-center justify-between shadow-md">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-white/15 rounded-xl">
              <Wallet className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-200">
                Combined Partner Cash Pool
              </p>
              <p className="text-xs text-emerald-100/80">
                Sum of Jishnu + Amal + Sudhev tracked cash
              </p>
            </div>
          </div>
          <p className="text-2xl font-black">{formatCurrency(totalCashPool)}</p>
        </div>

        {unassignedCount > 0 ? (
          <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0" />
              <div>
                <p className="text-xs font-bold text-amber-900">
                  {unassignedCount} past record(s) have no Partner assigned
                </p>
                <p className="text-[11px] text-amber-700">
                  Click &quot;Assign Partner&quot; on any row below to include older expenses or sales.
                </p>
              </div>
            </div>
            <button
              onClick={() => setFilterPartner("unassigned")}
              className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex-shrink-0"
            >
              Show Unassigned
            </button>
          </div>
        ) : (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex items-center gap-3 text-emerald-900">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
            <div>
              <p className="text-xs font-bold">All farm transactions are assigned to partners!</p>
              <p className="text-[11px] text-emerald-700">100% of tracked inflows & outflows accounted for.</p>
            </div>
          </div>
        )}
      </div>

      {/* Unified Partner Ledger Table */}
      <div className="bg-white rounded-2xl shadow-sm border border-emerald-950/10 overflow-hidden">
        <div className="p-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-bold text-sm text-gray-800 flex items-center gap-2">
            <Filter className="w-4 h-4 text-emerald-700" />
            <span>Partner Fund Ledger ({filteredTx.length})</span>
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filterPartner}
              onChange={e => setFilterPartner(e.target.value)}
              className="border border-gray-200 rounded-xl px-3 py-1.5 text-xs font-semibold bg-white"
            >
              <option value="all">All Partners</option>
              {FARM_PARTNERS.map(p => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
              <option value="unassigned">Unassigned Only</option>
            </select>

            <select
              value={filterType}
              onChange={e => setFilterType(e.target.value)}
              className="border border-gray-200 rounded-xl px-3 py-1.5 text-xs font-semibold bg-white"
            >
              <option value="all">All Types</option>
              <option value="milk_payment">Milk Payments</option>
              <option value="manure">Manure Sales</option>
              <option value="goat_sale">Goat Sales</option>
              <option value="mating">Stud Mating</option>
              <option value="expense">Farm Expenses</option>
              <option value="transfer">Partner Transfers</option>
              <option value="capital_in">Capital Added</option>
              <option value="withdrawal">Profit Withdrawals</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100 text-gray-600 uppercase">
                <th className="text-left px-4 py-3 font-bold">Date</th>
                <th className="text-left px-3 py-3 font-bold">Type</th>
                <th className="text-left px-4 py-3 font-bold">Particulars</th>
                <th className="text-center px-3 py-3 font-bold">Partner</th>
                <th className="text-right px-4 py-3 font-bold">Amount</th>
                <th className="text-center px-4 py-3 font-bold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-gray-400">
                    Loading partner ledger...
                  </td>
                </tr>
              ) : filteredTx.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-gray-400">
                    No matching transactions found.
                  </td>
                </tr>
              ) : (
                filteredTx.map(tx => {
                  const meta = SOURCE_LABELS[tx.sourceType];
                  const isOutflow = tx.sourceType === "expense" || tx.sourceType === "withdrawal";
                  const isTransfer = tx.sourceType === "transfer";
                  const isDirectLedger =
                    tx.sourceType === "transfer" ||
                    tx.sourceType === "capital_in" ||
                    tx.sourceType === "withdrawal";

                  return (
                    <tr key={tx.uid} className="hover:bg-emerald-50/30">
                      <td className="px-4 py-3 font-mono text-gray-600">{formatDate(tx.date)}</td>
                      <td className="px-3 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${meta.color}`}>
                          {meta.label}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-bold text-gray-900">{tx.title}</p>
                        <p className="text-[11px] text-gray-500">{tx.subtitle}</p>
                      </td>
                      <td className="px-3 py-3 text-center">
                        {isTransfer ? (
                          <span className="text-[11px] font-bold text-indigo-800">
                            {tx.fromPartner} → {tx.toPartner}
                          </span>
                        ) : (
                          <PartnerBadge partner={tx.partner} />
                        )}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-black ${
                          isTransfer
                            ? "text-indigo-700"
                            : isOutflow
                            ? "text-rose-600"
                            : "text-emerald-700"
                        }`}
                      >
                        {isTransfer ? "" : isOutflow ? "- " : "+ "}
                        {formatCurrency(tx.amount)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {isDirectLedger ? (
                          <button
                            onClick={() => handleDeleteLedgerEntry(tx.sourceId)}
                            title="Delete Entry"
                            className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <button
                            onClick={() => {
                              setAssigningTx(tx);
                              setAssignPartnerValue(tx.partner || FARM_PARTNERS[0]);
                            }}
                            className="px-2.5 py-1 rounded-lg border border-emerald-300 text-emerald-800 hover:bg-emerald-50 font-bold text-[10px]"
                          >
                            {tx.partner ? "Change" : "Assign Partner"}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: Partner Transfer / Capital */}
      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden border border-emerald-100">
            <div className="flex items-center justify-between p-5 bg-emerald-900 text-white">
              <div>
                <h2 className="font-bold text-base">
                  {modalMode === "transfer" ? "Partner Cash Transfer" : "Add Capital / Profit Withdrawal"}
                </h2>
                <p className="text-[11px] text-emerald-200">
                  {modalMode === "transfer"
                    ? "Move farm cash between Jishnu, Amal & Sudhev"
                    : "Record personal capital added or profit share taken"}
                </p>
              </div>
              <button
                onClick={() => setModalMode(null)}
                className="p-1 rounded-lg hover:bg-white/20 text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveLedgerEntry} className="p-5 space-y-4">
              {modalMode === "capital" && (
                <div className="grid grid-cols-2 gap-2 p-1 bg-gray-100 rounded-xl text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setTxType("capital_in")}
                    className={`py-2 rounded-lg transition ${
                      txType === "capital_in" ? "bg-white text-emerald-900 shadow-sm" : "text-gray-500"
                    }`}
                  >
                    + Capital Added
                  </button>
                  <button
                    type="button"
                    onClick={() => setTxType("withdrawal")}
                    className={`py-2 rounded-lg transition ${
                      txType === "withdrawal" ? "bg-white text-amber-900 shadow-sm" : "text-gray-500"
                    }`}
                  >
                    - Profit Withdrawal
                  </button>
                </div>
              )}

              {modalMode === "transfer" ? (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">From Partner *</label>
                    <select
                      value={fromPartner}
                      onChange={e => setFromPartner(e.target.value)}
                      className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white"
                    >
                      {FARM_PARTNERS.map(p => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">To Partner *</label>
                    <select
                      value={toPartner}
                      onChange={e => setToPartner(e.target.value)}
                      className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white"
                    >
                      {FARM_PARTNERS.map(p => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Partner *</label>
                  <select
                    value={capitalPartner}
                    onChange={e => setCapitalPartner(e.target.value)}
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white"
                  >
                    {FARM_PARTNERS.map(p => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Amount (₹) *</label>
                  <input
                    type="number"
                    min={1}
                    step="any"
                    value={txAmount}
                    onChange={e => setTxAmount(e.target.value)}
                    placeholder="e.g. 1000"
                    required
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Date *</label>
                  <input
                    type="date"
                    value={txDate}
                    onChange={e => setTxDate(e.target.value)}
                    max={today}
                    required
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Notes (Optional)</label>
                <input
                  type="text"
                  value={txNotes}
                  onChange={e => setTxNotes(e.target.value)}
                  placeholder="e.g. GPay transfer for feed purchase"
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalMode(null)}
                  className="flex-1 px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 px-4 py-2.5 bg-emerald-700 text-white rounded-xl text-xs font-bold hover:bg-emerald-800 disabled:bg-gray-300"
                >
                  {saving ? "Saving..." : "Save Entry"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Quick Assign Partner to Historical Record */}
      {assigningTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm overflow-hidden border border-emerald-100">
            <div className="flex items-center justify-between p-4 bg-emerald-900 text-white">
              <h2 className="font-bold text-sm">Assign Partner</h2>
              <button onClick={() => setAssigningTx(null)} className="p-1 rounded-lg hover:bg-white/20">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAssignPartner} className="p-5 space-y-4">
              <div className="bg-gray-50 p-3 rounded-xl text-xs">
                <p className="font-bold text-gray-900">{assigningTx.title}</p>
                <p className="text-gray-500 mt-0.5">
                  {formatDate(assigningTx.date)} • {formatCurrency(assigningTx.amount)}
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  {assigningTx.sourceType === "expense" ? "Who Paid This Expense?" : "Who Collected This Amount?"}
                </label>
                <select
                  value={assignPartnerValue}
                  onChange={e => setAssignPartnerValue(e.target.value)}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white font-semibold"
                >
                  <option value="">Unassigned</option>
                  {FARM_PARTNERS.map(p => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setAssigningTx(null)}
                  className="flex-1 px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 px-4 py-2 bg-emerald-700 text-white rounded-xl text-xs font-bold hover:bg-emerald-800"
                >
                  {saving ? "Saving..." : "Save Partner"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
