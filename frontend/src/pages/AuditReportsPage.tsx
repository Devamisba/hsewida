import { useState, useEffect, useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import {
  FileText,
  CheckCircle2,
  Clock,
  XCircle,
  Send,
  ShieldCheck,
  Loader2,
  AlertTriangle,
  Download,
  RefreshCw,
  Calendar,
  MapPin,
  Layers,
  Search,
  ChevronLeft,
  ChevronRight,
  X,
  ArrowLeft,
  Plus,
  Filter,
  Flame,
} from "lucide-react";
import { Header } from "@/components/Header";
import { cn, parseLocalDate } from "@/lib/utils";
import { api, FacilityAuditReport } from "@/services/api";
import { auth } from "@/lib/auth";
import { exportAuditReportToPdf } from "@/utils/exportAuditReportPdf";
import { DEFAULT_AREA_ZONES, fetchActiveZoneNames } from "@/utils/areaZones";
import { getFacilityCategoryTheme } from "@/utils/facilityCategoryTheme";
import {
  AuditFilterScope,
  buildAuditFilterSummary,
  hasCustomAuditFilter,
  matchesAdditionalMonitoringFilters,
  normalizeAuditFilterScope,
} from "@/utils/auditReportFilter";

const CATEGORY_OPTIONS: { value: string; label: string }[] = [
  { value: "all", label: "Semua Unit (6 Kategori)" },
  { value: "apar", label: "APAR" },
  { value: "p3k", label: "P3K" },
  { value: "hydrant", label: "Hydrant" },
  { value: "safety_mirror", label: "Safety Mirror" },
  { value: "emergency_door", label: "Emergency Door" },
  { value: "assembly_point", label: "Assembly Point" },
];

const CATEGORY_LABELS: Record<string, string> = Object.fromEntries(
  CATEGORY_OPTIONS.map((opt) => [opt.value, opt.label])
);

const INFO_GRID_COLS_CLASS: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-3",
  4: "grid-cols-2 sm:grid-cols-4",
  5: "grid-cols-2 sm:grid-cols-5",
};

function normalizeCat(raw?: string | null): string {
  const val = String(raw || "all").trim().toLowerCase();
  if (!val || val === "all") return "all";
  if (val === "emergency") return "emergency_door";
  if (val === "mirror") return "safety_mirror";
  if (val === "assembly") return "assembly_point";
  return CATEGORY_LABELS[val] ? val : "all";
}

function getAuditReportCode(r?: Pick<FacilityAuditReport, "id" | "report_month" | "report_code"> | null): string {
  if (!r || !r.id) return "-";
  if (r.report_code) return r.report_code;
  const digits = String(r.report_month || "").replace(/\D/g, "");
  const monthCode = digits.length === 6 ? `${digits.slice(4, 6)}${digits.slice(0, 4)}` : "000000";
  return `AUD-${monthCode}-${String(r.id).padStart(4, "0")}`;
}

function getCurrentLocalMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function formatTs(ts?: string | null): string {
  if (!ts) return "-";
  try {
    const d = parseLocalDate(ts);
    if (!d) return ts;
    return d.toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return ts;
  }
}

