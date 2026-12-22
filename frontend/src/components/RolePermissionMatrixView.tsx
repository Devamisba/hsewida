import { Fragment, useState, useMemo } from "react";
import { 
  LayoutDashboard, 
  FileText, 
  Activity, 
  Users, 
  Building2, 
  Check, 
  Minus,
  Save, 
  Plus, 
  Edit3, 
  Trash2, 
  Loader2, 
  CheckCircle2, 
  Briefcase, 
  UserCheck, 
  ShieldCheck, 
  Building, 
  KeyRound,
  History,
  RotateCcw,
  ChevronRight,
  ChevronDown,
  ChevronsUpDown,
  Shield
} from "lucide-react";
import { cn } from "@/lib/utils";

interface RolePermissionMatrixViewProps {
  roles: any[];
  users: any[];
  permissionsGrouped: Record<string, any[]>;
  onSavePermissions: (roleId: number, permissionIds: number[]) => Promise<void>;
  onOpenEditRole: (role: any) => void;
  onOpenAddRole: () => void;
  onDeleteRole: (role: any) => void;
  onOpenEditUser: (user: any) => void;
}

type ActionKey = "view" | "create" | "edit" | "delete" | "approve" | "manage";

interface MatrixSubmoduleDef {
  id: string;
  name: string;
  description: string;
  actions: Partial<Record<ActionKey, string>>;
}

interface MatrixModuleDef {
  id: string;
  name: string;
  description: string;
  icon: any;
  submodules: MatrixSubmoduleDef[];
}

