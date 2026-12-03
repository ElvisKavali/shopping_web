import { GoogleGenAI, Type } from '@google/genai';
import { extractSizeAndUnitFromName, normalizeText, normalizeUnit } from './db.ts';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured on the server. Please add it in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface ExtractedReceiptItem {
  raw_name: string;
  canonical_name: string;
  brand: string;
  category: string;
  size_value: number | null;
  unit: string;
  quantity: number;
  unit_price: number;
  discount: number;
  total_price: number;
  is_promotion: boolean;
  uncertainty_note: string;
}

export interface ExtractedReceiptData {
  store: string;
  store_type: string;
  date: string;
  time: string;
  receipt_number: string;
  currency: string;
  payment_method: string;
  subtotal: number;
  discount_total: number;
  tax_total: number;
  total: number;
  confidence_notes: string;
  items: ExtractedReceiptItem[];
}

export async function extractReceiptFromBuffer(
  fileBuffer: Buffer,
  mimeType: string
): Promise<ExtractedReceiptData> {
  const ai = getAiClient();
  const base64Data = fileBuffer.toString('base64');

  const promptText = `Analyze this shopping receipt image or PDF thoroughly and extract all structured financial and line-item data.
Rules:
- Identify the exact store/business name and categorize store_type (Supermarket, Grocery, Pharmacy, Hardware, Electronics, Retail).
- Extract purchase date in YYYY-MM-DD format (if missing or illegible, leave empty string and note it in confidence_notes).
- Extract time in HH:MM 24h format if shown.
- Extract receipt/invoice number if visible.
- Identify the ISO 4217 currency code (e.g., KES, USD, EUR, GBP, UGX, TZS, NGN, ZAR). Infer carefully from symbols (Ksh/KES, $, €, £) or store country.
- Extract payment method if shown (Cash, Card, M-Pesa, Mobile Money, Bank Transfer, etc.).
- For EVERY purchased line item:
  - raw_name: exact text printed on receipt.
  - canonical_name: clean human-readable product name including size/weight if present (e.g. "Sugar 2kg").
  - brand: brand name if printed/obvious, else "".
  - category: choose one of [Groceries, Food and beverages, Household products, Personal care, Electronics, Clothing, Pharmacy, Cleaning products, Other].
  - size_value: numeric package size/weight/volume (e.g. 2 for "2kg", 500 for "500ml"), or null if unspecified.
  - unit: normalized unit ("kg", "g", "l", "ml", "pcs", "pack", or "").
  - quantity: numeric quantity purchased (default 1).
  - unit_price: price per 1 unit BEFORE line discount if shown, or total_price / quantity.
  - discount: line-item discount amount (0 if none).
  - total_price: final line total paid for that item.
  - is_promotion: true if marked as promo/offer/discounted.
  - uncertainty_note: note if any number/name was blurry or inferred, else "".
- Extract subtotal, discount_total, tax_total (VAT/tax), and total paid.
- Never invent items not visible on the receipt.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType,
            data: base64Data,
          },
        },
        { text: promptText },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          store: { type: Type.STRING },
          store_type: { type: Type.STRING },
          date: { type: Type.STRING },
          time: { type: Type.STRING },
          receipt_number: { type: Type.STRING },
          currency: { type: Type.STRING },
          payment_method: { type: Type.STRING },
          subtotal: { type: Type.NUMBER },
          discount_total: { type: Type.NUMBER },
          tax_total: { type: Type.NUMBER },
          total: { type: Type.NUMBER },
          confidence_notes: { type: Type.STRING },
          items: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                raw_name: { type: Type.STRING },
                canonical_name: { type: Type.STRING },
                brand: { type: Type.STRING },
                category: { type: Type.STRING },
                size_value: { type: Type.NUMBER, nullable: true },
                unit: { type: Type.STRING },
                quantity: { type: Type.NUMBER },
                unit_price: { type: Type.NUMBER },
                discount: { type: Type.NUMBER },
                total_price: { type: Type.NUMBER },
                is_promotion: { type: Type.BOOLEAN },
                uncertainty_note: { type: Type.STRING },
              },
              required: ['raw_name', 'canonical_name', 'quantity', 'unit_price', 'total_price'],
            },
          },
        },
        required: ['store', 'currency', 'total', 'items'],
      },
    },
  });

  const text = (response.text ?? '{}').trim();
  const parsed = JSON.parse(text) as Partial<ExtractedReceiptData>;

  const items: ExtractedReceiptItem[] = (parsed.items ?? []).map((item) => {
    const fallbackSize = extractSizeAndUnitFromName(item.canonical_name || item.raw_name || '');
    const qty = Number(item.quantity) > 0 ? Number(item.quantity) : 1;
    const totalPrice = Number(item.total_price) || 0;
    const unitPrice = Number(item.unit_price) || (qty > 0 ? Number((totalPrice / qty).toFixed(2)) : 0);
    return {
      raw_name: String(item.raw_name || item.canonical_name || 'Unknown Item').trim(),
      canonical_name: String(item.canonical_name || item.raw_name || 'Unknown Item').trim(),
      brand: String(item.brand || '').trim(),
      category: String(item.category || 'Groceries').trim(),
      size_value: item.size_value !== undefined && item.size_value !== null ? Number(item.size_value) : fallbackSize.sizeValue,
      unit: normalizeUnit(item.unit || fallbackSize.unit),
      quantity: qty,
      unit_price: unitPrice,
      discount: Number(item.discount) || 0,
      total_price: totalPrice,
      is_promotion: Boolean(item.is_promotion),
      uncertainty_note: String(item.uncertainty_note || '').trim(),
    };
  });

  return {
    store: String(parsed.store || 'Unknown Store').trim(),
    store_type: String(parsed.store_type || 'Supermarket').trim(),
    date: String(parsed.date || '').trim(),
    time: String(parsed.time || '').trim(),
    receipt_number: String(parsed.receipt_number || '').trim(),
    currency: String(parsed.currency || 'KES').toUpperCase().trim(),
    payment_method: String(parsed.payment_method || '').trim(),
    subtotal: Number(parsed.subtotal) || 0,
    discount_total: Number(parsed.discount_total) || 0,
    tax_total: Number(parsed.tax_total) || 0,
    total: Number(parsed.total) || items.reduce((s, i) => s + i.total_price, 0),
    confidence_notes: String(parsed.confidence_notes || '').trim(),
    items,
  };
}

export interface CatalogProduct {
  id: number;
  name: string;
  normalized_name: string;
  brand: string;
  category_name: string;
  size_value: number | null;
  unit: string;
}

export interface ProductMatchResult {
  match_status: 'exact_match' | 'needs_confirmation' | 'new_product';
  matched_product_id: number | null;
  matched_product_name: string | null;
  confidence: number;
  reason: string;
}

function tokenJaccard(a: string, b: string): number {
  const setA = new Set(normalizeText(a).split(' ').filter(Boolean));
  const setB = new Set(normalizeText(b).split(' ').filter(Boolean));
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const t of setA) {
    if (setB.has(t)) intersection++;
  }
  return intersection / (setA.size + setB.size - intersection);
}

function areSpecsCompatible(
  item: { size_value: number | null; unit: string; brand: string },
  prod: CatalogProduct
): boolean {
  // Never merge when sizes or units conflict
  const itemUnit = normalizeUnit(item.unit);
  const prodUnit = normalizeUnit(prod.unit);
  if (itemUnit && prodUnit && itemUnit !== prodUnit) return false;
  if (
    item.size_value !== null &&
    prod.size_value !== null &&
    Math.abs(item.size_value - prod.size_value) > 0.001
  ) {
    return false;
  }
  // Never merge conflicting explicit brands
  const itemBrand = normalizeText(item.brand);
  const prodBrand = normalizeText(prod.brand);
  if (itemBrand && prodBrand && itemBrand !== prodBrand) return false;
  return true;
}

export async function matchScannedItemsWithCatalog(
  items: ExtractedReceiptItem[],
  catalog: CatalogProduct[]
): Promise<ProductMatchResult[]> {
  if (catalog.length === 0) {
    return items.map(() => ({
      match_status: 'new_product',
      matched_product_id: null,
      matched_product_name: null,
      confidence: 1,
      reason: 'No existing products in catalog yet.',
    }));
  }

  const results: ProductMatchResult[] = new Array(items.length);
  const ambiguousIndices: number[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const normItem = normalizeText(item.canonical_name || item.raw_name);

    const exact = catalog.find(
      (p) => p.normalized_name === normItem && areSpecsCompatible(item, p)
    );
    if (exact) {
      results[i] = {
        match_status: 'exact_match',
        matched_product_id: exact.id,
        matched_product_name: exact.name,
        confidence: 0.99,
        reason: 'Exact normalized name and package specification match.',
      };
      continue;
    }

    // Check compatible candidates by token similarity
    const candidates = catalog
      .filter((p) => areSpecsCompatible(item, p))
      .map((p) => ({
        product: p,
        score: tokenJaccard(item.canonical_name || item.raw_name, p.name),
      }))
      .filter((c) => c.score >= 0.35)
      .sort((a, b) => b.score - a.score);

    if (candidates.length > 0 && candidates[0].score >= 0.8) {
      results[i] = {
        match_status: 'needs_confirmation',
        matched_product_id: candidates[0].product.id,
        matched_product_name: candidates[0].product.name,
        confidence: Number(candidates[0].score.toFixed(2)),
        reason: `Close match with "${candidates[0].product.name}". Please confirm before merging.`,
      };
    } else if (candidates.length > 0) {
      ambiguousIndices.push(i);
    } else {
      results[i] = {
        match_status: 'new_product',
        matched_product_id: null,
        matched_product_name: null,
        confidence: 0.95,
        reason: 'No matching product with compatible size/unit/brand found.',
      };
    }
  }

  // Use Gemini AI-assisted matching for ambiguous items if API key is configured
  if (ambiguousIndices.length > 0 && process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY') {
    try {
      const ai = getAiClient();
      const ambiguousPayload = ambiguousIndices.map((idx) => ({
        index: idx,
        scanned_name: items[idx].canonical_name,
        raw_name: items[idx].raw_name,
        brand: items[idx].brand,
        size_value: items[idx].size_value,
        unit: items[idx].unit,
      }));
      const catalogSummary = catalog.slice(0, 120).map((p) => ({
        id: p.id,
        name: p.name,
        brand: p.brand,
        size_value: p.size_value,
        unit: p.unit,
      }));

      const resp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Match each scanned shopping item against the existing product catalog.
Strict rules:
- Recognize equivalent descriptions like "Sugar 2KG", "White Sugar 2kg", "Sugar 2 Kgs" as potentially the same product.
- NEVER match products whose package size, unit, or brand differ!
- If two products might be the same (e.g. generic vs slightly different phrasing of same size), return status "needs_confirmation" so the user can confirm.
- Only return "exact_match" if virtually certain they are the exact same product.
- Otherwise return "new_product".

Scanned items:
${JSON.stringify(ambiguousPayload)}

Existing catalog:
${JSON.stringify(catalogSummary)}`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                index: { type: Type.INTEGER },
                match_status: { type: Type.STRING },
                matched_product_id: { type: Type.INTEGER, nullable: true },
                confidence: { type: Type.NUMBER },
                reason: { type: Type.STRING },
              },
              required: ['index', 'match_status', 'confidence', 'reason'],
            },
          },
        },
      });

      const aiMatches = JSON.parse((resp.text ?? '[]').trim()) as Array<{
        index: number;
        match_status: string;
        matched_product_id: number | null;
        confidence: number;
        reason: string;
      }>;

      for (const m of aiMatches) {
        const idx = m.index;
        if (idx < 0 || idx >= items.length) continue;
        const matchedProd = catalog.find((p) => p.id === m.matched_product_id);
        if (matchedProd && areSpecsCompatible(items[idx], matchedProd)) {
          const status =
            m.match_status === 'exact_match' && m.confidence >= 0.9
              ? 'exact_match'
              : m.match_status === 'new_product'
                ? 'new_product'
                : 'needs_confirmation';
          results[idx] = {
            match_status: status,
            matched_product_id: status === 'new_product' ? null : matchedProd.id,
            matched_product_name: status === 'new_product' ? null : matchedProd.name,
            confidence: m.confidence,
            reason: m.reason,
          };
        } else {
          results[idx] = {
            match_status: 'new_product',
            matched_product_id: null,
            matched_product_name: null,
            confidence: 0.9,
            reason: 'Distinct product or differing specification.',
          };
        }
      }
    } catch {
      // Fall back to deterministic candidate scoring if AI matching fails
    }
  }

  for (const idx of ambiguousIndices) {
    if (!results[idx]) {
      const item = items[idx];
      const best = catalog
        .filter((p) => areSpecsCompatible(item, p))
        .map((p) => ({ p, s: tokenJaccard(item.canonical_name, p.name) }))
        .sort((a, b) => b.s - a.s)[0];
      if (best && best.s >= 0.45) {
        results[idx] = {
          match_status: 'needs_confirmation',
          matched_product_id: best.p.id,
          matched_product_name: best.p.name,
          confidence: Number(best.s.toFixed(2)),
          reason: `Possible match with "${best.p.name}". Confirm to link price history.`,
        };
      } else {
        results[idx] = {
          match_status: 'new_product',
          matched_product_id: null,
          matched_product_name: null,
          confidence: 0.9,
          reason: 'Will be registered as a new catalog product.',
        };
      }
    }
  }

  return results;
}

