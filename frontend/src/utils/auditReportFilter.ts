export interface AuditFilterScope {
  check_status: "ALL" | "CHECKED" | "UNCHECKED" | "PENDING" | "VERIFIED";
  result_status: "ALL" | "Pass" | "Fail";
  tipe_item: "ALL" | "CONSUMABLE" | "KONDISI";
  status_k3: string;
  date_range: "all" | "today" | "last_7_days" | "this_month";
  search: string;
}

export function normalizeAuditFilterScope(raw?: Partial<Record<string, string | null>>): AuditFilterScope {
  let rawCheck = String(raw?.check_status || "ALL").trim().toUpperCase();
  if (rawCheck === "CHECKED_MONTH") rawCheck = "CHECKED";
  if (rawCheck === "UNCHECKED_MONTH") rawCheck = "UNCHECKED";
  const check_status = (["CHECKED", "UNCHECKED", "PENDING", "VERIFIED"].includes(rawCheck)
    ? rawCheck
    : "ALL") as AuditFilterScope["check_status"];

  const rawResult = String(raw?.result_status || "ALL").trim().toLowerCase();
  const result_status = (rawResult === "pass" ? "Pass" : rawResult === "fail" ? "Fail" : "ALL") as AuditFilterScope["result_status"];

  const rawTipe = String(raw?.tipe_item || "ALL").trim().toUpperCase();
  const tipe_item = (["CONSUMABLE", "KONDISI"].includes(rawTipe)
    ? rawTipe
    : "ALL") as AuditFilterScope["tipe_item"];

  const rawStatusK3 = String(raw?.status_k3 || "ALL").trim().toUpperCase();
  const status_k3 = rawStatusK3 && rawStatusK3 !== "ALL" ? rawStatusK3 : "ALL";

  const rawRange = String(raw?.date_range || "all").trim().toLowerCase();
  const date_range = (["today", "last_7_days", "this_month"].includes(rawRange)
    ? rawRange
    : "all") as AuditFilterScope["date_range"];

  const search = String(raw?.search || "").trim();

  return { check_status, result_status, tipe_item, status_k3, date_range, search };
}

export function hasCustomAuditFilter(scope: AuditFilterScope): boolean {
  return (
    scope.check_status !== "ALL" ||
    scope.result_status !== "ALL" ||
    scope.tipe_item !== "ALL" ||
    scope.status_k3 !== "ALL" ||
    scope.date_range !== "all" ||
    scope.search !== ""
  );
}

export function buildAuditFilterSummary(scope?: Partial<AuditFilterScope> | null): string {
  if (!scope) return "";
  const s = normalizeAuditFilterScope(scope as any);
  const parts: string[] = [];
  if (s.check_status === "CHECKED") parts.push("Status Cek: Sudah Dicek");
  else if (s.check_status === "UNCHECKED") parts.push("Status Cek: Belum Dicek");
  else if (s.check_status === "VERIFIED") parts.push("Status Cek: Terverifikasi Safety Officer");
  else if (s.check_status === "PENDING") parts.push("Status Cek: Menunggu Safety Officer");

  if (s.result_status === "Pass") parts.push("Hasil: Baik / Lolos");
  else if (s.result_status === "Fail") parts.push("Hasil: Ada Temuan");

  if (s.tipe_item === "CONSUMABLE") parts.push("Tipe: Consumable");
  else if (s.tipe_item === "KONDISI") parts.push("Tipe: Kondisi Fisik");

  if (s.status_k3 !== "ALL") parts.push(`Status K3: ${s.status_k3}`);

  if (s.date_range === "today") parts.push("Waktu: Hari Ini");
  else if (s.date_range === "last_7_days") parts.push("Waktu: 7 Hari Terakhir");
  else if (s.date_range === "this_month") parts.push("Waktu: Bulan Ini");

  if (s.search) parts.push(`Cari: "${s.search}"`);
  return parts.join(" • ");
}

export function matchesAdditionalMonitoringFilters(row: any, scope: AuditFilterScope): boolean {
  const fac = row?.facility || row || {};
  const tipe = String(fac.tipe_item || row?.tipe_item || "").toUpperCase();

  if (scope.tipe_item !== "ALL" && tipe !== scope.tipe_item) {
    return false;
  }

  const sf = scope.status_k3;
  if (sf !== "ALL") {
    const days = fac.days_until_expired;
    const calc = String(fac.calculated_status || row?.calculated_status || fac.status || "").toUpperCase();
    const isOverdue = Boolean(fac.is_overdue);

    if (sf === "AMAN") {
      if (tipe === "CONSUMABLE") {
        if (days !== null && days !== undefined && days <= 365) return false;
      } else if (calc !== "AMAN" && calc !== "GOOD" && calc !== "BAIK") {
        return false;
      }
    } else if (sf === "H_1TAHUN") {
      if (tipe !== "CONSUMABLE" || days === null || days === undefined || days <= 180 || days > 365) return false;
    } else if (sf === "H_6BULAN" || sf === "H_5BULAN") {
      if (tipe !== "CONSUMABLE" || days === null || days === undefined || days <= 90 || days > 180) return false;
    } else if (sf === "H_3BULAN" || sf === "MENDEKATI_KADALUARSA" || sf === "H_1BULAN") {
      if (tipe !== "CONSUMABLE" || days === null || days === undefined || days < 0 || days > 90) return false;
    } else if (sf === "KADALUARSA") {
      if (tipe !== "CONSUMABLE" || days === null || days === undefined || days >= 0) return false;
    } else if (sf === "BAIK") {
      if (calc !== "BAIK" && calc !== "GOOD") return false;
    } else if (sf === "PERLU_PERHATIAN") {
      if (calc !== "PERLU_PERHATIAN" && calc !== "NEEDS ATTENTION") return false;
    } else if (sf === "RUSAK") {
      if (calc !== "RUSAK" && calc !== "CRITICAL" && calc !== "PERLU_PERHATIAN" && calc !== "NEEDS ATTENTION") return false;
    } else if (sf === "JADWAL_TERLEWAT") {
      if (calc !== "JADWAL_TERLEWAT" && !isOverdue) return false;
    }
  }

  return true;
}
