import { api } from "@/services/api";

export const DEFAULT_AREA_ZONES = [
  "UMUM",
  "FACTORY 1",
  "FACTORY 2 & WORKSHOP",
  "WARE HOUSE",
  "LAB QC",
];

/**
 * Mengambil daftar nama Zona Kawasan aktif dari Master Data (`/master/area-zones`).
 * Jatuh kembali ke daftar default bila request gagal atau tabel belum terisi.
 */
export async function fetchActiveZoneNames(): Promise<string[]> {
  try {
    const res = await api.getAreaZones({ active_only: true });
    if (res?.success && Array.isArray(res.data) && res.data.length > 0) {
      return res.data
        .map((z: any) => String(z?.name || "").trim().toUpperCase())
        .filter(Boolean);
    }
  } catch {
    // Gunakan fallback bawaan bila API gagal
  }
  return [...DEFAULT_AREA_ZONES];
}

/**
 * Memastikan nilai zona saat ini tetap tersedia di opsi dropdown walau zona tersebut dinonaktifkan.
 */
export function mergeZoneOptions(zoneNames: string[], currentValue?: string | null): string[] {
  const normalizedCurrent = String(currentValue || "").trim().toUpperCase();
  const base = zoneNames.length > 0 ? [...zoneNames] : [...DEFAULT_AREA_ZONES];
  if (normalizedCurrent && !base.includes(normalizedCurrent)) {
    base.push(normalizedCurrent);
  }
  return base;
}
