export interface ActivityBadgeMeta {
  label: string;
  badgeClass: string;
}

export const ACTIVITY_MODULE_OPTIONS: { value: string; label: string }[] = [
  { value: "all", label: "Semua Modul" },
  { value: "work_permit", label: "Izin Kerja" },
  { value: "facility", label: "Fasilitas K3" },
  { value: "inspection", label: "Inspeksi Lapangan" },
  { value: "audit_report", label: "Laporan PDF" },
  { value: "rbac", label: "Hak Akses & User" },
  { value: "master_data", label: "Pengaturan & Master" },
];

export const ACTIVITY_ACTION_OPTIONS: { value: string; label: string }[] = [
  { value: "all", label: "Semua Aksi" },
  { value: "approve", label: "Persetujuan (Approve)" },
  { value: "reject", label: "Penolakan (Reject)" },
  { value: "submit", label: "Pengajuan (Submit)" },
  { value: "extend", label: "Perpanjangan Izin" },
  { value: "close", label: "Penutupan Izin" },
  { value: "create", label: "Tambah Data" },
  { value: "update", label: "Ubah Data" },
  { value: "delete", label: "Hapus / Nonaktifkan" },
  { value: "relocate", label: "Pindah / Update GPS" },
  { value: "refill", label: "Isi Ulang / Restock" },
  { value: "inspect", label: "Cek Lapangan" },
  { value: "verify", label: "Verifikasi Safety Officer" },
  { value: "close_capa", label: "Tutup Temuan CAPA" },
  { value: "update_permissions", label: "Ubah Matriks Hak Akses" },
  { value: "create_user", label: "Tambah User" },
  { value: "update_user", label: "Ubah Data User" },
  { value: "reset_password", label: "Reset Password" },
  { value: "delete_user", label: "Nonaktifkan User" },
  { value: "update_settings", label: "Ubah Pengaturan Sistem" },
];

const MODULE_META: Record<string, ActivityBadgeMeta> = {
  work_permit: {
    label: "Izin Kerja",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
  },
  facility: {
    label: "Fasilitas K3",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  inspection: {
    label: "Inspeksi",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  audit_report: {
    label: "Laporan PDF",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
  },
  rbac: {
    label: "Hak Akses & User",
    badgeClass: "bg-purple-50 text-purple-700 border-purple-200",
  },
  master_data: {
    label: "Pengaturan",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  },
};

const ACTION_META: Record<string, ActivityBadgeMeta> = {
  approve: {
    label: "Disetujui",
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
  reject: {
    label: "Ditolak",
    badgeClass: "bg-rose-100 text-rose-800 border-rose-200",
  },
  submit: {
    label: "Diajukan",
    badgeClass: "bg-amber-100 text-amber-800 border-amber-200",
  },
  extend: {
    label: "Perpanjangan",
    badgeClass: "bg-sky-100 text-sky-800 border-sky-200",
  },
  close: {
    label: "Ditutup / Selesai",
    badgeClass: "bg-slate-100 text-slate-800 border-slate-300",
  },
  create: {
    label: "Tambah Data",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  create_user: {
    label: "Tambah User",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  update: {
    label: "Ubah Data",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
  },
  update_user: {
    label: "Ubah User",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
  },
  update_permissions: {
    label: "Ubah Hak Akses",
    badgeClass: "bg-purple-100 text-purple-800 border-purple-200",
  },
  update_settings: {
    label: "Ubah Pengaturan",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-300",
  },
  reset_password: {
    label: "Reset Password",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  delete: {
    label: "Hapus Data",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
  },
  delete_user: {
    label: "Nonaktifkan User",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
  },
  relocate: {
    label: "Update GPS",
    badgeClass: "bg-cyan-50 text-cyan-800 border-cyan-200",
  },
  refill: {
    label: "Isi Ulang",
    badgeClass: "bg-teal-50 text-teal-800 border-teal-200",
  },
  inspect: {
    label: "Inspeksi",
    badgeClass: "bg-indigo-50 text-indigo-800 border-indigo-200",
  },
  verify: {
    label: "Verifikasi",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  close_capa: {
    label: "Tutup CAPA",
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
};

export function getActivityModuleMeta(mod?: string | null): ActivityBadgeMeta {
  const key = String(mod || "").toLowerCase().trim();
  return (
    MODULE_META[key] || {
      label: mod || "Sistem",
      badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
    }
  );
}

export function getActivityActionMeta(action?: string | null): ActivityBadgeMeta {
  const key = String(action || "").toLowerCase().trim();
  return (
    ACTION_META[key] || {
      label: action || "-",
      badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
    }
  );
}