export default function AuditReportsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [, setAuthSyncTick] = useState(0);

  const hasDetailIntent =
    searchParams.get("mode") === "detail" ||
    searchParams.get("mode") === "new" ||
    searchParams.get("tab") === "current" ||
    Boolean(searchParams.get("report_id")) ||
    Boolean(searchParams.get("check_status")) ||
    Boolean(searchParams.get("tipe_item")) ||
    Boolean(searchParams.get("status_k3"));

  const [viewMode, setViewMode] = useState<"list" | "detail">(hasDetailIntent ? "detail" : "list");
  const [isNewDraft, setIsNewDraft] = useState<boolean>(searchParams.get("mode") === "new");
  const [selectedReportId, setSelectedReportId] = useState<number | null>(() => {
    const rid = searchParams.get("report_id");
    return rid ? Number(rid) || null : null;
  });

  // Draft / Target scope (used when opening from Export Laporan PDF or "+ Ajukan Laporan")
  const [scopeMonth, setScopeMonth] = useState(searchParams.get("month") || getCurrentLocalMonth());
  const [scopeCategory, setScopeCategory] = useState(normalizeCat(searchParams.get("category")));
  const [scopeZone, setScopeZone] = useState(searchParams.get("zone") || "ALL");
  const [filterScope, setFilterScope] = useState<AuditFilterScope>(() =>
    normalizeAuditFilterScope({
      check_status: searchParams.get("check_status"),
      result_status: searchParams.get("result_status"),
      tipe_item: searchParams.get("tipe_item"),
      status_k3: searchParams.get("status_k3"),
      date_range: searchParams.get("date_range"),
      search: searchParams.get("search"),
    })
  );

  const [zoneOptions, setZoneOptions] = useState<string[]>(DEFAULT_AREA_ZONES);
  const [queueFilter, setQueueFilter] = useState<string>("ALL");
  const [queueSearch, setQueueSearch] = useState<string>("");

  const [report, setReport] = useState<FacilityAuditReport | null>(null);
  const [reportUnits, setReportUnits] = useState<any[]>([]);
  const [unitCatFilter, setUnitCatFilter] = useState<string>("all");
  const [unitCheckFilter, setUnitCheckFilter] = useState<"ALL" | "CHECKED" | "UNCHECKED" | "FINDING">("ALL");
  const [unitSearch, setUnitSearch] = useState("");
  const [unitPage, setUnitPage] = useState(1);

  const [queueItems, setQueueItems] = useState<FacilityAuditReport[]>([]);
  const [queueCounts, setQueueCounts] = useState({
    pending_safety_officer: 0,
    pending_hse_head: 0,
    approved: 0,
    rejected: 0,
  });

  const [loadingDetail, setLoadingDetail] = useState(false);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [actionNotes, setActionNotes] = useState("");
  const [rejectMode, setRejectMode] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const roleCode = (auth.getRole() || "").toLowerCase();
  const isInspectorRole = roleCode === "inspektor";
  const canSubmitReport =
    auth.hasPermission("monitoring.reports.create") &&
    roleCode !== "hse_section_head";
  const canApproveSafetyOfficer = auth.hasPermission("monitoring.reports.approve_safety_officer");
  const canApproveSectionHead = auth.hasPermission("monitoring.reports.approve_section_head");
  const isSubmitNotesRequired =
    isInspectorRole || (roleCode !== "admin" && canApproveSafetyOfficer);

  useEffect(() => {
    const onAuthUpdate = () => setAuthSyncTick((t) => t + 1);
    window.addEventListener("auth:user-updated", onAuthUpdate);
    return () => window.removeEventListener("auth:user-updated", onAuthUpdate);
  }, []);

  // React to navigation query param updates (e.g. arriving from Monitoring/Inspeksi Export button)
  useEffect(() => {
    const m = searchParams.get("mode");
    const rid = searchParams.get("report_id");
    if (m === "detail" || m === "new" || searchParams.get("tab") === "current" || rid) {
      setViewMode("detail");
      setIsNewDraft(m === "new");
      if (rid) setSelectedReportId(Number(rid) || null);
      else setSelectedReportId(null);
      if (searchParams.get("month")) setScopeMonth(searchParams.get("month")!);
      if (searchParams.get("category")) setScopeCategory(normalizeCat(searchParams.get("category")));
      if (searchParams.get("zone")) setScopeZone(searchParams.get("zone")!);
      setFilterScope(
        normalizeAuditFilterScope({
          check_status: searchParams.get("check_status"),
          result_status: searchParams.get("result_status"),
          tipe_item: searchParams.get("tipe_item"),
          status_k3: searchParams.get("status_k3"),
          date_range: searchParams.get("date_range"),
          search: searchParams.get("search"),
        })
      );
      setFeedback(null);
      setRejectMode(false);
    }
  }, [searchParams]);

  useEffect(() => {
    fetchActiveZoneNames()
      .then((names) => {
        if (names.length > 0) setZoneOptions(names);
      })
      .catch(() => {});
  }, []);

  const loadQueue = useCallback(async () => {
    setLoadingQueue(true);
    try {
      const res = await api.getAuditReports();
      if (res?.success && res.data) {
        setQueueItems(res.data.items || []);
        if (res.data.counts) {
          setQueueCounts(res.data.counts);
        }
      }
    } catch {
      // Abaikan jika gagal
    } finally {
      setLoadingQueue(false);
    }
  }, []);

  const loadDetailView = useCallback(async () => {
    if (viewMode !== "detail") return;
    setLoadingDetail(true);
    setUnitCatFilter("all");
    setUnitCheckFilter("ALL");
    setUnitSearch("");
    setUnitPage(1);

    try {
      let rep: FacilityAuditReport | null = null;
      if (selectedReportId) {
        const res = await api.getAuditReportDetail(selectedReportId);
        if (res?.success && res.data) {
          rep = res.data;
        }
      } else if (!isNewDraft) {
        const res = await api.lookupAuditReport({
          month: scopeMonth,
          category: scopeCategory,
          area_zone: scopeZone,
          check_status: filterScope.check_status,
          result_status: filterScope.result_status,
          tipe_item: filterScope.tipe_item,
          status_k3: filterScope.status_k3,
          date_range: filterScope.date_range,
          search: filterScope.search,
        });
        if (res?.success && res.data) {
          let found: FacilityAuditReport = res.data;
          if (!Array.isArray(found.snapshot_data) || found.snapshot_data.length === 0) {
            try {
              const det = await api.getAuditReportDetail(found.id);
              if (det?.success && det.data) found = det.data;
            } catch {
              // Gunakan data lookup
            }
          }
          rep = found;
        }
      }

      if (rep) {
        setReport(rep);
        setReportUnits(Array.isArray(rep.snapshot_data) ? rep.snapshot_data : []);
      } else {
        setReport(null);
        // Pratinjau tepat sesuai seluruh filter aktif
        try {
          const inspRes = await api.getAllInspections({
            category: scopeCategory,
            area_zone: scopeZone,
            month: scopeMonth,
            check_status: filterScope.check_status,
            result_status: filterScope.result_status,
            date_range: filterScope.date_range,
            search: filterScope.search,
            per_page: 0,
            active_only: true,
          });
          const rawItems = inspRes?.success && inspRes.data?.items ? inspRes.data.items : [];
          const filtered = rawItems.filter(
            (item: any) =>
              item?.status_aktif !== false && matchesAdditionalMonitoringFilters(item, filterScope)
          );
          setReportUnits(filtered);
        } catch {
          setReportUnits([]);
        }
      }
    } catch {
      setReport(null);
      setReportUnits([]);
    } finally {
      setLoadingDetail(false);
    }
  }, [viewMode, isNewDraft, selectedReportId, scopeMonth, scopeCategory, scopeZone, filterScope]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  useEffect(() => {
    loadDetailView();
  }, [loadDetailView]);

  const handleBackToList = () => {
    setViewMode("list");
    setIsNewDraft(false);
    setSelectedReportId(null);
    setReport(null);
    setFeedback(null);
    setRejectMode(false);
    setActionNotes("");
    setSearchParams({}, { replace: true });
    loadQueue();
  };

  const handleOpenExistingReport = (item: FacilityAuditReport) => {
    setIsNewDraft(false);
    setSelectedReportId(item.id);
    setScopeMonth(item.report_month);
    setScopeCategory(normalizeCat(item.category));
    setScopeZone(item.area_zone || "ALL");
    setFilterScope(normalizeAuditFilterScope((item.filter_scope || {}) as any));
    setFeedback(null);
    setRejectMode(false);
    setActionNotes("");
    setViewMode("detail");
    setSearchParams({ mode: "detail", report_id: String(item.id) }, { replace: true });
  };

  const handleOpenNewDraft = () => {
    setIsNewDraft(true);
    setSelectedReportId(null);
    setReport(null);
    setScopeMonth(getCurrentLocalMonth());
    setScopeCategory("all");
    setScopeZone("ALL");
    setFilterScope(normalizeAuditFilterScope({}));
    setFeedback(null);
    setRejectMode(false);
    setActionNotes("");
    setViewMode("detail");
    setSearchParams({ mode: "new" }, { replace: true });
  };

  const handleSubmitReport = async () => {
    if (isSubmitNotesRequired && !actionNotes.trim()) {
      setFeedback({
        type: "error",
        text: isInspectorRole
          ? "Catatan Pengajuan Laporan wajib diisi oleh Inspektor."
          : "Catatan Pengajuan Laporan wajib diisi oleh Safety Officer.",
      });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await api.submitAuditReport({
        report_month: scopeMonth,
        category: scopeCategory,
        area_zone: scopeZone,
        notes: actionNotes.trim() || undefined,
        check_status: filterScope.check_status,
        result_status: filterScope.result_status,
        tipe_item: filterScope.tipe_item,
        status_k3: filterScope.status_k3,
        date_range: filterScope.date_range,
        search: filterScope.search,
      });
      if (res?.success) {
        setIsNewDraft(false);
        setReport(res.data);
        setSelectedReportId(res.data?.id || null);
        if (Array.isArray(res.data?.snapshot_data)) {
          setReportUnits(res.data.snapshot_data);
        }
        setActionNotes("");
        setFeedback({ type: "success", text: res.message || "Laporan berhasil diajukan." });
        if (res.data?.id) {
          setSearchParams({ mode: "detail", report_id: String(res.data.id) }, { replace: true });
        }
        await loadQueue();
      } else {
        setFeedback({ type: "error", text: res?.message || "Gagal mengajukan laporan." });
      }
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Gagal mengajukan laporan." });
    } finally {
      setSubmitting(false);
    }
  };

  const handleApproveReport = async () => {
    if (!report) return;
    if (!actionNotes.trim()) {
      setFeedback({
        type: "error",
        text: "Catatan Persetujuan wajib diisi sebelum menyetujui laporan.",
      });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await api.approveAuditReport(report.id, actionNotes.trim());
      if (res?.success) {
        setReport(res.data);
        if (Array.isArray(res.data?.snapshot_data)) {
          setReportUnits(res.data.snapshot_data);
        }
        setActionNotes("");
        setFeedback({ type: "success", text: res.message || "Persetujuan berhasil disimpan." });
        await loadQueue();
      } else {
        setFeedback({ type: "error", text: res?.message || "Gagal menyetujui laporan." });
      }
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Gagal menyetujui laporan." });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRejectReport = async () => {
    if (!report) return;
    if (!rejectReason.trim()) {
      setFeedback({ type: "error", text: "Mohon isi alasan penolakan / catatan revisi." });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await api.rejectAuditReport(report.id, rejectReason.trim());
      if (res?.success) {
        setReport(res.data);
        if (Array.isArray(res.data?.snapshot_data)) {
          setReportUnits(res.data.snapshot_data);
        }
        setRejectMode(false);
        setRejectReason("");
        setFeedback({ type: "success", text: res.message || "Laporan Audit K3 telah ditolak." });
        await loadQueue();
      } else {
        setFeedback({ type: "error", text: res?.message || "Gagal menolak laporan." });
      }
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Gagal menolak laporan." });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadApprovedPdf = async () => {
    if (!report || report.status !== "APPROVED") return;
    setDownloadingPdf(true);
    setFeedback(null);
    try {
      let fullReport = report;
      if (!fullReport.snapshot_data || fullReport.snapshot_data.length === 0) {
        const res = await api.getAuditReportDetail(report.id);
        if (res?.success && res.data) {
          fullReport = res.data;
        }
      }
      const rows = fullReport.snapshot_data || [];
      if (rows.length === 0) {
        setFeedback({ type: "error", text: "Data snapshot laporan kosong." });
        return;
      }

      const effectiveScope = normalizeAuditFilterScope((fullReport.filter_scope || {}) as any);
      const isSoSubmit = Boolean(fullReport.submitted_by_safety_officer);
      await exportAuditReportToPdf(rows, {
        category: fullReport.category,
        zoneLabel: fullReport.area_zone,
        month: fullReport.report_month,
        hasActiveFilter: hasCustomAuditFilter(effectiveScope),
        inspectorNotes: !isSoSubmit ? fullReport.submit_notes : null,
        safetyOfficerNotes: isSoSubmit
          ? (fullReport.safety_officer_notes || fullReport.submit_notes)
          : fullReport.safety_officer_notes,
        sectionHeadNotes: fullReport.section_head_notes,
        signatures: {
          submittedByName: isSoSubmit ? null : fullReport.submitted_by_name,
          submittedAt: isSoSubmit ? null : fullReport.submitted_at,
          submittedBySafetyOfficer: isSoSubmit,
          safetyOfficerName: fullReport.safety_officer_name,
          safetyOfficerApprovedAt: fullReport.safety_officer_approved_at,
          sectionHeadName: fullReport.section_head_name,
          sectionHeadApprovedAt: fullReport.section_head_approved_at,
        },
      });
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Gagal mengunduh PDF resmi." });
    } finally {
      setDownloadingPdf(false);
    }
  };

  const renderStatusPill = (status?: string) => {
    switch (status) {
      case "PENDING_SAFETY_OFFICER":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
            <Clock size={12} /> Menunggu Safety Officer
          </span>
        );
      case "PENDING_HSE_HEAD":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
            <Clock size={12} /> Menunggu HSE Section Head
          </span>
        );
      case "APPROVED":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
            <CheckCircle2 size={12} /> Disetujui (Siap Cetak PDF)
          </span>
        );
      case "REJECTED":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
            <XCircle size={12} /> Ditolak
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
            Pratinjau (Belum Diajukan)
          </span>
        );
    }
  };

  const isActionableByMe =
    (report?.status === "PENDING_SAFETY_OFFICER" && canApproveSafetyOfficer) ||
    (report?.status === "PENDING_HSE_HEAD" && canApproveSectionHead);

  const filteredQueueItems = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    return queueItems.filter((item) => {
      if (queueFilter !== "ALL" && item.status !== queueFilter) return false;
      if (!q) return true;
      const code = getAuditReportCode(item).toLowerCase();
      const catLabel = (item.category_label || CATEGORY_LABELS[item.category] || item.category || "").toLowerCase();
      const zoneLabel = (item.area_zone === "ALL" ? "semua zona" : item.area_zone || "").toLowerCase();
      const submitter = (item.submitted_by_name || "").toLowerCase();
      const month = (item.report_month || "").toLowerCase();
      const fSummary = (item.filter_summary || buildAuditFilterSummary(item.filter_scope as any) || "").toLowerCase();
      return (
        code.includes(q) ||
        String(item.id).includes(q) ||
        catLabel.includes(q) ||
        zoneLabel.includes(q) ||
        submitter.includes(q) ||
        month.includes(q) ||
        fSummary.includes(q)
      );
    });
  }, [queueItems, queueFilter, queueSearch]);

  const isRowFinding = (row: any) => {
    if (!row?.has_inspection) return false;
    if (String(row.result_status || "").toLowerCase() === "fail") return true;
    if (Array.isArray(row.checklist_results) && row.checklist_results.length > 0) {
      return row.checklist_results.some((c: any) => c?.passed === false);
    }
    return false;
  };

  const unitCategoryCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: reportUnits.length,
      apar: 0,
      p3k: 0,
      hydrant: 0,
      safety_mirror: 0,
      emergency_door: 0,
      assembly_point: 0,
    };
    reportUnits.forEach((row) => {
      const cat = normalizeCat(row?.category || row?.facility?.category);
      if (counts[cat] !== undefined) counts[cat] += 1;
    });
    return counts;
  }, [reportUnits]);

  const unitCheckStats = useMemo(() => {
    let checked = 0;
    let findings = 0;
    reportUnits.forEach((row) => {
      if (row?.has_inspection) {
        checked += 1;
        if (isRowFinding(row)) findings += 1;
      }
    });
    return {
      total: reportUnits.length,
      checked,
      unchecked: Math.max(0, reportUnits.length - checked),
      findings,
    };
  }, [reportUnits]);

  const unitInfoCardStats = useMemo(() => {
    const scopedUnits =
      unitCatFilter === "all"
        ? reportUnits
        : reportUnits.filter(
            (row) => normalizeCat(row?.category || row?.facility?.category) === unitCatFilter
          );

    const cCounts = { total: 0, aman: 0, h_1tahun: 0, h_6bulan: 0, h_3bulan: 0, kadaluarsa: 0 };
    const kCounts = { total: 0, baik: 0, rusak: 0, terlewat: 0 };

    scopedUnits.forEach((row) => {
      const fac = row?.facility || row || {};
      const cat = normalizeCat(row?.category || fac.category);
      const tipe = String(
        fac.tipe_item || row?.tipe_item || (cat === "apar" || cat === "p3k" ? "CONSUMABLE" : "KONDISI")
      ).toUpperCase();
      const calc = String(fac.calculated_status || row?.calculated_status || fac.status || "").toUpperCase();

      if (tipe === "CONSUMABLE") {
        cCounts.total += 1;
        const days = fac.days_until_expired;
        if (days !== null && days !== undefined) {
          if (days < 0) cCounts.kadaluarsa += 1;
          else if (days <= 90) cCounts.h_3bulan += 1;
          else if (days <= 180) cCounts.h_6bulan += 1;
          else if (days <= 365) cCounts.h_1tahun += 1;
          else cCounts.aman += 1;
        } else if (calc === "KADALUARSA" || calc === "EXPIRED") {
          cCounts.kadaluarsa += 1;
        } else if (calc === "H_3BULAN" || calc === "MENDEKATI_KADALUARSA" || calc === "H_1BULAN") {
          cCounts.h_3bulan += 1;
        } else if (calc === "H_6BULAN" || calc === "H_5BULAN") {
          cCounts.h_6bulan += 1;
        } else if (calc === "H_1TAHUN") {
          cCounts.h_1tahun += 1;
        } else {
          cCounts.aman += 1;
        }
      } else {
        kCounts.total += 1;
        const isOverdue = Boolean(fac.is_overdue);
        if (calc === "JADWAL_TERLEWAT" || isOverdue) {
          kCounts.terlewat += 1;
        } else if (
          calc === "RUSAK" ||
          calc === "CRITICAL" ||
          calc === "PERLU_PERHATIAN" ||
          calc === "NEEDS ATTENTION" ||
          isRowFinding(row)
        ) {
          kCounts.rusak += 1;
        } else {
          kCounts.baik += 1;
        }
      }
    });

    const consumableItems = [
      { key: "aman", label: "Aman", sub: "> 1 Thn", count: cCounts.aman, cardCls: "bg-emerald-50/70 border-emerald-100", dotCls: "bg-emerald-500", textCls: "text-emerald-700", subCls: "text-emerald-600" },
      { key: "h_1tahun", label: "H-1 Thn", sub: "6-12 Bln", count: cCounts.h_1tahun, cardCls: "bg-yellow-50/70 border-yellow-100", dotCls: "bg-yellow-500", textCls: "text-yellow-800", subCls: "text-yellow-700" },
      { key: "h_6bulan", label: "H-6 Bln", sub: "3-6 Bln", count: cCounts.h_6bulan, cardCls: "bg-amber-50/70 border-amber-100", dotCls: "bg-amber-500", textCls: "text-amber-800", subCls: "text-amber-700" },
      { key: "h_3bulan", label: "H-3 Bln", sub: "< 3 Bln", count: cCounts.h_3bulan, cardCls: "bg-orange-50/70 border-orange-100", dotCls: "bg-orange-500", textCls: "text-orange-800", subCls: "text-orange-700" },
      { key: "kadaluarsa", label: "Expired", sub: "< 0 Hari", count: cCounts.kadaluarsa, cardCls: "bg-red-50/70 border-red-100", dotCls: "bg-red-500", textCls: "text-red-700", subCls: "text-red-600" },
    ].filter((x) => x.count > 0);

    const kondisiItems = [
      { key: "baik", label: "Baik", sub: "Normal / Siap", count: kCounts.baik, cardCls: "bg-emerald-50/70 border-emerald-100", dotCls: "bg-emerald-500", textCls: "text-emerald-700", subCls: "text-emerald-600" },
      { key: "rusak", label: "Rusak", sub: "Perbaikan", count: kCounts.rusak, cardCls: "bg-red-50/70 border-red-100", dotCls: "bg-red-500", textCls: "text-red-700", subCls: "text-red-600" },
      { key: "terlewat", label: "Terlewat", sub: "Jadwal Lewat", count: kCounts.terlewat, cardCls: "bg-slate-50 border-slate-200", dotCls: "bg-slate-400", textCls: "text-slate-700", subCls: "text-slate-600" },
    ].filter((x) => x.count > 0);

    return {
      consumableTotal: cCounts.total,
      kondisiTotal: kCounts.total,
      consumableItems,
      kondisiItems,
    };
  }, [reportUnits, unitCatFilter]);

  const filteredReportUnits = useMemo(() => {
    const q = unitSearch.trim().toLowerCase();
    return reportUnits.filter((row) => {
      const cat = normalizeCat(row?.category || row?.facility?.category);
      if (unitCatFilter !== "all" && cat !== unitCatFilter) return false;
      if (unitCheckFilter === "CHECKED" && !row?.has_inspection) return false;
      if (unitCheckFilter === "UNCHECKED" && row?.has_inspection) return false;
      if (unitCheckFilter === "FINDING" && !isRowFinding(row)) return false;
      if (q) {
        const hay = [
          row?.facility_code,
          row?.facility_name,
          row?.location_name,
          row?.area_name,
          row?.area_zone,
          row?.inspector_name,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [reportUnits, unitCatFilter, unitCheckFilter, unitSearch]);

  const UNITS_PER_PAGE = 15;
  const totalUnitPages = Math.max(1, Math.ceil(filteredReportUnits.length / UNITS_PER_PAGE));
  const safeUnitPage = Math.min(unitPage, totalUnitPages);
  const paginatedReportUnits = useMemo(() => {
    const start = (safeUnitPage - 1) * UNITS_PER_PAGE;
    return filteredReportUnits.slice(start, start + UNITS_PER_PAGE);
  }, [filteredReportUnits, safeUnitPage]);

  const activeFilterSummary = report
    ? report.filter_summary || buildAuditFilterSummary(report.filter_scope as any)
    : buildAuditFilterSummary(filterScope);

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50 overflow-hidden font-sans">
      <Header title="Laporan PDF" />

      <main className="flex-1 overflow-y-auto p-4 md:p-6">
        <div className="max-w-6xl mx-auto space-y-5">
          {/* Header Bar */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <FileText size={22} />
              </div>
              <div>
                <h1 className="text-lg md:text-xl font-bold text-slate-900 tracking-tight">
                  {viewMode === "list"
                    ? "Daftar & Antrean Approval Laporan PDF"
                    : "Status & Pengajuan Laporan PDF"}
                </h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  Alur resmi: Inspektor / Safety Unit Head &rarr; Safety Officer &rarr; HSE Section Head
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {viewMode === "detail" && (
                <button
                  type="button"
                  onClick={handleBackToList}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold transition cursor-pointer"
                >
                  <ArrowLeft size={14} />
                  <span>Kembali ke Daftar</span>
                </button>
              )}

              {viewMode === "list" && canSubmitReport && (
                <button
                  type="button"
                  onClick={handleOpenNewDraft}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer shadow-xs"
                >
                  <Plus size={14} />
                  <span>Ajukan Laporan Baru</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  loadQueue();
                  if (viewMode === "detail") loadDetailView();
                }}
                disabled={loadingDetail || loadingQueue}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition cursor-pointer"
              >
                <RefreshCw
                  size={14}
                  className={cn((loadingDetail || loadingQueue) && "animate-spin text-primary")}
                />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          {viewMode === "list" ? (
            /* ============================================================ */
            /* TAMPILAN AWAL: DAFTAR & ANTREAN APPROVAL                     */
            /* ============================================================ */
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4 text-xs">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { id: "ALL", label: `Semua (${queueItems.length})` },
                    {
                      id: "PENDING_SAFETY_OFFICER",
                      label: `Menunggu Safety Officer (${queueCounts.pending_safety_officer})`,
                    },
                    {
                      id: "PENDING_HSE_HEAD",
                      label: `Menunggu HSE Section Head (${queueCounts.pending_hse_head})`,
                    },
                    { id: "APPROVED", label: `Disetujui (${queueCounts.approved})` },
                    { id: "REJECTED", label: `Ditolak (${queueCounts.rejected})` },
                  ].map((pill) => (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setQueueFilter(pill.id)}
                      className={cn(
                        "px-3 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer",
                        queueFilter === pill.id
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                      )}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>

                <div className="relative w-full md:w-80 shrink-0">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    type="text"
                    value={queueSearch}
                    onChange={(e) => setQueueSearch(e.target.value)}
                    placeholder="Cari kode (AUD-...), kategori, zona, pengaju..."
                    className="w-full pl-8 pr-8 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-slate-500 transition"
                  />
                  {queueSearch && (
                    <button
                      type="button"
                      onClick={() => setQueueSearch("")}
                      aria-label="Hapus pencarian"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition cursor-pointer"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              </div>

              {loadingQueue ? (
                <div className="py-12 text-center text-slate-400">
                  <Loader2 className="animate-spin mx-auto mb-2" size={24} />
                  Memuat daftar pengajuan laporan...
                </div>
              ) : filteredQueueItems.length === 0 ? (
                <div className="py-12 text-center text-slate-400 bg-slate-50 rounded-xl border border-slate-200">
                  {queueSearch.trim()
                    ? `Tidak ada Laporan PDF yang cocok dengan pencarian "${queueSearch.trim()}".`
                    : "Belum ada pengajuan Laporan PDF pada status ini."}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredQueueItems.map((item) => {
                    const fSummary =
                      item.filter_summary || buildAuditFilterSummary(item.filter_scope as any);
                    const reportCode = getAuditReportCode(item);
                    return (
                      <div
                        key={item.id}
                        onClick={() => handleOpenExistingReport(item)}
                        className="p-4 bg-white hover:bg-slate-50 border border-slate-200 hover:border-slate-300 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 cursor-pointer transition"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-slate-100 text-slate-800 border border-slate-300">
                              {reportCode}
                            </span>
                            <span className="font-bold text-slate-900 text-sm">
                              {item.category_label || CATEGORY_LABELS[item.category] || item.category} &bull; Zona{" "}
                              {item.area_zone === "ALL" ? "Semua Zona" : item.area_zone}
                            </span>
                            {fSummary && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-blue-800 border border-blue-200">
                                <Filter size={10} /> {fSummary}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Bulan: <span className="font-mono font-bold text-slate-700">{item.report_month}</span>{" "}
                            &bull; Diajukan: {item.submitted_by_name || "-"} ({formatTs(item.submitted_at)})
                          </div>
                          {item.summary_stats && (
                            <div className="text-[11px] text-slate-600 font-medium">
                              Total Pengajuan: <strong>{item.summary_stats.total_units}</strong> Unit &bull;{" "}
                              {item.summary_stats.checked}/{item.summary_stats.total_units} Dicek &bull;{" "}
                              {item.summary_stats.findings} Temuan
                            </div>
                          )}
                        </div>
                        <div className="shrink-0">{renderStatusPill(item.status)}</div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            /* ============================================================ */
            /* TAMPILAN RINCIAN (STATUS, PENGAJUAN, APPROVAL, & DAFTAR UNIT)*/
            /* ============================================================ */
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              {/* Filter Bar hanya aktif saat membuat pengajuan baru (!report) */}
              {!report && !selectedReportId && (
                <div className="px-5 py-4 bg-slate-50/80 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                      <Calendar size={12} className="text-slate-400" /> Siklus Bulan
                    </span>
                    <input
                      type="month"
                      value={scopeMonth}
                      onChange={(e) => {
                        if (!e.target.value) return;
                        setScopeMonth(e.target.value);
                        setFeedback(null);
                      }}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-bold text-slate-800 focus:outline-none focus:border-slate-500 cursor-pointer"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                      <Layers size={12} className="text-slate-400" /> Kategori Unit K3
                    </span>
                    <select
                      value={scopeCategory}
                      onChange={(e) => {
                        setScopeCategory(e.target.value);
                        setFeedback(null);
                      }}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-bold text-slate-800 focus:outline-none focus:border-slate-500 cursor-pointer"
                    >
                      {CATEGORY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                      <MapPin size={12} className="text-slate-400" /> Zona Kawasan
                    </span>
                    <select
                      value={scopeZone}
                      onChange={(e) => {
                        setScopeZone(e.target.value);
                        setFeedback(null);
                      }}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-bold text-slate-800 focus:outline-none focus:border-slate-500 cursor-pointer"
                    >
                      <option value="ALL">Semua Zona</option>
                      {zoneOptions.map((z) => (
                        <option key={z} value={z}>
                          {z}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                      <Filter size={12} className="text-slate-400" /> Status Cek
                    </span>
                    <select
                      value={filterScope.check_status}
                      onChange={(e) => {
                        setFilterScope((prev) => ({
                          ...prev,
                          check_status: e.target.value as AuditFilterScope["check_status"],
                        }));
                        setFeedback(null);
                      }}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-bold text-slate-800 focus:outline-none focus:border-slate-500 cursor-pointer"
                    >
                      <option value="ALL">Semua Status Cek</option>
                      <option value="CHECKED">Sudah Dicek</option>
                      <option value="UNCHECKED">Belum Dicek</option>
                      <option value="VERIFIED">Terverifikasi Safety Officer</option>
                      <option value="PENDING">Menunggu Safety Officer</option>
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                      <Filter size={12} className="text-slate-400" /> Tipe Unit
                    </span>
                    <select
                      value={filterScope.tipe_item}
                      onChange={(e) => {
                        setFilterScope((prev) => ({
                          ...prev,
                          tipe_item: e.target.value as AuditFilterScope["tipe_item"],
                        }));
                        setFeedback(null);
                      }}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-bold text-slate-800 focus:outline-none focus:border-slate-500 cursor-pointer"
                    >
                      <option value="ALL">Semua Tipe</option>
                      <option value="CONSUMABLE">Consumable</option>
                      <option value="KONDISI">Kondisi Fisik</option>
                    </select>
                  </label>
                </div>
              )}

              <div className="p-5 space-y-4 text-xs">
                {feedback && (
                  <div
                    className={cn(
                      "p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2",
                      feedback.type === "success"
                        ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                        : "bg-rose-50 border-rose-200 text-rose-800"
                    )}
                  >
                    {feedback.type === "success" ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
                    <span>{feedback.text}</span>
                  </div>
                )}

                {loadingDetail ? (
                  <div className="py-12 text-center text-slate-400">
                    <Loader2 className="animate-spin mx-auto mb-2" size={24} />
                    Memuat rincian laporan dan daftar fasilitas...
                  </div>
                ) : (
                  <>
                    {/* Scope Summary Card */}
                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-2">
                      <div className="space-y-1">
                        <div className="text-[11px] text-slate-500 font-semibold">Target Laporan Audit</div>
                        <div className="flex items-center gap-2 flex-wrap">
                          {report?.id && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-white text-slate-800 border border-slate-300">
                              {getAuditReportCode(report)}
                            </span>
                          )}
                          <span className="text-sm font-bold text-slate-900">
                            {CATEGORY_LABELS[scopeCategory] || scopeCategory.toUpperCase()} &bull; Zona{" "}
                            {scopeZone === "ALL" ? "Semua Zona" : scopeZone}
                          </span>
                          {activeFilterSummary && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-blue-50 text-blue-800 border border-blue-200">
                              <Filter size={11} /> {activeFilterSummary}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-600 font-medium">
                          Siklus Bulan: <span className="font-mono font-bold">{scopeMonth}</span> &bull; Jumlah Unit:{" "}
                          <strong>{unitCheckStats.total} Unit</strong> ({unitCheckStats.checked} Sudah Dicek)
                        </div>
                      </div>
                      <div>{renderStatusPill(report?.status)}</div>
                    </div>

                    {/* 3-Stage Stepper */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {report?.submitted_by_safety_officer ? (
                        <div className="p-3.5 rounded-xl border bg-slate-100 border-slate-200 text-slate-400 space-y-1">
                          <div className="text-[10px] font-bold uppercase text-slate-400">1. Dibuat Oleh</div>
                          <div className="font-bold text-slate-500">Safety Unit Head / Inspektor</div>
                          <div className="text-[11px] text-slate-400 italic pt-1 border-t border-slate-200/80">
                            Dilewati (Diajukan langsung oleh Safety Officer)
                          </div>
                        </div>
                      ) : (
                        <div
                          className={cn(
                            "p-3.5 rounded-xl border space-y-1",
                            report?.submitted_at
                              ? "bg-emerald-50/50 border-emerald-200"
                              : "bg-white border-slate-200"
                          )}
                        >
                          <div className="text-[10px] font-bold uppercase text-slate-500">1. Dibuat Oleh</div>
                          <div className="font-bold text-slate-900">Safety Unit Head / Inspektor</div>
                          {report?.submitted_at ? (
                            <div className="text-[11px] text-emerald-800 space-y-0.5 pt-1 border-t border-emerald-200/70">
                              <div className="font-semibold">{report.submitted_by_name}</div>
                              <div className="text-[10px] text-slate-500">{formatTs(report.submitted_at)}</div>
                            </div>
                          ) : (
                            <div className="text-[11px] text-slate-400 italic pt-1">Belum diajukan</div>
                          )}
                        </div>
                      )}

                      <div
                        className={cn(
                          "p-3.5 rounded-xl border space-y-1",
                          report?.safety_officer_approved_at
                            ? "bg-emerald-50/50 border-emerald-200"
                            : report?.status === "PENDING_SAFETY_OFFICER"
                            ? "bg-amber-50/60 border-amber-300"
                            : "bg-white border-slate-200"
                        )}
                      >
                        <div className="text-[10px] font-bold uppercase text-slate-500">
                          {report?.submitted_by_safety_officer ? "2. Mengajukan" : "2. Approval Tahap 1"}
                        </div>
                        <div className="font-bold text-slate-900">Safety Officer</div>
                        {report?.safety_officer_approved_at ? (
                          <div className="text-[11px] text-emerald-800 space-y-0.5 pt-1 border-t border-emerald-200/70">
                            <div className="font-semibold">
                              {report.safety_officer_name || report.submitted_by_name}
                            </div>
                            <div className="text-[10px] text-emerald-700 font-semibold">
                              {report?.submitted_by_safety_officer ? "Mengajukan" : "Disetujui"} &bull;{" "}
                              <span className="text-slate-500 font-normal">
                                {formatTs(report.safety_officer_approved_at)}
                              </span>
                            </div>
                            {report.safety_officer_notes && (
                              <div className="mt-1.5 px-2.5 py-1.5 rounded-lg bg-white/80 border border-emerald-200/80 text-[11px] text-slate-700 whitespace-pre-line">
                                <span className="font-semibold text-slate-500">Catatan: </span>
                                {report.safety_officer_notes}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="text-[11px] text-amber-700 italic pt-1">
                            {report?.status === "PENDING_SAFETY_OFFICER" ? "Menunggu verifikasi" : "-"}
                          </div>
                        )}
                      </div>

                      <div
                        className={cn(
                          "p-3.5 rounded-xl border space-y-1",
                          report?.section_head_approved_at
                            ? "bg-emerald-50/50 border-emerald-200"
                            : report?.status === "PENDING_HSE_HEAD"
                            ? "bg-blue-50/60 border-blue-300"
                            : "bg-white border-slate-200"
                        )}
                      >
                        <div className="text-[10px] font-bold uppercase text-slate-500">3. Approval Final</div>
                        <div className="font-bold text-slate-900">HSE Section Head</div>
                        {report?.section_head_approved_at ? (
                          <div className="text-[11px] text-emerald-800 space-y-0.5 pt-1 border-t border-emerald-200/70">
                            <div className="font-semibold">{report.section_head_name}</div>
                            <div className="text-[10px] text-slate-500">
                              {formatTs(report.section_head_approved_at)}
                            </div>
                            {report.section_head_notes && (
                              <div className="mt-1.5 px-2.5 py-1.5 rounded-lg bg-white/80 border border-emerald-200/80 text-[11px] text-slate-700 whitespace-pre-line">
                                <span className="font-semibold text-slate-500">Catatan: </span>
                                {report.section_head_notes}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="text-[11px] text-blue-700 italic pt-1">
                            {report?.status === "PENDING_HSE_HEAD" ? "Menunggu persetujuan akhir" : "-"}
                          </div>
                        )}
                      </div>
                    </div>

                    {report && !report.submitted_by_safety_officer && report.submit_notes && (
                      <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
                        <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                          <FileText size={13} className="text-slate-500" />
                          Catatan Pengajuan Laporan (Inspektor)
                        </div>
                        <p className="text-xs text-slate-800 whitespace-pre-line">{report.submit_notes}</p>
                      </div>
                    )}

                    {report?.status === "REJECTED" && (
                      <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl space-y-1 text-rose-900">
                        <div className="font-bold flex items-center gap-1.5">
                          <XCircle size={14} className="text-rose-600" />
                          Ditolak oleh {report.rejected_by_name} ({formatTs(report.rejected_at)})
                        </div>
                        <p className="text-xs text-rose-800">Alasan: {report.reject_reason}</p>
                      </div>
                    )}

                    {isActionableByMe && (
                      <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                        {!rejectMode ? (
                          <>
                            <div>
                              <label className="block font-bold text-slate-700 mb-1">
                                Catatan Persetujuan <span className="text-rose-600">*</span>
                              </label>
                              <textarea
                                rows={2}
                                value={actionNotes}
                                onChange={(e) => {
                                  setActionNotes(e.target.value);
                                  if (feedback?.type === "error") setFeedback(null);
                                }}
                                placeholder="Tuliskan catatan pemeriksaan atau pengesahan (wajib diisi dan akan dicetak di PDF)..."
                                className={cn(
                                  "w-full p-2.5 border rounded-lg bg-white text-xs focus:outline-none",
                                  feedback?.type === "error" && !actionNotes.trim()
                                    ? "border-rose-400 focus:border-rose-600 bg-rose-50/30"
                                    : "border-slate-300 focus:border-slate-600"
                                )}
                              />
                            </div>
                            <div className="flex flex-wrap items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setRejectMode(true)}
                                disabled={submitting}
                                className="px-3.5 py-2 rounded-lg border border-rose-300 bg-white hover:bg-rose-50 text-rose-700 font-bold text-xs cursor-pointer"
                              >
                                Tolak
                              </button>
                              <button
                                type="button"
                                onClick={handleApproveReport}
                                disabled={submitting}
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer disabled:opacity-60"
                              >
                                {submitting ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
                                <span>
                                  {report?.status === "PENDING_SAFETY_OFFICER"
                                    ? "Setujui (Diketahui Safety Officer)"
                                    : "Setujui Final (HSE Section Head)"}
                                </span>
                              </button>
                            </div>
                          </>
                        ) : (
                          <>
                            <div>
                              <label className="block font-bold text-rose-800 mb-1">
                                Alasan Penolakan *
                              </label>
                              <textarea
                                rows={2}
                                value={rejectReason}
                                onChange={(e) => setRejectReason(e.target.value)}
                                placeholder="Tuliskan alasan penolakan laporan..."
                                className="w-full p-2.5 border border-rose-300 rounded-lg bg-white text-xs focus:outline-none focus:border-rose-500"
                              />
                            </div>
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setRejectMode(false);
                                  setRejectReason("");
                                }}
                                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold cursor-pointer"
                              >
                                Batal
                              </button>
                              <button
                                type="button"
                                onClick={handleRejectReport}
                                disabled={submitting}
                                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer disabled:opacity-60"
                              >
                                {submitting ? <Loader2 size={14} className="animate-spin" /> : <XCircle size={14} />}
                                <span>Tolak</span>
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    {(!report || report.status === "REJECTED" || report.status === "APPROVED") && canSubmitReport && (
                      <div className="p-4 bg-blue-50/50 border border-blue-200 rounded-xl space-y-2.5">
                        <div className="font-bold text-blue-950">
                          {report?.status === "APPROVED"
                            ? `Catatan Pengajuan Pembaruan Laporan (${unitCheckStats.total} Unit Terpilih)`
                            : `Catatan Pengajuan Laporan (${unitCheckStats.total} Unit Terpilih)`}{" "}
                          {isSubmitNotesRequired ? (
                            <span className="text-rose-600">*</span>
                          ) : (
                            <span className="text-slate-500 font-normal">(Opsional)</span>
                          )}
                        </div>
                        <textarea
                          rows={2}
                          value={actionNotes}
                          onChange={(e) => {
                            setActionNotes(e.target.value);
                            if (feedback?.type === "error") setFeedback(null);
                          }}
                          placeholder={
                            isSubmitNotesRequired
                              ? "Tuliskan catatan pengajuan laporan ini (wajib diisi dan akan dicetak di PDF)..."
                              : "Catatan pengajuan laporan ini (opsional)..."
                          }
                          className={cn(
                            "w-full p-2.5 border rounded-lg bg-white text-xs focus:outline-none",
                            isSubmitNotesRequired && feedback?.type === "error" && !actionNotes.trim()
                              ? "border-rose-400 focus:border-rose-600"
                              : "border-blue-200 focus:border-blue-500"
                          )}
                        />
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={handleSubmitReport}
                            disabled={submitting || unitCheckStats.total === 0}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                          >
                            {submitting ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                            <span>
                              {report?.status === "REJECTED"
                                ? "Ajukan Ulang Laporan"
                                : "Ajukan Laporan"}
                            </span>
                          </button>
                        </div>
                      </div>
                    )}

                    {!isActionableByMe &&
                      (report?.status === "PENDING_SAFETY_OFFICER" || report?.status === "PENDING_HSE_HEAD") && (
                        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 flex items-center gap-2">
                          <Clock size={15} className="text-amber-600 shrink-0" />
                          <span>
                            PDF resmi terkunci hingga seluruh persetujuan selesai (
                            {report.status === "PENDING_SAFETY_OFFICER"
                              ? "menunggu Safety Officer"
                              : "menunggu HSE Section Head"}
                            ).
                          </span>
                        </div>
                      )}

                    {report?.status === "APPROVED" && (
                      <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <div className="font-bold text-emerald-900">
                            Laporan Sudah Disetujui Lengkap
                          </div>
                          <p className="text-[11px] text-emerald-800">
                            Tanda tangan digital sudah lengkap dan siap dicetak di PDF.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleDownloadApprovedPdf}
                          disabled={downloadingPdf}
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-bold text-xs shadow-xs cursor-pointer disabled:opacity-60 shrink-0"
                        >
                          {downloadingPdf ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
                          <span>{downloadingPdf ? "Membuat PDF..." : "Download Laporan PDF Resmi"}</span>
                        </button>
                      </div>
                    )}

                    {(unitInfoCardStats.consumableItems.length > 0 ||
                      unitInfoCardStats.kondisiItems.length > 0) && (
                      <div
                        className={cn(
                          "grid gap-4",
                          unitInfoCardStats.consumableItems.length > 0 &&
                            unitInfoCardStats.kondisiItems.length > 0
                            ? "grid-cols-1 lg:grid-cols-2"
                            : "grid-cols-1"
                        )}
                      >
                        {unitInfoCardStats.consumableItems.length > 0 && (
                          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-col justify-between">
                            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                              <div className="flex items-center gap-2.5">
                                <div className="p-2 rounded-lg bg-red-50 text-red-600">
                                  <Flame size={18} />
                                </div>
                                <div>
                                  <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                                    Item Consumable (Masa Berlaku)
                                  </h4>
                                  <p className="text-[11px] text-slate-500">APAR &amp; Obat-obatan P3K</p>
                                </div>
                              </div>
                              <span className="text-[11px] font-bold bg-slate-100 text-slate-700 px-2.5 py-1 rounded-full">
                                Total: {unitInfoCardStats.consumableTotal} Unit
                              </span>
                            </div>

                            <div
                              className={cn(
                                "grid gap-2 mt-3 text-center",
                                INFO_GRID_COLS_CLASS[unitInfoCardStats.consumableItems.length] || "grid-cols-2 sm:grid-cols-5"
                              )}
                            >
                              {unitInfoCardStats.consumableItems.map((item) => (
                                <div
                                  key={item.key}
                                  className={cn(
                                    "p-2.5 rounded-xl border text-center flex flex-col justify-between",
                                    item.cardCls
                                  )}
                                >
                                  <div
                                    className={cn(
                                      "flex items-center justify-center gap-1 text-[11px] font-bold mb-0.5 whitespace-nowrap",
                                      item.textCls
                                    )}
                                  >
                                    <span className={cn("w-1.5 h-1.5 rounded-full inline-block", item.dotCls)} />
                                    <span className="truncate">{item.label}</span>
                                  </div>
                                  <p className={cn("text-lg sm:text-xl font-black my-0.5", item.textCls)}>
                                    {item.count}
                                  </p>
                                  <span className={cn("text-[10px] font-semibold whitespace-nowrap block", item.subCls)}>
                                    {item.sub}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {unitInfoCardStats.kondisiItems.length > 0 && (
                          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-col justify-between">
                            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                              <div className="flex items-center gap-2.5">
                                <div className="p-2 rounded-lg bg-blue-50 text-blue-600">
                                  <ShieldCheck size={18} />
                                </div>
                                <div>
                                  <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                                    Item Kondisi Fisik (Inspeksi Berkala)
                                  </h4>
                                  <p className="text-[11px] text-slate-500">
                                    Hydrant, Emergency Door, Safety Mirror, Assembly Point
                                  </p>
                                </div>
                              </div>
                              <span className="text-[11px] font-bold bg-slate-100 text-slate-700 px-2.5 py-1 rounded-full">
                                Total: {unitInfoCardStats.kondisiTotal} Unit
                              </span>
                            </div>

                            <div
                              className={cn(
                                "grid gap-2 mt-3 text-center",
                                INFO_GRID_COLS_CLASS[unitInfoCardStats.kondisiItems.length] || "grid-cols-1 sm:grid-cols-3"
                              )}
                            >
                              {unitInfoCardStats.kondisiItems.map((item) => (
                                <div
                                  key={item.key}
                                  className={cn(
                                    "p-2.5 rounded-xl border text-center flex flex-col justify-between",
                                    item.cardCls
                                  )}
                                >
                                  <div
                                    className={cn(
                                      "flex items-center justify-center gap-1 text-[11px] font-bold mb-0.5 whitespace-nowrap",
                                      item.textCls
                                    )}
                                  >
                                    <span className={cn("w-1.5 h-1.5 rounded-full inline-block", item.dotCls)} />
                                    <span className="truncate">{item.label}</span>
                                  </div>
                                  <p className={cn("text-lg sm:text-xl font-black my-0.5", item.textCls)}>
                                    {item.count}
                                  </p>
                                  <span className={cn("text-[10px] font-semibold whitespace-nowrap block", item.subCls)}>
                                    {item.sub}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Daftar Fasilitas K3 dalam Pengajuan / Filter Aktif */}
                    <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
                      <div className="p-4 bg-slate-50/80 border-b border-slate-200 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-bold text-slate-900">
                              Daftar Fasilitas K3 dalam Laporan Ini ({unitCheckStats.total} Unit)
                            </h3>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {report
                                ? `Unit fasilitas yang direquest oleh ${report.submitted_by_name || "Inspektor"} sesuai filter terpilih.`
                                : "Pratinjau unit fasilitas yang akan diajukan sesuai filter aktif saat ini."}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                            {[
                              { id: "ALL" as const, label: `Semua (${unitCheckStats.total})` },
                              { id: "CHECKED" as const, label: `Sudah Dicek (${unitCheckStats.checked})` },
                              { id: "UNCHECKED" as const, label: `Belum Dicek (${unitCheckStats.unchecked})` },
                              { id: "FINDING" as const, label: `Temuan (${unitCheckStats.findings})` },
                            ].map((pill) => (
                              <button
                                key={pill.id}
                                type="button"
                                onClick={() => {
                                  setUnitCheckFilter(pill.id);
                                  setUnitPage(1);
                                }}
                                className={cn(
                                  "px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer",
                                  unitCheckFilter === pill.id
                                    ? "bg-slate-900 text-white border-slate-900"
                                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                                )}
                              >
                                {pill.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pt-2 border-t border-slate-200/70">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {CATEGORY_OPTIONS.filter(
                              (opt) => opt.value === "all" || (unitCategoryCounts[opt.value] || 0) > 0
                            ).map((opt) => {
                              const count = unitCategoryCounts[opt.value] || 0;
                              const isActive = unitCatFilter === opt.value;
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  onClick={() => {
                                    setUnitCatFilter(opt.value);
                                    setUnitPage(1);
                                  }}
                                  className={cn(
                                    "px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer",
                                    isActive
                                      ? "bg-blue-600 text-white border-blue-600"
                                      : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                                  )}
                                >
                                  {opt.value === "all" ? "Semua Kategori" : opt.label} ({count})
                                </button>
                              );
                            })}
                          </div>

                          <div className="relative w-full lg:w-64 shrink-0">
                            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                              type="text"
                              value={unitSearch}
                              onChange={(e) => {
                                setUnitSearch(e.target.value);
                                setUnitPage(1);
                              }}
                              placeholder="Cari kode, nama unit, lokasi, zona..."
                              className="w-full pl-8 pr-7 py-1.5 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:border-slate-500"
                            />
                            {unitSearch && (
                              <button
                                type="button"
                                onClick={() => {
                                  setUnitSearch("");
                                  setUnitPage(1);
                                }}
                                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                              >
                                <X size={13} />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {filteredReportUnits.length === 0 ? (
                        <div className="py-10 text-center text-slate-400">
                          Tidak ada fasilitas K3 yang cocok pada filter ini.
                        </div>
                      ) : (
                        <>
                          {/* Desktop Table */}
                          <div className="hidden md:block overflow-x-auto">
                            <table className="w-full text-left text-xs">
                              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-600">
                                <tr>
                                  <th className="py-2.5 px-4 whitespace-nowrap">Kode &amp; Kategori</th>
                                  <th className="py-2.5 px-4 whitespace-nowrap">Nama Item</th>
                                  <th className="py-2.5 px-4 whitespace-nowrap">Lokasi</th>
                                  <th className="py-2.5 px-4 whitespace-nowrap">Status Cek</th>
                                  <th className="py-2.5 px-4 whitespace-nowrap">Hasil / Verifikasi</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {paginatedReportUnits.map((row, idx) => {
                                  const catKey = normalizeCat(row?.category || row?.facility?.category);
                                  const catTheme = getFacilityCategoryTheme(catKey);
                                  const finding = isRowFinding(row);
                                  const isVerified =
                                    row?.check_status === "VERIFIED" ||
                                    row?.verification_status === "VERIFIED" ||
                                    row?.inspection_stage === "PIC_VERIFIED";
                                  return (
                                    <tr key={`${row?.facility_id || row?.facility_code || idx}`} className="hover:bg-slate-50/70">
                                      <td className="py-2.5 px-4 whitespace-nowrap">
                                        <div className="flex items-center gap-1.5">
                                          <span className="font-bold text-slate-900">{row?.facility_code || "-"}</span>
                                          {catTheme && (
                                            <span className={cn("text-[10px] font-bold px-1.5 py-0.5 rounded", catTheme.badgeClass)}>
                                              {catTheme.label}
                                            </span>
                                          )}
                                        </div>
                                      </td>
                                      <td className="py-2.5 px-4">
                                        <div className="font-semibold text-slate-900">
                                          {row?.facility_name || row?.facility_code || "-"}
                                        </div>
                                        {row?.area_zone && (
                                          <span className="inline-block px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase bg-slate-100 text-slate-700 border border-slate-200 mt-0.5">
                                            {row.area_zone}
                                          </span>
                                        )}
                                      </td>
                                      <td className="py-2.5 px-4 text-slate-700">
                                        <div className="flex items-start gap-1">
                                          <MapPin size={12} className="text-rose-500 shrink-0 mt-0.5" />
                                          <span>{row?.location_name || row?.area_name || "-"}</span>
                                        </div>
                                      </td>
                                      <td className="py-2.5 px-4 whitespace-nowrap">
                                        {row?.has_inspection ? (
                                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                            <CheckCircle2 size={11} /> Sudah Dicek
                                          </span>
                                        ) : (
                                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                                            <Clock size={11} /> Belum Dicek
                                          </span>
                                        )}
                                      </td>
                                      <td className="py-2.5 px-4 whitespace-nowrap">
                                        {!row?.has_inspection ? (
                                          <span className="text-[11px] text-slate-400 italic">Menunggu cek lapangan</span>
                                        ) : (
                                          <div className="space-y-0.5">
                                            <div className="flex items-center gap-1.5">
                                              <span
                                                className={cn(
                                                  "px-1.5 py-0.5 rounded text-[10px] font-bold",
                                                  finding
                                                    ? "bg-rose-100 text-rose-800"
                                                    : "bg-emerald-100 text-emerald-800"
                                                )}
                                              >
                                                {finding ? "Temuan / Kurang" : "Baik"}
                                              </span>
                                              <span
                                                className={cn(
                                                  "text-[10px] font-semibold",
                                                  isVerified ? "text-emerald-700" : "text-amber-700"
                                                )}
                                              >
                                                {isVerified ? "Terverifikasi Safety Officer" : "Menunggu Safety Officer"}
                                              </span>
                                            </div>
                                            {row?.inspector_name && (
                                              <div className="text-[10px] text-slate-500">
                                                Oleh: {row.inspector_name}
                                              </div>
                                            )}
                                          </div>
                                        )}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>

                          {/* Mobile Cards */}
                          <div className="md:hidden divide-y divide-slate-100">
                            {paginatedReportUnits.map((row, idx) => {
                              const catKey = normalizeCat(row?.category || row?.facility?.category);
                              const catTheme = getFacilityCategoryTheme(catKey);
                              const finding = isRowFinding(row);
                              return (
                                <div key={`mob-${row?.facility_id || row?.facility_code || idx}`} className="p-3.5 space-y-1.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="font-bold text-slate-900">{row?.facility_code || "-"}</span>
                                      {catTheme && (
                                        <span className={cn("text-[10px] font-bold px-1.5 py-0.5 rounded", catTheme.badgeClass)}>
                                          {catTheme.label}
                                        </span>
                                      )}
                                      {row?.area_zone && (
                                        <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase bg-slate-100 text-slate-700 border border-slate-200">
                                          {row.area_zone}
                                        </span>
                                      )}
                                    </div>
                                    {row?.has_inspection ? (
                                      <span
                                        className={cn(
                                          "px-2 py-0.5 rounded text-[10px] font-bold",
                                          finding ? "bg-rose-100 text-rose-800" : "bg-emerald-100 text-emerald-800"
                                        )}
                                      >
                                        {finding ? "Temuan" : "Baik"}
                                      </span>
                                    ) : (
                                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600">
                                        Belum Dicek
                                      </span>
                                    )}
                                  </div>
                                  <div className="font-semibold text-slate-800">{row?.facility_name || "-"}</div>
                                  <div className="text-[11px] text-slate-600 flex items-center gap-1">
                                    <MapPin size={11} className="text-rose-500 shrink-0" />
                                    <span>{row?.location_name || row?.area_name || "-"}</span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          {/* Pagination */}
                          {totalUnitPages > 1 && (
                            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              <span className="text-slate-600 font-medium">
                                Menampilkan {(safeUnitPage - 1) * UNITS_PER_PAGE + 1}–
                                {Math.min(safeUnitPage * UNITS_PER_PAGE, filteredReportUnits.length)} dari{" "}
                                <strong>{filteredReportUnits.length}</strong> fasilitas
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={safeUnitPage <= 1}
                                  onClick={() => setUnitPage((p) => Math.max(1, p - 1))}
                                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 font-semibold disabled:opacity-40 cursor-pointer inline-flex items-center gap-1"
                                >
                                  <ChevronLeft size={13} /> Sebelumnya
                                </button>
                                <span className="font-mono font-bold text-slate-700 px-1.5">
                                  {safeUnitPage}/{totalUnitPages}
                                </span>
                                <button
                                  type="button"
                                  disabled={safeUnitPage >= totalUnitPages}
                                  onClick={() => setUnitPage((p) => Math.min(totalUnitPages, p + 1))}
                                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 font-semibold disabled:opacity-40 cursor-pointer inline-flex items-center gap-1"
                                >
                                  Berikutnya <ChevronRight size={13} />
                                </button>
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
