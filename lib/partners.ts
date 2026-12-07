import { FARM_PARTNERS, STUD_MATING_PREFIX } from './constants';

/** Normalize partner name to canonical spelling if matched */
export function normalizePartner(name: string | null | undefined): string | null {
  if (!name) return null;
  const trimmed = name.trim();
  if (!trimmed) return null;
  const found = FARM_PARTNERS.find(p => p.toLowerCase() === trimmed.toLowerCase());
  return found || trimmed;
}

/** Parse `[By: Partner]` prefix from general notes (manure, invoices, mating) */
export function parsePartnerNotes(notes: string | null | undefined): {
  partner: string | null;
  cleanNotes: string;
} {
  if (!notes) return { partner: null, cleanNotes: '' };
  const match = notes.match(/^\[By:\s*([^\]]+)\]\s*([\s\S]*)$/);
  if (!match) return { partner: null, cleanNotes: notes };
  return {
    partner: normalizePartner(match[1]),
    cleanNotes: (match[2] || '').trim(),
  };
}

/** Compose `[By: Partner]` prefix with notes */
export function composePartnerNotes(
  partner: string | null | undefined,
  cleanNotes: string | null | undefined
): string | null {
  const p = normalizePartner(partner);
  const rest = (cleanNotes || '').trim();
  if (!p) return rest || null;
  return rest ? `[By: ${p}] ${rest}` : `[By: ${p}]`;
}

/** Parse partner from `expenses.receipt_url` (stored as `partner:Name`) */
export function parseExpensePartner(receiptUrl: string | null | undefined): string | null {
  if (!receiptUrl) return null;
  if (receiptUrl.startsWith('partner:')) {
    return normalizePartner(receiptUrl.slice('partner:'.length));
  }
  return null;
}

/** Encode partner into `expenses.receipt_url` */
export function encodeExpensePartner(partner: string | null | undefined): string | null {
  const p = normalizePartner(partner);
  return p ? `partner:${p}` : null;
}

/** Parse buyer, phone, partner, and notes from `goats.notes` */
export function parseGoatSaleNotes(notes: string | null | undefined): {
  buyerName: string;
  buyerPhone: string;
  collectedBy: string | null;
  cleanNotes: string;
} {
  if (!notes) return { buyerName: '', buyerPhone: '', collectedBy: null, cleanNotes: '' };

  // Pattern 1: [Buyer: ... | Ph: ... | By: ...] rest
  const bracketMatch = notes.match(/^\[([^\]]+)\]\s*([\s\S]*)$/);
  if (bracketMatch) {
    const inside = bracketMatch[1];
    const rest = (bracketMatch[2] || '').trim();
    const parts = inside.split('|').map(s => s.trim());
    let buyerName = '';
    let buyerPhone = '';
    let collectedBy: string | null = null;
    let matchedTag = false;

    for (const part of parts) {
      if (part.startsWith('Buyer:')) {
        buyerName = part.slice('Buyer:'.length).trim();
        matchedTag = true;
      } else if (part.startsWith('Ph:')) {
        buyerPhone = part.slice('Ph:'.length).trim();
        matchedTag = true;
      } else if (part.startsWith('By:')) {
        collectedBy = normalizePartner(part.slice('By:'.length).trim());
        matchedTag = true;
      }
    }

    if (matchedTag) {
      return { buyerName, buyerPhone, collectedBy, cleanNotes: rest };
    }
  }

  return { buyerName: '', buyerPhone: '', collectedBy: null, cleanNotes: notes };
}

/** Compose structured `goats.notes` with optional Buyer, Phone, and Partner */
export function composeGoatSaleNotes(params: {
  buyerName?: string | null;
  buyerPhone?: string | null;
  collectedBy?: string | null;
  cleanNotes?: string | null;
}): string | null {
  const bName = (params.buyerName || '').trim();
  const bPhone = (params.buyerPhone || '').trim();
  const partner = normalizePartner(params.collectedBy);
  const rest = (params.cleanNotes || '').trim();

  const segments: string[] = [];
  if (bName) segments.push(`Buyer: ${bName}`);
  else if (bPhone) segments.push('Buyer: Walk-in');
  if (bPhone) segments.push(`Ph: ${bPhone}`);
  if (partner) segments.push(`By: ${partner}`);

  if (segments.length === 0) return rest || null;
  const tag = `[${segments.join(' | ')}]`;
  return rest ? `${tag} ${rest}` : tag;
}

/** Check if a goat_events row is a Stud Mating record */
export function isStudMatingEvent(description: string | null | undefined): boolean {
  return (description || '').startsWith(STUD_MATING_PREFIX);
}

/** Parse female goat details from `[STUD_MATING] ...` description */
export function parseStudMatingDescription(description: string | null | undefined): string {
  if (!description) return '';
  if (description.startsWith(STUD_MATING_PREFIX)) {
    return description.slice(STUD_MATING_PREFIX.length).trim();
  }
  return description;
}

/** Parse client name & phone from `goat_events.vet_name` */
export function parseStudClient(vetName: string | null | undefined): {
  clientName: string;
  clientPhone: string;
} {
  if (!vetName) return { clientName: '', clientPhone: '' };
  const parts = vetName.split('|').map(s => s.trim());
  return {
    clientName: parts[0] || '',
    clientPhone: parts[1] || '',
  };
}
