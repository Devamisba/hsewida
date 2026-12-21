import { api } from "@/services/api";

export interface FacilityLocationOption {
  id: number;
  name: string;
}

/**
 * Mengambil daftar Lokasi Fasilitas K3 aktif dari Master Data (`/master/facility-locations`).
 */
export async function fetchActiveFacilityLocations(): Promise<FacilityLocationOption[]> {
  try {
    const res = await api.getFacilityLocations({ active_only: true });
    if (res?.success && Array.isArray(res.data)) {
      return res.data
        .filter((item: any) => item?.id && item?.name)
        .map((item: any) => ({
          id: Number(item.id),
          name: String(item.name).trim(),
        }));
    }
  } catch {
    // Kembalikan array kosong bila gagal memuat
  }
  return [];
}

/**
 * Memastikan lokasi fasilitas saat ini tetap tersedia di opsi dropdown walau sudah dinonaktifkan.
 */
export function mergeFacilityLocationOptions(
  options: FacilityLocationOption[],
  current?: { id?: number | null; name?: string | null } | string | null
): FacilityLocationOption[] {
  const list = [...options];
  const currentName = typeof current === "string"
    ? current.trim()
    : String(current?.name || "").trim();
  const currentId = typeof current === "object" && current?.id ? Number(current.id) : 0;

  if (!currentName) return list;

  const exists = list.some(
    (opt) => (currentId > 0 && opt.id === currentId) || opt.name.toLowerCase() === currentName.toLowerCase()
  );
  if (!exists) {
    list.unshift({ id: currentId, name: currentName });
  }
  return list;
}

/**
 * Helper seragam untuk membaca nama lokasi detail penempatan fasilitas K3 (memprioritaskan facility_location).
 */
export function getFacilityDetailLocation(facility: any): string {
  if (!facility) return "-";
  if (facility.facility_location?.name) return String(facility.facility_location.name);
  if (typeof facility.location === "object" && facility.location?.name) return String(facility.location.name);
  if (typeof facility.location === "string" && facility.location.trim()) return facility.location.trim();
  return "-";
}
