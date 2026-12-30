import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function calculateInclusiveDays(startDate?: string, endDate?: string): number {
  if (!startDate || !endDate) return 0;
  try {
    const s = parseLocalDate(startDate);
    const e = parseLocalDate(endDate);
    if (!s || !e) return 0;
    s.setHours(0, 0, 0, 0);
    e.setHours(0, 0, 0, 0);
    const diffTime = e.getTime() - s.getTime();
    const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));
    return Math.max(1, diffDays + 1);
  } catch {
    return 0;
  }
}

export function formatPermitStatus(status?: string | null): string {
  if (!status) return "";
  if (status === "Menunggu PIC Vendor") return "Menunggu PIC Widatra";
  if (
    status === "Menunggu Dept Head HRD&GA" ||
    status === "Menunggu Head Dept HRD&GA" ||
    status === "Menunggu GA Dept Head"
  ) {
    return "Menunggu HRD & GA Dept Head";
  }
  if (
    status === "Menunggu Head Division HRD&GA" ||
    status === "Menunggu GA Div Head"
  ) {
    return "Menunggu HRD & GA Division Head";
  }
  return status;
}

export const JAKARTA_TIMEZONE = "Asia/Jakarta";

/**
 * Mengambil komponen waktu saat ini (atau Date tertentu) secara akurat dalam zona waktu Asia/Jakarta (WIB).
 */
export function getJakartaDateParts(dateInput: Date = new Date()): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  isoDate: string;
  monthKey: string;
  ddmmyy: string;
  hhmm: string;
  hhmmDot: string;
  hhmmssDot: string;
} {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: JAKARTA_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(dateInput);

  const get = (type: string) => parts.find((p) => p.type === type)?.value || "00";
  const yearStr = get("year");
  const monthStr = get("month");
  const dayStr = get("day");
  const hourStr = get("hour") === "24" ? "00" : get("hour");
  const minuteStr = get("minute");
  const secondStr = get("second");

  return {
    year: Number(yearStr),
    month: Number(monthStr),
    day: Number(dayStr),
    hour: Number(hourStr),
    minute: Number(minuteStr),
    second: Number(secondStr),
    isoDate: `${yearStr}-${monthStr}-${dayStr}`,
    monthKey: `${yearStr}-${monthStr}`,
    ddmmyy: `${dayStr}/${monthStr}/${yearStr.slice(-2)}`,
    hhmm: `${hourStr}:${minuteStr}`,
    hhmmDot: `${hourStr}.${minuteStr}`,
    hhmmssDot: `${hourStr}.${minuteStr}.${secondStr}`,
  };
}

/**
 * Mengembalikan tanggal ISO (YYYY-MM-DD) dalam zona waktu Asia/Jakarta (pengganti toISOString().slice(0, 10)).
 */
export function formatJakartaISODate(dateInput: Date = new Date()): string {
  return getJakartaDateParts(dateInput).isoDate;
}

/**
 * Mengubah tanggal ke format standar DD/MM/YY dalam zona waktu Asia/Jakarta.
 */
export function formatDateDDMMYY(dateStr?: string | null): string {
  if (!dateStr) return "-";
  try {
    const raw = String(dateStr).trim();
    const hasExplicitTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw);
    if (!hasExplicitTz) {
      const clean = raw.slice(0, 10);
      const parts = clean.split("-");
      if (parts.length === 3 && parts[0].length === 4) {
        return `${parts[2].padStart(2, "0")}/${parts[1].padStart(2, "0")}/${parts[0].slice(-2)}`;
      }
    }
    const d = parseLocalDate(raw);
    if (d && !isNaN(d.getTime())) {
      const dd = String(d.getDate()).padStart(2, "0");
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      const yy = String(d.getFullYear()).slice(-2);
      return `${dd}/${mm}/${yy}`;
    }
    return raw;
  } catch {
    return dateStr || "-";
  }
}

/**
 * Memformat tanggal & jam ke DD/MM/YY, HH.mm WIB dalam zona waktu Asia/Jakarta.
 */
