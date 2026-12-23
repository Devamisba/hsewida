import { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { Header } from "@/components/Header";
import { 
  Clock, 
  ShieldAlert, 
  Users, 
  CheckCircle2, 
  ChevronRight, 
  FileCheck, 
  ScanLine, 
  AlertTriangle,
  ShieldCheck,
  ClipboardCheck,
  MapPin,
  Flame,
  Droplet,
  Cross,
  DoorOpen,
  ArrowRight,
  Layers,
  Loader2,
  Camera
} from "lucide-react";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend } from "recharts";
import { cn, formatDateDDMMYY } from "@/lib/utils";
import { api } from "@/services/api";
import { auth } from "@/lib/auth";
import { WorkPermitDetailModal, mapApiToPermitDetail } from "@/components/WorkPermitDetailModal";
import { showSystemAlert } from "@/components/SystemAlertModal";
import { getFacilityCategoryTheme } from "@/utils/facilityCategoryTheme";
import { K3MonitoringSummarySection, MONITORING_DASHBOARD_PERMISSIONS } from "@/components/K3MonitoringSummarySection";
import { DashboardCameraModals, FloatingCameraScanButton } from "@/components/QuickCameraInspectionWidget";

const MirrorIcon = ({ size = 14, className = "" }: { size?: number; className?: string }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <circle cx="12" cy="10" r="7" />
    <path d="M9 7.5a4 4 0 0 1 4-1.5" />
    <path d="M12 17v4" />
    <path d="M8 21h8" />
  </svg>
);

