import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Header } from "@/components/Header";
import { 
  Eye, 
  Printer, 
  FileText, 
  X, 
  Shield, 
  Users, 
  AlertTriangle, 
  Briefcase, 
  FileCheck, 
  CheckCircle2, 
  Lock, 
  CalendarPlus,
  Search,
  Hourglass,
  XCircle,
  CheckCircle,
  Layers,
  RotateCcw
} from "lucide-react";
import { cn, calculateInclusiveDays, formatPermitStatus, formatDateDDMMYY, resolveCumulativeEndDate } from "@/lib/utils";
import { api } from "@/services/api";
import { auth } from "@/lib/auth";
import { PrintPermitModal } from "@/components/PrintPermitModal";
import { ApprovalWorkflowStepper } from "@/components/ApprovalWorkflowStepper";
import { ProjectPhaseTimeline } from "@/components/ProjectPhaseTimeline";
import {
  usePermitInlineApproval,
  PermitAuthorizationSection,
  PermitInlineActionButtons,
  PermitApprovalActionDialogs,
} from "@/components/PermitInlineReview";
import { resolveImageUrl } from "@/utils/imageUrl";
import { K3Loader } from "@/components/K3Loader";
import { canUserExtendPermit, canUserResubmitPermit } from "@/components/WorkPermitDetailModal";
import { showSystemAlert } from "@/components/SystemAlertModal";

function mapApiToRequest(item: any) {
  const parent = item.parent_permit || item.parentPermit || null;
  const root = item.root_permit || item.rootPermit || null;
  const parentStartDate = parent?.start_date ? parent.start_date.substring(0, 10) : (parent?.startDate || null);
  const parentEndDate = parent?.end_date ? parent.end_date.substring(0, 10) : (parent?.endDate || null);
  const rootStartDate = root?.start_date ? root.start_date.substring(0, 10) : (root?.startDate || null);
  const rootEndDate = root?.end_date ? root.end_date.substring(0, 10) : (root?.endDate || null);
  const currentStart = item.start_date ? item.start_date.substring(0, 10) : item.mulaiKerja;
  const currentEnd = item.end_date ? item.end_date.substring(0, 10) : item.selesaiKerja;
  const projectEndDate = item.project_end_date ? item.project_end_date.substring(0, 10) : (item.projectEndDate || currentEnd);

  const childPermits = item.child_permits || item.childPermits || [];
  const hasActiveChild = item.has_active_child_extension !== undefined
    ? Boolean(item.has_active_child_extension)
    : childPermits.some((c: any) => c.status !== 'Ditolak');

  const extensionPhase = typeof item.extension_phase === 'number' 
    ? item.extension_phase 
    : (item.request_type === 'Perpanjangan' ? 1 : 0);

  const cumulativeStartDate = rootStartDate || item.cumulative_start_date || parentStartDate || currentStart;

  // Real-time lifecycle auto-resolution: jika izin berstatus Disetujui tapi masa kerja telah selesai, status efektif adalah Selesai
  const todayStr = new Date().toLocaleDateString('en-CA');
  const now = new Date();
  const currentHourMinute = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const endTime = item.daily_end_time || item.jamKerjaAkhir || "23:59";
  const isPeriodEnded = Boolean(
    currentEnd && (
      currentEnd < todayStr || 
      (currentEnd === todayStr && endTime <= currentHourMinute)
    )
  );
  const effectiveStatus = (item.status === 'Disetujui' && isPeriodEnded) ? 'Selesai' : item.status;

  return {
    id: item.permit_number || `WP-${item.id}`,
    rawId: item.id,
    userId: item.user_id || item.userId || item.user?.id || null,
    vendorId: item.vendor_id || item.vendorId || item.vendor?.id || null,
    status: effectiveStatus,
    requestType: item.request_type || "Baru",
    extensionPhase,
    rootPermitId: item.root_permit_id || (root?.id ?? null),
    rootPermit: root ? {
      id: root.id,
      userId: root.user_id ?? root.userId ?? null,
      vendorId: root.vendor_id ?? root.vendorId ?? null,
      permitNumber: root.permit_number || root.permitNumber || `WP-${root.id}`,
      startDate: rootStartDate,
      endDate: rootEndDate,
      projectEndDate: root.project_end_date ? root.project_end_date.substring(0, 10) : (root.projectEndDate || rootEndDate),
      status: root.status || null,
      jobTitle: root.job_title || root.jobTitle || "",
    } : null,
    parentPermitId: item.parent_permit_id || item.parentPermitId || (parent?.id ?? null),
    parentPermit: parent ? {
      id: parent.id,
      userId: parent.user_id ?? parent.userId ?? null,
      vendorId: parent.vendor_id ?? parent.vendorId ?? null,
      permitNumber: parent.permit_number || parent.permitNumber || `WP-${parent.id}`,
      startDate: parentStartDate,
      endDate: parentEndDate,
      projectEndDate: parent.project_end_date ? parent.project_end_date.substring(0, 10) : (parent.projectEndDate || parentEndDate),
      status: parent.status || null,
      hasActiveChild: parent.has_active_child_extension !== undefined ? Boolean(parent.has_active_child_extension) : undefined,
      jobTitle: parent.job_title || parent.jobTitle || "",
      extensionPhase: parent.extension_phase ?? 0,
    } : null,
    childPermits,
    hasActiveChild,
    projectChain: item.project_chain || [],
    cumulativeStartDate,
    cumulativeEndDate: resolveCumulativeEndDate(item.project_chain, currentEnd),
    namaKontraktor: item.vendor?.company_name || item.user?.company_name || "PT Vendor",
    jenisPekerjaan: item.job_title || item.jenisPekerjaan || "Pekerjaan Vendor",
    lokasi: item.location?.name || item.lokasi || "Area Pabrik",
    mulaiKerja: currentStart,
    selesaiKerja: currentEnd,
    projectEndDate,
    jamKerjaMulai: item.daily_start_time || item.jamKerjaMulai || "08:00",
    jamKerjaAkhir: item.daily_end_time || item.jamKerjaAkhir || "17:00",
    penanggungJawab: item.pic_name || item.penanggungJawab || "-",
    noHpPJ: item.pic_phone || item.noHpPJ || "-",
    pengawasPekerjaan: item.supervisor_name || item.pengawasPekerjaan || "-",
    noHpPengawas: item.supervisor_phone || item.noHpPengawas || "-",
    pengawasHse: item.hse_officer_name || item.pengawasHse || "-",
    noHpHse: item.hse_officer_phone || item.noHpHse || "-",
    totalTenagaKerja: item.total_workers || item.workers?.length || 0,
    permitTypes: item.permit_types ? item.permit_types.map((p: any) => typeof p === 'object' ? (p.pivot?.custom_type ? `${p.name} (${p.pivot.custom_type})` : p.name) : p) : (item.permitTypes || []),
    ppe: item.ppes ? item.ppes.map((p: any) => typeof p === 'object' ? p.name : p) : (item.ppe || []),
    workEquipment: item.equipments ? item.equipments.map((e: any) => typeof e === 'object' ? e.equipment_name : e) : (item.workEquipment || []),
    pekerja: (item.workers || item.pekerja || []).map((w: any, idx: number) => ({
      id: w.id || idx,
      nama: w.worker_name || w.nama || "-",
      jabatan: w.position || w.jabatan || "-",
      alamat: w.address || w.alamat || "-",
      id_card_photo: w.id_card_photo || w.idCardPhoto || null,
    })),
    jsa: item.jsas ? item.jsas.map((j: any) => ({
      id: j.id,
      tahapan: j.work_step || j.tahapan,
      peralatan: j.equipment_used || j.peralatan,
      potensi: j.hazard_potential || j.potensi,
      pengendalian: j.mitigation_control || j.pengendalian,
      tanggapDarurat: j.emergency_response || j.tanggapDarurat,
    })) : (item.jsa || []),
    qrToken: item.qr_code_token,
    approvals: item.approvals || [],
    rejectReason: item.reject_reason || null,
    updatedAt: item.updated_at || item.updatedAt,
    createdAt: item.created_at || item.createdAt,
  };
}

