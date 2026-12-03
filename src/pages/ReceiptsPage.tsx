import { useEffect, useState } from 'react';
import { Search, Eye, Download, Trash2, FileSpreadsheet, FileText, X } from 'lucide-react';
import { apiFetch, formatMoney, getAuthToken } from '../api.ts';
import { downloadXlsx } from '../utils/exportExcel.ts';
import type { ReceiptItemRecord, ReceiptRecord } from '../types.ts';

interface ReceiptsPageProps {
  onDataChanged: () => void;
}

export default function ReceiptsPage({ onDataChanged }: ReceiptsPageProps) {
  const [receipts, setReceipts] = useState<ReceiptRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedReceipt, setSelectedReceipt] = useState<{
    receipt: ReceiptRecord;
    items: ReceiptItemRecord[];
  } | null>(null);
  const [imageObjectUrl, setImageObjectUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadReceipts() {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (search) qs.set('search', search);
      if (dateFrom) qs.set('dateFrom', dateFrom);
      if (dateTo) qs.set('dateTo', dateTo);
      const res = await apiFetch<{ receipts: ReceiptRecord[] }>(`/api/receipts?${qs.toString()}`);
      setReceipts(res.receipts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load receipts.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadReceipts();
  }, []);

  useEffect(() => {
    return () => {
      if (imageObjectUrl) URL.revokeObjectURL(imageObjectUrl);
    };
  }, [imageObjectUrl]);

  async function openReceiptDetail(id: number) {
    try {
      const res = await apiFetch<{ receipt: ReceiptRecord; items: ReceiptItemRecord[] }>(
        `/api/receipts/${id}`
      );
      setSelectedReceipt(res);
      if (imageObjectUrl) {
        URL.revokeObjectURL(imageObjectUrl);
        setImageObjectUrl(null);
      }
      if (res.receipt.image_path) {
        const token = getAuthToken();
        const fileRes = await fetch(`/api/receipts/${id}/file`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (fileRes.ok) {
          const blob = await fileRes.blob();
          setImageObjectUrl(URL.createObjectURL(blob));
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load receipt details.');
    }
  }

  async function deleteReceipt(id: number) {
    try {
      await apiFetch(`/api/receipts/${id}`, { method: 'DELETE' });
      if (selectedReceipt?.receipt.id === id) {
        setSelectedReceipt(null);
      }
      await loadReceipts();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete receipt.');
    }
  }

  async function downloadOriginalFile(receipt: ReceiptRecord) {
    const token = getAuthToken();
    const res = await fetch(`/api/receipts/${receipt.id}/file?download=1`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = receipt.image_path || `receipt-${receipt.id}.jpg`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportCsv() {
    const headers = ['ID', 'Store', 'Receipt Number', 'Date', 'Time', 'Currency', 'Subtotal', 'Discount', 'Tax', 'Total', 'Payment Method', 'Items'];
    const rows = receipts.map((r) => [
      r.id,
      `"${r.store_name.replace(/"/g, '""')}"`,
      `"${(r.receipt_number || '').replace(/"/g, '""')}"`,
      r.purchase_date,
      r.purchase_time,
      r.currency,
      r.subtotal,
      r.discount_total,
      r.tax_total,
      r.total_amount,
      `"${(r.payment_method || '').replace(/"/g, '""')}"`,
      r.item_count ?? 0,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ledgerlens-receipts-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportExcel() {
    downloadXlsx(
      receipts.map((r) => ({
        ID: r.id,
        Store: r.store_name,
        Receipt_Number: r.receipt_number,
        Date: r.purchase_date,
        Currency: r.currency,
        Subtotal: r.subtotal,
        Discount: r.discount_total,
        Tax: r.tax_total,
        Total: r.total_amount,
        Payment_Method: r.payment_method,
        Items_Count: r.item_count ?? 0,
      })),
      'Receipts',
      `ledgerlens-receipts-${new Date().toISOString().slice(0, 10)}.xlsx`
    );
  }

  return (
    <div className="space-y-6">
      {/* Search & Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-end gap-3 flex-1">
          <div className="min-w-[200px] flex-1">
            <label className="block text-xs font-medium text-slate-600 mb-1">Search Supermarket or Receipt #</label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadReceipts()}
                placeholder="Naivas, Carrefour, NV-2026..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">From Date</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">To Date</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
            />
          </div>
          <button
            type="button"
            onClick={loadReceipts}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg whitespace-nowrap"
          >
            Apply Filters
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportCsv}
            disabled={receipts.length === 0}
            className="px-3 py-2 border border-slate-300 hover:bg-slate-50 disabled:opacity-50 text-slate-800 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={exportExcel}
            disabled={receipts.length === 0}
            className="px-3 py-2 border border-slate-300 hover:bg-slate-50 disabled:opacity-50 text-slate-800 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>
      )}

      {/* Receipts Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading receipts...</div>
        ) : receipts.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No receipts found matching your criteria.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-left text-xs text-slate-500">
                <tr>
                  <th className="py-3 px-4 font-medium">Date</th>
                  <th className="py-3 px-4 font-medium">Supermarket / Store</th>
                  <th className="py-3 px-4 font-medium">Receipt #</th>
                  <th className="py-3 px-4 font-medium">Payment</th>
                  <th className="py-3 px-4 font-medium text-right">Items</th>
                  <th className="py-3 px-4 font-medium text-right">Total Paid</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {receipts.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono-num text-slate-700 whitespace-nowrap">
                      {r.purchase_date}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900">{r.store_name}</td>
                    <td className="py-3 px-4 font-mono-num text-slate-500">
                      {r.receipt_number || '—'}
                    </td>
                    <td className="py-3 px-4 text-slate-600">{r.payment_method || '—'}</td>
                    <td className="py-3 px-4 text-right font-mono-num text-slate-700">
                      {r.item_count ?? 0}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-slate-900 whitespace-nowrap">
                      {formatMoney(r.total_amount, r.currency)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openReceiptDetail(r.id)}
                          title="View items & image"
                          className="p-1.5 text-slate-600 hover:text-slate-900 rounded hover:bg-slate-100"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {r.image_path && (
                          <button
                            type="button"
                            onClick={() => downloadOriginalFile(r)}
                            title="Download original receipt"
                            className="p-1.5 text-slate-600 hover:text-slate-900 rounded hover:bg-slate-100"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => deleteReceipt(r.id)}
                          title="Delete receipt"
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

      {/* Receipt Detail Drawer / Modal */}
      {selectedReceipt && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-4xl w-full max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4 mb-5">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  {selectedReceipt.receipt.store_name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 font-mono-num">
                  {selectedReceipt.receipt.purchase_date}
                  {selectedReceipt.receipt.purchase_time ? ` ${selectedReceipt.receipt.purchase_time}` : ''} ·{' '}
                  {selectedReceipt.receipt.receipt_number || `Receipt #${selectedReceipt.receipt.id}`} ·{' '}
                  {selectedReceipt.receipt.payment_method || 'Payment N/A'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-slate-500">
                      <th className="pb-2 font-medium">Product</th>
                      <th className="pb-2 font-medium text-right">Qty</th>
                      <th className="pb-2 font-medium text-right">Unit</th>
                      <th className="pb-2 font-medium text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedReceipt.items.map((it) => (
                      <tr key={it.id}>
                        <td className="py-2">
                          <div className="font-medium text-slate-900">
                            {it.product_name || it.raw_name}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {it.category_name || 'Other'}
                            {it.is_promotion ? ' · Promo' : ''}
                          </div>
                        </td>
                        <td className="py-2 text-right font-mono-num">{it.quantity}</td>
                        <td className="py-2 text-right font-mono-num">
                          {formatMoney(it.unit_price, selectedReceipt.receipt.currency)}
                        </td>
                        <td className="py-2 text-right font-mono-num font-semibold">
                          {formatMoney(it.total_price, selectedReceipt.receipt.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="mt-4 border-t border-slate-200 pt-3 space-y-1 text-xs font-mono-num">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal</span>
                    <span>{formatMoney(selectedReceipt.receipt.subtotal, selectedReceipt.receipt.currency)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Discount</span>
                    <span>{formatMoney(selectedReceipt.receipt.discount_total, selectedReceipt.receipt.currency)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>VAT / Tax</span>
                    <span>{formatMoney(selectedReceipt.receipt.tax_total, selectedReceipt.receipt.currency)}</span>
                  </div>
                  <div className="flex justify-between text-sm font-semibold text-slate-900 pt-1">
                    <span>Total Paid</span>
                    <span>{formatMoney(selectedReceipt.receipt.total_amount, selectedReceipt.receipt.currency)}</span>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5">
                <div className="text-xs font-medium text-slate-600 mb-2">Original Receipt Image / Document</div>
                {imageObjectUrl ? (
                  selectedReceipt.receipt.image_mime === 'application/pdf' ? (
                    <div className="border border-slate-200 rounded-lg p-6 text-center bg-slate-50">
                      <FileText className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                      <p className="text-xs text-slate-600 mb-3">PDF Receipt Attached</p>
                      <button
                        type="button"
                        onClick={() => downloadOriginalFile(selectedReceipt.receipt)}
                        className="px-3 py-1.5 bg-slate-900 text-white text-xs font-medium rounded-lg"
                      >
                        Download PDF
                      </button>
                    </div>
                  ) : (
                    <img
                      src={imageObjectUrl}
                      alt="Original receipt"
                      className="w-full max-h-96 object-contain border border-slate-200 rounded-lg bg-slate-50"
                    />
                  )
                ) : (
                  <div className="border border-slate-200 rounded-lg p-6 text-center text-xs text-slate-500 bg-slate-50">
                    No original image attached to this record.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
