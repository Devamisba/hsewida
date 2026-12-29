import { useState, useEffect, useRef, useMemo, type FormEvent } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import { 
  Camera, 
  ArrowLeft,
  Check,
  RotateCcw,
  X,
  Calendar,
  Clock,
  User,
  ShieldCheck,
  CheckCircle2,
  ClipboardCheck,
  History,
  Inbox,
  AlertTriangle,
  Lock,
  LogIn,
  ChevronDown,
  ChevronLeft,
  ChevronRight
} from "lucide-react";
import { cn, parseLocalDate } from "@/lib/utils";
import { api, SafetyFacility } from "@/services/api";
import { PLANT_CENTER, syncGeofenceFromSettingsMap } from "@/utils/facilityCoordinates";
import { auth } from "@/lib/auth";
import { showSystemAlert } from "@/components/SystemAlertModal";
import { isChecklistItemPassed } from "@/utils/facilityChecklist";

type ViewMode = "CHOICE" | "PENGECEKAN";

const formatDateTime = (dateStr?: string | null) => {
  if (!dateStr) return "-";
  try {
    const d = parseLocalDate(dateStr);
    if (!d || isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }) + " WIB";
  } catch {
    return dateStr;
  }
};

interface CategoryInspectionConfig {
  title: string;
  subtitle: string;
  badge: string;
  isConsumable: boolean;
  params: {
    id: "tbg" | "slg" | "nozz" | "sgl" | "lev" | string;
    num: number;
    title: string;
    desc: string;
    passLabel: string;
    failLabel: string;
  }[];
}

const CATEGORY_CONFIG: Record<string, CategoryInspectionConfig> = {
  apar: {
    title: "Pemeriksaan APAR",
    subtitle: "Pemeriksaan fisik 5 parameter standar APAR",
    badge: "APAR",
    isConsumable: true,
    params: [
      { id: "tbg", num: 1, title: "Fisik Tabung", desc: "Bebas karat, penyok & keropos", passLabel: "Baik", failLabel: "Rusak" },
      { id: "slg", num: 2, title: "Selang (Hose)", desc: "Fleksibel, tidak retak/getas", passLabel: "Baik", failLabel: "Rusak" },
      { id: "nozz", num: 3, title: "Corong / Nozzle", desc: "Bersih, tidak tersumbat/buntu", passLabel: "Baik", failLabel: "Rusak" },
      { id: "sgl", num: 4, title: "Segel & Safety Pin", desc: "Kawat/plastik segel masih utuh", passLabel: "Utuh", failLabel: "Putus" },
      { id: "lev", num: 5, title: "Indikator Tekanan", desc: "Jarum berada di zona hijau", passLabel: "Hijau", failLabel: "Merah" },
    ],
  },
  hydrant: {
    title: "Pemeriksaan Hydrant",
    subtitle: "Pemeriksaan fisik 5 parameter standar Hydrant",
    badge: "Hydrant",
    isConsumable: false,
    params: [
      { id: "hydrant_box", num: 1, title: "Box / Pilar Hydrant", desc: "Bersih, tertutup rapi & tidak terhalang", passLabel: "Baik", failLabel: "Rusak" },
      { id: "hydrant_hose", num: 2, title: "Selang Pemadam (Hose)", desc: "Tergulung rapi, fleksibel & tidak bocor", passLabel: "Baik", failLabel: "Rusak" },
      { id: "hydrant_nozzle", num: 3, title: "Nozzle & Coupling", desc: "Kopling terpasang presisi, tidak aus", passLabel: "Baik", failLabel: "Rusak" },
      { id: "hydrant_valve", num: 4, title: "Kran Utama (Main Valve)", desc: "Dapat diputar lancar & tidak rembes", passLabel: "Lancar", failLabel: "Macet" },
      { id: "hydrant_pressure", num: 5, title: "Tekanan Air (Pressure)", desc: "Tekanan air siap pakai & gauge normal", passLabel: "Normal", failLabel: "Drop" },
    ],
  },
  p3k: {
    title: "Pemeriksaan Kotak P3K",
    subtitle: "Pemeriksaan kelengkapan 21 item standar Kotak P3K",
    badge: "Kotak P3K",
    isConsumable: true,
    params: [
      { id: "p3k_kasa_steril", num: 1, title: "Kasa Steril", desc: "Standar: 20 Pcs (Steril, belum terbuka, bersih)", passLabel: "Lengkap", failLabel: "Kurang" },
      { id: "p3k_perban_5cm", num: 2, title: "Perban (Lebar 5 cm)", desc: "Standar: 2 Roll (Lebar 5 cm, gulungan utuh)", passLabel: "Lengkap", failLabel: "Kurang" },
      { id: "p3k_perban_10cm", num: 3, title: "Perban (Lebar 10 cm)", desc: "Standar: 2 Roll (Lebar 10 cm, gulungan utuh)", passLabel: "Lengkap", failLabel: "Kurang" },
      { id: "p3k_plester_roll", num: 4, title: "Plaster Roll (Lebar 1,25 cm)", desc: "Standar: 2 Roll (Lebar 1,25 cm, perekat baik)", passLabel: "Lengkap", failLabel: "Kurang" },
      { id: "p3k_plester_cepat", num: 5, title: "Plester Cepat", desc: "Standar: 10 Pcs (Plester cepat siap pakai)", passLabel: "Lengkap", failLabel: "Kurang" },
      { id: "p3k_kapas_25g", num: 6, title: "Kapas (25 gram)", desc: "Standar: 1 Roll (Kapas putih 25 gram utuh)", passLabel: "Lengkap", failLabel: "Kurang" },
      { id: "p3k_mittela", num: 7, title: "Kain Segitiga / Mittela", desc: "Standar: 1 Pcs (Kain segitiga pembalut bersih)", passLabel: "Lengkap", failLabel: "Kurang" },
      { id: "p3k_gunting", num: 8, title: "Gunting", desc: "Standar: 1 Pcs (Gunting perban tajam & bersih)", passLabel: "Lengkap", failLabel: "Kurang" },
      { id: "p3k_peniti", num: 9, title: "Peniti", desc: "Standar: 12 Pcs (Peniti pengait utuh & tidak berkarat)", passLabel: "Lengkap", failLabel: "Kurang" },
      { id: "p3k_handscone", num: 10, title: "Handscone", desc: "Standar: 2 Pasang (Sarung tangan medis bersih)", passLabel: "Lengkap", failLabel: "Kurang" },
      { id: "p3k_masker", num: 11, title: "Masker", desc: "Standar: 2 Pcs (Masker medis 3 ply)", passLabel: "Lengkap", failLabel: "Kurang" },
      { id: "p3k_pinset", num: 12, title: "Pinset", desc: "Standar: 1 Pcs (Pinset penjepit steril & presisi)", passLabel: "Lengkap", failLabel: "Kurang" },
      { id: "p3k_senter", num: 13, title: "Lampu Senter", desc: "Standar: 1 Pcs (Lampu senter baterai aktif)", passLabel: "Lengkap", failLabel: "Kurang" },
      { id: "p3k_cuci_mata", num: 14, title: "Gelas Cuci Mata", desc: "Standar: 1 Pcs (Gelas cuci mata bersih & higienis)", passLabel: "Lengkap", failLabel: "Kurang" },
      { id: "p3k_kantong_plastik", num: 15, title: "Kantong Plastik Bersih", desc: "Standar: 1 Pcs (Kantong plastik pembungkus limbah)", passLabel: "Lengkap", failLabel: "Kurang" },
      { id: "p3k_aquades", num: 16, title: "Aquades (100 ml lar. Saline)", desc: "Standar: 1 Pcs (Larutan saline 100 ml belum expired)", passLabel: "Lengkap", failLabel: "Kurang" },
      { id: "p3k_povidon_iodin", num: 17, title: "Povidon Iodin (60 ml)", desc: "Standar: 1 Botol (Povidon iodin 60 ml belum expired)", passLabel: "Lengkap", failLabel: "Kurang" },
      { id: "p3k_alkohol", num: 18, title: "Alkohol 70%", desc: "Standar: 1 Botol (Alkohol 70% isi penuh)", passLabel: "Lengkap", failLabel: "Kurang" },
      { id: "p3k_panduan", num: 19, title: "Buku Panduan P3K", desc: "Standar: 1 Pcs (Buku panduan P3K di tempat kerja)", passLabel: "Lengkap", failLabel: "Kurang" },
      { id: "p3k_catatan", num: 20, title: "Buku Catatan", desc: "Standar: 1 Pcs (Buku catatan pemakaian obat P3K)", passLabel: "Lengkap", failLabel: "Kurang" },
      { id: "p3k_daftar_isi", num: 21, title: "Daftar Isi Kotak P3K", desc: "Standar: 1 Pcs (Daftar lembar isi kotak P3K terpasang)", passLabel: "Lengkap", failLabel: "Kurang" },
    ],
  },
  assembly_point: {
    title: "Pemeriksaan Assembly Point",
    subtitle: "Pemeriksaan kelayakan area & rambu Assembly Point",
    badge: "Assembly Point",
    isConsumable: false,
    params: [
      { id: "assembly_sign", num: 1, title: "Papan Rambu Kumpul", desc: "Jelas terbaca, tegak lurus & kokoh", passLabel: "Jelas", failLabel: "Rusak" },
      { id: "assembly_access", num: 2, title: "Jalur Akses Evakuasi", desc: "Bebas rintangan, material atau kendaraan", passLabel: "Bebas", failLabel: "Terhalang" },
      { id: "assembly_area", num: 3, title: "Kebersihan Area", desc: "Permukaan rata, bersih, bebas genangan/licin", passLabel: "Bersih", failLabel: "Kotor" },
      { id: "assembly_light", num: 4, title: "Penerangan Darurat", desc: "Lampu area malam/darurat berfungsi terang", passLabel: "Menyala", failLabel: "Mati" },
      { id: "assembly_marking", num: 5, title: "Marka Batas Kumpul", desc: "Garis batas kumpul cat hijau/kuning terlihat jelas", passLabel: "Jelas", failLabel: "Pudar" },
    ],
  },
  safety_mirror: {
    title: "Pemeriksaan Safety Mirror",
    subtitle: "Pemeriksaan cermin cembung tikungan / blindspot",
    badge: "Safety Mirror",
    isConsumable: false,
    params: [
      { id: "mirror_glass", num: 1, title: "Kebersihan Cermin", desc: "Bening, bebas debu pekat, lumpur & minyak", passLabel: "Bening", failLabel: "Buram" },
      { id: "mirror_angle", num: 2, title: "Sudut Pandang (Angle)", desc: "Mengarah tepat ke blindspot persimpangan", passLabel: "Tepat", failLabel: "Bergeser" },
      { id: "mirror_bracket", num: 3, title: "Braket & Tiang", desc: "Baut kencang, tiang tegak & tidak goyang", passLabel: "Kokoh", failLabel: "Goyang" },
      { id: "mirror_frame", num: 4, title: "Fisik Cermin & Topi", desc: "Tidak retak, pecah, ataupun berkarat parah", passLabel: "Utuh", failLabel: "Retak" },
      { id: "mirror_clearance", num: 5, title: "Bebas Halangan", desc: "Tidak tertutup dahan pohon, spanduk atau barang", passLabel: "Bebas", failLabel: "Terhalang" },
    ],
  },
  emergency_door: {
    title: "Pemeriksaan Pintu Emergency",
    subtitle: "Pemeriksaan jalur evakuasi & Pintu Emergency",
    badge: "Pintu Emergency",
    isConsumable: false,
    params: [
      { id: "door_panic_bar", num: 1, title: "Mekanisme Panic Bar", desc: "Buka mudah sekali tekan dari arah dalam", passLabel: "Lancar", failLabel: "Macet" },
      { id: "door_lock_free", num: 2, title: "Bebas Gembok & Kunci", desc: "Tidak terhalang gembok saat jam operasional", passLabel: "Bebas", failLabel: "Terkunci" },
      { id: "door_exit_sign", num: 3, title: "Lampu Exit Sign", desc: "Lampu tanda keluar hijau darurat menyala", passLabel: "Menyala", failLabel: "Mati" },
      { id: "door_corridor", num: 4, title: "Akses Koridor Keluar", desc: "Area depan dan belakang pintu bebas barang", passLabel: "Lapang", failLabel: "Terhalang" },
      { id: "door_closer", num: 5, title: "Daun Pintu & Closer", desc: "Engsel presisi, door closer menutup rapat otomatis", passLabel: "Rapat", failLabel: "Rusak" },
    ],
  },
};

