import jsPDF from "jspdf";
import { formatDateDDMMYY, getJakartaDateParts } from "@/lib/utils";

export type AuditCategoryKey =
  | "apar"
  | "p3k"
  | "hydrant"
  | "safety_mirror"
  | "emergency_door"
  | "assembly_point";

export interface AuditReportSignatures {
  submittedByName?: string | null;
  submittedAt?: string | null;
  submittedBySafetyOfficer?: boolean;
  safetyOfficerName?: string | null;
  safetyOfficerApprovedAt?: string | null;
  sectionHeadName?: string | null;
  sectionHeadApprovedAt?: string | null;
}

export interface AuditReportExportOptions {
  category?: string; // "all" or one of AuditCategoryKey / tab alias
  zoneLabel?: string; // "ALL" or specific zone name
  month: string; // "YYYY-MM"
  generatedDate?: Date;
  skipImages?: boolean; // Useful for headless verification tests
  signatures?: AuditReportSignatures;
  hasActiveFilter?: boolean; // Skip empty category sheets when specific sub-filters are applied
  inspectorNotes?: string | null; // Submitted note by Inspektor (printed under Detail)
  safetyOfficerNotes?: string | null; // Approval note by Safety Officer (printed under Detail)
  sectionHeadNotes?: string | null; // Final approval note by HSE Section Head (printed under Detail)
}

interface CategoryConfig {
  key: AuditCategoryKey;
  sheetName: string;
  checkboxLabel: string;
  totalLabel: string;
  goodLabel: string;
  badLabel: string;
  extraLabel?: string;
}

const AUDIT_CATEGORIES: CategoryConfig[] = [
  {
    key: "apar",
    sheetName: "APAR",
    checkboxLabel: "APAR",
    totalLabel: "Total APAR",
    goodLabel: "APAR dalam Kondisi Baik",
    badLabel: "APAR dalam Kondisi Rusak",
    extraLabel: "APAR Expired Date",
  },
  {
    key: "p3k",
    sheetName: "P3K",
    checkboxLabel: "P3K",
    totalLabel: "Total Kotak P3K",
    goodLabel: "Isi Kotak Lengkap/Tidak berkurang",
    badLabel: "Isi Kotak Kurang",
    extraLabel: "Isi Kotak perlu Restock",
  },
  {
    key: "hydrant",
    sheetName: "Hydrant",
    checkboxLabel: "Hydrant",
    totalLabel: "Total Hydrant",
    goodLabel: "Hydrant dalam Kondisi Baik",
    badLabel: "Hydrant dalam Kondisi Rusak",
  },
  {
    key: "safety_mirror",
    sheetName: "Safety Mirror",
    checkboxLabel: "Safety Mirror",
    totalLabel: "Total Safety Mirror",
    goodLabel: "Safety Mirror dalam Kondisi Baik",
    badLabel: "Safety Mirror dalam Kondisi Rusak",
  },
  {
    key: "emergency_door",
    sheetName: "Emergency Door",
    checkboxLabel: "Emergency Door",
    totalLabel: "Total Emergency Door",
    goodLabel: "Emergency Door dalam Kondisi Baik",
    badLabel: "Emergency Door dalam Kondisi Rusak",
  },
  {
    key: "assembly_point",
    sheetName: "Assembly Point",
    checkboxLabel: "Assembly Point",
    totalLabel: "Total Assembly Point",
    goodLabel: "Assembly Point dalam Kondisi Baik",
    badLabel: "Assembly Point dalam Kondisi Rusak",
  },
];

const MONTHS_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

export function normalizeAuditCategoryKey(raw?: string): AuditCategoryKey | "all" {
  const val = String(raw || "all").trim().toLowerCase();
  if (!val || val === "all") return "all";
  if (val === "emergency") return "emergency_door";
  if (val === "mirror") return "safety_mirror";
  if (val === "assembly") return "assembly_point";
  if (
    val === "apar" ||
    val === "p3k" ||
    val === "hydrant" ||
    val === "safety_mirror" ||
    val === "emergency_door" ||
    val === "assembly_point"
  ) {
    return val;
  }
  return "all";
}

