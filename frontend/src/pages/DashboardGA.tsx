import { useEffect, useState, useMemo, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { Header } from "@/components/Header";
import {
  Clock,
  Users,
  Building,
  Building2,
  FileCheck,
  CheckCircle2,
  ChevronRight,
  ChevronDown,
  ArrowRight,
  FileText,
  Loader2,
  History,
  KeyRound,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { cn, parseLocalDate } from "@/lib/utils";
import { api } from "@/services/api";
import { auth } from "@/lib/auth";
import { K3MonitoringSummarySection } from "@/components/K3MonitoringSummarySection";
import { WorkPermitDetailModal, mapApiToPermitDetail } from "@/components/WorkPermitDetailModal";
import { showSystemAlert } from "@/components/SystemAlertModal";
import { getActivityActionMeta, getActivityModuleMeta } from "@/utils/activityLogMeta";

const PERMIT_CHART_SUBTITLES: Record<'daily' | 'weekly' | 'monthly' | 'yearly', string> = {
  daily: 'Tren izin kerja 7 hari terakhir',
  weekly: 'Tren izin kerja 4 minggu terakhir',
  monthly: 'Tren izin kerja 6 bulan terakhir',
  yearly: 'Tren izin kerja 5 tahun terakhir',
};

export default function DashboardGAPage() {
  const [, setAuthSyncTick] = useState(0);
  const userRole = (auth.getRole() || "").toLowerCase().trim();
  const isAdminRole = userRole === "admin";
  const canViewPermitDashboard = auth.hasPermission("dashboard.permits.view");
  const canViewMonitorVendor = auth.hasPermission("dashboard.monitoring.view");
  const canViewReviewPermits = auth.hasAnyPermission([
    "review.ga_dept.view",
    "review.ga_dept.approve",
    "review.ga_div.view",
    "review.ga_div.approve",
    "review.pic.view",
    "review.hse.view",
  ]);
  const canViewButuhPersetujuan = canViewPermitDashboard && (isAdminRole || canViewReviewPermits);
  const canViewHistory = auth.hasAnyPermission(["permits.history.view", "permits.history.manage", "permits.own.view"]);
  const canCreatePermit = auth.hasAnyPermission(["permits.request.create", "permits.request.view"]);
  const headerTitle = isAdminRole ? "Dashboard Administrator" : "Dashboard HRD & GA";
  const portalHeading = isAdminRole
    ? "Portal Administrator (Manajemen Izin Kerja & K3)"
    : "Portal HRD & GA (Persetujuan Izin Kerja)";
  const portalSubtitle = isAdminRole
    ? "Kontrol penuh seluruh tahapan perizinan kerja, monitoring fasilitas K3, dan akses area pabrik."
    : "Validasi data pekerja pihak ketiga, kepatuhan K3, dan akses masuk area pabrik.";
  const [loading, setLoading] = useState(true);
  const [chartLoading, setChartLoading] = useState(false);
  const [chartPeriod, setChartPeriod] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('monthly');
  const hasLoadedOnceRef = useRef(false);
  const [expandedVendors, setExpandedVendors] = useState<Record<string, boolean>>({});
  const [selectedPermit, setSelectedPermit] = useState<any | null>(null);
  const [detailMode, setDetailMode] = useState<'view' | 'review'>('view');
  const [loadingPermitId, setLoadingPermitId] = useState<string | number | null>(null);
  const [extensionWindowDays, setExtensionWindowDays] = useState(3);
  const [dashboardData, setDashboardData] = useState<any>({
    pendingValidationCount: 0,
    pendingValidation: [],
    activeVendorsCount: 0,
    activeVendors: [],
    activeToday: [],
    chartData: [],
    periodSubtitle: "",
    activeWorkersCount: 0,
    registeredVendorsCount: 0,
    activeWorkers: [],
  });
  const navigate = useNavigate();

  const toggleExpandVendor = (vendorName: string) => {
    setExpandedVendors(prev => ({
      ...prev,
      [vendorName]: !prev[vendorName]
    }));
  };

  useEffect(() => {
    api.getSettings().then(sRes => {
      if (sRes?.success && sRes.data?.map?.extension_window_days) {
        setExtensionWindowDays(Number(sRes.data.map.extension_window_days) || 3);
      }
    }).catch(() => {});
  }, []);

  const handleOpenPermit = async (job: any, mode: 'view' | 'review' = 'view') => {
    const permitIdentifier = job.permit_id || job.id;
    if (!permitIdentifier) return;

    setLoadingPermitId(job.id);
    try {
      const res = await api.getPermitDetail(permitIdentifier);
      if (res?.success && res.data) {
        setDetailMode(mode);
        setSelectedPermit(mapApiToPermitDetail(res.data));
      } else {
        showSystemAlert("Gagal memuat rincian izin kerja.");
      }
    } catch (err: any) {
      console.error("Error opening permit detail:", err);
      showSystemAlert("Gagal memuat rincian izin kerja: " + (err.message || "Terjadi kesalahan server"));
    } finally {
      setLoadingPermitId(null);
    }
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
        rootPermitId: req.rootPermitId || req.rawId,
        rootPermitNumber: req.rootPermit?.permitNumber || req.id,
        rootStartDate: req.cumulativeStartDate || req.rootPermit?.startDate || req.mulaiKerja,
        parentPermitId: req.rawId,
        parentPermitNumber: req.id,
        ...req,
      },
    });
  };

  const handleResubmit = (req: any) => {
    navigate("/create-request", {
      state: {
        resubmitMode: true,
        originalId: req.rawId || req.id,
        permitNumber: req.id,
        rejectReason: req.rejectReason || req.alasanPenolakan,
        ...req,
      },
    });
  };

  const activeVendorsList = useMemo(() => {
    if (dashboardData.activeVendors && Array.isArray(dashboardData.activeVendors) && dashboardData.activeVendors.length > 0) {
      return dashboardData.activeVendors;
    }

    if (dashboardData.activeWorkers && Array.isArray(dashboardData.activeWorkers) && dashboardData.activeWorkers.length > 0) {
      const groups: Record<string, any> = {};
      dashboardData.activeWorkers.forEach((w: any) => {
        const k = w.kontraktor || 'Vendor Eksternal';
        if (!groups[k]) {
          groups[k] = {
            nama: k,
            total_pekerja: 0,
            status: 'IN AREA',
            pekerjaan: '',
            workers: []
          };
        }
        groups[k].total_pekerja += 1;
        groups[k].workers.push({
          nama: w.nama,
          jabatan: w.jabatan
        });
      });
      return Object.values(groups);
    }

    return [];
  }, [dashboardData]);

  const fetchDashboard = useCallback(async (silent = false) => {
    if (silent || hasLoadedOnceRef.current) {
      setChartLoading(true);
    } else {
      setLoading(true);
    }
    try {
      const res = await api.getGaDashboard({ period: chartPeriod });
      if (res.success && res.data) {
        setDashboardData(res.data);
        hasLoadedOnceRef.current = true;
      }
    } catch (err: any) {
      console.warn("Could not fetch GA dashboard:", err.message);
    } finally {
      setLoading(false);
      setChartLoading(false);
    }
  }, [chartPeriod]);

  useEffect(() => {
    const onAuthUpdate = () => setAuthSyncTick((t) => t + 1);
    window.addEventListener("auth:user-updated", onAuthUpdate);
    return () => window.removeEventListener("auth:user-updated", onAuthUpdate);
  }, []);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  if (loading) {
    return (
      <div className="flex-1 flex flex-col h-full bg-background">
        <Header title={headerTitle} />
        <div className="flex-1 flex flex-col items-center justify-center gap-6">
          <div className="relative flex items-center justify-center">
            <div className="absolute w-32 h-32 bg-info/20 rounded-full animate-ping"></div>
            <img src="/logo.png" alt="Logo Widatra" className="relative w-28 h-auto object-contain animate-pulse z-10 drop-shadow-md" />
          </div>
          <p className="text-sm font-bold text-gray-500 animate-pulse tracking-wide">Memuat Data...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col h-full bg-background overflow-hidden">
      <Header title={headerTitle} />
      
      <main className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8 space-y-6">
        <div className="max-w-7xl mx-auto space-y-6">
          
          <div className="flex flex-col lg:flex-row gap-4 justify-between items-start lg:items-center">
            <div>
              <h2 className="text-2xl font-bold text-gray-900">{portalHeading}</h2>
              <p className="text-sm text-gray-500 mt-1">{portalSubtitle}</p>
            </div>
          </div>

          {/* Section 1: GA Metrics */}
          {canViewPermitDashboard && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <MetricCard 
              title="Menunggu Validasi" 
              value={dashboardData.pendingValidationCount || 0} 
              icon={Clock} 
              color="warning" 
            />
            <MetricCard 
              title="Pekerja Eksternal Aktif" 
              value={dashboardData.activeWorkersCount || 0} 
              icon={Users} 
              color="info"
            />
            <MetricCard 
              title="Vendor Terdaftar" 
              value={dashboardData.registeredVendorsCount || 0} 
              icon={Building} 
              color="success"
            />
            </div>
          )}

          <K3MonitoringSummarySection monitoring={dashboardData.monitoring} />

          {(canViewButuhPersetujuan || canViewMonitorVendor) && (
            <div className={cn("grid grid-cols-1 gap-6 items-stretch", canViewButuhPersetujuan && canViewMonitorVendor && "lg:grid-cols-2")}>
              
              {/* Kiri: Izin Menunggu Validasi */}
              {canViewButuhPersetujuan && (
                <div className="bg-white rounded-xl shadow-xs border border-gray-200 overflow-hidden flex flex-col h-full">
              <div className="p-4 md:p-5 border-b border-warning-container bg-warning-container/10 flex justify-between items-center shrink-0">
                <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                  <FileCheck size={18} className="text-warning" />
                  Butuh Persetujuan
                </h3>
              </div>
              <div className="p-0 overflow-x-auto flex-1 flex flex-col">
                <table className="w-full text-left text-sm">
                  <thead className="bg-gray-50 border-b border-gray-100">
                    <tr>
                      <th className="px-4 py-3 font-semibold text-gray-600">ID & Pekerjaan</th>
                      <th className="px-4 py-3 font-semibold text-gray-600">Info Eksternal</th>
                      <th className="px-4 py-3 font-semibold text-gray-600 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {dashboardData.pendingValidation && dashboardData.pendingValidation.length > 0 ? (
                      dashboardData.pendingValidation.map((req: any) => (
                        <tr key={req.id} className="hover:bg-gray-50/50">
                          <td className="px-4 py-3">
                            <div className="font-bold text-gray-900">{req.id}</div>
                            <div className="text-gray-500 mt-0.5">{req.jenis}</div>
                            <span className="inline-block mt-1 bg-success-container text-on-success-container text-[10px] px-2 py-0.5 rounded-full font-bold uppercase">{req.statusHSE || 'Lolos HSE'}</span>
                          </td>
                          <td className="px-4 py-3 text-gray-700">
                            <div>{req.kontraktor}</div>
                            <div className="text-xs text-gray-500 mt-0.5">{req.pekerja} Orang Pekerja</div>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button 
                              type="button"
                              disabled={loadingPermitId === req.id}
                              onClick={() => handleOpenPermit(req, 'review')}
                              className="inline-flex items-center gap-1 bg-primary text-on-primary px-3 py-1.5 rounded-lg text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-60"
                            >
                              {loadingPermitId === req.id ? (
                                <>
                                  <Loader2 size={14} className="animate-spin" /> Memuat...
                                </>
                              ) : (
                                <>
                                  Review &amp; Setujui <ChevronRight size={14} />
                                </>
                              )}
                            </button>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={3} className="px-4 py-8 text-center text-gray-500">
                          <CheckCircle2 size={28} className="mx-auto mb-1 text-emerald-500 opacity-60" />
                          <p className="text-xs font-semibold text-gray-700">Tidak ada permit menunggu validasi</p>
                          <p className="text-[11px] text-gray-400">Semua izin telah selesai ditinjau.</p>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
              )}

            {/* Kanan: Monitor Vendor (Hari Ini) */}
            {canViewMonitorVendor && (
              <div className="bg-white rounded-xl shadow-xs border border-gray-200 overflow-hidden flex flex-col h-full">
              <div className="p-4 md:p-5 border-b border-info-container bg-info-container/10 flex justify-between items-center shrink-0">
                <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                  <Building2 size={18} className="text-info" />
                  Monitor Vendor (Hari Ini)
                </h3>
                {activeVendorsList.length > 0 && (
                  <span className="bg-blue-100 text-blue-800 text-xs px-2.5 py-0.5 rounded-full font-bold">
                    {activeVendorsList.length} Vendor Aktif
                  </span>
                )}
              </div>
              <div className="p-0 flex-1 flex flex-col">
                {activeVendorsList.length > 0 ? (
                  <ul className="divide-y divide-gray-100">
                    {activeVendorsList.map((vendor: any, i: number) => {
                      const isExpanded = !!expandedVendors[vendor.nama];
                      const hasWorkerList = vendor.workers && vendor.workers.length > 0;

                      return (
                        <li key={i} className="p-4 hover:bg-gray-50/50 transition-colors">
                          <div className="flex justify-between items-start gap-3">
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-bold text-gray-900 truncate">
                                {vendor.nama}
                              </p>
                              <p className="text-xs text-gray-600 font-medium mt-0.5">
                                Pekerja : <span className="font-bold text-gray-900">{vendor.total_pekerja}</span>
                              </p>
                              {vendor.pekerjaan && (
                                <p className="text-[11px] text-gray-500 mt-0.5 truncate">
                                  Pekerjaan: {vendor.pekerjaan}
                                </p>
                              )}
                            </div>
                            <div className="flex flex-col items-end gap-1.5 shrink-0">
                              <span className="bg-success/10 text-success border border-success/20 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase flex items-center gap-1">
                                <CheckCircle2 size={12} /> {vendor.status || 'IN AREA'}
                              </span>
                              {hasWorkerList && (
                                <button
                                  type="button"
                                  onClick={() => toggleExpandVendor(vendor.nama)}
                                  className="text-[11px] text-blue-600 hover:text-blue-800 font-semibold inline-flex items-center gap-0.5 cursor-pointer mt-0.5"
                                >
                                  <span>{isExpanded ? "Tutup Rincian" : "Lihat Rincian"}</span>
                                  <ChevronDown size={12} className={cn("transition-transform", isExpanded && "rotate-180")} />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Accordion Rincian Nama Pekerja */}
                          {isExpanded && hasWorkerList && (
                            <div className="mt-3 pt-3 border-t border-gray-100 bg-slate-50/70 p-3 rounded-xl animate-in fade-in">
                              <p className="text-[11px] font-bold text-gray-600 uppercase tracking-wider mb-2">
                                Rincian Nama Pekerja ({vendor.workers.length} Orang):
                              </p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                                {vendor.workers.map((w: any, idx: number) => (
                                  <div key={idx} className="bg-white p-2 rounded-lg border border-slate-200/80 flex items-center justify-between">
                                    <span className="font-semibold text-gray-800 truncate">{w.nama}</span>
                                    <span className="text-[10px] text-gray-500 shrink-0 ml-1">({w.jabatan || 'Pekerja'})</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <div className="p-8 text-center text-gray-500 flex-1 flex flex-col items-center justify-center">
                    <Building2 size={32} className="mx-auto mb-2 opacity-20" />
                    <p className="text-sm font-medium text-gray-800">Tidak ada vendor berkegiatan di area hari ini.</p>
                    <p className="text-xs text-gray-400 mt-0.5">Daftar vendor akan aktif saat izin kerja disetujui dan tanggal kerja dimulai.</p>
                  </div>
                )}
              </div>
            </div>
            )}

          </div>
          )}

          {/* Pekerjaan Aktif Hari Ini & Aktivitas Pengajuan Izin */}
          {canViewPermitDashboard && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
            {/* Kiri: Pekerjaan Aktif Hari Ini */}
            <div className="bg-white rounded-xl shadow-xs border border-gray-200 overflow-hidden flex flex-col h-full">
              <div className="p-4 md:p-5 border-b border-gray-100 flex justify-between items-center bg-gray-50/50 shrink-0">
                <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                  <CheckCircle2 size={18} className="text-success" />
                  Pekerjaan Aktif Hari Ini
                </h3>
                {canViewHistory && (
                  <button
                    type="button"
                    onClick={() => navigate('/history')}
                    className="text-xs font-semibold text-primary hover:underline flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    Lihat Semua <ArrowRight size={14} />
                  </button>
                )}
              </div>
              <div className="p-0 flex-1 flex flex-col">
                {dashboardData.activeToday && dashboardData.activeToday.length > 0 ? (
                  <ul className="divide-y divide-gray-100">
                    {dashboardData.activeToday.map((job: any) => (
                      <li key={job.id} className="p-4 hover:bg-gray-50/50 transition-colors flex justify-between items-center gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-gray-900">{job.id}</p>
                          <p className="text-xs text-gray-500 mt-1 truncate">{job.jobName} • {job.location}</p>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="block text-xs font-medium text-gray-500">{job.shift}</span>
                          <button
                            type="button"
                            disabled={loadingPermitId === job.id}
                            onClick={() => handleOpenPermit(job)}
                            className="mt-2 text-xs font-semibold text-primary hover:text-primary/80 bg-primary-container/20 hover:bg-primary-container/30 px-3 py-1.5 rounded cursor-pointer transition-colors inline-flex items-center gap-1.5 disabled:opacity-60"
                          >
                            {loadingPermitId === job.id ? (
                              <>
                                <Loader2 size={12} className="animate-spin" /> Memuat...
                              </>
                            ) : (
                              "Buka Permit"
                            )}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="p-8 text-center text-gray-500 flex-1 flex flex-col items-center justify-center min-h-[220px]">
                    <FileText size={32} className="mx-auto mb-2 opacity-20" />
                    <p className="text-sm font-medium text-gray-800">Tidak ada pekerjaan aktif hari ini.</p>
                    <p className="text-xs text-gray-400 mt-0.5 max-w-xs">Izin kerja yang telah disetujui akan muncul saat tanggal kerja tiba.</p>
                  </div>
                )}
              </div>
            </div>

            {/* Kanan: Aktivitas Pengajuan Izin */}
            <div className="bg-white rounded-xl shadow-xs border border-gray-200 overflow-hidden flex flex-col h-full">
              <div className="p-4 md:p-5 border-b border-gray-100 bg-gray-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-gray-900">Aktivitas Pengajuan Izin</h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {PERMIT_CHART_SUBTITLES[chartPeriod]}
                  </p>
                </div>

                <div className="inline-flex items-center bg-gray-100 p-1 rounded-lg self-start sm:self-auto shrink-0">
                  {(['daily', 'weekly', 'monthly', 'yearly'] as const).map(p => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setChartPeriod(p)}
                      className={cn(
                        "px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap",
                        p === chartPeriod ? "bg-primary text-on-primary shadow-2xs" : "text-gray-600 hover:text-gray-900"
                      )}
                    >
                      {p.charAt(0).toUpperCase() + p.slice(1)}
                    </button>
                  ))}
                </div>
              </div>

              <div className={cn("p-4 md:p-5 w-full flex-1 flex items-center transition-opacity duration-200", chartLoading && "opacity-50")}>
                <ResponsiveContainer width="100%" height={230}>
                  <BarChart data={dashboardData.chartData || []} margin={{ top: 4, right: 8, bottom: 0, left: -20 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f3f4f6" />
                    <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#9ca3af', fontSize: 11 }} dy={8} />
                    <YAxis axisLine={false} tickLine={false} tick={{ fill: '#9ca3af', fontSize: 11 }} allowDecimals={false} />
                    <Tooltip
                      cursor={{ fill: '#f3f4f6' }}
                      contentStyle={{ borderRadius: '8px', border: '1px solid #e5e7eb', fontSize: '12px' }}
                    />
                    <Legend
                      verticalAlign="top"
                      align="right"
                      iconType="circle"
                      wrapperStyle={{ fontSize: '11px', paddingBottom: '10px' }}
                    />
                    <Bar dataKey="pengajuan" name="Total Pengajuan" fill="#cbd5e1" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="disetujui" name="Disetujui" fill="#2563eb" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="ditolak" name="Ditolak" fill="#ef4444" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            </div>
          )}

          {/* Panel Khusus Admin: Log Aktivitas & Kontrol Hak Akses */}
          {isAdminRole && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
              {/* Kiri (2 cols): Log Aktivitas Terbaru */}
              <div className="lg:col-span-2 bg-white rounded-xl shadow-xs border border-gray-200 overflow-hidden flex flex-col h-full">
                <div className="p-4 md:p-5 border-b border-gray-100 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
                  <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
                    <div className="p-2 rounded-lg bg-slate-900 text-white shrink-0">
                      <History size={16} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-gray-900">Log Aktivitas Terbaru (Audit K3)</h3>
                      <p className="text-xs text-gray-500 mt-0.5">
                        Rekaman persetujuan, penolakan izin, perubahan data fasilitas, &amp; akses beserta jam WIB
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate("/activity-logs")}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer shrink-0 whitespace-nowrap self-start sm:self-center"
                  >
                    <span>Lihat Semua Log</span>
                    <ArrowRight size={13} />
                  </button>
                </div>

                <div className="divide-y divide-gray-100 flex-1 flex flex-col">
                  {Array.isArray(dashboardData.recentActivityLogs) && dashboardData.recentActivityLogs.length > 0 ? (
                    dashboardData.recentActivityLogs.slice(0, 5).map((log: any) => {
                      const d = parseLocalDate(log.created_at);
                      const timeStr = d
                        ? d.toLocaleDateString("id-ID", { day: "numeric", month: "short" }) +
                          ", " +
                          `${String(d.getHours()).padStart(2, "0")}.${String(d.getMinutes()).padStart(2, "0")} WIB`
                        : log.created_at || "-";
                      const actMeta = getActivityActionMeta(log.action);
                      const modMeta = getActivityModuleMeta(log.module);
                      return (
                        <div key={log.id} className="p-3.5 md:px-5 hover:bg-slate-50/70 transition flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className={cn("px-2 py-0.5 rounded-full text-[10px] font-bold border", actMeta.badgeClass)}>
                                {actMeta.label}
                              </span>
                              <span className={cn("px-2 py-0.5 rounded text-[10px] font-semibold border", modMeta.badgeClass)}>
                                {modMeta.label}
                              </span>
                              {log.target_label && (
                                <span className="font-mono font-bold text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200">
                                  {log.target_label}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-gray-800 leading-snug">{log.description}</p>
                            <div className="text-[11px] text-gray-500">
                              Pelaku: <strong className="text-gray-800">{log.actor_name}</strong>
                              {log.actor_role ? ` (${log.actor_role})` : ""}
                            </div>
                          </div>
                          <div className="text-[11px] font-mono font-semibold text-gray-500 whitespace-nowrap shrink-0">
                            {timeStr}
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="p-8 text-center text-gray-400 text-xs flex-1 flex flex-col items-center justify-center">
                      <History size={28} className="mx-auto mb-1.5 opacity-30" />
                      <p className="font-semibold text-gray-600">Belum ada aktivitas baru tercatat.</p>
                      <p className="mt-0.5">Approval izin kerja, perubahan data fasilitas, &amp; akses akan muncul otomatis di sini.</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Kanan (1 col): Kontrol Hak Akses & Ringkasan Akun */}
              <div className="bg-white rounded-xl shadow-xs border border-gray-200 overflow-hidden flex flex-col h-full">
                <div className="p-4 md:p-5 border-b border-gray-100 bg-purple-50/40 flex items-center gap-2.5 shrink-0">
                  <div className="p-2 rounded-lg bg-purple-700 text-white shrink-0">
                    <KeyRound size={16} />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-gray-900">Kontrol Hak Akses</h3>
                    <p className="text-xs text-gray-500 mt-0.5">Ringkasan user, role &amp; kendali akses</p>
                  </div>
                </div>

                <div className="p-4 md:p-5 flex-1 flex flex-col gap-4 text-xs">
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="p-2.5 rounded-xl bg-emerald-50/80 border border-emerald-200">
                      <div className="text-lg font-black text-emerald-700">
                        {dashboardData.rbacSummary?.activeUsers ?? 0}
                      </div>
                      <div className="text-[10px] font-bold text-emerald-800">User Aktif</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-lg font-black text-slate-700">
                        {dashboardData.rbacSummary?.inactiveUsers ?? 0}
                      </div>
                      <div className="text-[10px] font-bold text-slate-600">Nonaktif</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-purple-50/80 border border-purple-200">
                      <div className="text-lg font-black text-purple-700">
                        {dashboardData.rbacSummary?.totalRoles ?? 0}
                      </div>
                      <div className="text-[10px] font-bold text-purple-800">Role RBAC</div>
                    </div>
                  </div>

                  {Array.isArray(dashboardData.rbacSummary?.roles) && dashboardData.rbacSummary.roles.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                        Distribusi Akun per Role
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-1.5">
                        {dashboardData.rbacSummary.roles.map((r: any) => (
                          <div
                            key={r.id}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50/90 border border-slate-200/80 min-w-0"
                          >
                            <span className="font-semibold text-gray-700 truncate text-[11px]" title={r.name}>
                              {r.name}
                            </span>
                            <span className="font-mono font-bold text-gray-900 bg-white px-1.5 py-0.5 rounded border border-slate-200 text-[11px] shrink-0">
                              {r.users_count}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="mt-auto pt-3 border-t border-gray-100 space-y-2">
                    <button
                      type="button"
                      onClick={() => navigate("/master-data?tab=users_roles&sub=roles")}
                      className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-bold transition cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        <ShieldCheck size={15} /> Atur Matriks Hak Akses (RBAC)
                      </span>
                      <ChevronRight size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate("/master-data?tab=users_roles&sub=users")}
                      className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 font-bold transition cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Users size={15} className="text-blue-600" /> Kelola Akun User
                      </span>
                      <ChevronRight size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate("/master-data?tab=policy_settings")}
                      className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 font-bold transition cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        <SlidersHorizontal size={15} className="text-slate-600" /> Pengaturan Geofence &amp; Kebijakan
                      </span>
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Modal Detail & Review Izin Kerja */}
      <WorkPermitDetailModal
        permit={selectedPermit}
        onClose={() => setSelectedPermit(null)}
        onExtend={canCreatePermit ? handleExtend : undefined}
        onResubmit={canCreatePermit ? handleResubmit : undefined}
        extensionWindowDays={extensionWindowDays}
        enableInlineReview={detailMode === 'review'}
        onReviewSuccess={() => fetchDashboard(true)}
      />
    </div>
  );
}

// --- Subcomponents ---
function MetricCard({ title, value, icon: Icon, color }: any) {
  const colorMap: Record<string, string> = {
    info: "bg-info-container text-on-info-container",
    success: "bg-success-container text-on-success-container",
    warning: "bg-warning-container text-on-warning-container",
    error: "bg-error-container text-on-error-container",
  };

  return (
    <div className="bg-white p-5 rounded-xl shadow-sm border border-gray-200 flex items-center gap-4 hover:-translate-y-1 transition-transform duration-200">
      <div className={cn("p-4 rounded-full", colorMap[color] || "bg-gray-100 text-gray-600")}>
        <Icon size={24} />
      </div>
      <div>
        <p className="text-xs font-medium text-gray-500 mb-1">{title}</p>
        <p className="text-2xl font-bold text-gray-900 leading-none">{value}</p>
      </div>
    </div>
  );
}
