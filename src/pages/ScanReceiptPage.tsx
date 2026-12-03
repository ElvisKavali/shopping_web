import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Camera,
  Upload,
  FileText,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Trash2,
  Sparkles,
  TrendingUp,
  TrendingDown,
  Minus,
} from 'lucide-react';
import { apiFetch, formatMoney } from '../api.ts';
import type {
  Category,
  ExtractedItem,
  ItemComparisonResult,
  PageId,
  ProductMatchResult,
} from '../types.ts';

interface ScanReceiptPageProps {
  onNavigate: (page: PageId) => void;
  onDataChanged: () => void;
}

interface ScanResponse {
  extracted: {
    store: string;
    store_type: string;
    date: string;
    time: string;
    receipt_number: string;
    currency: string;
    payment_method: string;
    subtotal: number;
    discount_total: number;
    tax_total: number;
    total: number;
    confidence_notes: string;
    items: ExtractedItem[];
  };
  matches: ProductMatchResult[];
  catalog: Array<{ id: number; name: string; brand: string; size_value: number | null; unit: string }>;
  upload: {
    image_path: string;
    image_mime: string;
    file_hash: string;
  };
  duplicate_warning: {
    id: number;
    store_name: string;
    purchase_date: string;
    total_amount: number;
    reason: string;
  } | null;
}

