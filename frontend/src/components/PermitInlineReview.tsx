import { useState, useEffect } from "react";
import { AlertTriangle, CheckCircle, FileCheck, UserCheck, X, XCircle } from "lucide-react";
import { api } from "@/services/api";
import { auth } from "@/lib/auth";
import { cn, getStageApprovalPermission } from "@/lib/utils";
import { showSystemAlert } from "@/components/SystemAlertModal";

export interface StageInfo {
  role: "pic_vendor" | "hse" | "ga_dept_head" | "ga_div_head";
  permission: string;
  label: string;
  step: number;
}

export function getRequiredStageInfo(status?: string | null): StageInfo | null {
  if (!status) return null;
  const permission = getStageApprovalPermission(status);
  if (!permission) return null;

  switch (permission) {
    case "review.pic.approve":
      return { role: "pic_vendor", permission, label: "PIC Widatra", step: 1 };
    case "review.hse.approve":
      return { role: "hse", permission, label: "Safety Officer", step: 2 };
    case "review.ga_dept.approve":
      return { role: "ga_dept_head", permission, label: "HRD & GA Dept Head", step: 3 };
    case "review.ga_div.approve":
      return { role: "ga_div_head", permission, label: "HRD & GA Division Head", step: 4 };
    default:
      return null;
  }
}

export function canUserActOnPermitStage(permit: any): boolean {
  if (!permit) return false;
  const status = permit.status;
  if (!status || status === "Disetujui" || status === "Selesai" || status === "Ditolak") {
    return false;
  }
  const stageInfo = getRequiredStageInfo(status);
  if (!stageInfo) return false;

  const role = (auth.getRole() || "").toLowerCase();
  return role === "admin" || auth.hasPermission(stageInfo.permission);
}

interface UsePermitInlineApprovalParams {
  selectedRequest: any;
  setSelectedRequest: (val: any) => void;
  onRefresh: () => void;
}