const MATRIX_MODULES: MatrixModuleDef[] = [
  {
    id: "dashboard",
    name: "Dashboard",
    description: "Ringkasan metrik, statistik tren izin kerja, dan monitor aktivitas lapangan",
    icon: LayoutDashboard,
    submodules: [
      {
        id: "dashboard_permits",
        name: "Ringkasan Izin Kerja & Statistik",
        description: "Kartu status izin kerja, Safe Man-Hours & grafik tren pengajuan",
        actions: { view: "dashboard.permits.view" },
      },
      {
        id: "dashboard_monitoring",
        name: "Monitor Vendor & Patroli Aktif",
        description: "Tabel Fokus Patroli Risiko Tinggi (HSE) & Monitor Vendor Hari Ini (HRD&GA)",
        actions: { view: "dashboard.monitoring.view" },
      },
    ],
  },
  {
    id: "perizinan",
    name: "Perizinan",
    description: "Sub-menu Sidebar Perizinan: Izin Kerja, Izin Saya, Review Izin (4 Tahap + Close-Out), & Riwayat",
    icon: FileText,
    submodules: [
      {
        id: "permits_request",
        name: "Izin Kerja (Pengajuan Baru & Perpanjangan)",
        description: "Menu Izin Kerja (/create-request), perpanjangan H-3 & pengajuan ulang",
        actions: {
          view: "permits.request.view",
          create: "permits.request.create",
          edit: "permits.request.edit",
        },
      },
      {
        id: "permits_own",
        name: "Izin Saya & Cetak Lembar QR",
        description: "Menu Izin Saya (/my-requests) & pencetakan dokumen Work Permit",
        actions: {
          view: "permits.own.view",
          manage: "permits.own.manage",
        },
      },
      {
        id: "review_pic",
        name: "Review Izin — Tahap 1 (PIC Widatra)",
        description: "Menu Review Izin: antrean & persetujuan tahap PIC Internal PT Widatra Bhakti",
        actions: {
          view: "review.pic.view",
          approve: "review.pic.approve",
        },
      },
      {
        id: "review_hse",
        name: "Review Izin — Tahap 2 (Safety Officer / HSE)",
        description: "Menu Review Izin: antrean & verifikasi K3, APD wajib, serta JSA",
        actions: {
          view: "review.hse.view",
          approve: "review.hse.approve",
        },
      },
      {
        id: "review_ga_dept",
        name: "Review Izin — Tahap 3 (HRD & GA Dept Head)",
        description: "Menu Review Izin: antrean & validasi administratif area serta dokumen pekerja",
        actions: {
          view: "review.ga_dept.view",
          approve: "review.ga_dept.approve",
        },
      },
      {
        id: "review_ga_div",
        name: "Review Izin — Tahap 4 (HRD & GA Division Head)",
        description: "Menu Review Izin: otorisasi akhir untuk menerbitkan status izin Disetujui",
        actions: {
          view: "review.ga_div.view",
          approve: "review.ga_div.approve",
        },
      },
      {
        id: "review_close",
        name: "Review Izin — Penutupan Permit (Close-Out)",
        description: "Aksi menutup izin kerja aktif menjadi Selesai setelah housekeeping aman",
        actions: {
          manage: "review.close.manage",
        },
      },
      {
        id: "permits_history",
        name: "Riwayat & Ekspor Arsip Izin",
        description: "Menu Riwayat (/history): VIEW = lihat arsip sendiri, MANAGE = lihat semua & Export Excel",
        actions: {
          view: "permits.history.view",
          manage: "permits.history.manage",
        },
      },
      {
        id: "permits_qr",
        name: "Verifikasi QR Publik / Gerbang",
        description: "Validasi keabsahan lembar izin kerja lewat pemindaian QR Code",
        actions: {
          view: "permits.qr.view",
        },
      },
    ],
  },
  {
    id: "workers",
    name: "Tenaga Kerja & Dokumen Pendukung",
    description: "Data personel kontraktor, foto KTP/ID Card, dan verifikasi dokumen BPJS/Asuransi",
    icon: Users,
    submodules: [
      {
        id: "workers_data",
        name: "Data Tenaga Kerja & ID Card",
        description: "Input dan pengelolaan daftar pekerja eksternal beserta foto KTP",
        actions: {
          view: "workers.data.view",
          create: "workers.data.create",
          edit: "workers.data.edit",
          delete: "workers.data.delete",
        },
      },
      {
        id: "workers_docs",
        name: "Dokumen BPJS & Asuransi Pekerja",
        description: "CREATE = unggah berkas kepesertaan, APPROVE = verifikasi kelayakan dokumen",
        actions: {
          view: "workers.docs.view",
          create: "workers.docs.create",
          approve: "workers.docs.approve",
          manage: "workers.docs.manage",
        },
      },
    ],
  },
  {
    id: "monitoring",
    name: "Monitoring",
    description: "Sub-menu Sidebar Monitoring: Monitoring K3, Inspeksi K3, Refill/CAPA, & Peta GIS Geofence",
    icon: Activity,
    submodules: [
      {
        id: "mon_facilities",
        name: "Monitoring K3 (Data Unit & SPI)",
        description: "Menu Monitoring K3 (/monitoring), import Excel, cetak stiker QR & grafik SPI",
        actions: {
          view: "monitoring.facilities.view",
          create: "monitoring.facilities.create",
          edit: "monitoring.facilities.edit",
          delete: "monitoring.facilities.delete",
          manage: "monitoring.facilities.manage",
        },
      },
      {
        id: "mon_inspections",
        name: "Inspeksi K3 & Scan QR Lapangan",
        description: "Menu Inspeksi K3 (/inspeksi) & Scan QR: CREATE = Input Cek Unit (Inspektor), APPROVE = Verifikasi Safety Officer",
        actions: {
          view: "monitoring.inspections.view",
          create: "monitoring.inspections.create",
          approve: "monitoring.inspections.approve",
          manage: "monitoring.inspections.manage",
        },
      },
      {
        id: "mon_reports",
        name: "Laporan Audit K3 & Approval",
        description: "CREATE = Buat & Ajukan (Inspektor/Safety Unit Head), APPROVE = Approval Safety Officer, MANAGE = Approval Final HSE Section Head",
        actions: {
          view: "monitoring.reports.view",
          create: "monitoring.reports.create",
          approve: "monitoring.reports.approve_safety_officer",
          manage: "monitoring.reports.approve_section_head",
        },
      },
      {
        id: "mon_capa",
        name: "Refill APAR/P3K & Manajemen CAPA",
        description: "Catat pengisian ulang APAR, restock 21 item P3K, serta buka/tutup CAPA",
        actions: {
          view: "monitoring.capa.view",
          create: "monitoring.capa.create",
          approve: "monitoring.capa.approve",
          manage: "monitoring.capa.manage",
        },
      },
      {
        id: "mon_gis",
        name: "Peta GIS & Geofence",
        description: "Menu Peta GIS (/gis-map): EDIT = atur koordinat unit, MANAGE = atur radius pabrik",
        actions: {
          view: "monitoring.gis.view",
          edit: "monitoring.gis.edit",
          manage: "monitoring.gis.manage",
        },
      },
    ],
  },
  {
    id: "master",
    name: "Master Data",
    description: "Seluruh Tab Master Data: Pengguna & RBAC, Jenis Izin, APD, Lokasi & Vendor, Kebijakan, & Checklist",
    icon: Building2,
    submodules: [
      {
        id: "rbac_users",
        name: "Hak Akses — Daftar Pengguna (Users)",
        description: "CRUD akun login user/vendor serta MANAGE untuk Reset Password",
        actions: {
          view: "rbac.users.view",
          create: "rbac.users.create",
          edit: "rbac.users.edit",
          delete: "rbac.users.delete",
          manage: "rbac.users.manage",
        },
      },
      {
        id: "rbac_roles",
        name: "Hak Akses — Peran & Matriks Wewenang (RBAC)",
        description: "Kelola role kustom dan simpan perubahan Permission Matrix",
        actions: {
          view: "rbac.roles.view",
          create: "rbac.roles.create",
          edit: "rbac.roles.edit",
          delete: "rbac.roles.delete",
          manage: "rbac.roles.manage",
        },
      },
      {
        id: "master_permit_types",
        name: "Jenis Izin Kerja (Permit Types)",
        description: "Kategori izin kerja & MANAGE untuk mapping APD wajib per jenis izin",
        actions: {
          view: "master.permit_types.view",
          create: "master.permit_types.create",
          edit: "master.permit_types.edit",
          delete: "master.permit_types.delete",
          manage: "master.permit_types.manage",
        },
      },
      {
        id: "master_ppe",
        name: "Alat Pelindung Diri (PPE / APD)",
        description: "Daftar perlengkapan APD standar per kategori risiko",
        actions: {
          view: "master.ppe.view",
          create: "master.ppe.create",
          edit: "master.ppe.edit",
          delete: "master.ppe.delete",
        },
      },
      {
        id: "master_loc_vendor",
        name: "Lokasi Pabrik & Rekanan Vendor",
        description: "Master area lokasi kerja pabrik dan database perusahaan rekanan vendor",
        actions: {
          view: "master.loc_vendor.view",
          create: "master.loc_vendor.create",
          edit: "master.loc_vendor.edit",
          delete: "master.loc_vendor.delete",
        },
      },
      {
        id: "master_settings",
        name: "Kebijakan K3, Workflow & Branding",
        description: "Durasi izin, lead time H-3, geofence pabrik & MANAGE untuk logo/tampilan login",
        actions: {
          view: "master.settings.view",
          edit: "master.settings.edit",
          manage: "master.settings.manage",
        },
      },
      {
        id: "master_checklists",
        name: "Checklist & Parameter K3",
        description: "Parameter inspeksi APAR, Hydrant, P3K (21 item), dll. + MANAGE urutan tampil",
        actions: {
          view: "master.checklists.view",
          create: "master.checklists.create",
          edit: "master.checklists.edit",
          delete: "master.checklists.delete",
          manage: "master.checklists.manage",
        },
      },
    ],
  },
];

