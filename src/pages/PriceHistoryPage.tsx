import { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { ChartConfiguration } from 'chart.js';
import { apiFetch, formatMoney } from '../api.ts';
import type { PriceHistoryRecord, ProductRecord } from '../types.ts';
import ChartCanvas from '../components/ChartCanvas.tsx';

export default function PriceHistoryPage() {
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [stores, setStores] = useState<Array<{ id: number; name: string }>>([]);
  const [records, setRecords] = useState<PriceHistoryRecord[]>([]);
  const [selectedProductId, setSelectedProductId] = useState<number | null>(null);
  const [storeFilter, setStoreFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  async function loadInitial() {
    setLoading(true);
    try {
      const prodRes = await apiFetch<{ products: ProductRecord[] }>('/api/products');
      setProducts(prodRes.products);
      const defaultId = prodRes.products.length > 0 ? prodRes.products[0].id : null;
      setSelectedProductId(defaultId);
      await loadHistory(defaultId, '', '', '', '');
    } finally {
      setLoading(false);
    }
  }

  async function loadHistory(
    prodId: number | null,
    store: string,
    from: string,
    to: string,
    q: string
  ) {
    const qs = new URLSearchParams();
    if (prodId) qs.set('productId', String(prodId));
    if (store) qs.set('store', store);
    if (from) qs.set('dateFrom', from);
    if (to) qs.set('dateTo', to);
    if (q) qs.set('search', q);

    const res = await apiFetch<{
      records: PriceHistoryRecord[];
      stores: Array<{ id: number; name: string }>;
    }>(`/api/price-history?${qs.toString()}`);
    setRecords(res.records);
    setStores(res.stores);
  }

  useEffect(() => {
    loadInitial();
  }, []);

  const stats = useMemo(() => {
    if (records.length === 0) return null;
    const prices = records.map((r) => r.unit_price);
    const currency = records[records.length - 1].currency || 'KES';
    const current = records[records.length - 1].unit_price;
    const previous = records.length >= 2 ? records[records.length - 2].unit_price : null;
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const avg = Number((prices.reduce((a, b) => a + b, 0) / prices.length).toFixed(2));
    return {
      currency,
      current,
      previous,
      min,
      max,
      avg,
      count: records.length,
    };
  }, [records]);

  const chartConfig = useMemo<ChartConfiguration | null>(() => {
    if (records.length === 0) return null;
    return {
      type: 'line',
      data: {
        labels: records.map((r) => `${r.recorded_date} (${r.store_name})`),
        datasets: [
          {
            label: `${records[0].product_name} (${records[0].currency})`,
            data: records.map((r) => r.unit_price),
            borderColor: '#0f172a',
            backgroundColor: 'rgba(15, 23, 42, 0.08)',
            fill: true,
            tension: 0.2,
            pointRadius: 5,
            pointBackgroundColor: records.map((r) => (r.is_promotion ? '#16a34a' : '#0f172a')),
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: true, position: 'bottom' },
        },
        scales: {
          y: { beginAtZero: false, grid: { color: '#f1f5f9' } },
          x: { grid: { display: false } },
        },
      },
    };
  }, [records]);

  const filteredProducts = products.filter(
    (p) => !search || p.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Search Product</label>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter product list..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Select Product</label>
          <select
            value={selectedProductId ?? ''}
            onChange={(e) => {
              const id = e.target.value ? Number(e.target.value) : null;
              setSelectedProductId(id);
              loadHistory(id, storeFilter, dateFrom, dateTo, '');
            }}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          >
            <option value="">All Products</option>
            {filteredProducts.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.purchase_count})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Supermarket</label>
          <select
            value={storeFilter}
            onChange={(e) => {
              setStoreFilter(e.target.value);
              loadHistory(selectedProductId, e.target.value, dateFrom, dateTo, '');
            }}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          >
            <option value="">All Supermarkets</option>
            {stores.map((s) => (
              <option key={s.id} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">From</label>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              loadHistory(selectedProductId, storeFilter, e.target.value, dateTo, '');
            }}
            className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">To</label>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              loadHistory(selectedProductId, storeFilter, dateFrom, e.target.value, '');
            }}
            className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
          />
        </div>
      </div>

      {/* Product Price Metrics */}
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Current Price</div>
            <div className="mt-1 font-mono-num text-lg font-semibold text-slate-900">
              {formatMoney(stats.current, stats.currency)}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Previous Price</div>
            <div className="mt-1 font-mono-num text-lg font-semibold text-slate-700">
              {formatMoney(stats.previous, stats.currency)}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Lowest Recorded</div>
            <div className="mt-1 font-mono-num text-lg font-semibold text-emerald-600">
              {formatMoney(stats.min, stats.currency)}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Highest Recorded</div>
            <div className="mt-1 font-mono-num text-lg font-semibold text-red-600">
              {formatMoney(stats.max, stats.currency)}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Average Price</div>
            <div className="mt-1 font-mono-num text-lg font-semibold text-slate-900">
              {formatMoney(stats.avg, stats.currency)}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Total Purchases</div>
            <div className="mt-1 font-mono-num text-lg font-semibold text-slate-900">
              {stats.count}
            </div>
          </div>
        </div>
      )}

      {/* Line Chart */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h3 className="font-display text-base font-semibold text-slate-900">
          Price Movement Over Time
        </h3>
        <p className="text-xs text-slate-500 mb-4">
          Green points indicate promotional or discounted purchases
        </p>
        {loading ? (
          <div className="h-64 flex items-center justify-center text-sm text-slate-500">Loading...</div>
        ) : chartConfig && selectedProductId ? (
          <ChartCanvas config={chartConfig} height={280} />
        ) : (
          <div className="py-12 text-center text-sm text-slate-500">
            Select a specific product above to plot its unit price timeline.
          </div>
        )}
      </div>

      {/* Historical Ledger */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 font-display text-sm font-semibold text-slate-900">
          Recorded Price Ledger ({records.length})
        </div>
        {records.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No price history records match your current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-left text-xs text-slate-500">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Date</th>
                  <th className="py-2.5 px-4 font-medium">Product</th>
                  <th className="py-2.5 px-4 font-medium">Supermarket</th>
                  <th className="py-2.5 px-4 font-medium text-right">Qty</th>
                  <th className="py-2.5 px-4 font-medium text-right">Unit Price</th>
                  <th className="py-2.5 px-4 font-medium text-right">Total Paid</th>
                  <th className="py-2.5 px-4 font-medium">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {records.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono-num text-slate-700 whitespace-nowrap">
                      {r.recorded_date}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{r.product_name}</td>
                    <td className="py-2.5 px-4 text-slate-700">{r.store_name}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{r.quantity}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-slate-900">
                      {formatMoney(r.unit_price, r.currency)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-slate-600">
                      {formatMoney(r.total_price, r.currency)}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-500">
                      {r.is_promotion ? 'Promotional price' : 'Standard price'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
