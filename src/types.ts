export type PageId =
  | 'dashboard'
  | 'scan'
  | 'receipts'
  | 'products'
  | 'history'
  | 'comparison'
  | 'assistant'
  | 'notifications'
  | 'reports'
  | 'settings';

export interface User {
  id: number;
  fullName: string;
  email: string;
}

export interface UserSettings {
  default_currency: string;
  price_alert_threshold_pct: number;
  monthly_spend_alert_pct: number;
  updated_at?: string;
}

export interface Category {
  id: number;
  name: string;
  is_default: number;
}

export interface ExtractedItem {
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
  matched_product_id?: number | null;
}

export interface ProductMatchResult {
  match_status: 'exact_match' | 'needs_confirmation' | 'new_product';
  matched_product_id: number | null;
  matched_product_name: string | null;
  confidence: number;
  reason: string;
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

export interface ReceiptRecord {
  id: number;
  store_id: number | null;
  store_name: string;
  receipt_number: string;
  purchase_date: string;
  purchase_time: string;
  currency: string;
  subtotal: number;
  discount_total: number;
  tax_total: number;
  total_amount: number;
  payment_method: string;
  image_path: string;
  image_mime: string;
  notes: string;
  item_count?: number;
  created_at: string;
}

export interface ReceiptItemRecord {
  id: number;
  receipt_id: number;
  product_id: number | null;
  raw_name: string;
  product_name: string | null;
  brand: string | null;
  category_name: string | null;
  size_value: number | null;
  unit: string | null;
  quantity: number;
  unit_price: number;
  discount: number;
  total_price: number;
  is_promotion: number;
}

export interface ProductRecord {
  id: number;
  name: string;
  brand: string;
  category_id: number | null;
  category_name: string;
  size_value: number | null;
  unit: string;
  barcode: string;
  purchase_count: number;
  min_price: number | null;
  max_price: number | null;
  avg_price: number | null;
  latest_price: number | null;
  currency: string | null;
  last_purchased: string | null;
}

export interface PriceHistoryRecord {
  id: number;
  product_id: number;
  product_name: string;
  brand: string;
  size_value: number | null;
  unit: string;
  category_name: string;
  store_name: string;
  receipt_id: number;
  unit_price: number;
  quantity: number;
  total_price: number;
  currency: string;
  is_promotion: number;
  recorded_date: string;
}

export interface NotificationRecord {
  id: number;
  type: string;
  title: string;
  message: string;
  product_id: number | null;
  receipt_id: number | null;
  old_price: number | null;
  new_price: number | null;
  pct_change: number | null;
  is_read: number;
  created_at: string;
}

export interface DashboardData {
  currency: string;
  kpis: {
    spend_today: number;
    spend_week: number;
    spend_month: number;
    spend_all_time: number;
    receipts_count: number;
    products_purchased_qty: number;
    unique_products_count: number;
    increased_products_count: number;
    decreased_products_count: number;
    unchanged_products_count: number;
    highest_price_increase: {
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
    } | null;
  };
  most_frequent_products: Array<{
    id: number;
    name: string;
    purchase_count: number;
    total_qty: number;
    total_spent: number;
  }>;
  price_movers: Array<{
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
  }>;
  charts: {
    daily_spend: Array<{ label: string; total: number }>;
    weekly_spend: Array<{ label: string; total: number }>;
    monthly_spend: Array<{ label: string; total: number }>;
    spend_by_category: Array<{ category: string; total: number }>;
    spend_by_store: Array<{ store: string; total: number; visits: number }>;
    featured_price_histories: Array<{
      product_id: number;
      product_name: string;
      points: Array<{ date: string; price: number; store: string }>;
    }>;
    increase_vs_decrease: {
      increased: number;
      decreased: number;
      unchanged: number;
    };
  };
}

export interface ComparisonData {
  stores: string[];
  products: Array<{
    product_id: number;
    product_name: string;
    category: string;
    size_label: string;
    currency: string;
    stores: Record<string, { price: number; date: string; is_promotion: boolean }>;
    cheapest_store: string | null;
    cheapest_price: number | null;
    max_savings: number;
    store_count: number;
  }>;
}
