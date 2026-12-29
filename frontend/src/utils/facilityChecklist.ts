export interface FailedChecklistItem {
  id?: string | null;
  code?: string | null;
  label: string;
  jawaban: string;
  damage_description?: string | null;
}

const FAIL_ANSWER_KEYWORDS = [
  "tidak",
  "rendah",
  "tinggi",
  "false",
  "expired",
  "ada expired",
  "putus",
  "rusak",
  "macet",
  "terhalang",
  "kurang",
  "habis",
  "kosong",
  "berantakan",
  "kotor",
  "mati",
  "pudar",
  "buram",
  "goyang",
  "retak",
  "terkunci",
  "tergembok",
  "pecah",
  "buntu",
  "tersumbat",
  "drop",
  "kritis",
  "minor",
  "perhatian",
  "nok",
];

/**
 * Menentukan apakah 1 butir hasil checklist inspeksi lolos / sesuai standar.
 */
export function isChecklistItemPassed(item: any): boolean {
  if (!item || typeof item !== "object") return true;
  if (item.passed === false) return false;

  const ans = String(item.jawaban || "").toLowerCase().trim();
  if (ans) {
    for (const kw of FAIL_ANSWER_KEYWORDS) {
      if (ans === kw || ans.includes(kw)) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Mengambil inspeksi terbaru dari objek fasilitas (mendukung `latest_inspection` maupun array `inspections`).
 */
export function getLatestFacilityInspection(facility: any): any | null {
  if (!facility) return null;
  if (facility.latest_inspection) return facility.latest_inspection;
  if (Array.isArray(facility.inspections) && facility.inspections.length > 0) {
    return facility.inspections[0];
  }
  return null;
}

/**
 * Mengekstrak daftar parameter checklist yang gagal / merah dari 1 inspeksi.
 */
export function extractFailedChecklistItems(inspection: any): FailedChecklistItem[] {
  if (!inspection) return [];
  // Jika inspeksi sudah berstatus Pass (termasuk setelah Catat Refill / penutupan CAPA), tidak ada item gagal aktif
  if (String(inspection.result_status || "").toLowerCase() === "pass") {
    return [];
  }
  const results = Array.isArray(inspection?.checklist_results) ? inspection.checklist_results : [];
  return results
    .filter((r: any) => !isChecklistItemPassed(r))
    .map((r: any) => ({
      id: r.id ?? null,
      code: r.code ?? null,
      label: r.label || r.item || r.code || "Parameter Checklist",
      jawaban: r.jawaban || "Tidak Sesuai",
      damage_description: r.damage_description || null,
    }));
}

/**
 * Menghitung sisa hari kadaluarsa dari tanggal `YYYY-MM-DD`.
 */
export function getDaysUntilDate(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const parsed = new Date(`${String(dateStr).slice(0, 10)}T00:00:00`);
  if (isNaN(parsed.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((parsed.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}
