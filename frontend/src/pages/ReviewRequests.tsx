import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { Header } from "@/components/Header";
import { CheckCircle, XCircle, Clock, Eye, CheckSquare, Search, RotateCcw, Briefcase, AlertTriangle, Users, FileCheck, X, Shield, Printer, Lock, CalendarPlus, UserCheck } from "lucide-react";
import { cn, calculateInclusiveDays, formatPermitStatus, formatDateDDMMYY, resolveCumulativeEndDate } from "@/lib/utils";
import { api } from "@/services/api";
import { auth } from "@/lib/auth";
import { PrintPermitModal } from "@/components/PrintPermitModal";
import { ApprovalWorkflowStepper } from "@/components/ApprovalWorkflowStepper";
import { ProjectPhaseTimeline } from "@/components/ProjectPhaseTimeline";
import { resolveImageUrl } from "@/utils/imageUrl";
import { K3Loader } from "@/components/K3Loader";
import { showSystemAlert } from "@/components/SystemAlertModal";

function mapApiToReview(item: any) {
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

  return {
    id: item.permit_number || `WP-${item.id}`,
    rawId: item.id,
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
    kontraktor: item.vendor?.company_name || item.user?.company_name || "PT Vendor",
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
    risiko: item.risk_level || "Rendah",
    status: (() => {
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
      return (item.status === 'Disetujui' && isPeriodEnded) ? 'Selesai' : item.status;
    })(),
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
    qrToken: item.qr_code_token || item.qrToken,
    approvals: item.approvals || [],
    rejectReason: item.reject_reason || null,
  };
}

