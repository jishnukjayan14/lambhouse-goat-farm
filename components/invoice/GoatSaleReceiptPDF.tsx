"use client";

import { Document, Page, Text, View, Image, StyleSheet, PDFDownloadLink } from "@react-pdf/renderer";
import type { GoatSaleInvoiceData } from "@/lib/types";
import { FARM_NAME, FARM_ADDRESS, FARM_PHONE1, FARM_PHONE2, FARM_PHONE3, FARM_UPI, GOAT_BREEDS } from "@/lib/constants";
import { Download } from "lucide-react";

const styles = StyleSheet.create({
  page: {
    fontFamily: "Helvetica",
    fontSize: 9,
    paddingTop: 28,
    paddingBottom: 28,
    paddingHorizontal: 32,
    backgroundColor: "#ffffff",
    color: "#1f2937",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: 14,
    borderBottomWidth: 2,
    borderBottomColor: "#065f46",
    marginBottom: 16,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  logo: {
    width: 54,
    height: 54,
    borderRadius: 27,
  },
  farmTitle: {
    fontSize: 15,
    fontFamily: "Helvetica-Bold",
    color: "#064e3b",
    letterSpacing: 0.5,
  },
  farmSubtitle: {
    fontSize: 8.5,
    color: "#4b5563",
    marginTop: 2,
  },
  farmContact: {
    fontSize: 8,
    color: "#047857",
    fontFamily: "Helvetica-Bold",
    marginTop: 2,
  },
  headerRight: {
    alignItems: "flex-end",
  },
  invoiceBadge: {
    backgroundColor: "#065f46",
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 4,
    marginBottom: 4,
  },
  invoiceBadgeText: {
    fontSize: 10,
    fontFamily: "Helvetica-Bold",
    color: "#ffffff",
    letterSpacing: 0.6,
  },
  invoiceMetaText: {
    fontSize: 8,
    color: "#6b7280",
    marginTop: 1,
  },
  billingRow: {
    flexDirection: "row",
    gap: 16,
    marginBottom: 18,
  },
  billingCard: {
    flex: 1,
    backgroundColor: "#f0fdf4",
    borderWidth: 1,
    borderColor: "#bbf7d0",
    borderRadius: 6,
    padding: 10,
  },
  billingTitle: {
    fontSize: 7.5,
    fontFamily: "Helvetica-Bold",
    color: "#047857",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  buyerName: {
    fontSize: 12,
    fontFamily: "Helvetica-Bold",
    color: "#064e3b",
    marginBottom: 2,
  },
  billingText: {
    fontSize: 8.5,
    color: "#4b5563",
  },
  tableContainer: {
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 6,
    overflow: "hidden",
    marginBottom: 18,
  },
  tableHeader: {
    flexDirection: "row",
    backgroundColor: "#065f46",
    paddingVertical: 7,
    paddingHorizontal: 10,
  },
  thDesc: { width: "44%", fontSize: 8.5, fontFamily: "Helvetica-Bold", color: "#ffffff" },
  thBreed: { width: "20%", fontSize: 8.5, fontFamily: "Helvetica-Bold", color: "#ffffff", textAlign: "center" },
  thSex: { width: "16%", fontSize: 8.5, fontFamily: "Helvetica-Bold", color: "#ffffff", textAlign: "center" },
  thTotal: { width: "20%", fontSize: 8.5, fontFamily: "Helvetica-Bold", color: "#ffffff", textAlign: "right" },
  tableRow: {
    flexDirection: "row",
    paddingVertical: 12,
    paddingHorizontal: 10,
    backgroundColor: "#ffffff",
    alignItems: "center",
  },
  tdDesc: { width: "44%", fontSize: 9.5, fontFamily: "Helvetica-Bold", color: "#111827" },
  subDesc: { fontSize: 8, color: "#6b7280", marginTop: 2 },
  tdBreed: { width: "20%", fontSize: 9, color: "#374151", textAlign: "center" },
  tdSex: { width: "16%", fontSize: 9, color: "#374151", textAlign: "center" },
  tdTotal: { width: "20%", fontSize: 10, fontFamily: "Helvetica-Bold", color: "#065f46", textAlign: "right" },
  notesCard: {
    backgroundColor: "#f9fafb",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 6,
    padding: 8,
    marginBottom: 18,
  },
  notesTitle: {
    fontSize: 7.5,
    fontFamily: "Helvetica-Bold",
    color: "#6b7280",
    marginBottom: 2,
  },
  notesText: {
    fontSize: 8.5,
    color: "#374151",
  },
  bottomSection: {
    flexDirection: "row",
    gap: 16,
    marginTop: 8,
    paddingTop: 12,
    borderTopWidth: 1.5,
    borderTopColor: "#e5e7eb",
  },
  paymentCard: {
    flex: 1.15,
    flexDirection: "row",
    backgroundColor: "#fafaf9",
    borderWidth: 1,
    borderColor: "#e7e5e4",
    borderRadius: 6,
    padding: 10,
    alignItems: "center",
    gap: 10,
  },
  qrCode: {
    width: 78,
    height: 78,
    borderRadius: 4,
  },
  paymentInfo: {
    flex: 1,
  },
  paymentTitle: {
    fontSize: 8.5,
    fontFamily: "Helvetica-Bold",
    color: "#1c1917",
    marginBottom: 3,
  },
  upiTag: {
    fontSize: 7.5,
    color: "#78716c",
  },
  upiId: {
    fontSize: 9.5,
    fontFamily: "Helvetica-Bold",
    color: "#047857",
    marginBottom: 3,
  },
  payeeName: {
    fontSize: 8,
    color: "#44403c",
  },
  supportText: {
    fontSize: 7,
    color: "#a8a29e",
    marginTop: 3,
  },
  totalsCard: {
    flex: 0.85,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 6,
    padding: 10,
    justifyContent: "space-between",
  },
  totalsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  totalsLabel: {
    fontSize: 8.5,
    color: "#6b7280",
  },
  totalsValue: {
    fontSize: 9,
    fontFamily: "Helvetica-Bold",
    color: "#1f2937",
  },
  grandTotalContainer: {
    backgroundColor: "#065f46",
    borderRadius: 4,
    paddingVertical: 8,
    paddingHorizontal: 10,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 6,
  },
  grandTotalLabel: {
    fontSize: 9.5,
    fontFamily: "Helvetica-Bold",
    color: "#ffffff",
  },
  grandTotalValue: {
    fontSize: 12,
    fontFamily: "Helvetica-Bold",
    color: "#ffffff",
  },
  footerText: {
    marginTop: 22,
    textAlign: "center",
    fontSize: 7.5,
    color: "#9ca3af",
  },
});

function formatRs(amount: number): string {
  return "Rs " + amount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function GoatSaleReceiptPDFDocument({ invoiceData }: { invoiceData: GoatSaleInvoiceData }) {
  const { invoice_number, sale_date, goat_name, tag_number, breed, sex, buyer_name, buyer_phone, sold_price, notes } = invoiceData;
  const breedLabel = GOAT_BREEDS[breed]?.label || breed;

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        {/* Header */}
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            {/* eslint-disable-next-line jsx-a11y/alt-text */}
            <Image src="/logo.jpg" style={styles.logo} />
            <View>
              <Text style={styles.farmTitle}>{FARM_NAME.toUpperCase()}</Text>
              <Text style={styles.farmSubtitle}>{FARM_ADDRESS}</Text>
              <Text style={styles.farmContact}>Ph: {FARM_PHONE1}, {FARM_PHONE2}, {FARM_PHONE3}</Text>
            </View>
          </View>
          <View style={styles.headerRight}>
            <View style={styles.invoiceBadge}>
              <Text style={styles.invoiceBadgeText}>GOAT SALE RECEIPT</Text>
            </View>
            <Text style={styles.invoiceMetaText}>Receipt: #{invoice_number}</Text>
            <Text style={styles.invoiceMetaText}>Date: {sale_date}</Text>
          </View>
        </View>

        {/* Buyer & Sale Particulars */}
        <View style={styles.billingRow}>
          <View style={styles.billingCard}>
            <Text style={styles.billingTitle}>Sold To (Buyer Details)</Text>
            <Text style={styles.buyerName}>{buyer_name || "Cash / Walk-in Buyer"}</Text>
            {buyer_phone && <Text style={styles.billingText}>Phone: {buyer_phone}</Text>}
          </View>
          <View style={styles.billingCard}>
            <Text style={styles.billingTitle}>Sale Particulars</Text>
            <Text style={[styles.buyerName, { fontSize: 10.5 }]}>Receipt #{invoice_number}</Text>
            <Text style={styles.billingText}>Sale Date: {sale_date}</Text>
            <Text style={styles.billingText}>Livestock Sale • Healthy Farm Stock</Text>
          </View>
        </View>

        {/* Goat Details Table */}
        <View style={styles.tableContainer}>
          <View style={styles.tableHeader}>
            <Text style={styles.thDesc}>Goat Particulars</Text>
            <Text style={styles.thBreed}>Breed</Text>
            <Text style={styles.thSex}>Sex</Text>
            <Text style={styles.thTotal}>Sale Price</Text>
          </View>
          <View style={styles.tableRow}>
            <View style={{ width: "44%" }}>
              <Text style={[styles.tdDesc, { width: "100%" }]}>{goat_name}</Text>
              <Text style={styles.subDesc}>
                {tag_number ? `Tag No: ${tag_number}` : "Farm Raised Goat"}
              </Text>
            </View>
            <Text style={styles.tdBreed}>{breedLabel}</Text>
            <Text style={styles.tdSex}>{sex === "male" ? "Male" : "Female"}</Text>
            <Text style={styles.tdTotal}>{formatRs(sold_price)}</Text>
          </View>
        </View>

        {/* Notes */}
        {notes && (
          <View style={styles.notesCard}>
            <Text style={styles.notesTitle}>Remarks / Notes:</Text>
            <Text style={styles.notesText}>{notes}</Text>
          </View>
        )}

        {/* Payment & Totals */}
        <View style={styles.bottomSection}>
          <View style={styles.paymentCard}>
            {/* eslint-disable-next-line jsx-a11y/alt-text */}
            <Image src="/qr-phonepe.jpg" style={styles.qrCode} />
            <View style={styles.paymentInfo}>
              <Text style={styles.paymentTitle}>PAY VIA UPI / PHONEPE</Text>
              <Text style={styles.upiTag}>UPI ID:</Text>
              <Text style={styles.upiId}>{FARM_UPI}</Text>
              <Text style={styles.payeeName}>Payee: JISHNU K JAYAN</Text>
              <Text style={styles.supportText}>Scan QR code using GPay, PhonePe, Paytm, or any UPI App</Text>
            </View>
          </View>

          <View style={styles.totalsCard}>
            <View style={styles.totalsRow}>
              <Text style={styles.totalsLabel}>Quantity:</Text>
              <Text style={styles.totalsValue}>1 Goat ({breedLabel})</Text>
            </View>
            <View style={styles.totalsRow}>
              <Text style={styles.totalsLabel}>Subtotal:</Text>
              <Text style={styles.totalsValue}>{formatRs(sold_price)}</Text>
            </View>
            <View style={styles.grandTotalContainer}>
              <Text style={styles.grandTotalLabel}>TOTAL SALE AMOUNT:</Text>
              <Text style={styles.grandTotalValue}>{formatRs(sold_price)}</Text>
            </View>
          </View>
        </View>

        <Text style={styles.footerText}>
          Thank you for purchasing from The Lamb House Goat Farm, Mananthavady! • Computer Generated Receipt
        </Text>
      </Page>
    </Document>
  );
}

export function GoatSalePDFDownloadButton({ invoiceData }: { invoiceData: GoatSaleInvoiceData }) {
  const key = `${invoiceData.invoice_number}-${invoiceData.sold_price}-${invoiceData.sale_date}`;
  return (
    <PDFDownloadLink
      key={key}
      document={<GoatSaleReceiptPDFDocument invoiceData={invoiceData} />}
      fileName={`${invoiceData.invoice_number}.pdf`}
    >
      {({ loading }) => (
        <button
          className="inline-flex items-center gap-1.5 bg-gradient-to-r from-emerald-700 to-green-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold hover:from-emerald-800 hover:to-green-800 shadow-sm transition-all disabled:opacity-60"
          disabled={loading}
        >
          <Download className="w-3.5 h-3.5" />
          {loading ? "Generating..." : "Receipt"}
        </button>
      )}
    </PDFDownloadLink>
  );
}

export default GoatSaleReceiptPDFDocument;
