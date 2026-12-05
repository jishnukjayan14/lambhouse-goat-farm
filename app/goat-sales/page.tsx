"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import dynamic from "next/dynamic";
import { getAllGoats, upsertGoat } from "@/lib/supabase";
import { formatCurrency, formatDate, getTodayString, getCurrentMonthYear, getMonthName } from "@/lib/utils";
import { GOAT_BREEDS } from "@/lib/constants";
import type { Goat, GoatBreed, GoatSex, GoatSaleInvoiceData } from "@/lib/types";
import {
  Plus,
  TrendingUp,
  DollarSign,
  Tag,
  Edit2,
  RotateCcw,
  X,
  Search,
  Calendar,
  Award,
} from "lucide-react";

const GoatSalePDFDownloadButton = dynamic(
  () => import("@/components/invoice/GoatSaleReceiptPDF").then(m => m.GoatSalePDFDownloadButton),
  { ssr: false }
);

const BREED_KEYS = Object.keys(GOAT_BREEDS) as GoatBreed[];

function parseBuyerFromNotes(notes: string | null): {
  buyerName: string;
  buyerPhone: string;
  cleanNotes: string;
} {
  if (!notes) return { buyerName: "", buyerPhone: "", cleanNotes: "" };
  const match = notes.match(/^\[Buyer:\s*([^|\]]+?)(?:\s*\|\s*Ph:\s*([^\]]+))?\]\s*([\s\S]*)$/);
  if (!match) return { buyerName: "", buyerPhone: "", cleanNotes: notes };
  return {
    buyerName: (match[1] || "").trim(),
    buyerPhone: (match[2] || "").trim(),
    cleanNotes: (match[3] || "").trim(),
  };
}

function composeNotesWithBuyer(buyerName: string, buyerPhone: string, cleanNotes: string): string | null {
  const bName = buyerName.trim();
  const bPhone = buyerPhone.trim();
  const rest = cleanNotes.trim();
  if (!bName && !bPhone) return rest || null;
  const tag = bPhone ? `[Buyer: ${bName || "Walk-in"} | Ph: ${bPhone}]` : `[Buyer: ${bName}]`;
  return rest ? `${tag} ${rest}` : tag;
}

