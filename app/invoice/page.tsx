"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import {
  supabase,
  getAllCustomers,
  getInvoiceForMonth,
  getInvoicesForMonth,
  saveMonthlyInvoiceAndSettle,
} from "@/lib/supabase";
import {
  formatCurrency,
  getMonthName,
  getDaysInMonth,
  getCurrentMonthYear,
  formatInvoiceDate,
  getMonthDateRange,
  formatDate,
  getTodayString,
} from "@/lib/utils";
import { MANURE_TYPES, FARM_NAME, FARM_ADDRESS, FARM_PHONE1, FARM_PHONE2, FARM_UPI } from "@/lib/constants";
import { parsePartnerNotes, composePartnerNotes } from "@/lib/partners";
import { PartnerSelect } from "@/components/ui/PartnerSelect";
import type {
  Customer,
  MilkDelivery,
  Invoice,
  InvoiceData,
  InvoiceLineItem,
  ManureSale,
  ManureInvoiceData,
} from "@/lib/types";
import {
  Milk,
  Leaf,
  CheckCircle2,
  Save,
  IndianRupee,
  Edit3,
  AlertCircle,
  ArrowRight,
  Users,
} from "lucide-react";
import dynamic from "next/dynamic";

const PDFDownloadButton = dynamic(
  () => import("@/components/invoice/InvoicePDF").then(m => m.PDFDownloadButton),
  { ssr: false }
);

const ManurePDFDownloadButton = dynamic(
  () => import("@/components/invoice/ManureInvoicePDF").then(m => m.ManurePDFDownloadButton),
  { ssr: false }
);

interface CustomerMonthSummary {
  customer: Customer;
  subtotal: number;
  deliveredDays: number;
  advance: number;
  prevBalance: number;
  grandTotal: number;
  paidAmount: number;
  savedInvoice: Invoice | null;
}

