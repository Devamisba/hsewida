import { useState } from "react";
import { Header } from "@/components/Header";
import { Step1DataKontraktor } from "@/components/wizard/Step1DataKontraktor";
import { Step2PermitType } from "@/components/wizard/Step2PermitType";
import { Step3TenagaKerja } from "@/components/wizard/Step3TenagaKerja";
import { Step4JSA } from "@/components/wizard/Step4JSA";
import { api } from "@/services/api";
import { CheckCircle, AlertCircle, CalendarPlus, RotateCcw, X } from "lucide-react";
import { cn, parseLocalDate } from "@/lib/utils";
import { useNavigate, useLocation } from "react-router-dom";
import { format, addDays } from "date-fns";
import { K3Loader } from "@/components/K3Loader";

// Helper to create blank worker row
const createEmptyWorker = (idx: number) => ({
  id: Date.now() + Math.floor(Math.random() * 1000) + idx,
  nama: "",
  jabatan: "",
  alamat: "",
  id_card_photo: null,
  photoName: "",
});

// Helper to create blank JSA row
const createEmptyJsa = (idx: number = 1) => ({
  id: Date.now() + Math.floor(Math.random() * 1000) + idx,
  tahapan: "",
  peralatan: "",
  potensi: "",
  pengendalian: "",
  tanggapDarurat: "",
});

// Helper to expand or truncate worker rows while preserving existing data
const syncWorkersWithCount = (existingWorkers: any[], targetCount: number): any[] => {
  const count = Math.max(1, Math.min(50, targetCount));
  const current = existingWorkers || [];
  if (current.length === count) return current;

  if (current.length < count) {
    const additions = Array.from(
      { length: count - current.length },
      (_, i) => createEmptyWorker(current.length + i + 1)
    );
    return [...current, ...additions];
  } else {
    return current.slice(0, count);
  }
};