const ACTION_COLUMNS: { key: ActionKey; label: string }[] = [
  { key: "view", label: "VIEW" },
  { key: "create", label: "CREATE" },
  { key: "edit", label: "EDIT" },
  { key: "delete", label: "DELETE" },
  { key: "approve", label: "APPROVE" },
  { key: "manage", label: "MANAGE" },
];

const ADMIN_LOCKED_CODES = new Set([
  "rbac.roles.view",
  "rbac.roles.manage",
  "rbac.users.view",
]);

export function RolePermissionMatrixView({
  roles,
  users,
  permissionsGrouped,
  onSavePermissions,
  onOpenEditRole,
  onOpenAddRole,
  onDeleteRole,
  onOpenEditUser,
}: RolePermissionMatrixViewProps) {
  const [selectedRoleId, setSelectedRoleId] = useState<number>(roles[0]?.id || 1);
  const [isSaving, setIsSaving] = useState(false);
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({});

  const allPermissionsByCode = useMemo(() => {
    const map = new Map<string, any>();
    Object.values(permissionsGrouped).forEach((group) => {
      group.forEach((p) => {
        map.set(p.code, p);
      });
    });
    return map;
  }, [permissionsGrouped]);

  const selectedRole = useMemo(() => {
    return roles.find((r) => r.id === selectedRoleId) || roles[0];
  }, [roles, selectedRoleId]);

  const [rolePermissionsState, setRolePermissionsState] = useState<Record<number, number[]>>({});

  const currentPermissions = useMemo<number[]>(() => {
    if (!selectedRole) return [];
    if (rolePermissionsState[selectedRole.id] !== undefined) {
      return rolePermissionsState[selectedRole.id];
    }
    return selectedRole.permissions ? selectedRole.permissions.map((p: any) => p.id) : [];
  }, [selectedRole, rolePermissionsState]);

  const hasUnsavedChanges = useMemo(() => {
    if (!selectedRole || rolePermissionsState[selectedRole.id] === undefined) return false;
    const original = (selectedRole.permissions || []).map((p: any) => p.id).sort();
    const modified = [...rolePermissionsState[selectedRole.id]].sort();
    if (original.length !== modified.length) return true;
    return original.some((id: number, idx: number) => id !== modified[idx]);
  }, [selectedRole, rolePermissionsState]);

  const usersForSelectedRole = useMemo(() => {
    if (!selectedRole) return [];
    return users.filter(
      (u) =>
        u.role_id === selectedRole.id ||
        u.role?.id === selectedRole.id ||
        u.role?.code === selectedRole.code
    );
  }, [users, selectedRole]);

  const isAllExpanded = useMemo(() => {
    return MATRIX_MODULES.every((m) => !!expandedModules[m.id]);
  }, [expandedModules]);

  const toggleExpandModule = (moduleId: string) => {
    setExpandedModules((prev) => ({
      ...prev,
      [moduleId]: !prev[moduleId],
    }));
  };

  const toggleExpandAll = () => {
    const nextState: Record<string, boolean> = {};
    const target = !isAllExpanded;
    MATRIX_MODULES.forEach((m) => {
      nextState[m.id] = target;
    });
    setExpandedModules(nextState);
  };

  const getPermId = (code?: string): number | undefined => {
    if (!code) return undefined;
    return allPermissionsByCode.get(code)?.id;
  };

  const isLockedForAdmin = (code?: string): boolean => {
    return selectedRole?.code === "admin" && !!code && ADMIN_LOCKED_CODES.has(code);
  };

  const isSubmoduleChecked = (sub: MatrixSubmoduleDef, actionKey: ActionKey): boolean => {
    const code = sub.actions[actionKey];
    const permId = getPermId(code);
    return permId !== undefined && currentPermissions.includes(permId);
  };

  const getModuleActionState = (
    mod: MatrixModuleDef,
    actionKey: ActionKey
  ): { supported: boolean; state: "none" | "partial" | "all"; activeCount: number; totalCount: number } => {
    const supportedSubs = mod.submodules.filter((sub) => !!sub.actions[actionKey]);
    if (supportedSubs.length === 0) {
      return { supported: false, state: "none", activeCount: 0, totalCount: 0 };
    }
    const activeCount = supportedSubs.filter((sub) => isSubmoduleChecked(sub, actionKey)).length;
    const state = activeCount === 0 ? "none" : activeCount === supportedSubs.length ? "all" : "partial";
    return { supported: true, state, activeCount, totalCount: supportedSubs.length };
  };

  const getModuleActivePermCount = (mod: MatrixModuleDef): { active: number; total: number } => {
    let active = 0;
    let total = 0;
    mod.submodules.forEach((sub) => {
      ACTION_COLUMNS.forEach((col) => {
        const code = sub.actions[col.key];
        const permId = getPermId(code);
        if (permId !== undefined) {
          total += 1;
          if (currentPermissions.includes(permId)) {
            active += 1;
          }
        }
      });
    });
    return { active, total };
  };

  const handleToggleSubmoduleCell = (sub: MatrixSubmoduleDef, actionKey: ActionKey) => {
    if (!selectedRole) return;
    const code = sub.actions[actionKey];
    const permId = getPermId(code);
    if (permId === undefined || isLockedForAdmin(code)) return;

    const checked = currentPermissions.includes(permId);
    const updated = checked
      ? currentPermissions.filter((id) => id !== permId)
      : Array.from(new Set([...currentPermissions, permId]));

    setRolePermissionsState((prev) => ({
      ...prev,
      [selectedRole.id]: updated,
    }));
  };

  const handleToggleModuleCell = (mod: MatrixModuleDef, actionKey: ActionKey) => {
    if (!selectedRole) return;
    const { supported, state } = getModuleActionState(mod, actionKey);
    if (!supported) return;

    const targetIds: number[] = [];
    const unlockableIds: number[] = [];

    mod.submodules.forEach((sub) => {
      const code = sub.actions[actionKey];
      const permId = getPermId(code);
      if (permId !== undefined) {
        targetIds.push(permId);
        if (!isLockedForAdmin(code)) {
          unlockableIds.push(permId);
        }
      }
    });

    if (targetIds.length === 0) return;

    let updated: number[];
    if (state === "all") {
      updated = currentPermissions.filter((id) => !unlockableIds.includes(id));
    } else {
      updated = Array.from(new Set([...currentPermissions, ...targetIds]));
    }

    setRolePermissionsState((prev) => ({
      ...prev,
      [selectedRole.id]: updated,
    }));
  };

  const handleToggleSelectAll = () => {
    if (!selectedRole) return;

    const allMatrixPermIds: number[] = [];
    const lockedIds: number[] = [];

    MATRIX_MODULES.forEach((mod) => {
      mod.submodules.forEach((sub) => {
        Object.values(sub.actions).forEach((code) => {
          const permId = getPermId(code);
          if (permId !== undefined && !allMatrixPermIds.includes(permId)) {
            allMatrixPermIds.push(permId);
            if (isLockedForAdmin(code)) {
              lockedIds.push(permId);
            }
          }
        });
      });
    });

    const isAllSelected = allMatrixPermIds.every((id) => currentPermissions.includes(id));

    setRolePermissionsState((prev) => ({
      ...prev,
      [selectedRole.id]: isAllSelected ? lockedIds : allMatrixPermIds,
    }));
  };

  const handleSave = async () => {
    if (!selectedRole || isSaving) return;
    setIsSaving(true);
    try {
      // Sinkronkan legacy permission dashboard.k3_summary.view agar selalu mengikuti akses Modul Monitoring
      const k3SummaryPermId = getPermId("dashboard.k3_summary.view");
      const hasAnyMonitoringPerm = Array.from(allPermissionsByCode.values()).some(
        (p: any) => p.code?.startsWith("monitoring.") && currentPermissions.includes(p.id)
      );
      let payloadPermissions = k3SummaryPermId !== undefined
        ? currentPermissions.filter((id) => id !== k3SummaryPermId)
        : [...currentPermissions];
      if (hasAnyMonitoringPerm && k3SummaryPermId !== undefined) {
        payloadPermissions.push(k3SummaryPermId);
      }

      await onSavePermissions(selectedRole.id, payloadPermissions);
      setRolePermissionsState((prev) => {
        const next = { ...prev };
        delete next[selectedRole.id];
        return next;
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = () => {
    if (!selectedRole) return;
    setRolePermissionsState((prev) => {
      const next = { ...prev };
      delete next[selectedRole.id];
      return next;
    });
  };

  const getRoleIcon = (code: string) => {
    switch (code) {
      case "pemohon": return Briefcase;
      case "pic_vendor": return UserCheck;
      case "hse": return ShieldCheck;
      case "pic_k3": return Activity;
      case "ga_dept_head": return Building;
      case "ga_div_head": return CheckCircle2;
      case "admin": return KeyRound;
      default: return Shield;
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* 1. LEFT SIDEBAR: ROLE SELECTOR LIST */}
      <div className="lg:col-span-4 xl:col-span-3 space-y-3">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-3">
          <div className="flex justify-between items-center pb-2 border-b border-slate-100">
            <div>
              <h3 className="font-bold text-slate-900 text-sm">Daftar Peran & Role</h3>
              <p className="text-[11px] text-slate-500">Pilih role untuk mengatur wewenang</p>
            </div>
            <button
              type="button"
              onClick={onOpenAddRole}
              className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
              title="Tambah Role Baru"
              aria-label="Tambah Role Baru"
            >
              <Plus size={16} />
            </button>
          </div>

          <div className="space-y-2">
            {roles.map((r) => {
              const IconComp = getRoleIcon(r.code);
              const isSelected = r.id === selectedRole?.id;
              const userCount = users.filter(
                (u) => u.role_id === r.id || u.role?.id === r.id || u.role?.code === r.code
              ).length;

              return (
                <div
                  key={r.id}
                  onClick={() => setSelectedRoleId(r.id)}
                  className={cn(
                    "w-full text-left p-3 rounded-xl border transition-all cursor-pointer flex items-start gap-3 relative group",
                    isSelected
                      ? "bg-blue-50/70 border-blue-600 shadow-xs"
                      : "bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/60"
                  )}
                >
                  {isSelected && (
                    <div className="absolute left-0 top-2 bottom-2 w-1 bg-blue-600 rounded-r-full" />
                  )}

                  <div
                    className={cn(
                      "w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors",
                      isSelected
                        ? "bg-blue-600 text-white shadow-xs"
                        : "bg-slate-100 text-slate-600 group-hover:bg-slate-200"
                    )}
                  >
                    <IconComp size={17} />
                  </div>

                  <div className="flex-1 min-w-0 pr-1">
                    <div className="flex items-center justify-between gap-1">
                      <h4
                        className={cn(
                          "text-xs font-bold truncate",
                          isSelected ? "text-blue-950" : "text-slate-900"
                        )}
                      >
                        {r.name}
                      </h4>
                      <span className="text-[10px] text-slate-400 font-medium shrink-0">
                        {userCount} user
                      </span>
                    </div>

                    <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5 leading-tight">
                      {r.description || "Tanggung jawab & wewenang operasional"}
                    </p>

                    <div className="flex items-center justify-between mt-2 pt-1 border-t border-slate-100/80">
                      <span className="text-[10px] font-mono uppercase tracking-wider font-bold text-slate-400">
                        {r.code}
                      </span>

                      <div className="flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenEditRole(r);
                          }}
                          className="p-1 text-slate-400 hover:text-blue-600 rounded cursor-pointer"
                          title="Edit Info Role"
                          aria-label={`Edit role ${r.name}`}
                        >
                          <Edit3 size={12} />
                        </button>
                        {!["pemohon", "pic_vendor", "hse", "pic_k3", "ga_dept_head", "ga_div_head", "admin"].includes(r.code) && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteRole(r);
                            }}
                            className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                            title="Hapus Role"
                            aria-label={`Hapus role ${r.name}`}
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onOpenAddRole}
            className="w-full py-2.5 px-3 border border-dashed border-slate-300 hover:border-blue-400 hover:bg-blue-50/40 text-blue-600 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
          >
            <Plus size={14} /> Tambah Role Baru
          </button>
        </div>
      </div>

      {/* 2. RIGHT CONTENT AREA: HIERARCHICAL PERMISSION MATRIX */}
      <div className="lg:col-span-8 xl:col-span-9 space-y-5 min-w-0">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col xl:flex-row justify-between items-start xl:items-center gap-3 bg-white">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-bold text-slate-900 text-base">Permission Matrix</h3>
                <span className="px-2 py-0.5 bg-blue-100 text-blue-800 text-xs font-bold rounded-md font-mono">
                  {selectedRole?.code}
                </span>
                {hasUnsavedChanges && (
                  <span className="px-2 py-0.5 bg-amber-100 text-amber-800 text-[10px] font-bold rounded-md">
                    Perubahan belum disimpan
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Klik baris modul untuk membuka atau menyembunyikan sub-modul bagi peran <strong>{selectedRole?.name}</strong>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0 self-stretch sm:self-end xl:self-auto">
              <button
                type="button"
                onClick={toggleExpandAll}
                className="px-3 py-1.5 border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5"
              >
                <ChevronsUpDown size={13} />
                <span>{isAllExpanded ? "Tutup Semua" : "Buka Semua"}</span>
              </button>

              <button
                type="button"
                onClick={handleToggleSelectAll}
                className="px-3 py-1.5 border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
              >
                Select All Actions
              </button>

              {hasUnsavedChanges && (
                <button
                  type="button"
                  onClick={handleReset}
                  className="px-2.5 py-1.5 border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs rounded-lg transition-colors cursor-pointer"
                  title="Batalkan perubahan lokal"
                  aria-label="Batalkan perubahan lokal"
                >
                  <RotateCcw size={14} />
                </button>
              )}

              <button
                type="button"
                onClick={handleSave}
                disabled={isSaving}
                className={cn(
                  "px-4 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all shadow-xs cursor-pointer",
                  hasUnsavedChanges
                    ? "bg-blue-600 hover:bg-blue-700 text-white ring-2 ring-blue-400/30"
                    : "bg-slate-800 hover:bg-slate-900 text-white"
                )}
              >
                {isSaving ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <>
                    <Save size={14} />
                    <span>Simpan Perubahan</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse min-w-[680px]">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                  <th className="px-5 py-3.5 w-72">MODULE / SUB-MODUL</th>
                  {ACTION_COLUMNS.map((col) => (
                    <th key={col.key} className="px-3 py-3.5 text-center w-20">
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {MATRIX_MODULES.map((mod) => {
                  const ModIcon = mod.icon;
                  const isExpanded = !!expandedModules[mod.id];
                  const { active, total } = getModuleActivePermCount(mod);

                  return (
                    <Fragment key={mod.id}>
                      {/* PARENT MODULE ROW */}
                      <tr
                        className={cn(
                          "transition-colors",
                          isExpanded ? "bg-slate-50/90" : "hover:bg-slate-50/70 bg-white"
                        )}
                      >
                        <td className="px-4 py-3.5">
                          <button
                            type="button"
                            onClick={() => toggleExpandModule(mod.id)}
                            aria-expanded={isExpanded}
                            className="w-full flex items-center gap-2.5 text-left cursor-pointer group"
                          >
                            <span className="w-6 h-6 rounded-md bg-slate-100 group-hover:bg-blue-100 text-slate-600 group-hover:text-blue-700 flex items-center justify-center shrink-0 transition-colors">
                              {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                            </span>
                            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-700 border border-blue-100 flex items-center justify-center shrink-0">
                              <ModIcon size={15} />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-bold text-slate-900 text-xs">{mod.name}</span>
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                                  {mod.submodules.length} sub-modul
                                </span>
                                {active > 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-mono font-bold">
                                    {active}/{total}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-400 line-clamp-1 mt-0.5">
                                {mod.description}
                              </div>
                            </div>
                          </button>
                        </td>

                        {ACTION_COLUMNS.map((col) => {
                          const { supported, state } = getModuleActionState(mod, col.key);

                          return (
                            <td key={col.key} className="px-3 py-3.5 text-center">
                              {supported ? (
                                <button
                                  type="button"
                                  onClick={() => handleToggleModuleCell(mod, col.key)}
                                  className={cn(
                                    "w-5 h-5 rounded mx-auto flex items-center justify-center transition-all cursor-pointer",
                                    state === "all"
                                      ? "bg-blue-600 border border-blue-600 text-white shadow-xs"
                                      : state === "partial"
                                      ? "bg-blue-100 border border-blue-500 text-blue-700"
                                      : "bg-white border border-slate-300 hover:border-slate-400"
                                  )}
                                  title={`Toggle semua ${col.label} pada ${mod.name}`}
                                  aria-label={`Toggle semua ${col.label} pada ${mod.name}`}
                                >
                                  {state === "all" && <Check size={12} strokeWidth={3} />}
                                  {state === "partial" && <Minus size={12} strokeWidth={3} />}
                                </button>
                              ) : (
                                <span className="w-5 h-5 rounded bg-slate-100/60 border border-slate-200/60 block mx-auto opacity-30 cursor-not-allowed" />
                              )}
                            </td>
                          );
                        })}
                      </tr>

                      {/* CHILD SUBMODULE ROWS (HIDDEN WHEN COLLAPSED) */}
                      {isExpanded &&
                        mod.submodules.map((sub) => (
                          <tr
                            key={sub.id}
                            className="bg-slate-50/40 hover:bg-blue-50/30 transition-colors"
                          >
                            <td className="pl-14 pr-4 py-2.5">
                              <div className="border-l-2 border-blue-200 pl-3">
                                <div className="font-semibold text-slate-800 text-xs">{sub.name}</div>
                                <div className="text-[11px] text-slate-500 leading-snug">{sub.description}</div>
                              </div>
                            </td>

                            {ACTION_COLUMNS.map((col) => {
                              const code = sub.actions[col.key];
                              const isSupported = !!code;
                              const checked = isSupported && isSubmoduleChecked(sub, col.key);
                              const locked = isLockedForAdmin(code);

                              return (
                                <td key={col.key} className="px-3 py-2.5 text-center">
                                  {isSupported ? (
                                    <button
                                      type="button"
                                      onClick={() => handleToggleSubmoduleCell(sub, col.key)}
                                      disabled={locked}
                                      className={cn(
                                        "w-5 h-5 rounded mx-auto flex items-center justify-center transition-all",
                                        locked ? "cursor-not-allowed opacity-75" : "cursor-pointer",
                                        checked
                                          ? "bg-blue-600 border border-blue-600 text-white shadow-xs"
                                          : "bg-white border border-slate-300 hover:border-slate-400"
                                      )}
                                      title={
                                        locked
                                          ? `${col.label} - ${sub.name} (Wajib aktif untuk System Administrator)`
                                          : `${col.label} - ${sub.name}`
                                      }
                                      aria-label={`${col.label} ${sub.name}`}
                                    >
                                      {checked && <Check size={12} strokeWidth={3} />}
                                    </button>
                                  ) : (
                                    <span className="w-5 h-5 rounded bg-slate-100/60 border border-slate-200/60 block mx-auto opacity-30 cursor-not-allowed" />
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="p-3.5 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 text-[11px] text-slate-500">
            <div>
              * Hak akses yang disimpan berlaku langsung pada menu Sidebar, halaman, dan API backend untuk seluruh pengguna dengan peran <strong>{selectedRole?.name}</strong>.
            </div>
            <div className="font-mono text-[10px] shrink-0">
              Active permissions: {currentPermissions.length} hak akses
            </div>
          </div>
        </div>

        {/* BOTTOM SPLIT: USER ASSIGNMENT & AUDIT TIMELINE */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex justify-between items-center pb-2 border-b border-slate-100">
                <div>
                  <h4 className="font-bold text-slate-900 text-sm">User Assignment</h4>
                  <p className="text-[11px] text-slate-500">Pengguna terdaftar dengan peran ini</p>
                </div>
                <span className="px-2 py-0.5 bg-slate-100 text-slate-700 text-xs font-bold rounded-lg">
                  {usersForSelectedRole.length} Pengguna
                </span>
              </div>

              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {usersForSelectedRole.length > 0 ? (
                  usersForSelectedRole.map((u) => {
                    const initial = (u.name || "U").charAt(0).toUpperCase();
                    return (
                      <div
                        key={u.id}
                        className="flex items-center justify-between p-2.5 rounded-xl border border-slate-100 bg-slate-50/50 hover:bg-slate-50 transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-800 font-bold text-xs flex items-center justify-center shrink-0">
                            {initial}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 text-xs truncate">{u.name}</div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {u.department || u.company_name || "PT Widatra Bhakti"}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[10px] font-mono px-2 py-0.5 bg-white border border-slate-200 text-slate-700 font-bold rounded-md">
                            {selectedRole?.code}
                          </span>
                          <button
                            type="button"
                            onClick={() => onOpenEditUser(u)}
                            className="p-1 text-slate-400 hover:text-blue-600 rounded transition-colors cursor-pointer"
                            title="Edit Pengguna"
                            aria-label={`Edit pengguna ${u.name}`}
                          >
                            <Edit3 size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="text-center py-8 text-slate-400 text-xs">
                    <Users size={24} className="mx-auto mb-1.5 opacity-30" />
                    <p className="font-medium">Belum ada pengguna di peran ini</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">Tugaskan pengguna dari tab Daftar Pengguna.</p>
                  </div>
                )}
              </div>
            </div>

            <div className="pt-2 text-[11px] text-slate-400 border-t border-slate-100">
              Total {users.length} pengguna terdaftar di sistem HSE Portal.
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex justify-between items-center pb-2 border-b border-slate-100">
                <div>
                  <h4 className="font-bold text-slate-900 text-sm">Audit Timeline</h4>
                  <p className="text-[11px] text-slate-500">Catatan aktivitas wewenang & perubahan</p>
                </div>
                <span className="text-xs text-blue-600 font-bold flex items-center gap-1">
                  <History size={13} /> Log Sistem
                </span>
              </div>

              <div className="border-l-2 border-slate-200 ml-2.5 space-y-4 pl-4 py-1 text-xs">
                <div className="relative">
                  <div className="absolute -left-[21px] top-0.5 w-2.5 h-2.5 rounded-full bg-blue-600 ring-4 ring-white" />
                  <div className="font-bold text-slate-900 leading-tight">Role Modification</div>
                  <div className="text-slate-600 text-[11px] mt-0.5 leading-relaxed">
                    Matriks wewenang untuk peran <strong>{selectedRole?.name}</strong> dikonfigurasi aktif.
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5 font-mono">
                    Sesi aktif • Administrator
                  </div>
                </div>

                <div className="relative">
                  <div className="absolute -left-[21px] top-0.5 w-2.5 h-2.5 rounded-full bg-emerald-600 ring-4 ring-white" />
                  <div className="font-bold text-slate-900 leading-tight">User Assignment</div>
                  <div className="text-slate-600 text-[11px] mt-0.5 leading-relaxed">
                    {usersForSelectedRole.length} pengguna aktif ditugaskan dengan wewenang ini.
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5 font-mono">
                    Sinkronisasi database otomatis
                  </div>
                </div>

                <div className="relative">
                  <div className="absolute -left-[21px] top-0.5 w-2.5 h-2.5 rounded-full bg-amber-600 ring-4 ring-white" />
                  <div className="font-bold text-slate-900 leading-tight">SOP K3 Compliance</div>
                  <div className="text-slate-600 text-[11px] mt-0.5 leading-relaxed">
                    Wewenang disesuaikan dengan alur verifikasi pabrik PT Widatra Bhakti.
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5 font-mono">
                    Standar SMK3 & ISO 45001
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-2 text-[11px] text-slate-400 border-t border-slate-100 flex justify-between items-center">
              <span>Status otorisasi: Terlindungi</span>
              <span className="font-mono text-[10px]">Session #RBAC-SEC</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