const getCategoryConfig = (category?: string): CategoryInspectionConfig => {
  const cat = (category || "apar").toLowerCase().trim();
  if (cat === "titik_kumpul") return CATEGORY_CONFIG.assembly_point;
  if (cat === "pintu_darurat") return CATEGORY_CONFIG.emergency_door;
  return CATEGORY_CONFIG[cat] || CATEGORY_CONFIG.apar;
};

const MONTHS_LIST = [
  { index: 0, short: "Jan", name: "Januari" },
  { index: 1, short: "Feb", name: "Februari" },
  { index: 2, short: "Mar", name: "Maret" },
  { index: 3, short: "Apr", name: "April" },
  { index: 4, short: "Mei", name: "Mei" },
  { index: 5, short: "Jun", name: "Juni" },
  { index: 6, short: "Jul", name: "Juli" },
  { index: 7, short: "Agu", name: "Agustus" },
  { index: 8, short: "Sep", name: "September" },
  { index: 9, short: "Okt", name: "Oktober" },
  { index: 10, short: "Nov", name: "November" },
  { index: 11, short: "Des", name: "Desember" },
];

export default function AparScanPage() {
  const { code } = useParams<{ code: string }>();
  const navigate = useNavigate();

  const isAuthenticated = auth.isAuthenticated();
  const user = auth.getUser();
  const userRole = (auth.getRole() || user?.role?.code || "").toLowerCase().trim();
  const targetDashboard = !isAuthenticated 
    ? "/login" 
    : (["admin", "hse", "pic_k3"].includes(userRole) ? "/monitoring" : "/dashboard");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [facility, setFacility] = useState<SafetyFacility | null>(null);
  const [isRefillQueue, setIsRefillQueue] = useState<boolean>(false);
  const [totalInspections, setTotalInspections] = useState<number>(0);

  // Modal Otorisasi Login jika belum login saat klik Mulai Pemeriksaan
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);

  // Current View Mode (CHOICE = Kartu & Riwayat Utama, PENGECEKAN = Form Lapangan)
  const [viewMode, setViewMode] = useState<ViewMode>("CHOICE");
  const categoryConfig = getCategoryConfig(facility?.category);

  // Filter Kalender Tahunan & Pilihan Bulan
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(() => currentYear);
  const [selectedMonthIndex, setSelectedMonthIndex] = useState<number | null>(null);
  const [isFilterOpen, setIsFilterOpen] = useState<boolean>(false);

  // Daftar tahun yang tersedia (fleksibel & luas: minimal 2020 s/d currentYear + 2, plus seluruh tahun riwayat di DB)
  const availableYears = useMemo(() => {
    const yearSet = new Set<number>();
    const minDefault = Math.min(2020, currentYear - 6);
    const maxDefault = currentYear + 2;
    for (let y = minDefault; y <= maxDefault; y++) {
      yearSet.add(y);
    }

    if (facility?.inspections && Array.isArray(facility.inspections)) {
      facility.inspections.forEach((insp: any) => {
        const d = parseLocalDate(insp.created_at || insp.inspection_date);
        if (d && !isNaN(d.getFullYear())) {
          yearSet.add(d.getFullYear());
        }
      });
    }

    yearSet.add(selectedYear);

    return Array.from(yearSet).sort((a, b) => b - a); // Urut dari tahun terbaru (2028, 2027, 2026, 2025, ...)
  }, [facility?.inspections, currentYear, selectedYear]);

  // Pemetaan inspeksi berdasarkan bulan (0 s/d 11) untuk tahun yang dipilih
  const yearInspectionsByMonth = useMemo(() => {
    const map: Record<number, any[]> = {};
    for (let i = 0; i < 12; i++) {
      map[i] = [];
    }

    if (facility?.inspections && Array.isArray(facility.inspections)) {
      facility.inspections.forEach((insp: any) => {
        const d = parseLocalDate(insp.created_at || insp.inspection_date);
        if (d && !isNaN(d.getFullYear()) && d.getFullYear() === selectedYear) {
          const m = d.getMonth();
          map[m].push(insp);
        }
      });
    }

    return map;
  }, [facility?.inspections, selectedYear]);

  // Jumlah bulan yang sudah diinspeksi pada tahun yang dipilih
  const inspectedMonthsCount = useMemo(() => {
    let count = 0;
    for (let i = 0; i < 12; i++) {
      if (yearInspectionsByMonth[i]?.length > 0) {
        count++;
      }
    }
    return count;
  }, [yearInspectionsByMonth]);

  // Helper untuk menentukan status warna dan label pada kotak bulan
  const getMonthStatus = (inspections: any[]) => {
    if (!inspections || inspections.length === 0) {
      return {
        type: "EMPTY" as const,
        label: "Belum Diperiksa",
        shortLabel: "-",
        badgeColor: "bg-slate-100 text-slate-500 border-slate-200",
        cellBg: "bg-slate-50/70 border-slate-200 text-slate-400 hover:bg-slate-100/70",
        activeRing: "ring-2 ring-slate-800 border-slate-400",
        dotColor: "bg-slate-300",
        textColor: "text-slate-400",
      };
    }

    // Ambil inspeksi terbaru di bulan tersebut
    const latestInsp = inspections[0];
    const isAlreadyPassed = String(latestInsp.result_status || "").toLowerCase() === "pass";
    const results = Array.isArray(latestInsp.checklist_results) ? latestInsp.checklist_results : [];

    const hasDamage = !isAlreadyPassed && (
      latestInsp.overall_condition === "DAMAGED" ||
      String(latestInsp.result_status || "").toLowerCase() === "fail" ||
      results.some((r: any) => !isChecklistItemPassed(r))
    );

    const isVerified = latestInsp.inspection_stage === "PIC_VERIFIED" || latestInsp.verification_status === "VERIFIED";

    if (hasDamage) {
      return {
        type: "FAIL" as const,
        label: "Rusak / Perlu Atensi",
        shortLabel: "Rusak",
        badgeColor: "bg-rose-100 text-rose-800 border-rose-200",
        cellBg: "bg-rose-50/50 border-rose-200 text-rose-800 hover:bg-rose-100/50",
        activeRing: "ring-2 ring-rose-500 border-rose-400",
        dotColor: "bg-rose-500",
        textColor: "text-rose-700",
      };
    }

    if (!isVerified) {
      return {
        type: "PENDING" as const,
        label: "Menunggu Verifikasi Safety Officer",
        shortLabel: "Verif Safety Officer",
        badgeColor: "bg-amber-100 text-amber-800 border-amber-200",
        cellBg: "bg-amber-50/50 border-amber-200 text-amber-800 hover:bg-amber-100/50",
        activeRing: "ring-2 ring-amber-500 border-amber-400",
        dotColor: "bg-amber-500",
        textColor: "text-amber-700",
      };
    }

    return {
      type: "PASS" as const,
      label: "Aman / Baik",
      shortLabel: "Aman",
      badgeColor: "bg-emerald-100 text-emerald-800 border-emerald-200",
      cellBg: "bg-emerald-50/50 border-emerald-200 text-emerald-800 hover:bg-emerald-100/50",
      activeRing: "ring-2 ring-emerald-500 border-emerald-400",
      dotColor: "bg-emerald-500",
      textColor: "text-emerald-700",
    };
  };

  // --- FORM 1: Petugas HSE State ---
  const [petugasName, setPetugasName] = useState<string>(() => user?.name || "");
  const [tbg, setTbg] = useState<boolean>(true);
  const [slg, setSlg] = useState<boolean>(true);
  const [nozz, setNozz] = useState<boolean>(true);
  const [sgl, setSgl] = useState<boolean>(true);
  const [lev, setLev] = useState<boolean>(true);
  const [notes, setNotes] = useState<string>("");
  const [damageDescriptions, setDamageDescriptions] = useState<Record<string, string>>({});
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);
  const [submittingPetugas, setSubmittingPetugas] = useState<boolean>(false);
  const [petugasSubmitted, setPetugasSubmitted] = useState<boolean>(false);

  // Dynamic Checklist Master Data
  const [dynamicChecklists, setDynamicChecklists] = useState<any[] | null>(null);
  const [paramAnswers, setParamAnswers] = useState<Record<string, boolean>>({});

  const handleParamChange = (paramId: string, isPass: boolean) => {
    setParamAnswers(prev => ({
      ...prev,
      [paramId]: isPass,
    }));

    if (paramId === "tbg") setTbg(isPass);
    if (paramId === "slg") setSlg(isPass);
    if (paramId === "nozz") setNozz(isPass);
    if (paramId === "sgl") setSgl(isPass);
    if (paramId === "lev") setLev(isPass);

    if (isPass) {
      setDamageDescriptions(prev => {
        const next = { ...prev };
        delete next[paramId];
        return next;
      });
    }
  };

  const handleDamageDescChange = (paramId: string, value: string) => {
    setDamageDescriptions(prev => ({
      ...prev,
      [paramId]: value,
    }));
  };

  // --- Live Camera Elements (Realtime Only - No Gallery Upload) ---
  const [isLiveCameraOpen, setIsLiveCameraOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [currentGps, setCurrentGps] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const fetchAparData = async () => {
    if (!code) {
      setError("Kode fasilitas keselamatan tidak valid.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await api.getAparByScanCode(code);
      if (res.success && res.data) {
        setFacility(res.data.facility);
        setIsRefillQueue(!!res.data.is_refill_queue);
        setTotalInspections(res.data.total_inspections ?? res.data.facility?.inspections_count ?? (res.data.facility?.inspections?.length || 0));

        // Load dynamic checklist parameters for this facility category
        const cat = res.data.facility?.category || "apar";
        api.getCategoryChecklistsPublic(cat)
          .then(cRes => {
            if (cRes?.success && Array.isArray(cRes.data) && cRes.data.length > 0) {
              setDynamicChecklists(cRes.data);
              const initAnswers: Record<string, boolean> = {};
              cRes.data.forEach((tpl: any) => {
                initAnswers[tpl.param_code] = true;
              });
              setParamAnswers(initAnswers);
            }
          })
          .catch(() => {
            // Keep dynamicChecklists as null to gracefully use CATEGORY_CONFIG
          });


      } else {
        setError(res.message || "Data fasilitas keselamatan tidak ditemukan.");
      }
    } catch (err: any) {
      setError(err.message || "Gagal memuat informasi fasilitas keselamatan.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAparData();
    api.getSettings()
      .then(res => {
        if (res?.success && res.data?.map) {
          syncGeofenceFromSettingsMap(res.data.map);
        }
      })
      .catch(() => {});
  }, [code]);

  useEffect(() => {
    return () => {
      stopLiveCamera();
    };
  }, []);

  // Deteksi intent auto-start pasca-login (action=start)
  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    if (searchParams.get("action") === "start" && auth.isAuthenticated()) {
      if (auth.hasPermission("monitoring.inspections.create")) {
        setViewMode("PENGECEKAN");
        setPetugasSubmitted(false);
        if (user?.name) {
          setPetugasName(user.name);
        }
      }
      // Bersihkan URL tanpa refresh agar rapi
      window.history.replaceState({}, document.title, window.location.pathname);
    } else if (auth.isAuthenticated() && user?.name && !petugasName) {
      setPetugasName(user.name);
    }
  }, [code, user?.name]);

  // --- BUTTON CLICKS FROM CHOICE MENU ---
  const handleSelectPengecekan = () => {
    if (!isAuthenticated) {
      setAuthModalOpen(true);
      return;
    }
    if (!auth.hasPermission("monitoring.inspections.create")) {
      showSystemAlert({
        variant: "denied",
        title: "Akses Dibatasi (View Only)",
        message: "Akses ditolak: Role Anda tidak memiliki izin melakukan inspeksi K3 (hanya View Only).",
      });
      return;
    }
    if (user?.name && !petugasName) {
      setPetugasName(user.name);
    }
    setCapturedPhoto(null);
    setPetugasSubmitted(false);
    setViewMode("PENGECEKAN");
  };

  const handleProceedToLogin = () => {
    const returnUrl = `/scan/apar/${code}?action=start`;
    sessionStorage.setItem("hse_login_redirect", returnUrl);
    navigate(`/login?redirect=${encodeURIComponent(returnUrl)}`);
  };

  // --- CAMERA HANDLERS (STRICT REALTIME ONLY - NO GALLERY UPLOAD) ---
  const startLiveCamera = async () => {
    setCameraError(null);

    // Ambil koordinat GPS saat kamera mulai dibuka
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setCurrentGps({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
          });
        },
        () => {
          // Fallback ke koordinat default pabrik jika GPS browser ditolak
          setCurrentGps({
            lat: PLANT_CENTER.lat,
            lng: PLANT_CENTER.lng,
            accuracy: 5.0,
          });
        },
        { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
      );
    }

    try {
      setIsLiveCameraOpen(true);
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (err: any) {
      setCameraError("Tidak dapat mengakses kamera. Pastikan izin kamera aktif pada browser.");
      setIsLiveCameraOpen(false);
    }
  };

  const stopLiveCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setIsLiveCameraOpen(false);
  };

  const takeSnapshotFromVideo = () => {
    if (!videoRef.current) return;

    const video = videoRef.current;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext("2d");

    if (ctx) {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const width = canvas.width;
      const height = canvas.height;
      const bannerHeight = Math.max(90, Math.floor(height * 0.22));

      // 2. Render Gradient Background hitam transparan di bagian bawah
      const gradient = ctx.createLinearGradient(0, height - bannerHeight, 0, height);
      gradient.addColorStop(0, "rgba(0, 0, 0, 0)");
      gradient.addColorStop(0.3, "rgba(0, 0, 0, 0.75)");
      gradient.addColorStop(1, "rgba(0, 0, 0, 0.94)");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, height - bannerHeight, width, bannerHeight);

      // 3. Render teks watermark digital resmi K3
      const now = new Date();
      const dateStr = now.toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }) + " WIB";

      const latStr = currentGps ? currentGps.lat.toFixed(6) : "-7.644263";
      const lngStr = currentGps ? currentGps.lng.toFixed(6) : "112.694194";
      const accStr = currentGps ? `±${Math.round(currentGps.accuracy)}m` : "±3m";

      const fontSizePrimary = Math.max(15, Math.floor(width * 0.022));
      const fontSizeSecondary = Math.max(12, Math.floor(width * 0.016));

      ctx.fillStyle = "#fbbf24"; // Gold Amber
      ctx.font = `bold ${fontSizePrimary}px sans-serif`;
      ctx.fillText(PLANT_CENTER.name.toUpperCase(), 20, height - bannerHeight + fontSizePrimary + 12);

      ctx.fillStyle = "#ffffff";
      ctx.font = `600 ${fontSizeSecondary}px sans-serif`;
      ctx.fillText(`${dateStr}  |  GPS: ${latStr}, ${lngStr} (${accStr})`, 20, height - bannerHeight + fontSizePrimary + fontSizeSecondary + 20);

      ctx.fillStyle = "#67e8f9"; // Cyan
      ctx.font = `500 ${fontSizeSecondary}px monospace`;
      ctx.fillText(`Unit: ${facility?.code || code} (${categoryConfig.badge} - ${facility?.area_zone || "Area Pabrik"})  |  REALTIME CAMERA AUDIT`, 20, height - bannerHeight + fontSizePrimary + (fontSizeSecondary * 2) + 28);

      const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
      setCapturedPhoto(dataUrl);
    }
    stopLiveCamera();
  };

  // --- SUBMIT FORM 1 (Petugas HSE) ---
  const activeInspectionParams = useMemo(() => {
    if (dynamicChecklists && dynamicChecklists.length > 0) {
      return dynamicChecklists.map((item, idx) => {
        const cleanTitle = (item.title || "").replace(/^\d+[\.\s\-]+/, "").trim();
        return {
          id: item.param_code,
          code: item.badge_code || item.param_code.substring(0, 3).toUpperCase(),
          num: idx + 1,
          title: `${idx + 1}. ${cleanTitle}`,
          desc: item.description || "",
          passLabel: item.pass_label || "Baik",
          failLabel: item.fail_label || "Rusak",
          isCritical: !!item.is_critical,
        };
      });
    }
    return categoryConfig.params.map((p, idx) => {
      const cleanTitle = (p.title || "").replace(/^\d+[\.\s\-]+/, "").trim();
      return {
        ...p,
        num: idx + 1,
        title: `${idx + 1}. ${cleanTitle}`,
        code: p.id.toUpperCase(),
        isCritical: false,
      };
    });
  }, [dynamicChecklists, categoryConfig]);

  const handlePetugasSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!code) return;

    if (!petugasName.trim()) {
      showSystemAlert({ variant: "warning", title: "Nama Petugas Kosong", message: "Silakan ketik nama petugas pemeriksa." });
      return;
    }

    // Identifikasi parameter yang ditandai rusak
    const damagedParams = activeInspectionParams.filter(param => {
      const isGood = paramAnswers[param.id] !== undefined
        ? paramAnswers[param.id]
        : (param.id === "tbg" ? tbg
        : param.id === "slg" ? slg
        : param.id === "nozz" ? nozz
        : param.id === "sgl" ? sgl
        : param.id === "lev" ? lev
        : true);
      return !isGood;
    });

    // Validasi deskripsi kerusakan per item yang rusak
    if (damagedParams.length > 0) {
      for (const p of damagedParams) {
        const desc = (damageDescriptions[p.id] || "").trim();
        if (desc.length < 3) {
          const cleanName = p.title.replace(/^\d+\.\s*/, "");
          showSystemAlert({
            variant: "warning",
            title: "Deskripsi Kerusakan Diperlukan",
            message: `Mohon lengkapi Deskripsi Kerusakan untuk "${cleanName}" (minimal 3 karakter).`,
          });
          return;
        }
      }
    }

    // Validasi wajib foto bukti fisik lapangan
    if (!capturedPhoto) {
      showSystemAlert({
        variant: "warning",
        title: "Foto Bukti Diperlukan",
        message: "Silakan ambil Foto Bukti Fisik Lapangan menggunakan kamera realtime sebelum menyimpan hasil pengecekan.",
      });
      return;
    }

    // Susun catatan akhir secara cerdas
    let compiledNotes = notes.trim();
    if (damagedParams.length > 0) {
      const damageDetails = damagedParams.map(p => {
        const cleanName = p.title.replace(/^\d+\.\s*/, "");
        const desc = damageDescriptions[p.id].trim();
        return `[${cleanName} - ${p.failLabel}]: ${desc}`;
      }).join("; ");

      if (compiledNotes) {
        compiledNotes = `${damageDetails}. Catatan tambahan: ${compiledNotes}`;
      } else {
        compiledNotes = damageDetails;
      }
    } else {
      if (!compiledNotes) {
        compiledNotes = `Kondisi fisik dan fungsi ${categoryConfig.badge} dalam keadaan baik, normal, dan siap digunakan.`;
      }
    }

    const checklistResults = activeInspectionParams.map(p => {
      const isGood = paramAnswers[p.id] !== undefined
        ? paramAnswers[p.id]
        : (p.id === "tbg" ? tbg
        : p.id === "slg" ? slg
        : p.id === "nozz" ? nozz
        : p.id === "sgl" ? sgl
        : p.id === "lev" ? lev
        : true);
      return {
        id: p.id,
        code: p.code,
        label: p.title.replace(/^\d+\.\s*/, ""),
        passed: isGood,
        jawaban: isGood ? p.passLabel : p.failLabel,
        damage_description: isGood ? null : (damageDescriptions[p.id] || null),
      };
    });

    setSubmittingPetugas(true);
    try {
      const payload = {
        inspector_name: petugasName.trim(),
        notes: compiledNotes,
        checklist_results: checklistResults,
        tbg,
        slg,
        nozz,
        sgl,
        lev,
        foto_bukti: capturedPhoto || undefined,
        latitude: currentGps?.lat,
        longitude: currentGps?.lng,
        accuracy: currentGps?.accuracy,
        is_plant_geofence_valid: true,
        is_facility_geofence_valid: true,
        is_camera_realtime: true,
      };

      const res = await api.submitPetugasInspection(code, payload);
      if (res.success) {
        setPetugasSubmitted(true);
        await fetchAparData();
        setNotes("");
        setDamageDescriptions({});
        setParamAnswers({});
        if (typeof window !== "undefined") {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      } else {
        showSystemAlert(res.message || "Gagal menyimpan hasil inspeksi.");
      }
    } catch (err: any) {
      showSystemAlert(err.message || "Terjadi kesalahan saat menyimpan inspeksi.");
    } finally {
      setSubmittingPetugas(false);
    }
  };

  // --- RENDER ---
  return (
    <div className="min-h-screen bg-slate-100 flex flex-col justify-between p-4 sm:p-6 font-sans">
      
      {/* Container Utama */}
      <div className="max-w-md w-full mx-auto bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden flex-1 flex flex-col">
        
        {/* Header Bersih */}
        <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-white">
          <div>
            <div className="text-[10px] uppercase font-bold tracking-wider text-slate-400">PT WIDATRA BHAKTI</div>
            <h1 className="text-sm font-bold text-slate-800">{categoryConfig.title}</h1>
          </div>
          <Link
            to={targetDashboard}
            className="text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 px-2.5 py-1 rounded transition border border-slate-200 cursor-pointer"
            title={isAuthenticated ? "Kembali ke Dashboard K3" : "Masuk ke Akun Portal HSE"}
          >
            Dashboard K3
          </Link>
        </div>

        {/* Loading State */}
        {loading && (
          <div className="p-12 text-center text-xs text-slate-500">
            <div className="inline-block animate-spin rounded-full h-6 w-6 border-b-2 border-slate-800 mb-2"></div>
            <div>Memuat data fasilitas {code}...</div>
          </div>
        )}

        {/* Error State */}
        {error && !loading && (
          <div className="p-6 text-center text-xs space-y-4">
            <div className="p-3 bg-red-50 text-red-700 border border-red-200 rounded">
              {error}
            </div>
            <Link
              to={targetDashboard}
              className="inline-block text-xs font-semibold text-slate-900 underline cursor-pointer"
            >
              {isAuthenticated ? "Kembali ke Halaman Monitoring" : "Masuk ke Portal HSE"}
            </Link>
          </div>
        )}

        {/* Konten Utama */}
        {!loading && !error && facility && (
          <div>
            
            {/* Kartu Identitas APAR Sederhana */}
            <div className="p-4 border-b border-slate-200 bg-slate-50">
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-xs font-bold text-slate-500 uppercase tracking-wide">
                    {facility.area_zone || "Zona Pabrik"}
                  </div>
                  <div className="text-xl font-bold text-slate-900 mt-0.5">
                    {facility.code}
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    {facility.location?.name || "Lokasi tidak tercatat"}
                  </div>
                </div>
                
                <div className="text-right text-xs">
                  <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                    (facility.calculated_status === "AMAN" || facility.calculated_status === "BAIK") 
                      ? "bg-emerald-50 text-emerald-700 border-emerald-300" 
                      : "bg-rose-50 text-rose-700 border-rose-300"
                  }`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${(facility.calculated_status === "AMAN" || facility.calculated_status === "BAIK") ? "bg-emerald-500" : "bg-rose-500"}`} />
                    {(facility.calculated_status === "AMAN" || facility.calculated_status === "BAIK") 
                      ? (categoryConfig.isConsumable ? "Media Aman" : "Kondisi Baik") 
                      : (categoryConfig.isConsumable ? "Perlu Refill" : "Perlu Atensi")}
                  </span>
                  <div className="text-[11px] text-slate-500 mt-1 font-mono">
                    {categoryConfig.isConsumable 
                      ? `Exp: ${facility.consumable_cycle?.expired_at || "-"}`
                      : `Interval: ${facility.condition_schedule?.interval_pemeriksaan_hari || 30} Hari`}
                  </div>
                </div>
              </div>

              <div className="text-xs text-slate-500 mt-2 pt-2 border-t border-slate-200 flex justify-between items-center flex-wrap gap-1">
                <span>
                  Kategori: <strong>{categoryConfig.badge}</strong>
                  {facility.specifications?.type ? ` • ${facility.specifications.type}` : ""}
                  {facility.specifications?.capacity ? ` (${facility.specifications.capacity})` : ""}
                </span>
                {isRefillQueue && <span className="text-amber-700 font-semibold">Antrean Refill</span>}
              </div>


            </div>

            {/* ======================================================== */}
            {/* VIEW 1: RINGKASAN FASILITAS, AKSI PEMERIKSAAN & RIWAYAT   */}
            {/* ======================================================== */}
            {viewMode === "CHOICE" && (
              <div className="p-4 sm:p-5 space-y-5">
                
                {/* 1. Tombol Tindakan Tunggal: Pemeriksaan Fisik Lapangan */}
                {(!isAuthenticated || auth.hasPermission("monitoring.inspections.create")) ? (
                  <div>
                    <button
                      type="button"
                      onClick={handleSelectPengecekan}
                      className="w-full py-3.5 px-4 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-sm font-bold text-center transition shadow-md cursor-pointer active:scale-98 flex items-center justify-center gap-3"
                    >
                      <div className="w-9 h-9 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                        <ClipboardCheck size={20} />
                      </div>
                      <div className="text-left flex-1">
                        <div className="text-sm font-bold text-white">Mulai Pemeriksaan Lapangan</div>
                        <div className="text-[11px] font-normal text-slate-300">
                          {categoryConfig.subtitle} oleh Petugas HSE
                        </div>
                      </div>
                    </button>
                  </div>
                ) : (
                  <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-600 flex items-center gap-2.5">
                    <Lock size={15} className="text-slate-400 shrink-0" />
                    <span>Akun Anda hanya memiliki akses <strong>View Only</strong> (lihat riwayat & kartu kendali inspeksi).</span>
                  </div>
                )}

                {/* 2. Informasi & Kartu Kendali Kalender Tahunan Inspeksi */}
                <div className="space-y-3.5 pt-1 border-t border-slate-200">
                  {/* Header Title & Total Riwayat */}
                  <div className="flex items-center justify-between pt-1">
                    <div className="flex items-center gap-2">
                      <History size={16} className="text-slate-600" />
                      <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                        Riwayat & Kartu Kendali Inspeksi
                      </h3>
                    </div>
                    <span className="text-[11px] font-bold text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded-full border border-slate-200">
                      {totalInspections} Riwayat
                    </span>
                  </div>

                  {/* Filter Periode Interaktif & Ringkasan Kepatuhan */}
                  <div className="relative">
                    <div className="flex items-center justify-between flex-wrap gap-2 py-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {/* Stepper Mundur 1 Tahun Langsung */}
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedYear((y) => y - 1);
                            setSelectedMonthIndex(null);
                          }}
                          className="p-1.5 bg-white hover:bg-slate-100 text-slate-700 rounded-lg border border-slate-300 shadow-2xs transition cursor-pointer"
                          title="Mundur 1 Tahun"
                        >
                          <ChevronLeft size={14} />
                        </button>

                        <button
                          type="button"
                          onClick={() => setIsFilterOpen((prev) => !prev)}
                          className={cn(
                            "inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer shadow-xs",
                            selectedYear !== currentYear
                              ? "bg-slate-900 text-white border-slate-900"
                              : "bg-white text-slate-800 border-slate-300 hover:bg-slate-50"
                          )}
                        >
                          <Calendar size={13} className={selectedYear !== currentYear ? "text-amber-400" : "text-slate-500"} />
                          <span>
                            Tahun: <strong>{selectedYear}</strong>
                            {selectedMonthIndex !== null ? ` • ${MONTHS_LIST[selectedMonthIndex].name}` : ""}
                          </span>
                          <ChevronDown size={13} className={cn("transition-transform duration-200", isFilterOpen ? "rotate-180" : "")} />
                        </button>

                        {/* Stepper Maju 1 Tahun Langsung */}
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedYear((y) => y + 1);
                            setSelectedMonthIndex(null);
                          }}
                          className="p-1.5 bg-white hover:bg-slate-100 text-slate-700 rounded-lg border border-slate-300 shadow-2xs transition cursor-pointer"
                          title="Maju 1 Tahun"
                        >
                          <ChevronRight size={14} />
                        </button>

                        {selectedMonthIndex !== null && (
                          <button
                            type="button"
                            onClick={() => setSelectedMonthIndex(null)}
                            className="text-[11px] text-slate-500 hover:text-slate-800 underline cursor-pointer ml-1"
                          >
                            Lihat 1 Tahun Full
                          </button>
                        )}
                      </div>

                      <span className="text-[11px] font-medium text-slate-500 bg-slate-50 px-2.5 py-1 rounded-md border border-slate-200">
                        <strong className="text-slate-800 font-bold">{inspectedMonthsCount}</strong> / 12 Bulan Terinspeksi
                      </span>
                    </div>

                    {/* POPUP DROPDOWN FILTER (PILIH TAHUN AUDIT) */}
                    {isFilterOpen && (
                      <>
                        <div 
                          className="fixed inset-0 z-20"
                          onClick={() => setIsFilterOpen(false)}
                        />
                        <div className="absolute left-0 top-full mt-1.5 z-30 w-full sm:w-[380px] bg-white rounded-xl shadow-xl border border-slate-200 p-4 space-y-3.5 animate-fade-in">
                          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 uppercase tracking-wide">
                              <Calendar size={13} className="text-slate-600" />
                              <span>Pilih Tahun Kalender</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setIsFilterOpen(false)}
                              className="text-slate-400 hover:text-slate-600 p-1 rounded"
                            >
                              <X size={14} />
                            </button>
                          </div>

                          {/* Pilih Tahun Fleksibel (Stepper + Dropdown Select + Quick Chips) */}
                          <div className="space-y-2">
                            <div className="flex items-center justify-between">
                              <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider block">
                                Tahun Audit / Inspeksi:
                              </label>
                              <span className="text-[10px] text-slate-500 font-semibold">
                                Aktif: <strong className="text-slate-900 text-xs font-bold">{selectedYear}</strong>
                              </span>
                            </div>

                            {/* Stepper Panah & Dropdown Select Bebas */}
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedYear((y) => y - 1);
                                  setSelectedMonthIndex(null);
                                }}
                                className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer flex items-center justify-center shrink-0 border border-slate-200"
                                title="Tahun Sebelumnya"
                              >
                                <ChevronLeft size={15} />
                              </button>

                              <select
                                value={selectedYear}
                                onChange={(e) => {
                                  setSelectedYear(Number(e.target.value));
                                  setSelectedMonthIndex(null);
                                }}
                                className="flex-1 py-1.5 px-3 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary/40 cursor-pointer"
                              >
                                {availableYears.map((yr) => (
                                  <option key={yr} value={yr}>
                                    Tahun {yr} {yr === currentYear ? "(Tahun Berjalan)" : ""}
                                  </option>
                                ))}
                              </select>

                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedYear((y) => y + 1);
                                  setSelectedMonthIndex(null);
                                }}
                                className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer flex items-center justify-center shrink-0 border border-slate-200"
                                title="Tahun Berikutnya"
                              >
                                <ChevronRight size={15} />
                              </button>
                            </div>

                            {/* Quick Chips Tahun (Scrollable Horizontal) */}
                            <div className="flex items-center gap-1 overflow-x-auto py-0.5 scrollbar-thin">
                              {availableYears.map((yr) => (
                                <button
                                  key={yr}
                                  type="button"
                                  onClick={() => {
                                    setSelectedYear(yr);
                                    setSelectedMonthIndex(null);
                                  }}
                                  className={cn(
                                    "px-2.5 py-1 text-xs font-bold rounded-lg transition cursor-pointer shrink-0 border",
                                    selectedYear === yr
                                      ? "bg-slate-900 text-white border-slate-900 shadow-xs"
                                      : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                                  )}
                                >
                                  {yr}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Footer Tombol Tutup & Reset */}
                          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedYear(currentYear);
                                setSelectedMonthIndex(null);
                                setIsFilterOpen(false);
                              }}
                              className="text-slate-500 hover:text-rose-600 underline cursor-pointer text-[11px]"
                            >
                              Reset ke Tahun Ini
                            </button>
                            <button
                              type="button"
                              onClick={() => setIsFilterOpen(false)}
                              className="px-3.5 py-1.5 bg-slate-900 text-white font-semibold rounded-lg hover:bg-slate-800 transition cursor-pointer text-[11px]"
                            >
                              Tutup
                            </button>
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Matriks Kalender 12 Bulan (Januari s/d Desember) */}
                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
                    {MONTHS_LIST.map((m) => {
                      const monthInspections = yearInspectionsByMonth[m.index] || [];
                      const status = getMonthStatus(monthInspections);
                      const isSelected = selectedMonthIndex === m.index;

                      // Tanggal inspeksi singkat jika ada
                      let inspDateLabel = "-";
                      if (monthInspections.length > 0) {
                        const d = parseLocalDate(monthInspections[0].created_at || monthInspections[0].inspection_date);
                        if (d) {
                          inspDateLabel = `${d.getDate()} ${m.short}`;
                        }
                      }

                      return (
                        <button
                          key={m.index}
                          type="button"
                          onClick={() => setSelectedMonthIndex(m.index)}
                          className={cn(
                            "relative p-2 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between min-h-[70px]",
                            status.cellBg,
                            isSelected
                              ? "ring-2 ring-slate-900 shadow-sm bg-white"
                              : "hover:shadow-xs"
                          )}
                        >
                          <div className="flex items-center justify-between w-full">
                            <span className="text-xs font-bold uppercase tracking-wider text-slate-800">
                              {m.short}
                            </span>
                            <span className={cn("w-2 h-2 rounded-full shrink-0", status.dotColor)} />
                          </div>

                          <div className="mt-1">
                            <div className="text-[10px] font-semibold truncate leading-tight">
                              {inspDateLabel !== "-" ? inspDateLabel : <span className="text-slate-400 font-normal">Belum</span>}
                            </div>
                            <div className={cn("text-[9px] font-bold mt-0.5 truncate", status.textColor)}>
                              {status.shortLabel}
                            </div>
                          </div>

                          {isSelected && (
                            <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-4 h-1 bg-slate-900 rounded-full" />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Legenda Status Kalender */}
                  <div className="flex items-center justify-between flex-wrap gap-2 pt-1 border-t border-slate-100 text-[10px] text-slate-600">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <div className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                        <span>Aman / Baik</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                        <span>Kerusakan</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                        <span>Menunggu Safety Officer</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-slate-300 shrink-0" />
                        <span>Belum Diperiksa</span>
                      </div>
                    </div>
                    <span className="text-[10px] text-slate-400 italic">
                      *Klik bulan untuk detail
                    </span>
                  </div>

                  {/* Rincian Detail Inspeksi Bulan Terpilih */}
                  {selectedMonthIndex !== null && (() => {
                    const selectedMonth = MONTHS_LIST[selectedMonthIndex];
                    const inspectionsInMonth = yearInspectionsByMonth[selectedMonthIndex] || [];

                    if (inspectionsInMonth.length === 0) {
                      return (
                        <div className="p-5 bg-slate-50 rounded-xl border border-dashed border-slate-200 text-center space-y-1.5">
                          <Inbox size={24} className="mx-auto text-slate-300 mb-0.5" />
                          <div className="text-xs font-bold text-slate-700">
                            Belum Ada Pemeriksaan di Bulan {selectedMonth.name} {selectedYear}
                          </div>
                          <p className="text-[11px] text-slate-400 max-w-sm mx-auto">
                            Fasilitas ini belum memiliki catatan checklist inspeksi pada bulan ini.
                          </p>
                        </div>
                      );
                    }

                    return (
                      <div className="space-y-3 pt-1">
                        <div className="flex items-center justify-between text-xs font-bold text-slate-800 px-0.5">
                          <span>Detail Pemeriksaan: {selectedMonth.name} {selectedYear}</span>
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                              {inspectionsInMonth.length} Inspeksi
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelectedMonthIndex(null)}
                              className="text-[11px] text-primary hover:underline font-semibold cursor-pointer"
                            >
                              Tutup Detail
                            </button>
                          </div>
                        </div>

                        {inspectionsInMonth.map((insp: any, idx: number) => {
                          const inspector = insp.inspector_name || insp.inspector?.name || "Petugas Lapangan";
                          const pic = insp.pic_name || null;
                          const isVerified = insp.inspection_stage === "PIC_VERIFIED" || insp.verification_status === "VERIFIED";
                          const results = Array.isArray(insp.checklist_results) ? insp.checklist_results : [];
                          const isLatestOverall = facility.inspections?.[0]?.id === insp.id;

                          return (
                            <div
                              key={insp.id || idx}
                              className={cn(
                                "p-3.5 bg-white rounded-xl border text-xs space-y-2.5 transition",
                                isLatestOverall
                                  ? "border-emerald-300 shadow-xs ring-1 ring-emerald-500/20"
                                  : "border-slate-200 hover:border-slate-300"
                              )}
                            >
                              {/* Baris 1: Tanggal & Badge Verifikasi */}
                              <div className="flex items-center justify-between flex-wrap gap-2 pb-2 border-b border-slate-100">
                                <div className="flex items-center gap-1.5 text-slate-700 font-semibold">
                                  <Calendar size={13} className="text-slate-400" />
                                  <span>{formatDateTime(insp.created_at || insp.inspection_date)}</span>
                                  {isLatestOverall && (
                                    <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 bg-emerald-100 text-emerald-800 rounded">
                                      Inspeksi Terbaru
                                    </span>
                                  )}
                                </div>

                                {isVerified ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                    <CheckCircle2 size={11} />
                                    Terverifikasi Safety Officer
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                    <Clock size={11} />
                                    Menunggu Verifikasi Safety Officer
                                  </span>
                                )}
                              </div>

                              {/* Baris 2: Pemeriksa & Verifikator */}
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                                <div className="p-2 bg-slate-50 rounded-lg border border-slate-100">
                                  <span className="text-slate-400 block text-[10px]">Petugas Pemeriksa:</span>
                                  <span className="font-bold text-slate-800 flex items-center gap-1.5 mt-0.5">
                                    <User size={12} className="text-slate-500 shrink-0" />
                                    <span className="truncate">{inspector}</span>
                                  </span>
                                </div>

                                <div
                                  className={`p-2 rounded-lg border ${
                                    isVerified ? "bg-emerald-50/50 border-emerald-100" : "bg-amber-50/50 border-amber-100"
                                  }`}
                                >
                                  <span className="text-slate-400 block text-[10px]">Diverifikasi Oleh:</span>
                                  <span className="font-bold text-slate-800 flex items-center gap-1.5 mt-0.5">
                                    <ShieldCheck
                                      size={12}
                                      className={`shrink-0 ${isVerified ? "text-emerald-600" : "text-amber-600"}`}
                                    />
                                    <span className="truncate">{pic || "Belum Diverifikasi"}</span>
                                  </span>
                                  {insp.verified_at && (
                                    <span className="text-[10px] text-slate-400 block mt-0.5">
                                      {formatDateTime(insp.verified_at)}
                                    </span>
                                  )}
                                </div>
                              </div>

                              {/* Baris 3: Parameter Fisik (5 Parameter) */}
                              {results.length > 0 && (
                                <div className="pt-0.5">
                                  <span className="text-[10px] font-semibold text-slate-500 block mb-1">
                                    Kondisi 5 Parameter Fisik:
                                  </span>
                                  <div className="flex flex-wrap gap-1">
                                    {results.map((r: any, rIdx: number) => {
                                      const isPass =
                                        r.passed !== false &&
                                        r.jawaban !== "Rusak" &&
                                        r.jawaban !== "Karat / Rusak" &&
                                        r.jawaban !== "Putus / Hilang" &&
                                        r.jawaban !== "Expired" &&
                                        r.jawaban !== "Berantakan" &&
                                        r.jawaban !== "Kurang" &&
                                        r.jawaban !== "Terhalang" &&
                                        r.jawaban !== "Kotor" &&
                                        r.jawaban !== "Mati" &&
                                        r.jawaban !== "Pudar" &&
                                        r.jawaban !== "Buram" &&
                                        r.jawaban !== "Goyang" &&
                                        r.jawaban !== "Retak" &&
                                        r.jawaban !== "Macet" &&
                                        r.jawaban !== "Terkunci";

                                      return (
                                        <span
                                          key={rIdx}
                                          className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                                            isPass
                                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                              : "bg-rose-50 text-rose-700 border-rose-200"
                                          }`}
                                          title={`${r.label || r.code || r.item}: ${r.jawaban || (isPass ? "Baik" : "Rusak")}`}
                                        >
                                          {r.code || r.label || r.item}: {r.jawaban || (isPass ? "OK" : "NOK")}
                                        </span>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}

                              {/* Baris 4: Catatan Petugas */}
                              {insp.notes && (
                                <div className="text-[11px] text-slate-600 pt-1 border-t border-slate-100">
                                  <span className="font-semibold text-slate-700">Catatan Petugas: </span>
                                  <span className="italic">"{insp.notes}"</span>
                                </div>
                              )}

                              {/* Baris 5: Catatan Verifikasi PIC */}
                              {insp.verification_notes && (
                                <div className="text-[11px] text-emerald-800 pt-0.5">
                                  <span className="font-semibold">Catatan PIC: </span>
                                  <span className="italic">"{insp.verification_notes}"</span>
                                </div>
                              )}

                              {/* Foto Bukti jika ada */}
                              {insp.foto_bukti && (
                                <div className="pt-1 border-t border-slate-100">
                                  <span className="text-[10px] font-semibold text-slate-500 block mb-1">
                                    Foto Bukti Pemeriksaan:
                                  </span>
                                  <div className="flex gap-2 overflow-x-auto py-1">
                                    {(Array.isArray(insp.foto_bukti) ? insp.foto_bukti : [insp.foto_bukti]).map((imgSrc: string, iIdx: number) => (
                                      <a
                                        key={iIdx}
                                        href={imgSrc.startsWith("http") || imgSrc.startsWith("data:") ? imgSrc : `/storage/${imgSrc}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="block shrink-0 rounded-lg overflow-hidden border border-slate-200 hover:opacity-90"
                                      >
                                        <img
                                          src={imgSrc.startsWith("http") || imgSrc.startsWith("data:") ? imgSrc : `/storage/${imgSrc}`}
                                          alt={`Bukti #${iIdx + 1}`}
                                          className="w-16 h-16 object-cover bg-slate-100"
                                        />
                                      </a>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}

                  {/* Tampilan Ketika Mode 1 Tahun Full (selectedMonthIndex === null) */}
                  {selectedMonthIndex === null && (
                    inspectedMonthsCount > 0 ? (
                      <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80 text-center space-y-1">
                        <p className="text-xs text-slate-600 font-medium">
                          Menampilkan kartu kendali 1 tahun penuh (Januari – Desember {selectedYear}).
                        </p>
                        <p className="text-[11px] text-slate-400">
                          Klik salah satu kotak bulan di atas untuk membuka rincian pemeriksaan fisik & foto bukti.
                        </p>
                      </div>
                    ) : (
                      <div className="p-6 bg-slate-50 rounded-xl border border-dashed border-slate-200 text-center space-y-1">
                        <Inbox size={26} className="mx-auto text-slate-300 mb-1" />
                        <p className="text-xs font-bold text-slate-700">Belum Ada Riwayat Inspeksi di Tahun {selectedYear}</p>
                        <p className="text-[11px] text-slate-400">
                          Fasilitas ini belum memiliki catatan pemeriksaan di tahun {selectedYear}.
                        </p>
                      </div>
                    )
                  )}
                </div>
              </div>
            )}

            {/* ======================================================== */}
            {/* VIEW 2: FORM PENGECEKAN (PETUGAS LAPANGAN)               */}
            {/* ======================================================== */}
            {viewMode === "PENGECEKAN" && !auth.hasPermission("monitoring.inspections.create") && (
              <div className="p-6 text-center space-y-4">
                <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto shadow-inner">
                  <Lock size={26} />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-base font-bold text-slate-900">Akses Dibatasi (View Only)</h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Role akun Anda tidak memiliki izin melakukan input inspeksi K3 lapangan. Anda hanya dapat melihat riwayat dan kartu kendali fasilitas.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setViewMode("CHOICE")}
                  className="w-full min-h-[44px] py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition cursor-pointer"
                >
                  Kembali ke Riwayat Fasilitas
                </button>
              </div>
            )}

            {viewMode === "PENGECEKAN" && auth.hasPermission("monitoring.inspections.create") && (
              <div className="p-5 space-y-4">
                
                {/* Back button */}
                <button
                  type="button"
                  onClick={() => {
                    setViewMode("CHOICE");
                    setPetugasSubmitted(false);
                  }}
                  className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  <ArrowLeft size={14} /> Kembali ke kartu fasilitas & riwayat
                </button>

                <div className="border-b border-slate-200 pb-2">
                  <h2 className="text-sm font-bold text-slate-900">Formulir Pengecekan {categoryConfig.badge}</h2>
                  <p className="text-xs text-slate-500">{categoryConfig.subtitle}</p>
                </div>

                {/* Notifikasi Berhasil di Bagian Atas */}
                {petugasSubmitted && (
                  <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2 animate-in fade-in duration-200">
                    <div className="text-emerald-800 font-bold text-xs flex items-center gap-2">
                      <div className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                        <Check size={12} />
                      </div>
                      <span>Hasil Pemeriksaan Berhasil Disimpan!</span>
                    </div>
                    <p className="text-[11px] text-emerald-700 leading-relaxed">
                      Laporan inspeksi fisik 5 parameter {categoryConfig.badge} telah dicatat ke sistem dan siap diverifikasi oleh PIC K3.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setViewMode("CHOICE");
                        setPetugasSubmitted(false);
                      }}
                      className="w-full py-2 px-3 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold text-center transition cursor-pointer flex items-center justify-center gap-1.5 shadow-xs"
                    >
                      <span>Lihat Riwayat & Kartu Kendali</span>
                    </button>
                  </div>
                )}

                <form onSubmit={handlePetugasSubmit} className="space-y-4 text-xs">
                  
                  {/* Nama Petugas */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="block font-semibold text-slate-700">
                        Nama Petugas Pemeriksa *
                      </label>
                      {user && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                          <ShieldCheck size={11} className="text-emerald-600" />
                          Akun Terverifikasi
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      required
                      value={petugasName}
                      onChange={(e) => setPetugasName(e.target.value)}
                      placeholder="Ketik nama lengkap pemeriksa..."
                      disabled={submittingPetugas}
                      className="w-full px-3 py-2 border border-slate-300 rounded-md text-xs focus:outline-none focus:border-slate-600 disabled:bg-slate-100"
                    />
                    {user && (
                      <p className="text-[10px] text-slate-500">
                        Masuk sebagai: <strong>{user.name}</strong> ({userRole || "HSE"})
                      </p>
                    )}
                  </div>

                  {/* Parameter Fisik Berdasarkan Kategori Fasilitas */}
                  <div className="space-y-2 border-t border-slate-200 pt-3">
                    <div className="flex items-center justify-between">
                      <div className="font-semibold text-slate-700">
                        Pemeriksaan Fisik {activeInspectionParams.length} Parameter {categoryConfig.badge}:
                      </div>
                      {dynamicChecklists && dynamicChecklists.length > 0 && (
                        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                          Master Data K3
                        </span>
                      )}
                    </div>
                    
                    {activeInspectionParams.map((param) => {
                      const isGood = paramAnswers[param.id] !== undefined
                        ? paramAnswers[param.id]
                        : (param.id === "tbg" ? tbg
                        : param.id === "slg" ? slg
                        : param.id === "nozz" ? nozz
                        : param.id === "sgl" ? sgl
                        : param.id === "lev" ? lev
                        : true);

                      return (
                        <div 
                          key={param.id} 
                          className={cn(
                            "p-2.5 rounded-lg border transition-all duration-200",
                            isGood 
                              ? "bg-slate-50 border-slate-200" 
                              : "bg-rose-50/70 border-rose-300 shadow-2xs"
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <span className={cn(
                                "font-bold block text-xs truncate sm:text-clip",
                                isGood ? "text-slate-800" : "text-rose-900"
                              )}>
                                {param.title}
                              </span>
                              <span className={cn(
                                "text-[11px] leading-tight block",
                                isGood ? "text-slate-500" : "text-rose-700/80"
                              )}>
                                {param.desc}
                              </span>
                            </div>
                            <div className="flex gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={submittingPetugas}
                                onClick={() => handleParamChange(param.id, true)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                  isGood 
                                    ? "bg-emerald-600 text-white shadow-xs" 
                                    : "bg-white border border-slate-200 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300 font-medium"
                                }`}
                              >
                                {param.passLabel}
                              </button>
                              <button
                                type="button"
                                disabled={submittingPetugas}
                                onClick={() => handleParamChange(param.id, false)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                  !isGood 
                                    ? "bg-rose-600 text-white shadow-xs" 
                                    : "bg-white border border-slate-200 text-slate-600 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 font-medium"
                                }`}
                              >
                                {param.failLabel}
                              </button>
                            </div>
                          </div>

                          {/* Field Deskripsi Kerusakan Otomatis Per Objek yang Rusak */}
                          {!isGood && (
                            <div className="mt-2.5 pt-2.5 border-t border-rose-200/90 animate-in fade-in slide-in-from-top-1 duration-200">
                              <div className="flex items-center justify-between mb-1">
                                <label className="text-[11px] font-bold text-rose-800 flex items-center gap-1.5">
                                  <AlertTriangle size={13} className="text-rose-600 shrink-0" />
                                  <span>Deskripsi Kerusakan {param.title.replace(/^\d+\.\s*/, "")} *</span>
                                </label>
                                <span className="text-[10px] font-bold text-rose-600 bg-rose-100 border border-rose-200 px-1.5 py-0.5 rounded">
                                  Wajib Diisi
                                </span>
                              </div>
                              <input
                                type="text"
                                required
                                value={damageDescriptions[param.id] || ""}
                                onChange={(e) => handleDamageDescChange(param.id, e.target.value)}
                                placeholder={`Jelaskan rincian kerusakan pada ${param.title.replace(/^\d+\.\s*/, "")}...`}
                                disabled={submittingPetugas}
                                autoFocus
                                className="w-full px-3 py-2 bg-white border border-rose-300 rounded-lg text-xs text-rose-950 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 placeholder:text-rose-400/70 shadow-2xs"
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Catatan Tambahan (Opsional) */}
                  <div className="space-y-1 border-t border-slate-200 pt-3">
                    <div className="flex items-center justify-between">
                      <label className="block font-semibold text-slate-700">
                        {(!tbg || !slg || !nozz || !sgl || !lev) ? "Catatan Tambahan Petugas" : "Catatan Pemeriksaan"}
                      </label>
                      <span className="text-[10px] text-slate-400 font-medium">Opsional</span>
                    </div>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder={
                        (!tbg || !slg || !nozz || !sgl || !lev)
                          ? "Ketik catatan umum tambahan di luar rincian kerusakan di atas (opsional)..."
                          : `Kondisi fisik dan fungsi ${categoryConfig.badge} dalam keadaan baik, normal, dan siap digunakan...`
                      }
                      disabled={submittingPetugas}
                      className="w-full px-3 py-2 border border-slate-300 rounded-md text-xs focus:outline-none focus:border-slate-600 disabled:bg-slate-100 placeholder:text-slate-400"
                    />
                  </div>

                  {/* Foto Lapangan Menggunakan Kamera Realtime */}
                  <div className="space-y-1.5 border-t border-slate-200 pt-3">
                    <label className="block font-semibold text-slate-700">
                      Foto Bukti Fisik Lapangan <span className="text-rose-600 font-bold">*</span>
                    </label>

                    {!capturedPhoto ? (
                      <div className="space-y-1.5">
                        <button
                          type="button"
                          disabled={submittingPetugas}
                          onClick={startLiveCamera}
                          className="w-full py-2.5 px-3 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md text-slate-800 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition"
                        >
                          <Camera size={15} /> Buka Kamera Realtime
                        </button>
                        <span className="text-[10px] text-slate-500 block text-center">
                          Otomatis menyematkan watermark resmi waktu & koordinat GPS
                        </span>
                        {cameraError && (
                          <div className="text-[11px] text-rose-600 bg-rose-50 border border-rose-200 p-2 rounded">
                            {cameraError}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="relative border border-slate-300 rounded-md overflow-hidden aspect-video max-h-52 bg-black shadow-inner">
                        <img src={capturedPhoto} alt="Bukti Pengecekan Realtime" className="w-full h-full object-contain" />
                        {!submittingPetugas && (
                          <button
                            type="button"
                            onClick={() => {
                              setCapturedPhoto(null);
                              startLiveCamera();
                            }}
                            className="absolute bottom-2 right-2 bg-slate-900/90 hover:bg-slate-900 text-white text-[11px] font-semibold px-2.5 py-1 rounded flex items-center gap-1 shadow-md cursor-pointer"
                          >
                            <RotateCcw size={12} /> Ambil Ulang Foto
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Submit Button atau Tombol Kembali */}
                  <div className="pt-2">
                    {petugasSubmitted ? (
                      <button
                        type="button"
                        onClick={() => {
                          setViewMode("CHOICE");
                          setPetugasSubmitted(false);
                        }}
                        className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold text-center transition cursor-pointer"
                      >
                        Lihat Riwayat & Kartu Kendali
                      </button>
                    ) : (
                      <button
                        type="submit"
                        disabled={submittingPetugas}
                        className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 text-white rounded-md text-xs font-semibold text-center transition cursor-pointer"
                      >
                        {submittingPetugas ? "Menyimpan data..." : "Simpan Hasil Pengecekan"}
                      </button>
                    )}
                  </div>

                </form>
              </div>
            )}

          </div>
        )}

      </div>

      {/* Footer Minimalis */}
      <div className="mt-4 text-center text-xs text-slate-400">
        PT Widatra Bhakti • Health, Safety & Environment
      </div>

      {/* Modal Otorisasi Wajib Login Sebelum Mulai Pemeriksaan */}
      {authModalOpen && (
        <div 
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-200"
          onClick={() => setAuthModalOpen(false)}
        >
          <div 
            className="bg-white rounded-2xl shadow-2xl max-w-sm w-full overflow-hidden animate-in zoom-in-95 duration-200 border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto shadow-inner">
                <Lock size={28} />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Akses Terbatas: Login Diperlukan</h3>
                <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                  Untuk melakukan pemeriksaan lapangan dan mencatat kondisi fisik fasilitas keselamatan K3 <strong>PT Widatra Bhakti</strong>, Anda wajib masuk menggunakan akun resmi terlebih dahulu.
                </p>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-left text-[11px] text-slate-600 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                  <ShieldCheck size={14} className="text-emerald-600 shrink-0" />
                  <span>Otorisasi & Akuntabilitas K3</span>
                </div>
                <p className="text-slate-500">
                  Setelah login berhasil, Anda akan otomatis dikembalikan ke fasilitas <strong>{facility?.code || code}</strong> ini dan langsung masuk ke formulir pemeriksaan.
                </p>
              </div>

              <div className="space-y-2 pt-2">
                <button
                  type="button"
                  onClick={handleProceedToLogin}
                  className="w-full py-2.5 px-4 bg-primary hover:bg-primary/90 text-white rounded-xl text-xs font-bold transition shadow-sm cursor-pointer flex items-center justify-center gap-2 active:scale-98"
                >
                  <LogIn size={15} />
                  <span>Masuk ke Akun (Login)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(false)}
                  className="w-full py-2 px-4 bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 rounded-xl text-xs font-semibold transition cursor-pointer"
                >
                  Batal / Nanti Saja
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Kamera Fullscreen Sederhana */}
      {isLiveCameraOpen && (
        <div className="fixed inset-0 z-50 bg-black flex flex-col justify-between p-4">
          <div className="flex items-center justify-between text-white z-10">
            <span className="text-xs font-medium">Kamera Lapangan</span>
            <button
              type="button"
              onClick={stopLiveCamera}
              className="p-1 rounded text-white hover:bg-white/20"
            >
              <X size={20} />
            </button>
          </div>

          <div className="relative flex-1 flex items-center justify-center overflow-hidden">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover rounded"
            />
          </div>

          <div className="py-3 flex flex-col items-center gap-2 z-10">
            <button
              type="button"
              onClick={takeSnapshotFromVideo}
              className="w-14 h-14 rounded-full border-2 border-white bg-slate-800 text-white flex items-center justify-center active:scale-95 transition"
            >
              <Camera size={24} />
            </button>
          </div>
        </div>
      )}

    </div>
  );
}
