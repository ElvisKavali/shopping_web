import { useEffect, useState } from 'react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { FileText, FileSpreadsheet, Download } from 'lucide-react';
import { apiFetch, formatMoney } from '../api.ts';
import { downloadXlsx } from '../utils/exportExcel.ts';

type ReportType =
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'product_comparison'
  | 'supermarket_spending'
  | 'price_appreciation';

const REPORT_TABS: Array<{ id: ReportType; label: string }> = [
  { id: 'daily', label: 'Daily Shopping' },
  { id: 'weekly', label: 'Weekly Shopping' },
  { id: 'monthly', label: 'Monthly Shopping' },
  { id: 'product_comparison', label: 'Product Comparison' },
  { id: 'supermarket_spending', label: 'Supermarket Spending' },
  { id: 'price_appreciation', label: 'Price Appreciation' },
];

export default function ReportsPage() {
  const [reportType, setReportType] = useState<ReportType>('monthly');
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [compData, setCompData] = useState<{
    stores: string[];
    products: Array<Record<string, unknown>>;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  async function loadReport(type: ReportType) {
    setLoading(true);
    try {
      const res = await apiFetch<Record<string, unknown>>(`/api/reports?type=${type}`);
      if (type === 'product_comparison') {
        setCompData({
          stores: (res.stores as string[]) || [],
          products: (res.products as Array<Record<string, unknown>>) || [],
        });
        setRows([]);
      } else {
        setCompData(null);
        setRows((res.rows as Array<Record<string, unknown>>) || []);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadReport(reportType);
  }, [reportType]);

  function getFlatExportRows(): Array<Record<string, string | number>> {
    if (reportType === 'product_comparison' && compData) {
      return compData.products.map((p) => {
        const storesObj = (p.stores as Record<string, { price: number; date: string }>) || {};
        const row: Record<string, string | number> = {
          Product: String(p.product_name || ''),
          Category: String(p.category || ''),
          Currency: String(p.currency || ''),
        };
        for (const st of compData.stores) {
          row[st] = storesObj[st] ? `${storesObj[st].price} (${storesObj[st].date})` : '—';
        }
        row['Cheapest Store'] = String(p.cheapest_store || '—');
        row['Max Savings'] = Number(p.max_savings || 0);
        return row;
      });
    }
    return rows.map((r) => {
      const clean: Record<string, string | number> = {};
      for (const [k, v] of Object.entries(r)) {
        if (k === 'product_id') continue;
        clean[k] = typeof v === 'number' ? Number(v.toFixed(2)) : String(v ?? '');
      }
      return clean;
    });
  }

  function exportCsv() {
    const flat = getFlatExportRows();
    if (flat.length === 0) return;
    const headers = Object.keys(flat[0]);
    const csvLines = [
      headers.join(','),
      ...flat.map((row) =>
        headers.map((h) => `"${String(row[h] ?? '').replace(/"/g, '""')}"`).join(',')
      ),
    ];
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ledgerlens-${reportType}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportExcel() {
    const flat = getFlatExportRows();
    if (flat.length === 0) return;
    downloadXlsx(
      flat,
      'Report',
      `ledgerlens-${reportType}-${new Date().toISOString().slice(0, 10)}.xlsx`
    );
  }

  function exportPdf() {
    const flat = getFlatExportRows();
    if (flat.length === 0) return;
    const doc = new jsPDF({ orientation: 'landscape' });
    const title = REPORT_TABS.find((t) => t.id === reportType)?.label || 'Shopping Report';
    doc.setFontSize(14);
    doc.text(`LedgerLens — ${title} Report`, 14, 16);
    doc.setFontSize(9);
    doc.text(`Generated on ${new Date().toISOString().slice(0, 10)}`, 14, 22);

    const headers = Object.keys(flat[0]);
    const body = flat.map((r) => headers.map((h) => String(r[h] ?? '')));

    autoTable(doc, {
      head: [headers],
      body,
      startY: 28,
      styles: { fontSize: 8 },
      headStyles: { fillColor: [15, 23, 42] },
    });

    doc.save(`ledgerlens-${reportType}-${new Date().toISOString().slice(0, 10)}.pdf`);
  }

  const flatRows = getFlatExportRows();

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {REPORT_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setReportType(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                reportType === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportCsv}
            disabled={flatRows.length === 0}
            className="px-3 py-2 border border-slate-300 hover:bg-slate-50 disabled:opacity-50 text-slate-800 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={exportExcel}
            disabled={flatRows.length === 0}
            className="px-3 py-2 border border-slate-300 hover:bg-slate-50 disabled:opacity-50 text-slate-800 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={exportPdf}
            disabled={flatRows.length === 0}
            className="px-3 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Generating report...</div>
        ) : flatRows.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No shopping records available for this report yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-left text-xs text-slate-500">
                <tr>
                  {Object.keys(flatRows[0]).map((col) => (
                    <th key={col} className="py-3 px-4 font-medium capitalize">
                      {col.replace(/_/g, ' ')}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {flatRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    {Object.entries(row).map(([k, val]) => {
                      const isPct = k === 'pct_change';
                      const num = typeof val === 'number' ? val : null;
                      return (
                        <td
                          key={k}
                          className={`py-3 px-4 font-mono-num ${
                            isPct && num !== null
                              ? num > 0
                                ? 'text-red-600 font-semibold'
                                : num < 0
                                  ? 'text-emerald-600 font-semibold'
                                  : 'text-slate-600'
                              : 'text-slate-800'
                          }`}
                        >
                          {isPct && num !== null
                            ? `${num > 0 ? '+' : ''}${num}%`
                            : typeof val === 'number' &&
                                (k.includes('spent') || k.includes('price') || k.includes('basket'))
                              ? formatMoney(val, String(row.currency || 'KES'))
                              : String(val)}
                        </td>
                      );
                    })}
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