export function formatDateTimeDDMMYY(
  dateStr?: string | null,
  options?: { withSeconds?: boolean; includeWib?: boolean }
): string {
  if (!dateStr) return "-";
  try {
    const raw = String(dateStr).trim();
    const d = parseLocalDate(raw);
    if (!d || isNaN(d.getTime())) return raw;

    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yy = String(d.getFullYear()).slice(-2);
    const hasTime = raw.includes(":") || (raw.includes("T") && raw.length > 10);
    if (!hasTime) {
      return `${dd}/${mm}/${yy}`;
    }

    const hh = String(d.getHours()).padStart(2, "0");
    const mi = String(d.getMinutes()).padStart(2, "0");
    const ss = String(d.getSeconds()).padStart(2, "0");
    const timeStr = options?.withSeconds ? `${hh}.${mi}.${ss}` : `${hh}.${mi}`;
    return `${dd}/${mm}/${yy}, ${timeStr}${options?.includeWib === false ? "" : " WIB"}`;
  } catch {
    return dateStr || "-";
  }
}

/**
 * Parse tanggal/waktu dari API secara konsisten ke jam dinding Asia/Jakarta (WIB):
 * - Jika string membawa zona waktu UTC ('Z') atau offset ('+07:00', dll.), dikonversi akurat ke Asia/Jakarta.
 * - Jika string sudah lokal ('YYYY-MM-DD' atau 'YYYY-MM-DD HH:mm:ss'), di-parse apa adanya tanpa geser timezone OS.
 */
export function parseLocalDate(dateStr?: string | null): Date | null {
  if (!dateStr) return null;
  try {
    const raw = String(dateStr).trim();
    if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw)) {
      const instant = new Date(raw);
      if (!isNaN(instant.getTime())) {
        const jkt = getJakartaDateParts(instant);
        return new Date(jkt.year, jkt.month - 1, jkt.day, jkt.hour, jkt.minute, jkt.second);
      }
    }

    const normalized = raw.replace("T", " ").split(".")[0];
    const [datePart, timePart] = normalized.split(" ");
    if (!datePart) return null;
    const dateParts = datePart.split("-").map(Number);
    if (dateParts.length !== 3 || dateParts.some(isNaN)) {
      const fallback = new Date(raw);
      if (isNaN(fallback.getTime())) return null;
      const jkt = getJakartaDateParts(fallback);
      return new Date(jkt.year, jkt.month - 1, jkt.day, jkt.hour, jkt.minute, jkt.second);
    }
    const timeParts = timePart ? timePart.split(":").map(Number) : [0, 0, 0];
    return new Date(
      dateParts[0],
      dateParts[1] - 1,
      dateParts[2],
      timeParts[0] || 0,
      timeParts[1] || 0,
      timeParts[2] || 0
    );
  } catch {
    return null;
  }
}

export function resolveCumulativeEndDate(projectChain?: any[], fallbackEndDate?: string): string {
  const chain = Array.isArray(projectChain)
    ? projectChain.filter((p: any) => p?.status !== "Ditolak" && p?.end_date)
    : [];
  if (chain.length === 0) return fallbackEndDate || "";
  const maxEnd = chain.reduce((max: string, p: any) => {
    const d = String(p.end_date).substring(0, 10);
    return !max || d > max ? d : max;
  }, fallbackEndDate ? String(fallbackEndDate).substring(0, 10) : "");
  return maxEnd || fallbackEndDate || "";
}

export function getStageApprovalPermission(status?: string | null): string | null {
  switch (status) {
    case "Menunggu PIC Vendor":
    case "Menunggu PIC Widatra":
      return "review.pic.approve";
    case "Menunggu HSE":
      return "review.hse.approve";
    case "Menunggu Dept Head HRD&GA":
    case "Menunggu Head Dept HRD&GA":
    case "Menunggu GA Dept Head":
      return "review.ga_dept.approve";
    case "Menunggu Head Division HRD&GA":
    case "Menunggu GA Div Head":
      return "review.ga_div.approve";
    default:
      return null;
  }
}