function parseMonthYear(monthStr: string): { year: string; monthName: string; slug: string } {
  const match = /^(\d{4})-(\d{2})$/.exec(String(monthStr || "").trim());
  const jkt = getJakartaDateParts();
  if (!match) {
    const mIdx = Math.max(0, Math.min(11, Number(jkt.month) - 1));
    const mName = MONTHS_ID[mIdx];
    const yearStr = String(jkt.year);
    return {
      year: yearStr,
      monthName: mName,
      slug: `${mName}_${yearStr}`,
    };
  }
  const year = match[1];
  const monthIdx = Math.max(0, Math.min(11, parseInt(match[2], 10) - 1));
  const monthName = MONTHS_ID[monthIdx] || match[2];
  return { year, monthName, slug: `${monthName}_${year}` };
}

function formatDateSlash(date: Date): string {
  return getJakartaDateParts(date).ddmmyy;
}

function formatSignatureDate(dateStr?: string | null): string {
  if (!dateStr) return "";
  try {
    const s = String(dateStr).trim();
    const iso = /Z|[+-]\d{2}:?\d{2}$/.test(s)
      ? s
      : s.includes(" ") || s.includes("T")
      ? `${s.replace(" ", "T")}+07:00`
      : `${s}T00:00:00+07:00`;
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(dateStr);
    const jkt = getJakartaDateParts(d);
    return `${jkt.ddmmyy} ${jkt.hhmm} WIB`;
  } catch {
    return "";
  }
}

function isRowFailed(row: any): boolean {
  if (!row?.has_inspection) return false;
  if (String(row.result_status || "").toLowerCase() === "fail") return true;
  if (Array.isArray(row.checklist_results) && row.checklist_results.length > 0) {
    return row.checklist_results.some((c: any) => c?.passed === false);
  }
  return false;
}

function isExpiringWithin3Months(row: any): boolean {
  const fac = row?.facility || {};
  const tier = String(fac.expiry_tier || "").toUpperCase();
  if (tier === "H_3BULAN" || tier === "KADALUARSA") return true;
  const days = fac.days_until_expired;
  return typeof days === "number" && !Number.isNaN(days) && days <= 90;
}

function isRefillRequested(row: any): boolean {
  const vs = String(row?.verification_status || row?.check_status || "").toUpperCase();
  return vs === "REFILL_REQUESTED";
}

function extractUnitLabel(row: any): string {
  const fac = row?.facility || {};
  const code = row?.facility_code || fac.code || "-";
  const loc =
    row?.location_name ||
    fac.facility_location?.name ||
    (typeof fac.location === "object" ? fac.location?.name : fac.location) ||
    "Area Pabrik";
  return `${code} (${loc})`;
}

function extractFailureSummary(row: any): string {
  const results = Array.isArray(row?.checklist_results) ? row.checklist_results : [];
  const failedItems = results
    .filter((c: any) => c?.passed === false)
    .map((c: any) => {
      const label = c.label || c.title || c.code || c.id || "Parameter";
      const desc = c.damage_description ? `: ${c.damage_description}` : c.jawaban ? ` (${c.jawaban})` : "";
      return `${label}${desc}`;
    });

  const parts: string[] = [];
  if (failedItems.length > 0) parts.push(failedItems.join(", "));
  const notes = String(row?.notes || "").trim();
  if (notes && notes !== "-") parts.push(`Catatan: ${notes}`);
  const picNotes = String(row?.verification_notes || "").trim();
  if (picNotes && picNotes !== "-") parts.push(`PIC: ${picNotes}`);

  return parts.length > 0 ? parts.join(" - ") : "Kondisi ditemukan rusak / tidak sesuai standar";
}

