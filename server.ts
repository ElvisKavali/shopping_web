import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import JSZip from 'jszip';
import { createServer as createViteServer } from 'vite';
import {
  db,
  normalizeText,
  normalizeUnit,
  UPLOAD_ROOT,
} from './server/db.ts';
import {
  createPasswordResetToken,
  deleteSession,
  getBearerToken,
  hashPassword,
  loginUser,
  registerUser,
  requireAuth,
  resetPasswordWithToken,
  verifyPassword,
  type AuthedRequest,
} from './server/auth.ts';
import {
  askShoppingAnalyst,
  extractReceiptFromBuffer,
  matchScannedItemsWithCatalog,
  type CatalogProduct,
} from './server/gemini.ts';
import {
  buildSupermarketComparison,
  buildUserAnalyticsSnapshot,
  findDuplicateReceipt,
  saveReceiptWithComparison,
  seedSampleReceiptsForUser,
  type SaveReceiptInput,
} from './server/pricing.ts';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype.toLowerCase())) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file format. Please upload JPG, PNG, WEBP, or PDF receipts.'));
    }
  },
});

function extFromMime(mime: string): string {
  switch (mime.toLowerCase()) {
    case 'image/png':
      return '.png';
    case 'image/webp':
      return '.webp';
    case 'application/pdf':
      return '.pdf';
    default:
      return '.jpg';
  }
}

