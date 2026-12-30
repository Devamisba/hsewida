import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  History,
  KeyRound,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  User as UserIcon,
  X,
} from "lucide-react";
import { Header } from "@/components/Header";
import { api, ActivityLogItem } from "@/services/api";
import { auth } from "@/lib/auth";
import { cn, formatDateDDMMYY, getJakartaDateParts } from "@/lib/utils";
import {
  ACTIVITY_ACTION_OPTIONS,
  ACTIVITY_MODULE_OPTIONS,
  getActivityActionMeta,
  getActivityModuleMeta,
} from "@/utils/activityLogMeta";

function formatLogTimestamp(ts?: string | null): { date: string; time: string } {
  if (!ts) return { date: "-", time: "-" };
  const date = formatDateDDMMYY(ts);
  if (date === "-") return { date: ts, time: "" };
  const parsed = new Date(
    /Z|[+-]\d{2}:?\d{2}$/.test(ts.trim()) ? ts.trim() : `${ts.trim().replace(" ", "T")}+07:00`
  );
  if (isNaN(parsed.getTime())) return { date, time: "" };
  const jkt = getJakartaDateParts(parsed);
  return { date, time: `${jkt.hhmmDot} WIB` };
}

export default function ActivityLogsPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState<ActivityLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [moduleFilter, setModuleFilter] = useState("all");
  const [actionFilter, setActionFilter] = useState("all");
  const [userFilter, setUserFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);

  const [pagination, setPagination] = useState({
    current_page: 1,
    last_page: 1,
    per_page: 10,
    total: 0,
  });
  const [summary, setSummary] = useState<{
    total: number;
    today: number;
    module_counts: Record<string, number>;
  }>({
    total: 0,
    today: 0,
    module_counts: {},
  });
  const [actors, setActors] = useState<{ id: number; name: string }[]>([]);

  const canManageRbac =
    (auth.getRole() || "").toLowerCase() === "admin" || auth.hasPermission("rbac.roles.manage");

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 280);
    return () => clearTimeout(timer);
  }, [search]);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getActivityLogs({
        module: moduleFilter,
        action: actionFilter,
        user_id: userFilter,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        search: debouncedSearch || undefined,
        page,
        per_page: 10,
      });
      if (res?.success && res.data) {
        setItems(Array.isArray(res.data.items) ? res.data.items : []);
        if (res.data.pagination) setPagination(res.data.pagination);
        if (res.data.summary) setSummary(res.data.summary);
        if (Array.isArray(res.data.actors)) setActors(res.data.actors);
      }
    } catch (err) {
      console.warn("Failed to load activity logs:", err);
    } finally {
      setLoading(false);
    }
  }, [moduleFilter, actionFilter, userFilter, dateFrom, dateTo, debouncedSearch, page]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const hasActiveFilters =
    moduleFilter !== "all" ||
    actionFilter !== "all" ||
    userFilter !== "all" ||
    dateFrom !== "" ||
    dateTo !== "" ||
    search.trim() !== "";

  const handleReset = () => {
    setModuleFilter("all");
    setActionFilter("all");
    setUserFilter("all");
    setDateFrom("");
    setDateTo("");
    setSearch("");
    setDebouncedSearch("");
    setPage(1);
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50 overflow-hidden font-sans">
      <Header title="Log Aktivitas Sistem" />

      <main className="flex-1 overflow-y-auto p-4 md:p-6">
        <div className="max-w-7xl mx-auto space-y-5">
          {/* Header & Quick RBAC Shortcuts */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
                <History size={22} />
              </div>
              <div>
                <h1 className="text-lg md:text-xl font-bold text-slate-900 tracking-tight">
                  Log Aktivitas &amp; Jejak Audit Sistem
                </h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pantau siapa yang menyetujui, menolak izin, mengubah data fasilitas K3, hingga mengubah hak akses lengkap beserta jam WIB. Sistem menyimpan log 1 tahun terakhir secara otomatis.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {canManageRbac && (
                <button
                  type="button"
                  onClick={() => navigate("/master-data?tab=users_roles&sub=roles")}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-purple-200 bg-purple-50 hover:bg-purple-100 text-purple-800 text-xs font-bold transition cursor-pointer"
                >
                  <KeyRound size={14} />
                  <span>Kontrol Hak Akses</span>
                </button>
              )}
              <button
                type="button"
                onClick={loadLogs}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition cursor-pointer"
              >
                <RefreshCw size={14} className={cn(loading && "animate-spin text-primary")} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          {/* Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs">
              <div className="text-xs font-semibold text-slate-500 flex items-center justify-between">
                <span>Aktivitas Hari Ini</span>
                <Clock size={15} className="text-emerald-600" />
              </div>
              <div className="text-2xl font-black text-slate-900 mt-1">{summary.today || 0}</div>
              <div className="text-[11px] text-emerald-700 font-medium mt-0.5">Tercatat hari ini (WIB)</div>
            </div>

            <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs">
              <div className="text-xs font-semibold text-slate-500 flex items-center justify-between">
                <span>Total Jejak Audit</span>
                <History size={15} className="text-blue-600" />
              </div>
              <div className="text-2xl font-black text-slate-900 mt-1">{summary.total || 0}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">Seluruh rekaman sistem</div>
            </div>

            <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs">
              <div className="text-xs font-semibold text-slate-500 flex items-center justify-between">
                <span>Aktivitas Izin Kerja</span>
                <ShieldCheck size={15} className="text-indigo-600" />
              </div>
              <div className="text-2xl font-black text-slate-900 mt-1">
                {summary.module_counts?.work_permit || 0}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Pengajuan, approval, penolakan</div>
            </div>

            <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs">
              <div className="text-xs font-semibold text-slate-500 flex items-center justify-between">
                <span>Fasilitas, K3 &amp; Akses</span>
                <KeyRound size={15} className="text-purple-600" />
              </div>
              <div className="text-2xl font-black text-slate-900 mt-1">
                {(summary.module_counts?.facility || 0) +
                  (summary.module_counts?.inspection || 0) +
                  (summary.module_counts?.audit_report || 0) +
                  (summary.module_counts?.rbac || 0)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Alat K3, laporan, user &amp; RBAC</div>
            </div>
          </div>

          {/* Filter Card */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-3">
            {/* Module Quick Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              {ACTIVITY_MODULE_OPTIONS.map((opt) => {
                const isActive = moduleFilter === opt.value;
                const modCount =
                  opt.value === "all"
                    ? summary.total || 0
                    : summary.module_counts?.[opt.value] || 0;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setModuleFilter(opt.value);
                      setPage(1);
                    }}
                    className={cn(
                      "px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer",
                      isActive
                        ? "bg-slate-900 text-white border-slate-900"
                        : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                    )}
                  >
                    {opt.label} ({modCount})
                  </button>
                );
              })}
            </div>

            {/* Search & Detailed Dropdowns */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 pt-2 border-t border-slate-100 text-xs">
              <div className="relative sm:col-span-2 lg:col-span-4">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama pelaku, kode unit (A-01), nomor izin, atau ket..."
                  className="w-full pl-9 pr-8 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:outline-none focus:border-slate-500"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              <div className="lg:col-span-2">
                <select
                  value={actionFilter}
                  onChange={(e) => {
                    setActionFilter(e.target.value);
                    setPage(1);
                  }}
                  className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl font-semibold text-slate-700 focus:outline-none focus:border-slate-500"
                >
                  {ACTIVITY_ACTION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-2">
                <select
                  value={userFilter}
                  onChange={(e) => {
                    setUserFilter(e.target.value);
                    setPage(1);
                  }}
                  className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl font-semibold text-slate-700 focus:outline-none focus:border-slate-500"
                >
                  <option value="all">Semua Pelaku / User</option>
                  {actors.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-2 flex items-center gap-1.5">
                <Calendar size={14} className="text-slate-400 shrink-0 hidden sm:block" />
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => {
                    setDateFrom(e.target.value);
                    setPage(1);
                  }}
                  title="Dari Tanggal"
                  className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl text-slate-700 focus:outline-none focus:border-slate-500"
                />
              </div>

              <div className="lg:col-span-2 flex items-center gap-1.5">
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => {
                    setDateTo(e.target.value);
                    setPage(1);
                  }}
                  title="Sampai Tanggal"
                  className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl text-slate-700 focus:outline-none focus:border-slate-500"
                />
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleReset}
                    title="Reset Filter"
                    className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 shrink-0 cursor-pointer"
                  >
                    <RotateCcw size={14} />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Data Table / Mobile Cards */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            {loading ? (
              <div className="py-16 text-center text-slate-400">
                <Loader2 className="animate-spin mx-auto mb-2" size={26} />
                <p className="text-xs font-medium">Memuat log aktivitas sistem...</p>
              </div>
            ) : items.length === 0 ? (
              <div className="py-16 text-center text-slate-400 px-4">
                <History className="mx-auto mb-2 opacity-30" size={32} />
                <p className="text-sm font-semibold text-slate-600">
                  Belum ada catatan aktivitas yang cocok.
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  Setiap persetujuan izin, perubahan data fasilitas, inspeksi, &amp; perubahan hak akses akan tercatat otomatis di sini.
                </p>
              </div>
            ) : (
              <>
                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-600">
                      <tr>
                        <th className="py-3 px-4 whitespace-nowrap">Waktu (WIB)</th>
                        <th className="py-3 px-4 whitespace-nowrap">Pelaku &amp; Role</th>
                        <th className="py-3 px-4 whitespace-nowrap">Modul &amp; Aksi</th>
                        <th className="py-3 px-4">Objek &amp; Rincian Perubahan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {items.map((log) => {
                        const ts = formatLogTimestamp(log.created_at);
                        const modMeta = getActivityModuleMeta(log.module);
                        const actMeta = getActivityActionMeta(log.action);
                        return (
                          <tr key={log.id} className="hover:bg-slate-50/70 transition">
                            <td className="py-3 px-4 whitespace-nowrap align-top">
                              <div className="font-bold text-slate-900">{ts.date}</div>
                              <div className="text-[11px] font-mono text-slate-500 mt-0.5">{ts.time}</div>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap align-top">
                              <div className="flex items-center gap-1.5 font-bold text-slate-900">
                                <UserIcon size={13} className="text-slate-400 shrink-0" />
                                <span>{log.actor_name}</span>
                              </div>
                              {log.actor_role && (
                                <span className="inline-block mt-1 px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-semibold">
                                  {log.actor_role}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap align-top">
                              <div className="flex flex-col items-start gap-1">
                                <span className={cn("px-2 py-0.5 rounded-full text-[10px] font-bold border", actMeta.badgeClass)}>
                                  {actMeta.label}
                                </span>
                                <span className={cn("px-2 py-0.5 rounded text-[10px] font-semibold border", modMeta.badgeClass)}>
                                  {modMeta.label}
                                </span>
                              </div>
                            </td>
                            <td className="py-3 px-4 align-top">
                              {log.target_label && (
                                <span className="inline-block font-mono font-bold text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200 mb-1">
                                  {log.target_label}
                                </span>
                              )}
                              <p className="text-slate-700 leading-relaxed">{log.description}</p>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="md:hidden divide-y divide-slate-100">
                  {items.map((log) => {
                    const ts = formatLogTimestamp(log.created_at);
                    const modMeta = getActivityModuleMeta(log.module);
                    const actMeta = getActivityActionMeta(log.action);
                    return (
                      <div key={`mob-${log.id}`} className="p-4 space-y-2 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-bold text-slate-900">{log.actor_name}</div>
                            {log.actor_role && (
                              <span className="text-[10px] text-slate-500 font-semibold">{log.actor_role}</span>
                            )}
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-bold text-slate-800">{ts.time}</div>
                            <div className="text-[10px] text-slate-500">{ts.date}</div>
                          </div>
                        </div>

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

                        <p className="text-slate-700 leading-relaxed">{log.description}</p>
                      </div>
                    );
                  })}
                </div>

                {/* Pagination */}
                <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-500">
                    Total <strong>{pagination.total}</strong> log &bull;{" "}
                    <strong>{pagination.per_page}</strong>/halaman &bull; Halaman{" "}
                    <strong>{pagination.current_page}</strong> dari{" "}
                    <strong>{pagination.last_page}</strong>{" "}
                    <span className="text-slate-400">(retensi 1 tahun terakhir)</span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={pagination.current_page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft size={14} /> Sebelumnya
                    </button>
                    <button
                      type="button"
                      disabled={pagination.current_page >= pagination.last_page}
                      onClick={() => setPage((p) => Math.min(pagination.last_page, p + 1))}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      Selanjutnya <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