export default function ScanReceiptPage({ onNavigate, onDataChanged }: ScanReceiptPageProps) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Camera state
  const [cameraOpen, setCameraOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Review state
  const [scanResult, setScanResult] = useState<ScanResponse | null>(null);
  const [storeName, setStoreName] = useState('');
  const [storeType, setStoreType] = useState('Supermarket');
  const [purchaseDate, setPurchaseDate] = useState('');
  const [purchaseTime, setPurchaseTime] = useState('');
  const [receiptNumber, setReceiptNumber] = useState('');
  const [currency, setCurrency] = useState('KES');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [subtotal, setSubtotal] = useState(0);
  const [discountTotal, setDiscountTotal] = useState(0);
  const [taxTotal, setTaxTotal] = useState(0);
  const [totalAmount, setTotalAmount] = useState(0);
  const [items, setItems] = useState<ExtractedItem[]>([]);
  const [matches, setMatches] = useState<ProductMatchResult[]>([]);
  const [forceDuplicate, setForceDuplicate] = useState(false);
  const [notes, setNotes] = useState('');

  // Post-save result
  const [savedResult, setSavedResult] = useState<{
    receipt_id: number;
    comparisons: ItemComparisonResult[];
    alerts_created: number;
  } | null>(null);

  useEffect(() => {
    apiFetch<{ categories: Category[] }>('/api/categories')
      .then((res) => setCategories(res.categories))
      .catch(() => {});
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      stopCamera();
    };
  }, [previewUrl]);

  function stopCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  }

  async function startCamera() {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      setError('Camera permission denied or unavailable. You can upload an image or PDF instead.');
    }
  }

  function capturePhoto() {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 960;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `receipt-capture-${Date.now()}.jpg`, { type: 'image/jpeg' });
        handleFilePicked(file);
        stopCamera();
      },
      'image/jpeg',
      0.92
    );
  }

  function handleFilePicked(file: File) {
    setError(null);
    setSavedResult(null);
    setScanResult(null);
    setSelectedFile(file);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (file.type.startsWith('image/')) {
      setPreviewUrl(URL.createObjectURL(file));
    } else {
      setPreviewUrl(null);
    }
  }

  function onFileInputChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) handleFilePicked(file);
  }

  // Creates an authentic synthetic supermarket receipt image in-memory so users can test live AI OCR immediately
  async function generateAndScanTestReceiptImage() {
    const canvas = document.createElement('canvas');
    canvas.width = 560;
    canvas.height = 760;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#111827';
    ctx.font = 'bold 24px monospace';
    ctx.fillText('NAIVAS SUPERMARKET LTD', 95, 55);
    ctx.font = '15px monospace';
    ctx.fillText('WESTLANDS BRANCH - NAIROBI', 140, 82);
    ctx.fillText('PIN: P051234567X   TEL: 0700-123-456', 100, 108);
    ctx.fillText('--------------------------------------------', 40, 134);
    ctx.fillText(`DATE: 2026-12-01   TIME: 14:32`, 40, 162);
    ctx.fillText(`RECEIPT NO: NV-2026-55412`, 40, 188);
    ctx.fillText('--------------------------------------------', 40, 214);
    ctx.fillText('ITEM                   QTY   UNIT     TOTAL', 40, 240);
    ctx.fillText('--------------------------------------------', 40, 262);

    const lines = [
      ['Kabras Sugar 2kg', '1', '335.00', '335.00'],
      ['Cooking Oil 1L', '2', '290.00', '580.00'],
      ['Brookside Milk 500ml', '2', '75.00', '150.00'],
      ['Basmati Rice 2kg', '1', '540.00', '540.00'],
      ['Colgate Toothpaste 100ml', '1', '210.00', '210.00'],
    ];

    let y = 294;
    for (const [name, qty, unit, tot] of lines) {
      ctx.fillText(name.padEnd(23, ' ') + qty.padEnd(5, ' ') + unit.padEnd(9, ' ') + tot, 40, y);
      y += 34;
    }

    ctx.fillText('--------------------------------------------', 40, y + 10);
    ctx.fillText('SUBTOTAL:                           1815.00', 40, y + 40);
    ctx.fillText('DISCOUNT (PROMO):                    -45.00', 40, y + 70);
    ctx.fillText('VAT 16% INCL:                        244.14', 40, y + 100);
    ctx.font = 'bold 20px monospace';
    ctx.fillText('TOTAL PAID (KES):        1,770.00', 40, y + 145);
    ctx.font = '15px monospace';
    ctx.fillText('PAYMENT METHOD: M-PESA PAYBILL', 40, y + 185);
    ctx.fillText('THANK YOU FOR SHOPPING WITH US!', 120, y + 230);

    canvas.toBlob(async (blob) => {
      if (!blob) return;
      const file = new File([blob], 'sample-naivas-receipt.png', { type: 'image/png' });
      handleFilePicked(file);
      await runScan(file);
    }, 'image/png');
  }

  async function runScan(overrideFile?: File) {
    const fileToScan = overrideFile ?? selectedFile;
    if (!fileToScan) {
      setError('Please select or capture a receipt image or PDF first.');
      return;
    }

    setScanning(true);
    setError(null);
    setSavedResult(null);

    try {
      const formData = new FormData();
      formData.append('receipt', fileToScan);
      const res = await apiFetch<ScanResponse>('/api/receipts/scan', {
        method: 'POST',
        body: formData,
      });

      setScanResult(res);
      setStoreName(res.extracted.store);
      setStoreType(res.extracted.store_type || 'Supermarket');
      setPurchaseDate(res.extracted.date || new Date().toISOString().slice(0, 10));
      setPurchaseTime(res.extracted.time || '');
      setReceiptNumber(res.extracted.receipt_number || '');
      setCurrency(res.extracted.currency || 'KES');
      setPaymentMethod(res.extracted.payment_method || '');
      setSubtotal(res.extracted.subtotal || 0);
      setDiscountTotal(res.extracted.discount_total || 0);
      setTaxTotal(res.extracted.tax_total || 0);
      setTotalAmount(res.extracted.total || 0);
      setMatches(res.matches);
      setForceDuplicate(false);
      setNotes('');

      const hydratedItems = res.extracted.items.map((item, idx) => {
        const match = res.matches[idx];
        return {
          ...item,
          matched_product_id:
            match && match.match_status === 'exact_match' ? match.matched_product_id : null,
        };
      });
      setItems(hydratedItems);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI receipt scanning failed.');
    } finally {
      setScanning(false);
    }
  }

  function updateItem(idx: number, patch: Partial<ExtractedItem>) {
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== idx) return it;
        const next = { ...it, ...patch };
        if (patch.quantity !== undefined || patch.unit_price !== undefined || patch.discount !== undefined) {
          next.total_price = Number(
            Math.max(0, next.quantity * next.unit_price - (next.discount || 0)).toFixed(2)
          );
        }
        return next;
      })
    );
  }

  function addEmptyItem() {
    setItems((prev) => [
      ...prev,
      {
        raw_name: '',
        canonical_name: '',
        brand: '',
        category: 'Groceries',
        size_value: null,
        unit: '',
        quantity: 1,
        unit_price: 0,
        discount: 0,
        total_price: 0,
        is_promotion: false,
        uncertainty_note: '',
        matched_product_id: null,
      },
    ]);
    setMatches((prev) => [
      ...prev,
      {
        match_status: 'new_product',
        matched_product_id: null,
        matched_product_name: null,
        confidence: 1,
        reason: 'Manually added item',
      },
    ]);
  }

  function removeItem(idx: number) {
    setItems((prev) => prev.filter((_, i) => i !== idx));
    setMatches((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleConfirmAndSave() {
    if (!scanResult) return;
    if (!storeName.trim() || !purchaseDate || items.length === 0) {
      setError('Store name, purchase date, and at least one item are required.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const payload = {
        store_name: storeName.trim(),
        store_type: storeType,
        receipt_number: receiptNumber.trim(),
        purchase_date: purchaseDate,
        purchase_time: purchaseTime,
        currency: currency.toUpperCase(),
        subtotal: Number(subtotal) || 0,
        discount_total: Number(discountTotal) || 0,
        tax_total: Number(taxTotal) || 0,
        total_amount: Number(totalAmount) || items.reduce((s, i) => s + Number(i.total_price || 0), 0),
        payment_method: paymentMethod,
        image_path: scanResult.upload.image_path,
        image_mime: scanResult.upload.image_mime,
        file_hash: scanResult.upload.file_hash,
        raw_ai_json: JSON.stringify(scanResult.extracted),
        notes,
        force_duplicate: forceDuplicate,
        items: items.map((it) => ({
          ...it,
          raw_name: it.raw_name || it.canonical_name,
          canonical_name: it.canonical_name || it.raw_name,
        })),
      };

      const res = await apiFetch<{
        receipt_id: number;
        comparisons: ItemComparisonResult[];
        alerts_created: number;
      }>('/api/receipts', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      setSavedResult(res);
      setScanResult(null);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save receipt.');
    } finally {
      setSaving(false);
    }
  }

  const uncertainCount = matches.filter(
    (m, idx) => m.match_status === 'needs_confirmation' && items[idx]?.matched_product_id === undefined
  ).length;

  return (
    <div className="space-y-6">
      {/* Step 1: Capture / Upload Card */}
      {!scanResult && !savedResult && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Capture or Upload Receipt
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              Supports supermarket, grocery, pharmacy, hardware, and electronics receipts as JPG, PNG, WEBP, or PDF.
            </p>

            {error && (
              <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
                {error}
              </div>
            )}

            {/* Camera Viewfinder */}
            {cameraOpen && (
              <div className="mt-4 border border-slate-300 rounded-xl overflow-hidden bg-slate-950">
                <video ref={videoRef} playsInline muted className="w-full max-h-96 object-contain" />
                <div className="p-3 bg-slate-900 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white"
                  >
                    Cancel Camera
                  </button>
                  <button
                    type="button"
                    onClick={capturePhoto}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg"
                  >
                    Capture Receipt Photo
                  </button>
                </div>
              </div>
            )}

            {/* Upload Dropzone */}
            {!cameraOpen && (
              <div className="mt-5 border-2 border-dashed border-slate-300 rounded-xl p-8 text-center bg-slate-50">
                <Upload className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                <p className="text-sm font-medium text-slate-800">
                  {selectedFile ? selectedFile.name : 'Choose a receipt photo or PDF file'}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Maximum size 12 MB · Extracted details always open in a review screen before saving
                </p>

                <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                  <label className="cursor-pointer px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap">
                    <FileText className="w-4 h-4" />
                    <span>Browse Image / PDF</span>
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      onChange={onFileInputChange}
                      className="hidden"
                    />
                  </label>

                  <label className="cursor-pointer px-4 py-2 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-2 md:hidden whitespace-nowrap">
                    <Camera className="w-4 h-4" />
                    <span>Phone Camera</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={onFileInputChange}
                      className="hidden"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={startCamera}
                    className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap"
                  >
                    <Camera className="w-4 h-4" />
                    <span>Use Camera</span>
                  </button>
                </div>
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={generateAndScanTestReceiptImage}
                disabled={scanning}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 underline"
              >
                Test live AI OCR with a generated sample receipt image
              </button>

              <button
                type="button"
                onClick={() => runScan()}
                disabled={!selectedFile || scanning}
                className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4" />
                <span>{scanning ? 'Extracting with AI Vision...' : 'Extract Receipt Data'}</span>
              </button>
            </div>
          </div>

          {/* Preview Panel */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
            <h3 className="font-display text-sm font-semibold text-slate-900 mb-3">
              Receipt Preview
            </h3>
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="Selected receipt preview"
                className="w-full max-h-[440px] object-contain rounded-lg border border-slate-200 bg-slate-50"
              />
            ) : selectedFile?.type === 'application/pdf' ? (
              <div className="flex-1 flex flex-col items-center justify-center border border-slate-200 rounded-lg bg-slate-50 p-8 text-center">
                <FileText className="w-10 h-10 text-slate-400 mb-2" />
                <p className="text-sm font-medium text-slate-800">{selectedFile.name}</p>
                <p className="text-xs text-slate-500 mt-1">PDF document ready for AI extraction</p>
              </div>
            ) : (
              <div className="flex-1 flex items-center justify-center border border-slate-200 rounded-lg bg-slate-50 p-8 text-center text-sm text-slate-500">
                Capture or select a receipt to preview it before running AI extraction.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Step 2: Review & Confirmation Screen */}
      {scanResult && (
        <div className="space-y-6">
          {scanResult.duplicate_warning && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-semibold text-amber-900">
                    Possible Duplicate Receipt Detected
                  </h3>
                  <p className="text-sm text-amber-800 mt-0.5">
                    {scanResult.duplicate_warning.reason} (Existing record: {scanResult.duplicate_warning.store_name} on{' '}
                    {scanResult.duplicate_warning.purchase_date})
                  </p>
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-amber-900 whitespace-nowrap cursor-pointer">
                <input
                  type="checkbox"
                  checked={forceDuplicate}
                  onChange={(e) => setForceDuplicate(e.target.checked)}
                  className="rounded border-amber-400"
                />
                <span>Save anyway</span>
              </label>
            </div>
          )}

          {error && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 mb-5">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Review Extracted Receipt Details
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Verify store metadata, confirm product matches, and correct any quantities or prices before saving.
                  {scanResult.extracted.confidence_notes
                    ? ` AI note: ${scanResult.extracted.confidence_notes}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setScanResult(null)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-300 rounded-lg"
              >
                Scan Different Receipt
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Store / Merchant</label>
                <input
                  type="text"
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Purchase Date</label>
                <input
                  type="date"
                  value={purchaseDate}
                  onChange={(e) => setPurchaseDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Receipt Number</label>
                <input
                  type="text"
                  value={receiptNumber}
                  onChange={(e) => setReceiptNumber(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Currency & Payment</label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                    maxLength={5}
                    className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
                  />
                  <input
                    type="text"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    placeholder="M-Pesa / Card"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Subtotal</label>
                <input
                  type="number"
                  step="0.01"
                  value={subtotal}
                  onChange={(e) => setSubtotal(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Total Discount</label>
                <input
                  type="number"
                  step="0.01"
                  value={discountTotal}
                  onChange={(e) => setDiscountTotal(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">VAT / Tax</label>
                <input
                  type="number"
                  step="0.01"
                  value={taxTotal}
                  onChange={(e) => setTaxTotal(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Total Paid</label>
                <input
                  type="number"
                  step="0.01"
                  value={totalAmount}
                  onChange={(e) => setTotalAmount(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono-num font-semibold border border-slate-900 rounded-lg bg-slate-50"
                />
              </div>
            </div>

            {/* Line Items Table + Product Match Confirmation */}
            <div className="mt-6">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Extracted Items & Product Recognition ({items.length})
                  </h3>
                  {uncertainCount > 0 && (
                    <p className="text-xs text-amber-700 mt-0.5">
                      {uncertainCount} item(s) have suggested catalog matches requiring your confirmation.
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={addEmptyItem}
                  className="px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Item</span>
                </button>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-left">
                    <tr>
                      <th className="p-2.5 font-medium">Product Name</th>
                      <th className="p-2.5 font-medium">Catalog Match</th>
                      <th className="p-2.5 font-medium">Category</th>
                      <th className="p-2.5 font-medium">Size / Unit</th>
                      <th className="p-2.5 font-medium text-right">Qty</th>
                      <th className="p-2.5 font-medium text-right">Unit Price</th>
                      <th className="p-2.5 font-medium text-right">Total</th>
                      <th className="p-2.5 font-medium text-center">Promo</th>
                      <th className="p-2.5 font-medium"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {items.map((item, idx) => {
                      const match = matches[idx];
                      const needsConfirm = match?.match_status === 'needs_confirmation';
                      return (
                        <tr key={idx} className={needsConfirm ? 'bg-amber-50/40' : 'bg-white'}>
                          <td className="p-2 min-w-[180px]">
                            <input
                              type="text"
                              value={item.canonical_name}
                              onChange={(e) => updateItem(idx, { canonical_name: e.target.value })}
                              className="w-full px-2 py-1.5 border border-slate-300 rounded text-xs font-medium text-slate-900"
                            />
                            {item.raw_name && item.raw_name !== item.canonical_name && (
                              <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                                Receipt text: {item.raw_name}
                              </div>
                            )}
                          </td>
                          <td className="p-2 min-w-[190px]">
                            <select
                              value={item.matched_product_id ?? ''}
                              onChange={(e) =>
                                updateItem(idx, {
                                  matched_product_id: e.target.value ? Number(e.target.value) : null,
                                })
                              }
                              className={`w-full px-2 py-1.5 border rounded text-xs ${
                                needsConfirm && !item.matched_product_id
                                  ? 'border-amber-400 bg-amber-50'
                                  : 'border-slate-300'
                              }`}
                            >
                              <option value="">Create as new product</option>
                              {scanResult.catalog.map((p) => (
                                <option key={p.id} value={p.id}>
                                  Link: {p.name}
                                </option>
                              ))}
                            </select>
                            {needsConfirm && match.matched_product_name && (
                              <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-amber-800">
                                <span>Suggested: {match.matched_product_name}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateItem(idx, { matched_product_id: match.matched_product_id })
                                  }
                                  className="underline font-semibold text-slate-900 shrink-0"
                                >
                                  Confirm Match
                                </button>
                              </div>
                            )}
                          </td>
                          <td className="p-2 min-w-[130px]">
                            <select
                              value={item.category}
                              onChange={(e) => updateItem(idx, { category: e.target.value })}
                              className="w-full px-2 py-1.5 border border-slate-300 rounded text-xs"
                            >
                              {categories.map((c) => (
                                <option key={c.id} value={c.name}>
                                  {c.name}
                                </option>
                              ))}
                              {!categories.some((c) => c.name === item.category) && (
                                <option value={item.category}>{item.category}</option>
                              )}
                            </select>
                          </td>
                          <td className="p-2 min-w-[115px]">
                            <div className="flex gap-1">
                              <input
                                type="number"
                                step="any"
                                value={item.size_value ?? ''}
                                onChange={(e) =>
                                  updateItem(idx, {
                                    size_value: e.target.value === '' ? null : Number(e.target.value),
                                  })
                                }
                                placeholder="Size"
                                className="w-14 px-1.5 py-1.5 border border-slate-300 rounded font-mono-num"
                              />
                              <input
                                type="text"
                                value={item.unit}
                                onChange={(e) => updateItem(idx, { unit: e.target.value })}
                                placeholder="kg/ml"
                                className="w-12 px-1.5 py-1.5 border border-slate-300 rounded"
                              />
                            </div>
                          </td>
                          <td className="p-2 w-16">
                            <input
                              type="number"
                              step="any"
                              value={item.quantity}
                              onChange={(e) => updateItem(idx, { quantity: Number(e.target.value) })}
                              className="w-full px-2 py-1.5 border border-slate-300 rounded text-right font-mono-num"
                            />
                          </td>
                          <td className="p-2 w-24">
                            <input
                              type="number"
                              step="0.01"
                              value={item.unit_price}
                              onChange={(e) => updateItem(idx, { unit_price: Number(e.target.value) })}
                              className="w-full px-2 py-1.5 border border-slate-300 rounded text-right font-mono-num"
                            />
                          </td>
                          <td className="p-2 w-24">
                            <input
                              type="number"
                              step="0.01"
                              value={item.total_price}
                              onChange={(e) => updateItem(idx, { total_price: Number(e.target.value) })}
                              className="w-full px-2 py-1.5 border border-slate-300 rounded text-right font-mono-num font-semibold"
                            />
                          </td>
                          <td className="p-2 text-center">
                            <input
                              type="checkbox"
                              checked={item.is_promotion}
                              onChange={(e) => updateItem(idx, { is_promotion: e.target.checked })}
                            />
                          </td>
                          <td className="p-2 text-right">
                            <button
                              type="button"
                              onClick={() => removeItem(idx)}
                              aria-label="Remove item"
                              className="text-slate-400 hover:text-red-600 p-1"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-slate-200">
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional receipt notes..."
                className="flex-1 min-w-[220px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <button
                type="button"
                onClick={handleConfirmAndSave}
                disabled={saving}
                className="px-6 py-2.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{saving ? 'Saving & Comparing Prices...' : 'Confirm & Save Receipt'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Step 3: Post-Save Automatic Price Comparison Engine Output */}
      {savedResult && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Receipt Saved & Price Comparison Complete
                </h2>
                <p className="text-sm text-slate-600">
                  Receipt #{savedResult.receipt_id} recorded. {savedResult.alerts_created} smart price alert(s) triggered.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSavedResult(null);
                  setSelectedFile(null);
                  setPreviewUrl(null);
                }}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
              >
                Scan Another Receipt
              </button>
              <button
                type="button"
                onClick={() => onNavigate('receipts')}
                className="px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold rounded-lg whitespace-nowrap"
              >
                View My Receipts
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                  <th className="pb-2.5 font-medium">Product</th>
                  <th className="pb-2.5 font-medium text-right">Previous Price</th>
                  <th className="pb-2.5 font-medium text-right">Current Price</th>
                  <th className="pb-2.5 font-medium text-right">Difference</th>
                  <th className="pb-2.5 font-medium text-right">% Change</th>
                  <th className="pb-2.5 font-medium">Comparison Context</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {savedResult.comparisons.map((c, idx) => (
                  <tr key={idx}>
                    <td className="py-3 font-medium text-slate-900">{c.product_name}</td>
                    <td className="py-3 text-right font-mono-num text-slate-600">
                      {c.previous_price !== null ? (
                        <div>
                          <div>{formatMoney(c.previous_price, c.currency)}</div>
                          <div className="text-[11px] text-slate-400">{c.previous_date}</div>
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3 text-right font-mono-num font-semibold text-slate-900">
                      <div>{formatMoney(c.current_price, c.currency)}</div>
                      <div className="text-[11px] text-slate-400">{c.current_date}</div>
                    </td>
                    <td className="py-3 text-right font-mono-num">
                      {c.price_difference !== null ? (
                        <span
                          className={
                            c.status === 'increased'
                              ? 'text-red-600 font-semibold'
                              : c.status === 'decreased'
                                ? 'text-emerald-600 font-semibold'
                                : 'text-slate-600'
                          }
                        >
                          {c.price_difference > 0 ? '+' : ''}
                          {formatMoney(c.price_difference, c.currency)}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3 text-right font-mono-num">
                      {c.status === 'first_record' ? (
                        <span className="text-xs text-slate-500">First record</span>
                      ) : c.status === 'increased' ? (
                        <span className="inline-flex items-center gap-1 text-red-600 font-semibold">
                          <TrendingUp className="w-3.5 h-3.5" />+{c.percentage_change}%
                        </span>
                      ) : c.status === 'decreased' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 font-semibold">
                          <TrendingDown className="w-3.5 h-3.5" />
                          {c.percentage_change}%
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <Minus className="w-3.5 h-3.5" />
                          0.00%
                        </span>
                      )}
                    </td>
                    <td className="py-3 text-xs text-slate-600">
                      {c.comparison_context === 'first_purchase' && 'Baseline price recorded'}
                      {c.comparison_context === 'same_shop' && `Same shop (${c.current_store})`}
                      {c.comparison_context === 'different_shop' &&
                        `Cross-shop (${c.previous_store} vs ${c.current_store})`}
                      {c.is_promotion && ' · Promo price'}
                      {c.previous_was_promotion && ' · Prior was promo'}
                      {c.quantity_changed && ` · Qty changed (${c.previous_quantity} → ${c.current_quantity})`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
