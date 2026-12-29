import { useNavigate } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Cross,
  DoorOpen,
  Droplet,
  Flame,
  Layers,
  MapPin,
  ShieldAlert,
} from "lucide-react";
import { auth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { getFacilityCategoryTheme } from "@/utils/facilityCategoryTheme";

const MirrorIcon = ({ size = 12, className = "" }: { size?: number; className?: string }) => (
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

export const MONITORING_DASHBOARD_PERMISSIONS = [
  "monitoring.facilities.view",
  "monitoring.facilities.create",
  "monitoring.facilities.edit",
  "monitoring.facilities.delete",
  "monitoring.facilities.manage",
  "monitoring.inspections.view",
  "monitoring.inspections.create",
  "monitoring.inspections.approve",
  "monitoring.inspections.manage",
  "monitoring.capa.view",
  "monitoring.capa.create",
  "monitoring.capa.approve",
  "monitoring.capa.manage",
  "monitoring.gis.view",
  "monitoring.gis.edit",
  "monitoring.gis.manage",
];

interface K3MonitoringSummarySectionProps {
  monitoring?: any;
}

export function K3MonitoringSummarySection({ monitoring }: K3MonitoringSummarySectionProps) {
  const navigate = useNavigate();

  const canViewSummary = auth.hasAnyPermission(MONITORING_DASHBOARD_PERMISSIONS);
  if (!canViewSummary || !monitoring) return null;

  const canViewFacilities = auth.hasAnyPermission([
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

  const data = monitoring || {};
  const facilitiesTarget = canViewFacilities ? "/monitoring" : canViewInspections ? "/inspeksi" : null;
  const inspectionsTarget = canViewInspections ? "/inspeksi" : facilitiesTarget;

  const facilityBreakdown = [
    { key: "apar", label: "APAR", count: Number(data.aparCount || 0), Icon: Flame },
    { key: "hydrant", label: "Hydrant", count: Number(data.hydrantCount || 0), Icon: Droplet },
    { key: "p3k", label: "P3K", count: Number(data.p3kCount || 0), Icon: Cross },
    { key: "safety_mirror", label: "Mirror", count: Number(data.safetyMirrorCount || 0), Icon: MirrorIcon },
    { key: "emergency_door", label: "Pintu Darurat", count: Number(data.emergencyDoorCount || 0), Icon: DoorOpen },
    { key: "assembly_point", label: "Assembly Pt", count: Number(data.assemblyPointCount || 0), Icon: MapPin },
  ];

  const expiredCount = Number(data.expiredCount || 0);
  const refillQueueCount = Number(data.refillQueueCount || 0);
  const findingsCount = Number(data.findingsCount || 0);
  const attentionTotal =
    data.attentionCount !== undefined && data.attentionCount !== null
      ? Number(data.attentionCount)
      : expiredCount + refillQueueCount + findingsCount;
  const hasAttention = attentionTotal > 0;

  return (
    <div className="bg-white rounded-xl shadow-xs border border-gray-200 p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 pb-3 border-b border-gray-100">
        <div className="flex items-center gap-2.5">
          <div className="p-2 bg-blue-50 text-blue-600 rounded-lg shrink-0">
            <Activity size={20} />
          </div>
          <div>
            <h3 className="text-base font-bold text-gray-900">Kesiapan Fasilitas & Kepatuhan Inspeksi K3</h3>
            <p className="text-xs text-gray-500">Pemantauan 6 fasilitas keselamatan dan progress checklist lapangan bulan ini</p>
          </div>
        </div>
        {(canViewGis || facilitiesTarget) && (
          <div className="flex items-center gap-2 flex-wrap">
            {canViewGis && (
              <button
                type="button"
                onClick={() => navigate("/gis-map")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-gray-100 hover:bg-gray-200 text-gray-700 transition-colors cursor-pointer"
              >
                <MapPin size={14} className="text-blue-600" />
                Peta GIS
              </button>
            )}
            {facilitiesTarget && (
              <button
                type="button"
                onClick={() => navigate(facilitiesTarget)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary/10 hover:bg-primary/20 text-primary transition-colors cursor-pointer"
              >
                {canViewFacilities ? "Kelola Fasilitas" : "Lihat Inspeksi"}
                <ArrowRight size={14} />
              </button>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Total Fasilitas (6 Kategori Lengkap) */}
        <div
          onClick={() => facilitiesTarget && navigate(facilitiesTarget)}
          className={`p-4 rounded-xl bg-gradient-to-br from-blue-50/60 to-indigo-50/40 border border-blue-100 transition-all group ${
            facilitiesTarget ? "hover:border-blue-200 cursor-pointer" : ""
          }`}
        >
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-semibold text-blue-800">Total Fasilitas K3</span>
            <Layers size={18} className="text-blue-600 group-hover:scale-110 transition-transform" />
          </div>
          <div className="text-2xl font-black text-gray-900">
            {(data.totalFacilities || 0).toLocaleString()} <span className="text-xs font-normal text-gray-500">Unit</span>
          </div>
          <div className="grid grid-cols-2 gap-x-2.5 gap-y-1 mt-2.5 text-[11px] font-semibold text-gray-700">
            {facilityBreakdown.map(({ key, label, count, Icon }) => {
              const theme = getFacilityCategoryTheme(key);
              return (
                <div
                  key={key}
                  className="flex items-center justify-between gap-1 bg-white/75 border border-blue-100/80 rounded-md px-2 py-0.5 min-w-0"
                  title={`${theme?.label || label}: ${count} Unit`}
                >
                  <span className="inline-flex items-center gap-1 truncate text-gray-600">
                    <Icon size={12} className={cn("shrink-0", theme?.iconClass)} />
                    <span className="truncate">{label}</span>
                  </span>
                  <span className="font-bold text-gray-900 shrink-0">{count}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Card 2: Kepatuhan Inspeksi Bulan Ini */}
        <div
          onClick={() => inspectionsTarget && navigate(inspectionsTarget)}
          className={`p-4 rounded-xl bg-gradient-to-br from-emerald-50/60 to-teal-50/40 border border-emerald-100 transition-all group ${
            inspectionsTarget ? "hover:border-emerald-200 cursor-pointer" : ""
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-emerald-800">Inspeksi Bulan Ini</span>
            <ClipboardCheck size={18} className="text-emerald-600 group-hover:scale-110 transition-transform" />
          </div>
          <div className="flex items-baseline justify-between">
            <div className="text-2xl font-black text-gray-900">
              {data.checkedThisMonth || 0} <span className="text-xs font-normal text-gray-500">/ {data.totalFacilities || 0}</span>
            </div>
            <span className="text-xs font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
              {data.inspectionPercentage || 0}%
            </span>
          </div>
          <div className="w-full bg-emerald-200/50 h-1.5 rounded-full mt-2.5 overflow-hidden">
            <div
              className="bg-emerald-600 h-full rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, Math.max(0, data.inspectionPercentage || 0))}%` }}
            />
          </div>
          <p className="text-[11px] text-emerald-700 font-medium mt-1.5">
            Sisa {data.daysLeftInMonth || 0} hari kerja bulan ini
          </p>
        </div>

        {/* Card 3: Belum Diperiksa */}
        <div
          onClick={() => inspectionsTarget && navigate(inspectionsTarget)}
          className={`p-4 rounded-xl bg-gradient-to-br from-amber-50/60 to-orange-50/40 border border-amber-100 transition-all group ${
            inspectionsTarget ? "hover:border-amber-200 cursor-pointer" : ""
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-amber-800">Belum Dicek Bulan Ini</span>
            <Clock size={18} className="text-amber-600 group-hover:scale-110 transition-transform" />
          </div>
          <div className="text-2xl font-black text-gray-900">
            {data.uncheckedThisMonth || 0} <span className="text-xs font-normal text-gray-500">Unit</span>
          </div>
          <p className="text-[11px] text-amber-700 font-medium mt-2 flex items-center gap-1">
            <span>Perlu checklist fisik petugas</span>
            <ChevronRight size={12} />
          </p>
        </div>

        {/* Card 4: Perhatian, Refill & Temuan Aktif */}
        <div
          onClick={() => facilitiesTarget && navigate(facilitiesTarget)}
          className={cn(
            "p-4 rounded-xl border transition-all group",
            hasAttention
              ? "bg-gradient-to-br from-rose-50 to-amber-50/70 border-rose-300 ring-1 ring-rose-200/80 shadow-xs"
              : "bg-gradient-to-br from-emerald-50/60 to-teal-50/40 border-emerald-200",
            facilitiesTarget &&
              (hasAttention ? "hover:border-rose-400 cursor-pointer" : "hover:border-emerald-300 cursor-pointer")
          )}
        >
          <div className="flex items-center justify-between mb-2 gap-2">
            <span className={cn("text-xs font-semibold", hasAttention ? "text-rose-900" : "text-emerald-800")}>
              Perhatian &amp; Refill
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <span
                className={cn(
                  "text-[10px] font-bold px-2 py-0.5 rounded-full",
                  hasAttention ? "bg-rose-600 text-white" : "bg-emerald-100 text-emerald-700"
                )}
              >
                {hasAttention ? "Perlu Tindakan" : "Aman"}
              </span>
              {hasAttention ? (
                <ShieldAlert size={18} className="text-rose-600 group-hover:scale-110 transition-transform" />
              ) : (
                <CheckCircle2 size={18} className="text-emerald-600 group-hover:scale-110 transition-transform" />
              )}
            </div>
          </div>
          <div className={cn("text-2xl font-black", hasAttention ? "text-rose-700" : "text-gray-900")}>
            {attentionTotal.toLocaleString()}{" "}
            <span className="text-xs font-normal text-gray-500">Unit</span>
          </div>
          <p className={cn("text-[11px] font-semibold mt-2 truncate", hasAttention ? "text-rose-800" : "text-emerald-700")}>
            {expiredCount} kadaluarsa · {refillQueueCount} isi ulang · {findingsCount} temuan
          </p>
        </div>
      </div>
    </div>
  );
}
