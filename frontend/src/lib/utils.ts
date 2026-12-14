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

export function formatDateDDMMYY(dateStr?: string | null): string {
  if (!dateStr) return "-";
  try {
    const clean = String(dateStr).slice(0, 10);
    const parts = clean.split("-");
    if (parts.length === 3) {
      const year = parts[0];
      const month = parts[1];
      const day = parts[2];
      const yy = year.length === 4 ? year.slice(-2) : year;
      return `${day}/${month}/${yy}`;
    }
    const d = new Date(dateStr);
    if (!isNaN(d.getTime())) {
      const dd = String(d.getDate()).padStart(2, "0");
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      const yy = String(d.getFullYear()).slice(-2);
      return `${dd}/${mm}/${yy}`;
    }
    return dateStr;
  } catch {
    return dateStr || "-";
  }
}

/**
 * Safely parse a date string from API/DB without unwanted UTC offset additions.
 * If a string represents local time (WIB) but has ISO 'Z' or microseconds,
 * this function parses the literal year, month, day, hours, and minutes as intended.
 */
export function parseLocalDate(dateStr?: string | null): Date | null {
  if (!dateStr) return null;
  try {
    const normalized = String(dateStr).trim().replace(/Z$/i, "").replace("T", " ").split(".")[0];
    const [datePart, timePart] = normalized.split(" ");
    if (!datePart) return null;
    const dateParts = datePart.split("-").map(Number);
    if (dateParts.length !== 3 || dateParts.some(isNaN)) {
      const fallback = new Date(dateStr);
      return isNaN(fallback.getTime()) ? null : fallback;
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
