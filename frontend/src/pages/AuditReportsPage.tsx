import { useState, useEffect, useCallback } from "react";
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
  ListChecks,
  Download,
  RefreshCw,
  Calendar,
  MapPin,
  Layers,
} from "lucide-react";
import { Header } from "@/components/Header";
import { cn } from "@/lib/utils";
import { api, FacilityAuditReport } from "@/services/api";
import { auth } from "@/lib/auth";
import { exportAuditReportToPdf } from "@/utils/exportAuditReportPdf";
import { DEFAULT_AREA_ZONES, fetchActiveZoneNames } from "@/utils/areaZones";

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

function normalizeCat(raw?: string | null): string {
  const val = String(raw || "all").trim().toLowerCase();
  if (!val || val === "all") return "all";
  if (val === "emergency") return "emergency_door";
  if (val === "mirror") return "safety_mirror";
  if (val === "assembly") return "assembly_point";
  return CATEGORY_LABELS[val] ? val : "all";
}

function getCurrentLocalMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function formatTs(ts?: string | null): string {
  if (!ts) return "-";
  try {
    const d = new Date(ts);
    if (isNaN(d.getTime())) return ts;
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

  const initialTabParam = searchParams.get("tab") === "queue" ? "queue" : "current";
  const [activeTab, setActiveTab] = useState<"current" | "queue">(initialTabParam);
  const [scopeMonth, setScopeMonth] = useState(searchParams.get("month") || getCurrentLocalMonth());
  const [scopeCategory, setScopeCategory] = useState(normalizeCat(searchParams.get("category")));
  const [scopeZone, setScopeZone] = useState(searchParams.get("zone") || "ALL");
  const [zoneOptions, setZoneOptions] = useState<string[]>(DEFAULT_AREA_ZONES);
  const [queueFilter, setQueueFilter] = useState<string>("ALL");

  const [report, setReport] = useState<FacilityAuditReport | null>(null);
  const [queueItems, setQueueItems] = useState<FacilityAuditReport[]>([]);
  const [queueCounts, setQueueCounts] = useState({
    pending_safety_officer: 0,
    pending_hse_head: 0,
    approved: 0,
    rejected: 0,
  });

  const [loadingCurrent, setLoadingCurrent] = useState(false);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [actionNotes, setActionNotes] = useState("");
  const [rejectMode, setRejectMode] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const canSubmitReport = auth.hasPermission("monitoring.reports.create");
  const canApproveSafetyOfficer = auth.hasPermission("monitoring.reports.approve_safety_officer");
  const canApproveSectionHead = auth.hasPermission("monitoring.reports.approve_section_head");

  useEffect(() => {
    const onAuthUpdate = () => setAuthSyncTick((t) => t + 1);
    window.addEventListener("auth:user-updated", onAuthUpdate);
    return () => window.removeEventListener("auth:user-updated", onAuthUpdate);
  }, []);

  useEffect(() => {
    fetchActiveZoneNames()
      .then((names) => {
        if (names.length > 0) setZoneOptions(names);
      })
      .catch(() => {});
  }, []);

  const syncUrlParams = useCallback(
    (next: { month?: string; category?: string; zone?: string; tab?: "current" | "queue" }) => {
      const params = new URLSearchParams();
      params.set("month", next.month ?? scopeMonth);
      params.set("category", next.category ?? scopeCategory);
      params.set("zone", next.zone ?? scopeZone);
      params.set("tab", next.tab ?? activeTab);
      setSearchParams(params, { replace: true });
    },
    [scopeMonth, scopeCategory, scopeZone, activeTab, setSearchParams]
  );

  const loadCurrentReport = useCallback(async () => {
    setLoadingCurrent(true);
    try {
      const res = await api.lookupAuditReport({
        month: scopeMonth,
        category: scopeCategory,
        area_zone: scopeZone,
      });
      if (res?.success) {
        setReport(res.data || null);
      } else {
        setReport(null);
      }
    } catch {
      setReport(null);
    } finally {
      setLoadingCurrent(false);
    }
  }, [scopeMonth, scopeCategory, scopeZone]);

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

  useEffect(() => {
    loadCurrentReport();
  }, [loadCurrentReport]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  const handleSubmitReport = async () => {
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await api.submitAuditReport({
        report_month: scopeMonth,
        category: scopeCategory,
        area_zone: scopeZone,
        notes: actionNotes.trim() || undefined,
      });
      if (res?.success) {
        setReport(res.data);
        setActionNotes("");
        setFeedback({ type: "success", text: res.message || "Laporan berhasil diajukan." });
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
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await api.approveAuditReport(report.id, actionNotes.trim() || undefined);
      if (res?.success) {
        setReport(res.data);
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
        setRejectMode(false);
        setRejectReason("");
        setFeedback({ type: "success", text: res.message || "Laporan dikembalikan untuk revisi." });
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

      await exportAuditReportToPdf(rows, {
        category: fullReport.category,
        zoneLabel: fullReport.area_zone,
        month: fullReport.report_month,
        signatures: {
          submittedByName: fullReport.submitted_by_name,
          submittedAt: fullReport.submitted_at,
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
            <XCircle size={12} /> Dikembalikan / Revisi
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
            Belum Diajukan
          </span>
        );
    }
  };

  const pendingTotal = queueCounts.pending_safety_officer + queueCounts.pending_hse_head;
  const myPendingCount =
    auth.getRole() === "admin"
      ? pendingTotal
      : (canApproveSafetyOfficer ? queueCounts.pending_safety_officer : 0) +
        (canApproveSectionHead ? queueCounts.pending_hse_head : 0);

  const isActionableByMe =
    (report?.status === "PENDING_SAFETY_OFFICER" && canApproveSafetyOfficer) ||
    (report?.status === "PENDING_HSE_HEAD" && canApproveSectionHead);

  const filteredQueueItems = queueItems.filter((item) => {
    if (queueFilter === "ALL") return true;
    return item.status === queueFilter;
  });

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50 overflow-hidden font-sans">
      <Header title="Laporan Audit K3 (PDF)" />

      <main className="flex-1 overflow-y-auto p-4 md:p-6">
        <div className="max-w-6xl mx-auto space-y-5">
          {/* Header & Action Bar */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <FileText size={22} />
              </div>
              <div>
                <h1 className="text-lg md:text-xl font-bold text-slate-900 tracking-tight">
                  Pengajuan &amp; Approval Laporan Audit K3 (PDF)
                </h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  Alur resmi: Inspektor / Safety Unit Head &rarr; Safety Officer &rarr; HSE Section Head
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {myPendingCount > 0 && activeTab !== "queue" && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("queue");
                    syncUrlParams({ tab: "queue" });
                    loadQueue();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 text-xs font-bold transition cursor-pointer"
                >
                  <Clock size={14} />
                  <span>Menunggu Persetujuan Anda ({myPendingCount})</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  loadCurrentReport();
                  loadQueue();
                }}
                disabled={loadingCurrent || loadingQueue}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition cursor-pointer"
              >
                <RefreshCw
                  size={14}
                  className={cn((loadingCurrent || loadingQueue) && "animate-spin text-primary")}
                />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          {/* Filter Scope Card + Tab Switcher */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            {/* Sub-Tabs */}
            <div className="px-5 pt-4 pb-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("current");
                    syncUrlParams({ tab: "current" });
                  }}
                  className={cn(
                    "px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5",
                    activeTab === "current"
                      ? "bg-slate-900 text-white shadow-xs"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  )}
                >
                  <FileText size={14} />
                  <span>Status &amp; Pengajuan Laporan</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("queue");
                    syncUrlParams({ tab: "queue" });
                    loadQueue();
                  }}
                  className={cn(
                    "px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5",
                    activeTab === "queue"
                      ? "bg-slate-900 text-white shadow-xs"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  )}
                >
                  <ListChecks size={14} />
                  <span>Daftar &amp; Antrean Approval</span>
                  {pendingTotal > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-amber-400 text-slate-950 font-extrabold">
                      {pendingTotal}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {/* Filter Scope Controls (when viewing Current Target) */}
            {activeTab === "current" && (
              <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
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
                      setRejectMode(false);
                      syncUrlParams({ month: e.target.value });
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
                      setRejectMode(false);
                      syncUrlParams({ category: e.target.value });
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
                      setRejectMode(false);
                      syncUrlParams({ zone: e.target.value });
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
              </div>
            )}

            {/* Main Panel Body */}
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

              {activeTab === "current" ? (
                loadingCurrent ? (
                  <div className="py-12 text-center text-slate-400">
                    <Loader2 className="animate-spin mx-auto mb-2" size={24} />
                    Memeriksa status persetujuan laporan...
                  </div>
                ) : (
                  <>
                    {/* Scope Summary Card */}
                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="text-[11px] text-slate-500 font-semibold">Target Laporan Audit</div>
                        <div className="text-sm font-bold text-slate-900">
                          {CATEGORY_LABELS[scopeCategory] || scopeCategory.toUpperCase()} &bull; Zona{" "}
                          {scopeZone === "ALL" ? "Semua Zona" : scopeZone}
                        </div>
                        <div className="text-[11px] text-slate-600 font-medium">
                          Siklus Bulan: <span className="font-mono font-bold">{scopeMonth}</span>
                          {report?.summary_stats && (
                            <>
                              {" "}
                              &bull; {report.summary_stats.checked}/{report.summary_stats.total_units} Unit Sudah Dicek
                            </>
                          )}
                        </div>
                      </div>
                      <div>{renderStatusPill(report?.status)}</div>
                    </div>

                    {/* 3-Stage Stepper */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                        <div className="text-[10px] font-bold uppercase text-slate-500">2. Approval Tahap 1</div>
                        <div className="font-bold text-slate-900">Safety Officer</div>
                        {report?.safety_officer_approved_at ? (
                          <div className="text-[11px] text-emerald-800 space-y-0.5 pt-1 border-t border-emerald-200/70">
                            <div className="font-semibold">{report.safety_officer_name}</div>
                            <div className="text-[10px] text-slate-500">
                              {formatTs(report.safety_officer_approved_at)}
                            </div>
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
                          </div>
                        ) : (
                          <div className="text-[11px] text-blue-700 italic pt-1">
                            {report?.status === "PENDING_HSE_HEAD" ? "Menunggu persetujuan akhir" : "-"}
                          </div>
                        )}
                      </div>
                    </div>

                    {report?.status === "REJECTED" && (
                      <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl space-y-1 text-rose-900">
                        <div className="font-bold flex items-center gap-1.5">
                          <XCircle size={14} className="text-rose-600" />
                          Dikembalikan oleh {report.rejected_by_name} ({formatTs(report.rejected_at)})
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
                                Catatan Persetujuan (Opsional)
                              </label>
                              <textarea
                                rows={2}
                                value={actionNotes}
                                onChange={(e) => setActionNotes(e.target.value)}
                                placeholder="Tambahkan catatan pemeriksaan atau pengesahan..."
                                className="w-full p-2.5 border border-slate-300 rounded-lg bg-white text-xs focus:outline-none focus:border-slate-600"
                              />
                            </div>
                            <div className="flex flex-wrap items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setRejectMode(true)}
                                disabled={submitting}
                                className="px-3.5 py-2 rounded-lg border border-rose-300 bg-white hover:bg-rose-50 text-rose-700 font-bold text-xs cursor-pointer"
                              >
                                Kembalikan / Revisi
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
                                Alasan Penolakan / Revisi *
                              </label>
                              <textarea
                                rows={2}
                                value={rejectReason}
                                onChange={(e) => setRejectReason(e.target.value)}
                                placeholder="Jelaskan bagian yang perlu diperbaiki oleh Inspektor..."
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
                                <span>Kirim Revisi</span>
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
                            ? "Ajukan Pembaruan Laporan Baru (Opsional jika ada cek unit terbaru)"
                            : "Pengajuan Laporan oleh Inspektor / Safety Unit Head"}
                        </div>
                        <textarea
                          rows={2}
                          value={actionNotes}
                          onChange={(e) => setActionNotes(e.target.value)}
                          placeholder="Catatan pengajuan laporan bulan ini (opsional)..."
                          className="w-full p-2.5 border border-blue-200 rounded-lg bg-white text-xs focus:outline-none focus:border-blue-500"
                        />
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={handleSubmitReport}
                            disabled={submitting}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs cursor-pointer disabled:opacity-60"
                          >
                            {submitting ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                            <span>
                              {report?.status === "REJECTED"
                                ? "Ajukan Ulang Laporan ke Safety Officer"
                                : "Ajukan Laporan ke Safety Officer"}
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
                          <div className="font-bold text-emerald-900">Laporan Sudah Disetujui Lengkap</div>
                          <p className="text-[11px] text-emerald-800">
                            Tanda tangan digital Safety Unit Head, Safety Officer, &amp; HSE Section Head siap dicetak di PDF.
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
                  </>
                )
              ) : (
                <div className="space-y-3">
                  {/* Status Filter Pills in Queue Tab */}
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
                      { id: "REJECTED", label: `Revisi (${queueCounts.rejected})` },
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

                  {loadingQueue ? (
                    <div className="py-12 text-center text-slate-400">
                      <Loader2 className="animate-spin mx-auto mb-2" size={24} />
                      Memuat daftar pengajuan laporan...
                    </div>
                  ) : filteredQueueItems.length === 0 ? (
                    <div className="py-12 text-center text-slate-400 bg-slate-50 rounded-xl border border-slate-200">
                      Belum ada pengajuan Laporan Audit K3 pada status ini.
                    </div>
                  ) : (
                    filteredQueueItems.map((item) => (
                      <div
                        key={item.id}
                        onClick={() => {
                          const cat = normalizeCat(item.category);
                          setScopeMonth(item.report_month);
                          setScopeCategory(cat);
                          setScopeZone(item.area_zone);
                          setActiveTab("current");
                          setRejectMode(false);
                          setFeedback(null);
                          syncUrlParams({
                            month: item.report_month,
                            category: cat,
                            zone: item.area_zone,
                            tab: "current",
                          });
                        }}
                        className="p-4 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 cursor-pointer transition"
                      >
                        <div className="space-y-0.5">
                          <div className="font-bold text-slate-900 text-sm">
                            {item.category_label || CATEGORY_LABELS[item.category] || item.category} &bull; Zona{" "}
                            {item.area_zone === "ALL" ? "Semua Zona" : item.area_zone}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Bulan: <span className="font-mono font-bold text-slate-700">{item.report_month}</span>{" "}
                            &bull; Diajukan: {item.submitted_by_name || "-"} ({formatTs(item.submitted_at)})
                          </div>
                          {item.summary_stats && (
                            <div className="text-[11px] text-slate-600">
                              {item.summary_stats.checked}/{item.summary_stats.total_units} Unit Dicek &bull;{" "}
                              {item.summary_stats.findings} Temuan
                            </div>
                          )}
                        </div>
                        <div className="shrink-0">{renderStatusPill(item.status)}</div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