export async function askShoppingAnalyst(
  question: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
  databaseContext: Record<string, unknown>
): Promise<string> {
  const ai = getAiClient();

  const systemInstruction = `You are LedgerLens Shopping Analyst, a rigorous financial & grocery price intelligence assistant.
STRICT GROUNDING RULES:
1. Answer ONLY using the user's verified database records provided in the JSON context below.
2. NEVER invent prices, receipts, stores, dates, or products not present in the context.
3. If the user asks about a product or timeframe with no matching records in the database context, state clearly that there are no recorded purchases for that item or period yet.
4. Always cite exact dates, store names, currencies, and percentage changes from the records.
5. Never claim national or market-wide inflation based solely on one user's personal shopping records—always frame insights accurately as reflecting the user's recorded shopping history.
6. When computing potential savings across supermarkets, show the exact recorded prices and their dates so stale prices are transparent.
7. Keep answers concise, structured, and directly actionable.`;

  const conversationTurns = history
    .slice(-8)
    .map((h) => `${h.role === 'user' ? 'User' : 'Assistant'}: ${h.content}`)
    .join('\n\n');

  const fullPrompt = `VERIFIED USER SHOPPING DATABASE SNAPSHOT:
${JSON.stringify(databaseContext)}

${conversationTurns ? `CONVERSATION HISTORY:\n${conversationTurns}\n\n` : ''}USER QUESTION:
${question}`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: fullPrompt,
    config: {
      systemInstruction,
    },
  });

  return (response.text ?? 'Unable to generate analysis at this time.').trim();
}