export function usePermitInlineApproval({
  selectedRequest,
  setSelectedRequest,
  onRefresh,
}: UsePermitInlineApprovalParams) {
  const [disclaimerChecked, setDisclaimerChecked] = useState(false);
  const [safetyOfficers, setSafetyOfficers] = useState<any[]>([]);
  const [selectedSafetyOfficerId, setSelectedSafetyOfficerId] = useState<string>("");
  const [rejectModal, setRejectModal] = useState<{ isOpen: boolean; id: string | null; rawId?: any }>({
    isOpen: false,
    id: null,
  });
  const [rejectReason, setRejectReason] = useState("");
  const [approveModal, setApproveModal] = useState<{ isOpen: boolean; id: string | null }>({
    isOpen: false,
    id: null,
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const canAct = canUserActOnPermitStage(selectedRequest);
  const stageInfo = getRequiredStageInfo(selectedRequest?.status);
  const isHseStage = stageInfo?.role === "hse";

  // Reset form state whenever modal target or stage changes
  useEffect(() => {
    setDisclaimerChecked(false);
    setSelectedSafetyOfficerId("");

    if (canAct && isHseStage) {
      api
        .getSafetyOfficers(true)
        .then((res) => {
          if (res?.success && Array.isArray(res.data)) {
            setSafetyOfficers(res.data);
          }
        })
        .catch(() => {});
    }
  }, [selectedRequest?.rawId, selectedRequest?.id, selectedRequest?.status, canAct, isHseStage]);

  const handleApprove = async () => {
    if (!selectedRequest || isSubmitting) return;
    if (isHseStage && !selectedSafetyOfficerId) {
      showSystemAlert("Mohon pilih nama Safety Officer yang menyetujui terlebih dahulu.");
      return;
    }

    setIsSubmitting(true);
    try {
      const targetId = selectedRequest.rawId || selectedRequest.id;
      const role = auth.getRole();
      const chosenOfficer = isHseStage
        ? safetyOfficers.find((o) => String(o.id) === String(selectedSafetyOfficerId))
        : null;
      const noteText =
        isHseStage && chosenOfficer
          ? `Disetujui oleh Safety Officer (${chosenOfficer.name})`
          : `Disetujui oleh ${role || "reviewer"}`;

      const res = await api.approvePermit(
        targetId,
        noteText,
        isHseStage ? Number(selectedSafetyOfficerId) : undefined
      );
      if (res.success) {
        setApproveModal({ isOpen: true, id: selectedRequest.id });
        setSelectedSafetyOfficerId("");
        setDisclaimerChecked(false);
        onRefresh();
      } else {
        showSystemAlert(res.message || "Gagal menyetujui izin kerja.");
      }
    } catch (err: any) {
      const msg =
        err.response?.data?.message ||
        err.message ||
        "Gagal menyetujui izin kerja. Tahap ini terkunci di luar wewenang Anda.";
      showSystemAlert(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const confirmApprove = () => {
    setApproveModal({ isOpen: false, id: null });
    setSelectedRequest(null);
    onRefresh();
  };

  const openRejectModal = () => {
    if (!selectedRequest) return;
    setRejectModal({ isOpen: true, id: selectedRequest.id, rawId: selectedRequest.rawId });
  };

  const confirmReject = async () => {
    if (!rejectModal.id || !rejectReason.trim() || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const targetId = rejectModal.rawId || rejectModal.id;
      const res = await api.rejectPermit(targetId, rejectReason);
      if (res.success) {
        setRejectModal({ isOpen: false, id: null });
        setSelectedRequest(null);
        setRejectReason("");
        onRefresh();
      } else {
        showSystemAlert(res.message || "Gagal menolak izin kerja.");
      }
    } catch (err: any) {
      const msg =
        err.response?.data?.message ||
        err.message ||
        "Gagal menolak izin kerja. Tahap ini terkunci di luar wewenang Anda.";
      showSystemAlert(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const canSubmitApprove =
    !isSubmitting && disclaimerChecked && (!isHseStage || !!selectedSafetyOfficerId);

  return {
    canAct,
    stageInfo,
    isHseStage,
    disclaimerChecked,
    setDisclaimerChecked,
    safetyOfficers,
    selectedSafetyOfficerId,
    setSelectedSafetyOfficerId,
    canSubmitApprove,
    isSubmitting,
    handleApprove,
    openRejectModal,
    rejectModal,
    setRejectModal,
    rejectReason,
    setRejectReason,
    confirmReject,
    approveModal,
    confirmApprove,
  };
}

interface PermitAuthorizationSectionProps {
  visible: boolean;
  isHseStage: boolean;
  safetyOfficers: any[];
  selectedSafetyOfficerId: string;
  onSelectSafetyOfficer: (id: string) => void;
  disclaimerChecked: boolean;
  onToggleDisclaimer: (checked: boolean) => void;
}

export function PermitAuthorizationSection({
  visible,
  isHseStage,
  safetyOfficers,
  selectedSafetyOfficerId,
  onSelectSafetyOfficer,
  disclaimerChecked,
  onToggleDisclaimer,
}: PermitAuthorizationSectionProps) {
  if (!visible) return null;

  return (
    <section className="space-y-3">
      {isHseStage && (
        <div className="bg-slate-50 border-2 border-slate-200 rounded-xl p-4 sm:p-5 space-y-2">
          <label
            htmlFor="inline-safety-officer-approver-select"
            className="flex items-center gap-1.5 text-sm font-bold text-slate-900"
          >
            <UserCheck size={16} className="text-blue-600 shrink-0" />
            <span>Nama Safety Officer yang Menyetujui</span>
            <span className="text-rose-600">*</span>
          </label>
          <p className="text-xs text-slate-500">
            Pilih nama personel Safety Officer yang memeriksa dan mengesahkan izin kerja ini.
          </p>
          <select
            id="inline-safety-officer-approver-select"
            value={selectedSafetyOfficerId}
            onChange={(e) => onSelectSafetyOfficer(e.target.value)}
            className="w-full p-2.5 bg-white border border-slate-300 rounded-lg text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          >
            <option value="">-- Pilih Nama Safety Officer --</option>
            {safetyOfficers.map((officer) => (
              <option key={officer.id} value={String(officer.id)}>
                {officer.name}
              </option>
            ))}
          </select>
          {safetyOfficers.length === 0 && (
            <p className="text-xs font-medium text-amber-700">
              Belum ada data Safety Officer aktif. Silakan tambahkan nama Safety Officer di menu Master Data.
            </p>
          )}
        </div>
      )}

      <label className="bg-blue-50/80 p-4 sm:p-5 rounded-xl border-2 border-blue-200 hover:border-blue-300 flex items-start gap-3 cursor-pointer select-none transition-all">
        <input
          type="checkbox"
          id="inline-reviewer-disclaimer-checkbox"
          checked={disclaimerChecked}
          onChange={(e) => onToggleDisclaimer(e.target.checked)}
          className="w-4 h-4 mt-1 text-primary border-blue-300 rounded focus:ring-primary cursor-pointer shrink-0"
        />
        <div className="text-xs text-slate-800 leading-relaxed">
          <strong className="block text-blue-900 mb-1 text-sm font-bold flex items-center gap-1.5">
            <FileCheck size={16} className="text-blue-700" />
            Pernyataan &amp; Disclaimer Otorisasi Reviewer (Wajib Dicentang)
          </strong>
          Saya menyatakan telah memeriksa persyaratan K3 (HSE), kesiapan pekerja, dan kelengkapan dokumen izin kerja ini secara seksama. Dengan mencentang pernyataan ini, saya bertanggung jawab atas verifikasi dokumen ini dan mengotorisasi pekerjaan untuk dilanjutkan ke tahap berikutnya sesuai wewenang saya.
        </div>
      </label>
    </section>
  );
}

interface PermitInlineActionButtonsProps {
  isHseStage: boolean;
  selectedSafetyOfficerId: string;
  disclaimerChecked: boolean;
  canSubmitApprove: boolean;
  isSubmitting: boolean;
  onReject: () => void;
  onApprove: () => void;
}

export function PermitInlineActionButtons({
  isHseStage,
  selectedSafetyOfficerId,
  disclaimerChecked,
  canSubmitApprove,
  isSubmitting,
  onReject,
  onApprove,
}: PermitInlineActionButtonsProps) {
  return (
    <>
      <button
        type="button"
        onClick={onReject}
        disabled={isSubmitting}
        className="flex-1 sm:flex-none px-3.5 py-2 text-xs sm:text-sm font-bold text-error bg-white border border-error-container hover:bg-error-container/20 rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
      >
        <XCircle size={16} /> Tolak
      </button>
      <button
        type="button"
        onClick={onApprove}
        disabled={!canSubmitApprove}
        className={cn(
          "flex-1 sm:flex-none px-4 py-2 text-xs sm:text-sm font-bold rounded-lg flex items-center justify-center gap-1.5 transition-colors shadow-sm",
          canSubmitApprove
            ? "text-white bg-success hover:opacity-90 cursor-pointer"
            : "text-slate-400 bg-slate-200 cursor-not-allowed shadow-none"
        )}
        title={
          isHseStage && !selectedSafetyOfficerId
            ? "Harap pilih nama Safety Officer yang menyetujui terlebih dahulu"
            : !disclaimerChecked
            ? "Harap centang Disclaimer & Pernyataan Reviewer terlebih dahulu"
            : "Setujui Dokumen"
        }
      >
        <CheckCircle size={16} /> Setujui
      </button>
    </>
  );
}

interface PermitApprovalActionDialogsProps {
  rejectModal: { isOpen: boolean; id: string | null; rawId?: any };
  onCloseReject: () => void;
  rejectReason: string;
  onChangeRejectReason: (val: string) => void;
  onConfirmReject: () => void;
  approveModal: { isOpen: boolean; id: string | null };
  onConfirmApprove: () => void;
  isSubmitting: boolean;
}

export function PermitApprovalActionDialogs({
  rejectModal,
  onCloseReject,
  rejectReason,
  onChangeRejectReason,
  onConfirmReject,
  approveModal,
  onConfirmApprove,
  isSubmitting,
}: PermitApprovalActionDialogsProps) {
  return (
    <>
      {rejectModal.isOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-error/5">
              <h3 className="text-lg font-bold text-error flex items-center gap-2">
                <AlertTriangle size={20} /> Tolak Izin Kerja
              </h3>
              <button
                type="button"
                onClick={onCloseReject}
                className="text-gray-400 hover:text-gray-600 transition-colors cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-1.5">
                  Alasan Penolakan <span className="text-error">*</span>
                </label>
                <textarea
                  value={rejectReason}
                  onChange={(e) => onChangeRejectReason(e.target.value)}
                  placeholder="Contoh: JSA kurang detail pada bagian mitigasi risiko..."
                  className="w-full p-3 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-error focus:border-error transition-all resize-none h-28"
                />
              </div>
            </div>
            <div className="p-4 bg-gray-50 flex justify-end gap-3 border-t border-gray-100">
              <button
                type="button"
                onClick={onCloseReject}
                className="px-4 py-2 text-sm font-bold text-gray-600 hover:bg-gray-200 bg-gray-100 rounded-lg transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!rejectReason.trim() || isSubmitting}
                onClick={onConfirmReject}
                className="px-4 py-2 text-sm font-bold text-white bg-error hover:bg-error/90 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
              >
                Konfirmasi Tolak
              </button>
            </div>
          </div>
        </div>
      )}

      {approveModal.isOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200 text-center">
            <div className="p-8">
              <div className="mx-auto w-16 h-16 bg-success-container/30 text-success rounded-full flex items-center justify-center mb-5">
                <CheckCircle size={36} />
              </div>
              <h3 className="text-2xl font-extrabold text-gray-900 mb-2">Izin Kerja Disetujui</h3>
              <p className="text-sm text-gray-500 mb-8">
                Izin Kerja <strong>{approveModal.id}</strong> berhasil disetujui. Notifikasi telah dikirimkan ke pihak terkait.
              </p>

              <button
                type="button"
                onClick={onConfirmApprove}
                className="w-full py-3 text-sm font-bold text-white bg-success hover:bg-success/90 rounded-xl transition-colors shadow-sm cursor-pointer"
              >
                Tutup &amp; Lanjutkan
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
