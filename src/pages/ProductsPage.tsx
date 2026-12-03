import { useEffect, useState } from 'react';
import { Search, Edit2, GitMerge, Trash2, X } from 'lucide-react';
import { apiFetch, formatMoney } from '../api.ts';
import type { Category, ProductRecord } from '../types.ts';

interface ProductsPageProps {
  onDataChanged: () => void;
}

export default function ProductsPage({ onDataChanged }: ProductsPageProps) {
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editing, setEditing] = useState<ProductRecord | null>(null);
  const [mergeSource, setMergeSource] = useState<ProductRecord | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState<number>(0);

  async function loadData() {
    setLoading(true);
    try {
      const [prodRes, catRes] = await Promise.all([
        apiFetch<{ products: ProductRecord[] }>('/api/products'),
        apiFetch<{ categories: Category[] }>('/api/categories'),
      ]);
      setProducts(prodRes.products);
      setCategories(catRes.categories);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load products.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  async function saveEdit() {
    if (!editing) return;
    try {
      await apiFetch(`/api/products/${editing.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: editing.name,
          brand: editing.brand,
          category_id: editing.category_id,
          size_value: editing.size_value,
          unit: editing.unit,
          barcode: editing.barcode,
        }),
      });
      setEditing(null);
      await loadData();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update product.');
    }
  }

  async function confirmMerge() {
    if (!mergeSource || !mergeTargetId) return;
    try {
      await apiFetch('/api/products/merge', {
        method: 'POST',
        body: JSON.stringify({ sourceId: mergeSource.id, targetId: mergeTargetId }),
      });
      setMergeSource(null);
      setMergeTargetId(0);
      await loadData();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Merge failed.');
    }
  }

  async function deleteProduct(id: number) {
    try {
      await apiFetch(`/api/products/${id}`, { method: 'DELETE' });
      await loadData();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  }

  const filtered = products.filter((p) => {
    const matchesSearch =
      !search ||
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      (p.brand || '').toLowerCase().includes(search.toLowerCase());
    const matchesCat = categoryFilter === 'All' || p.category_name === categoryFilter;
    return matchesSearch && matchesCat;
  });

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative min-w-[220px] flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products or brands..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          >
            <option value="All">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="text-xs text-slate-500 font-mono-num">
          {filtered.length} product(s) tracked
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading product catalog...</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No products in your catalog yet. Scan a receipt to register products automatically.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-left text-xs text-slate-500">
                <tr>
                  <th className="py-3 px-4 font-medium">Product</th>
                  <th className="py-3 px-4 font-medium">Category</th>
                  <th className="py-3 px-4 font-medium">Size / Unit</th>
                  <th className="py-3 px-4 font-medium text-right">Purchases</th>
                  <th className="py-3 px-4 font-medium text-right">Latest Price</th>
                  <th className="py-3 px-4 font-medium text-right">Avg Price</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{p.name}</div>
                      {p.brand && <div className="text-xs text-slate-500">{p.brand}</div>}
                    </td>
                    <td className="py-3 px-4 text-slate-600">{p.category_name}</td>
                    <td className="py-3 px-4 font-mono-num text-slate-600">
                      {p.size_value ? `${p.size_value} ${p.unit}` : p.unit || '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-slate-700">
                      {p.purchase_count}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-slate-900">
                      {formatMoney(p.latest_price, p.currency || 'KES')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-slate-600">
                      {formatMoney(p.avg_price, p.currency || 'KES')}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setEditing({ ...p })}
                          title="Edit product"
                          className="p-1.5 text-slate-600 hover:text-slate-900 rounded hover:bg-slate-100"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMergeSource(p);
                            const firstOther = products.find((o) => o.id !== p.id);
                            setMergeTargetId(firstOther ? firstOther.id : 0);
                          }}
                          title="Merge into another product"
                          className="p-1.5 text-slate-600 hover:text-slate-900 rounded hover:bg-slate-100"
                        >
                          <GitMerge className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteProduct(p.id)}
                          title="Delete product"
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-red-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="font-display text-base font-semibold text-slate-900">Edit Product</h3>
              <button type="button" onClick={() => setEditing(null)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Canonical Name</label>
              <input
                type="text"
                value={editing.name}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Brand</label>
                <input
                  type="text"
                  value={editing.brand}
                  onChange={(e) => setEditing({ ...editing, brand: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Category</label>
                <select
                  value={editing.category_id ?? ''}
                  onChange={(e) =>
                    setEditing({ ...editing, category_id: e.target.value ? Number(e.target.value) : null })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Size Value</label>
                <input
                  type="number"
                  step="any"
                  value={editing.size_value ?? ''}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      size_value: e.target.value === '' ? null : Number(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Unit</label>
                <input
                  type="text"
                  value={editing.unit}
                  onChange={(e) => setEditing({ ...editing, unit: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveEdit}
                className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Merge Modal */}
      {mergeSource && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="font-display text-base font-semibold text-slate-900">Merge Product Records</h3>
              <button type="button" onClick={() => setMergeSource(null)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Merge <strong>{mergeSource.name}</strong> into an existing canonical product. All receipt items and price history records will be combined. Only merge products with equivalent sizes and units.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Target Product</label>
              <select
                value={mergeTargetId}
                onChange={(e) => setMergeTargetId(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              >
                {products
                  .filter((p) => p.id !== mergeSource.id)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.size_value ?? ''}{p.unit})
                    </option>
                  ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMergeSource(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmMerge}
                disabled={!mergeTargetId}
                className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg"
              >
                Confirm Merge
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
