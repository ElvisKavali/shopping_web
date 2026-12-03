import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

export const DB_PATH = path.join(DATA_DIR, 'ledgerlens.db');
export const UPLOAD_ROOT = UPLOADS_DIR;

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    reset_token_hash TEXT,
    reset_token_expires_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS user_settings (
    user_id INTEGER PRIMARY KEY,
    default_currency TEXT NOT NULL DEFAULT 'KES',
    price_alert_threshold_pct REAL NOT NULL DEFAULT 5.0,
    monthly_spend_alert_pct REAL NOT NULL DEFAULT 20.0,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS stores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    normalized_name TEXT NOT NULL,
    store_type TEXT DEFAULT 'Supermarket',
    location TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(user_id, normalized_name),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS product_categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    is_default INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(user_id, name),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    normalized_name TEXT NOT NULL,
    brand TEXT DEFAULT '',
    category_id INTEGER,
    size_value REAL,
    unit TEXT DEFAULT '',
    barcode TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (category_id) REFERENCES product_categories(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS receipts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    store_id INTEGER,
    store_name TEXT NOT NULL,
    receipt_number TEXT DEFAULT '',
    purchase_date TEXT NOT NULL,
    purchase_time TEXT DEFAULT '',
    currency TEXT NOT NULL DEFAULT 'KES',
    subtotal REAL NOT NULL DEFAULT 0,
    discount_total REAL NOT NULL DEFAULT 0,
    tax_total REAL NOT NULL DEFAULT 0,
    total_amount REAL NOT NULL,
    payment_method TEXT DEFAULT '',
    image_path TEXT DEFAULT '',
    image_mime TEXT DEFAULT '',
    file_hash TEXT DEFAULT '',
    raw_ai_json TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS receipt_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    receipt_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    product_id INTEGER,
    raw_name TEXT NOT NULL,
    quantity REAL NOT NULL DEFAULT 1,
    unit_price REAL NOT NULL,
    discount REAL NOT NULL DEFAULT 0,
    total_price REAL NOT NULL,
    is_promotion INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (receipt_id) REFERENCES receipts(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS price_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    store_id INTEGER,
    receipt_id INTEGER NOT NULL,
    receipt_item_id INTEGER NOT NULL,
    unit_price REAL NOT NULL,
    quantity REAL NOT NULL DEFAULT 1,
    total_price REAL NOT NULL,
    currency TEXT NOT NULL DEFAULT 'KES',
    is_promotion INTEGER NOT NULL DEFAULT 0,
    recorded_date TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL,
    FOREIGN KEY (receipt_id) REFERENCES receipts(id) ON DELETE CASCADE,
    FOREIGN KEY (receipt_item_id) REFERENCES receipt_items(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    product_id INTEGER,
    receipt_id INTEGER,
    store_id INTEGER,
    old_price REAL,
    new_price REAL,
    pct_change REAL,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL,
    FOREIGN KEY (receipt_id) REFERENCES receipts(id) ON DELETE CASCADE,
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL
  );

  CREATE INDEX IF NOT EXISTS idx_receipts_user_date ON receipts(user_id, purchase_date);
  CREATE INDEX IF NOT EXISTS idx_receipts_hash ON receipts(user_id, file_hash);
  CREATE INDEX IF NOT EXISTS idx_products_user_norm ON products(user_id, normalized_name);
  CREATE INDEX IF NOT EXISTS idx_price_history_user_prod_date ON price_history(user_id, product_id, recorded_date);
  CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, is_read);
`);

export const DEFAULT_CATEGORIES = [
  'Groceries',
  'Food and beverages',
  'Household products',
  'Personal care',
  'Electronics',
  'Clothing',
  'Pharmacy',
  'Cleaning products',
  'Other',
];

export function seedDefaultCategoriesForUser(userId: number): void {
  const stmt = db.prepare(
    'INSERT OR IGNORE INTO product_categories (user_id, name, is_default) VALUES (?, ?, 1)'
  );
  for (const cat of DEFAULT_CATEGORIES) {
    stmt.run(userId, cat);
  }
}

export function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s.]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeUnit(unit: string): string {
  const u = (unit || '').toLowerCase().trim();
  if (['kg', 'kgs', 'kilogram', 'kilograms'].includes(u)) return 'kg';
  if (['g', 'gm', 'gms', 'gram', 'grams'].includes(u)) return 'g';
  if (['l', 'lt', 'ltr', 'ltrs', 'liter', 'liters', 'litre', 'litres'].includes(u)) return 'l';
  if (['ml', 'mls', 'milliliter', 'milliliters', 'millilitre', 'millilitres'].includes(u)) return 'ml';
  if (['pc', 'pcs', 'piece', 'pieces', 'ea', 'each', 'unit', 'units'].includes(u)) return 'pcs';
  if (['pack', 'packs', 'pkt', 'pkts', 'packet', 'packets'].includes(u)) return 'pack';
  return u;
}

export function extractSizeAndUnitFromName(name: string): { sizeValue: number | null; unit: string } {
  const match = name.match(/(\d+(?:\.\d+)?)\s*(kgs?|kilograms?|gms?|grams?|g|ltrs?|liters?|litres?|l|mls?|ml|pcs|pieces?|packs?|pkts?)\b/i);
  if (!match) return { sizeValue: null, unit: '' };
  return {
    sizeValue: Number(match[1]),
    unit: normalizeUnit(match[2]),
  };
}
