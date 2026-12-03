import { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Database,
  TrendingUp,
  TrendingDown,
  Receipt as ReceiptIcon,
  ShoppingBag,
  ArrowUpRight,
} from 'lucide-react';
import type { ChartConfiguration } from 'chart.js';
import { apiFetch, formatMoney } from '../api.ts';
import type { DashboardData, PageId } from '../types.ts';
import ChartCanvas from '../components/ChartCanvas.tsx';

interface DashboardPageProps {
  onNavigate: (page: PageId) => void;
  onDataChanged: () => void;
}

export default function DashboardPage({ onNavigate, onDataChanged }: DashboardPageProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expensePeriod, setExpensePeriod] = useState<'daily' | 'weekly' | 'monthly'>('monthly');

  async function loadDashboard() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<DashboardData>('/api/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  async function handleLoadSampleData() {
    setSeeding(true);
    setError(null);
    try {
      await apiFetch('/api/seed-sample-data', { method: 'POST' });
      await loadDashboard();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sample receipts.');
    } finally {
      setSeeding(false);
    }
  }

  const dailyChartConfig = useMemo<ChartConfiguration | null>(() => {
    if (!data || data.charts.daily_spend.length === 0) return null;
    return {
      type: 'bar',
      data: {
        labels: data.charts.daily_spend.map((d) => d.label),
        datasets: [
          {
            label: `Daily Spend (${data.currency})`,
            data: data.charts.daily_spend.map((d) => d.total),
            backgroundColor: '#0f172a',
            borderRadius: 4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: { beginAtZero: true, grid: { color: '#f1f5f9' } },
          x: { grid: { display: false } },
        },
      },
    };
  }, [data]);

  const weeklyChartConfig = useMemo<ChartConfiguration | null>(() => {
    if (!data || data.charts.weekly_spend.length === 0) return null;
    return {
      type: 'bar',
      data: {
        labels: data.charts.weekly_spend.map((d) => d.label),
        datasets: [
          {
            label: `Weekly Spend (${data.currency})`,
            data: data.charts.weekly_spend.map((d) => d.total),
            backgroundColor: '#334155',
            borderRadius: 4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: { beginAtZero: true, grid: { color: '#f1f5f9' } },
          x: { grid: { display: false } },
        },
      },
    };
  }, [data]);

  const monthlyChartConfig = useMemo<ChartConfiguration | null>(() => {
    if (!data || data.charts.monthly_spend.length === 0) return null;
    return {
      type: 'line',
      data: {
        labels: data.charts.monthly_spend.map((d) => d.label),
        datasets: [
          {
            label: `Monthly Spend (${data.currency})`,
            data: data.charts.monthly_spend.map((d) => d.total),
            borderColor: '#0f172a',
            backgroundColor: 'rgba(15, 23, 42, 0.08)',
            fill: true,
            tension: 0.25,
            pointRadius: 4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: { beginAtZero: true, grid: { color: '#f1f5f9' } },
          x: { grid: { display: false } },
        },
      },
    };
  }, [data]);

  const productHistoryConfig = useMemo<ChartConfiguration | null>(() => {
    if (!data || data.charts.featured_price_histories.length === 0) return null;
    const allDates = Array.from(
      new Set(
        data.charts.featured_price_histories.flatMap((p) => p.points.map((pt) => pt.date))
      )
    ).sort();
    const palette = ['#0f172a', '#dc2626', '#16a34a', '#2563eb'];

    return {
      type: 'line',
      data: {
        labels: allDates,
        datasets: data.charts.featured_price_histories.map((prod, idx) => ({
          label: prod.product_name,
          data: allDates.map((dt) => {
            const match = prod.points.find((pt) => pt.date === dt);
            return match ? match.price : null;
          }),
          borderColor: palette[idx % palette.length],
          backgroundColor: palette[idx % palette.length],
          spanGaps: true,
          tension: 0.2,
          pointRadius: 4,
        })),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom' } },
        scales: {
          y: { beginAtZero: false, grid: { color: '#f1f5f9' } },
          x: { grid: { display: false } },
        },
      },
    };
  }, [data]);

  const incVsDecConfig = useMemo<ChartConfiguration | null>(() => {
    if (!data) return null;
    const { increased, decreased, unchanged } = data.charts.increase_vs_decrease;
    if (increased + decreased + unchanged === 0) return null;
    return {
      type: 'doughnut',
      data: {
        labels: ['Price Increased', 'Price Decreased', 'Unchanged'],
        datasets: [
          {
            data: [increased, decreased, unchanged],
            backgroundColor: ['#dc2626', '#16a34a', '#94a3b8'],
            borderWidth: 0,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom' } },
      },
    };
  }, [data]);

  const categoryChartConfig = useMemo<ChartConfiguration | null>(() => {
    if (!data || data.charts.spend_by_category.length === 0) return null;
    const colors = ['#0f172a', '#334155', '#475569', '#64748b', '#16a34a', '#0284c7', '#d97706', '#dc2626', '#94a3b8'];
    return {
      type: 'bar',
      data: {
        labels: data.charts.spend_by_category.map((c) => c.category),
        datasets: [
          {
            label: `Spend (${data.currency})`,
            data: data.charts.spend_by_category.map((c) => c.total),
            backgroundColor: data.charts.spend_by_category.map((_, i) => colors[i % colors.length]),
            borderRadius: 4,
          },
        ],
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { beginAtZero: true, grid: { color: '#f1f5f9' } },
          y: { grid: { display: false } },
        },
      },
    };
  }, [data]);

  const storeChartConfig = useMemo<ChartConfiguration | null>(() => {
    if (!data || data.charts.spend_by_store.length === 0) return null;
    return {
      type: 'bar',
      data: {
        labels: data.charts.spend_by_store.map((s) => s.store),
        datasets: [
          {
            label: `Spend (${data.currency})`,
            data: data.charts.spend_by_store.map((s) => s.total),
            backgroundColor: '#1e293b',
            borderRadius: 4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: { beginAtZero: true, grid: { color: '#f1f5f9' } },
          x: { grid: { display: false } },
        },
      },
    };
  }, [data]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 bg-white border border-red-200 rounded-xl text-red-700">
        {error}
      </div>
    );
  }

  if (!data || data.kpis.receipts_count === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 sm:p-12 text-center max-w-2xl mx-auto mt-6">
        <div className="w-12 h-12 rounded-xl bg-slate-900 text-white flex items-center justify-center mx-auto mb-4">
          <ReceiptIcon className="w-6 h-6" />
        </div>
        <h2 className="font-display text-2xl font-bold text-slate-900">
          Your Shopping Ledger is Ready
        </h2>
        <p className="mt-2 text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
          Scan your first shopping receipt using your camera or upload an image/PDF to automatically extract items, track historical prices, and calculate personal inflation.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            onClick={() => onNavigate('scan')}
            className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap"
          >
            <Camera className="w-4 h-4" />
            <span>Scan First Receipt</span>
          </button>
          <button
            onClick={handleLoadSampleData}
            disabled={seeding}
            className="px-5 py-2.5 bg-white hover:bg-slate-50 text-slate-900 border border-slate-300 text-sm font-semibold rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap disabled:opacity-60"
          >
            <Database className="w-4 h-4" />
            <span>{seeding ? 'Loading Sample Data...' : 'Load Sample Test Receipts'}</span>
          </button>
        </div>
      </div>
    );
  }

  const { kpis, currency } = data;
  const activeExpenseConfig =
    expensePeriod === 'daily'
      ? dailyChartConfig
      : expensePeriod === 'weekly'
        ? weeklyChartConfig
        : monthlyChartConfig;

  return (
    <div className="space-y-6">
      {/* Primary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Spent Today · This Week</div>
          <div className="mt-2 font-mono-num text-2xl font-semibold text-slate-900">
            {formatMoney(kpis.spend_today, currency)}
          </div>
          <div className="mt-2 text-xs text-slate-600 font-mono-num">
            7-day total: {formatMoney(kpis.spend_week, currency)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Spent This Month · All Time</div>
          <div className="mt-2 font-mono-num text-2xl font-semibold text-slate-900">
            {formatMoney(kpis.spend_month, currency)}
          </div>
          <div className="mt-2 text-xs text-slate-600 font-mono-num">
            Cumulative: {formatMoney(kpis.spend_all_time, currency)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Receipts Scanned · Products</div>
          <div className="mt-2 font-mono-num text-2xl font-semibold text-slate-900">
            {kpis.receipts_count} receipts
          </div>
          <div className="mt-2 text-xs text-slate-600 font-mono-num">
            {kpis.products_purchased_qty} units across {kpis.unique_products_count} products
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Tracked Price Movements</div>
          <div className="mt-2 flex items-baseline gap-4 font-mono-num">
            <span className="text-xl font-semibold text-red-600 flex items-center gap-1">
              <TrendingUp className="w-4 h-4" />
              {kpis.increased_products_count} up
            </span>
            <span className="text-xl font-semibold text-emerald-600 flex items-center gap-1">
              <TrendingDown className="w-4 h-4" />
              {kpis.decreased_products_count} down
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-600 truncate">
            {kpis.highest_price_increase
              ? `Top hike: ${kpis.highest_price_increase.product_name} (+${kpis.highest_price_increase.pct_change}%)`
              : 'No repeat price increases yet'}
          </div>
        </div>
      </div>

      {/* Highest Price Increase Spotlight + Frequent Products */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-slate-900 text-white rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="text-xs font-medium text-slate-300">Highest Recorded Price Increase</div>
            {kpis.highest_price_increase ? (
              <>
                <h3 className="mt-2 font-display text-2xl font-bold text-white">
                  {kpis.highest_price_increase.product_name}
                </h3>
                <p className="mt-1 text-sm text-slate-300">
                  {kpis.highest_price_increase.store_name} · {kpis.highest_price_increase.previous_date} to{' '}
                  {kpis.highest_price_increase.current_date}
                </p>
                <div className="mt-6 grid grid-cols-3 gap-4 border-t border-slate-800 pt-4 font-mono-num">
                  <div>
                    <div className="text-xs text-slate-400">Previous</div>
                    <div className="text-base font-semibold text-slate-200 mt-0.5">
                      {formatMoney(kpis.highest_price_increase.previous_price, currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Current</div>
                    <div className="text-base font-semibold text-white mt-0.5">
                      {formatMoney(kpis.highest_price_increase.current_price, currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Increase</div>
                    <div className="text-base font-semibold text-red-400 mt-0.5">
                      +{kpis.highest_price_increase.pct_change}%
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <p className="mt-3 text-sm text-slate-300">
                Scan multiple receipts containing the same products to surface your highest price increases.
              </p>
            )}
          </div>

          <button
            onClick={() => onNavigate('history')}
            className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-emerald-400 hover:text-emerald-300 w-fit"
          >
            <span>Inspect full price history</span>
            <ArrowUpRight className="w-4 h-4" />
          </button>
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Most Frequently Purchased Products
              </h3>
              <p className="text-xs text-slate-500">Ranked by number of recorded receipt appearances</p>
            </div>
            <ShoppingBag className="w-4 h-4 text-slate-400" />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                  <th className="pb-2.5 font-medium">Product</th>
                  <th className="pb-2.5 font-medium text-right">Purchases</th>
                  <th className="pb-2.5 font-medium text-right">Units</th>
                  <th className="pb-2.5 font-medium text-right">Total Spent</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.most_frequent_products.slice(0, 5).map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="py-2.5 font-medium text-slate-900">{item.name}</td>
                    <td className="py-2.5 text-right font-mono-num text-slate-700">{item.purchase_count}</td>
                    <td className="py-2.5 text-right font-mono-num text-slate-700">{item.total_qty}</td>
                    <td className="py-2.5 text-right font-mono-num font-medium text-slate-900">
                      {formatMoney(item.total_spent, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Expense Charts (Daily / Weekly / Monthly Switcher + All 3 Views) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Shopping Expenditure Timeline
              </h3>
              <p className="text-xs text-slate-500">
                Switch between daily, weekly, and monthly expense aggregates
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['daily', 'weekly', 'monthly'] as const).map((period) => (
                <button
                  key={period}
                  onClick={() => setExpensePeriod(period)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                    expensePeriod === period
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {period}
                </button>
              ))}
            </div>
          </div>
          {activeExpenseConfig ? (
            <ChartCanvas config={activeExpenseConfig} height={260} />
          ) : (
            <p className="text-sm text-slate-500 py-16 text-center">No expense series available yet.</p>
          )}
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Price Increases vs Decreases
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            Repeat products compared against previous purchase
          </p>
          {incVsDecConfig ? (
            <ChartCanvas config={incVsDecConfig} height={260} />
          ) : (
            <p className="text-sm text-slate-500 py-16 text-center">
              Requires at least 2 purchases of the same product.
            </p>
          )}
        </div>
      </div>

      {/* Product Price History + Category & Supermarket Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Key Product Price History
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            Unit price movement for your most frequently bought products
          </p>
          {productHistoryConfig ? (
            <ChartCanvas config={productHistoryConfig} height={260} />
          ) : (
            <p className="text-sm text-slate-500 py-16 text-center">
              Scan repeat purchases to plot price movements over time.
            </p>
          )}
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Spending by Product Category
          </h3>
          <p className="text-xs text-slate-500 mb-4">Total recorded expenditure per category</p>
          {categoryChartConfig ? (
            <ChartCanvas config={categoryChartConfig} height={260} />
          ) : (
            <p className="text-sm text-slate-500 py-16 text-center">No category spending data yet.</p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Spending by Supermarket
          </h3>
          <p className="text-xs text-slate-500 mb-4">Cumulative spend across visited retailers</p>
          {storeChartConfig ? (
            <ChartCanvas config={storeChartConfig} height={240} />
          ) : (
            <p className="text-sm text-slate-500 py-16 text-center">No store data yet.</p>
          )}
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Daily & Weekly Snapshot
          </h3>
          <p className="text-xs text-slate-500 mb-4">Weekly totals alongside daily receipts</p>
          {weeklyChartConfig ? (
            <ChartCanvas config={weeklyChartConfig} height={240} />
          ) : (
            <p className="text-sm text-slate-500 py-16 text-center">No weekly totals yet.</p>
          )}
        </div>
      </div>
    </div>
  );
}