export default function GoatSalesPage() {
  const { month: currentMonth, year: currentYear } = getCurrentMonthYear();
  const today = getTodayString();

  const [goats, setGoats] = useState<Goat[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [viewMode, setViewMode] = useState<"month" | "all">("month");
  const [filterMonth, setFilterMonth] = useState(currentMonth);
  const [filterYear, setFilterYear] = useState(currentYear);
  const [searchText, setSearchText] = useState("");

  // Modal State
  const [showModal, setShowModal] = useState(false);
  const [saleSource, setSaleSource] = useState<"herd" | "quick">("herd");
  const [editingSoldGoat, setEditingSoldGoat] = useState<Goat | null>(null);
  const [saving, setSaving] = useState(false);

  // Form State
  const [selectedGoatId, setSelectedGoatId] = useState("");
  const [quickName, setQuickName] = useState("");
  const [quickTag, setQuickTag] = useState("");
  const [quickBreed, setQuickBreed] = useState<GoatBreed>("malabari");
  const [quickSex, setQuickSex] = useState<GoatSex>("male");
  const [purchasePrice, setPurchasePrice] = useState("");
  const [soldDate, setSoldDate] = useState(today);
  const [soldPrice, setSoldPrice] = useState("");
  const [buyerName, setBuyerName] = useState("");
  const [buyerPhone, setBuyerPhone] = useState("");
  const [notes, setNotes] = useState("");

  const loadGoats = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getAllGoats();
      setGoats(data);
    } catch (err) {
      console.error("Failed to load goats:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadGoats();
  }, [loadGoats]);

  const activeGoats = useMemo(() => goats.filter(g => g.status === "active"), [goats]);

  const openRecordSale = () => {
    setEditingSoldGoat(null);
    const hasActive = activeGoats.length > 0;
    setSaleSource(hasActive ? "herd" : "quick");
    setSelectedGoatId(hasActive ? activeGoats[0].id : "");
    setQuickName("");
    setQuickTag("");
    setQuickBreed("malabari");
    setQuickSex("male");
    setPurchasePrice(hasActive && activeGoats[0].purchase_price ? String(activeGoats[0].purchase_price) : "");
    setSoldDate(today);
    setSoldPrice("");
    setBuyerName("");
    setBuyerPhone("");
    setNotes("");
    setShowModal(true);
  };

  const openEditSale = (goat: Goat) => {
    const parsed = parseBuyerFromNotes(goat.notes);
    setEditingSoldGoat(goat);
    setSaleSource("herd");
    setSelectedGoatId(goat.id);
    setQuickName(goat.name);
    setQuickTag(goat.tag_number || "");
    setQuickBreed(goat.breed);
    setQuickSex(goat.sex);
    setPurchasePrice(goat.purchase_price ? String(goat.purchase_price) : "");
    setSoldDate(goat.sold_date || today);
    setSoldPrice(goat.sold_price ? String(goat.sold_price) : "");
    setBuyerName(parsed.buyerName);
    setBuyerPhone(parsed.buyerPhone);
    setNotes(parsed.cleanNotes);
    setShowModal(true);
  };

  const handleHerdSelect = (id: string) => {
    setSelectedGoatId(id);
    const g = activeGoats.find(x => x.id === id);
    if (g) {
      setPurchasePrice(g.purchase_price ? String(g.purchase_price) : "");
      const parsed = parseBuyerFromNotes(g.notes);
      setNotes(parsed.cleanNotes);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const priceNum = parseFloat(soldPrice);
    if (isNaN(priceNum) || priceNum < 0) {
      alert("Please enter a valid sold price.");
      return;
    }

    setSaving(true);
    try {
      const composedNotes = composeNotesWithBuyer(buyerName, buyerPhone, notes);
      const purchaseNum = purchasePrice ? parseFloat(purchasePrice) : null;

      if (editingSoldGoat) {
        await upsertGoat({
          id: editingSoldGoat.id,
          name: editingSoldGoat.name,
          tag_number: editingSoldGoat.tag_number,
          breed: editingSoldGoat.breed,
          sex: editingSoldGoat.sex,
          birth_date: editingSoldGoat.birth_date,
          status: "sold",
          mother_id: editingSoldGoat.mother_id,
          purchase_price: purchaseNum,
          purchase_date: editingSoldGoat.purchase_date,
          sold_price: priceNum,
          sold_date: soldDate,
          notes: composedNotes,
        });
      } else if (saleSource === "herd") {
        const target = activeGoats.find(g => g.id === selectedGoatId);
        if (!target) {
          alert("Please select a goat to sell.");
          setSaving(false);
          return;
        }
        await upsertGoat({
          id: target.id,
          name: target.name,
          tag_number: target.tag_number,
          breed: target.breed,
          sex: target.sex,
          birth_date: target.birth_date,
          status: "sold",
          mother_id: target.mother_id,
          purchase_price: purchaseNum,
          purchase_date: target.purchase_date,
          sold_price: priceNum,
          sold_date: soldDate,
          notes: composedNotes,
        });
      } else {
        if (!quickName.trim()) {
          alert("Please enter goat name or label.");
          setSaving(false);
          return;
        }
        await upsertGoat({
          name: quickName.trim(),
          tag_number: quickTag.trim() || null,
          breed: quickBreed,
          sex: quickSex,
          birth_date: null,
          status: "sold",
          mother_id: null,
          purchase_price: purchaseNum,
          purchase_date: null,
          sold_price: priceNum,
          sold_date: soldDate,
          notes: composedNotes,
        });
      }

      setShowModal(false);
      await loadGoats();
    } catch (err) {
      console.error("Failed to record goat sale:", err);
      alert("Failed to save goat sale. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleUndoSale = async (goat: Goat) => {
    if (!confirm(`Restore "${goat.name}" back to Active Herd and remove it from Goat Sales?`)) return;
    try {
      const parsed = parseBuyerFromNotes(goat.notes);
      await upsertGoat({
        id: goat.id,
        status: "active",
        sold_date: null,
        sold_price: null,
        notes: parsed.cleanNotes || null,
      });
      loadGoats();
    } catch (err) {
      console.error("Failed to restore goat:", err);
      alert("Failed to restore goat.");
    }
  };

  // Filtered Sold Goats
  const soldGoats = useMemo(() => {
    const monthPrefix = `${filterYear}-${String(filterMonth).padStart(2, "0")}`;
    return goats
      .filter(g => g.status === "sold")
      .filter(g => {
        if (viewMode === "month") {
          const d = g.sold_date || g.updated_at?.slice(0, 10) || "";
          if (!d.startsWith(monthPrefix)) return false;
        }
        if (searchText.trim()) {
          const q = searchText.toLowerCase();
          const inName = g.name.toLowerCase().includes(q);
          const inTag = (g.tag_number || "").toLowerCase().includes(q);
          const inNotes = (g.notes || "").toLowerCase().includes(q);
          const inBreed = (GOAT_BREEDS[g.breed]?.label || "").toLowerCase().includes(q);
          if (!inName && !inTag && !inNotes && !inBreed) return false;
        }
        return true;
      })
      .sort((a, b) => (b.sold_date || "").localeCompare(a.sold_date || ""));
  }, [goats, viewMode, filterMonth, filterYear, searchText]);

  // Metrics
  const totalSalesRevenue = soldGoats.reduce((sum, g) => sum + (Number(g.sold_price) || 0), 0);
  const totalPurchaseCost = soldGoats.reduce((sum, g) => sum + (Number(g.purchase_price) || 0), 0);
  const totalProfit = totalSalesRevenue - totalPurchaseCost;
  const averageSalePrice = soldGoats.length > 0 ? totalSalesRevenue / soldGoats.length : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-emerald-950/10 pb-4">
        <div>
          <h1 className="text-2xl font-black text-gray-900 tracking-tight flex items-center gap-2">
            <span>Goat Sales & Profit Report</span>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-teal-100 text-teal-800">
              Syncs to Dashboard
            </span>
          </h1>
          <p className="text-xs text-gray-500 mt-0.5 font-medium">
            Record each goat sale with date & price. Totals automatically add to Dashboard Revenue & Net Profit.
          </p>
        </div>

        <button
          onClick={openRecordSale}
          className="inline-flex items-center gap-2 bg-gradient-to-r from-emerald-700 to-green-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold hover:from-emerald-800 hover:to-green-800 shadow-md hover:shadow-lg transition-all"
        >
          <Plus className="w-4 h-4" />
          <span>Record Goat Sale</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-2xl shadow-sm border border-emerald-950/10 p-4 flex flex-wrap items-center gap-3">
        <div className="inline-flex p-1 bg-gray-100 rounded-xl border border-gray-200 text-xs font-bold">
          <button
            onClick={() => setViewMode("month")}
            className={`px-3.5 py-1.5 rounded-lg transition-all ${
              viewMode === "month" ? "bg-white text-emerald-900 shadow-sm" : "text-gray-500"
            }`}
          >
            Monthly Report
          </button>
          <button
            onClick={() => setViewMode("all")}
            className={`px-3.5 py-1.5 rounded-lg transition-all ${
              viewMode === "all" ? "bg-white text-emerald-900 shadow-sm" : "text-gray-500"
            }`}
          >
            All Time
          </button>
        </div>

        {viewMode === "month" && (
          <div className="flex items-center gap-2">
            <select
              value={filterMonth}
              onChange={e => setFilterMonth(Number(e.target.value))}
              className="border border-gray-200 rounded-xl px-3 py-2 text-xs font-semibold text-gray-700 focus:ring-2 focus:ring-emerald-600 bg-white"
            >
              {Array.from({ length: 12 }, (_, i) => i + 1).map(m => (
                <option key={m} value={m}>
                  {getMonthName(m)}
                </option>
              ))}
            </select>
            <input
              type="number"
              value={filterYear}
              onChange={e => setFilterYear(Number(e.target.value))}
              min={2020}
              max={2035}
              className="w-20 border border-gray-200 rounded-xl px-3 py-2 text-xs font-semibold text-gray-700 focus:ring-2 focus:ring-emerald-600"
            />
          </div>
        )}

        <div className="relative ml-auto">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={searchText}
            onChange={e => setSearchText(e.target.value)}
            placeholder="Search goat, breed, buyer..."
            className="pl-8 pr-3 py-2 border border-gray-200 rounded-xl text-xs w-52 focus:ring-2 focus:ring-emerald-600 bg-gray-50/50"
          />
        </div>
      </div>

      {/* 4 Summary Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl shadow-sm border border-emerald-950/10 p-4 flex items-center gap-3.5">
          <div className="p-3 bg-blue-600 rounded-xl text-white">
            <Tag className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Goats Sold</p>
            <p className="text-2xl font-black text-gray-900 mt-0.5">{soldGoats.length}</p>
            <p className="text-[11px] text-gray-500 font-medium">
              {soldGoats.filter(g => g.sex === "male").length} Male • {soldGoats.filter(g => g.sex === "female").length} Female
            </p>
          </div>
        </div>

        <div className="bg-gradient-to-br from-emerald-800 to-green-900 text-white rounded-2xl shadow-md p-4 flex items-center gap-3.5">
          <div className="p-3 bg-white/15 rounded-xl text-white">
            <DollarSign className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[10px] font-bold text-emerald-200 uppercase tracking-wider">
              Total Goat Sales
            </p>
            <p className="text-2xl font-black mt-0.5">{formatCurrency(totalSalesRevenue)}</p>
            <p className="text-[11px] text-emerald-200/80 font-medium">
              {viewMode === "month" ? `${getMonthName(filterMonth)} ${filterYear}` : "All Time Total"}
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-emerald-950/10 p-4 flex items-center gap-3.5">
          <div className="p-3 bg-emerald-600 rounded-xl text-white">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Net Sale Profit</p>
            <p className={`text-2xl font-black mt-0.5 ${totalProfit >= 0 ? "text-emerald-700" : "text-red-600"}`}>
              {formatCurrency(totalProfit)}
            </p>
            <p className="text-[11px] text-gray-500 font-medium">
              {totalPurchaseCost > 0 ? `After ₹${totalPurchaseCost.toLocaleString()} buy cost` : "100% Farm Raised"}
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-emerald-950/10 p-4 flex items-center gap-3.5">
          <div className="p-3 bg-teal-600 rounded-xl text-white">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Avg. Price / Goat</p>
            <p className="text-2xl font-black text-gray-900 mt-0.5">{formatCurrency(averageSalePrice)}</p>
            <p className="text-[11px] text-gray-500 font-medium">Per sold animal</p>
          </div>
        </div>
      </div>

      {/* Goat Sales History Table */}
      <div className="bg-white rounded-2xl shadow-sm border border-emerald-950/10 overflow-hidden">
        <div className="p-4 border-b border-gray-100 flex items-center justify-between">
          <h2 className="font-bold text-sm text-gray-800 flex items-center gap-2">
            <Calendar className="w-4 h-4 text-emerald-700" />
            <span>
              Goat Sales Ledger — {viewMode === "month" ? `${getMonthName(filterMonth)} ${filterYear}` : "All Time"}
            </span>
          </h2>
          <span className="text-xs text-gray-400">{soldGoats.length} record(s)</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100 text-gray-600 uppercase">
                <th className="text-left px-4 py-3 font-bold">Sold Date</th>
                <th className="text-left px-4 py-3 font-bold">Goat Details</th>
                <th className="text-left px-4 py-3 font-bold">Buyer / Notes</th>
                <th className="text-right px-4 py-3 font-bold">Buy Cost</th>
                <th className="text-right px-4 py-3 font-bold">Sold Price</th>
                <th className="text-right px-4 py-3 font-bold">Profit</th>
                <th className="text-center px-4 py-3 font-bold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={7} className="px-4 py-3">
                      <div className="h-5 rounded skeleton" />
                    </td>
                  </tr>
                ))
              ) : soldGoats.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-gray-400">
                    <p className="text-sm font-semibold text-gray-600">
                      No goat sales recorded for {viewMode === "month" ? `${getMonthName(filterMonth)} ${filterYear}` : "this filter"}
                    </p>
                    <p className="text-xs text-gray-400 mt-1">
                      Click &quot;Record Goat Sale&quot; above whenever you sell a goat!
                    </p>
                  </td>
                </tr>
              ) : (
                <>
                  {soldGoats.map(goat => {
                    const breed = GOAT_BREEDS[goat.breed];
                    const buyCost = Number(goat.purchase_price) || 0;
                    const saleAmt = Number(goat.sold_price) || 0;
                    const profit = saleAmt - buyCost;
                    const parsed = parseBuyerFromNotes(goat.notes);

                    const receiptData: GoatSaleInvoiceData = {
                      invoice_number: `GOAT-${(goat.sold_date || today).replace(/-/g, "")}-${goat.id.slice(0, 4).toUpperCase()}`,
                      sale_date: goat.sold_date || today,
                      goat_name: goat.name,
                      tag_number: goat.tag_number,
                      breed: goat.breed,
                      sex: goat.sex,
                      buyer_name: parsed.buyerName || null,
                      buyer_phone: parsed.buyerPhone || null,
                      sold_price: saleAmt,
                      notes: parsed.cleanNotes || null,
                    };

                    return (
                      <tr key={goat.id} className="hover:bg-emerald-50/30">
                        <td className="px-4 py-3 font-mono font-medium text-gray-700">
                          {goat.sold_date ? formatDate(goat.sold_date) : "—"}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-gray-900">{goat.name}</div>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${breed.bgColor} ${breed.color}`}>
                              {breed.label}
                            </span>
                            <span className="text-[10px] text-gray-500">
                              {goat.sex === "male" ? "♂ Male" : "♀ Female"}
                            </span>
                            {goat.tag_number && (
                              <span className="font-mono text-[10px] text-gray-400">#{goat.tag_number}</span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-gray-600 max-w-xs">
                          {parsed.buyerName && (
                            <p className="font-semibold text-gray-800">
                              {parsed.buyerName} {parsed.buyerPhone ? `(${parsed.buyerPhone})` : ""}
                            </p>
                          )}
                          {parsed.cleanNotes && <p className="text-[11px] text-gray-500">{parsed.cleanNotes}</p>}
                          {!parsed.buyerName && !parsed.cleanNotes && <span className="text-gray-400">—</span>}
                        </td>
                        <td className="px-4 py-3 text-right text-gray-500">
                          {buyCost > 0 ? formatCurrency(buyCost) : <span className="text-[10px] italic text-gray-400">Farm Born</span>}
                        </td>
                        <td className="px-4 py-3 text-right font-black text-emerald-800">
                          {formatCurrency(saleAmt)}
                        </td>
                        <td className={`px-4 py-3 text-right font-bold ${profit >= 0 ? "text-emerald-700" : "text-red-600"}`}>
                          {formatCurrency(profit)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-center gap-1.5">
                            <GoatSalePDFDownloadButton invoiceData={receiptData} />
                            <button
                              onClick={() => openEditSale(goat)}
                              title="Edit Sale Details"
                              className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500 hover:text-blue-600 transition"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleUndoSale(goat)}
                              title="Undo Sale (Restore to Active Herd)"
                              className="p-1.5 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-600 transition"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="bg-emerald-50 font-black text-emerald-950 border-t-2 border-emerald-200">
                    <td colSpan={3} className="px-4 py-3">
                      TOTAL ({soldGoats.length} Goats Sold)
                    </td>
                    <td className="px-4 py-3 text-right">{formatCurrency(totalPurchaseCost)}</td>
                    <td className="px-4 py-3 text-right text-sm">{formatCurrency(totalSalesRevenue)}</td>
                    <td className="px-4 py-3 text-right text-sm text-emerald-800">{formatCurrency(totalProfit)}</td>
                    <td />
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Record / Edit Goat Sale Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto border border-emerald-100">
            <div className="flex items-center justify-between p-5 border-b border-gray-100 bg-emerald-900 text-white rounded-t-3xl">
              <div>
                <h2 className="font-bold text-base">
                  {editingSoldGoat ? `Edit Sale: ${editingSoldGoat.name}` : "Record Goat Sale"}
                </h2>
                <p className="text-[11px] text-emerald-200">
                  Amount automatically updates Dashboard Goat Sales & Net Profit
                </p>
              </div>
              <button
                onClick={() => setShowModal(false)}
                className="p-1 rounded-lg hover:bg-white/20 text-white transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              {/* Toggle Source (only when adding new sale) */}
              {!editingSoldGoat && (
                <div className="grid grid-cols-2 gap-2 p-1 bg-gray-100 rounded-xl border border-gray-200 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setSaleSource("herd")}
                    disabled={activeGoats.length === 0}
                    className={`py-2 rounded-lg transition-all ${
                      saleSource === "herd" ? "bg-white text-emerald-900 shadow-sm" : "text-gray-500"
                    } disabled:opacity-40`}
                  >
                    🐐 Select from Herd ({activeGoats.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSaleSource("quick")}
                    className={`py-2 rounded-lg transition-all ${
                      saleSource === "quick" ? "bg-white text-emerald-900 shadow-sm" : "text-gray-500"
                    }`}
                  >
                    ➕ Quick / Unlisted Goat
                  </button>
                </div>
              )}

              {/* Herd Selection OR Quick Details */}
              {editingSoldGoat ? (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs">
                  <span className="font-bold text-emerald-900">Goat: </span>
                  <span className="font-black text-gray-900">{editingSoldGoat.name}</span>
                  <span className="text-gray-500 ml-2">
                    ({GOAT_BREEDS[editingSoldGoat.breed]?.label}, {editingSoldGoat.sex})
                  </span>
                </div>
              ) : saleSource === "herd" ? (
                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1">
                    Select Active Goat *
                  </label>
                  <select
                    value={selectedGoatId}
                    onChange={e => handleHerdSelect(e.target.value)}
                    required
                    className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-emerald-600 bg-white font-medium"
                  >
                    {activeGoats.map(g => (
                      <option key={g.id} value={g.id}>
                        {g.name} {g.tag_number ? `(#${g.tag_number})` : ""} — {GOAT_BREEDS[g.breed]?.label} ({g.sex})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 bg-gray-50 p-3.5 rounded-2xl border border-gray-200">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Goat Name / Label *</label>
                    <input
                      type="text"
                      value={quickName}
                      onChange={e => setQuickName(e.target.value)}
                      placeholder="e.g. Kid #3 / Beetal Buck"
                      required
                      className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Tag # (Optional)</label>
                    <input
                      type="text"
                      value={quickTag}
                      onChange={e => setQuickTag(e.target.value)}
                      placeholder="e.g. G-012"
                      className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Breed</label>
                    <select
                      value={quickBreed}
                      onChange={e => setQuickBreed(e.target.value as GoatBreed)}
                      className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-emerald-600"
                    >
                      {BREED_KEYS.map(b => (
                        <option key={b} value={b}>
                          {GOAT_BREEDS[b].label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Sex</label>
                    <select
                      value={quickSex}
                      onChange={e => setQuickSex(e.target.value as GoatSex)}
                      className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-emerald-600"
                    >
                      <option value="male">Male</option>
                      <option value="female">Female</option>
                    </select>
                  </div>
                </div>
              )}

              {/* Sale Price, Date & Optional Buy Cost */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-emerald-900 mb-1">Sold Price (₹) *</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={soldPrice}
                    onChange={e => setSoldPrice(e.target.value)}
                    placeholder="e.g. 15000"
                    required
                    className="w-full border-2 border-emerald-400 rounded-xl px-3 py-2 text-sm font-black text-emerald-900 focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Sold Date *</label>
                  <input
                    type="date"
                    value={soldDate}
                    onChange={e => setSoldDate(e.target.value)}
                    max={today}
                    required
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-xs font-bold text-gray-600 mb-1">Buy Cost (₹ Opt.)</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={purchasePrice}
                    onChange={e => setPurchasePrice(e.target.value)}
                    placeholder="0 if farm born"
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              {/* Buyer Info */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Buyer Name (Optional)</label>
                  <input
                    type="text"
                    value={buyerName}
                    onChange={e => setBuyerName(e.target.value)}
                    placeholder="e.g. Rasheed"
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Buyer Phone (Optional)</label>
                  <input
                    type="tel"
                    value={buyerPhone}
                    onChange={e => setBuyerPhone(e.target.value)}
                    placeholder="e.g. 98470..."
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Notes (Optional)</label>
                <textarea
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  rows={2}
                  placeholder="Weight, payment mode, or extra remarks..."
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-emerald-600 resize-none"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="flex-1 px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-600 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 px-4 py-2.5 bg-emerald-700 text-white rounded-xl text-xs font-bold hover:bg-emerald-800 disabled:bg-gray-300 shadow-md"
                >
                  {saving ? "Saving..." : editingSoldGoat ? "Update Sale" : "Save Goat Sale"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
