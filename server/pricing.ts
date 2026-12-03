import { db, normalizeText, normalizeUnit } from './db.ts';

export interface SaveReceiptItemInput {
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
  matched_product_id?: number | null;
}

export interface SaveReceiptInput {
  store_name: string;
  store_type?: string;
  receipt_number?: string;
  purchase_date: string;
  purchase_time?: string;
  currency: string;
  subtotal?: number;
  discount_total?: number;
  tax_total?: number;
  total_amount: number;
  payment_method?: string;
  image_path?: string;
  image_mime?: string;
  file_hash?: string;
  raw_ai_json?: string;
  notes?: string;
  force_duplicate?: boolean;
  items: SaveReceiptItemInput[];
}

export interface ItemComparisonResult {
  product_id: number;
  product_name: string;
  status: 'increased' | 'decreased' | 'unchanged' | 'first_record';
  current_price: number;
  previous_price: number | null;
  price_difference: number | null;
  percentage_change: number | null;
  previous_date: string | null;
  current_date: string;
  previous_store: string | null;
  current_store: string;
  comparison_context: 'same_shop' | 'different_shop' | 'first_purchase';
  is_promotion: boolean;
  previous_was_promotion: boolean;
  quantity_changed: boolean;
  previous_quantity: number | null;
  current_quantity: number;
  currency: string;
}

export function getOrCreateStore(userId: number, storeName: string, storeType = 'Supermarket'): number {
  const clean = storeName.trim() || 'Unknown Store';
  const norm = normalizeText(clean);
  const existing = db
    .prepare('SELECT id FROM stores WHERE user_id = ? AND normalized_name = ?')
    .get(userId, norm) as { id: number } | undefined;
  if (existing) return existing.id;

  const info = db
    .prepare('INSERT INTO stores (user_id, name, normalized_name, store_type) VALUES (?, ?, ?, ?)')
    .run(userId, clean, norm, storeType);
  return Number(info.lastInsertRowid);
}

export function getOrCreateCategory(userId: number, categoryName: string): number {
  const clean = categoryName.trim() || 'Other';
  const existing = db
    .prepare('SELECT id FROM product_categories WHERE user_id = ? AND lower(name) = lower(?)')
    .get(userId, clean) as { id: number } | undefined;
  if (existing) return existing.id;

  const info = db
    .prepare('INSERT INTO product_categories (user_id, name, is_default) VALUES (?, ?, 0)')
    .run(userId, clean);
  return Number(info.lastInsertRowid);
}

export function findDuplicateReceipt(
  userId: number,
  input: { file_hash?: string; store_name: string; purchase_date: string; total_amount: number; receipt_number?: string }
): { id: number; store_name: string; purchase_date: string; total_amount: number; reason: string } | null {
  if (input.file_hash) {
    const byHash = db
      .prepare('SELECT id, store_name, purchase_date, total_amount FROM receipts WHERE user_id = ? AND file_hash = ? LIMIT 1')
      .get(userId, input.file_hash) as { id: number; store_name: string; purchase_date: string; total_amount: number } | undefined;
    if (byHash) {
      return { ...byHash, reason: 'Identical receipt file was already uploaded previously.' };
    }
  }

  if (input.receipt_number && input.receipt_number.trim()) {
    const byReceiptNo = db
      .prepare(
        `SELECT id, store_name, purchase_date, total_amount FROM receipts
         WHERE user_id = ? AND lower(store_name) = lower(?) AND lower(receipt_number) = lower(?) LIMIT 1`
      )
      .get(userId, input.store_name.trim(), input.receipt_number.trim()) as
      | { id: number; store_name: string; purchase_date: string; total_amount: number }
      | undefined;
    if (byReceiptNo) {
      return { ...byReceiptNo, reason: `Receipt #${input.receipt_number} from ${input.store_name} is already saved.` };
    }
  }

  const bySignature = db
    .prepare(
      `SELECT id, store_name, purchase_date, total_amount FROM receipts
       WHERE user_id = ? AND lower(store_name) = lower(?) AND purchase_date = ? AND ABS(total_amount - ?) < 0.01 LIMIT 1`
    )
    .get(userId, input.store_name.trim(), input.purchase_date, input.total_amount) as
    | { id: number; store_name: string; purchase_date: string; total_amount: number }
    | undefined;
  if (bySignature) {
    return { ...bySignature, reason: `A receipt from ${input.store_name} on ${input.purchase_date} for the same total already exists.` };
  }

  return null;
}

