import { useState, useEffect, useRef } from "react";
import { Header } from "@/components/Header";
import {
  User,
  Mail,
  Phone,
  Building,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Save,
  Loader2,
  Camera,
  Trash2,
  Edit3,
  Lock,
  KeyRound,
  Eye,
  EyeOff,
  X,
} from "lucide-react";
import { api } from "@/services/api";
import { auth } from "@/lib/auth";
import { cn } from "@/lib/utils";

function formatRoleLabel(role?: { code?: string; name?: string } | null): string {
  if (!role) return "Pengguna";
  if (
    role.code === "ga_dept_head" ||
    role.name === "Head Dept HRD&GA" ||
    role.name === "Dept Head HRD&GA" ||
    role.name === "HRD&GA Dept Head"
  ) {
    return "HRD & GA Dept Head";
  }
  if (
    role.code === "ga_div_head" ||
    role.name === "Head Division HRD&GA" ||
    role.name === "HRD&GA Division Head"
  ) {
    return "HRD & GA Division Head";
  }
  return role.name || role.code || "Pengguna";
}

export default function ProfilePage() {
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editPassword, setEditPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [previewAvatar, setPreviewAvatar] = useState<string | null>(null);
  const [avatarChanged, setAvatarChanged] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);

  const syncFormFields = (userData: any) => {
    setProfile(userData);
    setEditName(userData?.name || "");
    setEditEmail(userData?.email || "");
    setEditPhone(userData?.phone_number || "");
    setPreviewAvatar(userData?.avatar || null);
  };

  const fetchProfile = async () => {
    setLoading(true);
    try {
      const res = await api.getCurrentUser();
      if (res.success && res.data) {
        syncFormFields(res.data);
        auth.setUser(res.data);
      } else {
        const stored = auth.getUser();
        if (stored) syncFormFields(stored);
      }
    } catch {
      const stored = auth.getUser();
      if (stored) syncFormFields(stored);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProfile();
  }, []);

  // Compress & crop image to square data URL for fast upload and storage
  const processImageFile = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      if (!file.type.startsWith("image/")) {
        reject(new Error("File yang dipilih harus berupa gambar (JPG, PNG, WEBP)."));
        return;
      }

      if (file.size > 5 * 1024 * 1024) {
        reject(new Error("Ukuran file gambar maksimal 5MB."));
        return;
      }

      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          const targetSize = 320;
          canvas.width = targetSize;
          canvas.height = targetSize;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(e.target?.result as string);
            return;
          }

          const minDim = Math.min(img.width, img.height);
          const sx = (img.width - minDim) / 2;
          const sy = (img.height - minDim) / 2;

          ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, targetSize, targetSize);
          resolve(canvas.toDataURL("image/jpeg", 0.88));
        };
        img.onerror = () => reject(new Error("Gagal memproses file gambar."));
        img.src = e.target?.result as string;
      };
      reader.onerror = () => reject(new Error("Gagal membaca file gambar."));
      reader.readAsDataURL(file);
    });
  };

  const handleAvatarSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const compressed = await processImageFile(file);
      setPreviewAvatar(compressed);
      setAvatarChanged(true);
      setIsEditing(true);
      setMessage({
        text: "Foto profil baru dipilih. Klik 'Simpan Perubahan' untuk menyimpan.",
        type: "success",
      });
    } catch (err: any) {
      setMessage({
        text: err.message || "Gagal memilih foto profil.",
        type: "error",
      });
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleRemoveAvatar = () => {
    setPreviewAvatar(null);
    setAvatarChanged(true);
    setIsEditing(true);
    setMessage({
      text: "Foto profil akan dihapus. Klik 'Simpan Perubahan' untuk menerapkan.",
      type: "success",
    });
  };

  const handleStartEdit = (focusPassword = false) => {
    setIsEditing(true);
    setMessage(null);
    if (focusPassword) {
      setTimeout(() => passwordInputRef.current?.focus(), 60);
    }
  };

  const handleCancelEdit = () => {
    setIsEditing(false);
    setEditName(profile?.name || "");
    setEditEmail(profile?.email || "");
    setEditPhone(profile?.phone_number || "");
    setEditPassword("");
    setShowPassword(false);
    setPreviewAvatar(profile?.avatar || null);
    setAvatarChanged(false);
    setMessage(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);

    try {
      const payload: any = {
        name: editName,
        email: editEmail,
        phone_number: editPhone,
      };
      if (editPassword) {
        payload.password = editPassword;
      }
      if (avatarChanged) {
        payload.avatar = previewAvatar;
      }

      const res = await api.updateProfile(payload);
      if (res.success && res.data) {
        syncFormFields(res.data);
        auth.setUser(res.data);
        setIsEditing(false);
        setAvatarChanged(false);
        setEditPassword("");
        setShowPassword(false);
        setMessage({ text: "Profil dan pengaturan akun berhasil diperbarui.", type: "success" });
      } else {
        setMessage({ text: res.message || "Gagal memperbarui profil.", type: "error" });
      }
    } catch (err: any) {
      setMessage({ text: err.message || "Gagal memperbarui profil.", type: "error" });
    } finally {
      setSaving(false);
    }
  };

  const roleLabel = formatRoleLabel(profile?.role);
  const companyOrDept = profile?.company_name || profile?.department || "PT Widatra Bhakti";
  const permissionsCount = Array.isArray(profile?.permissions) ? profile.permissions.length : 0;

  return (
    <div className="flex-1 flex flex-col h-full bg-background overflow-hidden relative">
      <Header title="Profil Pengguna" />
      <main className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8">
        <div className="max-w-5xl mx-auto space-y-5">
          {message && (
            <div
              className={cn(
                "px-4 py-3 rounded-xl flex items-center justify-between gap-3 border text-sm font-medium",
                message.type === "success"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                  : "bg-rose-50 border-rose-200 text-rose-800"
              )}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {message.type === "success" ? (
                  <CheckCircle2 size={18} className="shrink-0 text-emerald-600" />
                ) : (
                  <AlertCircle size={18} className="shrink-0 text-rose-600" />
                )}
                <span className="truncate sm:whitespace-normal">{message.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setMessage(null)}
                className="p-1 rounded-lg hover:bg-black/5 cursor-pointer shrink-0"
                aria-label="Tutup pesan"
              >
                <X size={15} />
              </button>
            </div>
          )}

          {/* Hero Profile Card */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
            <div className="bg-linear-to-r from-slate-900 via-slate-800 to-blue-950 h-24 sm:h-28 relative px-5 sm:px-7 pt-4 flex justify-between items-start">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-semibold text-slate-200 backdrop-blur-xs">
                <ShieldCheck size={13} className="text-sky-300" />
                <span>Akun Terverifikasi</span>
              </div>
              <span className="hidden sm:inline-block text-[11px] font-medium text-slate-300/80">
                PT Widatra Bhakti
              </span>
            </div>

            <div className="px-5 sm:px-7 pb-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-11 sm:-mt-12">
                <div className="flex flex-col sm:flex-row sm:items-end gap-4 min-w-0">
                  {/* Avatar + Camera Button */}
                  <div className="relative w-fit shrink-0">
                    <div className="h-22 w-22 sm:h-24 sm:w-24 rounded-2xl bg-slate-50 border-4 border-white shadow-md flex items-center justify-center text-slate-400 overflow-hidden ring-1 ring-slate-200/70">
                      {previewAvatar ? (
                        <img
                          src={previewAvatar}
                          alt={profile?.name || "Foto Profil"}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <User size={40} className="text-slate-400" />
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="absolute -bottom-1.5 -right-1.5 w-8 h-8 bg-slate-900 hover:bg-blue-600 text-white rounded-xl shadow-md border-2 border-white transition-colors cursor-pointer flex items-center justify-center"
                      title="Ubah Foto Profil"
                      aria-label="Ubah Foto Profil"
                    >
                      <Camera size={14} />
                    </button>

                    <input
                      type="file"
                      ref={fileInputRef}
                      onChange={handleAvatarSelect}
                      accept="image/png, image/jpeg, image/jpg, image/webp"
                      className="hidden"
                    />
                  </div>

                  {/* Identity Title */}
                  <div className="min-w-0 pb-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl sm:text-2xl font-bold text-slate-900 truncate">
                        {loading ? "Memuat..." : profile?.name || "Pengguna"}
                      </h2>
                      {!loading && (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200/80">
                          {roleLabel}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-slate-500 mt-0.5 truncate">
                      {companyOrDept}
                      {profile?.email ? ` • ${profile.email}` : ""}
                    </p>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {previewAvatar && (
                    <button
                      type="button"
                      onClick={handleRemoveAvatar}
                      className="min-h-[40px] px-3 py-2 text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Trash2 size={14} />
                      Hapus Foto
                    </button>
                  )}

                  {!isEditing ? (
                    <button
                      type="button"
                      onClick={() => handleStartEdit(false)}
                      className="min-h-[40px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-sm font-semibold flex items-center gap-2 transition-colors shadow-xs cursor-pointer"
                    >
                      <Edit3 size={15} />
                      Edit Profil
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleCancelEdit}
                      className="min-h-[40px] px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-sm font-semibold transition-colors cursor-pointer"
                    >
                      Batal Edit
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Main 2-Column Content */}
          {loading ? (
            <div className="bg-white rounded-2xl border border-slate-200/90 p-12 flex items-center justify-center text-slate-400">
              <Loader2 className="w-6 h-6 animate-spin mr-2" />
              <span className="text-sm font-medium">Memuat data profil...</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left Column: Personal Info / Edit Form */}
              <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6">
                <div className="flex items-center justify-between gap-3 pb-4 mb-5 border-b border-slate-100">
                  <div>
                    <h3 className="text-base sm:text-lg font-bold text-slate-900">
                      {isEditing ? "Perbarui Informasi Pribadi" : "Informasi Pribadi"}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {isEditing
                        ? "Pastikan email dan nomor WhatsApp aktif untuk notifikasi sistem."
                        : "Data identitas akun dan kontak yang terdaftar di sistem."}
                    </p>
                  </div>
                  {avatarChanged && (
                    <span className="text-xs bg-amber-50 text-amber-700 border border-amber-200 px-2.5 py-1 rounded-full font-semibold shrink-0">
                      Foto belum disimpan
                    </span>
                  )}
                </div>

                {isEditing ? (
                  <form onSubmit={handleSave} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                          Nama Lengkap
                        </label>
                        <input
                          type="text"
                          required
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="w-full min-h-[42px] px-3.5 py-2 border border-slate-200 rounded-xl text-sm text-slate-900 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                          Email Akun
                        </label>
                        <input
                          type="email"
                          required
                          value={editEmail}
                          onChange={(e) => setEditEmail(e.target.value)}
                          placeholder="nama@widatra.com"
                          className="w-full min-h-[42px] px-3.5 py-2 border border-slate-200 rounded-xl text-sm text-slate-900 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                          No. Telepon / WhatsApp
                        </label>
                        <input
                          type="text"
                          value={editPhone}
                          onChange={(e) => setEditPhone(e.target.value)}
                          placeholder="08xxxxxxxxxx"
                          className="w-full min-h-[42px] px-3.5 py-2 border border-slate-200 rounded-xl text-sm text-slate-900 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                          Password Baru <span className="font-normal text-slate-400">(Opsional)</span>
                        </label>
                        <div className="relative">
                          <input
                            ref={passwordInputRef}
                            type={showPassword ? "text" : "password"}
                            value={editPassword}
                            onChange={(e) => setEditPassword(e.target.value)}
                            placeholder="Kosongkan jika tidak diganti"
                            className="w-full min-h-[42px] pl-3.5 pr-10 py-2 border border-slate-200 rounded-xl text-sm text-slate-900 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                            aria-label={showPassword ? "Sembunyikan password" : "Lihat password"}
                          >
                            {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                          </button>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1">Minimal 6 karakter jika ingin mengubah password.</p>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-slate-100 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
                      <button
                        type="button"
                        onClick={handleCancelEdit}
                        className="min-h-[44px] px-4 py-2 text-sm font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer transition-colors"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        disabled={saving}
                        className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-xl shadow-xs flex items-center justify-center gap-2 cursor-pointer transition-colors"
                      >
                        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save size={16} />}
                        Simpan Perubahan
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <ProfileInfoTile
                      icon={User}
                      label="Nama Lengkap"
                      value={profile?.name || "-"}
                    />
                    <ProfileInfoTile
                      icon={Mail}
                      label="Email Akun"
                      value={profile?.email || "-"}
                    />
                    <ProfileInfoTile
                      icon={Phone}
                      label="No. Telepon / HP"
                      value={profile?.phone_number || "-"}
                    />
                    <ProfileInfoTile
                      icon={Building}
                      label="Perusahaan / Departemen"
                      value={companyOrDept}
                    />
                    <ProfileInfoTile
                      icon={KeyRound}
                      label="NIP / ID Pengguna"
                      value={profile?.nik || "-"}
                      mono
                    />
                    <ProfileInfoTile
                      icon={ShieldCheck}
                      label="Hak Akses / Role"
                      value={roleLabel}
                      highlight
                    />
                  </div>
                )}
              </div>

              {/* Right Column: Account & Security Summary */}
              <div className="lg:col-span-4 space-y-4">
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
                  <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
                    <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                      <Lock size={16} />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">Keamanan & Akses</h3>
                      <p className="text-xs text-slate-500">Ringkasan otorisasi akun</p>
                    </div>
                  </div>

                  <div className="space-y-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Status Akun</span>
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        Aktif
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Kode Role</span>
                      <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                        {profile?.role?.code || "-"}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Hak Akses Modul</span>
                      <span className="font-semibold text-slate-800">{permissionsCount} izin aktif</span>
                    </div>
                  </div>

                  {!isEditing && (
                    <div className="pt-2 border-t border-slate-100 flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={() => handleStartEdit(true)}
                        className="w-full min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        <Lock size={14} className="text-slate-500" />
                        Ganti Password Akun
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="w-full min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        <Camera size={14} className="text-slate-500" />
                        Ubah Foto Profil
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

interface ProfileInfoTileProps {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  label: string;
  value: string;
  highlight?: boolean;
  mono?: boolean;
}

function ProfileInfoTile({ icon: Icon, label, value, highlight, mono }: ProfileInfoTileProps) {
  return (
    <div
      className={cn(
        "rounded-xl border px-4 py-3 transition-colors",
        highlight
          ? "bg-blue-50/70 border-blue-200/80"
          : "bg-slate-50/70 border-slate-200/80"
      )}
    >
      <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 mb-1">
        <Icon size={13} className={highlight ? "text-blue-600" : "text-slate-400"} />
        <span>{label}</span>
      </div>
      <p
        className={cn(
          "text-sm font-semibold break-words",
          highlight ? "text-blue-800" : "text-slate-900",
          mono && "font-mono"
        )}
      >
        {value}
      </p>
    </div>
  );
}
