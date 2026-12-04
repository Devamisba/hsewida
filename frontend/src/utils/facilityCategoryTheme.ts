export type FacilityCategoryKey =
  | "apar"
  | "hydrant"
  | "p3k"
  | "emergency_door"
  | "safety_mirror"
  | "assembly_point";

export interface FacilityCategoryTheme {
  key: FacilityCategoryKey;
  label: string;
  shortLabel: string;
  tabId: string;
  hex: string;
  attentionHex?: string;
  iconClass: string;
  tileClass: string;
  tileLabelClass: string;
  tileCountClass: string;
  tabActiveClass: string;
  badgeClass: string;
}

const THEMES: Record<FacilityCategoryKey, FacilityCategoryTheme> = {
  apar: {
    key: "apar",
    label: "APAR",
    shortLabel: "APAR",
    tabId: "apar",
    hex: "#e11d48",
    attentionHex: "#ef4444",
    iconClass: "text-red-500",
    tileClass: "bg-red-50/70 border-red-100 hover:border-red-200",
    tileLabelClass: "text-red-800",
    tileCountClass: "text-red-950",
    tabActiveClass: "bg-red-50 text-red-700 border-red-200 shadow-sm font-bold",
    badgeClass: "bg-red-50 text-red-700 border border-red-200",
  },
  hydrant: {
    key: "hydrant",
    label: "Hydrant",
    shortLabel: "Hydrant",
    tabId: "hydrant",
    hex: "#0284c7",
    iconClass: "text-blue-500",
    tileClass: "bg-blue-50/70 border-blue-100 hover:border-blue-200",
    tileLabelClass: "text-blue-800",
    tileCountClass: "text-blue-950",
    tabActiveClass: "bg-blue-50 text-blue-700 border-blue-200 shadow-sm font-bold",
    badgeClass: "bg-blue-50 text-blue-700 border border-blue-200",
  },
  p3k: {
    key: "p3k",
    label: "P3K",
    shortLabel: "P3K",
    tabId: "p3k",
    hex: "#10b981",
    iconClass: "text-emerald-600",
    tileClass: "bg-emerald-50/70 border-emerald-100 hover:border-emerald-200",
    tileLabelClass: "text-emerald-800",
    tileCountClass: "text-emerald-950",
    tabActiveClass: "bg-emerald-50 text-emerald-700 border-emerald-200 shadow-sm font-bold",
    badgeClass: "bg-emerald-50 text-emerald-700 border border-emerald-200",
  },
  emergency_door: {
    key: "emergency_door",
    label: "Pintu Emergency",
    shortLabel: "Pintu Emergency",
    tabId: "emergency",
    hex: "#0d9488",
    iconClass: "text-teal-600",
    tileClass: "bg-teal-50/70 border-teal-100 hover:border-teal-200",
    tileLabelClass: "text-teal-800",
    tileCountClass: "text-teal-950",
    tabActiveClass: "bg-teal-50 text-teal-700 border-teal-200 shadow-sm font-bold",
    badgeClass: "bg-teal-50 text-teal-700 border border-teal-200",
  },
  safety_mirror: {
    key: "safety_mirror",
    label: "Safety Mirror",
    shortLabel: "Safety Mirror",
    tabId: "mirror",
    hex: "#d97706",
    iconClass: "text-amber-600",
    tileClass: "bg-amber-50/70 border-amber-100 hover:border-amber-200",
    tileLabelClass: "text-amber-800",
    tileCountClass: "text-amber-950",
    tabActiveClass: "bg-amber-50 text-amber-700 border-amber-200 shadow-sm font-bold",
    badgeClass: "bg-amber-50 text-amber-700 border border-amber-200",
  },
  assembly_point: {
    key: "assembly_point",
    label: "Assembly Point",
    shortLabel: "Assembly Point",
    tabId: "assembly",
    hex: "#4f46e5",
    iconClass: "text-indigo-600",
    tileClass: "bg-indigo-50/70 border-indigo-100 hover:border-indigo-200",
    tileLabelClass: "text-indigo-800",
    tileCountClass: "text-indigo-950",
    tabActiveClass: "bg-indigo-50 text-indigo-700 border-indigo-200 shadow-sm font-bold",
    badgeClass: "bg-indigo-50 text-indigo-700 border border-indigo-200",
  },
};

export function normalizeFacilityCategoryKey(raw?: string | null): FacilityCategoryKey | null {
  const c = (raw || "").toLowerCase().trim();
  if (!c) return null;
  if (c === "apar") return "apar";
  if (c === "hydrant") return "hydrant";
  if (c === "p3k" || c === "kotak_p3k") return "p3k";
  if (c === "emergency_door" || c === "emergency" || c === "pintu_darurat") return "emergency_door";
  if (c === "safety_mirror" || c === "mirror" || c === "cermin") return "safety_mirror";
  if (c === "assembly_point" || c === "assembly" || c === "titik_kumpul") return "assembly_point";
  return null;
}

export function getFacilityCategoryTheme(raw?: string | null): FacilityCategoryTheme | null {
  const key = normalizeFacilityCategoryKey(raw);
  return key ? THEMES[key] : null;
}