export function saveReceiptWithComparison(
  userId: number,
  input: SaveReceiptInput
): {
  receipt_id: number;
  comparisons: ItemComparisonResult[];
  alerts_created: number;
} {
  if (!input.force_duplicate) {
    const dup = findDuplicateReceipt(userId, {
      file_hash: input.file_hash,
      store_name: input.store_name,
      purchase_date: input.purchase_date,
      total_amount: input.total_amount,
      receipt_number: input.receipt_number,
    });
    if (dup) {
      const err = new Error('DUPLICATE_RECEIPT') as Error & { duplicate?: typeof dup };
      err.duplicate = dup;
      throw err;
    }
  }

  const settings = (db
    .prepare('SELECT default_currency, price_alert_threshold_pct, monthly_spend_alert_pct FROM user_settings WHERE user_id = ?')
    .get(userId) as { default_currency: string; price_alert_threshold_pct: number; monthly_spend_alert_pct: number } | undefined) ?? {
    default_currency: 'KES',
    price_alert_threshold_pct: 5.0,
    monthly_spend_alert_pct: 20.0,
  };

  const storeId = getOrCreateStore(userId, input.store_name, input.store_type || 'Supermarket');
  const currency = (input.currency || settings.default_currency || 'KES').toUpperCase();

  db.exec('BEGIN');
  try {
    const receiptInfo = db
      .prepare(
        `INSERT INTO receipts (
          user_id, store_id, store_name, receipt_number, purchase_date, purchase_time,
          currency, subtotal, discount_total, tax_total, total_amount, payment_method,
          image_path, image_mime, file_hash, raw_ai_json, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        userId,
        storeId,
        input.store_name.trim(),
        (input.receipt_number || '').trim(),
        input.purchase_date,
        (input.purchase_time || '').trim(),
        currency,
        Number(input.subtotal) || 0,
        Number(input.discount_total) || 0,
        Number(input.tax_total) || 0,
        Number(input.total_amount) || 0,
        (input.payment_method || '').trim(),
        input.image_path || '',
        input.image_mime || '',
        input.file_hash || '',
        input.raw_ai_json || '',
        (input.notes || '').trim()
      );

    const receiptId = Number(receiptInfo.lastInsertRowid);
    const comparisons: ItemComparisonResult[] = [];
    let alertsCreated = 0;

    for (const item of input.items) {
      const categoryId = getOrCreateCategory(userId, item.category || 'Groceries');
      const cleanName = (item.canonical_name || item.raw_name).trim();
      const normName = normalizeText(cleanName);
      const normUnit = normalizeUnit(item.unit || '');
      const sizeVal = item.size_value !== null && item.size_value !== undefined && !Number.isNaN(Number(item.size_value))
        ? Number(item.size_value)
        : null;

      let productId: number | null = null;
      if (item.matched_product_id) {
        const owned = db
          .prepare('SELECT id FROM products WHERE id = ? AND user_id = ?')
          .get(item.matched_product_id, userId) as { id: number } | undefined;
        if (owned) productId = owned.id;
      }

      if (!productId) {
        const existingExact = db
          .prepare(
            `SELECT id FROM products
             WHERE user_id = ? AND normalized_name = ?
               AND (size_value IS ? OR ABS(COALESCE(size_value, -1) - COALESCE(?, -1)) < 0.001)
               AND unit = ?`
          )
          .get(userId, normName, sizeVal, sizeVal, normUnit) as { id: number } | undefined;

        if (existingExact) {
          productId = existingExact.id;
        } else {
          const pInfo = db
            .prepare(
              `INSERT INTO products (user_id, name, normalized_name, brand, category_id, size_value, unit)
               VALUES (?, ?, ?, ?, ?, ?, ?)`
            )
            .run(userId, cleanName, normName, (item.brand || '').trim(), categoryId, sizeVal, normUnit);
          productId = Number(pInfo.lastInsertRowid);
        }
      }

      const qty = Number(item.quantity) > 0 ? Number(item.quantity) : 1;
      const totalPrice = Number(item.total_price) || 0;
      const effectiveUnitPrice =
        Number(item.unit_price) > 0
          ? Number(item.unit_price)
          : qty > 0
            ? Number((totalPrice / qty).toFixed(2))
            : 0;
      const isPromo = item.is_promotion || (Number(item.discount) || 0) > 0 ? 1 : 0;

      // Query prior price history BEFORE inserting the current record
      const prevSameShop = db
        .prepare(
          `SELECT ph.unit_price, ph.quantity, ph.is_promotion, ph.recorded_date, s.name AS store_name
           FROM price_history ph
           LEFT JOIN stores s ON s.id = ph.store_id
           WHERE ph.user_id = ? AND ph.product_id = ? AND ph.store_id = ? AND ph.recorded_date <= ?
           ORDER BY ph.recorded_date DESC, ph.id DESC
           LIMIT 1`
        )
        .get(userId, productId, storeId, input.purchase_date) as
        | { unit_price: number; quantity: number; is_promotion: number; recorded_date: string; store_name: string }
        | undefined;

      const prevOverall = db
        .prepare(
          `SELECT ph.unit_price, ph.quantity, ph.is_promotion, ph.recorded_date, s.name AS store_name, ph.store_id
           FROM price_history ph
           LEFT JOIN stores s ON s.id = ph.store_id
           WHERE ph.user_id = ? AND ph.product_id = ? AND ph.recorded_date <= ?
           ORDER BY ph.recorded_date DESC, ph.id DESC
           LIMIT 1`
        )
        .get(userId, productId, input.purchase_date) as
        | {
            unit_price: number;
            quantity: number;
            is_promotion: number;
            recorded_date: string;
            store_name: string;
            store_id: number;
          }
        | undefined;

      const statsBefore = db
        .prepare(
          `SELECT MAX(unit_price) AS max_price, COUNT(*) AS purchase_count
           FROM price_history WHERE user_id = ? AND product_id = ?`
        )
        .get(userId, productId) as { max_price: number | null; purchase_count: number };

      const riInfo = db
        .prepare(
          `INSERT INTO receipt_items (receipt_id, user_id, product_id, raw_name, quantity, unit_price, discount, total_price, is_promotion)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          receiptId,
          userId,
          productId,
          item.raw_name.trim(),
          qty,
          effectiveUnitPrice,
          Number(item.discount) || 0,
          totalPrice,
          isPromo
        );
      const receiptItemId = Number(riInfo.lastInsertRowid);

      db.prepare(
        `INSERT INTO price_history (user_id, product_id, store_id, receipt_id, receipt_item_id, unit_price, quantity, total_price, currency, is_promotion, recorded_date)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        userId,
        productId,
        storeId,
        receiptId,
        receiptItemId,
        effectiveUnitPrice,
        qty,
        totalPrice,
        currency,
        isPromo,
        input.purchase_date
      );

      const baseline = prevSameShop ?? prevOverall;
      const productRow = db.prepare('SELECT name FROM products WHERE id = ?').get(productId) as { name: string };

      if (!baseline || baseline.unit_price <= 0) {
        comparisons.push({
          product_id: productId,
          product_name: productRow.name,
          status: 'first_record',
          current_price: effectiveUnitPrice,
          previous_price: null,
          price_difference: null,
          percentage_change: null,
          previous_date: null,
          current_date: input.purchase_date,
          previous_store: null,
          current_store: input.store_name.trim(),
          comparison_context: 'first_purchase',
          is_promotion: Boolean(isPromo),
          previous_was_promotion: false,
          quantity_changed: false,
          previous_quantity: null,
          current_quantity: qty,
          currency,
        });
      } else {
        const diff = Number((effectiveUnitPrice - baseline.unit_price).toFixed(2));
        const pct = Number((((effectiveUnitPrice - baseline.unit_price) / baseline.unit_price) * 100).toFixed(2));
        const status: ItemComparisonResult['status'] =
          Math.abs(diff) < 0.01 ? 'unchanged' : diff > 0 ? 'increased' : 'decreased';
        const context: ItemComparisonResult['comparison_context'] = prevSameShop ? 'same_shop' : 'different_shop';

        comparisons.push({
          product_id: productId,
          product_name: productRow.name,
          status,
          current_price: effectiveUnitPrice,
          previous_price: baseline.unit_price,
          price_difference: diff,
          percentage_change: pct,
          previous_date: baseline.recorded_date,
          current_date: input.purchase_date,
          previous_store: baseline.store_name || input.store_name.trim(),
          current_store: input.store_name.trim(),
          comparison_context: context,
          is_promotion: Boolean(isPromo),
          previous_was_promotion: Boolean(baseline.is_promotion),
          quantity_changed: Math.abs(baseline.quantity - qty) > 0.001,
          previous_quantity: baseline.quantity,
          current_quantity: qty,
          currency,
        });

        const threshold = settings.price_alert_threshold_pct;
        const absPct = Math.abs(pct);

        if (status === 'increased' && absPct >= threshold) {
          const isNewAllTimeHigh = statsBefore.max_price !== null && effectiveUnitPrice > statsBefore.max_price;
          const isFrequent = statsBefore.purchase_count >= 2;
          const alertType = isNewAllTimeHigh ? 'highest_price' : isFrequent ? 'frequent_increase' : 'price_increase';
          const title = isNewAllTimeHigh
            ? `Highest Recorded Price: ${productRow.name}`
            : `Price Increase: ${productRow.name}`;
          const promoNote = baseline.is_promotion ? ' (Note: previous purchase was on promotion.)' : '';
          const msg = `PRICE ALERT: The price of ${productRow.name} increased from ${currency} ${baseline.unit_price} to ${currency} ${effectiveUnitPrice} at ${input.store_name.trim()}. This is an increase of ${pct}% compared with your previous ${context === 'same_shop' ? 'purchase at this store' : `purchase at ${baseline.store_name}`} on ${baseline.recorded_date}.${promoNote}`;

          db.prepare(
            `INSERT INTO notifications (user_id, type, title, message, product_id, receipt_id, store_id, old_price, new_price, pct_change)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(userId, alertType, title, msg, productId, receiptId, storeId, baseline.unit_price, effectiveUnitPrice, pct);
          alertsCreated++;
        } else if (status === 'decreased' && absPct >= threshold) {
          const msg = `PRICE DROP: The price of ${productRow.name} decreased from ${currency} ${baseline.unit_price} to ${currency} ${effectiveUnitPrice} at ${input.store_name.trim()} (${pct}% compared with ${baseline.recorded_date}).`;
          db.prepare(
            `INSERT INTO notifications (user_id, type, title, message, product_id, receipt_id, store_id, old_price, new_price, pct_change)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(userId, 'price_decrease', `Price Drop: ${productRow.name}`, msg, productId, receiptId, storeId, baseline.unit_price, effectiveUnitPrice, pct);
          alertsCreated++;
        }
      }
    }

    // Check monthly expenditure spike alert
    const monthPrefix = input.purchase_date.slice(0, 7);
    const curDate = new Date(`${input.purchase_date}T00:00:00Z`);
    if (!Number.isNaN(curDate.getTime())) {
      const prevMonthDate = new Date(Date.UTC(curDate.getUTCFullYear(), curDate.getUTCMonth() - 1, 1));
      const prevMonthPrefix = prevMonthDate.toISOString().slice(0, 7);

      const curMonthSpend = db
        .prepare("SELECT COALESCE(SUM(total_amount), 0) AS total FROM receipts WHERE user_id = ? AND substr(purchase_date, 1, 7) = ?")
        .get(userId, monthPrefix) as { total: number };
      const prevMonthSpend = db
        .prepare("SELECT COALESCE(SUM(total_amount), 0) AS total FROM receipts WHERE user_id = ? AND substr(purchase_date, 1, 7) = ?")
        .get(userId, prevMonthPrefix) as { total: number };

      if (prevMonthSpend.total > 0) {
        const spendPct = ((curMonthSpend.total - prevMonthSpend.total) / prevMonthSpend.total) * 100;
        if (spendPct >= settings.monthly_spend_alert_pct) {
          const alreadyAlerted = db
            .prepare(
              `SELECT id FROM notifications WHERE user_id = ? AND type = 'monthly_spend_spike' AND substr(created_at, 1, 7) = ?`
            )
            .get(userId, new Date().toISOString().slice(0, 7));
          if (!alreadyAlerted) {
            db.prepare(
              `INSERT INTO notifications (user_id, type, title, message, receipt_id, old_price, new_price, pct_change)
               VALUES (?, 'monthly_spend_spike', ?, ?, ?, ?, ?, ?)`
            ).run(
              userId,
              `Monthly Spending Alert (${monthPrefix})`,
              `Your recorded shopping expenditure in ${monthPrefix} reached ${currency} ${curMonthSpend.total.toFixed(2)}, up ${spendPct.toFixed(1)}% compared to ${prevMonthPrefix} (${currency} ${prevMonthSpend.total.toFixed(2)}).`,
              receiptId,
              prevMonthSpend.total,
              curMonthSpend.total,
              Number(spendPct.toFixed(2))
            );
            alertsCreated++;
          }
        }
      }
    }

    db.exec('COMMIT');
    return { receipt_id: receiptId, comparisons, alerts_created: alertsCreated };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function buildUserAnalyticsSnapshot(userId: number) {
  const settings = (db
    .prepare('SELECT default_currency, price_alert_threshold_pct, monthly_spend_alert_pct FROM user_settings WHERE user_id = ?')
    .get(userId) as { default_currency: string; price_alert_threshold_pct: number; monthly_spend_alert_pct: number } | undefined) ?? {
    default_currency: 'KES',
    price_alert_threshold_pct: 5,
    monthly_spend_alert_pct: 20,
  };

  // Use latest receipt date or today as reference? Always real current date for today/week/month,
  // plus also compute overall totals.
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const weekAgoDate = new Date(now.getTime() - 6 * 86400 * 1000).toISOString().slice(0, 10);
  const monthPrefix = todayStr.slice(0, 7);

  const spendToday = (
    db
      .prepare('SELECT COALESCE(SUM(total_amount), 0) AS total FROM receipts WHERE user_id = ? AND purchase_date = ?')
      .get(userId, todayStr) as { total: number }
  ).total;

  const spendWeek = (
    db
      .prepare('SELECT COALESCE(SUM(total_amount), 0) AS total FROM receipts WHERE user_id = ? AND purchase_date >= ? AND purchase_date <= ?')
      .get(userId, weekAgoDate, todayStr) as { total: number }
  ).total;

  const spendMonth = (
    db
      .prepare('SELECT COALESCE(SUM(total_amount), 0) AS total FROM receipts WHERE user_id = ? AND substr(purchase_date, 1, 7) = ?')
      .get(userId, monthPrefix) as { total: number }
  ).total;

  const spendAllTime = (
    db
      .prepare('SELECT COALESCE(SUM(total_amount), 0) AS total, COUNT(*) AS count FROM receipts WHERE user_id = ?')
      .get(userId) as { total: number; count: number }
  );

  const totalProductsPurchased = (
    db
      .prepare('SELECT COALESCE(SUM(quantity), 0) AS qty, COUNT(DISTINCT product_id) AS unique_products FROM receipt_items WHERE user_id = ?')
      .get(userId) as { qty: number; unique_products: number }
  );

  // Price changes per product (comparing latest price vs immediately preceding price)
  const productHistories = db
    .prepare(
      `SELECT ph.product_id, p.name AS product_name, p.size_value, p.unit, c.name AS category_name,
              ph.unit_price, ph.recorded_date, ph.is_promotion, s.name AS store_name, ph.currency
       FROM price_history ph
       JOIN products p ON p.id = ph.product_id
       LEFT JOIN product_categories c ON c.id = p.category_id
       LEFT JOIN stores s ON s.id = ph.store_id
       WHERE ph.user_id = ?
       ORDER BY ph.product_id ASC, ph.recorded_date DESC, ph.id DESC`
    )
    .all(userId) as Array<{
    product_id: number;
    product_name: string;
    size_value: number | null;
    unit: string;
    category_name: string | null;
    unit_price: number;
    recorded_date: string;
    is_promotion: number;
    store_name: string | null;
    currency: string;
  }>;

  const byProduct = new Map<number, typeof productHistories>();
  for (const row of productHistories) {
    const arr = byProduct.get(row.product_id) ?? [];
    arr.push(row);
    byProduct.set(row.product_id, arr);
  }

  let increasedCount = 0;
  let decreasedCount = 0;
  let unchangedCount = 0;
  const priceMovers: Array<{
    product_id: number;
    product_name: string;
    previous_price: number;
    current_price: number;
    diff: number;
    pct_change: number;
    previous_date: string;
    current_date: string;
    store_name: string;
    currency: string;
    purchases: number;
    avg_price: number;
    min_price: number;
    max_price: number;
  }> = [];

  for (const [productId, rows] of byProduct.entries()) {
    const prices = rows.map((r) => r.unit_price);
    const minP = Math.min(...prices);
    const maxP = Math.max(...prices);
    const avgP = Number((prices.reduce((a, b) => a + b, 0) / prices.length).toFixed(2));
    if (rows.length >= 2) {
      const latest = rows[0];
      const prev = rows[1];
      const diff = Number((latest.unit_price - prev.unit_price).toFixed(2));
      const pct = prev.unit_price > 0 ? Number((((latest.unit_price - prev.unit_price) / prev.unit_price) * 100).toFixed(2)) : 0;
      if (diff > 0.01) increasedCount++;
      else if (diff < -0.01) decreasedCount++;
      else unchangedCount++;

      priceMovers.push({
        product_id: productId,
        product_name: latest.product_name,
        previous_price: prev.unit_price,
        current_price: latest.unit_price,
        diff,
        pct_change: pct,
        previous_date: prev.recorded_date,
        current_date: latest.recorded_date,
        store_name: latest.store_name || '',
        currency: latest.currency,
        purchases: rows.length,
        avg_price: avgP,
        min_price: minP,
        max_price: maxP,
      });
    }
  }

  priceMovers.sort((a, b) => b.pct_change - a.pct_change);
  const highestIncrease = priceMovers.find((m) => m.pct_change > 0) ?? null;

  const mostFrequentProducts = db
    .prepare(
      `SELECT p.id, p.name, COUNT(ri.id) AS purchase_count, SUM(ri.quantity) AS total_qty, SUM(ri.total_price) AS total_spent
       FROM receipt_items ri
       JOIN products p ON p.id = ri.product_id
       WHERE ri.user_id = ?
       GROUP BY p.id
       ORDER BY purchase_count DESC, total_qty DESC
       LIMIT 8`
    )
    .all(userId) as Array<{ id: number; name: string; purchase_count: number; total_qty: number; total_spent: number }>;

  const dailySpend = db
    .prepare(
      `SELECT purchase_date AS label, SUM(total_amount) AS total
       FROM receipts WHERE user_id = ?
       GROUP BY purchase_date
       ORDER BY purchase_date ASC
       LIMIT 30`
    )
    .all(userId) as Array<{ label: string; total: number }>;

  const weeklySpend = db
    .prepare(
      `SELECT strftime('%Y-W%W', purchase_date) AS label, SUM(total_amount) AS total
       FROM receipts WHERE user_id = ?
       GROUP BY label
       ORDER BY label ASC
       LIMIT 16`
    )
    .all(userId) as Array<{ label: string; total: number }>;

  const monthlySpend = db
    .prepare(
      `SELECT substr(purchase_date, 1, 7) AS label, SUM(total_amount) AS total
       FROM receipts WHERE user_id = ?
       GROUP BY label
       ORDER BY label ASC
       LIMIT 12`
    )
    .all(userId) as Array<{ label: string; total: number }>;

  const spendByCategory = db
    .prepare(
      `SELECT COALESCE(c.name, 'Other') AS category, SUM(ri.total_price) AS total
       FROM receipt_items ri
       LEFT JOIN products p ON p.id = ri.product_id
       LEFT JOIN product_categories c ON c.id = p.category_id
       WHERE ri.user_id = ?
       GROUP BY category
       ORDER BY total DESC`
    )
    .all(userId) as Array<{ category: string; total: number }>;

  const spendByStore = db
    .prepare(
      `SELECT store_name AS store, SUM(total_amount) AS total, COUNT(*) AS visits
       FROM receipts WHERE user_id = ?
       GROUP BY store_name
       ORDER BY total DESC`
    )
    .all(userId) as Array<{ store: string; total: number; visits: number }>;

  // Featured product price history series for Dashboard chart (top 3 most-purchased products with >=2 points)
  const featuredProductHistories = mostFrequentProducts
    .slice(0, 4)
    .map((fp) => {
      const pts = (byProduct.get(fp.id) ?? []).slice().reverse();
      return {
        product_id: fp.id,
        product_name: fp.name,
        points: pts.map((p) => ({
          date: p.recorded_date,
          price: p.unit_price,
          store: p.store_name || '',
        })),
      };
    })
    .filter((f) => f.points.length >= 2);

  return {
    currency: settings.default_currency,
    kpis: {
      spend_today: Number(spendToday.toFixed(2)),
      spend_week: Number(spendWeek.toFixed(2)),
      spend_month: Number(spendMonth.toFixed(2)),
      spend_all_time: Number(spendAllTime.total.toFixed(2)),
      receipts_count: spendAllTime.count,
      products_purchased_qty: Number(totalProductsPurchased.qty.toFixed(1)),
      unique_products_count: totalProductsPurchased.unique_products,
      increased_products_count: increasedCount,
      decreased_products_count: decreasedCount,
      unchanged_products_count: unchangedCount,
      highest_price_increase: highestIncrease,
    },
    most_frequent_products: mostFrequentProducts,
    price_movers: priceMovers,
    charts: {
      daily_spend: dailySpend,
      weekly_spend: weeklySpend,
      monthly_spend: monthlySpend,
      spend_by_category: spendByCategory,
      spend_by_store: spendByStore,
      featured_price_histories: featuredProductHistories,
      increase_vs_decrease: {
        increased: increasedCount,
        decreased: decreasedCount,
        unchanged: unchangedCount,
      },
    },
  };
}

export function buildSupermarketComparison(userId: number) {
  const rows = db
    .prepare(
      `SELECT ph.product_id, p.name AS product_name, p.size_value, p.unit, c.name AS category_name,
              s.name AS store_name, ph.unit_price, ph.recorded_date, ph.currency, ph.is_promotion
       FROM price_history ph
       JOIN products p ON p.id = ph.product_id
       LEFT JOIN product_categories c ON c.id = p.category_id
       JOIN stores s ON s.id = ph.store_id
       WHERE ph.user_id = ?
       ORDER BY ph.recorded_date DESC, ph.id DESC`
    )
    .all(userId) as Array<{
    product_id: number;
    product_name: string;
    size_value: number | null;
    unit: string;
    category_name: string | null;
    store_name: string;
    unit_price: number;
    recorded_date: string;
    currency: string;
    is_promotion: number;
  }>;

  const storeSet = new Set<string>();
  const productMap = new Map<
    number,
    {
      product_id: number;
      product_name: string;
      category: string;
      size_label: string;
      currency: string;
      stores: Record<string, { price: number; date: string; is_promotion: boolean }>;
    }
  >();

  for (const r of rows) {
    storeSet.add(r.store_name);
    let entry = productMap.get(r.product_id);
    if (!entry) {
      entry = {
        product_id: r.product_id,
        product_name: r.product_name,
        category: r.category_name || 'Other',
        size_label: r.size_value ? `${r.size_value}${r.unit}` : r.unit || '',
        currency: r.currency,
        stores: {},
      };
      productMap.set(r.product_id, entry);
    }
    // Keep only the latest recorded price per store
    if (!entry.stores[r.store_name]) {
      entry.stores[r.store_name] = {
        price: r.unit_price,
        date: r.recorded_date,
        is_promotion: Boolean(r.is_promotion),
      };
    }
  }

  const stores = Array.from(storeSet).sort();
  const matrix = Array.from(productMap.values()).map((entry) => {
    const storePrices = Object.entries(entry.stores);
    let cheapestStore = '';
    let cheapestPrice = Infinity;
    let highestPrice = -Infinity;
    for (const [st, info] of storePrices) {
      if (info.price < cheapestPrice) {
        cheapestPrice = info.price;
        cheapestStore = st;
      }
      if (info.price > highestPrice) {
        highestPrice = info.price;
      }
    }
    return {
      ...entry,
      cheapest_store: cheapestStore || null,
      cheapest_price: cheapestPrice === Infinity ? null : cheapestPrice,
      max_savings:
        storePrices.length >= 2 && cheapestPrice !== Infinity
          ? Number((highestPrice - cheapestPrice).toFixed(2))
          : 0,
      store_count: storePrices.length,
    };
  });

  // Sort multi-store comparable products first
  matrix.sort((a, b) => b.store_count - a.store_count || b.max_savings - a.max_savings);

  return { stores, products: matrix };
}

export function seedSampleReceiptsForUser(userId: number): { receipts_added: number; alerts_created: number } {
  const sampleReceipts: SaveReceiptInput[] = [
    {
      store_name: 'Naivas Supermarket',
      store_type: 'Supermarket',
      receipt_number: 'NV-2026-8812',
      purchase_date: '2026-09-14',
      purchase_time: '17:20',
      currency: 'KES',
      subtotal: 1385,
      discount_total: 0,
      tax_total: 191,
      total_amount: 1385,
      payment_method: 'M-Pesa',
      notes: 'Sample test receipt',
      force_duplicate: true,
      items: [
        { raw_name: 'Kabras Sugar 2kg', canonical_name: 'Sugar 2kg', brand: 'Kabras', category: 'Groceries', size_value: 2, unit: 'kg', quantity: 1, unit_price: 280, discount: 0, total_price: 280, is_promotion: false },
        { raw_name: 'Fresh Fri Cooking Oil 1L', canonical_name: 'Cooking Oil 1L', brand: 'Fresh Fri', category: 'Groceries', size_value: 1, unit: 'l', quantity: 2, unit_price: 265, discount: 0, total_price: 530, is_promotion: false },
        { raw_name: 'Brookside Milk 500ml', canonical_name: 'Milk 500ml', brand: 'Brookside', category: 'Food and beverages', size_value: 500, unit: 'ml', quantity: 3, unit_price: 65, discount: 0, total_price: 195, is_promotion: false },
        { raw_name: 'Omo Washing Powder 1kg', canonical_name: 'Washing Powder 1kg', brand: 'Omo', category: 'Cleaning products', size_value: 1, unit: 'kg', quantity: 1, unit_price: 380, discount: 0, total_price: 380, is_promotion: false },
      ],
    },
    {
      store_name: 'Carrefour',
      store_type: 'Supermarket',
      receipt_number: 'CF-2026-4410',
      purchase_date: '2026-10-08',
      purchase_time: '14:10',
      currency: 'KES',
      subtotal: 1510,
      discount_total: 40,
      tax_total: 208,
      total_amount: 1470,
      payment_method: 'Card',
      notes: 'Sample test receipt',
      force_duplicate: true,
      items: [
        { raw_name: 'White Sugar 2KG', canonical_name: 'Sugar 2kg', brand: 'Kabras', category: 'Groceries', size_value: 2, unit: 'kg', quantity: 1, unit_price: 300, discount: 0, total_price: 300, is_promotion: false },
        { raw_name: 'Fresh Fri Cooking Oil 1L', canonical_name: 'Cooking Oil 1L', brand: 'Fresh Fri', category: 'Groceries', size_value: 1, unit: 'l', quantity: 1, unit_price: 255, discount: 20, total_price: 235, is_promotion: true },
        { raw_name: 'Basmati Rice 2kg', canonical_name: 'Basmati Rice 2kg', brand: 'Daawat', category: 'Groceries', size_value: 2, unit: 'kg', quantity: 1, unit_price: 520, discount: 0, total_price: 520, is_promotion: false },
        { raw_name: 'Colgate Toothpaste 100ml', canonical_name: 'Toothpaste 100ml', brand: 'Colgate', category: 'Personal care', size_value: 100, unit: 'ml', quantity: 1, unit_price: 215, discount: 20, total_price: 195, is_promotion: true },
        { raw_name: 'Panadol Extra 20s', canonical_name: 'Pain Relief Tablets 20s', brand: 'Panadol', category: 'Pharmacy', size_value: 20, unit: 'pcs', quantity: 1, unit_price: 220, discount: 0, total_price: 220, is_promotion: false },
      ],
    },
    {
      store_name: 'Quickmart',
      store_type: 'Supermarket',
      receipt_number: 'QM-2026-9903',
      purchase_date: '2026-11-12',
      purchase_time: '18:45',
      currency: 'KES',
      subtotal: 1625,
      discount_total: 0,
      tax_total: 224,
      total_amount: 1625,
      payment_method: 'M-Pesa',
      notes: 'Sample test receipt',
      force_duplicate: true,
      items: [
        { raw_name: 'Sugar 2 Kgs', canonical_name: 'Sugar 2kg', brand: 'Kabras', category: 'Groceries', size_value: 2, unit: 'kg', quantity: 1, unit_price: 310, discount: 0, total_price: 310, is_promotion: false },
        { raw_name: 'Cooking Oil 1L', canonical_name: 'Cooking Oil 1L', brand: 'Fresh Fri', category: 'Groceries', size_value: 1, unit: 'l', quantity: 1, unit_price: 270, discount: 0, total_price: 270, is_promotion: false },
        { raw_name: 'Milk 500ml', canonical_name: 'Milk 500ml', brand: 'Brookside', category: 'Food and beverages', size_value: 500, unit: 'ml', quantity: 4, unit_price: 70, discount: 0, total_price: 280, is_promotion: false },
        { raw_name: 'Basmati Rice 2kg', canonical_name: 'Basmati Rice 2kg', brand: 'Daawat', category: 'Groceries', size_value: 2, unit: 'kg', quantity: 1, unit_price: 545, discount: 0, total_price: 545, is_promotion: false },
        { raw_name: 'LED Bulb 12W', canonical_name: 'LED Bulb 12W', brand: 'Philips', category: 'Household products', size_value: 12, unit: 'pcs', quantity: 1, unit_price: 220, discount: 0, total_price: 220, is_promotion: false },
      ],
    },
    {
      store_name: 'Naivas Supermarket',
      store_type: 'Supermarket',
      receipt_number: 'NV-2026-9940',
      purchase_date: '2026-12-01',
      purchase_time: '10:15',
      currency: 'KES',
      subtotal: 1300,
      discount_total: 0,
      tax_total: 179,
      total_amount: 1300,
      payment_method: 'M-Pesa',
      notes: 'Sample test receipt',
      force_duplicate: true,
      items: [
        { raw_name: 'Sugar 2kg', canonical_name: 'Sugar 2kg', brand: 'Kabras', category: 'Groceries', size_value: 2, unit: 'kg', quantity: 1, unit_price: 320, discount: 0, total_price: 320, is_promotion: false },
        { raw_name: 'Cooking Oil 1L', canonical_name: 'Cooking Oil 1L', brand: 'Fresh Fri', category: 'Groceries', size_value: 1, unit: 'l', quantity: 2, unit_price: 280, discount: 0, total_price: 560, is_promotion: false },
        { raw_name: 'Milk 500ml', canonical_name: 'Milk 500ml', brand: 'Brookside', category: 'Food and beverages', size_value: 500, unit: 'ml', quantity: 1, unit_price: 75, discount: 0, total_price: 75, is_promotion: false },
        { raw_name: 'Omo Washing Powder 1kg', canonical_name: 'Washing Powder 1kg', brand: 'Omo', category: 'Cleaning products', size_value: 1, unit: 'kg', quantity: 1, unit_price: 345, discount: 0, total_price: 345, is_promotion: true },
      ],
    },
  ];

  let alertsCreated = 0;
  for (const r of sampleReceipts) {
    const res = saveReceiptWithComparison(userId, r);
    alertsCreated += res.alerts_created;
  }
  return { receipts_added: sampleReceipts.length, alerts_created: alertsCreated };
}