function safeResolveUpload(relName: string): string | null {
  if (!relName) return null;
  const base = path.basename(relName);
  const resolved = path.resolve(UPLOAD_ROOT, base);
  if (!resolved.startsWith(UPLOAD_ROOT + path.sep)) {
    return null;
  }
  return resolved;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // ==================== AUTH ROUTES ====================
  app.post('/api/auth/register', (req, res) => {
    try {
      const { fullName, email, password } = req.body ?? {};
      if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2) {
        res.status(400).json({ error: 'Full name must be at least 2 characters.' });
        return;
      }
      if (!email || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'Please provide a valid email address.' });
        return;
      }
      if (!password || typeof password !== 'string' || password.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters.' });
        return;
      }
      const result = registerUser(fullName, email, password);
      res.status(201).json(result);
    } catch (err) {
      if (err instanceof Error && err.message === 'EMAIL_EXISTS') {
        res.status(409).json({ error: 'An account with that email already exists.' });
        return;
      }
      res.status(500).json({ error: 'Registration failed.' });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body ?? {};
    if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const result = loginUser(email, password);
    if (!result) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    res.json(result);
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = getBearerToken(req);
    if (token) deleteSession(token);
    res.json({ ok: true });
  });

  app.post('/api/auth/forgot-password', (req, res) => {
    const { email } = req.body ?? {};
    if (!email || typeof email !== 'string') {
      res.status(400).json({ error: 'Email address is required.' });
      return;
    }
    const resetToken = createPasswordResetToken(email);
    // In local preview environments without outbound SMTP, return token for direct verification
    res.json({
      ok: true,
      message: 'If an account matches that email, a reset verification code has been issued (valid 30 minutes).',
      resetToken: resetToken ?? undefined,
    });
  });

  app.post('/api/auth/reset-password', (req, res) => {
    const { email, resetToken, newPassword } = req.body ?? {};
    if (!email || !resetToken || !newPassword || typeof newPassword !== 'string' || newPassword.length < 8) {
      res.status(400).json({ error: 'Email, reset code, and new password (min 8 chars) are required.' });
      return;
    }
    const ok = resetPasswordWithToken(String(email), String(resetToken), newPassword);
    if (!ok) {
      res.status(400).json({ error: 'Invalid or expired password reset code.' });
      return;
    }
    res.json({ ok: true, message: 'Password updated successfully. You may now log in.' });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const settings = db
      .prepare('SELECT default_currency, price_alert_threshold_pct, monthly_spend_alert_pct FROM user_settings WHERE user_id = ?')
      .get(req.user!.id);
    res.json({ user: req.user, settings });
  });

  app.put('/api/auth/profile', requireAuth, (req: AuthedRequest, res) => {
    const { fullName, email } = req.body ?? {};
    if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }
    if (!email || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Valid email is required.' });
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    const conflict = db
      .prepare('SELECT id FROM users WHERE email = ? AND id != ?')
      .get(cleanEmail, req.user!.id);
    if (conflict) {
      res.status(409).json({ error: 'Email is already in use by another account.' });
      return;
    }
    db.prepare('UPDATE users SET full_name = ?, email = ? WHERE id = ?').run(
      fullName.trim(),
      cleanEmail,
      req.user!.id
    );
    res.json({ user: { id: req.user!.id, fullName: fullName.trim(), email: cleanEmail } });
  });

  app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
    const { currentPassword, newPassword } = req.body ?? {};
    if (!currentPassword || !newPassword || typeof newPassword !== 'string' || newPassword.length < 8) {
      res.status(400).json({ error: 'Current password and new password (min 8 characters) are required.' });
      return;
    }
    const row = db
      .prepare('SELECT password_hash, password_salt FROM users WHERE id = ?')
      .get(req.user!.id) as { password_hash: string; password_salt: string };
    if (!verifyPassword(String(currentPassword), row.password_hash, row.password_salt)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    const { hash, salt } = hashPassword(newPassword);
    db.prepare('UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?').run(
      hash,
      salt,
      req.user!.id
    );
    res.json({ ok: true });
  });

  // ==================== RECEIPT SCANNER & CRUD ====================
  app.post('/api/receipts/scan', requireAuth, upload.single('receipt'), async (req: AuthedRequest, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'Please attach a receipt image or PDF file.' });
        return;
      }

      const fileHash = crypto.createHash('sha256').update(req.file.buffer).digest('hex');
      const mimeType = req.file.mimetype.toLowerCase() === 'image/jpg' ? 'image/jpeg' : req.file.mimetype.toLowerCase();
      const storedFilename = `${req.user!.id}_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${extFromMime(mimeType)}`;
      const destPath = safeResolveUpload(storedFilename);
      if (!destPath) {
        res.status(500).json({ error: 'Failed to allocate upload path.' });
        return;
      }
      fs.writeFileSync(destPath, req.file.buffer);

      const extracted = await extractReceiptFromBuffer(req.file.buffer, mimeType);

      const catalog = db
        .prepare(
          `SELECT p.id, p.name, p.normalized_name, p.brand, COALESCE(c.name, 'Other') AS category_name, p.size_value, p.unit
           FROM products p
           LEFT JOIN product_categories c ON c.id = p.category_id
           WHERE p.user_id = ?`
        )
        .all(req.user!.id) as unknown as CatalogProduct[];

      const matches = await matchScannedItemsWithCatalog(extracted.items, catalog);

      const duplicate = findDuplicateReceipt(req.user!.id, {
        file_hash: fileHash,
        store_name: extracted.store,
        purchase_date: extracted.date || new Date().toISOString().slice(0, 10),
        total_amount: extracted.total,
        receipt_number: extracted.receipt_number,
      });

      res.json({
        extracted: {
          ...extracted,
          date: extracted.date || new Date().toISOString().slice(0, 10),
        },
        matches,
        catalog: catalog.map((c) => ({ id: c.id, name: c.name, brand: c.brand, size_value: c.size_value, unit: c.unit })),
        upload: {
          image_path: storedFilename,
          image_mime: mimeType,
          file_hash: fileHash,
        },
        duplicate_warning: duplicate,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to process receipt with AI.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/receipts', requireAuth, (req: AuthedRequest, res) => {
    try {
      const body = req.body as SaveReceiptInput;
      if (!body || !body.store_name || !body.purchase_date || !Array.isArray(body.items) || body.items.length === 0) {
        res.status(400).json({ error: 'Store name, purchase date, and at least one item are required.' });
        return;
      }
      const result = saveReceiptWithComparison(req.user!.id, body);
      res.status(201).json(result);
    } catch (err) {
      const e = err as Error & { duplicate?: unknown };
      if (e.message === 'DUPLICATE_RECEIPT') {
        res.status(409).json({
          error: 'Duplicate receipt detected.',
          duplicate: e.duplicate,
        });
        return;
      }
      res.status(500).json({ error: e.message || 'Failed to save receipt.' });
    }
  });

  app.get('/api/receipts', requireAuth, (req: AuthedRequest, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const dateFrom = typeof req.query.dateFrom === 'string' ? req.query.dateFrom.trim() : '';
    const dateTo = typeof req.query.dateTo === 'string' ? req.query.dateTo.trim() : '';

    const conditions: string[] = ['r.user_id = ?'];
    const params: Array<string | number> = [req.user!.id];

    if (search) {
      conditions.push('(lower(r.store_name) LIKE lower(?) OR lower(r.receipt_number) LIKE lower(?))');
      params.push(`%${search}%`, `%${search}%`);
    }
    if (dateFrom) {
      conditions.push('r.purchase_date >= ?');
      params.push(dateFrom);
    }
    if (dateTo) {
      conditions.push('r.purchase_date <= ?');
      params.push(dateTo);
    }

    const rows = db
      .prepare(
        `SELECT r.*, COUNT(ri.id) AS item_count
         FROM receipts r
         LEFT JOIN receipt_items ri ON ri.receipt_id = r.id
         WHERE ${conditions.join(' AND ')}
         GROUP BY r.id
         ORDER BY r.purchase_date DESC, r.id DESC`
      )
      .all(...params);

    res.json({ receipts: rows });
  });

  app.get('/api/receipts/:id', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const receipt = db
      .prepare('SELECT * FROM receipts WHERE id = ? AND user_id = ?')
      .get(id, req.user!.id);
    if (!receipt) {
      res.status(404).json({ error: 'Receipt not found.' });
      return;
    }

    const items = db
      .prepare(
        `SELECT ri.*, p.name AS product_name, p.brand, p.size_value, p.unit, c.name AS category_name
         FROM receipt_items ri
         LEFT JOIN products p ON p.id = ri.product_id
         LEFT JOIN product_categories c ON c.id = p.category_id
         WHERE ri.receipt_id = ? AND ri.user_id = ?
         ORDER BY ri.id ASC`
      )
      .all(id, req.user!.id);

    res.json({ receipt, items });
  });

  app.get('/api/receipts/:id/file', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const receipt = db
      .prepare('SELECT image_path, image_mime FROM receipts WHERE id = ? AND user_id = ?')
      .get(id, req.user!.id) as { image_path: string; image_mime: string } | undefined;

    if (!receipt || !receipt.image_path) {
      res.status(404).json({ error: 'Receipt image not found.' });
      return;
    }
    const filePath = safeResolveUpload(receipt.image_path);
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Stored file missing.' });
      return;
    }
    if (receipt.image_mime) {
      res.setHeader('Content-Type', receipt.image_mime);
    }
    if (req.query.download === '1') {
      res.setHeader('Content-Disposition', `attachment; filename="${path.basename(filePath)}"`);
    }
    res.sendFile(filePath);
  });

  app.delete('/api/receipts/:id', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const receipt = db
      .prepare('SELECT id, image_path FROM receipts WHERE id = ? AND user_id = ?')
      .get(id, req.user!.id) as { id: number; image_path: string } | undefined;

    if (!receipt) {
      res.status(404).json({ error: 'Receipt not found.' });
      return;
    }

    db.prepare('DELETE FROM receipts WHERE id = ? AND user_id = ?').run(id, req.user!.id);
    if (receipt.image_path) {
      const filePath = safeResolveUpload(receipt.image_path);
      if (filePath && fs.existsSync(filePath)) {
        try {
          fs.unlinkSync(filePath);
        } catch {
          // ignore file cleanup errors
        }
      }
    }
    res.json({ ok: true });
  });

  // ==================== PRODUCTS & CATEGORIES ====================
  app.get('/api/categories', requireAuth, (req: AuthedRequest, res) => {
    const categories = db
      .prepare('SELECT id, name, is_default, created_at FROM product_categories WHERE user_id = ? ORDER BY is_default DESC, name ASC')
      .all(req.user!.id);
    res.json({ categories });
  });

  app.post('/api/categories', requireAuth, (req: AuthedRequest, res) => {
    const { name } = req.body ?? {};
    if (!name || typeof name !== 'string' || name.trim().length < 2) {
      res.status(400).json({ error: 'Category name must be at least 2 characters.' });
      return;
    }
    const clean = name.trim();
    const existing = db
      .prepare('SELECT id FROM product_categories WHERE user_id = ? AND lower(name) = lower(?)')
      .get(req.user!.id, clean);
    if (existing) {
      res.status(409).json({ error: 'Category already exists.' });
      return;
    }
    const info = db
      .prepare('INSERT INTO product_categories (user_id, name, is_default) VALUES (?, ?, 0)')
      .run(req.user!.id, clean);
    res.status(201).json({ id: Number(info.lastInsertRowid), name: clean, is_default: 0 });
  });

  app.delete('/api/categories/:id', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM product_categories WHERE id = ? AND user_id = ? AND is_default = 0').run(
      id,
      req.user!.id
    );
    res.json({ ok: true });
  });

  app.get('/api/products', requireAuth, (req: AuthedRequest, res) => {
    const products = db
      .prepare(
        `SELECT p.id, p.name, p.brand, p.category_id, COALESCE(c.name, 'Other') AS category_name,
                p.size_value, p.unit, p.barcode, p.created_at,
                COUNT(ph.id) AS purchase_count,
                MIN(ph.unit_price) AS min_price,
                MAX(ph.unit_price) AS max_price,
                ROUND(AVG(ph.unit_price), 2) AS avg_price,
                (SELECT unit_price FROM price_history ph2 WHERE ph2.product_id = p.id AND ph2.user_id = p.user_id ORDER BY ph2.recorded_date DESC, ph2.id DESC LIMIT 1) AS latest_price,
                (SELECT currency FROM price_history ph2 WHERE ph2.product_id = p.id AND ph2.user_id = p.user_id ORDER BY ph2.recorded_date DESC, ph2.id DESC LIMIT 1) AS currency,
                (SELECT recorded_date FROM price_history ph2 WHERE ph2.product_id = p.id AND ph2.user_id = p.user_id ORDER BY ph2.recorded_date DESC, ph2.id DESC LIMIT 1) AS last_purchased
         FROM products p
         LEFT JOIN product_categories c ON c.id = p.category_id
         LEFT JOIN price_history ph ON ph.product_id = p.id AND ph.user_id = p.user_id
         WHERE p.user_id = ?
         GROUP BY p.id
         ORDER BY purchase_count DESC, p.name ASC`
      )
      .all(req.user!.id);
    res.json({ products });
  });

  app.put('/api/products/:id', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const { name, brand, category_id, size_value, unit, barcode } = req.body ?? {};
    if (!name || typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ error: 'Product name is required.' });
      return;
    }
    const owned = db.prepare('SELECT id FROM products WHERE id = ? AND user_id = ?').get(id, req.user!.id);
    if (!owned) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    db.prepare(
      `UPDATE products SET name = ?, normalized_name = ?, brand = ?, category_id = ?, size_value = ?, unit = ?, barcode = ?
       WHERE id = ? AND user_id = ?`
    ).run(
      name.trim(),
      normalizeText(name),
      String(brand || '').trim(),
      category_id ? Number(category_id) : null,
      size_value !== null && size_value !== '' && size_value !== undefined ? Number(size_value) : null,
      normalizeUnit(String(unit || '')),
      String(barcode || '').trim(),
      id,
      req.user!.id
    );
    res.json({ ok: true });
  });

  app.post('/api/products/merge', requireAuth, (req: AuthedRequest, res) => {
    const { sourceId, targetId } = req.body ?? {};
    const sId = Number(sourceId);
    const tId = Number(targetId);
    if (!sId || !tId || sId === tId) {
      res.status(400).json({ error: 'Valid distinct source and target product IDs are required.' });
      return;
    }
    const source = db.prepare('SELECT * FROM products WHERE id = ? AND user_id = ?').get(sId, req.user!.id);
    const target = db.prepare('SELECT * FROM products WHERE id = ? AND user_id = ?').get(tId, req.user!.id);
    if (!source || !target) {
      res.status(404).json({ error: 'Products not found.' });
      return;
    }

    db.exec('BEGIN');
    try {
      db.prepare('UPDATE receipt_items SET product_id = ? WHERE product_id = ? AND user_id = ?').run(tId, sId, req.user!.id);
      db.prepare('UPDATE price_history SET product_id = ? WHERE product_id = ? AND user_id = ?').run(tId, sId, req.user!.id);
      db.prepare('UPDATE notifications SET product_id = ? WHERE product_id = ? AND user_id = ?').run(tId, sId, req.user!.id);
      db.prepare('DELETE FROM products WHERE id = ? AND user_id = ?').run(sId, req.user!.id);
      db.exec('COMMIT');
      res.json({ ok: true });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Merge failed.' });
    }
  });

  app.delete('/api/products/:id', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM products WHERE id = ? AND user_id = ?').run(id, req.user!.id);
    res.json({ ok: true });
  });

  // ==================== DASHBOARD, PRICE HISTORY, COMPARISON, REPORTS ====================
  app.get('/api/dashboard', requireAuth, (req: AuthedRequest, res) => {
    const snapshot = buildUserAnalyticsSnapshot(req.user!.id);
    res.json(snapshot);
  });

  app.get('/api/price-history', requireAuth, (req: AuthedRequest, res) => {
    const productId = req.query.productId ? Number(req.query.productId) : null;
    const storeName = typeof req.query.store === 'string' ? req.query.store.trim() : '';
    const dateFrom = typeof req.query.dateFrom === 'string' ? req.query.dateFrom.trim() : '';
    const dateTo = typeof req.query.dateTo === 'string' ? req.query.dateTo.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const conditions = ['ph.user_id = ?'];
    const params: Array<string | number> = [req.user!.id];

    if (productId) {
      conditions.push('ph.product_id = ?');
      params.push(productId);
    }
    if (storeName) {
      conditions.push('lower(s.name) = lower(?)');
      params.push(storeName);
    }
    if (dateFrom) {
      conditions.push('ph.recorded_date >= ?');
      params.push(dateFrom);
    }
    if (dateTo) {
      conditions.push('ph.recorded_date <= ?');
      params.push(dateTo);
    }
    if (search) {
      conditions.push('(lower(p.name) LIKE lower(?) OR lower(p.brand) LIKE lower(?))');
      params.push(`%${search}%`, `%${search}%`);
    }

    const records = db
      .prepare(
        `SELECT ph.id, ph.product_id, p.name AS product_name, p.brand, p.size_value, p.unit,
                COALESCE(c.name, 'Other') AS category_name,
                COALESCE(s.name, 'Unknown') AS store_name,
                ph.receipt_id, ph.unit_price, ph.quantity, ph.total_price, ph.currency,
                ph.is_promotion, ph.recorded_date
         FROM price_history ph
         JOIN products p ON p.id = ph.product_id
         LEFT JOIN product_categories c ON c.id = p.category_id
         LEFT JOIN stores s ON s.id = ph.store_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY ph.recorded_date ASC, ph.id ASC`
      )
      .all(...params);

    const stores = db
      .prepare('SELECT id, name FROM stores WHERE user_id = ? ORDER BY name ASC')
      .all(req.user!.id);

    res.json({ records, stores });
  });

  app.get('/api/comparison', requireAuth, (req: AuthedRequest, res) => {
    const data = buildSupermarketComparison(req.user!.id);
    res.json(data);
  });

  app.get('/api/reports', requireAuth, (req: AuthedRequest, res) => {
    const type = typeof req.query.type === 'string' ? req.query.type : 'monthly';
    const userId = req.user!.id;

    if (type === 'daily') {
      const rows = db
        .prepare(
          `SELECT purchase_date AS period, COUNT(*) AS receipts, SUM(total_amount) AS total_spent,
                  AVG(total_amount) AS avg_basket, currency
           FROM receipts WHERE user_id = ?
           GROUP BY purchase_date, currency
           ORDER BY purchase_date DESC`
        )
        .all(userId);
      res.json({ type, rows });
      return;
    }

    if (type === 'weekly') {
      const rows = db
        .prepare(
          `SELECT strftime('%Y-W%W', purchase_date) AS period, COUNT(*) AS receipts, SUM(total_amount) AS total_spent,
                  AVG(total_amount) AS avg_basket, currency
           FROM receipts WHERE user_id = ?
           GROUP BY period, currency
           ORDER BY period DESC`
        )
        .all(userId);
      res.json({ type, rows });
      return;
    }

    if (type === 'monthly') {
      const rows = db
        .prepare(
          `SELECT substr(purchase_date, 1, 7) AS period, COUNT(*) AS receipts, SUM(total_amount) AS total_spent,
                  AVG(total_amount) AS avg_basket, currency
           FROM receipts WHERE user_id = ?
           GROUP BY period, currency
           ORDER BY period DESC`
        )
        .all(userId);
      res.json({ type, rows });
      return;
    }

    if (type === 'supermarket_spending') {
      const rows = db
        .prepare(
          `SELECT store_name, COUNT(*) AS visits, SUM(total_amount) AS total_spent,
                  AVG(total_amount) AS avg_basket, MAX(purchase_date) AS last_visit, currency
           FROM receipts WHERE user_id = ?
           GROUP BY store_name, currency
           ORDER BY total_spent DESC`
        )
        .all(userId);
      res.json({ type, rows });
      return;
    }

    if (type === 'product_comparison') {
      const comp = buildSupermarketComparison(userId);
      res.json({ type, ...comp });
      return;
    }

    if (type === 'price_appreciation') {
      const snapshot = buildUserAnalyticsSnapshot(userId);
      res.json({ type, rows: snapshot.price_movers });
      return;
    }

    res.status(400).json({ error: 'Unknown report type.' });
  });

  // ==================== NOTIFICATIONS ====================
  app.get('/api/notifications', requireAuth, (req: AuthedRequest, res) => {
    const notifications = db
      .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 100')
      .all(req.user!.id);
    const unread = (
      db
        .prepare('SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0')
        .get(req.user!.id) as { count: number }
    ).count;
    res.json({ notifications, unread_count: unread });
  });

  app.patch('/api/notifications/:id/read', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(id, req.user!.id);
    res.json({ ok: true });
  });

  app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.id);
    res.json({ ok: true });
  });

  // ==================== AI SHOPPING ASSISTANT ====================
  app.post('/api/assistant/ask', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const { question, history } = req.body ?? {};
      if (!question || typeof question !== 'string' || !question.trim()) {
        res.status(400).json({ error: 'Please enter a question.' });
        return;
      }

      const userId = req.user!.id;
      const analytics = buildUserAnalyticsSnapshot(userId);
      const comparison = buildSupermarketComparison(userId);
      const recentReceipts = db
        .prepare(
          `SELECT id, store_name, purchase_date, currency, total_amount, payment_method
           FROM receipts WHERE user_id = ? ORDER BY purchase_date DESC LIMIT 30`
        )
        .all(userId);

      const itemTotals = db
        .prepare(
          `SELECT p.name AS product_name, COALESCE(c.name, 'Other') AS category,
                  COUNT(ri.id) AS purchases, SUM(ri.quantity) AS total_qty,
                  SUM(ri.total_price) AS total_spent, MIN(ri.unit_price) AS min_unit_price,
                  MAX(ri.unit_price) AS max_unit_price, AVG(ri.unit_price) AS avg_unit_price
           FROM receipt_items ri
           JOIN products p ON p.id = ri.product_id
           LEFT JOIN product_categories c ON c.id = p.category_id
           WHERE ri.user_id = ?
           GROUP BY p.id
           ORDER BY total_spent DESC
           LIMIT 50`
        )
        .all(userId);

      const sixMonthsAgo = new Date(Date.now() - 180 * 86400 * 1000).toISOString().slice(0, 10);
      const recentItemLogs = db
        .prepare(
          `SELECT p.name AS product_name, s.name AS store_name, ph.recorded_date, ph.unit_price, ph.quantity, ph.total_price, ph.currency, ph.is_promotion
           FROM price_history ph
           JOIN products p ON p.id = ph.product_id
           LEFT JOIN stores s ON s.id = ph.store_id
           WHERE ph.user_id = ? AND ph.recorded_date >= ?
           ORDER BY ph.recorded_date DESC
           LIMIT 150`
        )
        .all(userId, sixMonthsAgo);

      const context = {
        current_date: new Date().toISOString().slice(0, 10),
        analytics,
        supermarket_comparison: comparison,
        recent_receipts: recentReceipts,
        product_aggregates: itemTotals,
        last_6_months_item_history: recentItemLogs,
      };

      const answer = await askShoppingAnalyst(
        question.trim(),
        Array.isArray(history) ? history : [],
        context
      );

      res.json({ answer });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Assistant query failed.';
      res.status(500).json({ error: msg });
    }
  });

  // ==================== SETTINGS, SEEDING, BACKUP & XAMPP EXPORT ====================
  app.get('/api/settings', requireAuth, (req: AuthedRequest, res) => {
    const settings = db
      .prepare('SELECT default_currency, price_alert_threshold_pct, monthly_spend_alert_pct, updated_at FROM user_settings WHERE user_id = ?')
      .get(req.user!.id);
    res.json({ settings });
  });

  app.put('/api/settings', requireAuth, (req: AuthedRequest, res) => {
    const { default_currency, price_alert_threshold_pct, monthly_spend_alert_pct } = req.body ?? {};
    const currency = String(default_currency || 'KES').toUpperCase().slice(0, 6);
    const priceThresh = Math.max(0.5, Math.min(100, Number(price_alert_threshold_pct) || 5));
    const monthlyThresh = Math.max(1, Math.min(200, Number(monthly_spend_alert_pct) || 20));

    db.prepare(
      `UPDATE user_settings
       SET default_currency = ?, price_alert_threshold_pct = ?, monthly_spend_alert_pct = ?, updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(currency, priceThresh, monthlyThresh, req.user!.id);

    res.json({
      settings: {
        default_currency: currency,
        price_alert_threshold_pct: priceThresh,
        monthly_spend_alert_pct: monthlyThresh,
      },
    });
  });

  app.post('/api/seed-sample-data', requireAuth, (req: AuthedRequest, res) => {
    const result = seedSampleReceiptsForUser(req.user!.id);
    res.json(result);
  });

  app.get('/api/backup', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const backup = {
      exported_at: new Date().toISOString(),
      user: req.user,
      settings: db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(userId),
      categories: db.prepare('SELECT * FROM product_categories WHERE user_id = ?').all(userId),
      stores: db.prepare('SELECT * FROM stores WHERE user_id = ?').all(userId),
      products: db.prepare('SELECT * FROM products WHERE user_id = ?').all(userId),
      receipts: db.prepare('SELECT * FROM receipts WHERE user_id = ?').all(userId),
      receipt_items: db.prepare('SELECT * FROM receipt_items WHERE user_id = ?').all(userId),
      price_history: db.prepare('SELECT * FROM price_history WHERE user_id = ?').all(userId),
      notifications: db.prepare('SELECT * FROM notifications WHERE user_id = ?').all(userId),
    };
    res.setHeader('Content-Disposition', `attachment; filename="ledgerlens-backup-${new Date().toISOString().slice(0, 10)}.json"`);
    res.setHeader('Content-Type', 'application/json');
    res.send(JSON.stringify(backup, null, 2));
  });

  app.get('/api/export-xampp-bundle', requireAuth, async (_req, res) => {
    try {
      const xamppDir = path.resolve(process.cwd(), 'xampp-php-app');
      if (!fs.existsSync(xamppDir)) {
        res.status(404).json({ error: 'XAMPP PHP/MySQL package directory not found.' });
        return;
      }
      const zip = new JSZip();
      const addDir = (dir: string, zipFolder: JSZip) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            const sub = zipFolder.folder(entry.name);
            if (sub) addDir(full, sub);
          } else {
            zipFolder.file(entry.name, fs.readFileSync(full));
          }
        }
      };
      addDir(xamppDir, zip);
      const buffer = await zip.generateAsync({ type: 'nodebuffer' });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="ledgerlens-xampp-php-mysql.zip"');
      res.send(buffer);
    } catch {
      res.status(500).json({ error: 'Failed to generate XAMPP bundle zip.' });
    }
  });

  // Error handler for multer & JSON parsing
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const message = err instanceof Error ? err.message : 'Internal server error';
    res.status(400).json({ error: message });
  });

  // Vite middleware in dev, static build in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`LedgerLens server running on http://0.0.0.0:${port}`);
  });
}

startServer();
