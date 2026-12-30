import { useState, useEffect } from "react";
import { X, RefreshCw, CheckCircle2, AlertTriangle, ShieldCheck } from "lucide-react";
import { api } from "@/services/api";
import { getJakartaDateParts } from "@/lib/utils";
import {
  extractFailedChecklistItems,
  getDaysUntilDate,
  getLatestFacilityInspection,
} from "@/utils/facilityChecklist";

interface RecordRefillModalProps {
  isOpen: boolean;
  onClose: () => void;
  facility: any;
  onSuccess?: () => void;
}

export function RecordRefillModal({ isOpen, onClose, facility, onSuccess }: RecordRefillModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const isP3k = facility?.category === "p3k" || facility?.tipe_fasilitas === "p3k";

  const defaultNewExp = (months = 12) => {
    const jkt = getJakartaDateParts();
    const d = new Date(Date.UTC(Number(jkt.year), Number(jkt.month) - 1 + months, Number(jkt.day)));
    return d.toISOString().slice(0, 10);
  };

  const [newExpiredAt, setNewExpiredAt] = useState(defaultNewExp(24));
  const [vendorName, setVendorName] = useState("");
  const [sealNumber, setSealNumber] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (facility && isOpen) {
      if (isP3k) {
        setVendorName("Klinik PT Widatra Bhakti / Tim K3");
        setSealNumber(facility.specifications?.seal_number || "");
        setNotes("Pengisian ulang item obat & perlengkapan yang kurang/habis sesuai standar 21 item P3K.");
        setNewExpiredAt(defaultNewExp(24));
      } else {
        setVendorName("PT Servvo Fire Safety");
        setSealNumber("");
        setNotes("Penggantian isi media tabung baru dan uji tekanan.");
        setNewExpiredAt(defaultNewExp(24));
      }
      setError("");
    }
  }, [facility, isOpen, isP3k]);

  if (!isOpen || !facility) return null;

  const failedItems = Array.isArray(facility.failed_checklist_items) && facility.failed_checklist_items.length > 0
    ? facility.failed_checklist_items
    : extractFailedChecklistItems(getLatestFacilityInspection(facility));
  const selectedDaysLeft = getDaysUntilDate(newExpiredAt);

  const setExtensionMonths = (months: number) => {
    setNewExpiredAt(defaultNewExp(months));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const res = await api.recordRefill(facility.id || facility.rawId, {
        new_expired_at: newExpiredAt,
        vendor_name: vendorName,
        seal_number: sealNumber,
        notes: notes,
      });

      if (res.success) {
        onSuccess?.();
        onClose();
      } else {
        setError(res.message || (isP3k ? "Gagal mencatat restock P3K." : "Gagal mencatat penggantian media."));
      }
    } catch (err: any) {
      setError(err.message || "Gagal terhubung ke server.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full max-h-[90vh] overflow-hidden flex flex-col border border-slate-100 animate-in zoom-in-95">
        
        {/* Header */}
        <div className={`px-5 py-3.5 border-b border-slate-100 flex items-center justify-between shrink-0 ${isP3k ? 'bg-emerald-50/70' : 'bg-slate-50'}`}>
          <div className="flex items-center gap-2.5 min-w-0">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${isP3k ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700'}`}>
              <RefreshCw size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 truncate">
                {isP3k ? "Catat Refill & Restock Kotak P3K" : "Catat Refill / Penggantian Media"}
              </h3>
              <p className="text-[11px] text-slate-500 font-medium truncate">
                Unit: <span className="font-bold text-slate-700">{facility.code}</span> • {facility.nama_item || (isP3k ? 'Kotak P3K' : 'APAR')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-white/80 rounded-lg transition-colors shrink-0 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5 text-xs">
          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs flex items-center gap-2">
              <AlertTriangle size={15} className="shrink-0" /> <span>{error}</span>
            </div>
          )}

          {isP3k && (
            <div className="p-3 bg-emerald-50/80 border border-emerald-200/80 rounded-xl text-xs flex items-start gap-2.5 text-emerald-900">
              <ShieldCheck size={16} className="text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Standar 21 Item Kotak P3K</p>
                <p className="text-[11px] text-emerald-700 mt-0.5">
                  Pengisian ulang ini akan merestock item yang kurang/habis dan memulihkan status unit menjadi <span className="font-bold">AMAN</span>.
                </p>
              </div>
            </div>
          )}

          {isP3k && failedItems.length > 0 && (
            <div className="p-3 bg-rose-50/90 border border-rose-200 rounded-xl text-xs space-y-1.5 text-rose-950">
              <div className="font-extrabold flex items-center gap-1.5 text-rose-800">
                <AlertTriangle size={14} className="shrink-0" />
                <span>Item yang Harus Diisi Ulang ({failedItems.length} Item Merah):</span>
              </div>
              <ul className="list-disc list-inside space-y-0.5 text-[11px]">
                {failedItems.map((fi: any, idx: number) => (
                  <li key={fi.id || idx}>
                    <span className="font-bold">{fi.label}</span> ({fi.jawaban})
                    {fi.damage_description ? ` — ${fi.damage_description}` : ""}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <form id="record-refill-form" onSubmit={handleSubmit} className="space-y-3.5">
          {/* Quick Extension Buttons */}
          <div>
            <label className="block font-bold text-slate-700 uppercase mb-1.5">
              {isP3k ? "Pilihan Cepat Masa Kadaluarsa Obat Baru:" : "Pilihan Cepat Masa Berlaku Baru:"}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {isP3k ? (
                <>
                  <button
                    type="button"
                    onClick={() => setExtensionMonths(6)}
                    className="py-2 bg-slate-50 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300 border border-slate-200 rounded-xl font-bold transition-all"
                  >
                    +6 Bulan (Cairan/Saline)
                  </button>
                  <button
                    type="button"
                    onClick={() => setExtensionMonths(12)}
                    className="py-2 bg-slate-50 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300 border border-slate-200 rounded-xl font-bold transition-all text-emerald-800 border-emerald-200 bg-emerald-50/50"
                  >
                    +1 Tahun (Standar)
                  </button>
                  <button
                    type="button"
                    onClick={() => setExtensionMonths(24)}
                    className="py-2 bg-slate-50 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300 border border-slate-200 rounded-xl font-bold transition-all"
                  >
                    +2 Tahun (Alat Medis)
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setExtensionMonths(12)}
                    className="py-2 bg-slate-50 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-300 border border-slate-200 rounded-xl font-bold transition-all"
                  >
                    +1 Tahun (Standar)
                  </button>
                  <button
                    type="button"
                    onClick={() => setExtensionMonths(24)}
                    className="py-2 bg-slate-50 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-300 border border-slate-200 rounded-xl font-bold transition-all"
                  >
                    +2 Tahun (CO2/Clean)
                  </button>
                  <button
                    type="button"
                    onClick={() => setExtensionMonths(60)}
                    className="py-2 bg-slate-50 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-300 border border-slate-200 rounded-xl font-bold transition-all"
                  >
                    +5 Tahun (Hydrotest)
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Tanggal Kadaluarsa Baru */}
          <div>
            <label className="block font-bold text-slate-700 uppercase mb-1">
              Tanggal Kadaluarsa Baru (Expired Date) *
            </label>
            <input
              required
              type="date"
              value={newExpiredAt}
              onChange={(e) => setNewExpiredAt(e.target.value)}
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white text-slate-900"
            />
            {selectedDaysLeft !== null && selectedDaysLeft >= 0 && selectedDaysLeft <= 365 && (
              <p className="mt-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                Info: Masa berlaku ≤ 1 tahun ({selectedDaysLeft} hari) akan langsung masuk kategori <strong>H-1 Tahun</strong> dan tetap tampil di Antrean Refill.
              </p>
            )}
          </div>

          {/* Vendor / Petugas Pengisi */}
          <div>
            <label className="block font-bold text-slate-700 uppercase mb-1">
              {isP3k ? "Petugas / Klinik / Vendor Pengisi *" : "Vendor Rekanan / Teknisi Pengisi *"}
            </label>
            <input
              type="text"
              required
              placeholder={isP3k ? "Contoh: Klinik PT Widatra Bhakti, Tim K3" : "Contoh: PT Servvo Fire, Tim Internal K3"}
              value={vendorName}
              onChange={(e) => setVendorName(e.target.value)}
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white text-slate-900"
            />
          </div>

          {/* Nomor Segel */}
          <div>
            <label className="block font-bold text-slate-700 uppercase mb-1">
              {isP3k ? "Nomor Segel Plastik Kotak P3K (Opsional)" : "Nomor Segel / Barcode Tabung Baru"}
            </label>
            <input
              type="text"
              placeholder={isP3k ? "Contoh: SEAL-P3K-2026-01" : "Contoh: SEAL-2026-X812"}
              value={sealNumber}
              onChange={(e) => setSealNumber(e.target.value)}
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white font-mono text-slate-900"
            />
          </div>

          {/* Catatan Restock */}
          <div>
            <label className="block font-bold text-slate-700 uppercase mb-1">
              {isP3k ? "Catatan Restock / Item yang Diisi Ulang *" : "Catatan Penggantian"}
            </label>
            <textarea
              rows={2}
              required
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white text-slate-900 resize-none"
            />
          </div>

          </form>
        </div>

        {/* Sticky Footer */}
        <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/80 flex justify-end gap-2.5 shrink-0 text-xs">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 font-bold text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
          >
            Batal
          </button>
          <button
            type="submit"
            form="record-refill-form"
            disabled={loading}
            className={`px-4 py-2 text-white font-bold rounded-xl shadow-sm transition-all flex items-center gap-1.5 disabled:opacity-60 cursor-pointer ${
              isP3k ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            <CheckCircle2 size={14} /> {isP3k ? "Simpan Restock P3K" : "Simpan Penggantian Baru"}
          </button>
        </div>

      </div>
    </div>
  );
}
