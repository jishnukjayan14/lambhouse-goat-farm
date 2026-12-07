"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { getAllGoats, getStudMatings, upsertStudMating, deleteStudMating } from "@/lib/supabase";
import {
  formatCurrency,
  formatDate,
  getTodayString,
  getCurrentMonthYear,
  getMonthName,
  calculateGestationDueDate,
  getWhatsAppShareUrl,
} from "@/lib/utils";
import { FARM_NAME } from "@/lib/constants";
import type { Goat, StudMatingRecord } from "@/lib/types";
import { PartnerSelect, PartnerBadge } from "@/components/ui/PartnerSelect";
import {
  Plus,
  Heart,
  DollarSign,
  Edit2,
  Trash2,
  X,
  Search,
  Calendar,
  Share2,
  Award,
} from "lucide-react";

export default function MatingPage() {
  const { month: currentMonth, year: currentYear } = getCurrentMonthYear();
  const today = getTodayString();

  const [records, setRecords] = useState<StudMatingRecord[]>([]);
  const [maleGoats, setMaleGoats] = useState<Goat[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [viewMode, setViewMode] = useState<"month" | "all">("month");
  const [filterMonth, setFilterMonth] = useState(currentMonth);
  const [filterYear, setFilterYear] = useState(currentYear);
  const [searchText, setSearchText] = useState("");

  // Modal State
  const [showModal, setShowModal] = useState(false);
  const [editingRecord, setEditingRecord] = useState<StudMatingRecord | null>(null);
  const [saving, setSaving] = useState(false);

  // Form
  const [buckId, setBuckId] = useState("");
  const [date, setDate] = useState(today);
  const [clientName, setClientName] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [femaleDetails, setFemaleDetails] = useState("");
  const [feeAmount, setFeeAmount] = useState("500");
  const [collectedBy, setCollectedBy] = useState("Jishnu");
  const [notes, setNotes] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [matingsData, goatsData] = await Promise.all([
        getStudMatings(),
        getAllGoats(),
      ]);
      setRecords(matingsData);
      const males = goatsData.filter(g => g.sex === "male" && g.status === "active");
      // Prioritize Beetal male first
      males.sort((a, b) => (a.breed === "beetal" ? -1 : b.breed === "beetal" ? 1 : 0));
      setMaleGoats(males.length > 0 ? males : goatsData);
    } catch (err) {
      console.error("Failed to load mating records:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openAdd = () => {
    setEditingRecord(null);
    const defaultBuck = maleGoats.find(g => g.breed === "beetal") || maleGoats[0];
    setBuckId(defaultBuck?.id || "");
    setDate(today);
    setClientName("");
    setClientPhone("");
    setFemaleDetails("");
    setFeeAmount("500");
    setCollectedBy("Jishnu");
    setNotes("");
    setShowModal(true);
  };

  const openEdit = (rec: StudMatingRecord) => {
    setEditingRecord(rec);
    setBuckId(rec.buck_id);
    setDate(rec.date);
    setClientName(rec.client_name);
    setClientPhone(rec.client_phone || "");
    setFemaleDetails(rec.female_details || "");
    setFeeAmount(String(rec.fee_amount));
    setCollectedBy(rec.collected_by || "");
    setNotes(rec.notes || "");
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!buckId) {
      alert("Please select a stud buck.");
      return;
    }
    const fee = parseFloat(feeAmount);
    if (isNaN(fee) || fee < 0) {
      alert("Please enter a valid fee amount.");
      return;
    }
    setSaving(true);
    try {
      await upsertStudMating({
        ...(editingRecord ? { id: editingRecord.id } : {}),
        buck_id: buckId,
        date,
        client_name: clientName,
        client_phone: clientPhone || null,
        female_details: femaleDetails || null,
        fee_amount: fee,
        collected_by: collectedBy || null,
        notes: notes || null,
      });
      setShowModal(false);
      await loadData();
    } catch (err) {
      console.error("Failed to save mating service:", err);
      alert("Failed to save mating record.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this stud mating record?")) return;
    try {
      await deleteStudMating(id);
      loadData();
    } catch (err) {
      console.error("Delete failed:", err);
      alert("Failed to delete.");
    }
  };

  const handleWhatsAppClient = (rec: StudMatingRecord) => {
    const dueStr = rec.expected_kidding_date ? formatDate(rec.expected_kidding_date) : "—";
    let msg = `🐐 *${FARM_NAME.toUpperCase()}*\n`;
    msg += `*STUD MATING RECEIPT*\n\n`;
    msg += `• *Client:* ${rec.client_name}\n`;
    msg += `• *Stud Buck:* ${rec.buck_name || "Beetal Male"}\n`;
    if (rec.female_details) msg += `• *Female Goat:* ${rec.female_details}\n`;
    msg += `• *Mating Date:* ${formatDate(rec.date)}\n`;
    msg += `• *Expected Kidding (+150d):* ${dueStr}\n`;
    msg += `• *Service Fee Paid:* ₹${rec.fee_amount}\n\n`;
    msg += `Thank you! 📍 _Mananthavady, Wayanad_`;

    const url = getWhatsAppShareUrl(msg, rec.client_phone || undefined);
    window.open(url, "_blank");
  };

  const filtered = useMemo(() => {
    const monthPrefix = `${filterYear}-${String(filterMonth).padStart(2, "0")}`;
    return records.filter(r => {
      if (viewMode === "month" && !r.date.startsWith(monthPrefix)) return false;
      if (searchText.trim()) {
        const q = searchText.toLowerCase();
        if (
          !r.client_name.toLowerCase().includes(q) &&
          !(r.female_details || "").toLowerCase().includes(q) &&
          !(r.buck_name || "").toLowerCase().includes(q) &&
          !(r.collected_by || "").toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [records, viewMode, filterMonth, filterYear, searchText]);

  const totalRevenue = filtered.reduce((s, r) => s + r.fee_amount, 0);
  const avgFee = filtered.length > 0 ? totalRevenue / filtered.length : 0;
  const expectedKiddingPreview = date ? calculateGestationDueDate(date) : "";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-emerald-950/10 pb-4">
        <div>
          <h1 className="text-2xl font-black text-gray-900 tracking-tight flex items-center gap-2">
            <span>Mating & Stud Service</span>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-800">
              Beetal Buck Revenue
            </span>
          </h1>
          <p className="text-xs text-gray-500 mt-0.5 font-medium">
            Track outside mating fees from your Beetal male & sync automatically with Dashboard profit and Partner funds
          </p>
        </div>

        <button
          onClick={openAdd}
          className="inline-flex items-center gap-2 bg-gradient-to-r from-emerald-700 to-green-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold hover:from-emerald-800 hover:to-green-800 shadow-md hover:shadow-lg transition-all"
        >
          <Plus className="w-4 h-4" />
          <span>Record Mating Service</span>
        </button>
      </div>

      {/* Filters */}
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
            placeholder="Search client, buck, partner..."
            className="pl-8 pr-3 py-2 border border-gray-200 rounded-xl text-xs w-52 focus:ring-2 focus:ring-emerald-600 bg-gray-50/50"
          />
        </div>
      </div>

      {/* 3 Summary Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl shadow-sm border border-emerald-950/10 p-4 flex items-center gap-3.5">
          <div className="p-3 bg-purple-600 rounded-xl text-white">
            <Heart className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Mating Services</p>
            <p className="text-2xl font-black text-gray-900 mt-0.5">{filtered.length}</p>
            <p className="text-[11px] text-gray-500 font-medium">
              {viewMode === "month" ? `${getMonthName(filterMonth)} ${filterYear}` : "All Time"}
            </p>
          </div>
        </div>

        <div className="bg-gradient-to-br from-emerald-800 to-green-900 text-white rounded-2xl shadow-md p-4 flex items-center gap-3.5">
          <div className="p-3 bg-white/15 rounded-xl text-white">
            <DollarSign className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[10px] font-bold text-emerald-200 uppercase tracking-wider">
              Stud Service Revenue
            </p>
            <p className="text-2xl font-black mt-0.5">{formatCurrency(totalRevenue)}</p>
            <p className="text-[11px] text-emerald-200/80 font-medium">Added to Farm Profit</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-emerald-950/10 p-4 flex items-center gap-3.5">
          <div className="p-3 bg-teal-600 rounded-xl text-white">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Avg. Fee / Service</p>
            <p className="text-2xl font-black text-gray-900 mt-0.5">{formatCurrency(avgFee)}</p>
            <p className="text-[11px] text-gray-500 font-medium">Per mating service</p>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl shadow-sm border border-emerald-950/10 overflow-hidden">
        <div className="p-4 border-b border-gray-100 flex items-center justify-between">
          <h2 className="font-bold text-sm text-gray-800 flex items-center gap-2">
            <Calendar className="w-4 h-4 text-emerald-700" />
            <span>Mating Service Log</span>
          </h2>
          <span className="text-xs text-gray-400">{filtered.length} record(s)</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100 text-gray-600 uppercase">
                <th className="text-left px-4 py-3 font-bold">Date</th>
                <th className="text-left px-4 py-3 font-bold">Client / Owner</th>
                <th className="text-left px-4 py-3 font-bold">Stud Buck & Doe</th>
                <th className="text-left px-4 py-3 font-bold">Expected Kidding</th>
                <th className="text-center px-4 py-3 font-bold">Collected By</th>
                <th className="text-right px-4 py-3 font-bold">Fee (₹)</th>
                <th className="text-center px-4 py-3 font-bold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                Array.from({ length: 3 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={7} className="px-4 py-3">
                      <div className="h-5 rounded skeleton" />
                    </td>
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-gray-400">
                    <p className="text-sm font-semibold text-gray-600">No mating services recorded yet</p>
                    <p className="text-xs text-gray-400 mt-1">
                      Click &quot;Record Mating Service&quot; above when your Beetal male mates an outside goat!
                    </p>
                  </td>
                </tr>
              ) : (
                <>
                  {filtered.map(rec => (
                    <tr key={rec.id} className="hover:bg-emerald-50/30">
                      <td className="px-4 py-3 font-mono font-medium text-gray-700">
                        {formatDate(rec.date)}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-bold text-gray-900">{rec.client_name}</p>
                        {rec.client_phone && (
                          <p className="text-[11px] font-mono text-gray-500">{rec.client_phone}</p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-700 mr-1.5">
                          🐐 {rec.buck_name}
                        </span>
                        {rec.female_details && (
                          <span className="text-gray-600">{rec.female_details}</span>
                        )}
                        {rec.notes && <p className="text-[11px] text-gray-400 mt-0.5">{rec.notes}</p>}
                      </td>
                      <td className="px-4 py-3 text-purple-800 font-semibold">
                        {rec.expected_kidding_date ? formatDate(rec.expected_kidding_date) : "—"}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <PartnerBadge partner={rec.collected_by} />
                      </td>
                      <td className="px-4 py-3 text-right font-black text-emerald-800">
                        {formatCurrency(rec.fee_amount)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => handleWhatsAppClient(rec)}
                            title="Send Mating Receipt on WhatsApp"
                            className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 transition"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => openEdit(rec)}
                            title="Edit"
                            className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500 hover:text-blue-600 transition"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDelete(rec.id)}
                            title="Delete"
                            className="p-1.5 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-600 transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-emerald-50 font-black text-emerald-950 border-t-2 border-emerald-200">
                    <td colSpan={5} className="px-4 py-3">
                      TOTAL ({filtered.length} Services)
                    </td>
                    <td className="px-4 py-3 text-right text-sm">{formatCurrency(totalRevenue)}</td>
                    <td />
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto border border-emerald-100">
            <div className="flex items-center justify-between p-5 border-b border-gray-100 bg-emerald-900 text-white rounded-t-3xl">
              <div>
                <h2 className="font-bold text-base">
                  {editingRecord ? "Edit Mating Service" : "Record Stud Mating Service"}
                </h2>
                <p className="text-[11px] text-emerald-200">
                  Beetal Stud Revenue • Syncs to Dashboard & Partner Cash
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
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Stud Buck *</label>
                  <select
                    value={buckId}
                    onChange={e => setBuckId(e.target.value)}
                    required
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-emerald-600"
                  >
                    {maleGoats.map(g => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.breed.toUpperCase()})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Mating Date *</label>
                  <input
                    type="date"
                    value={date}
                    onChange={e => setDate(e.target.value)}
                    max={today}
                    required
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Client / Owner Name *</label>
                  <input
                    type="text"
                    value={clientName}
                    onChange={e => setClientName(e.target.value)}
                    placeholder="e.g. Ashraf"
                    required
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Client Phone (Optional)</label>
                  <input
                    type="tel"
                    value={clientPhone}
                    onChange={e => setClientPhone(e.target.value)}
                    placeholder="e.g. 98470..."
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Outside Female Goat Details</label>
                <input
                  type="text"
                  value={femaleDetails}
                  onChange={e => setFemaleDetails(e.target.value)}
                  placeholder="e.g. Malabari Brown Doe (2nd time)"
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-emerald-900 mb-1">Service Fee (₹) *</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={feeAmount}
                    onChange={e => setFeeAmount(e.target.value)}
                    required
                    className="w-full border-2 border-emerald-400 rounded-xl px-3 py-2 text-sm font-black text-emerald-900 focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <PartnerSelect
                  label="Collected By (Partner)"
                  value={collectedBy}
                  onChange={setCollectedBy}
                />
              </div>

              {expectedKiddingPreview && (
                <div className="bg-purple-50 border border-purple-200 rounded-xl p-3 text-xs text-purple-900">
                  🍼 Expected Kidding Date (+150 days): <b>{formatDate(expectedKiddingPreview)}</b>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Notes (Optional)</label>
                <textarea
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  rows={2}
                  placeholder="e.g. Paid via GPay / Morning service"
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
                  {saving ? "Saving..." : editingRecord ? "Update Service" : "Save Mating Service"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
