import { useState, useEffect } from "react";
import { 
  X, 
  RefreshCw, 
  Clock, 
  CheckCircle2, 
  Printer, 
  Search,
  Filter,
  AlertTriangle
} from "lucide-react";
import { api, SafetyFacility } from "@/services/api";
import { auth } from "@/lib/auth";
import { formatDateDDMMYY } from "@/lib/utils";
import { DEFAULT_AREA_ZONES, fetchActiveZoneNames } from "@/utils/areaZones";
import { getFacilityDetailLocation } from "@/utils/facilityLocations";

interface RefillQueueModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectFacilityForRefill?: (facility: SafetyFacility) => void;
}

export function RefillQueueModal({ isOpen, onClose, onSelectFacilityForRefill }: RefillQueueModalProps) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<{
    total_refill_needed: number;
    breakdown: Record<string, number>;
    list: SafetyFacility[];
  } | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedZone, setSelectedZone] = useState<string>("ALL");
  const [zoneOptions, setZoneOptions] = useState<string[]>(DEFAULT_AREA_ZONES);

  const fetchRefillData = async () => {
    setLoading(true);
    try {
      const res = await api.getRefillSummary();
      if (res.success && res.data) {
        setData(res.data);
      }
    } catch (err) {
      console.error("Gagal memuat rekap antrean refill:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchRefillData();
      fetchActiveZoneNames().then(setZoneOptions);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const filteredList = (data?.list || []).filter((item) => {
    if (selectedZone !== "ALL" && item.area_zone !== selectedZone) {
      return false;
    }
    if (!searchTerm) return true;
    const term = searchTerm.toLowerCase();
    const locName = typeof item.location === "object" ? item.location?.name : item.location;
    return (
      item.code.toLowerCase().includes(term) ||
      (item.category && item.category.toLowerCase().includes(term)) ||
      (item.nama_item && item.nama_item.toLowerCase().includes(term)) ||
      (locName && String(locName).toLowerCase().includes(term)) ||
      (item.specifications?.type && item.specifications.type.toLowerCase().includes(term)) ||
      (item.specifications?.box_type && item.specifications.box_type.toLowerCase().includes(term)) ||
      (item.specifications?.capacity && item.specifications.capacity.toLowerCase().includes(term))
    );
  });

  const handlePrintList = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white rounded-2xl sm:rounded-3xl shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col border border-slate-100 overflow-hidden">
        
        {/* Header (Screen only) */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50/90 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shadow-xs shrink-0">
              <RefreshCw size={18} />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight flex items-center gap-2 flex-wrap">
                <span>Daftar Antrean Refill &amp; Restock</span>
                <span className="bg-slate-200/80 text-slate-800 text-xs px-2.5 py-0.5 rounded-full font-bold whitespace-nowrap">
                  {data?.total_refill_needed || 0} Unit
                </span>
              </h2>
              <p className="text-xs text-slate-500 font-medium">
                APAR &amp; P3K dengan masa berlaku ≤ H-1 Tahun (365 hari), kadaluarsa, atau item P3K bermasalah
              </p>
            </div>
          </div>
          
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handlePrintList}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer whitespace-nowrap"
            >
              <Printer size={14} /> Cetak Daftar
            </button>
            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-700 rounded-xl hover:bg-slate-200/70 transition cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
          
          {loading ? (
            <div className="py-20 text-center space-y-3">
              <div className="w-9 h-9 border-4 border-slate-900 border-t-transparent rounded-full animate-spin mx-auto"></div>
              <p className="text-xs font-bold text-slate-600">Memuat data antrean refill & restock...</p>
            </div>
          ) : (
            <>
              {/* Media Breakdown Summary Cards (Polosan Netral) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 print:grid-cols-3">
                {Object.entries(data?.breakdown || {}).map(([key, count]) => {
                  const isP3k = key.toUpperCase().startsWith("P3K");
                  return (
                    <div key={key} className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <span className="text-[11px] font-bold uppercase text-slate-800 tracking-wide block">
                          {key}
                        </span>
                        <span className="text-xs text-slate-500 font-medium mt-0.5 block">
                          {isP3k ? "Siap Restock Kotak P3K" : "Siap Refill Media APAR"}
                        </span>
                      </div>
                      <div className="text-2xl font-black text-slate-900 bg-slate-50 px-3 py-1 rounded-xl border border-slate-200 shrink-0">
                        {count}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Filters & Search Toolbar (Screen only) */}
              <div className="space-y-2.5 print:hidden">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="relative w-full sm:w-80">
                    <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Cari kode unit, jenis media, atau lokasi..."
                      className="w-full pl-9 pr-8 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                    />
                    {searchTerm && (
                      <button
                        type="button"
                        onClick={() => setSearchTerm("")}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                  <span className="text-[11px] font-semibold text-slate-500 shrink-0">
                    Menampilkan <strong className="text-slate-800">{filteredList.length}</strong> dari {data?.total_refill_needed || 0} unit
                  </span>
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  <span className="text-xs font-semibold text-slate-400 mr-1 flex items-center gap-1 shrink-0">
                    <Filter size={12} /> Zona:
                  </span>
                  {["ALL", ...zoneOptions].map((z) => (
                    <button
                      key={z}
                      type="button"
                      onClick={() => setSelectedZone(z)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                        selectedZone === z 
                          ? "bg-slate-900 text-white shadow-xs" 
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {z === "ALL" ? "Semua Zona" : z}
                    </button>
                  ))}
                </div>
              </div>

              {/* Table of Refill Queue */}
              <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
                <div className="overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[700px]">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3 font-extrabold text-slate-700 whitespace-nowrap">Kode &amp; Tag</th>
                      <th className="px-4 py-3 font-extrabold text-slate-700">Zona &amp; Lokasi</th>
                      <th className="px-4 py-3 font-extrabold text-slate-700">Spesifikasi &amp; Item Refill</th>
                      <th className="px-4 py-3 font-extrabold text-slate-700 whitespace-nowrap">Batas Kadaluarsa</th>
                      <th className="px-4 py-3 font-extrabold text-slate-700 text-right whitespace-nowrap print:hidden">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredList.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-12 text-center text-slate-400 font-medium">
                          Tidak ada unit (APAR/P3K) dalam antrean yang sesuai filter.
                        </td>
                      </tr>
                    ) : (
                      filteredList.map((item: any) => {
                        const locName = getFacilityDetailLocation(item);
                        const specs = item.specifications || {};
                        const expDate = item.consumable_cycle?.expired_at
                          ? formatDateDDMMYY(item.consumable_cycle.expired_at)
                          : "-";
                        const isP3k = item.category === "p3k";
                        const unitLabel = isP3k ? "P3K" : "APAR";
                        const days = item.days_until_expired;
                        const failedItems: any[] = Array.isArray(item.failed_checklist_items) ? item.failed_checklist_items : [];

                        const expBadgeCls =
                          days !== null && days !== undefined && days < 0
                            ? "text-rose-700 bg-rose-50 border-rose-200"
                            : days !== null && days !== undefined && days <= 90
                            ? "text-orange-700 bg-orange-50 border-orange-200"
                            : "text-slate-700 bg-slate-100 border-slate-200";

                        const horizonLabel =
                          days === null || days === undefined
                            ? null
                            : days < 0
                            ? `Kadaluarsa • lewat ${Math.abs(days)} hari`
                            : days <= 90
                            ? `H-3 Bln • ${days} hari lagi`
                            : days <= 180
                            ? `H-6 Bln • ${days} hari lagi`
                            : days <= 365
                            ? `H-1 Thn • ${days} hari lagi`
                            : `${days} hari lagi`;

                        return (
                          <tr key={item.id} className="hover:bg-slate-50/70 transition align-middle">
                            <td className="px-4 py-3 whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                <span className="font-extrabold text-slate-900 text-xs">{item.code}</span>
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700 text-[10px] font-bold uppercase">
                                  {unitLabel}
                                </span>
                              </div>
                              <span className="text-[10px] text-slate-400 font-mono block mt-0.5">
                                Tag: {specs.tag_number || item.code}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <span className="inline-block px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold uppercase mb-0.5">
                                {item.area_zone || "ZONA"}
                              </span>
                              <div className="text-slate-800 font-medium truncate max-w-[190px]" title={locName || "-"}>
                                {locName || "-"}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <span className="font-semibold text-slate-800 block">
                                {isP3k ? (specs.box_type || "Kotak P3K Standar") : (specs.type || "Dry Chemical Powder")}
                              </span>
                              <span className="text-slate-500 text-[11px] block">
                                {isP3k ? (item.nama_item || "Kotak P3K") : `Kapasitas: ${specs.capacity || "3 Kg"}`}
                              </span>

                              {failedItems.length > 0 && (
                                <div className="mt-1.5 px-2.5 py-1.5 rounded-lg bg-rose-50/70 border border-rose-200 space-y-0.5">
                                  <span className="text-[10px] font-bold text-rose-800 flex items-center gap-1">
                                    <AlertTriangle size={10} className="shrink-0" />
                                    Item Perlu Refill ({failedItems.length}):
                                  </span>
                                  <ul className="text-[10px] text-rose-900 space-y-0.5 list-disc list-inside">
                                    {failedItems.map((fi, idx) => (
                                      <li key={fi.id || idx}>
                                        <span className="font-bold">{fi.label}</span> ({fi.jawaban})
                                        {fi.damage_description ? ` — ${fi.damage_description}` : ""}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span className={`inline-flex items-center gap-1 font-bold px-2 py-0.5 rounded border text-[11px] ${expBadgeCls}`}>
                                <Clock size={12} /> {expDate}
                              </span>
                              {horizonLabel && (
                                <span className="block text-[10px] text-slate-500 mt-1 font-medium">
                                  {horizonLabel}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap print:hidden">
                              {onSelectFacilityForRefill && auth.hasAnyPermission(["monitoring.capa.create", "monitoring.capa.manage"]) && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onSelectFacilityForRefill(item);
                                    onClose();
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold shadow-xs transition whitespace-nowrap cursor-pointer"
                                >
                                  <CheckCircle2 size={13} />
                                  <span>Catat Refill</span>
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
                </div>
              </div>

            </>
          )}

        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-100 bg-slate-50 flex items-center justify-between text-xs text-slate-500 print:hidden">
          <span>PT Widatra Bhakti • Standar Refill &amp; Restock APAR / P3K</span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 font-bold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-100 transition shadow-2xs"
          >
            Tutup
          </button>
        </div>

      </div>
    </div>
  );
}
