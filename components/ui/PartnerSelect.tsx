"use client";

import { FARM_PARTNERS } from "@/lib/constants";

export function PartnerSelect({
  label = "Handled By (Partner)",
  value,
  onChange,
  allowUnassigned = true,
  className = "",
}: {
  label?: string;
  value: string;
  onChange: (val: string) => void;
  allowUnassigned?: boolean;
  className?: string;
}) {
  return (
    <div className={className}>
      {label && (
        <label className="block text-xs font-bold text-gray-700 mb-1">
          {label}
        </label>
      )}
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white font-medium text-gray-800 focus:ring-2 focus:ring-emerald-600"
      >
        {allowUnassigned && <option value="">Not Assigned / General</option>}
        {FARM_PARTNERS.map(p => (
          <option key={p} value={p}>
            {p}
          </option>
        ))}
      </select>
    </div>
  );
}

const PARTNER_BADGE_COLORS: Record<string, string> = {
  Jishnu: "bg-emerald-100 text-emerald-800 border-emerald-200",
  Amal: "bg-blue-100 text-blue-800 border-blue-200",
  Sudhev: "bg-purple-100 text-purple-800 border-purple-200",
};

export function PartnerBadge({ partner }: { partner: string | null | undefined }) {
  if (!partner) {
    return (
      <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-medium bg-gray-100 text-gray-500 border border-gray-200">
        Unassigned
      </span>
    );
  }
  const cls = PARTNER_BADGE_COLORS[partner] || "bg-teal-100 text-teal-800 border-teal-200";
  return (
    <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${cls}`}>
      {partner}
    </span>
  );
}