export default function DashboardHSEPage() {
  const [, setAuthSyncTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selectedPermit, setSelectedPermit] = useState<any | null>(null);
  const [detailMode, setDetailMode] = useState<'view' | 'review'>('view');
  const [loadingPermitId, setLoadingPermitId] = useState<string | number | null>(null);
  const [extensionWindowDays, setExtensionWindowDays] = useState(3);
  const [scannerModalOpen, setScannerModalOpen] = useState(false);
  const [cameraInspectModalOpen, setCameraInspectModalOpen] = useState(false);
  const [dashboardData, setDashboardData] = useState<any>({
    pendingReviewCount: 0,
    pendingReview: [],
    activeTotal: 0,
    activeHighRiskCount: 0,
    activeHighRisk: [],
    activeVendorsCount: 0,
    pieData: [],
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
  const navigate = useNavigate();

  useEffect(() => {
    api.getSettings().then(sRes => {
      if (sRes?.success && sRes.data?.map?.extension_window_days) {
        setExtensionWindowDays(Number(sRes.data.map.extension_window_days) || 3);
      }
    }).catch(() => {});
  }, []);

  const handleOpenPermit = async (job: any, mode: 'view' | 'review' = 'view') => {
    const permitIdentifier = job.permit_id || job.raw_id || job.id;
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

  const fetchDashboard = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.getHseDashboard();
      let data = res.success && res.data ? res.data : {};

      // Fallback / Pengayaan jika monitoring object kosong
      if (!data.monitoring || data.monitoring.totalFacilities === 0) {
        try {
          const inspRes = await api.getAllInspections();
          if (inspRes.success && inspRes.data) {
            const s = inspRes.data.summary || {};
            const cat = inspRes.data.category_counts || {};
            data.monitoring = {
              ...data.monitoring,
              totalFacilities: s.total_facilities || s.total || data.monitoring?.totalFacilities || 0,
              aparCount: cat.apar || data.monitoring?.aparCount || 0,
              hydrantCount: cat.hydrant || data.monitoring?.hydrantCount || 0,
              p3kCount: cat.p3k || cat.kotak_p3k || data.monitoring?.p3kCount || 0,
              emergencyDoorCount: cat.emergency_door || data.monitoring?.emergencyDoorCount || 0,
              safetyMirrorCount: cat.safety_mirror || data.monitoring?.safetyMirrorCount || 0,
              assemblyPointCount: cat.assembly_point || data.monitoring?.assemblyPointCount || 0,
              otherCount: (cat.emergency_door || 0) + (cat.safety_mirror || 0) + (cat.assembly_point || 0),
              checkedThisMonth: s.checked_this_month ?? s.checked ?? data.monitoring?.checkedThisMonth ?? 0,
              uncheckedThisMonth: s.unchecked_this_month ?? s.unchecked ?? data.monitoring?.uncheckedThisMonth ?? 0,
              inspectionPercentage: s.percentage_this_month ?? data.monitoring?.inspectionPercentage ?? 0,
              daysLeftInMonth: s.days_left_in_month ?? data.monitoring?.daysLeftInMonth ?? 0,
              expiredCount: data.monitoring?.expiredCount || 0,
              refillQueueCount: data.monitoring?.refillQueueCount || 0,
              findingsCount: s.findings || data.monitoring?.findingsCount || 0,
            };
          }
        } catch {
          // Keep default structure
        }
      }

      setDashboardData(data);
    } catch (err: any) {
      console.warn("Could not fetch HSE dashboard:", err.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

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
        <Header title="HSE Dashboard" />
        <div className="flex-1 flex flex-col items-center justify-center gap-6">
          <div className="relative flex items-center justify-center">
            <div className="absolute w-32 h-32 bg-success/20 rounded-full animate-ping"></div>
            <img src="/logo.png" alt="Logo Widatra" className="relative w-28 h-auto object-contain animate-pulse z-10 drop-shadow-md" />
          </div>
          <p className="text-sm font-bold text-gray-500 animate-pulse tracking-wide">Memuat Data Portal HSE...</p>
        </div>
      </div>
    );
  }

  const monitoring = dashboardData.monitoring || {};
  const canViewMonitoring = auth.hasAnyPermission(MONITORING_DASHBOARD_PERMISSIONS);
  const canViewMonitoringPage = auth.hasAnyPermission([
    "monitoring.facilities.view",
    "monitoring.facilities.create",
    "monitoring.facilities.edit",
    "monitoring.facilities.delete",
    "monitoring.facilities.manage",
    "monitoring.capa.view",
    "monitoring.capa.create",
    "monitoring.capa.approve",
    "monitoring.capa.manage",
  ]);
  const canViewInspections = auth.hasAnyPermission([
    "monitoring.inspections.view",
    "monitoring.inspections.create",
    "monitoring.inspections.approve",
    "monitoring.inspections.manage",
  ]);
  const canViewGis = auth.hasAnyPermission(["monitoring.gis.view", "monitoring.gis.edit", "monitoring.gis.manage"]);
  const canInspect = auth.hasPermission("monitoring.inspections.create");
  const canViewPermitDashboard = auth.hasPermission("dashboard.permits.view");
  const canViewReview = auth.hasAnyPermission([
    "review.pic.view",
    "review.pic.approve",
    "review.hse.view",
    "review.hse.approve",
    "review.ga_dept.view",
    "review.ga_dept.approve",
    "review.ga_div.view",
    "review.ga_div.approve",
    "review.close.manage",
  ]);
  const canViewPatrolFocus = auth.hasPermission("dashboard.monitoring.view") && canViewReview;
  const canViewButuhPersetujuan = canViewPermitDashboard && canViewReview;
  const hasLeftPermitColumn = canViewButuhPersetujuan || canViewPatrolFocus;
  const hasRightPermitChart = canViewPermitDashboard;

  return (
    <div className="flex-1 flex flex-col h-full bg-background overflow-hidden">
      <Header title="HSE Dashboard" />
      
      <main className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8 space-y-6">
        <div className="max-w-7xl mx-auto space-y-6">
          
          {/* Header Action Bar */}
          <div className="flex flex-col xl:flex-row gap-4 justify-between items-start xl:items-center">
            <div>
              <h2 className="text-2xl font-bold text-gray-900">Portal Keselamatan Kerja (HSE)</h2>
              <p className="text-sm text-gray-500 mt-1">
                {canViewPermitDashboard
                  ? "Pantau kepatuhan izin kerja, JSA, dan kesiapan fasilitas keselamatan kerja hari ini."
                  : "Pantau kesiapan fasilitas keselamatan kerja, inspeksi lapangan, dan pelaporan K3 hari ini."}
              </p>
            </div>
            
            <div className="flex flex-wrap gap-2 w-full xl:w-auto xl:shrink-0">
              {canViewReview && (
                <button 
                  onClick={() => navigate('/review')}
                  className="flex-1 sm:flex-none whitespace-nowrap flex items-center justify-center gap-2 bg-success-container/30 text-success border border-success/30 px-3.5 py-2 rounded-lg hover:bg-success-container/50 transition-colors text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  <ScanLine size={16} /> Antrean Review Izin
                </button>
              )}
              {canViewMonitoringPage && (
                <button 
                  onClick={() => navigate('/monitoring')}
                  className="flex-1 sm:flex-none whitespace-nowrap flex items-center justify-center gap-2 bg-blue-50 text-blue-700 border border-blue-200 px-3.5 py-2 rounded-lg hover:bg-blue-100 transition-colors text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  <ShieldCheck size={16} /> Monitoring K3
                </button>
              )}
              {canViewInspections && (
                <button 
                  onClick={() => navigate('/inspeksi')}
                  className="flex-1 sm:flex-none whitespace-nowrap flex items-center justify-center gap-2 bg-amber-50 text-amber-700 border border-amber-200 px-3.5 py-2 rounded-lg hover:bg-amber-100 transition-colors text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  <ClipboardCheck size={16} /> Inspeksi Lapangan
                </button>
              )}
              {canInspect && (
                <button
                  type="button"
                  onClick={() => setScannerModalOpen(true)}
                  className="flex-1 sm:flex-none whitespace-nowrap min-h-[40px] flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 rounded-lg transition-colors text-xs sm:text-sm font-bold shadow-xs cursor-pointer active:scale-95"
                  title="Buka Kamera Scan QR untuk Inspeksi Cepat"
                >
                  <Camera size={16} /> Scan Kamera
                </button>
              )}
            </div>
          </div>

          {/* Section 1: Work Permit Metrics - 4 Cards (Khusus role berizin Ringkasan Izin Kerja) */}
          {canViewPermitDashboard && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <MetricCard 
              title="Menunggu Approval" 
              value={dashboardData.pendingReviewCount || 0} 
              icon={Clock} 
              color="warning"
            />
            <MetricCard 
              title="Pekerjaan Aktif (Total)" 
              value={dashboardData.activeTotal || 0} 
              icon={CheckCircle2} 
              color="success"
            />
            <MetricCard 
              title="Aktif (Risiko Tinggi)" 
              value={dashboardData.activeHighRiskCount || 0} 
              icon={ShieldAlert} 
              color="error" 
            />
            <MetricCard 
              title="Vendor Aktif" 
              value={dashboardData.activeVendorsCount || 0} 
              icon={Users} 
              color="info"
            />
            </div>
          )}

          {/* Section 2: MONITORING & INSPEKSI FASILITAS K3 */}
          <K3MonitoringSummarySection monitoring={monitoring} />

          {/* Section 3: Tables & Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            
            {hasLeftPermitColumn && (
              <div className={cn("space-y-6", hasRightPermitChart || canViewMonitoring ? "lg:col-span-2" : "lg:col-span-3")}>
                {/* Table: Butuh Persetujuan Segera */}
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
                            <td className="px-4 py-3 text-gray-700">{formatDateDDMMYY(req.mulai)}</td>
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

                {/* Table: Pekerjaan Risiko Tinggi Aktif Hari Ini (HSE Patrol Focus) */}
                {canViewPatrolFocus && (
                  <div className="bg-white rounded-xl shadow-xs border border-gray-200 overflow-hidden flex flex-col">
                <div className="p-4 md:p-5 border-b border-error-container bg-error-container/10 flex justify-between items-center">
                  <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                    <AlertTriangle size={18} className="text-error" />
                    Fokus Patroli: Risiko Tinggi Hari Ini
                  </h3>
                </div>
                <div className="p-0">
                  {dashboardData.activeHighRisk && dashboardData.activeHighRisk.length > 0 ? (
                    <ul className="divide-y divide-gray-100">
                      {dashboardData.activeHighRisk.map((job: any) => (
                        <li key={job.id} className="p-4 hover:bg-gray-50/50 transition-colors flex justify-between items-center gap-4">
                          <div>
                            <p className="text-sm font-bold text-gray-900">{job.id} • {job.jenis}</p>
                            <p className="text-xs text-gray-500 mt-1">Lokasi: {job.lokasi}</p>
                          </div>
                          <div className="text-right flex flex-col sm:flex-row items-end sm:items-center gap-2 shrink-0">
                            <div className="flex gap-1 flex-wrap justify-end">
                              {job.permitTypes && job.permitTypes.map((pt: string) => (
                                <span key={pt} className="inline-flex w-max items-center justify-center bg-rose-50 text-rose-700 border border-rose-200 px-3 py-0.5 rounded-full text-xs font-bold">{pt}</span>
                              ))}
                            </div>
                            <button 
                              type="button"
                              disabled={loadingPermitId === job.id}
                              onClick={() => handleOpenPermit(job)}
                              className="text-xs font-semibold text-primary hover:text-primary/80 bg-primary-container/20 hover:bg-primary-container/30 px-3 py-1.5 rounded-lg cursor-pointer transition-colors inline-flex items-center gap-1.5 disabled:opacity-60 shrink-0"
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
                    <div className="p-8 text-center text-gray-500">
                      <ShieldAlert size={32} className="mx-auto mb-2 text-emerald-500 opacity-60" />
                      <p className="text-sm font-medium text-gray-800">Tidak ada pekerjaan risiko tinggi aktif</p>
                      <p className="text-xs text-gray-400 mt-0.5">Seluruh pekerjaan saat ini berada pada klasifikasi aman / risiko umum.</p>
                    </div>
                  )}
                  </div>
                  </div>
                )}
              </div>
            )}

            {/* Kanan (atau Full-Width jika hanya Monitoring Fasilitas K3): Grafik Profil Risiko & Fasilitas Widget */}
            {(hasRightPermitChart || (canViewMonitoring && dashboardData.monitoring)) && (
              <div className={cn("space-y-6", !hasLeftPermitColumn && "lg:col-span-3")}>
                {/* Card 1: Grafik Profil Risiko */}
                {hasRightPermitChart && (
                  <div className="bg-white p-5 rounded-xl shadow-xs border border-gray-200 flex flex-col">
                <div className="mb-4">
                  <h3 className="text-base font-bold text-gray-900">Profil Risiko Izin Aktif</h3>
                  <p className="text-xs text-gray-500 mt-1">Distribusi izin berdasarkan klasifikasi bahaya</p>
                </div>
                
                <div className="min-h-[220px] w-full flex items-center justify-center">
                  {dashboardData.pieData && dashboardData.pieData.length > 0 ? (
                    <ResponsiveContainer width="100%" height={220}>
                      <PieChart>
                        <Pie
                          data={dashboardData.pieData}
                          cx="50%"
                          cy="50%"
                          innerRadius={55}
                          outerRadius={75}
                          paddingAngle={5}
                          dataKey="value"
                        >
                          {dashboardData.pieData.map((entry: any, index: number) => (
                            <Cell key={`cell-${index}`} fill={entry.color || '#3b82f6'} />
                          ))}
                        </Pie>
                        <Tooltip 
                          contentStyle={{ borderRadius: '8px', border: '1px solid #e5e7eb', fontSize: '12px' }}
                        />
                        <Legend verticalAlign="bottom" height={36} iconType="circle" wrapperStyle={{fontSize: '12px'}} />
                      </PieChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="text-center py-8 px-4 text-gray-400">
                      <ShieldCheck size={32} className="mx-auto mb-2 text-slate-300" />
                      <p className="text-xs font-semibold text-gray-600">Tidak ada izin kerja aktif hari ini</p>
                      <p className="text-[11px] text-gray-400 mt-0.5">Grafik terisi otomatis saat ada izin kerja aktif.</p>
                    </div>
                  )}
                </div>
              </div>
              )}

              {/* Card 2: 6 Kategori Fasilitas K3 Quick Overview */}
              {canViewMonitoring && dashboardData.monitoring && (
                <div className="bg-white p-5 rounded-xl shadow-xs border border-gray-200 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                      <Layers size={16} className="text-blue-600" />
                      Kategori Fasilitas K3
                    </h3>
                    <span className="text-xs font-semibold text-gray-400">6 Kategori</span>
                  </div>

                  <div className={cn("grid gap-2 text-xs", !hasLeftPermitColumn ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-6" : "grid-cols-2")}>
                    {[
                      { key: "apar", count: monitoring.aparCount || 0, Icon: Flame },
                      { key: "hydrant", count: monitoring.hydrantCount || 0, Icon: Droplet },
                      { key: "emergency_door", count: monitoring.emergencyDoorCount || 0, Icon: DoorOpen },
                      { key: "p3k", count: monitoring.p3kCount || 0, Icon: Cross },
                      { key: "safety_mirror", count: monitoring.safetyMirrorCount || 0, Icon: MirrorIcon },
                      { key: "assembly_point", count: monitoring.assemblyPointCount || 0, Icon: MapPin },
                    ].map(({ key, count, Icon }) => {
                      const theme = getFacilityCategoryTheme(key)!;
                      const categoryTarget = canViewMonitoringPage
                        ? `/monitoring?tab=${theme.tabId}`
                        : canViewInspections
                        ? "/inspeksi"
                        : null;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => categoryTarget && navigate(categoryTarget)}
                          className={cn(
                            "p-2.5 rounded-lg border flex items-center justify-between gap-1.5 transition-all group text-left min-w-0",
                            categoryTarget ? "cursor-pointer" : "cursor-default",
                            theme.tileClass
                          )}
                          title={`${theme.label}: ${count} Unit`}
                        >
                          <span className={cn("font-semibold flex items-center gap-1.5 min-w-0", theme.tileLabelClass)}>
                            <Icon size={13} className={cn(theme.iconClass, "shrink-0 group-hover:scale-110 transition-transform")} />
                            <span className="truncate">{theme.label}</span>
                          </span>
                          <span className={cn("font-bold shrink-0", theme.tileCountClass)}>{count}</span>
                        </button>
                      );
                    })}
                  </div>

                  {(canViewGis || canViewMonitoringPage) && (
                    <div className={cn("pt-2 border-t border-gray-100 flex gap-2", !hasLeftPermitColumn ? "flex-col sm:flex-row" : "flex-col")}>
                      {canViewGis && (
                        <button 
                          onClick={() => navigate('/gis-map')}
                          className="w-full flex items-center justify-between p-2.5 rounded-lg bg-blue-50/60 hover:bg-blue-100/70 text-blue-700 font-semibold text-xs transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-1.5">
                            <MapPin size={14} /> Peta GIS Geofence (500m)
                          </span>
                          <ArrowRight size={14} />
                        </button>
                      )}
                      {canViewMonitoringPage && (
                        <button 
                          onClick={() => navigate('/monitoring')}
                          className="w-full flex items-center justify-between p-2.5 rounded-lg bg-gray-50 hover:bg-gray-100 text-gray-700 font-semibold text-xs transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-1.5">
                            <Flame size={14} className="text-red-600" /> Antrean Refill APAR
                          </span>
                          <ArrowRight size={14} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
              </div>
            )}

          </div>
        </div>
      </main>

      {/* Modal Detail & Review Izin Kerja */}
      <WorkPermitDetailModal
        permit={selectedPermit}
        onClose={() => setSelectedPermit(null)}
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
