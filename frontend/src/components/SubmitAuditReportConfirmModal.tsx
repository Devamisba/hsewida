import { useState, useEffect } from "react";
import { X, FileText, Send, Loader2, AlertTriangle, Filter } from "lucide-react";
import { api } from "@/services/api";
import { auth } from "@/lib/auth";
import { AuditFilterScope, buildAuditFilterSummary } from "@/utils/auditReportFilter";

const CATEGORY_LABELS: Record<string, string> = {
  all: "Semua Unit (6 Kategori)",
  apar: "APAR",
  p3k: "P3K",
  hydrant: "Hydrant",
  safety_mirror: "Safety Mirror",
  emergency_door: "Emergency Door",
  assembly_point: "Assembly Point",
};

function normalizeCat(raw?: string): string {
  const val = String(raw || "all").trim().toLowerCase();
  if (!val || val === "all") return "all";
  if (val === "emergency") return "emergency_door";
  if (val === "mirror") return "safety_mirror";
  if (val === "assembly") return "assembly_point";
  return val;
}

interface SubmitAuditReportConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  month: string;
  category: string;
  areaZone: string;
  filterScope: Partial<AuditFilterScope>;
  unitCount: number;
  onSubmitted?: (report: any, message: string) => void;
}

export function SubmitAuditReportConfirmModal({
  isOpen,
  onClose,
  month,
  category,
  areaZone,
  filterScope,
  unitCount,
  onSubmitted,
}: SubmitAuditReportConfirmModalProps) {
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setNotes("");
      setErrorMsg(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const normCat = normalizeCat(category);
  const filterSummary = buildAuditFilterSummary(filterScope);
  const roleCode = (auth.getRole() || "").toLowerCase();
  const isInspectorRole = roleCode === "inspektor";
  const isSafetyOfficer =
    roleCode !== "admin" && auth.hasPermission("monitoring.reports.approve_safety_officer");
  const isNotesRequired = isInspectorRole || isSafetyOfficer;
  const nextApproverLabel = isSafetyOfficer ? "HSE Section Head" : "Safety Officer";

  const handleConfirmSubmit = async () => {
    if (isNotesRequired && !notes.trim()) {
      setErrorMsg("Catatan Pengajuan Laporan wajib diisi.");
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await api.submitAuditReport({
        report_month: month,
        category: normCat,
        area_zone: areaZone || "ALL",
        notes: notes.trim() || undefined,
        check_status: filterScope.check_status,
        result_status: filterScope.result_status,
        tipe_item: filterScope.tipe_item,
        status_k3: filterScope.status_k3,
        date_range: filterScope.date_range,
        search: filterScope.search,
      });

      if (res?.success) {
        onSubmitted?.(
          res.data,
          res.message || `Laporan Audit K3 berhasil diajukan ke ${nextApproverLabel}.`
        );
        onClose();
      } else {
        setErrorMsg(res?.message || "Gagal mengajukan laporan audit K3.");
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Gagal mengajukan laporan audit K3.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => !submitting && onClose()}
    >
      <div
        className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
              <FileText size={18} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Ajukan Laporan Audit K3?</h3>
              <p className="text-[11px] text-slate-500">Pengajuan langsung ke {nextApproverLabel}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/80 rounded-lg cursor-pointer disabled:opacity-50"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <p className="text-slate-700 font-medium leading-relaxed">
            Apakah Anda ingin mengajukan laporan ini untuk proses approval PDF resmi?
          </p>

          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
            <div className="font-bold text-slate-900 text-sm">
              {CATEGORY_LABELS[normCat] || normCat.toUpperCase()} &bull; Zona{" "}
              {!areaZone || areaZone === "ALL" ? "Semua Zona" : areaZone}
            </div>
            <div className="text-[11px] text-slate-600">
              Siklus Bulan: <span className="font-mono font-bold text-slate-800">{month}</span> &bull;{" "}
              <strong>{unitCount} Unit</strong> terpilih
            </div>
            {filterSummary && (
              <div className="pt-1">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-blue-800 border border-blue-200">
                  <Filter size={10} /> {filterSummary}
                </span>
              </div>
            )}
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Catatan Pengajuan Laporan{" "}
              {isNotesRequired ? (
                <span className="text-rose-600 font-bold">*</span>
              ) : (
                <span className="text-slate-400 font-normal">(Opsional)</span>
              )}
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              disabled={submitting}
              placeholder={
                isNotesRequired
                  ? "Tuliskan catatan pengajuan laporan ini (akan dicetak di PDF)..."
                  : "Tambahkan keterangan pengajuan..."
              }
              className={`w-full p-2.5 border rounded-xl text-xs focus:outline-none ${
                isNotesRequired && errorMsg && !notes.trim()
                  ? "border-rose-400 focus:border-rose-600 bg-rose-50/30"
                  : "border-slate-200 focus:border-slate-500"
              }`}
            />
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold flex items-start gap-2">
              <AlertTriangle size={15} className="text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={submitting || unitCount === 0}
            onClick={handleConfirmSubmit}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {submitting ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
            <span>{submitting ? "Mengajukan..." : "Ajukan"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