export default function ReviewRequestsPage() {
  const [requests, setRequests] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [selectedRequest, setSelectedRequest] = useState<any>(null);
  const [rejectModal, setRejectModal] = useState<{isOpen: boolean, id: string | null, rawId?: any}>({isOpen: false, id: null});
  const [approveModal, setApproveModal] = useState<{isOpen: boolean, id: string | null}>({isOpen: false, id: null});
  const [rejectReason, setRejectReason] = useState("");
  const [printPermit, setPrintPermit] = useState<any | null>(null);
  const [closeModal, setCloseModal] = useState<{isOpen: boolean, id: string | null, rawId?: any, notes: string}>({isOpen: false, id: null, notes: ""});
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null);
  const [disclaimerChecked, setDisclaimerChecked] = useState(false);
  const [safetyOfficers, setSafetyOfficers] = useState<any[]>([]);
  const [selectedSafetyOfficerId, setSelectedSafetyOfficerId] = useState<string>("");
  const [searchParams, setSearchParams] = useSearchParams();
  const role = auth.getRole(); // 'pic_vendor', 'hse', 'ga_dept_head', 'ga_div_head', 'admin'

  // Cek apakah tahap aktif izin kerja ini sudah disetujui untuk role pengguna saat ini.
  // Khusus role 'admin' (dan pengguna dengan wewenang multi-tahap), riwayat approval di tahap sebelumnya
  // TIDAK boleh mengunci / menyembunyikan form approval pada tahap yang sedang berjalan sekarang.
  const getMyApproval = (permit: any) => {
    if (!permit?.approvals || permit.approvals.length === 0) return null;

    const reqInfo = getRequiredRoleForStatus(permit?.status);
    if (!reqInfo) return null;

    if (role === "admin") {
      return null;
    }

    const stageRoleMatches = (aRole?: string) => {
      if (!aRole) return false;
      if (reqInfo.role === "pic_vendor") {
        return aRole === "pic_vendor" || aRole === "pic_widatra";
      }
      if (reqInfo.role === "hse") {
        return aRole === "hse" || aRole === "pic_k3";
      }
      return aRole === reqInfo.role;
    };

    return (
      permit.approvals.find(
        (a: any) => a.action === "Approve" && stageRoleMatches(a.role_at_action)
      ) || null
    );
  };

  const fetchQueue = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const resPending = await api.getReviewQueue('pending');
      if (resPending.success && resPending.data) {
        const mappedPending = resPending.data.map(mapApiToReview);
        mappedPending.sort((a: any, b: any) => (b.rawId || 0) - (a.rawId || 0));
        setRequests(mappedPending);
      } else {
        setRequests([]);
      }
    } catch (err: any) {
      console.warn("Could not fetch review queue from API:", err.message);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const fetchSafetyOfficers = async () => {
    try {
      const res = await api.getSafetyOfficers(true);
      if (res?.success && Array.isArray(res.data)) {
        setSafetyOfficers(res.data);
      }
    } catch (err: any) {
      console.warn("Could not fetch safety officers:", err?.message);
    }
  };

  useEffect(() => {
    fetchQueue();
    if (role === 'admin' || role === 'hse' || role === 'pic_k3' || auth.hasPermission('review.hse.approve')) {
      fetchSafetyOfficers();
    }

    // Background auto-polling setiap 12 detik agar antrean review selalu real-time
    const interval = setInterval(() => {
      fetchQueue(true);
    }, 12000);

    return () => clearInterval(interval);
  }, [role]);

  // Auto-open modal detail bila navigasi membawa query ?permit=<id> (mis. dari Izin Saya / Riwayat)
  useEffect(() => {
    const permitParam = searchParams.get("permit");
    if (!permitParam || loading) return;

    const match = requests.find(
      (r) => String(r.rawId) === permitParam || String(r.id) === permitParam
    );
    if (match) {
      handleOpenDetail(match);
      setSearchParams({}, { replace: true });
      return;
    }

    api
      .getPermitDetail(permitParam)
      .then((res) => {
        if (res?.success && res.data) {
          handleOpenDetail(mapApiToReview(res.data));
        }
      })
      .catch(() => {})
      .finally(() => {
        setSearchParams({}, { replace: true });
      });
  }, [searchParams, loading, requests.length]);

  // Live open & auto-polling detail modal
  const handleOpenDetail = async (req: any) => {
    setSelectedRequest(req);
    setSelectedSafetyOfficerId("");
    const existingApproval = getMyApproval(req);
    setDisclaimerChecked(!!existingApproval);
    if (req?.status === "Menunggu HSE") {
      fetchSafetyOfficers();
    }
    try {
      const targetId = req.rawId || req.id;
      const res = await api.getPermitDetail(targetId);
      if (res.success && res.data) {
        const updated = mapApiToReview(res.data);
        setSelectedRequest(updated);
        if (updated?.status === "Menunggu HSE" && safetyOfficers.length === 0) {
          fetchSafetyOfficers();
        }
        const freshApproval = getMyApproval(updated);
        setDisclaimerChecked(!!freshApproval);
        setRequests(prev => prev.map(item => (item.rawId || item.id) === targetId ? updated : item));
      }
    } catch (err) {
      console.warn("Could not fetch fresh permit detail:", err);
    }
  };

  useEffect(() => {
    if (!selectedRequest) return;
    const targetId = selectedRequest.rawId || selectedRequest.id;
    if (!targetId) return;

    const interval = setInterval(async () => {
      try {
        const res = await api.getPermitDetail(targetId);
        if (res.success && res.data) {
          const updated = mapApiToReview(res.data);
          if (updated.status !== selectedRequest?.status) {
            setSelectedSafetyOfficerId("");
            if (updated.status === "Menunggu HSE" && safetyOfficers.length === 0) {
              fetchSafetyOfficers();
            }
          }
          setSelectedRequest(updated);
          const freshApproval = getMyApproval(updated);
          if (freshApproval) {
            setDisclaimerChecked(true);
          } else if (updated.status !== selectedRequest?.status) {
            setDisclaimerChecked(false);
          }
          setRequests(prev => prev.map(item => (item.rawId || item.id) === targetId ? updated : item));
        }
      } catch (err) {
        console.warn("Background detail polling error:", err);
      }
    }, 6000);

    return () => clearInterval(interval);
  }, [selectedRequest?.rawId, selectedRequest?.id]);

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

  // Filter data berdasarkan permission review pengguna (atau admin)
  const filteredRequests = requests.filter(req => {
    if (role === 'admin') return true;
    if (req.status === "Menunggu PIC Vendor" || req.status === "Menunggu PIC Widatra") {
      return auth.hasAnyPermission(["review.pic.view", "review.pic.approve"]);
    }
    if (req.status === "Menunggu HSE") {
      return auth.hasAnyPermission(["review.hse.view", "review.hse.approve"]);
    }
    if (req.status === "Menunggu Dept Head HRD&GA" || req.status === "Menunggu Head Dept HRD&GA" || req.status === "Menunggu GA Dept Head") {
      return auth.hasAnyPermission(["review.ga_dept.view", "review.ga_dept.approve"]);
    }
    if (req.status === "Menunggu Head Division HRD&GA" || req.status === "Menunggu GA Div Head") {
      return auth.hasAnyPermission(["review.ga_div.view", "review.ga_div.approve"]);
    }
    if (req.status === "Disetujui") {
      return auth.hasPermission("review.close.manage");
    }
    return false;
  });

  const activeList = filteredRequests.filter(req => {
    if (!searchQuery.trim()) return true;
    const term = searchQuery.toLowerCase();
    return (
      req.id.toLowerCase().includes(term) ||
      (req.kontraktor && req.kontraktor.toLowerCase().includes(term)) ||
      (req.jenisPekerjaan && req.jenisPekerjaan.toLowerCase().includes(term)) ||
      (req.lokasi && req.lokasi.toLowerCase().includes(term))
    );
  });

  const getRequiredRoleForStatus = (st: string) => {
    switch (st) {
      case "Menunggu PIC Vendor": 
      case "Menunggu PIC Widatra": return { role: "pic_vendor", permission: "review.pic.approve", label: "PIC Widatra", step: 1 };
      case "Menunggu HSE": return { role: "hse", permission: "review.hse.approve", label: "Safety Officer", step: 2 };
      case "Menunggu Dept Head HRD&GA":
      case "Menunggu Head Dept HRD&GA":
      case "Menunggu GA Dept Head": return { role: "ga_dept_head", permission: "review.ga_dept.approve", label: "HRD & GA Dept Head", step: 3 };
      case "Menunggu Head Division HRD&GA":
      case "Menunggu GA Div Head": return { role: "ga_div_head", permission: "review.ga_div.approve", label: "HRD & GA Division Head", step: 4 };
      default: return null;
    }
  };

  const handleApprove = async (id: string, rawId?: any) => {
    try {
      const targetId = rawId || id;
      const reqInfo = selectedRequest ? getRequiredRoleForStatus(selectedRequest.status) : null;
      const isHseStage = reqInfo?.role === "hse";
      if (isHseStage && !selectedSafetyOfficerId) {
        showSystemAlert("Mohon pilih nama Safety Officer yang menyetujui terlebih dahulu.");
        return;
      }

      const chosenOfficer = isHseStage
        ? safetyOfficers.find((o) => String(o.id) === String(selectedSafetyOfficerId))
        : null;
      const noteText = isHseStage && chosenOfficer
        ? `Disetujui oleh Safety Officer (${chosenOfficer.name})`
        : `Disetujui oleh ${role || 'reviewer'}`;

      const res = await api.approvePermit(
        targetId,
        noteText,
        isHseStage ? Number(selectedSafetyOfficerId) : undefined
      );
      if (res.success) {
        setApproveModal({ isOpen: true, id });
        setSelectedSafetyOfficerId("");
        fetchQueue();
      } else {
        showSystemAlert(res.message || "Gagal menyetujui izin kerja.");
      }
    } catch (err: any) {
      const msg = err.response?.data?.message || err.message || "Gagal menyetujui izin kerja. Tahap ini terkunci di luar wewenang Anda.";
      showSystemAlert(msg);
    }
  };

  const confirmApprove = () => {
    setApproveModal({ isOpen: false, id: null });
    setSelectedRequest(null);
    fetchQueue();
  };

  const confirmReject = async () => {
    if (!rejectModal.id || !rejectReason.trim()) return;
    
    try {
      const targetId = rejectModal.rawId || rejectModal.id;
      const res = await api.rejectPermit(targetId, rejectReason);
      if (res.success) {
        setRejectModal({ isOpen: false, id: null });
        setSelectedRequest(null);
        setRejectReason("");
        fetchQueue();
      } else {
        showSystemAlert(res.message || "Gagal menolak izin kerja.");
      }
    } catch (err: any) {
      const msg = err.response?.data?.message || err.message || "Gagal menolak izin kerja. Tahap ini terkunci di luar wewenang Anda.";
      showSystemAlert(msg);
    }
  };

  const handleClosePermit = async () => {
    if (!closeModal.id) return;
    try {
      const targetId = closeModal.rawId || closeModal.id;
      await api.closePermit(targetId, closeModal.notes || "Pekerjaan telah selesai dan area kerja telah bersih (Housekeeping OK)");
      setRequests(prev => prev.map(req => req.id === closeModal.id ? { ...req, status: "Selesai" } : req));
      setCloseModal({ isOpen: false, id: null, rawId: undefined, notes: "" });
      setSelectedRequest(null);
      fetchQueue();
    } catch (err: any) {
      showSystemAlert(err.response?.data?.message || err.message || "Gagal menutup izin kerja.");
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-background overflow-hidden relative">
      <Header title={role === 'hse' || role === 'pic_k3' ? "Review Izin (HSE / K3)" : role === 'ga_dept_head' ? "Persetujuan (HRD & GA Dept Head)" : role === 'ga_div_head' ? "Persetujuan Akhir (HRD & GA Division Head)" : "Review PIC Widatra"} />
      
      <main className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8">
        <div className="max-w-7xl mx-auto space-y-6">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div>
              <h2 className="text-2xl font-bold text-gray-900">
                {role === 'hse' || role === 'pic_k3' ? 'Review Keselamatan (HSE / K3)' : role === 'ga_dept_head' ? 'Persetujuan HRD & GA Dept Head' : role === 'ga_div_head' ? 'Validasi Akhir HRD & GA Division Head' : 'Review PIC Widatra (Internal)'}
              </h2>
              <p className="text-sm text-gray-500 mt-1">
                Daftar izin kerja yang membutuhkan persetujuan Anda.
                {loading && <span className="text-xs text-primary font-medium animate-pulse ml-2">Memuat antrean...</span>}
              </p>
            </div>
            
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                <input 
                  type="text" 
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari No. Izin, Vendor, Pekerjaan..." 
                  className="pl-10 pr-4 py-2 border border-gray-300 rounded-lg text-sm focus:ring-primary focus:border-primary w-full sm:w-64"
                />
              </div>
              <button
                type="button"
                onClick={() => fetchQueue(false)}
                title="Segarkan Antrean"
                className="p-2 border border-gray-300 rounded-lg text-gray-600 hover:text-primary hover:bg-gray-50 transition-colors cursor-pointer"
              >
                <RotateCcw size={18} className={loading ? "animate-spin" : ""} />
              </button>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
            {/* Header Panel */}
            <div className="flex items-center gap-2 px-5 py-3.5 border-b border-gray-200 bg-gray-50/50">
              <Clock className="text-primary" size={18} />
              <h3 className="text-sm font-bold text-gray-900">Perlu Persetujuan Anda</h3>
              <span className="px-2 py-0.5 rounded-full text-xs font-mono font-bold bg-primary text-white">
                {filteredRequests.length}
              </span>
            </div>

            {/* Desktop Table (>= lg) */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead className="bg-slate-50/80 border-b border-gray-200 text-gray-600 text-xs uppercase tracking-wider font-bold">
                  <tr>
                    <th className="px-5 py-4 w-3/12">ID & Pekerjaan</th>
                    <th className="px-4 py-4 w-2/12">Vendor</th>
                    <th className="px-4 py-4 w-3/12">Lokasi & Tanggal</th>
                    <th className="px-4 py-4 w-2/12 text-center whitespace-nowrap">Status</th>
                    <th className="px-5 py-4 w-2/12 text-right whitespace-nowrap">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {loading ? (
                    <tr>
                      <td colSpan={5} className="px-6 py-16 text-center">
                        <K3Loader size="md" text="Memuat antrean review izin kerja..." />
                      </td>
                    </tr>
                  ) : activeList.length > 0 ? (
                    activeList.map((req) => (
                      <tr key={req.id} className="hover:bg-gray-50/70 transition-colors group">
                        <td className="px-5 py-4">
                          <div className="font-bold text-gray-900 font-mono text-sm">{req.id}</div>
                          {req.requestType === 'Perpanjangan' && (
                            <div className="mt-0.5 flex flex-col gap-0.5">
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 w-fit" title={`Diperpanjang dari izin ${req.parentPermit?.permitNumber || req.parentPermitId}`}>
                                Perpanjangan Ke-{req.extensionPhase || 1}
                              </span>
                              {req.hasActiveChild && (
                                <span className="text-[10px] text-blue-600 font-medium">
                                  Dilanjutkan ke Fase berikutnya
                                </span>
                              )}
                            </div>
                          )}
                          <div className="text-gray-600 text-sm mt-0.5 line-clamp-1" title={req.jenisPekerjaan}>{req.jenisPekerjaan}</div>
                        </td>
                        <td className="px-4 py-4">
                          <div className="font-semibold text-gray-900 text-sm truncate max-w-[200px]" title={req.kontraktor}>{req.kontraktor}</div>
                          <div className="text-xs text-gray-500 mt-0.5">{req.pekerja.length} Pekerja</div>
                        </td>
                        <td className="px-4 py-4">
                          <div className="text-gray-800 text-sm truncate max-w-[220px]" title={req.lokasi}>{req.lokasi}</div>
                          <div className="text-xs text-gray-500 mt-0.5 font-medium whitespace-nowrap">{formatDateDDMMYY(req.mulaiKerja)} s/d {formatDateDDMMYY(req.selesaiKerja)}</div>
                          {req.projectEndDate && req.projectEndDate > req.selesaiKerja && (
                            <div className="text-[11px] font-semibold text-blue-700 mt-0.5">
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
                        <td className="px-4 py-4 text-center whitespace-nowrap">
                          <span className={cn("px-2.5 py-1 rounded-full text-xs font-bold tracking-wide uppercase inline-block", getStatusBadge(req.status))}>
                            {formatPermitStatus(req.status)}
                          </span>
                        </td>
                        <td className="px-5 py-4 text-right whitespace-nowrap">
                          <button 
                            onClick={() => handleOpenDetail(req)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-primary hover:opacity-90 text-white transition cursor-pointer shadow-2xs active:scale-98"
                          >
                            <Eye size={14} />
                            <span>Review</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={5} className="px-6 py-16 text-center text-gray-500">
                        <CheckSquare size={44} className="mx-auto mb-3 text-emerald-500/40" />
                        <p className="text-base font-bold text-gray-800">Semua Bersih! Tidak Ada Antrean Review</p>
                        <p className="text-sm text-gray-500 mt-1 max-w-md mx-auto">
                          Tidak ada izin kerja yang membutuhkan persetujuan Anda saat ini.
                        </p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Review Cards (< lg) */}
            <div className="block lg:hidden divide-y divide-gray-100">
              {loading ? (
                <div className="p-12 text-center flex justify-center">
                  <K3Loader size="md" text="Memuat antrean review izin kerja..." />
                </div>
              ) : activeList.length > 0 ? (
                activeList.map((req) => (
                  <div key={req.id} className="p-4 hover:bg-gray-50/70 transition-colors space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-gray-900 font-mono text-sm">{req.id}</div>
                        {req.requestType === 'Perpanjangan' && (
                          <span className="inline-block px-1.5 py-0.2 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 mt-1">
                            Perpanjangan Ke-{req.extensionPhase || 1}
                          </span>
                        )}
                      </div>
                      <span className={cn("px-2 py-1 rounded-full text-[10px] font-bold tracking-wide uppercase shrink-0", getStatusBadge(req.status))}>
                        {formatPermitStatus(req.status)}
                      </span>
                    </div>

                    <div className="bg-gray-50/80 rounded-lg p-2.5 border border-gray-100 text-xs space-y-1">
                      <div className="font-bold text-gray-900 text-sm">{req.jenisPekerjaan}</div>
                      <div className="text-gray-600 font-medium">
                        {req.kontraktor} <span className="text-gray-400">({req.pekerja.length} Pekerja)</span>
                      </div>
                      <div className="text-gray-500 flex items-center gap-1 pt-0.5">
                        <span className="font-semibold text-gray-700">Lokasi:</span> {req.lokasi}
                      </div>
                      <div className="text-gray-500 flex items-center gap-1">
                        <span className="font-semibold text-gray-700">Tanggal:</span> {formatDateDDMMYY(req.mulaiKerja)} s/d {formatDateDDMMYY(req.selesaiKerja)}
                      </div>
                      {req.projectEndDate && req.projectEndDate > req.selesaiKerja && (
                        <div className="text-[11px] font-semibold text-blue-700">
                          Target Proyek: s/d {formatDateDDMMYY(req.projectEndDate)}
                        </div>
                      )}
                      {req.requestType === 'Perpanjangan' && req.cumulativeStartDate && (
                        <div className="text-[10px] font-semibold text-amber-700">
                          Kumulatif: {formatDateDDMMYY(req.cumulativeStartDate)} s/d {formatDateDDMMYY(req.cumulativeEndDate)} ({calculateInclusiveDays(req.cumulativeStartDate, req.cumulativeEndDate)} Hari)
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button 
                        type="button"
                        onClick={() => handleOpenDetail(req)}
                        className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-xs font-bold bg-primary text-on-primary hover:opacity-90 transition-all shadow-xs cursor-pointer active:scale-98"
                      >
                        <Eye size={15} /> Buka & Review
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <div className="p-8 text-center text-gray-500">
                  <CheckSquare size={36} className="mx-auto mb-2 text-emerald-500/40" />
                  <p className="text-sm font-bold text-gray-800">Semua Bersih!</p>
                  <p className="text-xs text-gray-500 mt-0.5">Tidak ada izin kerja yang perlu di-review saat ini.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Modal View Detail & Approval */}
      {selectedRequest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-2 sm:p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-4xl max-h-[95vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
            
            {/* Header Modal */}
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
                <p className="text-sm font-medium text-gray-500 mt-1">{selectedRequest.jenisPekerjaan} - {selectedRequest.kontraktor}</p>
              </div>
              <button 
                onClick={() => setSelectedRequest(null)}
                className="p-2 shrink-0 text-gray-400 hover:text-gray-600 bg-gray-50 hover:bg-gray-100 rounded-full transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            {/* Body Modal */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-gray-50/30">
              <div className="space-y-6">

                {/* 0. Alur Persetujuan Berjenjang (Sequential Workflow Stepper) */}
                <ApprovalWorkflowStepper
                  status={selectedRequest.status}
                  currentRole={role}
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
                          Izin ini diajukan sebagai kelanjutan legal Fase {selectedRequest.extensionPhase || 1} dari proyek izin kerja.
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
                
                {/* 1. Info Pekerjaan & Vendor */}
                <section>
                  <div className="flex items-center gap-2 mb-4">
                    <Briefcase className="text-primary" size={18} />
                    <h4 className="text-base font-bold text-gray-900">1. Data Vendor & Pekerjaan</h4>
                  </div>
                  <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-y-4 gap-x-6 text-sm">
                    <div><span className="block text-xs text-gray-500">Nama Vendor</span><span className="font-semibold text-gray-900">{selectedRequest.kontraktor}</span></div>
                    <div><span className="block text-xs text-gray-500">Jenis Pekerjaan</span><span className="font-semibold text-gray-900">{selectedRequest.jenisPekerjaan}</span></div>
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
                    <div><span className="block text-xs text-gray-500">Total Tenaga Kerja</span><span className="font-semibold text-gray-900">{selectedRequest.pekerja.length} Orang</span></div>
                    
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
                        {selectedRequest.permitTypes.map((pt: string) => (
                          <span key={pt} className="px-3 py-1.5 bg-blue-50 text-blue-700 border border-blue-100 rounded-lg text-xs font-semibold flex items-center gap-1.5">
                            <CheckCircle size={14} className="text-blue-500" /> {pt}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="flex-1 p-5 border-b md:border-b-0 md:border-r border-gray-100">
                      <span className="block text-xs text-gray-500 mb-2">Alat Pelindung Diri (APD)</span>
                      <ul className="space-y-1.5">
                        {selectedRequest.ppe.map((p: string) => (
                          <li key={p} className="text-sm font-medium text-gray-800 flex items-center gap-2">
                            <div className="w-1.5 h-1.5 rounded-full bg-gray-400"></div>{p}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="flex-1 p-5">
                      <span className="block text-xs text-gray-500 mb-2">Mesin / Peralatan Kerja</span>
                      <ul className="space-y-1.5">
                        {selectedRequest.workEquipment.map((we: string) => (
                          <li key={we} className="text-sm font-medium text-gray-800 flex items-center gap-2">
                            <div className="w-1.5 h-1.5 rounded-full bg-gray-400"></div>{we}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </section>

                {/* 3. Daftar Tenaga Kerja */}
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

                {/* 4. Job Safety Analysis (JSA) */}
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
                
                {/* 5. Deklarasi & Disclaimer Otorisasi (Hanya tampil jika giliran review aktif dan belum disetujui) */}
                {(() => {
                  const reqInfo = getRequiredRoleForStatus(selectedRequest.status);
                  const isFullyApproved = selectedRequest.status === 'Disetujui' || selectedRequest.status === 'Selesai';
                  const isRejected = selectedRequest.status === 'Ditolak';
                  const myApproval = getMyApproval(selectedRequest);
                  const isAuthorizedNow = (role === 'admin' || (reqInfo && auth.hasPermission(reqInfo.permission))) && !isFullyApproved && !isRejected;

                  // Hanya tampil jika user berwenang dan saat ini sedang dalam giliran menyetujui izin ini
                  if (isAuthorizedNow && !myApproval) {
                    const isHseStage = reqInfo?.role === "hse";
                    return (
                      <section className="space-y-3">
                        {isHseStage && (
                          <div className="bg-slate-50 border-2 border-slate-200 rounded-xl p-4 sm:p-5 space-y-2">
                            <label
                              htmlFor="safety-officer-approver-select"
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
                              id="safety-officer-approver-select"
                              value={selectedSafetyOfficerId}
                              onChange={(e) => setSelectedSafetyOfficerId(e.target.value)}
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
                            id="reviewer-disclaimer-checkbox"
                            checked={disclaimerChecked}
                            onChange={(e) => setDisclaimerChecked(e.target.checked)}
                            className="w-4 h-4 mt-1 text-primary border-blue-300 rounded focus:ring-primary cursor-pointer shrink-0"
                          />
                          <div className="text-xs text-slate-800 leading-relaxed">
                            <strong className="block text-blue-900 mb-1 text-sm font-bold flex items-center gap-1.5">
                              <FileCheck size={16} className="text-blue-700" />
                              Pernyataan & Disclaimer Otorisasi Reviewer (Wajib Dicentang)
                            </strong>
                            Saya menyatakan telah memeriksa persyaratan K3 (HSE), kesiapan pekerja, dan kelengkapan dokumen izin kerja ini secara seksama. Dengan mencentang pernyataan ini, saya bertanggung jawab atas verifikasi dokumen ini dan mengotorisasi pekerjaan untuk dilanjutkan ke tahap berikutnya sesuai wewenang saya.
                          </div>
                        </label>
                      </section>
                    );
                  }

                  // Jika sudah disetujui sebelumnya, belum giliran, atau izin sudah selesai: tidak menampilkan apapun
                  return null;
                })()}

              </div>
            </div>

            {/* Footer Modal - Action Buttons (Mobile-Optimized) */}
            <div className="p-3.5 sm:p-5 border-t border-gray-100 bg-white flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-2.5 sm:gap-3 shrink-0">
              <div className="flex items-center gap-2">
                {auth.hasAnyPermission([
                  "permits.own.manage",
                  "permits.history.manage",
                  "review.pic.approve",
                  "review.hse.approve",
                  "review.ga_dept.approve",
                  "review.ga_div.approve",
                  "review.close.manage"
                ]) && (
                  <button
                    type="button"
                    onClick={() => setPrintPermit(selectedRequest)}
                    className="w-full sm:w-auto px-4 py-2 text-xs sm:text-sm font-bold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Printer size={15} /> Cetak Lembar Izin
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 sm:gap-3">
                <button 
                  onClick={() => setSelectedRequest(null)} 
                  className="flex-1 sm:flex-none px-4 py-2 text-xs sm:text-sm font-bold text-gray-700 bg-white border border-gray-200 hover:border-gray-300 rounded-lg transition-colors cursor-pointer text-center"
                >
                  Tutup
                </button>
                {selectedRequest.status === 'Disetujui' && auth.hasPermission('review.close.manage') ? (
                  <button 
                    onClick={() => setCloseModal({ isOpen: true, id: selectedRequest.id, rawId: selectedRequest.rawId, notes: '' })}
                    className="flex-1 sm:flex-none px-5 py-2 text-xs sm:text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg flex items-center justify-center gap-1.5 transition-colors shadow-sm cursor-pointer"
                  >
                    <CheckCircle size={16} /> Tutup Permit (Close-Out)
                  </button>
                ) : selectedRequest.status !== 'Disetujui' && selectedRequest.status !== 'Selesai' && selectedRequest.status !== 'Ditolak' ? (
                  (() => {
                    const reqInfo = getRequiredRoleForStatus(selectedRequest.status);
                    const isAuthorized = role === 'admin' || (reqInfo && auth.hasPermission(reqInfo.permission));

                    if (!isAuthorized) {
                      return (
                        <div className="flex items-center gap-2 px-3 py-1.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-lg text-xs font-semibold shadow-2xs">
                          <Lock size={14} className="text-amber-600 shrink-0" />
                          <span className="text-[11px]">
                            Tahap wewenang <strong>{reqInfo?.label || 'pihak lain'}</strong>.
                          </span>
                        </div>
                      );
                    }

                    return (
                      <>
                        <button 
                          onClick={() => setRejectModal({ isOpen: true, id: selectedRequest.id, rawId: selectedRequest.rawId })}
                          className="flex-1 sm:flex-none px-3.5 py-2 text-xs sm:text-sm font-bold text-error bg-white border border-error-container hover:bg-error-container/20 rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <XCircle size={16} /> Tolak
                        </button>
                        <button 
                          onClick={() => handleApprove(selectedRequest.id, selectedRequest.rawId)}
                          disabled={!disclaimerChecked || (reqInfo?.role === "hse" && !selectedSafetyOfficerId)}
                          className={cn(
                            "flex-1 sm:flex-none px-4 py-2 text-xs sm:text-sm font-bold rounded-lg flex items-center justify-center gap-1.5 transition-colors shadow-sm",
                            disclaimerChecked && (reqInfo?.role !== "hse" || !!selectedSafetyOfficerId)
                              ? "text-white bg-success hover:opacity-90 cursor-pointer"
                              : "text-slate-400 bg-slate-200 cursor-not-allowed shadow-none"
                          )}
                          title={
                            reqInfo?.role === "hse" && !selectedSafetyOfficerId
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
                  })()
                ) : null}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Reject Modal */}
      {rejectModal.isOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-error/5">
              <h3 className="text-lg font-bold text-error flex items-center gap-2">
                <AlertTriangle size={20} /> Tolak Izin Kerja
              </h3>
              <button 
                onClick={() => setRejectModal({ isOpen: false, id: null })}
                className="text-gray-400 hover:text-gray-600 transition-colors"
              >
                <X size={20} />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-1.5">Alasan Penolakan <span className="text-error">*</span></label>
                <textarea 
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Contoh: JSA kurang detail pada bagian mitigasi risiko..."
                  className="w-full p-3 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-error focus:border-error transition-all resize-none h-28"
                ></textarea>
              </div>
            </div>
            <div className="p-4 bg-gray-50 flex justify-end gap-3 border-t border-gray-100">
              <button 
                onClick={() => setRejectModal({ isOpen: false, id: null })}
                className="px-4 py-2 text-sm font-bold text-gray-600 hover:bg-gray-200 bg-gray-100 rounded-lg transition-colors"
              >
                Batal
              </button>
              <button 
                onClick={confirmReject}
                className="px-4 py-2 text-sm font-bold text-white bg-error hover:bg-error/90 rounded-lg transition-colors"
              >
                Konfirmasi Tolak
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Approve Modal */}
      {approveModal.isOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200 text-center">
            <div className="p-8">
              <div className="mx-auto w-16 h-16 bg-success-container/30 text-success rounded-full flex items-center justify-center mb-5">
                <CheckCircle size={36} />
              </div>
              <h3 className="text-2xl font-extrabold text-gray-900 mb-2">
                Izin Kerja Disetujui
              </h3>
              <p className="text-sm text-gray-500 mb-8">
                Izin Kerja <strong>{approveModal.id}</strong> berhasil disetujui. Notifikasi telah dikirimkan ke pihak terkait.
              </p>
              
              <button 
                onClick={confirmApprove}
                className="w-full py-3 text-sm font-bold text-white bg-success hover:bg-success/90 rounded-xl transition-colors shadow-sm cursor-pointer"
              >
                Tutup & Lanjutkan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Safety Close-Out Modal */}
      {closeModal.isOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-blue-50">
              <h3 className="text-lg font-bold text-blue-900 flex items-center gap-2">
                <CheckCircle size={20} className="text-blue-600" /> Tutup Izin Kerja (Safety Close-Out)
              </h3>
              <button 
                onClick={() => setCloseModal({ isOpen: false, id: null, rawId: undefined, notes: "" })}
                className="text-gray-400 hover:text-gray-600 transition-colors cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="p-3 bg-amber-50 rounded-lg border border-amber-200 text-xs text-amber-800 leading-relaxed">
                <strong>Verifikasi Housekeeping:</strong> Pastikan seluruh pekerja vendor telah meninggalkan area kerja, peralatan telah dirapikan, sisa material dibersihkan, dan tidak ada bahaya yang tertinggal.
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-1.5">Catatan Serah Terima / Housekeeping</label>
                <textarea 
                  value={closeModal.notes}
                  onChange={(e) => setCloseModal(prev => ({ ...prev, notes: e.target.value }))}
                  placeholder="Area kerja telah bersih, aman, dan pekerjaan selesai 100%..."
                  className="w-full p-3 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all resize-none h-24"
                ></textarea>
              </div>
            </div>
            <div className="p-4 bg-gray-50 flex justify-end gap-3 border-t border-gray-100">
              <button 
                onClick={() => setCloseModal({ isOpen: false, id: null, rawId: undefined, notes: "" })}
                className="px-4 py-2 text-sm font-bold text-gray-600 hover:bg-gray-200 bg-gray-100 rounded-lg transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button 
                onClick={handleClosePermit}
                className="px-4 py-2 text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
              >
                Selesaikan Permit (Close-Out)
              </button>
            </div>
          </div>
        </div>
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

      {/* Printable Sheet Modal */}
      {printPermit && (
        <PrintPermitModal permit={printPermit} onClose={() => setPrintPermit(null)} />
      )}
    </div>
  );
}