export function buildCategoryAuditStats(rows: any[], cfg: CategoryConfig) {
  const categoryRows = rows.filter(
    (r) => r?.status_aktif !== false && normalizeAuditCategoryKey(r?.category || r?.facility?.category) === cfg.key
  );

  const total = categoryRows.length;
  const inspectedRows = categoryRows.filter((r) => !!r.has_inspection);
  const checked = inspectedRows.length;
  const unchecked = Math.max(0, total - checked);

  const badRows = inspectedRows.filter(isRowFailed);
  const bad = badRows.length;
  const good = Math.max(0, checked - bad);

  let extraValue: number | null = null;
  const detailLines: string[] = [];

  if (cfg.key === "apar") {
    const expiringRows = categoryRows.filter(isExpiringWithin3Months);
    extraValue = expiringRows.length;

    const seen = new Set<string>();
    badRows.forEach((r) => {
      const key = String(r.facility_id || r.facility_code);
      seen.add(key);
      detailLines.push(`- [Rusak] ${extractUnitLabel(r)}: ${extractFailureSummary(r)}`);
    });
    expiringRows.forEach((r) => {
      const fac = r.facility || {};
      const exp = formatDateDDMMYY(fac.consumable_cycle?.expired_at);
      const days = fac.days_until_expired;
      const expNote =
        typeof days === "number" && days < 0
          ? `Kadaluarsa (${exp})`
          : `Exp < 3 Bulan (${exp}${typeof days === "number" ? `, ${days} hari lagi` : ""})`;
      const tag = seen.has(String(r.facility_id || r.facility_code)) ? "[Rusak & Exp]" : "[Exp < 3 Bln]";
      detailLines.push(`- ${tag} ${extractUnitLabel(r)}: ${expNote}`);
    });
    if (detailLines.length === 0) {
      detailLines.push("- (Seluruh unit APAR dalam kondisi baik dan masa berlaku aman)");
    }
  } else if (cfg.key === "p3k") {
    const restockRows = categoryRows.filter(
      (r) => isRefillRequested(r) || isRowFailed(r) || isExpiringWithin3Months(r)
    );
    extraValue = restockRows.length;

    restockRows.forEach((r) => {
      const tags: string[] = [];
      if (isRowFailed(r)) tags.push("Isi Kurang");
      if (isRefillRequested(r)) tags.push("Perlu Restock");
      if (isExpiringWithin3Months(r)) {
        const exp = formatDateDDMMYY(r.facility?.consumable_cycle?.expired_at);
        tags.push(`Exp < 3 Bln (${exp})`);
      }

      const results = Array.isArray(r.checklist_results) ? r.checklist_results : [];
      const kurangItems = results
        .filter((c: any) => c?.passed === false)
        .map((c: any) => (c.damage_description ? `${c.label || c.title}: ${c.damage_description}` : c.label || c.title || c.code));

      const detailParts: string[] = [];
      if (kurangItems.length > 0) detailParts.push(`Item kurang: ${kurangItems.join(", ")}`);
      const notes = String(r.notes || "").trim();
      if (notes && notes !== "-") detailParts.push(`Catatan: ${notes}`);
      const picNotes = String(r.verification_notes || "").trim();
      if (picNotes && picNotes !== "-") detailParts.push(`PIC: ${picNotes}`);

      const suffix = detailParts.length > 0 ? ` - ${detailParts.join(" | ")}` : "";
      detailLines.push(`- ${extractUnitLabel(r)} [${tags.join(", ")}]${suffix}`);
    });
    if (detailLines.length === 0) {
      detailLines.push("- (Seluruh kotak P3K dalam kondisi lengkap dan tidak memerlukan restock)");
    }
  } else {
    badRows.forEach((r) => {
      detailLines.push(`- ${extractUnitLabel(r)}: ${extractFailureSummary(r)}`);
    });
    if (detailLines.length === 0) {
      detailLines.push(`- (Seluruh unit ${cfg.checkboxLabel} dalam kondisi baik)`);
    }
  }

  return {
    total,
    checked,
    unchecked,
    good,
    bad,
    extraValue,
    detailText: detailLines.join("\n"),
  };
}

