import { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { Header } from "@/components/Header";
import { 
  Activity, 
  ShieldCheck, 
  AlertTriangle, 
  PlusCircle, 
  CalendarPlus, 
  Clock, 
  CheckCircle2, 
  FileText, 
  FileCheck,
  ChevronRight,
  ArrowRight, 
  Loader2,
  Camera
} from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { cn, formatDateDDMMYY } from "@/lib/utils";
import { api } from "@/services/api";
import { auth } from "@/lib/auth";
import { K3MonitoringSummarySection, MONITORING_DASHBOARD_PERMISSIONS } from "@/components/K3MonitoringSummarySection";
import { WorkPermitDetailModal, mapApiToPermitDetail } from "@/components/WorkPermitDetailModal";
import { showSystemAlert } from "@/components/SystemAlertModal";
import { DashboardCameraModals, FloatingCameraScanButton } from "@/components/QuickCameraInspectionWidget";

const PERMIT_CHART_SUBTITLES: Record<'daily' | 'weekly' | 'monthly' | 'yearly', string> = {
  daily: 'Tren izin kerja 7 hari terakhir',
  weekly: 'Tren izin kerja 4 minggu terakhir',
  monthly: 'Tren izin kerja 6 bulan terakhir',
  yearly: 'Tren izin kerja 5 tahun terakhir',
};

export default function DashboardPage() {
  const [, setAuthSyncTick] = useState(0);
  const [initialLoading, setInitialLoading] = useState(true);
  const [chartLoading, setChartLoading] = useState(false);
  const [chartPeriod, setChartPeriod] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('monthly');
  const [dashboardData, setDashboardData] = useState<any>({
    pendingCount: 0,
    activeCount: 0,
    activeToday: [],
    expiringSoonCount: 0,
    safeManHours: 0,
    pendingReview: [],
    chartData: [],
    monitoring: {
      totalFacilities: 0,
      aparCount: 0,
      hydrantCount: 0,
      p3kCount: 0,
      emergencyDoorCount: 0,
      safetyMirrorCount: 0,
      assemblyPointCount: 0,
      otherCount: 0,
      checkedThisMonth: 0,
      uncheckedThisMonth: 0,
      inspectionPercentage: 0,
      daysLeftInMonth: 0,
      expiredCount: 0,
      refillQueueCount: 0,
      findingsCount: 0,
    },
  });
  const [selectedPermit, setSelectedPermit] = useState<any | null>(null);
  const [detailMode, setDetailMode] = useState<'view' | 'review'>('view');
  const [loadingPermitId, setLoadingPermitId] = useState<string | number | null>(null);
  const [extensionWindowDays, setExtensionWindowDays] = useState(3);
  const [scannerModalOpen, setScannerModalOpen] = useState(false);
  const [cameraInspectModalOpen, setCameraInspectModalOpen] = useState(false);
  const navigate = useNavigate();
  const user = auth.getUser();
  const userName = user?.name || "Mitra Rekanan PT Widatra Bhakti";
  const userRole = (auth.getRole() || user?.role?.code || "").toLowerCase().trim();
  const isVendorRole = ["pemohon", "vendor", "kontraktor", "contractor"].includes(userRole);
  const canViewPermitDashboard = auth.hasPermission("dashboard.permits.view");
  const canCreatePermit = auth.hasAnyPermission(["permits.request.create", "permits.request.view"]);
  const canReviewPermits =
    userRole === "admin" ||
    auth.hasAnyPermission([
      "review.pic.view",
      "review.pic.approve",
      "review.hse.view",
      "review.hse.approve",
      "review.ga_dept.view",
      "review.ga_dept.approve",
      "review.ga_div.view",
      "review.ga_div.approve",
    ]);
  const canViewButuhPersetujuan = canViewPermitDashboard && canReviewPermits;
  const canViewMonitoring = auth.hasAnyPermission(MONITORING_DASHBOARD_PERMISSIONS);
  const canInspect = auth.hasPermission("monitoring.inspections.create");

  useEffect(() => {
    const onAuthUpdate = () => setAuthSyncTick((t) => t + 1);
    window.addEventListener("auth:user-updated", onAuthUpdate);
    return () => window.removeEventListener("auth:user-updated", onAuthUpdate);
  }, []);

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
        const mapped = mapApiToPermitDetail(res.data);
        setDetailMode(mode);
        setSelectedPermit(mapped);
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
        ...req 
      } 
    });
  };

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

  const fetchDashboard = useCallback(async (silent = false) => {
    if (!silent && !initialLoading) {
      setChartLoading(true);
    }
    try {
      const res = await api.getContractorDashboard({ period: chartPeriod });
      if (res.success && res.data) {
        let data = res.data;
        // Fallback / Pengayaan jika monitoring belum ada
        if (canViewMonitoring && (!data.monitoring || data.monitoring.totalFacilities === 0)) {
          try {
            const hseRes = await api.getHseDashboard();
            if (hseRes.success && hseRes.data?.monitoring) {
              data.monitoring = hseRes.data.monitoring;
            }
          } catch {}
        }
        setDashboardData(data);
      }
    } catch (err: any) {
      console.warn("Could not fetch contractor dashboard:", err.message);
    } finally {
      setInitialLoading(false);
      setChartLoading(false);
    }
  }, [chartPeriod, canViewMonitoring, initialLoading]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  if (initialLoading) {
    return (
      <div className="flex-1 flex flex-col h-full bg-background">
        <Header title="Dashboard" />
        <div className="flex-1 flex flex-col items-center justify-center gap-6">
          <div className="relative flex items-center justify-center">
            <div className="absolute w-32 h-32 bg-primary/20 rounded-full animate-ping"></div>
            <img src="/logo.png" alt="Logo Widatra" className="relative w-28 h-auto object-contain animate-pulse z-10 drop-shadow-md" />
          </div>
          <p className="text-sm font-bold text-gray-500 animate-pulse tracking-wide">Memuat Data...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col h-full bg-background overflow-hidden">
      <Header title="Dashboard" />
      
      <main className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8 space-y-6">
        <div className="max-w-7xl mx-auto space-y-6">
          
          {/* Welcome & Alert Section */}
          <div className="flex flex-col lg:flex-row gap-4 justify-between items-start lg:items-center">
            <div>
              <h2 className="text-2xl font-bold text-gray-900">Selamat Datang, {userName}!</h2>
              <p className="text-sm text-gray-500 mt-1">Pantau status izin kerja operasional Anda hari ini.</p>
            </div>
            {canInspect && (
              <button
                type="button"
                onClick={() => setScannerModalOpen(true)}
                className="min-h-[42px] inline-flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 rounded-lg transition-colors text-xs sm:text-sm font-bold shadow-xs cursor-pointer active:scale-95"
                title="Buka Kamera Scan QR untuk Inspeksi Cepat"
              >
                <Camera size={16} /> Scan Kamera
              </button>
            )}
          </div>
{/* Alert K3 (Khusus Vendor / Pemohon) */}
{isVendorRole && canViewPermitDashboard && dashboardData.expiringSoonCount > 0 && (
  <div className="flex items-center gap-2 bg-rose-50 border border-rose-200 text-rose-600 p-3 rounded-md mb-4">
    <AlertTriangle size={20} />
    <span className="font-medium">Ada izin yang akan berakhir dalam 3 hari ke depan.</span>
    <button onClick={() => navigate(isVendorRole ? '/my-requests' : '/history', { state: { filterExpiringSoon: true } })} className="ml-auto text-rose-600 hover:underline font-semibold">
      Lihat Detail
    </button>
  </div>
)}

          {/* Section 1: Summary Cards - 2x2 Grid on Mobile, 4-Cols on Desktop */}
          {canViewPermitDashboard && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <MetricCard 
                title="Menunggu Approval" 
                value={dashboardData.pendingCount || 0} 
                icon={Clock} 
                color="warning"
              />
              <MetricCard 
                title="Aktif Hari Ini" 
                value={dashboardData.activeCount || 0} 
                icon={Activity} 
                color="info"
              />
              <MetricCard 
                title="Segera Berakhir (H-3)" 
                value={dashboardData.expiringSoonCount || 0} 
                icon={AlertTriangle} 
                color="error"
              />
              <MetricCard 
                title="Safe Man-Hours" 
                value={(dashboardData.safeManHours || 0).toLocaleString()} 
                icon={ShieldCheck} 
                color="success"
              />
            </div>
          )}

          {/* Section 2: MONITORING & INSPEKSI FASILITAS K3 */}
          <K3MonitoringSummarySection monitoring={dashboardData.monitoring} />

          {(canCreatePermit || canViewPermitDashboard) && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
              
              {/* Kiri: Quick Actions & Pekerjaan Aktif */}
              {(canCreatePermit || canViewButuhPersetujuan || canViewPermitDashboard) && (
                <div className={cn("space-y-6 flex flex-col", canViewPermitDashboard ? "lg:col-span-2" : "lg:col-span-3")}>
              
              {/* Section 2: Quick Actions (Khusus Role Pemohon / Pembuat Permit) */}
              {canCreatePermit && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <button 
                    onClick={() => navigate('/create-request')}
                    className="group bg-slate-900 hover:bg-slate-800 text-white p-4 sm:p-5 rounded-xl shadow-xs transition-all flex items-center justify-between text-left cursor-pointer border border-slate-800 active:scale-[0.99]"
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="w-11 h-11 rounded-xl bg-white/10 flex items-center justify-center text-white shrink-0 group-hover:scale-105 transition-transform">
                        <PlusCircle size={22} />
                      </div>
                      <div>
                        <h3 className="font-bold text-sm sm:text-base text-white">Buat Izin Kerja</h3>
                        <p className="text-slate-400 text-xs mt-0.5">Ajukan Work Permit keselamatan baru</p>
                      </div>
                    </div>
                    <ArrowRight size={18} className="text-slate-400 group-hover:text-white group-hover:translate-x-1 transition-all shrink-0" />
                  </button>

                  <button 
                    onClick={() => navigate(isVendorRole ? '/my-requests' : '/history')}
                    className="group bg-white border border-gray-200 text-gray-800 p-4 sm:p-5 rounded-xl shadow-xs hover:border-gray-300 hover:bg-gray-50/70 transition-all flex items-center justify-between text-left cursor-pointer active:scale-[0.99]"
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200/60 flex items-center justify-center text-amber-700 shrink-0 group-hover:scale-105 transition-transform">
                        <CalendarPlus size={22} />
                      </div>
                      <div>
                        <h3 className="font-bold text-sm sm:text-base text-gray-900">Perpanjang Izin</h3>
                        <p className="text-gray-500 text-xs mt-0.5">Cek izin aktif & ajukan perpanjangan</p>
                      </div>
                    </div>
                    <ArrowRight size={18} className="text-gray-400 group-hover:text-gray-700 group-hover:translate-x-1 transition-all shrink-0" />
                  </button>
                </div>
              )}

              {/* Section 3: Pending Approval Table (Reviewer roles e.g. PIC Widatra) */}
              {canViewButuhPersetujuan && (
                <div className="bg-white rounded-xl shadow-xs border border-gray-200 overflow-hidden flex flex-col">
                  <div className="p-4 md:p-5 border-b border-warning-container bg-warning-container/10 flex justify-between items-center">
                    <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                      <FileCheck size={18} className="text-warning" />
                      Butuh Persetujuan
                    </h3>
                  </div>
                  <div className="p-0 overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-gray-50 border-b border-gray-100">
                        <tr>
                          <th className="px-4 py-3 font-semibold text-gray-600">ID & Pekerjaan</th>
                          <th className="px-4 py-3 font-semibold text-gray-600">Vendor</th>
                          <th className="px-4 py-3 font-semibold text-gray-600">Mulai</th>
                          <th className="px-4 py-3 font-semibold text-gray-600 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {dashboardData.pendingReview && dashboardData.pendingReview.length > 0 ? (
                          dashboardData.pendingReview.map((req: any) => (
                            <tr key={req.id} className="hover:bg-gray-50/50">
                              <td className="px-4 py-3">
                                <div className="font-bold text-gray-900">{req.id}</div>
                                <div className="text-gray-500 mt-0.5">{req.jenis}</div>
                              </td>
                              <td className="px-4 py-3 text-gray-700">{req.kontraktor}</td>
                              <td className="px-4 py-3 text-gray-700 whitespace-nowrap">{formatDateDDMMYY(req.mulai)}</td>
                              <td className="px-4 py-3 text-right">
                                <button
                                  type="button"
                                  disabled={loadingPermitId === req.id}
                                  onClick={() => handleOpenPermit(req, 'review')}
                                  className="inline-flex items-center gap-1 bg-primary text-on-primary px-3 py-1.5 rounded-lg text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap disabled:opacity-60"
                                >
                                  {loadingPermitId === req.id ? (
                                    <>
                                      <Loader2 size={14} className="animate-spin" /> Memuat...
                                    </>
                                  ) : (
                                    <>
                                      Review <ChevronRight size={14} />
                                    </>
                                  )}
                                </button>
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={4} className="px-4 py-8 text-center text-gray-500">
                              <CheckCircle2 size={28} className="mx-auto mb-1 text-emerald-500 opacity-60" />
                              <p className="text-xs font-semibold text-gray-700">Tidak ada antrean pending</p>
                              <p className="text-[11px] text-gray-400">Seluruh dokumen telah diperiksa.</p>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Section 4: Today's Active Permits Mini-table */}
              {canViewPermitDashboard && (
                <div className="bg-white rounded-xl shadow-xs border border-gray-200 overflow-hidden flex flex-col flex-1">
                <div className="p-4 md:p-5 border-b border-gray-100 flex justify-between items-center bg-gray-50/50 shrink-0">
                  <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                    <CheckCircle2 size={18} className="text-success" />
                    Pekerjaan Aktif Hari Ini
                  </h3>
                  <button onClick={() => navigate(isVendorRole ? '/my-requests' : '/history')} className="text-xs font-semibold text-primary hover:underline flex items-center gap-1 cursor-pointer">
                    Lihat Semua <ArrowRight size={14} />
                  </button>
                </div>
                <div className="p-0 flex-1 flex flex-col">
                  {dashboardData.activeToday && dashboardData.activeToday.length > 0 ? (
                    <ul className="divide-y divide-gray-100">
                      {dashboardData.activeToday.map((job: any) => (
                        <li key={job.id} className="p-4 hover:bg-gray-50/50 transition-colors flex justify-between items-center">
                          <div>
                            <p className="text-sm font-bold text-gray-900">{job.id}</p>
                            <p className="text-xs text-gray-500 mt-1">{job.jobName} • {job.location}</p>
                          </div>
                          <div className="text-right">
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
                    <div className="p-8 text-center text-gray-500 flex-1 flex flex-col items-center justify-center min-h-[200px]">
                      <FileText size={32} className="mx-auto mb-2 opacity-20" />
                      <p className="text-sm font-medium text-gray-800">Tidak ada pekerjaan aktif hari ini.</p>
                      <p className="text-xs text-gray-400 mt-0.5">Izin kerja yang telah disetujui akan muncul saat tanggal kerja tiba.</p>
                    </div>
                  )}
                </div>
              </div>
              )}
                </div>
              )}

            {/* Kanan: Grafik Aktivitas */}
            {canViewPermitDashboard && (
              <div className="bg-white rounded-xl shadow-xs border border-gray-200 overflow-hidden flex flex-col h-full">
              <div className="p-4 md:p-5 border-b border-gray-100 bg-gray-50/50 space-y-3 shrink-0">
                <div>
                  <h3 className="text-base font-bold text-gray-900">Aktivitas Pengajuan Izin</h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {PERMIT_CHART_SUBTITLES[chartPeriod]}
                  </p>
                </div>
                <div className="inline-flex items-center bg-gray-100 p-1 rounded-lg">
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
              
              <div className={cn("p-4 md:p-5 flex-1 min-h-[250px] w-full flex items-center transition-opacity duration-200", chartLoading && "opacity-50")}>
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={dashboardData.chartData || []} margin={{ top: 4, right: 4, bottom: 0, left: -25 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f3f4f6" />
                    <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fill: '#9ca3af', fontSize: 11}} dy={10} />
                    <YAxis axisLine={false} tickLine={false} tick={{fill: '#9ca3af', fontSize: 11}} allowDecimals={false} />
                    <Tooltip 
                      cursor={{fill: '#f3f4f6'}}
                      contentStyle={{ borderRadius: '8px', border: '1px solid #e5e7eb', fontSize: '12px' }}
                    />
                    <Legend 
                      verticalAlign="top" 
                      align="right" 
                      iconType="circle" 
                      wrapperStyle={{ fontSize: '11px', paddingBottom: '12px' }} 
                    />
                    <Bar dataKey="pengajuan" name="Total Pengajuan" fill="#cbd5e1" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="disetujui" name="Disetujui" fill="#2563eb" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="ditolak" name="Ditolak" fill="#ef4444" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            )}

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

      <DashboardCameraModals
        scannerOpen={scannerModalOpen}
        onCloseScanner={() => setScannerModalOpen(false)}
        onInspectModalOpenChange={setCameraInspectModalOpen}
        onInspectionSuccess={() => fetchDashboard(true)}
      />

      <FloatingCameraScanButton
        visible={canInspect && !scannerModalOpen && !cameraInspectModalOpen && !selectedPermit}
        onClick={() => setScannerModalOpen(true)}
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
    <div className="bg-white p-3.5 sm:p-5 rounded-xl shadow-xs border border-gray-200 flex items-center gap-3 sm:gap-4 hover:-translate-y-0.5 transition-transform duration-200">
      <div className={cn("p-2.5 sm:p-4 rounded-xl shrink-0", colorMap[color] || "bg-gray-100 text-gray-600")}>
        <Icon className="w-5 h-5 sm:w-6 sm:h-6" />
      </div>
      <div className="min-w-0">
        <p className="text-[11px] sm:text-xs font-semibold text-gray-500 mb-0.5 sm:mb-1 truncate">{title}</p>
        <p className="text-xl sm:text-2xl font-black text-gray-900 leading-none">{value}</p>
      </div>
    </div>
  );
}