export default function CreateRequestPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const extendState = (location.state as any) || null;

  const [currentStep, setCurrentStep] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [submitError, setSubmitError] = useState<string>("");
  const [permitNumber, setPermitNumber] = useState<string>("");

  // Global Form State - Auto prefill if launched from Extension action
  const [formData, setFormData] = useState(() => {
    if (extendState?.resubmitMode) {
      const isExtensionResubmit =
        extendState.requestType === "Perpanjangan" ||
        (typeof extendState.extensionPhase === "number" && extendState.extensionPhase > 0) ||
        Boolean(extendState.parentPermitId);

      if (isExtensionResubmit) {
        const todayStr = format(new Date(), "yyyy-MM-dd");
        const rawStart = extendState.mulaiKerja ? String(extendState.mulaiKerja).substring(0, 10) : "";
        const rawEnd = extendState.selesaiKerja ? String(extendState.selesaiKerja).substring(0, 10) : "";
        const nextStart = rawStart && rawStart >= todayStr ? rawStart : todayStr;
        let nextEnd = rawEnd && rawEnd >= nextStart ? rawEnd : format(addDays(new Date(nextStart), 5), "yyyy-MM-dd");
        const maxProjEnd = extendState.rootPermit?.projectEndDate || extendState.parentPermit?.projectEndDate || extendState.projectEndDate || "";
        if (maxProjEnd && nextEnd > maxProjEnd && maxProjEnd >= nextStart) {
          nextEnd = maxProjEnd;
        }

        const extPhase =
          typeof extendState.extensionPhase === "number" && extendState.extensionPhase > 0
            ? extendState.extensionPhase
            : ((extendState.parentPermit?.extensionPhase ?? 0) + 1);
        const parentId = extendState.parentPermitId || extendState.parentPermit?.id || null;
        const parentNum = extendState.parentPermit?.permitNumber || extendState.parentPermitNumber || "";
        const rootId = extendState.rootPermitId || extendState.rootPermit?.id || parentId;
        const rootNum = extendState.rootPermit?.permitNumber || extendState.rootPermitNumber || parentNum;
        const rootStart = extendState.cumulativeStartDate || extendState.rootPermit?.startDate || extendState.parentPermit?.startDate || "";

        return {
          // Step 1
          requestType: "Perpanjangan",
          extensionPhase: extPhase,
          rootPermitId: rootId,
          rootPermitNumber: rootNum,
          rootStartDate: rootStart,
          parentPermitId: parentId,
          parentPermitNumber: parentNum,
          parentStartDate: extendState.parentPermit?.startDate || extendState.cumulativeStartDate || "",
          parentEndDate: extendState.parentPermit?.endDate || extendState.parentEndDate || "",
          projectEndDate: maxProjEnd,
          namaKontraktor: extendState.namaKontraktor || "",
          jenisPekerjaan: extendState.jenisPekerjaan || "",
          mulaiKerja: nextStart,
          selesaiKerja: nextEnd,
          penanggungJawab: extendState.penanggungJawab || "",
          noHpPJ: extendState.noHpPJ || "",
          pengawasPekerjaan: extendState.pengawasPekerjaan || "",
          noHpPengawas: extendState.noHpPengawas || "",
          pengawasHse: extendState.pengawasHse || "Ahli K3 Umum",
          noHpHse: extendState.noHpHse || "085566778899",
          totalTenagaKerja: String(extendState.pekerja?.length || extendState.totalTenagaKerja || "1"),
          jamKerjaMulai: extendState.jamKerjaMulai || "08:00",
          jamKerjaAkhir: extendState.jamKerjaAkhir || "17:00",
          lokasi: extendState.lokasi || "",

          // Step 2
          permitTypes: Array.isArray(extendState.permitTypes) ? extendState.permitTypes : [],
          otherPermitType: extendState.otherPermitType || "",
          ppe: Array.isArray(extendState.ppe) ? extendState.ppe : [],
          otherPpe: extendState.otherPpe || "",
          workEquipment: extendState.workEquipment?.length ? extendState.workEquipment : ["", "", ""],

          // Step 3
          pekerja: extendState.pekerja?.length ? extendState.pekerja : [createEmptyWorker(1)],

          // Step 4
          jsa: extendState.jsa?.length ? extendState.jsa : [createEmptyJsa(1)],
          disclaimerAccepted: false,
        };
      }

      return {
        // Step 1
        requestType: "Baru",
        extensionPhase: 0,
        rootPermitId: null,
        rootPermitNumber: "",
        rootStartDate: "",
        parentPermitId: null,
        parentPermitNumber: "",
        parentStartDate: "",
        parentEndDate: "",
        namaKontraktor: extendState.namaKontraktor || "",
        jenisPekerjaan: extendState.jenisPekerjaan || "",
        mulaiKerja: "",
        selesaiKerja: "",
        penanggungJawab: extendState.penanggungJawab || "",
        noHpPJ: extendState.noHpPJ || "",
        pengawasPekerjaan: extendState.pengawasPekerjaan || "",
        noHpPengawas: extendState.noHpPengawas || "",
        pengawasHse: extendState.pengawasHse || "Ahli K3 Umum",
        noHpHse: extendState.noHpHse || "085566778899",
        totalTenagaKerja: String(extendState.pekerja?.length || extendState.totalTenagaKerja || "1"),
        jamKerjaMulai: extendState.jamKerjaMulai || "08:00",
        jamKerjaAkhir: extendState.jamKerjaAkhir || "17:00",
        lokasi: extendState.lokasi || "",

        // Step 2
        permitTypes: Array.isArray(extendState.permitTypes) ? extendState.permitTypes : [],
        otherPermitType: extendState.otherPermitType || "",
        ppe: Array.isArray(extendState.ppe) ? extendState.ppe : [],
        otherPpe: extendState.otherPpe || "",
        workEquipment: extendState.workEquipment?.length ? extendState.workEquipment : ["", "", ""],

        // Step 3
        pekerja: extendState.pekerja?.length ? extendState.pekerja : [createEmptyWorker(1)],

        // Step 4
        jsa: extendState.jsa?.length ? extendState.jsa : [createEmptyJsa(1)],
        disclaimerAccepted: false,
      };
    }

    if (extendState?.extendMode) {
      let nextStart = "";
      let nextEnd = "";
      if (extendState.selesaiKerja) {
        try {
          const baseEnd = parseLocalDate(extendState.selesaiKerja);
          if (baseEnd) {
            const startD = addDays(baseEnd, 1);
            nextStart = format(startD, "yyyy-MM-dd");
            nextEnd = format(addDays(startD, 5), "yyyy-MM-dd"); // 6 hari per siklus tiket
          }
        } catch {}
      }

      const prevPhase = typeof extendState.extensionPhase === 'number' 
        ? extendState.extensionPhase 
        : (typeof extendState.extension_phase === 'number' ? extendState.extension_phase : 0);
      const nextPhase = prevPhase + 1;
      const rootId = extendState.rootPermitId || extendState.root_permit_id || extendState.rawId || (typeof extendState.originalId === "number" ? extendState.originalId : null);
      const rootNum = extendState.rootPermitNumber || extendState.rootPermit?.permitNumber || extendState.rootPermit?.permit_number || extendState.parentPermitNumber || extendState.permitNumber || extendState.id || "";
      const rootStart = extendState.rootStartDate || extendState.rootPermit?.startDate || extendState.rootPermit?.start_date || extendState.cumulativeStartDate || extendState.parentStartDate || extendState.mulaiKerja || "";

      return {
        // Step 1
        requestType: "Perpanjangan",
        extensionPhase: nextPhase,
        rootPermitId: rootId,
        rootPermitNumber: rootNum,
        rootStartDate: rootStart,
        parentPermitId: extendState.rawId || (typeof extendState.originalId === "number" ? extendState.originalId : null),
        parentPermitNumber: extendState.permitNumber || extendState.id || "",
        parentStartDate: extendState.cumulativeStartDate || extendState.mulaiKerja || "",
        parentEndDate: extendState.selesaiKerja || "",
        namaKontraktor: extendState.namaKontraktor || "",
        jenisPekerjaan: extendState.jenisPekerjaan || "",
        mulaiKerja: nextStart,
        selesaiKerja: nextEnd,
        penanggungJawab: extendState.penanggungJawab || "",
        noHpPJ: extendState.noHpPJ || "",
        pengawasPekerjaan: extendState.pengawasPekerjaan || "",
        noHpPengawas: extendState.noHpPengawas || "",
        pengawasHse: extendState.pengawasHse || "Ahli K3 Umum",
        noHpHse: extendState.noHpHse || "085566778899",
        totalTenagaKerja: String(extendState.pekerja?.length || extendState.totalTenagaKerja || "1"),
        jamKerjaMulai: extendState.jamKerjaMulai || "08:00",
        jamKerjaAkhir: extendState.jamKerjaAkhir || "17:00",
        lokasi: extendState.lokasi || "",

        // Step 2
        permitTypes: Array.isArray(extendState.permitTypes) ? extendState.permitTypes : [],
        otherPermitType: extendState.otherPermitType || "",
        ppe: Array.isArray(extendState.ppe) ? extendState.ppe : [],
        otherPpe: extendState.otherPpe || "",
        workEquipment: extendState.workEquipment?.length ? extendState.workEquipment : ["", "", ""],

        // Step 3
        pekerja: extendState.pekerja?.length ? extendState.pekerja : [createEmptyWorker(1)],

        // Step 4
        jsa: extendState.jsa?.length ? extendState.jsa : [createEmptyJsa(1)],
        disclaimerAccepted: false,
      };
    }

    return {
      // Step 1
      requestType: "Baru",
      extensionPhase: 0,
      rootPermitId: null,
      rootPermitNumber: "",
      rootStartDate: "",
      parentPermitId: null,
      parentPermitNumber: "",
      parentStartDate: "",
      parentEndDate: "",
      namaKontraktor: "",
      jenisPekerjaan: "",
      mulaiKerja: "",
      selesaiKerja: "",
      penanggungJawab: "",
      noHpPJ: "",
      pengawasPekerjaan: "",
      noHpPengawas: "",
      pengawasHse: "Ahli K3 Umum",
      noHpHse: "085566778899",
      totalTenagaKerja: "1",
      jamKerjaMulai: "08:00",
      jamKerjaAkhir: "17:00",
      lokasi: "",

      // Step 2
      permitTypes: [] as string[],
      otherPermitType: "",
      ppe: [] as string[],
      otherPpe: "",
      workEquipment: ["", "", ""], // start with 3 empty inputs

      // Step 3 (Initialized with 1 blank worker matching totalTenagaKerja = 1)
      pekerja: [createEmptyWorker(1)] as any[],

      // Step 4 (Initialized with 1 blank JSA step)
      jsa: [createEmptyJsa(1)] as any[],
    };
  });

  const updateFormData = (updates: Partial<typeof formData>) => {
    setFormData((prev) => {
      let nextState = { ...prev, ...updates };

      // Sinkronisasi otomatis: Jika totalTenagaKerja berubah dari Step 1, sesuaikan baris pekerja
      if ('totalTenagaKerja' in updates && !('pekerja' in updates)) {
        const count = parseInt(String(updates.totalTenagaKerja || "")) || 0;
        if (count > 0) {
          nextState.pekerja = syncWorkersWithCount(prev.pekerja, count);
        }
      }

      // Sinkronisasi otomatis dua arah: Jika pekerja diubah (tambah/hapus baris), sesuaikan totalTenagaKerja
      if ('pekerja' in updates && updates.pekerja) {
        nextState.totalTenagaKerja = String(updates.pekerja.length);
      }

      return nextState;
    });
  };

  const focusAndScrollToField = (fieldId: string, errorMsg: string) => {
    setSubmitError(errorMsg);
    setTimeout(() => {
      const el = document.getElementById(fieldId) || document.getElementById(`${fieldId}-mobile`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        if (typeof (el as HTMLElement).focus === "function") {
          (el as HTMLElement).focus();
        }
        el.classList.add("ring-2", "ring-red-500", "border-red-500");
        setTimeout(() => {
          el.classList.remove("ring-2", "ring-red-500", "border-red-500");
        }, 3000);
      } else {
        const main = document.querySelector("main");
        if (main) main.scrollTo({ top: 0, behavior: "smooth" });
      }
    }, 80);
  };

  const nextStep = () => {
    setSubmitError("");

    if (currentStep === 1) {
      if (formData.requestType === "Perpanjangan" && !formData.parentPermitId) {
        focusAndScrollToField("parentPermitSelect", "Mohon pilih dokumen izin kerja yang akan diperpanjang terlebih dahulu.");
        return;
      }

      if (!formData.namaKontraktor?.trim()) {
        focusAndScrollToField("namaKontraktor", "Mohon isi Nama Perusahaan Vendor.");
        return;
      }
      if (!formData.jenisPekerjaan?.trim()) {
        focusAndScrollToField("jenisPekerjaan", "Mohon isi Jenis Pekerjaan.");
        return;
      }
      if (!formData.mulaiKerja) {
        focusAndScrollToField("mulaiKerja", "Mohon tentukan Tanggal Mulai Kerja.");
        return;
      }
      if (!formData.selesaiKerja) {
        focusAndScrollToField("selesaiKerja", "Mohon tentukan Tanggal Selesai Kerja.");
        return;
      }
      if (!formData.jamKerjaMulai) {
        focusAndScrollToField("jamKerjaMulai", "Mohon tentukan Jam Kerja Mulai.");
        return;
      }
      if (!formData.jamKerjaAkhir) {
        focusAndScrollToField("jamKerjaAkhir", "Mohon tentukan Jam Kerja Selesai.");
        return;
      }
      if (!formData.lokasi?.trim()) {
        focusAndScrollToField("lokasi", "Mohon pilih atau ketik Lokasi Pekerjaan.");
        return;
      }
      if (!formData.totalTenagaKerja || parseInt(formData.totalTenagaKerja) < 1) {
        focusAndScrollToField("totalTenagaKerja", "Mohon tentukan Total Tenaga Kerja (minimal 1 orang).");
        return;
      }

      // Validasi Personel Vendor & Internal Widatra (Wajib Diisi)
      if (!formData.penanggungJawab?.trim()) {
        focusAndScrollToField("penanggungJawab", "Mohon isi Nama Penanggung Jawab Vendor.");
        return;
      }
      if (!formData.noHpPJ?.trim()) {
        focusAndScrollToField("noHpPJ", "Mohon isi No. HP Penanggung Jawab Vendor.");
        return;
      }
      if (!formData.pengawasPekerjaan?.trim()) {
        focusAndScrollToField("pengawasPekerjaan", "Mohon isi Nama Pengawas Pekerjaan (User Widatra).");
        return;
      }
      if (!formData.noHpPengawas?.trim()) {
        focusAndScrollToField("noHpPengawas", "Mohon isi No. HP Pengawas Pekerjaan.");
        return;
      }
      if (!formData.pengawasHse?.trim()) {
        focusAndScrollToField("pengawasHse", "Mohon isi Nama Pengawas K3 / HSE Lapangan.");
        return;
      }
      if (!formData.noHpHse?.trim()) {
        focusAndScrollToField("noHpHse", "Mohon isi No. HP Pengawas K3 / HSE.");
        return;
      }
    } else if (currentStep === 2) {
      if (!formData.permitTypes || formData.permitTypes.length === 0) {
        focusAndScrollToField("section-permit-types", "Mohon pilih minimal satu Jenis Izin Kerja (Permit Type).");
        return;
      }
      if (formData.permitTypes.includes("Others") && !formData.otherPermitType?.trim()) {
        focusAndScrollToField("otherPermitType", "Mohon sebutkan jenis pekerjaan lainnya pada opsi Others.");
        return;
      }
      if (!formData.ppe || formData.ppe.length === 0) {
        focusAndScrollToField("section-ppe", "Mohon pilih minimal satu Alat Pelindung Diri (APD) Wajib.");
        return;
      }
    } else if (currentStep === 3) {
      if (!formData.pekerja || formData.pekerja.length === 0) {
        focusAndScrollToField("workers-section", "Mohon isi data Tenaga Kerja minimal 1 orang.");
        return;
      }
      for (let i = 0; i < formData.pekerja.length; i++) {
        const p = formData.pekerja[i];
        if (!p.nama || !p.nama.trim()) {
          focusAndScrollToField(`pekerja-nama-${i}`, `Mohon lengkapi Nama Lengkap tenaga kerja ke-${i + 1}.`);
          return;
        }
        if (!p.jabatan || !p.jabatan.trim()) {
          focusAndScrollToField(`pekerja-jabatan-${i}`, `Mohon lengkapi Jabatan tenaga kerja ke-${i + 1}.`);
          return;
        }
        if (!p.alamat || !p.alamat.trim()) {
          focusAndScrollToField(`pekerja-alamat-${i}`, `Mohon lengkapi Alamat domisili tenaga kerja ke-${i + 1}.`);
          return;
        }
        if (!p.id_card_photo) {
          focusAndScrollToField(`pekerja-foto-${i}`, `Mohon unggah Foto ID Card / KTP tenaga kerja ke-${i + 1}.`);
          return;
        }
      }
    }

    setCurrentStep((prev) => Math.min(prev + 1, 4));
  };
  const prevStep = () => {
    setSubmitError("");
    setCurrentStep((prev) => Math.max(prev - 1, 1));
  };

  const sanitizeErrorMessage = (msg: string) => {
    if (!msg) return "Mohon lengkapi seluruh data yang diperlukan.";
    const lower = msg.toLowerCase();
    if (lower.includes("jsa")) return "Mohon isi data Job Safety Analysis (JSA) minimal 1 tahapan kerja.";
    if (lower.includes("permit")) return "Mohon pilih minimal satu Jenis Izin Kerja.";
    if (lower.includes("ppe") || lower.includes("apd")) return "Mohon pilih minimal satu Alat Pelindung Diri (APD) Wajib.";
    if (lower.includes("pekerja") || lower.includes("worker")) return "Mohon lengkapi data Tenaga Kerja minimal 1 orang.";
    if (lower.includes("penanggungjawab") || lower.includes("pic")) return "Mohon isi Nama Penanggung Jawab Vendor.";
    if (lower.includes("kontraktor")) return "Mohon isi Nama Perusahaan Vendor.";
    return msg;
  };

  const handleSubmit = async () => {
    // Disclaimer acceptance validation (Poin 6)
    if (!formData.disclaimerAccepted) {
      setSubmitError("Pernyataan & Disclaimer Keselamatan Kerja (K3) wajib dicentang sebelum mengirimkan pengajuan.");
      setIsSubmitting(false);
      return;
    }
    setIsSubmitting(true);
    setSubmitError("");

    // Validasi kelengkapan sebelum submit
    if (!formData.namaKontraktor?.trim() || !formData.jenisPekerjaan?.trim() || !formData.mulaiKerja || !formData.selesaiKerja || !formData.jamKerjaMulai || !formData.jamKerjaAkhir || !formData.lokasi?.trim() || !formData.penanggungJawab?.trim() || !formData.noHpPJ?.trim() || !formData.pengawasPekerjaan?.trim() || !formData.noHpPengawas?.trim() || !formData.pengawasHse?.trim() || !formData.noHpHse?.trim()) {
      setCurrentStep(1);
      setTimeout(() => nextStep(), 50);
      setIsSubmitting(false);
      return;
    }

    if (!formData.permitTypes || formData.permitTypes.length === 0 || (formData.permitTypes.includes("Others") && !formData.otherPermitType?.trim()) || !formData.ppe || formData.ppe.length === 0) {
      setCurrentStep(2);
      setTimeout(() => nextStep(), 50);
      setIsSubmitting(false);
      return;
    }

    if (!formData.pekerja || formData.pekerja.length === 0 || formData.pekerja.some((p: any) => !p.nama?.trim() || !p.jabatan?.trim() || !p.alamat?.trim() || !p.id_card_photo)) {
      setCurrentStep(3);
      setTimeout(() => nextStep(), 50);
      setIsSubmitting(false);
      return;
    }

    // Validasi Step 4 (JSA)
    if (!formData.jsa || formData.jsa.length === 0) {
      setCurrentStep(4);
      focusAndScrollToField("jsa-section", "Mohon isi data Job Safety Analysis (JSA) minimal 1 tahapan kerja.");
      setIsSubmitting(false);
      return;
    }
    for (let i = 0; i < formData.jsa.length; i++) {
      const j = formData.jsa[i];
      if (!j.tahapan?.trim()) {
        setCurrentStep(4);
        focusAndScrollToField(`jsa-tahapan-${i}`, `Mohon lengkapi Tahapan Pekerjaan JSA pada baris ke-${i + 1}.`);
        setIsSubmitting(false);
        return;
      }
      if (!j.potensi?.trim()) {
        setCurrentStep(4);
        focusAndScrollToField(`jsa-potensi-${i}`, `Mohon lengkapi Potensi Bahaya/Risiko JSA pada baris ke-${i + 1}.`);
        setIsSubmitting(false);
        return;
      }
      if (!j.pengendalian?.trim()) {
        setCurrentStep(4);
        focusAndScrollToField(`jsa-pengendalian-${i}`, `Mohon lengkapi Pengendalian Bahaya JSA pada baris ke-${i + 1}.`);
        setIsSubmitting(false);
        return;
      }
      if (!j.tanggapDarurat?.trim()) {
        setCurrentStep(4);
        focusAndScrollToField(`jsa-tanggapDarurat-${i}`, `Mohon lengkapi Tanggap Darurat JSA pada baris ke-${i + 1}.`);
        setIsSubmitting(false);
        return;
      }
    }

    try {
      const payload = {
        ...formData,
        parentPermitId: formData.parentPermitId || extendState?.rawId || (typeof extendState?.originalId === "number" ? extendState.originalId : null) || undefined,
      };
      const res = await api.submitWorkPermit(payload);
      if (res.success) {
        setPermitNumber(res.data?.permit_number || "");
        setIsSuccess(true);
      } else {
        setSubmitError(sanitizeErrorMessage(res.message));
      }
    } catch (error: any) {
      console.error(error);
      setSubmitError(sanitizeErrorMessage(error.message));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isSuccess) {
    return (
      <div className="flex-1 flex flex-col h-full bg-background/50">
        <Header title="Izin Kerja" />
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
          <div className="w-16 h-16 bg-success-container text-success rounded-full flex items-center justify-center mb-6">
            <CheckCircle size={32} />
          </div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">Request Submitted!</h2>
          {permitNumber && (
            <p className="text-sm font-semibold text-primary mb-8">
              Nomor Izin Kerja: <span className="underline">{permitNumber}</span>
            </p>
          )}
          <div className="flex gap-3">
            <button 
              onClick={() => navigate("/my-requests")}
              className="px-6 py-2.5 bg-primary text-on-primary rounded-lg font-medium hover:opacity-90 transition-colors cursor-pointer"
            >
              Lihat Izin Saya
            </button>
            <button 
              onClick={() => navigate("/dashboard")}
              className="px-6 py-2.5 bg-white border border-gray-300 text-gray-700 rounded-lg font-medium hover:bg-gray-50 transition-colors cursor-pointer"
            >
              Ke Dashboard
            </button>
          </div>
        </div>
      </div>
    );
  }

  const steps = [
    { id: 1, title: "Izin Kerja & Vendor" },
    { id: 2, title: "Permit Type & APD" },
    { id: 3, title: "Data Tenaga Kerja" },
    { id: 4, title: "Job Safety Analysis" },
  ];

  return (
    <div className="flex-1 flex flex-col h-full bg-background overflow-hidden">
      <Header title="Izin Kerja" />
      
      <main className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8">
        <div className="max-w-5xl mx-auto">
          
          {/* Page Titles directly on background */}
          <div className="mb-6">
            <h2 className="text-2xl font-bold text-gray-900">
              {formData.requestType === "Perpanjangan"
                ? `Perpanjangan Izin Kerja Ke-${formData.extensionPhase || 1} (Fase ${formData.extensionPhase || 1})` 
                : "Pengajuan Izin Kerja"}
            </h2>
            <p className="text-sm text-gray-500 mt-1">
              {formData.requestType === "Perpanjangan" && formData.parentPermitNumber
                ? `Pengajuan perpanjangan masa berlaku untuk Dokumen Izin Kerja ${formData.parentPermitNumber} (Izin Induk: ${formData.rootPermitNumber || formData.parentPermitNumber}).`
                : "Formulir digital Izin Kerja, Safety Induction & JSA untuk rekanan dan tim operasional."}
            </p>
          </div>

          {extendState?.resubmitMode && (
            <div className={cn(
              "mb-6 p-4 border rounded-xl space-y-2 text-sm shadow-sm animate-in fade-in",
              formData.requestType === "Perpanjangan"
                ? "bg-amber-50/90 border-amber-200 text-amber-950"
                : "bg-blue-50/90 border-blue-200 text-blue-900"
            )}>
              <div className="flex items-center gap-2.5 font-bold">
                <RotateCcw size={18} className={formData.requestType === "Perpanjangan" ? "text-amber-700 shrink-0" : "text-blue-600 shrink-0"} />
                <span>
                  {formData.requestType === "Perpanjangan"
                    ? `Mode Pengajuan Kembali (Re-Submit) Perpanjangan Ke-${formData.extensionPhase || 1} — #${extendState.permitNumber || extendState.id}`
                    : `Mode Pengajuan Kembali (Re-Submit) Izin Kerja #${extendState.permitNumber || extendState.id}`}
                </span>
              </div>
              <p className={cn("text-xs leading-relaxed", formData.requestType === "Perpanjangan" ? "text-amber-800" : "text-blue-700")}>
                {formData.requestType === "Perpanjangan"
                  ? `Pengajuan ulang ini tetap menyambung ke izin acuan ${formData.parentPermitNumber || formData.rootPermitNumber || "induk"} (tanpa aturan min. H-3). Seluruh data pekerjaan, ${formData.pekerja?.length || 0} pekerja, APD, dan JSA telah dimuat — silakan perbaiki bagian yang ditolak lalu kirim ulang.`
                  : `Seluruh data pekerjaan, vendor, rincian ${formData.pekerja?.length || 0} tenaga kerja, dan tabel JSA keselamatan telah dimuat secara otomatis. Silakan tentukan periode tanggal kerja baru Anda di bawah ini lalu lanjutkan ke langkah berikutnya.`}
              </p>
              {extendState.rejectReason && (
                <div className="p-2.5 bg-white/80 rounded-lg border border-rose-200/80 text-xs text-rose-700">
                  <span className="font-bold">Catatan Penolakan Sebelumnya:</span> {extendState.rejectReason}
                </div>
              )}
            </div>
          )}

          {extendState?.extendMode && (
            <div className="mb-6 p-4 bg-amber-50/90 border border-amber-200 rounded-xl flex items-center justify-between gap-3 text-amber-900 text-sm shadow-sm animate-in fade-in">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-amber-100 text-amber-700 rounded-lg shrink-0">
                  <CalendarPlus size={20} />
                </div>
                <div>
                  <p className="font-bold text-amber-900">
                    Mode Perpanjangan Izin Aktif &mdash; Fase {formData.extensionPhase || 1} (Perpanjangan Ke-{formData.extensionPhase || 1})
                  </p>
                  <p className="text-xs text-amber-700 mt-0.5">
                    Data perusahaan, personel, APD, dan dokumen JSA dari izin <strong className="underline">{extendState.permitNumber || extendState.id}</strong> telah dimuat secara otomatis. Silakan tentukan periode lanjutan kerja (maks. 6 hari per tiket).
                  </p>
                </div>
              </div>
            </div>
          )}

          {submitError && (
            <div className="mb-6 p-4 bg-red-50/90 border border-red-200 rounded-xl flex items-center justify-between gap-3 text-red-700 text-sm shadow-sm animate-in fade-in">
              <div className="flex items-center gap-3">
                <AlertCircle size={20} className="shrink-0 text-red-600" />
                <span className="font-semibold text-red-800">{submitError}</span>
              </div>
              <button 
                type="button" 
                onClick={() => setSubmitError("")} 
                className="text-red-500 hover:text-red-800 p-1.5 rounded-md hover:bg-red-100 transition-colors cursor-pointer shrink-0"
                title="Tutup pesan"
                aria-label="Tutup pesan"
              >
                <X size={16} />
              </button>
            </div>
          )}
          
          {/* Mobile Stepper Header (< md) */}
          <div className="block md:hidden bg-white rounded-xl border border-gray-200 p-4 shadow-xs mb-4">
            <div className="flex items-center justify-between text-xs font-bold mb-2">
              <span className="text-primary uppercase tracking-wider">
                Langkah {currentStep} dari {steps.length}
              </span>
              <span className="text-gray-900 font-extrabold truncate max-w-[200px]">
                {steps[currentStep - 1]?.title}
              </span>
            </div>
            {/* Progress bar track */}
            <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
              <div 
                className="bg-primary h-2 rounded-full transition-all duration-300 ease-out"
                style={{ width: `${(currentStep / steps.length) * 100}%` }}
              />
            </div>
            {/* Quick step indicators */}
            <div className="flex items-center justify-between mt-2.5 px-0.5">
              {steps.map((s) => (
                <div 
                  key={s.id} 
                  className={cn(
                    "flex items-center gap-1 text-[10px] font-semibold",
                    currentStep === s.id ? "text-primary font-bold" : currentStep > s.id ? "text-emerald-600" : "text-gray-400"
                  )}
                >
                  <span className={cn(
                    "w-2 h-2 rounded-full",
                    currentStep === s.id ? "bg-primary" : currentStep > s.id ? "bg-emerald-500" : "bg-gray-200"
                  )} />
                  <span className="truncate">{s.id}. {s.title.split(" ")[0]}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Desktop Stepper Bar (>= md) */}
          <div className="hidden md:flex bg-white rounded-full border border-gray-200 px-6 py-4 shadow-sm mb-6 items-center justify-between">
            {steps.map((step, index) => {
              const isActive = currentStep === step.id;
              const isCompleted = currentStep > step.id;
              
              return (
                <div key={step.id} className="flex items-center flex-1 last:flex-none">
                  <div className="flex items-center gap-3">
                    <div className={cn(
                      "flex items-center justify-center w-8 h-8 rounded-full text-sm font-bold border-2 transition-colors",
                      isActive ? "bg-primary border-primary text-on-primary" : 
                      isCompleted ? "bg-white border-primary text-primary" : 
                      "bg-gray-50 border-gray-200 text-gray-400"
                    )}>
                      {step.id}
                    </div>
                    <span className={cn(
                      "text-sm font-medium whitespace-nowrap",
                      isActive || isCompleted ? "text-gray-900" : "text-gray-400"
                    )}>
                      {step.title}
                    </span>
                  </div>
                  
                  {/* Connector Line */}
                  {index < steps.length - 1 && (
                    <div className="flex-1 h-px bg-gray-200 mx-4"></div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Form Content Card */}
          <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
            <div className="p-6 md:p-8">
              {currentStep === 1 && <Step1DataKontraktor data={formData} updateData={updateFormData} />}
              {currentStep === 2 && <Step2PermitType data={formData} updateData={updateFormData} />}
              {currentStep === 3 && <Step3TenagaKerja data={formData} updateData={updateFormData} />}
              {currentStep === 4 && <Step4JSA data={formData} updateData={updateFormData} />}
            </div>

            {/* Footer Actions */}
            <div className="px-6 py-4 md:px-8 border-t border-gray-200 bg-gray-50 flex items-center justify-between">
              <button
                onClick={prevStep}
                disabled={currentStep === 1}
                className="px-6 py-2.5 rounded-lg font-medium text-sm text-gray-700 bg-white border border-gray-300 hover:bg-gray-50 disabled:opacity-50 transition-colors"
              >
                Back
              </button>
              
              {currentStep < 4 ? (
                <button
                  type="button"
                  onClick={nextStep}
                  className="px-6 py-2.5 rounded-lg font-medium text-sm text-on-primary bg-primary hover:opacity-90 transition-colors shadow-sm cursor-pointer"
                >
                  Next Step
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={!formData.disclaimerAccepted || isSubmitting}
                  className={cn(
                    "flex items-center gap-2 px-6 py-2.5 rounded-lg font-bold text-sm transition-all",
                    formData.disclaimerAccepted && !isSubmitting
                      ? "bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer shadow-md hover:shadow-lg active:scale-98"
                      : "bg-slate-300 text-slate-500 cursor-not-allowed border border-slate-300 shadow-none"
                  )}
                  title={!formData.disclaimerAccepted ? "Centang pernyataan keselamatan kerja terlebih dahulu" : "Kirim Pengajuan Izin Kerja"}
                >
                  {isSubmitting ? "Submitting..." : "Submit Permit"}
                </button>
              )}
            </div>
          </div>

        </div>
      </main>

      {/* Full Screen K3 Loading Animation saat Submit Permit */}
      {isSubmitting && (
        <K3Loader
          fullScreen
          size="lg"
          showSlogan
          text="Mengirim & Memproses Pengajuan Izin Kerja..."
        />
      )}
    </div>
  );
}