const getRemainingHours = (updatedAt: string, maxHours: number = 24) => {
  if (!updatedAt) return null;
  const updateTime = new Date(updatedAt).getTime();
  if (isNaN(updateTime)) return null;
  const expireTime = updateTime + maxHours * 60 * 60 * 1000;
  const diffMs = expireTime - Date.now();
  if (diffMs <= 0) return 0;
  const hours = Math.min(maxHours, Math.ceil(diffMs / (1000 * 60 * 60)));
  return hours;
};

const getStatusBadge = (status: string) => {
  switch (status) {
    case "Menunggu PIC Vendor": 
    case "Menunggu PIC Widatra": 
    case "Menunggu HSE": 
    case "Menunggu Dept Head HRD&GA":
    case "Menunggu Head Dept HRD&GA":
    case "Menunggu Head Division HRD&GA":
    case "Menunggu GA Dept Head": 
    case "Menunggu GA Div Head": 
      return "bg-warning-container text-on-warning-container";
    case "Disetujui": return "bg-success-container text-on-success-container";
    case "Ditolak": return "bg-error-container text-on-error-container";
    case "Selesai": return "bg-blue-100 text-blue-800";
    default: return "bg-gray-100 text-gray-700";
  }
};

const canPrintPermit = (status: string) => {
  return status === "Disetujui" || status === "Selesai";
};

