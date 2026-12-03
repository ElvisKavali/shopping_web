import { useEffect, useState } from 'react';
import { Search, CheckCircle2 } from 'lucide-react';
import { apiFetch, formatMoney } from '../api.ts';
import type { ComparisonData } from '../types.ts';

export default function PriceComparisonPage() {
  const [data, setData] = useState<ComparisonData | null>(null);
  const [search, setSearch] = useState('');
  const [onlyMultiStore, setOnlyMultiStore] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<ComparisonData>('/api/comparison')
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="p-8 text-center text-sm text-slate-500">Loading supermarket comparison...</div>;
  }

  if (!data || data.products.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
        No product price records yet. Scan receipts from different supermarkets to compare prices side by side.
      </div>
    );
  }

  const filtered = data.products.filter((p) => {
    const matchesSearch = !search || p.product_name.toLowerCase().includes(search.toLowerCase());
    const matchesMulti = !onlyMultiStore || p.store_count >= 2;
    return matchesSearch && matchesMulti;
  });

  const potentialTotalSavings = filtered.reduce((sum, p) => sum + (p.max_savings || 0), 0);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4 flex-1">
          <div className="relative min-w-[220px] flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products across stores..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyMultiStore}
              onChange={(e) => setOnlyMultiStore(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Show only products bought at 2+ stores</span>
          </label>
        </div>
        <div className="text-xs text-slate-600 font-mono-num">
          Unit basket spread: <strong className="text-emerald-700">{potentialTotalSavings.toFixed(2)}</strong> across matched items
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Supermarket Price Matrix (Actual Recorded Purchases)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Every price displays its exact recorded purchase date. Historical records are never presented as live store quotes.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-left text-xs text-slate-500">
              <tr>
                <th className="py-3 px-4 font-medium">Product</th>
                {data.stores.map((store) => (
                  <th key={store} className="py-3 px-4 font-medium text-right">
                    {store}
                  </th>
                ))}
                <th className="py-3 px-4 font-medium">Cheapest Recorded Option</th>
                <th className="py-3 px-4 font-medium text-right">Spread</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((row) => (
                <tr key={row.product_id} className="hover:bg-slate-50">
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-900">{row.product_name}</div>
                    <div className="text-xs text-slate-500">
                      {row.category}
                      {row.size_label ? ` · ${row.size_label}` : ''}
                    </div>
                  </td>
                  {data.stores.map((store) => {
                    const entry = row.stores[store];
                    const isCheapest = entry && row.cheapest_store === store && row.store_count >= 2;
                    return (
                      <td key={store} className="py-3 px-4 text-right font-mono-num">
                        {entry ? (
                          <div>
                            <div
                              className={
                                isCheapest ? 'font-semibold text-emerald-700' : 'text-slate-900'
                              }
                            >
                              {formatMoney(entry.price, row.currency)}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {entry.date}
                              {entry.is_promotion ? ' · Promo' : ''}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                    );
                  })}
                  <td className="py-3 px-4">
                    {row.cheapest_store ? (
                      <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {row.cheapest_store} ({formatMoney(row.cheapest_price, row.currency)})
                        </span>
                      </div>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-xs font-semibold text-emerald-700">
                    {row.max_savings > 0 ? `Save ${formatMoney(row.max_savings, row.currency)}` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