async function loadPublicImageBytes(path: string): Promise<Uint8Array | null> {
  try {
    const res = await fetch(path);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

function drawCheckbox(pdf: jsPDF, cx: number, cy: number, checked: boolean) {
  const size = 3.4;
  const x = cx - size / 2;
  const y = cy - size / 2;
  pdf.setLineWidth(0.25);
  pdf.setDrawColor(0, 0, 0);
  pdf.rect(x, y, size, size);
  if (checked) {
    pdf.setLineWidth(0.5);
    pdf.line(x + 0.65, cy + 0.1, x + 1.4, y + size - 0.65);
    pdf.line(x + 1.4, y + size - 0.65, x + size - 0.55, y + 0.7);
  }
}

function renderCategoryPage(
  pdf: jsPDF,
  cfg: CategoryConfig,
  stats: ReturnType<typeof buildCategoryAuditStats>,
  meta: {
    year: string;
    monthName: string;
    exportDateStr: string;
    zoneDisplay: string;
    widatraBytes: Uint8Array | null;
    k3Bytes: Uint8Array | null;
    signatures?: AuditReportSignatures;
    inspectorNotes?: string | null;
    safetyOfficerNotes?: string | null;
    sectionHeadNotes?: string | null;
  }
) {
  // A4 portrait: 210 x 297 mm
  const boxX = 14;
  const boxY = 14;
  const boxW = 182; // ends at 196mm
  const padX = 6;
  const innerX = boxX + padX; // 20mm
  const innerW = boxW - padX * 2; // 170mm
  const rightEdge = innerX + innerW; // 190mm

  const drawFormHeader = (startY: number) => {
    let y = startY;

    // Logos row (height ~18mm)
    if (meta.widatraBytes) {
      pdf.addImage(meta.widatraBytes, "PNG", innerX, y, 19.5, 17.5, undefined, "FAST");
    }
    const textLeftX = innerX + 22.5;
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(12);
    pdf.setTextColor(29, 78, 216); // #1D4ED8
    pdf.text("PT WIDATRA BHAKTI", textLeftX, y + 7.5);
    pdf.setFont("helvetica", "italic");
    pdf.setFontSize(8.8);
    pdf.setTextColor(30, 41, 59);
    pdf.text("Partner in Health And Hope", textLeftX, y + 12.2);

    const k3X = rightEdge - 55;
    if (meta.k3Bytes) {
      pdf.addImage(meta.k3Bytes, "PNG", k3X, y + 0.5, 17, 16.1, undefined, "FAST");
    }
    const hseTextX = k3X + 19.5;
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(15.5);
    pdf.setTextColor(4, 120, 87); // #047857
    pdf.text("HSE", hseTextX, y + 7.5);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(8.2);
    pdf.setTextColor(15, 23, 42);
    pdf.text("Health Safety", hseTextX, y + 11.8);
    pdf.text("Environment", hseTextX, y + 15.3);

    y += 24;

    // Title
    pdf.setFont("times", "bold");
    pdf.setFontSize(13.5);
    pdf.setTextColor(0, 0, 0);
    pdf.text("LAPORAN MONITORING ALAT KESELAMATAN KERJA", 105, y, { align: "center" });

    y += 5;
    pdf.setFont("helvetica", "italic");
    pdf.setFontSize(8.5);
    pdf.setTextColor(71, 85, 105);
    pdf.text(`Zona Kawasan: ${meta.zoneDisplay}`, 105, y, { align: "center" });

    return y + 5;
  };

  const drawFormFootnote = (footerBoxEndY: number) => {
    pdf.setFont("helvetica", "italic");
    pdf.setFontSize(7.5);
    pdf.setTextColor(100, 116, 139);
    pdf.text(
      "Dokumen ini dihasilkan secara otomatis melalui sistem HSE Portal PT Widatra Bhakti.",
      105,
      footerBoxEndY + 4.5,
      { align: "center" }
    );
    pdf.setTextColor(0, 0, 0);
  };

  let y = drawFormHeader(boxY + 6);

  // Reset stroke & text color
  pdf.setDrawColor(0, 0, 0);
  pdf.setTextColor(0, 0, 0);
  pdf.setLineWidth(0.25);

  // Checkbox Grid (left 104mm) + Period Meta (right 60mm) with 6mm gap
  const rowH = 7.2;
  const leftChecks: [AuditCategoryKey, string][] = [
    ["apar", "APAR"],
    ["p3k", "P3K"],
    ["hydrant", "Hydrant"],
  ];
  const rightChecks: [AuditCategoryKey, string][] = [
    ["safety_mirror", "Safety Mirror"],
    ["emergency_door", "Emergency Door"],
    ["assembly_point", "Assembly Point"],
  ];
  const periodMeta: [string, string][] = [
    ["Tahun", meta.year],
    ["Periode", meta.monthName],
    ["Tanggal", meta.exportDateStr],
  ];

  const colL1W = 38;
  const colB1W = 14;
  const colL2W = 38;
  const colB2W = 14;
  const metaStartX = innerX + 110;
  const metaLblW = 24;
  const metaValW = 36;

  for (let i = 0; i < 3; i++) {
    const ry = y + i * rowH;
    const textY = ry + rowH * 0.66;
    const [lKey, lLabel] = leftChecks[i];
    const [rKey, rLabel] = rightChecks[i];
    const [pLabel, pVal] = periodMeta[i];

    // Left 4 cells
    pdf.setLineWidth(0.25);
    pdf.rect(innerX, ry, colL1W, rowH);
    pdf.rect(innerX + colL1W, ry, colB1W, rowH);
    pdf.rect(innerX + colL1W + colB1W, ry, colL2W, rowH);
    pdf.rect(innerX + colL1W + colB1W + colL2W, ry, colB2W, rowH);

    pdf.setFont("helvetica", lKey === cfg.key ? "bold" : "normal");
    pdf.setFontSize(9.5);
    pdf.text(lLabel, innerX + 2.5, textY);
    drawCheckbox(pdf, innerX + colL1W + colB1W / 2, ry + rowH / 2, lKey === cfg.key);

    pdf.setFont("helvetica", rKey === cfg.key ? "bold" : "normal");
    pdf.text(rLabel, innerX + colL1W + colB1W + 2.5, textY);
    drawCheckbox(
      pdf,
      innerX + colL1W + colB1W + colL2W + colB2W / 2,
      ry + rowH / 2,
      rKey === cfg.key
    );

    // Right 2 cells
    pdf.setLineWidth(0.25);
    pdf.rect(metaStartX, ry, metaLblW, rowH);
    pdf.rect(metaStartX + metaLblW, ry, metaValW, rowH);
    pdf.setFont("helvetica", "normal");
    pdf.text(pLabel, metaStartX + 2.5, textY);
    pdf.text(pVal, metaStartX + metaLblW + metaValW / 2, textY, { align: "center" });
  }

  y += rowH * 3 + 5;

  // Summary helper: 104mm label | 8mm ':' | 58mm value (= 170mm = innerW)
  const sumLblW = 104;
  const sumColW = 8;
  const sumValW = innerW - sumLblW - sumColW; // 58mm
  const drawSummaryRow = (label: string, value: number) => {
    pdf.setLineWidth(0.25);
    pdf.rect(innerX, y, sumLblW, rowH);
    pdf.rect(innerX + sumLblW, y, sumColW, rowH);
    pdf.rect(innerX + sumLblW + sumColW, y, sumValW, rowH);

    const ty = y + rowH * 0.66;
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(9.5);
    pdf.text(label, innerX + 2.5, ty);
    pdf.text(":", innerX + sumLblW + sumColW / 2, ty, { align: "center" });
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(10);
    pdf.text(String(value), innerX + sumLblW + sumColW + sumValW / 2, ty, { align: "center" });
    y += rowH;
  };

  drawSummaryRow("Sudah diperiksa", stats.checked);
  drawSummaryRow("Belum diperiksa", stats.unchecked);

  y += 5;

  drawSummaryRow(cfg.totalLabel, stats.total);
  drawSummaryRow(cfg.goodLabel, stats.good);
  drawSummaryRow(cfg.badLabel, stats.bad);
  if (cfg.extraLabel && stats.extraValue !== null) {
    drawSummaryRow(cfg.extraLabel, stats.extraValue);
  }

  y += 5;

  const sigTotalH = rowH + 18 + rowH; // Dibuat Oleh + box + Jabatan (~32.4mm)
  const bottomMarginPad = 6;
  const maxPageBottomY = 297 - 14 - bottomMarginPad;
  const lineHeight = 4.4;
  const noteSegments: string[] = [];
  const trimInsp = String(meta.inspectorNotes || "").trim();
  const trimSo = String(meta.safetyOfficerNotes || "").trim();
  const trimSh = String(meta.sectionHeadNotes || "").trim();

  if (trimInsp && !trimSo && !trimSh) {
    noteSegments.push(trimInsp);
  } else {
    if (trimInsp) noteSegments.push(`Inspektor : ${trimInsp}`);
    if (trimSo) noteSegments.push(`Safety Officer : ${trimSo}`);
    if (trimSh) noteSegments.push(`HSE Section Head : ${trimSh}`);
  }
  const combinedNotesText = noteSegments.join("\n");

  const drawPagedTextBox = (
    headerLabel: string,
    continuationLabel: string,
    text: string,
    minBoxH: number,
    reserveAfterMm: number
  ) => {
    const startPageIfTight = () => {
      if (y + rowH + minBoxH + reserveAfterMm > maxPageBottomY) {
        const contBoxEndY = y + bottomMarginPad;
        pdf.setLineWidth(0.7);
        pdf.setDrawColor(0, 0, 0);
        pdf.rect(boxX, boxY, boxW, contBoxEndY - boxY);
        drawFormFootnote(contBoxEndY);

        pdf.addPage();
        y = drawFormHeader(boxY + 6);
        pdf.setDrawColor(0, 0, 0);
        pdf.setTextColor(0, 0, 0);
      }
    };

    startPageIfTight();

    pdf.setLineWidth(0.25);
    pdf.rect(innerX, y, innerW, rowH);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(9.5);
    pdf.text(headerLabel, innerX + 2.5, y + rowH * 0.66);
    y += rowH;

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(9);
    const allWrapped = pdf.splitTextToSize(text, innerW - 5) as string[];
    let lineIdx = 0;

    while (lineIdx < allWrapped.length || lineIdx === 0) {
      const remainingLines = allWrapped.slice(lineIdx);
      const spaceRemaining = maxPageBottomY - y - reserveAfterMm;
      const maxLinesFitHere = Math.max(1, Math.floor((spaceRemaining - 5) / lineHeight));

      if (remainingLines.length <= maxLinesFitHere) {
        const boxH = Math.max(minBoxH, remainingLines.length * lineHeight + 5);
        pdf.setLineWidth(0.25);
        pdf.rect(innerX, y, innerW, boxH);
        let textY = y + 4.8;
        for (const ln of remainingLines) {
          pdf.text(ln, innerX + 2.5, textY);
          textY += lineHeight;
        }
        y += boxH;
        break;
      } else {
        const spaceFullPage = maxPageBottomY - y;
        const linesThisPage = Math.max(1, Math.floor((spaceFullPage - 5) / lineHeight));
        const chunk = remainingLines.slice(0, linesThisPage);
        const boxH = chunk.length * lineHeight + 5;

        pdf.setLineWidth(0.25);
        pdf.rect(innerX, y, innerW, boxH);
        let textY = y + 4.8;
        for (const ln of chunk) {
          pdf.text(ln, innerX + 2.5, textY);
          textY += lineHeight;
        }
        y += boxH;

        const contBoxEndY = y + bottomMarginPad;
        pdf.setLineWidth(0.7);
        pdf.rect(boxX, boxY, boxW, contBoxEndY - boxY);
        drawFormFootnote(contBoxEndY);

        pdf.addPage();
        y = drawFormHeader(boxY + 6);
        pdf.setDrawColor(0, 0, 0);
        pdf.setTextColor(0, 0, 0);
        pdf.setLineWidth(0.25);
        pdf.rect(innerX, y, innerW, rowH);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(9.5);
        pdf.text(continuationLabel, innerX + 2.5, y + rowH * 0.66);
        y += rowH;
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(9);

        lineIdx += chunk.length;
      }
    }
  };

  // Detail section (always shown; reserves bottom space for Catatan if present, else signature block)
  const reserveAfterDetail = combinedNotesText
    ? 4 + rowH + 14 + 7 + sigTotalH
    : 7 + sigTotalH;
  drawPagedTextBox("Detail :", "Detail (Lanjutan) :", stats.detailText, 28, reserveAfterDetail);

  // Catatan section (placed directly below Detail)
  if (combinedNotesText) {
    y += 4;
    drawPagedTextBox(
      "Catatan :",
      "Catatan (Lanjutan) :",
      combinedNotesText,
      14,
      7 + sigTotalH
    );
  }

  y += 7;

  // Signature Block (3 equal columns totaling innerW = 170mm)
  const sigW1 = 56.67;
  const sigW2 = 56.67;
  const sigW3 = innerW - sigW1 - sigW2; // 56.66mm
  const sigSignH = 18;

  pdf.setLineWidth(0.25);
  // Header row
  pdf.rect(innerX, y, sigW1, rowH);
  pdf.rect(innerX + sigW1, y, sigW2, rowH);
  pdf.rect(innerX + sigW1 + sigW2, y, sigW3, rowH);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9.5);
  pdf.text("Dibuat Oleh", innerX + sigW1 / 2, y + rowH * 0.66, { align: "center" });
  pdf.text("Diketahui Oleh", innerX + sigW1 + sigW2 / 2, y + rowH * 0.66, { align: "center" });
  pdf.text("Disetujui Oleh", innerX + sigW1 + sigW2 + sigW3 / 2, y + rowH * 0.66, {
    align: "center",
  });
  y += rowH;

  // Signature space
  pdf.rect(innerX, y, sigW1, sigSignH);
  pdf.rect(innerX + sigW1, y, sigW2, sigSignH);
  pdf.rect(innerX + sigW1 + sigW2, y, sigW3, sigSignH);

  const drawSignStamp = (
    boxStartX: number,
    boxWidth: number,
    actionLabel: string,
    signerName?: string | null,
    signedAt?: string | null
  ) => {
    if (!signerName) return;
    const centerX = boxStartX + boxWidth / 2;
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(7.2);
    pdf.setTextColor(4, 120, 87);
    pdf.text(actionLabel, centerX, y + 5.2, { align: "center" });

    const ts = formatSignatureDate(signedAt);
    if (ts) {
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(6.6);
      pdf.setTextColor(71, 85, 105);
      pdf.text(ts, centerX, y + 9.2, { align: "center" });
    }

    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(8.2);
    pdf.setTextColor(0, 0, 0);
    const shortName = signerName.length > 26 ? signerName.slice(0, 24) + "…" : signerName;
    pdf.text(`( ${shortName} )`, centerX, y + 15.2, { align: "center" });
  };

  if (meta.signatures) {
    if (!meta.signatures.submittedBySafetyOfficer) {
      drawSignStamp(
        innerX,
        sigW1,
        "Diajukan Digital",
        meta.signatures.submittedByName,
        meta.signatures.submittedAt
      );
    }
    drawSignStamp(
      innerX + sigW1,
      sigW2,
      meta.signatures.submittedBySafetyOfficer ? "Diajukan Digital" : "Diketahui Digital",
      meta.signatures.safetyOfficerName,
      meta.signatures.safetyOfficerApprovedAt
    );
    drawSignStamp(
      innerX + sigW1 + sigW2,
      sigW3,
      "Disetujui Digital",
      meta.signatures.sectionHeadName,
      meta.signatures.sectionHeadApprovedAt
    );
  }
  pdf.setTextColor(0, 0, 0);
  y += sigSignH;

  // Footer role titles
  pdf.rect(innerX, y, sigW1, rowH);
  pdf.rect(innerX + sigW1, y, sigW2, rowH);
  pdf.rect(innerX + sigW1 + sigW2, y, sigW3, rowH);
  pdf.text("Safety Unit Head", innerX + sigW1 / 2, y + rowH * 0.66, { align: "center" });
  pdf.text("Safety Officer", innerX + sigW1 + sigW2 / 2, y + rowH * 0.66, { align: "center" });
  pdf.text("HSE Section Head", innerX + sigW1 + sigW2 + sigW3 / 2, y + rowH * 0.66, {
    align: "center",
  });
  y += rowH;

  // Outer thick black box border around the entire form
  const boxEndY = y + bottomMarginPad;
  pdf.setLineWidth(0.7);
  pdf.setDrawColor(0, 0, 0);
  pdf.rect(boxX, boxY, boxW, boxEndY - boxY);
  drawFormFootnote(boxEndY);
}

export async function buildAuditReportPdf(
  items: any[],
  options: AuditReportExportOptions
): Promise<jsPDF> {
  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const normalizedFilter = normalizeAuditCategoryKey(options.category);
  let targetConfigs =
    normalizedFilter === "all"
      ? AUDIT_CATEGORIES
      : AUDIT_CATEGORIES.filter((c) => c.key === normalizedFilter);

  if (normalizedFilter === "all" && options.hasActiveFilter && items.length > 0) {
    const nonEmpty = targetConfigs.filter((cfg) => buildCategoryAuditStats(items, cfg).total > 0);
    if (nonEmpty.length > 0) {
      targetConfigs = nonEmpty;
    }
  }

  const { year, monthName } = parseMonthYear(options.month);
  const exportDateStr = formatDateSlash(options.generatedDate || new Date());
  const zoneDisplay =
    options.zoneLabel && options.zoneLabel !== "ALL" && options.zoneLabel !== "all"
      ? options.zoneLabel
      : "Semua Zona";

  let widatraBytes: Uint8Array | null = null;
  let k3Bytes: Uint8Array | null = null;

  if (!options.skipImages && typeof fetch === "function") {
    [widatraBytes, k3Bytes] = await Promise.all([
      loadPublicImageBytes("/logo-widatra.png"),
      loadPublicImageBytes("/k3-logo-symbol.png"),
    ]);
  }

  targetConfigs.forEach((cfg, idx) => {
    if (idx > 0) {
      pdf.addPage();
    }
    const stats = buildCategoryAuditStats(items, cfg);
    renderCategoryPage(pdf, cfg, stats, {
      year,
      monthName,
      exportDateStr,
      zoneDisplay,
      widatraBytes,
      k3Bytes,
      signatures: options.signatures,
      inspectorNotes: options.inspectorNotes,
      safetyOfficerNotes: options.safetyOfficerNotes,
      sectionHeadNotes: options.sectionHeadNotes,
    });
  });

  return pdf;
}

export async function exportAuditReportToPdf(
  items: any[],
  options: AuditReportExportOptions
): Promise<boolean> {
  const pdf = await buildAuditReportPdf(items, options);

  const normCat = normalizeAuditCategoryKey(options.category);
  const catSlug =
    normCat === "all"
      ? "Semua_Unit"
      : (AUDIT_CATEGORIES.find((c) => c.key === normCat)?.sheetName || normCat).replace(/\s+/g, "_");
  const { slug: periodSlug } = parseMonthYear(options.month);
  const zoneSlug =
    options.zoneLabel && options.zoneLabel !== "ALL" && options.zoneLabel !== "all"
      ? `_${options.zoneLabel.replace(/[^a-zA-Z0-9]+/g, "_")}`
      : "";

  const filename = `Laporan_Audit_K3_${catSlug}${zoneSlug}_${periodSlug}.pdf`;
  pdf.save(filename);
  return true;
}