export default function MyRequestsPage() {
  const navigate = useNavigate();
  const user = auth.getUser();
  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedRequest, setSelectedRequest] = useState<any>(null);
  const [printModalPermit, setPrintModalPermit] = useState<any>(null);
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null);
  const [extensionWindowDays, setExtensionWindowDays] = useState(3);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [typeFilter, setTypeFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const statusCounts = useMemo(() => {
    const todayStr = new Date().toLocaleDateString('en-CA');
    let activeTotal = 0;
    let pending = 0;
    let disetujui = 0;
    let perpanjangan = 0;
    let selesai = 0;
    let ditolak = 0;

    requests.forEach((r) => {
      const st = r.status || "";
      const isPast = (st === "Disetujui" || !st) && r.selesaiKerja && r.selesaiKerja < todayStr;
      if (st === "Selesai" || isPast) {
        return; // Selesai / expired masuk ke Riwayat
      }

      activeTotal++;
      const isExt = r.requestType === 'Perpanjangan' || (typeof r.extensionPhase === 'number' && r.extensionPhase > 0) || Boolean(r.parentPermitId);
      if (isExt) {
        perpanjangan++;
      }

      if (st.startsWith("Menunggu") || st === "Review PIC" || st === "Review HSE") {
        pending++;
      } else if (st === "Disetujui") {
        disetujui++;
      } else if (st === "Ditolak") {
        ditolak++;
      }
    });

    return {
      all: activeTotal,
      pending,
      disetujui,
      perpanjangan,
      selesai,
      ditolak,
    };
  }, [requests]);

  const filteredRequests = useMemo(() => {
    const todayStr = new Date().toLocaleDateString('en-CA');

    return requests.filter((req) => {
      // Safety filter: Izin Selesai dan Izin yang masa kerjanya telah berakhir langsung masuk ke menu Riwayat
      const isPast = (req.status === "Disetujui" || !req.status) && req.selesaiKerja && req.selesaiKerja < todayStr;
      if (req.status === "Selesai" || isPast) {
        return false;
      }

      const isExt = req.requestType === 'Perpanjangan' || (typeof req.extensionPhase === 'number' && req.extensionPhase > 0) || Boolean(req.parentPermitId);

      if (statusFilter !== "ALL") {
        if (statusFilter === "PENDING") {
          const st = req.status || "";
          if (!st.startsWith("Menunggu") && st !== "Review PIC" && st !== "Review HSE") {
            return false;
          }
        } else if (statusFilter === "PERPANJANGAN") {
          if (!isExt) {
            return false;
          }
        } else if (req.status !== statusFilter) {
          return false;
        }
      }

      if (typeFilter !== "ALL") {
        if (typeFilter === "PERPANJANGAN" && !isExt) return false;
        if (typeFilter === "BARU" && isExt) return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const idMatch = req.id?.toLowerCase().includes(q);
        const jobMatch = req.jenisPekerjaan?.toLowerCase().includes(q);
        const locMatch = req.lokasi?.toLowerCase().includes(q);
        if (!idMatch && !jobMatch && !locMatch) return false;
      }

      return true;
    });
  }, [requests, statusFilter, typeFilter, searchQuery]);

  const handleResubmit = (req: any) => {
    navigate("/create-request", { 
      state: { 
        resubmitMode: true, 
        originalId: req.rawId || req.id, 
        permitNumber: req.id,
        rejectReason: req.rejectReason || req.alasanPenolakan,
        ...req 
      } 
    });
  };

  const handleExtend = (req: any) => {
    if (req.hasActiveChild) {
      showSystemAlert("Izin kerja ini sudah pernah diajukan perpanjangan ke fase berikutnya. Silakan lanjutkan dari dokumen perpanjangan terbaru.");
      return;
    }
    navigate("/create-request", { 
      state: { 
        extendMode: true, 
        originalId: req.rawId || req.id, 
        permitNumber: req.id,
        extensionPhase: req.extensionPhase,
        rootPermitId: req.rootPermitId,
        rootPermitNumber: req.rootPermit?.permitNumber || req.parentPermit?.permitNumber || req.id,
        rootStartDate: req.cumulativeStartDate || req.rootPermit?.startDate || req.mulaiKerja,
        parentPermitId: req.rawId,
        parentPermitNumber: req.id,
        ...req 
      } 
    });
  };

  const handleOpenPrintModal = (permit: any) => {
    if (!canPrintPermit(permit.status)) {
      showSystemAlert("Dokumen Izin Kerja resmi hanya dapat dicetak setelah disetujui penuh oleh seluruh pihak berwenang (hingga HRD & GA Division Head).");
      return;
    }
    setPrintModalPermit(permit);
  };

  const fetchRequests = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.getMyRequests();
      if (res.success && res.data) {
        const mapped = res.data.map(mapApiToRequest);
        mapped.sort((a: any, b: any) => (b.rawId || 0) - (a.rawId || 0));
        setRequests(mapped);
      } else {
        setRequests([]);
      }
    } catch (err: any) {
      console.warn("Could not fetch my requests from API:", err.message);
      setRequests([]);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const approvalFlow = usePermitInlineApproval({
    selectedRequest,
    setSelectedRequest,
    onRefresh: () => fetchRequests(true),
  });

  useEffect(() => {
    // Load extension window setting
    api.getSettings().then(sRes => {
      if (sRes?.success && sRes.data?.map?.extension_window_days) {
        setExtensionWindowDays(Number(sRes.data.map.extension_window_days) || 3);
      }
    }).catch(() => {});

    fetchRequests();
  }, []);

  return (
    <div className="flex-1 flex flex-col h-full bg-background overflow-hidden relative">
      <Header title="Izin Saya" />
      
      <main className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8">
        <div className="max-w-7xl mx-auto space-y-6">
          <div className="flex justify-between items-end">
            <div>
              <h2 className="text-2xl font-bold text-gray-900">Daftar Izin Kerja Saya</h2>
              <p className="text-sm text-gray-500 mt-1">Kelola dan pantau seluruh status izin aktif maupun riwayat arsip pengajuan Anda.</p>
            </div>
            {loading && <span className="text-xs text-primary font-medium animate-pulse">Memuat data dari server...</span>}
          </div>

          {/* Combined Filter & Search Bar */}
          <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs space-y-3">
            {/* Filter Pills */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
              {/* Semua Status */}
              <button
                type="button"
                onClick={() => {
                  setStatusFilter("ALL");
                  setTypeFilter("ALL");
                }}
                className={cn(
                  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer whitespace-nowrap",
                  statusFilter === "ALL" && typeFilter === "ALL"
                    ? "bg-[#162f65] text-white shadow-xs"
                    : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
                )}
              >
                <Layers size={13} className={statusFilter === "ALL" && typeFilter === "ALL" ? "text-white" : "text-slate-500"} />
                <span>Semua Status</span>
                <span className={cn(
                  "px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold",
                  statusFilter === "ALL" && typeFilter === "ALL" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                )}>
                  {statusCounts.all}
                </span>
              </button>

              {/* Menunggu / Pending */}
              <button
                type="button"
                onClick={() => {
                  setStatusFilter("PENDING");
                  setTypeFilter("ALL");
                }}
                className={cn(
                  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer whitespace-nowrap",
                  statusFilter === "PENDING"
                    ? "bg-[#162f65] text-white shadow-xs"
                    : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
                )}
              >
                <Hourglass size={13} className={statusFilter === "PENDING" ? "text-white" : "text-amber-600"} />
                <span>Menunggu Approval</span>
                <span className={cn(
                  "px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold",
                  statusFilter === "PENDING" ? "bg-white/20 text-white" : "bg-amber-50 text-amber-700 border border-amber-200"
                )}>
                  {statusCounts.pending}
                </span>
              </button>

              {/* Disetujui */}
              <button
                type="button"
                onClick={() => {
                  setStatusFilter("Disetujui");
                  setTypeFilter("ALL");
                }}
                className={cn(
                  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer whitespace-nowrap",
                  statusFilter === "Disetujui" && typeFilter === "ALL"
                    ? "bg-[#162f65] text-white shadow-xs"
                    : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
                )}
              >
                <CheckCircle size={13} className={statusFilter === "Disetujui" && typeFilter === "ALL" ? "text-white" : "text-emerald-600"} />
                <span>Disetujui</span>
                <span className={cn(
                  "px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold",
                  statusFilter === "Disetujui" && typeFilter === "ALL" ? "bg-white/20 text-white" : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                )}>
                  {statusCounts.disetujui}
                </span>
              </button>

              {/* Filter Perpanjangan (Baru Ditambahkan Sesuai Permintaan User) */}
              <button
                type="button"
                onClick={() => {
                  if (statusFilter === "PERPANJANGAN" || typeFilter === "PERPANJANGAN") {
                    setStatusFilter("ALL");
                    setTypeFilter("ALL");
                  } else {
                    setStatusFilter("PERPANJANGAN");
                    setTypeFilter("ALL");
                  }
                }}
                className={cn(
                  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer whitespace-nowrap",
                  statusFilter === "PERPANJANGAN" || typeFilter === "PERPANJANGAN"
                    ? "bg-[#162f65] text-white shadow-xs"
                    : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
                )}
              >
                <CalendarPlus size={13} className={statusFilter === "PERPANJANGAN" || typeFilter === "PERPANJANGAN" ? "text-white" : "text-amber-600"} />
                <span>Perpanjangan</span>
                <span className={cn(
                  "px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold",
                  statusFilter === "PERPANJANGAN" || typeFilter === "PERPANJANGAN"
                    ? "bg-white/20 text-white"
                    : "bg-amber-50 text-amber-700 border border-amber-200"
                )}>
                  {statusCounts.perpanjangan}
                </span>
              </button>

              {/* Ditolak */}
              <button
                type="button"
                onClick={() => {
                  setStatusFilter("Ditolak");
                  setTypeFilter("ALL");
                }}
                className={cn(
                  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer whitespace-nowrap",
                  statusFilter === "Ditolak"
                    ? "bg-[#162f65] text-white shadow-xs"
                    : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
                )}
              >
                <XCircle size={13} className={statusFilter === "Ditolak" ? "text-white" : "text-rose-600"} />
                <span>Ditolak</span>
                <span className={cn(
                  "px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold",
                  statusFilter === "Ditolak" ? "bg-white/20 text-white" : "bg-rose-50 text-rose-700 border border-rose-200"
                )}>
                  {statusCounts.ditolak}
                </span>
              </button>
            </div>

            {/* Search Box, Dropdown Tipe & Counter */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <div className="flex items-center gap-2 flex-1 max-w-lg">
                <div className="relative flex-1">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nomor izin (WP-...), pekerjaan, lokasi..."
                    className="w-full pl-9 pr-8 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:border-primary bg-slate-50/50"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      aria-label="Hapus pencarian"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer p-0.5"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                {/* Dropdown Filter Tipe Izin */}
                <select
                  value={statusFilter === "PERPANJANGAN" ? "PERPANJANGAN" : typeFilter}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === "PERPANJANGAN") {
                      setStatusFilter("PERPANJANGAN");
                      setTypeFilter("ALL");
                    } else {
                      if (statusFilter === "PERPANJANGAN") setStatusFilter("ALL");
                      setTypeFilter(val);
                    }
                  }}
                  className="text-xs border border-slate-300 rounded-xl px-2.5 py-2 bg-slate-50/50 text-slate-700 font-semibold focus:outline-none focus:border-primary cursor-pointer shrink-0"
                  title="Filter Tipe Permohonan"
                >
                  <option value="ALL">Semua Tipe</option>
                  <option value="BARU">Izin Baru</option>
                  <option value="PERPANJANGAN">Khusus Perpanjangan</option>
                </select>
              </div>

              <div className="flex items-center gap-3 text-xs text-slate-500 font-medium">
                {(statusFilter !== "ALL" || typeFilter !== "ALL" || searchQuery) && (
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter("ALL");
                      setTypeFilter("ALL");
                      setSearchQuery("");
                    }}
                    className="text-primary hover:underline font-bold text-xs cursor-pointer"
                  >
                    Reset Filter
                  </button>
                )}
                <span>
                  Menampilkan <strong>{filteredRequests.length}</strong> dari {requests.length} izin kerja
                </span>
              </div>
            </div>
          </div>

          {/* Desktop Table (Boxed Data Table style) */}
          <div className="hidden sm:block bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-primary-container/20">
                  <tr>
                    <th className="px-5 py-4 text-xs font-semibold text-gray-600 uppercase tracking-wider">No. Izin</th>
                    <th className="px-5 py-4 text-xs font-semibold text-gray-600 uppercase tracking-wider">Pekerjaan</th>
                    <th className="px-5 py-4 text-xs font-semibold text-gray-600 uppercase tracking-wider">Lokasi</th>
                    <th className="px-5 py-4 text-xs font-semibold text-gray-600 uppercase tracking-wider">Tanggal</th>
                    <th className="px-5 py-4 text-xs font-semibold text-gray-600 uppercase tracking-wider">Status</th>
                    <th className="px-5 py-4 text-xs font-semibold text-gray-600 uppercase tracking-wider text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="py-16 text-center">
                        <K3Loader size="md" text="Memuat izin kerja..." />
                      </td>
                    </tr>
                  ) : filteredRequests.length > 0 ? (
                    filteredRequests.map((req) => (
                      <tr key={req.id} className="hover:bg-gray-50/50 transition-colors">
                        <td className="px-5 py-4 text-sm font-bold text-gray-900 whitespace-nowrap">
                          <div className="font-mono text-gray-900">{req.id}</div>
                          {req.requestType === 'Perpanjangan' && (
                            <div className="mt-1 flex flex-col gap-0.5">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200" title={`Diperpanjang dari izin ${req.parentPermit?.permitNumber || req.parentPermitId}`}>
                                Perpanjangan Ke-{req.extensionPhase || 1}
                              </span>
                              {req.hasActiveChild && (
                                <span className="text-[9px] text-blue-600 font-medium">
                                  Dilanjutkan ke Fase berikutnya
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-5 py-4 text-sm font-medium text-gray-700">{req.jenisPekerjaan}</td>
                        <td className="px-5 py-4 text-sm text-gray-500">{req.lokasi}</td>
                        <td className="px-5 py-4 text-sm text-gray-500 whitespace-nowrap">
                          <div className="font-medium text-gray-800">{formatDateDDMMYY(req.mulaiKerja)} s/d {formatDateDDMMYY(req.selesaiKerja)}</div>
                          {req.projectEndDate && req.projectEndDate > req.selesaiKerja && (
                            <div className="text-[10.5px] font-semibold text-blue-700 mt-0.5">
                              Target Proyek: s/d {formatDateDDMMYY(req.projectEndDate)}
                            </div>
                          )}
                          {req.requestType === 'Perpanjangan' && req.cumulativeStartDate && (
                            <div className="text-[11px] font-semibold text-amber-700 mt-0.5 flex items-center gap-1.5 whitespace-nowrap">
                              <span>Kumulatif: {formatDateDDMMYY(req.cumulativeStartDate)} s/d {formatDateDDMMYY(req.cumulativeEndDate)}</span>
                              <span className="inline-flex items-center text-[10px] font-bold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded whitespace-nowrap shrink-0">
                                {calculateInclusiveDays(req.cumulativeStartDate, req.cumulativeEndDate)} Hari
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="px-5 py-4 whitespace-nowrap">
                          <div className="inline-flex flex-col items-start gap-1">
                            <span className={cn("px-2.5 py-1 rounded-full text-xs font-bold tracking-wide uppercase", getStatusBadge(req.status))}>
                              {formatPermitStatus(req.status)}
                            </span>
                            {req.status === "Ditolak" && req.updatedAt && (
                              <span className="text-[10px] text-slate-500 font-medium">
                                {(() => {
                                  const hours = getRemainingHours(req.updatedAt, 24);
                                  return hours && hours > 0 ? `Arsip dlm ${hours}j` : "Segera diarsipkan";
                                })()}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-5 py-4 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-2">
                            {canUserResubmitPermit(req, user) && (
                              <button 
                                onClick={() => handleResubmit(req)}
                                className="p-2 text-blue-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer" 
                                title="Ajukan Kembali Izin Kerja Ini (Koreksi Tanggal & Kirim Ulang)"
                              >
                                <RotateCcw size={18} />
                              </button>
                            )}
                            {canUserExtendPermit(req, user, extensionWindowDays) && (
                              <button 
                                onClick={() => handleExtend(req)}
                                className="p-2 text-amber-600 hover:text-amber-700 hover:bg-amber-50 rounded-lg transition-colors cursor-pointer" 
                                title={`Perpanjang Izin Kerja (Fase ${(req.extensionPhase || 0) + 1})`}
                              >
                                <CalendarPlus size={18} />
                              </button>
                            )}
                            <button 
                              onClick={() => setSelectedRequest(req)}
                              className="p-2 text-gray-400 hover:text-primary hover:bg-primary-container/50 rounded-lg transition-colors cursor-pointer" 
                              title="Lihat Detail"
                            >
                              <Eye size={18} />
                            </button>
                            {auth.hasAnyPermission(["permits.own.manage", "permits.history.manage"]) && (
                              canPrintPermit(req.status) ? (
                                <button 
                                  onClick={() => handleOpenPrintModal(req)} 
                                  className="p-2 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer" 
                                  title="Cetak & Unduh Surat Izin Kerja Resmi"
                                >
                                  <Printer size={18} />
                                </button>
                              ) : (
                                <button 
                                  disabled
                                  className="p-2 text-gray-300 bg-gray-50 rounded-lg cursor-not-allowed opacity-60" 
                                  title={`Cetak Terkunci: Menunggu persetujuan akhir dari HRD & GA Division Head (Status: ${formatPermitStatus(req.status)})`}
                                >
                                  <Lock size={18} className="text-gray-400" />
                                </button>
                              )
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={6} className="px-6 py-12 text-center text-gray-500">
                        <FileText size={40} className="mx-auto mb-3 opacity-20" />
                        <p className="text-base font-medium text-gray-800">
                          {requests.length === 0 ? "Belum Ada Izin Kerja" : "Tidak Ada Izin Kerja yang Cocok"}
                        </p>
                        <p className="text-xs text-gray-500 mt-1 max-w-md mx-auto">
                          {requests.length === 0 
                            ? "Anda belum memiliki riwayat pengajuan izin kerja. Klik 'Buat Izin Kerja' untuk mengajukan permohonan." 
                            : "Tidak ditemukan izin kerja yang sesuai dengan filter atau kata kunci pencarian Anda."}
                        </p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Card Layout */}
          <div className="sm:hidden space-y-4">
            {loading ? (
              <div className="py-14 bg-white rounded-xl border border-gray-200 flex justify-center shadow-xs">
                <K3Loader size="md" text="Memuat izin kerja..." />
              </div>
            ) : filteredRequests.length > 0 ? (
              filteredRequests.map((req) => (
                <div key={req.id} className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm relative space-y-4">
                <div className="flex justify-between items-start">
                  <div className="flex items-center gap-2">
                    <FileText size={16} className="text-gray-400 shrink-0" />
                    <div>
                      <span className="text-sm font-bold text-gray-900 font-mono">{req.id}</span>
                      {req.requestType === 'Perpanjangan' && (
                        <div className="mt-0.5 flex flex-col gap-0.5">
                          <span className="inline-block px-1.5 py-0.2 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                            Perpanjangan Ke-{req.extensionPhase || 1}
                          </span>
                          {req.hasActiveChild && (
                            <span className="text-[9px] text-blue-600 font-medium">
                              Dilanjutkan ke Fase berikutnya
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-0.5">
                    <span className={cn("px-2 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider", getStatusBadge(req.status))}>
                      {formatPermitStatus(req.status)}
                    </span>
                    {(req.status === "Ditolak" || req.status === "Selesai") && req.updatedAt && (
                      <span className="text-[9px] text-slate-500 font-medium">
                        {(() => {
                          const hours = getRemainingHours(req.updatedAt, 12);
                          return hours && hours > 0 ? `Arsip dlm ${hours}j` : "Segera diarsipkan";
                        })()}
                      </span>
                    )}
                  </div>
                </div>
                
                <div>
                  <h4 className="text-sm font-semibold text-gray-800 leading-tight">{req.jenisPekerjaan}</h4>
                  <p className="text-xs text-gray-500 mt-1">{req.lokasi}</p>
                </div>
                
                <div className="pt-3 border-t border-gray-100 flex items-center justify-between">
                  <div className="text-xs">
                    <div className="font-medium text-gray-800">{formatDateDDMMYY(req.mulaiKerja)} s/d {formatDateDDMMYY(req.selesaiKerja)}</div>
                    {req.projectEndDate && req.projectEndDate > req.selesaiKerja && (
                      <div className="text-[10px] font-semibold text-blue-700 mt-0.5">
                        Target Proyek: s/d {formatDateDDMMYY(req.projectEndDate)}
                      </div>
                    )}
                    {req.requestType === 'Perpanjangan' && req.cumulativeStartDate && (
                      <div className="text-[10px] font-semibold text-amber-700 mt-0.5">
                        Kumulatif: {formatDateDDMMYY(req.cumulativeStartDate)} s/d {formatDateDDMMYY(req.cumulativeEndDate)} ({calculateInclusiveDays(req.cumulativeStartDate, req.cumulativeEndDate)} Hari)
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2">
                    {canUserResubmitPermit(req, user) && (
                      <button 
                        onClick={() => handleResubmit(req)}
                        className="p-2 text-blue-700 hover:text-blue-800 bg-blue-50 rounded-lg transition-colors cursor-pointer" 
                        title="Ajukan Kembali Izin Kerja Ini"
                      >
                        <RotateCcw size={16} />
                      </button>
                    )}
                    {canUserExtendPermit(req, user, extensionWindowDays) && (
                      <button 
                        onClick={() => handleExtend(req)}
                        className="p-2 text-amber-600 hover:text-amber-700 bg-amber-50 rounded-lg transition-colors cursor-pointer"
                        title={`Perpanjang Izin Kerja (Fase ${(req.extensionPhase || 0) + 1})`}
                      >
                        <CalendarPlus size={16} />
                      </button>
                    )}
                    <button 
                      onClick={() => setSelectedRequest(req)}
                      className="p-2 text-gray-500 hover:text-primary bg-gray-50 hover:bg-primary-container/30 rounded-lg transition-colors"
                    >
                      <Eye size={16} />
                    </button>
                    {auth.hasAnyPermission(["permits.own.manage", "permits.history.manage"]) && (
                      canPrintPermit(req.status) ? (
                        <button 
                          onClick={() => handleOpenPrintModal(req)}
                          className="p-2 text-emerald-600 hover:text-emerald-700 bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                          title="Cetak Permit"
                        >
                          <Printer size={16} />
                        </button>
                      ) : (
                        <button 
                          disabled
                          className="p-2 text-gray-300 bg-gray-50 rounded-lg cursor-not-allowed opacity-60"
                          title="Cetak Terkunci: Menunggu persetujuan akhir HRD & GA Division Head"
                        >
                          <Lock size={16} className="text-gray-400" />
                        </button>
                      )
                    )}
                  </div>
                </div>
              </div>
            ))
          ) : (
            <div className="bg-white p-8 rounded-xl border border-gray-200 text-center text-gray-500">
              <FileText size={32} className="mx-auto mb-2 opacity-20" />
              <p className="text-sm font-semibold text-gray-700">
                {requests.length === 0 ? "Belum Ada Izin Kerja" : "Tidak Ada Izin Kerja yang Cocok"}
              </p>
              <p className="text-xs text-gray-400 mt-1 max-w-md mx-auto">
                {requests.length === 0 
                  ? "Anda belum memiliki pengajuan izin kerja. Klik 'Buat Izin Kerja' untuk mengajukan permohonan." 
                  : "Tidak ditemukan izin kerja yang sesuai dengan filter atau kata kunci pencarian Anda."}
              </p>
            </div>
          )}
          </div>

        </div>
      </main>

      {/* View Detail Modal - Full Screen or Large Modal */}
      {selectedRequest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-2 sm:p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-4xl max-h-[95vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
            
            {/* Modal Header */}
            <div className="flex justify-between items-start sm:items-center p-4 sm:p-6 border-b border-gray-100 bg-white z-10 shrink-0">
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                  <h3 className="text-xl font-bold text-gray-900 flex items-center gap-2">
                    <FileCheck className="text-primary" size={24} />
                    {selectedRequest.id}
                  </h3>
                  <span className={cn("inline-flex self-start sm:self-auto px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider", getStatusBadge(selectedRequest.status))}>
                    {formatPermitStatus(selectedRequest.status)}
                  </span>
                </div>
                <p className="text-sm font-medium text-gray-500 mt-1">
                  {selectedRequest.jenisPekerjaan} - {selectedRequest.namaKontraktor}
                </p>
              </div>
              <button 
                onClick={() => setSelectedRequest(null)} 
                className="p-2 shrink-0 text-gray-400 hover:text-gray-600 bg-gray-50 hover:bg-gray-100 rounded-full transition-colors"
              >
                <X size={20} />
              </button>
            </div>
            
            {/* Modal Body - Scrollable */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-gray-50/30">
              <div className="space-y-6">

                {/* 0. Alur Persetujuan Berjenjang (Sequential Stepper) */}
                <ApprovalWorkflowStepper
                  status={selectedRequest.status}
                  currentRole={auth.getRole()}
                  approvals={selectedRequest.approvals}
                  rejectReason={selectedRequest.rejectReason}
                />

                {/* 0.4. Timeline Rantai Fase Proyek */}
                <ProjectPhaseTimeline
                  currentPermitId={selectedRequest.rawId || selectedRequest.id}
                  permit={selectedRequest}
                  phases={selectedRequest.projectChain?.length ? selectedRequest.projectChain : undefined}
                  rootPermitNumber={selectedRequest.rootPermit?.permitNumber || selectedRequest.parentPermit?.permitNumber || selectedRequest.id}
                  cumulativeStartDate={selectedRequest.cumulativeStartDate}
                  cumulativeEndDate={selectedRequest.cumulativeEndDate}
                />

                {/* 0.5. Info Audit Jejak Perpanjangan Izin (Khusus Tipe Perpanjangan) */}
                {selectedRequest.requestType === 'Perpanjangan' && (
                  <div className="bg-amber-50/90 border border-amber-200 rounded-xl p-4 sm:p-5 shadow-sm space-y-3 animate-in fade-in">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 bg-amber-100 text-amber-800 rounded-lg shrink-0">
                        <CalendarPlus size={20} />
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-amber-950">
                          Informasi Audit Perpanjangan Izin Kerja Ke-{selectedRequest.extensionPhase || 1}
                        </h4>
                        <p className="text-xs text-amber-800 mt-0.5">
                          Izin ini diterbitkan sebagai kelanjutan legal Fase {selectedRequest.extensionPhase || 1} dari proyek izin kerja.
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-amber-200/70 text-xs">
                      <div className="bg-white/90 p-3 rounded-lg border border-amber-200">
                        <span className="text-gray-500 block font-medium">Izin Induk & Acuan:</span>
                        <strong className="text-sm text-gray-900 block font-mono mt-0.5">
                          {selectedRequest.rootPermit?.permitNumber || selectedRequest.parentPermit?.permitNumber || "Izin Induk"}
                        </strong>
                        <span className="text-gray-500 text-[11px] block mt-1">
                          {selectedRequest.parentPermit?.permitNumber && selectedRequest.parentPermit.permitNumber !== (selectedRequest.rootPermit?.permitNumber || '')
                            ? `Fase sebelumnya: ${selectedRequest.parentPermit.permitNumber}`
                            : `Mulai Awal: ${formatDateDDMMYY(selectedRequest.cumulativeStartDate)}`}
                        </span>
                      </div>
                      <div className="bg-white/90 p-3 rounded-lg border border-amber-200">
                        <span className="text-gray-500 block font-medium">
                          Periode Aktif Fase {selectedRequest.extensionPhase || 1}:
                        </span>
                        <strong className="text-sm text-amber-900 block mt-0.5 font-mono">
                          {formatDateDDMMYY(selectedRequest.mulaiKerja)} s/d {formatDateDDMMYY(selectedRequest.selesaiKerja)}
                        </strong>
                        <span className="text-amber-800 text-[11px] font-medium block mt-1">
                          Durasi: {calculateInclusiveDays(selectedRequest.mulaiKerja, selectedRequest.selesaiKerja)} Hari Kalender (Maks. 6)
                        </span>
                      </div>
                      <div className="bg-amber-100/70 p-3 rounded-lg border border-amber-300">
                        <span className="text-amber-900 block font-bold">Rentang Kumulatif Proyek:</span>
                        <strong className="text-sm text-amber-950 block mt-0.5 font-mono">
                          {formatDateDDMMYY(selectedRequest.cumulativeStartDate)} s/d {formatDateDDMMYY(selectedRequest.cumulativeEndDate)}
                        </strong>
                        <span className="text-amber-900 font-bold text-[11px] block mt-1">
                          Total Durasi Proyek: {calculateInclusiveDays(selectedRequest.cumulativeStartDate, selectedRequest.cumulativeEndDate)} Hari Kalender
                        </span>
                      </div>
                    </div>
                  </div>
                )}
                
                {/* 1. Data Vendor & Pekerjaan */}
                <section>
                  <div className="flex items-center gap-2 mb-4">
                    <Briefcase className="text-primary" size={18} />
                    <h4 className="text-base font-bold text-gray-900">1. Data Vendor & Pekerjaan</h4>
                  </div>
                  <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-y-4 gap-x-6 text-sm">
                    <div><span className="block text-xs text-gray-500">Tipe Request</span><span className="font-semibold text-gray-900">{selectedRequest.requestType}</span></div>
                    <div><span className="block text-xs text-gray-500">Nama Vendor</span><span className="font-semibold text-gray-900">{selectedRequest.namaKontraktor}</span></div>
                    <div><span className="block text-xs text-gray-500">Lokasi Kerja</span><span className="font-semibold text-gray-900">{selectedRequest.lokasi}</span></div>
                    <div>
                      <span className="block text-xs text-gray-500">Tanggal Pelaksanaan Proyek</span>
                      <span className="font-semibold text-blue-900">
                        {formatDateDDMMYY(selectedRequest.cumulativeStartDate || selectedRequest.mulaiKerja)} s/d {formatDateDDMMYY(selectedRequest.projectEndDate || selectedRequest.rootPermit?.projectEndDate || selectedRequest.selesaiKerja)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-xs text-gray-500">Masa Berlaku Izin Aktif</span>
                      <span className="font-semibold text-gray-900">
                        {formatDateDDMMYY(selectedRequest.mulaiKerja)} s/d {formatDateDDMMYY(selectedRequest.selesaiKerja)} ({calculateInclusiveDays(selectedRequest.mulaiKerja, selectedRequest.selesaiKerja)} Hari)
                      </span>
                    </div>
                    <div><span className="block text-xs text-gray-500">Jam Kerja</span><span className="font-semibold text-gray-900">{selectedRequest.jamKerjaMulai} - {selectedRequest.jamKerjaAkhir}</span></div>
                    <div><span className="block text-xs text-gray-500">Total Tenaga Kerja</span><span className="font-semibold text-gray-900">{selectedRequest.totalTenagaKerja} Orang</span></div>
                    
                    <div className="col-span-full border-t border-gray-100 pt-3 mt-1 grid grid-cols-1 md:grid-cols-3 gap-3 bg-gray-50/70 p-3 rounded-xl border border-gray-100">
                      <div>
                        <div className="flex items-center gap-1.5 mb-1">
                          <span className="text-xs text-gray-500 font-medium">Penanggung Jawab</span>
                          <span className="text-[10px] font-semibold bg-blue-100 text-blue-700 px-1.5 py-0.2 rounded border border-blue-200">Vendor</span>
                        </div>
                        <span className="font-semibold text-gray-900 block">{selectedRequest.penanggungJawab}</span>
                        <span className="text-xs text-gray-500 font-mono">{selectedRequest.noHpPJ || "-"}</span>
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5 mb-1">
                          <span className="text-xs text-gray-500 font-medium">Pengawas Pekerjaan</span>
                          <span className="text-[10px] font-semibold bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded border border-emerald-200">Internal Widatra</span>
                        </div>
                        <span className="font-semibold text-gray-900 block">{selectedRequest.pengawasPekerjaan}</span>
                        <span className="text-xs text-gray-500 font-mono">{selectedRequest.noHpPengawas || "-"}</span>
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5 mb-1">
                          <span className="text-xs text-gray-500 font-medium">Pengawas K3/HSE</span>
                          <span className="text-[10px] font-semibold bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded border border-emerald-200">Internal Widatra</span>
                        </div>
                        <span className="font-semibold text-gray-900 block">{selectedRequest.pengawasHse}</span>
                        <span className="text-xs text-gray-500 font-mono">{selectedRequest.noHpHse || "-"}</span>
                      </div>
                    </div>
                  </div>
                </section>

                {/* 2. Jenis Izin & APD */}
                <section>
                  <div className="flex items-center gap-2 mb-4">
                    <Shield className="text-primary" size={18} />
                    <h4 className="text-base font-bold text-gray-900">2. Klasifikasi Izin & Keselamatan</h4>
                  </div>
                  <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden flex flex-col md:flex-row">
                    <div className="flex-1 p-5 border-b md:border-b-0 md:border-r border-gray-100">
                      <span className="block text-xs text-gray-500 mb-3">Jenis Izin Kerja (Permit Type)</span>
                      <div className="flex flex-wrap gap-2">
                        {selectedRequest.permitTypes.map((pt: string, i: number) => (
                          <span key={i} className="inline-flex items-center gap-1 px-2.5 py-1 bg-primary-container/30 text-primary border border-primary-container rounded-lg text-xs font-medium">
                            <CheckCircle2 size={12} /> {pt}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="flex-1 p-5 border-b md:border-b-0 md:border-r border-gray-100">
                      <span className="block text-xs text-gray-500 mb-3">Alat Pelindung Diri (APD)</span>
                      <ul className="list-disc list-inside text-sm text-gray-700 space-y-1">
                        {selectedRequest.ppe.map((item: string, i: number) => <li key={i}>{item}</li>)}
                      </ul>
                    </div>
                    <div className="flex-1 p-5">
                      <span className="block text-xs text-gray-500 mb-3">Mesin / Peralatan Kerja</span>
                      <ul className="list-disc list-inside text-sm text-gray-700 space-y-1">
                        {selectedRequest.workEquipment.map((item: string, i: number) => <li key={i}>{item}</li>)}
                      </ul>
                    </div>
                  </div>
                </section>

                {/* 3. Tenaga Kerja */}
                <section>
                  <div className="flex items-center gap-2 mb-4">
                    <Users className="text-primary" size={18} />
                    <h4 className="text-base font-bold text-gray-900">3. Data Tenaga Kerja</h4>
                  </div>
                  <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead className="bg-gray-50/80">
                        <tr>
                          <th className="px-4 py-3 text-xs font-semibold text-gray-600 border-b border-gray-200 w-12 text-center">No</th>
                          <th className="px-4 py-3 text-xs font-semibold text-gray-600 border-b border-gray-200">Nama Lengkap</th>
                          <th className="px-4 py-3 text-xs font-semibold text-gray-600 border-b border-gray-200">Jabatan</th>
                          <th className="px-4 py-3 text-xs font-semibold text-gray-600 border-b border-gray-200">Alamat</th>
                          <th className="px-4 py-3 text-xs font-semibold text-gray-600 border-b border-gray-200 text-center w-36">ID Card / Foto</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {selectedRequest.pekerja && selectedRequest.pekerja.length > 0 ? (
                          selectedRequest.pekerja.map((p: any, i: number) => (
                            <tr key={p.id || i}>
                              <td className="px-4 py-3 text-center text-gray-500">{i + 1}</td>
                              <td className="px-4 py-3 font-medium text-gray-900">{p.nama}</td>
                              <td className="px-4 py-3 text-gray-700">{p.jabatan}</td>
                              <td className="px-4 py-3 text-gray-500">{p.alamat || "-"}</td>
                              <td className="px-4 py-3 text-center">
                                {p.id_card_photo ? (
                                  <button
                                    type="button"
                                    onClick={() => setPreviewPhoto(p.id_card_photo)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold rounded-lg border border-blue-200 transition-colors cursor-pointer"
                                    title="Klik untuk melihat foto ID Card / KTP"
                                  >
                                    <Eye size={14} />
                                    <span>Lihat Foto</span>
                                  </button>
                                ) : (
                                  <span className="text-xs text-gray-400 italic">Tidak ada foto</span>
                                )}
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={5} className="px-4 py-6 text-center text-gray-400 italic">
                              Tidak ada data tenaga kerja terdaftar
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* 4. JSA */}
                <section>
                  <div className="flex items-center gap-2 mb-4">
                    <AlertTriangle className="text-warning" size={18} />
                    <h4 className="text-base font-bold text-gray-900">4. Job Safety Analysis (JSA)</h4>
                  </div>
                  <div className="space-y-3">
                    {selectedRequest.jsa.map((j: any, i: number) => (
                      <div key={j.id} className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
                        <div className="bg-warning-container/20 px-4 py-2 border-b border-gray-100 flex items-center gap-2">
                          <span className="font-bold text-on-warning text-xs px-2 py-0.5 bg-warning rounded">Step {i + 1}</span>
                          <span className="font-semibold text-sm text-gray-900">{j.tahapan}</span>
                        </div>
                        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                          <div>
                            <span className="block text-xs font-medium text-gray-500 mb-1">Peralatan</span>
                            <span className="text-gray-900">{j.peralatan}</span>
                          </div>
                          <div>
                            <span className="block text-xs font-medium text-gray-500 mb-1">Potensi Bahaya</span>
                            <span className="text-error font-medium">{j.potensi}</span>
                          </div>
                          <div>
                            <span className="block text-xs font-medium text-gray-500 mb-1">Pengendalian Bahaya</span>
                            <span className="text-success font-medium">{j.pengendalian}</span>
                          </div>
                          <div>
                            <span className="block text-xs font-medium text-gray-500 mb-1">Tanggap Darurat</span>
                            <span className="text-gray-900">{j.tanggapDarurat}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                {/* 5. Deklarasi & Disclaimer Otorisasi Reviewer */}
                <PermitAuthorizationSection
                  visible={approvalFlow.canAct}
                  isHseStage={approvalFlow.isHseStage}
                  safetyOfficers={approvalFlow.safetyOfficers}
                  selectedSafetyOfficerId={approvalFlow.selectedSafetyOfficerId}
                  onSelectSafetyOfficer={approvalFlow.setSelectedSafetyOfficerId}
                  disclaimerChecked={approvalFlow.disclaimerChecked}
                  onToggleDisclaimer={approvalFlow.setDisclaimerChecked}
                />

              </div>
            </div>
            
            {/* Modal Footer */}
            <div className="p-3.5 sm:p-5 border-t border-gray-100 bg-white flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-2.5 sm:gap-3 shrink-0">
              <div className="flex items-center gap-2">
                {approvalFlow.canAct ? (
                  auth.hasAnyPermission([
                    "permits.own.manage",
                    "permits.history.manage",
                    "review.pic.approve",
                    "review.hse.approve",
                    "review.ga_dept.approve",
                    "review.ga_div.approve",
                    "review.close.manage",
                  ]) && (
                    <button
                      type="button"
                      onClick={() => setPrintModalPermit(selectedRequest)}
                      className="w-full sm:w-auto px-4 py-2 text-xs sm:text-sm font-bold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Printer size={15} /> Cetak Lembar Izin
                    </button>
                  )
                ) : (
                  !canPrintPermit(selectedRequest.status) && (
                    <div className={cn("flex items-center gap-2 text-xs px-3 py-1.5 rounded-lg border", selectedRequest.status === "Ditolak" ? "text-rose-800 bg-rose-50 border-rose-200" : "text-amber-800 bg-amber-50 border-amber-200")}>
                      <Lock size={14} className="shrink-0 text-amber-600" />
                      {selectedRequest.status === "Ditolak" ? (
                        <span>Izin kerja ini <strong>ditolak</strong> dan tidak dapat diterbitkan sebagai dokumen resmi.</span>
                      ) : (
                        <span>Dokumen resmi baru dapat dicetak setelah disetujui penuh oleh <strong>HRD & GA Division Head</strong>.</span>
                      )}
                    </div>
                  )
                )}
              </div>
              <div className="flex items-center gap-2 sm:gap-3 flex-wrap justify-end">
                {canUserResubmitPermit(selectedRequest, user) && (
                  <button 
                    onClick={() => {
                      const req = selectedRequest;
                      setSelectedRequest(null);
                      handleResubmit(req);
                    }}
                    className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg flex items-center gap-2 transition-colors cursor-pointer shadow-sm whitespace-nowrap"
                    title="Ajukan kembali izin kerja ini dengan mengisi periode tanggal baru"
                  >
                    <RotateCcw size={16} /> Ajukan Kembali
                  </button>
                )}
                {canUserExtendPermit(selectedRequest, user, extensionWindowDays) && (
                  <button 
                    onClick={() => {
                      const req = selectedRequest;
                      setSelectedRequest(null);
                      handleExtend(req);
                    }}
                    className="px-5 py-2.5 text-sm font-medium text-amber-800 bg-amber-100 hover:bg-amber-200 rounded-lg flex items-center gap-2 transition-colors cursor-pointer"
                    title={`Perpanjang Izin Kerja (Masa H-${extensionWindowDays})`}
                  >
                    <CalendarPlus size={18} /> Perpanjang Izin
                  </button>
                )}
                <button 
                  onClick={() => setSelectedRequest(null)} 
                  className="flex-1 sm:flex-none px-4 py-2 text-xs sm:text-sm font-bold text-gray-700 bg-white border border-gray-200 hover:border-gray-300 rounded-lg transition-colors cursor-pointer text-center whitespace-nowrap"
                >
                  Tutup
                </button>
                {approvalFlow.canAct ? (
                  <PermitInlineActionButtons
                    isHseStage={approvalFlow.isHseStage}
                    selectedSafetyOfficerId={approvalFlow.selectedSafetyOfficerId}
                    disclaimerChecked={approvalFlow.disclaimerChecked}
                    canSubmitApprove={approvalFlow.canSubmitApprove}
                    isSubmitting={approvalFlow.isSubmitting}
                    onReject={approvalFlow.openRejectModal}
                    onApprove={approvalFlow.handleApprove}
                  />
                ) : (
                  auth.hasAnyPermission(["permits.own.manage", "permits.history.manage"]) && (
                    canPrintPermit(selectedRequest.status) ? (
                      <button
                        onClick={() => handleOpenPrintModal(selectedRequest)}
                        className="px-6 py-2.5 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg flex items-center gap-2 transition-colors shadow-sm cursor-pointer"
                      >
                        <Printer size={18} /> Cetak & Unduh Permit Resmi
                      </button>
                    ) : (
                      <button
                        disabled
                        className="px-5 py-2.5 text-sm font-medium text-gray-400 bg-gray-100 border border-gray-200 rounded-lg flex items-center gap-2 cursor-not-allowed opacity-75 whitespace-nowrap"
                        title="Izin kerja belum dapat dicetak karena belum disetujui penuh oleh HRD & GA Division Head"
                      >
                        <Lock size={16} /> {selectedRequest.status === "Ditolak" ? "Izin Ditolak (Tidak Dapat Dicetak)" : "Menunggu Approval Akhir (Terkunci)"}
                      </button>
                    )
                  )
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <PermitApprovalActionDialogs
        rejectModal={approvalFlow.rejectModal}
        onCloseReject={() => approvalFlow.setRejectModal({ isOpen: false, id: null })}
        rejectReason={approvalFlow.rejectReason}
        onChangeRejectReason={approvalFlow.setRejectReason}
        onConfirmReject={approvalFlow.confirmReject}
        approveModal={approvalFlow.approveModal}
        onConfirmApprove={approvalFlow.confirmApprove}
        isSubmitting={approvalFlow.isSubmitting}
      />

      {printModalPermit && (
        <PrintPermitModal permit={printModalPermit} onClose={() => setPrintModalPermit(null)} />
      )}

      {/* Modal Preview Foto Pekerja / ID Card */}
      {previewPhoto && (
        <div 
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200"
          onClick={() => setPreviewPhoto(null)}
        >
          <div 
            className="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 bg-gray-50/80">
              <h3 className="font-bold text-gray-900 text-sm sm:text-base flex items-center gap-2">
                <Users className="text-primary" size={18} />
                Pratinjau Foto / ID Card Pekerja
              </h3>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>
            <div className="p-6 flex flex-col items-center justify-center bg-gray-950/5">
              <img
                src={resolveImageUrl(previewPhoto)}
                alt="Foto ID Card Pekerja"
                className="max-h-[70vh] w-auto object-contain rounded-lg shadow-md border border-gray-200"
              />
            </div>
            <div className="p-4 bg-gray-50 border-t border-gray-100 flex justify-end">
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="px-4 py-2 text-sm font-semibold text-gray-700 bg-white border border-gray-300 hover:bg-gray-50 rounded-xl transition-colors shadow-sm cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