export default function InvoicePage() {
  const { month: currentMonth, year: currentYear } = getCurrentMonthYear();
  const [activeTab, setActiveTab] = useState<"milk" | "manure">("milk");

  // Milk Invoice State
  const [milkCustomers, setMilkCustomers] = useState<Customer[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [invoiceMonth, setInvoiceMonth] = useState(currentMonth);
  const [invoiceYear, setInvoiceYear] = useState(currentYear);
  const [lineItems, setLineItems] = useState<InvoiceLineItem[]>([]);
  const [baseSubtotal, setBaseSubtotal] = useState(0);
  const [savedInvoice, setSavedInvoice] = useState<Invoice | null>(null);
  const [milkLoading, setMilkLoading] = useState(false);

  // Manual Edit & Monthly Settlement State
  const [advanceInput, setAdvanceInput] = useState("0");
  const [prevBalanceInput, setPrevBalanceInput] = useState("0");
  const [paidAmountInput, setPaidAmountInput] = useState("");
  const [paidDate, setPaidDate] = useState(getTodayString());
  const [collectedBy, setCollectedBy] = useState("Jishnu");
  const [paymentNotes, setPaymentNotes] = useState("");
  const [autoUpdateCarryForward, setAutoUpdateCarryForward] = useState(true);
  const [savingBilling, setSavingBilling] = useState(false);
  const [billingMessage, setBillingMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // All Customers Summary for the Selected Month
  const [monthSummaries, setMonthSummaries] = useState<CustomerMonthSummary[]>([]);
  const [loadingSummaries, setLoadingSummaries] = useState(false);

  // Manure Invoice State
  const [manureSales, setManureSales] = useState<(ManureSale & { customer?: Customer })[]>([]);
  const [selectedManureSaleId, setSelectedManureSaleId] = useState("");
  const [manureLoading, setManureLoading] = useState(false);

  // Load Customers
  const refreshCustomers = useCallback(async () => {
    try {
      const c = await getAllCustomers();
      const milkOnly = c.filter(cu => cu.product_type === "milk" || cu.product_type === "both");
      const list = milkOnly.length > 0 ? milkOnly : c;
      setMilkCustomers(list);
      setSelectedCustomerId(prev => prev || (list.length > 0 ? list[0].id : ""));
      return list;
    } catch (err) {
      console.error("Failed to load customers:", err);
      return [];
    }
  }, []);

  useEffect(() => {
    refreshCustomers();
  }, [refreshCustomers]);

  // Load All Customers Month Summary
  const loadMonthSummaries = useCallback(async (customersList: Customer[]) => {
    if (customersList.length === 0) return;
    setLoadingSummaries(true);
    try {
      const { startDate, endDate } = getMonthDateRange(invoiceMonth, invoiceYear);
      const [delivRes, invList] = await Promise.all([
        supabase
          .from("milk_deliveries")
          .select("customer_id, amount, status")
          .gte("date", startDate)
          .lte("date", endDate)
          .eq("status", "delivered"),
        getInvoicesForMonth(invoiceMonth, invoiceYear, "milk").catch(() => [] as Invoice[]),
      ]);

      const delivMap = new Map<string, { subtotal: number; days: number }>();
      for (const d of delivRes.data || []) {
        const cur = delivMap.get(d.customer_id) || { subtotal: 0, days: 0 };
        delivMap.set(d.customer_id, {
          subtotal: cur.subtotal + (Number(d.amount) || 0),
          days: cur.days + 1,
        });
      }
      const invMap = new Map<string, Invoice>(invList.map(inv => [inv.customer_id, inv]));

      const rows: CustomerMonthSummary[] = customersList.map(cust => {
        const dInfo = delivMap.get(cust.id) || { subtotal: 0, days: 0 };
        const inv = invMap.get(cust.id) || null;
        const advance = inv ? Number(inv.advance_deducted) || 0 : Number(cust.advance_amount) || 0;
        const prevBalance = inv ? Number(inv.previous_balance) || 0 : Number(cust.previous_balance) || 0;
        const grandTotal = dInfo.subtotal - advance + prevBalance;
        const paidAmount = inv ? Number(inv.paid_amount) || 0 : 0;

        return {
          customer: cust,
          subtotal: dInfo.subtotal,
          deliveredDays: dInfo.days,
          advance,
          prevBalance,
          grandTotal,
          paidAmount,
          savedInvoice: inv,
        };
      });
      setMonthSummaries(rows);
    } catch (err) {
      console.error("Failed to load month summaries:", err);
    } finally {
      setLoadingSummaries(false);
    }
  }, [invoiceMonth, invoiceYear]);

  useEffect(() => {
    if (milkCustomers.length > 0 && activeTab === "milk") {
      loadMonthSummaries(milkCustomers);
    }
  }, [milkCustomers, invoiceMonth, invoiceYear, activeTab, loadMonthSummaries]);

  // Load Manure Sales for Manure Tab
  const loadManureSales = useCallback(async () => {
    setManureLoading(true);
    try {
      const { data, error } = await supabase
        .from("manure_sales")
        .select(`*, customer:customers(*)`)
        .order("date", { ascending: false });

      if (error) throw error;
      setManureSales(data || []);
      if (data && data.length > 0) {
        setSelectedManureSaleId(prev => prev || data[0].id);
      }
    } catch (err) {
      console.error("Failed to load manure sales:", err);
    } finally {
      setManureLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === "manure") {
      loadManureSales();
    }
  }, [activeTab, loadManureSales]);

  // Generate Milk Invoice Preview for Selected Customer + Month
  const loadCustomerInvoice = useCallback(async () => {
    if (!selectedCustomerId) return;
    const customer = milkCustomers.find(c => c.id === selectedCustomerId);
    if (!customer) return;

    setMilkLoading(true);
    setBillingMessage(null);
    try {
      const { startDate, endDate } = getMonthDateRange(invoiceMonth, invoiceYear);

      const [deliveriesRes, existingInv] = await Promise.all([
        supabase
          .from("milk_deliveries")
          .select("*")
          .eq("customer_id", selectedCustomerId)
          .gte("date", startDate)
          .lte("date", endDate)
          .order("date"),
        getInvoiceForMonth(selectedCustomerId, invoiceMonth, invoiceYear, "milk").catch(() => null),
      ]);

      const deliveryMap = new Map<string, MilkDelivery>(
        (deliveriesRes.data || []).map(d => [d.date, d])
      );

      const daysInMonth = getDaysInMonth(invoiceMonth, invoiceYear);
      const items: InvoiceLineItem[] = [];
      let subtotal = 0;

      for (let d = 1; d <= daysInMonth; d++) {
        const dateStr = `${invoiceYear}-${String(invoiceMonth).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        const delivery = deliveryMap.get(dateStr);

        if (!delivery) {
          items.push({
            date: dateStr,
            display_date: formatInvoiceDate(dateStr),
            glasses: 0,
            rate: customer.milk_rate,
            amount: 0,
            status: "not_delivered",
          });
        } else {
          items.push({
            date: dateStr,
            display_date: formatInvoiceDate(dateStr),
            glasses: delivery.glasses,
            rate: delivery.rate,
            amount: delivery.amount,
            status: delivery.status,
          });
          if (delivery.status === "delivered") {
            subtotal += delivery.amount;
          }
        }
      }

      setLineItems(items);
      setBaseSubtotal(subtotal);
      setSavedInvoice(existingInv);

      if (existingInv) {
        const parsedInvNotes = parsePartnerNotes(existingInv.notes);
        setAdvanceInput(String(existingInv.advance_deducted ?? 0));
        setPrevBalanceInput(String(existingInv.previous_balance ?? 0));
        setPaidAmountInput(existingInv.paid_amount > 0 ? String(existingInv.paid_amount) : "");
        setPaidDate(existingInv.paid_date || getTodayString());
        setCollectedBy(parsedInvNotes.partner || "Jishnu");
        setPaymentNotes(parsedInvNotes.cleanNotes);
      } else {
        setAdvanceInput(String(customer.advance_amount ?? 0));
        setPrevBalanceInput(String(customer.previous_balance ?? 0));
        setPaidAmountInput("");
        setPaidDate(getTodayString());
        setCollectedBy("Jishnu");
        setPaymentNotes("");
      }
    } catch (err) {
      console.error(err);
    } finally {
      setMilkLoading(false);
    }
  }, [selectedCustomerId, invoiceMonth, invoiceYear, milkCustomers]);

  useEffect(() => {
    if (selectedCustomerId && milkCustomers.length > 0) {
      loadCustomerInvoice();
    }
  }, [selectedCustomerId, invoiceMonth, invoiceYear, milkCustomers, loadCustomerInvoice]);

  // Live Calculated Values (updates immediately on manual input change)
  const selectedCustomer = milkCustomers.find(c => c.id === selectedCustomerId) || null;
  const liveAdvance = parseFloat(advanceInput) || 0;
  const livePrevBalance = parseFloat(prevBalanceInput) || 0;
  const livePaidAmount = parseFloat(paidAmountInput) || 0;
  const liveGrandTotal = baseSubtotal - liveAdvance + livePrevBalance;
  const liveNetRemaining = liveGrandTotal - livePaidAmount;
  const previewNextAdvance = liveNetRemaining < 0 ? Math.abs(liveNetRemaining) : 0;
  const previewNextBalance = liveNetRemaining > 0 ? liveNetRemaining : 0;

  const milkInvoiceData: InvoiceData | null = useMemo(() => {
    if (!selectedCustomer || lineItems.length === 0) return null;
    const invNo =
      savedInvoice?.invoice_number ||
      `INV-MILK-${invoiceYear}-${String(invoiceMonth).padStart(2, "0")}-${selectedCustomer.id.slice(0, 6).toUpperCase()}`;

    return {
      invoice_number: invNo,
      customer: selectedCustomer,
      month: invoiceMonth,
      year: invoiceYear,
      line_items: lineItems,
      subtotal: baseSubtotal,
      advance_deduction: liveAdvance,
      previous_balance: livePrevBalance,
      grand_total: liveGrandTotal,
      paid_amount: livePaidAmount,
      paid_date: paidDate,
      status: savedInvoice?.status,
    };
  }, [
    selectedCustomer,
    lineItems,
    savedInvoice,
    invoiceYear,
    invoiceMonth,
    baseSubtotal,
    liveAdvance,
    livePrevBalance,
    liveGrandTotal,
    livePaidAmount,
    paidDate,
  ]);

  // Save Month Values Only OR Settle Payment + Carry Forward
  const handleSaveBilling = async (isSettlingPayment: boolean) => {
    if (!selectedCustomer) return;
    setSavingBilling(true);
    setBillingMessage(null);
    try {
      const result = await saveMonthlyInvoiceAndSettle({
        customerId: selectedCustomer.id,
        month: invoiceMonth,
        year: invoiceYear,
        invoiceType: "milk",
        totalAmount: baseSubtotal,
        advanceDeducted: liveAdvance,
        previousBalance: livePrevBalance,
        paidAmount: isSettlingPayment ? livePaidAmount : (savedInvoice?.paid_amount || 0),
        paidDate: isSettlingPayment ? paidDate : savedInvoice?.paid_date || null,
        notes: isSettlingPayment
          ? composePartnerNotes(collectedBy, paymentNotes)
          : paymentNotes.trim() || null,
        isSettlingPayment,
        updateCustomerCarryForward: isSettlingPayment && autoUpdateCarryForward,
      });

      setSavedInvoice(result.invoice);

      if (isSettlingPayment && autoUpdateCarryForward) {
        const updatedList = await refreshCustomers();
        await loadMonthSummaries(updatedList);
        setBillingMessage({
          type: "success",
          text:
            result.nextAdvance > 0
              ? `Saved! Excess ${formatCurrency(result.nextAdvance)} added to next month's Advance.`
              : result.nextBalance > 0
              ? `Saved! Remaining ${formatCurrency(result.nextBalance)} added to next month's Previous Balance.`
              : `Settled! ${getMonthName(invoiceMonth)} bill fully cleared (Advance: ₹0, Balance: ₹0).`,
        });
      } else {
        await loadMonthSummaries(milkCustomers);
        setBillingMessage({
          type: "success",
          text: `Saved ${getMonthName(invoiceMonth)} ${invoiceYear} values (Advance: ${formatCurrency(liveAdvance)}, Prev. Bal: ${formatCurrency(livePrevBalance)}).`,
        });
      }
    } catch (err) {
      console.error("Failed to save invoice/payment:", err);
      setBillingMessage({
        type: "error",
        text: "Failed to save. Please try again.",
      });
    } finally {
      setSavingBilling(false);
    }
  };

  // Selected Manure Sale details
  const selectedSale = manureSales.find(s => s.id === selectedManureSaleId);
  const manureInvoiceData: ManureInvoiceData | null = selectedSale
    ? {
        invoice_number: `MNR-${selectedSale.date.replace(/-/g, "")}-${selectedSale.id.slice(0, 4).toUpperCase()}`,
        date: selectedSale.date,
        buyer_name: selectedSale.buyer_name || selectedSale.customer?.name || "Cash Customer",
        phone: selectedSale.customer?.phone || null,
        address: selectedSale.customer?.address || null,
        product_type: selectedSale.product_type,
        quantity: selectedSale.quantity,
        unit: selectedSale.unit,
        rate: selectedSale.rate,
        amount: selectedSale.amount,
        notes: selectedSale.notes || null,
      }
    : null;

  const deliveredItems = milkInvoiceData?.line_items.filter(i => i.status === "delivered") || [];
  const totalGlasses = deliveredItems.reduce((s, i) => s + i.glasses, 0);
  const deliveredDays = deliveredItems.length;
  const skipDays = (milkInvoiceData?.line_items.length || 0) - deliveredDays;

  const midPoint = milkInvoiceData ? Math.ceil(milkInvoiceData.line_items.length / 2) : 15;
  const col1 = milkInvoiceData?.line_items.slice(0, midPoint) || [];
  const col2 = milkInvoiceData?.line_items.slice(midPoint) || [];

  return (
    <div className="space-y-6">
      {/* Page Title & Tab Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-emerald-950/10 pb-4">
        <div>
          <h1 className="text-2xl font-black text-gray-900 tracking-tight flex items-center gap-2">
            <span>Invoice & Monthly Billing</span>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
              Auto Carry-Forward
            </span>
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Edit per-month Advance/Balance, record monthly payments, and download single-page A4 bills
          </p>
        </div>

        <div className="inline-flex p-1 bg-gray-100 rounded-xl border border-gray-200">
          <button
            onClick={() => setActiveTab("milk")}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
              activeTab === "milk"
                ? "bg-white text-emerald-800 shadow-sm"
                : "text-gray-500 hover:text-gray-800"
            }`}
          >
            <Milk className="w-4 h-4 text-emerald-700" />
            <span>Milk Invoices (Monthly)</span>
          </button>
          <button
            onClick={() => setActiveTab("manure")}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
              activeTab === "manure"
                ? "bg-white text-emerald-800 shadow-sm"
                : "text-gray-500 hover:text-gray-800"
            }`}
          >
            <Leaf className="w-4 h-4 text-lime-700" />
            <span>Manure Invoices (Per Sale)</span>
          </button>
        </div>
      </div>

      {/* ================= TAB 1: MILK INVOICE ================= */}
      {activeTab === "milk" && (
        <div className="space-y-6">
          {/* Controls Bar */}
          <div className="bg-white rounded-2xl shadow-sm border border-emerald-950/10 p-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1.5 uppercase tracking-wide">
                  Select Milk Customer
                </label>
                <select
                  value={selectedCustomerId}
                  onChange={e => setSelectedCustomerId(e.target.value)}
                  className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-emerald-600 bg-white font-medium text-gray-800"
                >
                  {milkCustomers.length === 0 && <option value="">No customers found</option>}
                  {milkCustomers.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.phone ? `(${c.phone})` : ""} {!c.is_active ? "[Inactive]" : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1.5 uppercase tracking-wide">
                  Billing Month
                </label>
                <select
                  value={invoiceMonth}
                  onChange={e => setInvoiceMonth(Number(e.target.value))}
                  className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-emerald-600 bg-white font-medium text-gray-800"
                >
                  {Array.from({ length: 12 }, (_, i) => i + 1).map(m => (
                    <option key={m} value={m}>
                      {getMonthName(m)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1.5 uppercase tracking-wide">
                  Billing Year
                </label>
                <input
                  type="number"
                  value={invoiceYear}
                  onChange={e => setInvoiceYear(Number(e.target.value))}
                  min={2020}
                  max={2030}
                  className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-emerald-600 font-medium text-gray-800"
                />
              </div>
            </div>
          </div>

          {/* Manual Edit & Monthly Payment Settlement Card */}
          {!milkLoading && selectedCustomer && (
            <div className="bg-white rounded-2xl shadow-sm border-2 border-emerald-200 overflow-hidden">
              <div className="bg-emerald-50 border-b border-emerald-200 px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Edit3 className="w-4 h-4 text-emerald-700" />
                  <h3 className="text-sm font-black text-emerald-950">
                    Manual Edit & Monthly Payment ({getMonthName(invoiceMonth)} {invoiceYear})
                  </h3>
                </div>
                {savedInvoice ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-700 text-white">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {savedInvoice.status === "paid"
                      ? `Settled (Paid ₹${savedInvoice.paid_amount})`
                      : savedInvoice.paid_amount > 0
                      ? `Partial Paid (₹${savedInvoice.paid_amount})`
                      : "Saved Month Snapshot"}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800">
                    <AlertCircle className="w-3.5 h-3.5" />
                    Unsettled (Using Customer&apos;s Current Advance/Balance)
                  </span>
                )}
              </div>

              <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Left: Manual Advance & Previous Balance Edit */}
                <div className="lg:col-span-5 space-y-4 border-b lg:border-b-0 lg:border-r border-gray-100 pb-5 lg:pb-0 lg:pr-6">
                  <div>
                    <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">
                      1. Adjust This Month&apos;s Billing
                    </p>
                    <p className="text-[11px] text-gray-400">
                      Editing here updates the preview & PDF instantly. Save only this month without changing other months.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-emerald-900 mb-1">
                        Advance Deduction (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={advanceInput}
                        onChange={e => setAdvanceInput(e.target.value)}
                        placeholder="0"
                        className="w-full border border-emerald-300 rounded-xl px-3 py-2 text-sm font-bold text-emerald-900 focus:ring-2 focus:ring-emerald-600 bg-emerald-50/40"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">
                        Previous Balance (₹)
                      </label>
                      <input
                        type="number"
                        step="any"
                        value={prevBalanceInput}
                        onChange={e => setPrevBalanceInput(e.target.value)}
                        placeholder="0"
                        className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm font-bold text-gray-800 focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>
                  </div>

                  <div className="bg-gray-50 rounded-xl p-3 space-y-1 text-xs">
                    <div className="flex justify-between text-gray-600">
                      <span>Milk Subtotal:</span>
                      <span className="font-bold">{formatCurrency(baseSubtotal)}</span>
                    </div>
                    <div className="flex justify-between text-emerald-700">
                      <span>Less Advance:</span>
                      <span className="font-bold">- {formatCurrency(liveAdvance)}</span>
                    </div>
                    <div className="flex justify-between text-gray-600">
                      <span>Plus Previous Balance:</span>
                      <span className="font-bold">+ {formatCurrency(livePrevBalance)}</span>
                    </div>
                    <div className="flex justify-between pt-1.5 border-t border-gray-200 text-sm font-black text-emerald-950">
                      <span>{liveGrandTotal < 0 ? "Advance Credit Left:" : "Net Payable Due:"}</span>
                      <span>{formatCurrency(Math.abs(liveGrandTotal))}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={savingBilling}
                    onClick={() => handleSaveBilling(false)}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border-2 border-emerald-700 text-emerald-800 font-bold text-xs hover:bg-emerald-50 transition-colors disabled:opacity-50"
                  >
                    <Save className="w-4 h-4" />
                    <span>Save {getMonthName(invoiceMonth)} Values Only (Keep Snapshot)</span>
                  </button>
                </div>

                {/* Right: Record Monthly Payment & Auto Carry-Forward */}
                <div className="lg:col-span-7 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-0.5">
                        2. Record Customer Payment & Auto Carry-Forward
                      </p>
                      <p className="text-[11px] text-gray-400">
                        Excess paid goes to next month&apos;s Advance; shortfall goes to next month&apos;s Balance.
                      </p>
                    </div>
                    {liveGrandTotal > 0 && (
                      <button
                        type="button"
                        onClick={() => setPaidAmountInput(String(liveGrandTotal))}
                        className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 hover:bg-emerald-200 transition"
                      >
                        Fill Exact Due ({formatCurrency(liveGrandTotal)})
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">
                        Amount Paid (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={paidAmountInput}
                        onChange={e => setPaidAmountInput(e.target.value)}
                        placeholder="e.g. 840"
                        className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm font-black text-gray-900 focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>
                    <PartnerSelect
                      label="Collected By"
                      value={collectedBy}
                      onChange={setCollectedBy}
                    />
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">
                        Payment Date
                      </label>
                      <input
                        type="date"
                        value={paidDate}
                        onChange={e => setPaidDate(e.target.value)}
                        className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">
                        Payment Notes
                      </label>
                      <input
                        type="text"
                        value={paymentNotes}
                        onChange={e => setPaymentNotes(e.target.value)}
                        placeholder="e.g. GPay / Cash"
                        className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>
                  </div>

                  {/* Live Carry-Forward Result Box */}
                  <div
                    className={`rounded-xl p-3.5 border text-xs flex flex-wrap items-center justify-between gap-2 ${
                      previewNextAdvance > 0
                        ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                        : previewNextBalance > 0
                        ? "bg-amber-50 border-amber-200 text-amber-900"
                        : "bg-blue-50 border-blue-200 text-blue-900"
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold">
                      <ArrowRight className="w-4 h-4 flex-shrink-0" />
                      {previewNextAdvance > 0 ? (
                        <span>
                          Excess Paid! Next month Advance becomes <b>{formatCurrency(previewNextAdvance)}</b> (Balance: ₹0)
                        </span>
                      ) : previewNextBalance > 0 ? (
                        <span>
                          Balance Pending! Next month Previous Balance becomes <b>{formatCurrency(previewNextBalance)}</b> (Advance: ₹0)
                        </span>
                      ) : (
                        <span>
                          Exact Settlement! Next month Advance = <b>₹0</b>, Previous Balance = <b>₹0</b>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="flex items-center gap-2 text-xs text-gray-700 font-medium cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={autoUpdateCarryForward}
                        onChange={e => setAutoUpdateCarryForward(e.target.checked)}
                        className="w-4 h-4 rounded text-emerald-700 focus:ring-emerald-600"
                      />
                      <span>Auto-update Customer&apos;s Advance / Balance for next month</span>
                    </label>

                    <button
                      type="button"
                      disabled={savingBilling}
                      onClick={() => handleSaveBilling(true)}
                      className="inline-flex items-center gap-2 bg-gradient-to-r from-emerald-700 to-green-700 text-white px-5 py-2.5 rounded-xl text-xs font-bold hover:from-emerald-800 hover:to-green-800 shadow-md transition-all disabled:opacity-50"
                    >
                      <IndianRupee className="w-4 h-4" />
                      <span>{savingBilling ? "Saving..." : "Save Payment & Settle Month"}</span>
                    </button>
                  </div>

                  {billingMessage && (
                    <div
                      className={`p-3 rounded-xl text-xs font-semibold ${
                        billingMessage.type === "success"
                          ? "bg-emerald-100 text-emerald-900 border border-emerald-300"
                          : "bg-red-100 text-red-800 border border-red-300"
                      }`}
                    >
                      {billingMessage.text}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Loading Skeleton */}
          {milkLoading && (
            <div className="bg-white rounded-2xl shadow-sm border border-emerald-950/10 p-8 space-y-4">
              <div className="h-20 rounded-xl skeleton" />
              <div className="h-28 rounded-xl skeleton" />
              <div className="h-48 rounded-xl skeleton" />
            </div>
          )}

          {/* Model 1 On-Screen Invoice Preview */}
          {milkInvoiceData && !milkLoading && (
            <div className="bg-white rounded-2xl shadow-lg border border-emerald-950/10 overflow-hidden">
              {/* 1. Emerald Executive Header Banner */}
              <div className="bg-gradient-to-r from-emerald-900 via-emerald-800 to-green-950 text-white p-6 sm:p-7 flex flex-wrap items-center justify-between gap-5">
                <div className="flex items-center gap-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/logo.jpg"
                    alt="Farm Logo"
                    className="w-16 h-16 rounded-full border-2 border-emerald-300 object-cover shadow-md bg-white p-0.5"
                  />
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-300 bg-emerald-800/80 px-2 py-0.5 rounded border border-emerald-600/30">
                      Daily Fresh Farm Goat Milk
                    </span>
                    <h2 className="text-2xl font-black tracking-tight mt-1">
                      {FARM_NAME.toUpperCase()}
                    </h2>
                    <p className="text-xs text-emerald-100 font-medium">
                      {FARM_ADDRESS}
                    </p>
                    <p className="text-[11px] text-emerald-200/90 font-mono mt-0.5">
                      Mob: {FARM_PHONE1} / {FARM_PHONE2}
                    </p>
                  </div>
                </div>

                <div className="flex flex-col items-end gap-2">
                  <div className="bg-white text-emerald-950 px-3 py-1 rounded-lg text-xs font-black uppercase tracking-wider shadow">
                    MILK INVOICE
                  </div>
                  <p className="text-xs font-mono font-bold text-emerald-200">
                    #{milkInvoiceData.invoice_number}
                  </p>
                  <p className="text-xs text-emerald-100">
                    Billing Period: <span className="font-bold">{getMonthName(invoiceMonth)} {invoiceYear}</span>
                  </p>
                  <div className="mt-1">
                    <PDFDownloadButton invoiceData={milkInvoiceData} />
                  </div>
                </div>
              </div>

              {/* 2. Customer Info & 4 Quick Stats */}
              <div className="p-6 border-b border-gray-100 bg-emerald-50/30 grid grid-cols-1 md:grid-cols-12 gap-4">
                {/* Customer Details Box */}
                <div className="md:col-span-6 bg-white border border-emerald-200 rounded-xl p-4 flex flex-col justify-between shadow-sm">
                  <div>
                    <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider">
                      Billed To (Customer Details):
                    </span>
                    <h3 className="text-lg font-black text-gray-900 mt-1">
                      {milkInvoiceData.customer.name}
                    </h3>
                    {milkInvoiceData.customer.address && (
                      <p className="text-xs text-gray-600 mt-0.5">
                        {milkInvoiceData.customer.address}
                      </p>
                    )}
                    {milkInvoiceData.customer.phone && (
                      <p className="text-xs text-gray-700 font-mono mt-0.5">
                        Mob: {milkInvoiceData.customer.phone}
                      </p>
                    )}
                  </div>
                  <div className="mt-3 pt-2.5 border-t border-emerald-100 flex items-center justify-between text-xs text-emerald-900 font-semibold">
                    <span>Rate: ₹{milkInvoiceData.customer.milk_rate} / glass (200ml)</span>
                    <span className="text-emerald-700">Daily Morning Supply</span>
                  </div>
                </div>

                {/* 4 Stats Grid */}
                <div className="md:col-span-6 grid grid-cols-2 gap-3">
                  <div className="bg-white border border-gray-200 rounded-xl p-3 text-center flex flex-col justify-center shadow-sm">
                    <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Period</span>
                    <span className="text-lg font-black text-gray-800 mt-0.5">{milkInvoiceData.line_items.length} Days</span>
                    <span className="text-[11px] text-gray-500 font-medium">{getMonthName(invoiceMonth)} {invoiceYear}</span>
                  </div>
                  <div className="bg-white border border-gray-200 rounded-xl p-3 text-center flex flex-col justify-center shadow-sm">
                    <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Delivered</span>
                    <span className="text-lg font-black text-emerald-700 mt-0.5">{deliveredDays} Days</span>
                    <span className="text-[11px] text-amber-600 font-medium">{skipDays} Skips / Off</span>
                  </div>
                  <div className="bg-white border border-gray-200 rounded-xl p-3 text-center flex flex-col justify-center shadow-sm">
                    <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Total Volume</span>
                    <span className="text-lg font-black text-gray-800 mt-0.5">{totalGlasses} Glasses</span>
                    <span className="text-[11px] text-gray-500 font-medium">{(totalGlasses * 0.2).toFixed(1)} Litres</span>
                  </div>
                  <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-3 text-center flex flex-col justify-center shadow-sm">
                    <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider">
                      {milkInvoiceData.grand_total < 0 ? "Advance Credit" : "Amount Due"}
                    </span>
                    <span className="text-xl font-black text-emerald-900 mt-0.5">
                      {formatCurrency(Math.abs(milkInvoiceData.grand_total))}
                    </span>
                    <span className="text-[10px] font-bold text-emerald-700 uppercase">
                      {milkInvoiceData.grand_total < 0
                        ? "Credit Remaining"
                        : livePaidAmount > 0
                        ? `Paid: ${formatCurrency(livePaidAmount)}`
                        : "Payable Now"}
                    </span>
                  </div>
                </div>
              </div>

              {/* 3. Dual-Column Daily Delivery Ledger */}
              <div className="p-6">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-bold text-emerald-950 uppercase tracking-wider">
                    Daily Milk Delivery Ledger (Days 1–15 & 16–{milkInvoiceData.line_items.length})
                  </h3>
                  <span className="text-[11px] text-gray-500">
                    Standard Measure: 1 Glass = 200ml (₹{milkInvoiceData.customer.milk_rate})
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Column 1 */}
                  <div className="border border-gray-200 rounded-xl overflow-hidden shadow-sm">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-emerald-800 text-white font-bold text-[10px] uppercase">
                        <tr>
                          <th className="py-2 px-3">Date</th>
                          <th className="py-2 px-2 text-center">Glasses</th>
                          <th className="py-2 px-2 text-right">Rate</th>
                          <th className="py-2 px-3 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 text-[11px]">
                        {col1.map(item => (
                          <tr
                            key={item.date}
                            className={item.status === "delivered" ? "hover:bg-emerald-50/40" : "bg-amber-50/50 text-amber-800"}
                          >
                            <td className="py-1.5 px-3 font-medium text-gray-800">{item.display_date}</td>
                            <td className="py-1.5 px-2 text-center">
                              {item.status === "delivered" ? (
                                <span className="font-bold text-emerald-700">{item.glasses} gls</span>
                              ) : (
                                <span className="text-[10px] italic text-amber-600">Skip</span>
                              )}
                            </td>
                            <td className="py-1.5 px-2 text-right text-gray-400">
                              {item.status === "delivered" ? item.rate : "—"}
                            </td>
                            <td className="py-1.5 px-3 text-right font-bold text-gray-900">
                              {item.status === "delivered" ? formatCurrency(item.amount) : "₹0"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Column 2 */}
                  <div className="border border-gray-200 rounded-xl overflow-hidden shadow-sm">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-emerald-800 text-white font-bold text-[10px] uppercase">
                        <tr>
                          <th className="py-2 px-3">Date</th>
                          <th className="py-2 px-2 text-center">Glasses</th>
                          <th className="py-2 px-2 text-right">Rate</th>
                          <th className="py-2 px-3 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 text-[11px]">
                        {col2.map(item => (
                          <tr
                            key={item.date}
                            className={item.status === "delivered" ? "hover:bg-emerald-50/40" : "bg-amber-50/50 text-amber-800"}
                          >
                            <td className="py-1.5 px-3 font-medium text-gray-800">{item.display_date}</td>
                            <td className="py-1.5 px-2 text-center">
                              {item.status === "delivered" ? (
                                <span className="font-bold text-emerald-700">{item.glasses} gls</span>
                              ) : (
                                <span className="text-[10px] italic text-amber-600">Skip</span>
                              )}
                            </td>
                            <td className="py-1.5 px-2 text-right text-gray-400">
                              {item.status === "delivered" ? item.rate : "—"}
                            </td>
                            <td className="py-1.5 px-3 text-right font-bold text-gray-900">
                              {item.status === "delivered" ? formatCurrency(item.amount) : "₹0"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* 4. Bottom Section: PhonePe QR & Totals */}
              <div className="p-6 border-t border-gray-100 bg-gray-50/50 grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
                <div className="md:col-span-6 bg-gradient-to-br from-emerald-50 to-green-100/70 border border-emerald-200 rounded-2xl p-4 flex items-center gap-4">
                  <div className="p-2 bg-white rounded-xl shadow-sm border border-emerald-300 flex-shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/qr-phonepe.jpg"
                      alt="PhonePe QR"
                      className="w-24 h-24 rounded-lg object-contain"
                    />
                  </div>
                  <div>
                    <span className="inline-block px-2.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-800 text-white">
                      Scan & Pay via UPI
                    </span>
                    <p className="text-sm font-mono font-bold text-emerald-950 mt-1.5">
                      {FARM_UPI}
                    </p>
                    <p className="text-xs text-gray-600 mt-0.5">
                      Payee: <b>JISHNU K JAYAN</b>
                    </p>
                    <p className="text-[11px] text-emerald-700 font-semibold mt-1">
                      GPay • PhonePe • Paytm • Any UPI
                    </p>
                  </div>
                </div>

                <div className="md:col-span-6 bg-white border border-gray-200 rounded-2xl p-5 shadow-sm space-y-2 text-sm">
                  <div className="flex justify-between text-gray-600">
                    <span>Milk Subtotal ({deliveredDays} days delivered):</span>
                    <span className="font-bold text-gray-800">{formatCurrency(milkInvoiceData.subtotal)}</span>
                  </div>
                  {milkInvoiceData.advance_deduction > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Advance Deduction:</span>
                      <span className="font-bold">- {formatCurrency(milkInvoiceData.advance_deduction)}</span>
                    </div>
                  )}
                  {milkInvoiceData.previous_balance !== 0 && (
                    <div className="flex justify-between text-amber-700">
                      <span>Previous Balance Due:</span>
                      <span className="font-bold">
                        {milkInvoiceData.previous_balance > 0 ? "+" : ""}
                        {formatCurrency(milkInvoiceData.previous_balance)}
                      </span>
                    </div>
                  )}
                  {livePaidAmount > 0 && (
                    <div className="flex justify-between text-blue-700">
                      <span>Amount Paid:</span>
                      <span className="font-bold">- {formatCurrency(livePaidAmount)}</span>
                    </div>
                  )}
                  <div className="pt-3 border-t border-gray-200 flex justify-between items-baseline">
                    <span className="text-xs font-black uppercase tracking-wider text-emerald-950">
                      {livePaidAmount > 0
                        ? liveNetRemaining < 0
                          ? "Next Month Advance:"
                          : liveNetRemaining > 0
                          ? "Balance Remaining:"
                          : "Bill Settled:"
                        : milkInvoiceData.grand_total < 0
                        ? "Advance Credit Left:"
                        : "Total Amount Due:"}
                    </span>
                    <span className="text-2xl font-black text-emerald-800">
                      {formatCurrency(
                        livePaidAmount > 0 ? Math.abs(liveNetRemaining) : Math.abs(milkInvoiceData.grand_total)
                      )}
                    </span>
                  </div>
                </div>
              </div>

              {/* Bottom Download Bar */}
              <div className="p-4 bg-emerald-900 text-white flex flex-wrap items-center justify-between gap-4">
                <p className="text-xs text-emerald-200">
                  Ready to print or send via WhatsApp to customer
                </p>
                <PDFDownloadButton invoiceData={milkInvoiceData} />
              </div>
            </div>
          )}

          {/* All Customers Monthly Billing Summary Table */}
          <div className="bg-white rounded-2xl shadow-sm border border-emerald-950/10 overflow-hidden">
            <div className="p-5 border-b border-gray-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-700" />
                <h3 className="text-sm font-black text-gray-800">
                  All Milk Customers — {getMonthName(invoiceMonth)} {invoiceYear} Summary
                </h3>
              </div>
              <span className="text-xs text-gray-400">Click any row to edit or settle</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-gray-50 border-b border-gray-100 text-gray-600 uppercase">
                  <tr>
                    <th className="text-left px-4 py-3 font-bold">Customer</th>
                    <th className="text-right px-3 py-3 font-bold">Milk Subtotal</th>
                    <th className="text-right px-3 py-3 font-bold">Advance</th>
                    <th className="text-right px-3 py-3 font-bold">Prev. Bal</th>
                    <th className="text-right px-3 py-3 font-bold">Net Due</th>
                    <th className="text-right px-3 py-3 font-bold">Paid</th>
                    <th className="text-center px-3 py-3 font-bold">Status</th>
                    <th className="text-center px-4 py-3 font-bold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {loadingSummaries ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-6 text-center text-gray-400">
                        Loading customer summaries...
                      </td>
                    </tr>
                  ) : monthSummaries.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-6 text-center text-gray-400">
                        No milk customers found
                      </td>
                    </tr>
                  ) : (
                    monthSummaries.map(row => {
                      const isSelected = row.customer.id === selectedCustomerId;
                      return (
                        <tr
                          key={row.customer.id}
                          className={`hover:bg-emerald-50/40 ${isSelected ? "bg-emerald-50/60" : ""}`}
                        >
                          <td className="px-4 py-3 font-bold text-gray-900">
                            {row.customer.name}
                            <span className="block text-[10px] font-normal text-gray-400">
                              {row.deliveredDays} days delivered
                            </span>
                          </td>
                          <td className="px-3 py-3 text-right font-medium text-gray-700">
                            {formatCurrency(row.subtotal)}
                          </td>
                          <td className="px-3 py-3 text-right text-emerald-700 font-semibold">
                            {row.advance > 0 ? `-${formatCurrency(row.advance)}` : "—"}
                          </td>
                          <td className="px-3 py-3 text-right text-amber-700 font-semibold">
                            {row.prevBalance !== 0 ? formatCurrency(row.prevBalance) : "—"}
                          </td>
                          <td className="px-3 py-3 text-right font-black text-gray-900">
                            {row.grandTotal < 0
                              ? `${formatCurrency(Math.abs(row.grandTotal))} Cr`
                              : formatCurrency(row.grandTotal)}
                          </td>
                          <td className="px-3 py-3 text-right font-bold text-blue-700">
                            {row.paidAmount > 0 ? formatCurrency(row.paidAmount) : "—"}
                          </td>
                          <td className="px-3 py-3 text-center">
                            {row.savedInvoice?.status === "paid" ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                Settled
                              </span>
                            ) : row.paidAmount > 0 ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800">
                                Partial
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                                Unsettled
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedCustomerId(row.customer.id);
                                window.scrollTo({ top: 0, behavior: "smooth" });
                              }}
                              className="px-3 py-1 rounded-lg bg-emerald-700 text-white font-bold text-[11px] hover:bg-emerald-800"
                            >
                              {isSelected ? "Editing" : "Select"}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 2: MANURE INVOICE ================= */}
      {activeTab === "manure" && (
        <div className="space-y-6">
          {/* Manure Sales Selector */}
          <div className="bg-white rounded-2xl shadow-sm border border-emerald-950/10 p-5">
            <h3 className="text-xs font-bold text-gray-600 mb-3 uppercase tracking-wide">
              Select Manure Sale Record for Invoice
            </h3>
            {manureLoading ? (
              <div className="h-10 rounded skeleton" />
            ) : manureSales.length === 0 ? (
              <p className="text-sm text-gray-400 py-4 text-center">
                No manure sales recorded yet. Record sales under the &quot;Manure Sales&quot; section.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">Select Sale</label>
                  <select
                    value={selectedManureSaleId}
                    onChange={e => setSelectedManureSaleId(e.target.value)}
                    className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-emerald-600 bg-white font-medium text-gray-800"
                  >
                    {manureSales.map(sale => (
                      <option key={sale.id} value={sale.id}>
                        {formatDate(sale.date)} — {sale.buyer_name || sale.customer?.name || "Cash Customer"} ({sale.quantity}{" "}
                        {sale.unit === "bag" ? "Bags" : "Kg"} {MANURE_TYPES[sale.product_type]?.label} - ₹
                        {sale.amount})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* Manure Bill Preview */}
          {manureInvoiceData && selectedSale && (
            <div className="bg-white rounded-2xl shadow-lg border border-emerald-950/10 overflow-hidden">
              <div className="p-6 bg-gradient-to-r from-emerald-900 to-green-950 text-white flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-300">
                    Official Manure Sale Bill (A4 Single Page)
                  </span>
                  <h2 className="text-xl font-black tracking-tight mt-0.5">
                    {manureInvoiceData.buyer_name}
                  </h2>
                  <p className="text-xs text-emerald-200/80 mt-1">
                    Invoice #{manureInvoiceData.invoice_number} • Sale Date: {formatDate(manureInvoiceData.date)}
                  </p>
                </div>
                <ManurePDFDownloadButton invoiceData={manureInvoiceData} />
              </div>

              {/* Items Card */}
              <div className="p-6 space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-4 bg-emerald-50/50 rounded-xl border border-emerald-100">
                    <p className="text-xs font-bold text-gray-400 uppercase">Product</p>
                    <p className="text-base font-bold text-gray-800 mt-1">
                      {MANURE_TYPES[selectedSale.product_type]?.label || selectedSale.product_type}
                    </p>
                    <p className="text-xs text-gray-500 mt-0.5">
                      {MANURE_TYPES[selectedSale.product_type]?.unit}
                    </p>
                  </div>
                  <div className="p-4 bg-emerald-50/50 rounded-xl border border-emerald-100">
                    <p className="text-xs font-bold text-gray-400 uppercase">Quantity & Rate</p>
                    <p className="text-base font-bold text-gray-800 mt-1">
                      {selectedSale.quantity} {selectedSale.unit === "bag" ? "Bags (50kg)" : "Kg"}
                    </p>
                    <p className="text-xs text-gray-500 mt-0.5">
                      ₹{selectedSale.rate} per {selectedSale.unit}
                    </p>
                  </div>
                  <div className="p-4 bg-emerald-50/50 rounded-xl border border-emerald-100">
                    <p className="text-xs font-bold text-gray-400 uppercase">Total Amount</p>
                    <p className="text-xl font-black text-emerald-800 mt-1">
                      {formatCurrency(selectedSale.amount)}
                    </p>
                    <span className="inline-block mt-1 text-[10px] font-bold uppercase text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                      Paid via Cash / UPI
                    </span>
                  </div>
                </div>

                {selectedSale.notes && (
                  <div className="p-3 bg-gray-50 rounded-xl border border-gray-100 text-xs text-gray-600">
                    <span className="font-semibold text-gray-700">Notes: </span>
                    {selectedSale.notes}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
