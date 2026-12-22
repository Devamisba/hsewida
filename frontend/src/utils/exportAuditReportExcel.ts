import ExcelJS from "exceljs";
import { api } from "@/services/api";

export type AuditCategoryKey =
  | "apar"
  | "p3k"
  | "hydrant"
  | "safety_mirror"
  | "emergency_door"
  | "assembly_point";

export interface AuditReportExportOptions {
  category?: string; // "all" or one of AuditCategoryKey / tab alias
  zoneLabel?: string; // "ALL" or specific zone name
  month: string; // "YYYY-MM"
  generatedDate?: Date;
  skipImages?: boolean; // Useful for headless verification tests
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
  const now = new Date();
  if (!match) {
    const mName = MONTHS_ID[now.getMonth()];
    return {
      year: String(now.getFullYear()),
      monthName: mName,
      slug: `${mName}_${now.getFullYear()}`,
    };
  }
  const year = match[1];
  const monthIdx = Math.max(0, Math.min(11, parseInt(match[2], 10) - 1));
  const monthName = MONTHS_ID[monthIdx] || match[2];
  return { year, monthName, slug: `${monthName}_${year}` };
}

function formatDateSlash(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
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

  return parts.length > 0 ? parts.join(" — ") : "Kondisi ditemukan rusak / tidak sesuai standar";
}

function buildCategoryAuditStats(rows: any[], cfg: CategoryConfig) {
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
      detailLines.push(`• [Rusak] ${extractUnitLabel(r)}: ${extractFailureSummary(r)}`);
    });
    expiringRows.forEach((r) => {
      const fac = r.facility || {};
      const exp = fac.consumable_cycle?.expired_at || "-";
      const days = fac.days_until_expired;
      const expNote =
        typeof days === "number" && days < 0
          ? `Kadaluarsa (${exp})`
          : `Exp < 3 Bulan (${exp}${typeof days === "number" ? `, ${days} hari lagi` : ""})`;
      const tag = seen.has(String(r.facility_id || r.facility_code)) ? "[Rusak & Exp]" : "[Exp < 3 Bln]";
      detailLines.push(`• ${tag} ${extractUnitLabel(r)}: ${expNote}`);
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
        const exp = r.facility?.consumable_cycle?.expired_at || "-";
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

      const suffix = detailParts.length > 0 ? ` — ${detailParts.join(" | ")}` : "";
      detailLines.push(`• ${extractUnitLabel(r)} [${tags.join(", ")}]${suffix}`);
    });
    if (detailLines.length === 0) {
      detailLines.push("- (Seluruh kotak P3K dalam kondisi lengkap dan tidak memerlukan restock)");
    }
  } else {
    badRows.forEach((r) => {
      detailLines.push(`• ${extractUnitLabel(r)}: ${extractFailureSummary(r)}`);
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

async function loadPublicImageBuffer(path: string): Promise<ArrayBuffer | null> {
  try {
    const res = await fetch(path);
    if (!res.ok) return null;
    return await res.arrayBuffer();
  } catch {
    return null;
  }
}

const BLACK_THIN: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FF000000" } },
  left: { style: "thin", color: { argb: "FF000000" } },
  bottom: { style: "thin", color: { argb: "FF000000" } },
  right: { style: "thin", color: { argb: "FF000000" } },
};

const WHITE_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFFFFFFF" },
};

function styleCellRange(
  ws: ExcelJS.Worksheet,
  startCol: number,
  endCol: number,
  startRow: number,
  endRow: number,
  style: Partial<ExcelJS.Style>
) {
  for (let r = startRow; r <= endRow; r++) {
    for (let c = startCol; c <= endCol; c++) {
      const cell = ws.getRow(r).getCell(c);
      if (style.font) cell.font = { ...cell.font, ...style.font };
      if (style.alignment) cell.alignment = { ...cell.alignment, ...style.alignment };
      if (style.fill) cell.fill = style.fill;
      if (style.border) cell.border = style.border;
    }
  }
}

function applyOuterBoxBorder(
  ws: ExcelJS.Worksheet,
  startCol: number,
  endCol: number,
  startRow: number,
  endRow: number
) {
  const thickBlack: ExcelJS.Border = { style: "medium", color: { argb: "FF000000" } };
  for (let c = startCol; c <= endCol; c++) {
    const topCell = ws.getRow(startRow).getCell(c);
    topCell.border = { ...topCell.border, top: thickBlack };
    const bottomCell = ws.getRow(endRow).getCell(c);
    bottomCell.border = { ...bottomCell.border, bottom: thickBlack };
  }
  for (let r = startRow; r <= endRow; r++) {
    const leftCell = ws.getRow(r).getCell(startCol);
    leftCell.border = { ...leftCell.border, left: thickBlack };
    const rightCell = ws.getRow(r).getCell(endCol);
    rightCell.border = { ...rightCell.border, right: thickBlack };
  }
}

export async function buildAuditReportWorkbook(
  items: any[],
  options: AuditReportExportOptions
): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "PT Widatra Bhakti - HSE Portal";
  wb.lastModifiedBy = "PT Widatra Bhakti - HSE Portal";
  wb.created = new Date();
  wb.modified = new Date();

  const normalizedFilter = normalizeAuditCategoryKey(options.category);
  const targetConfigs =
    normalizedFilter === "all"
      ? AUDIT_CATEGORIES
      : AUDIT_CATEGORIES.filter((c) => c.key === normalizedFilter);

  const { year, monthName } = parseMonthYear(options.month);
  const exportDateStr = formatDateSlash(options.generatedDate || new Date());
  const zoneDisplay =
    options.zoneLabel && options.zoneLabel !== "ALL" && options.zoneLabel !== "all"
      ? options.zoneLabel
      : "Semua Zona";

  let widatraImgId: number | null = null;
  let k3ImgId: number | null = null;

  if (!options.skipImages && typeof fetch === "function") {
    const [widatraBuf, k3Buf] = await Promise.all([
      loadPublicImageBuffer("/logo-widatra.png"),
      loadPublicImageBuffer("/k3-logo-symbol.png"),
    ]);
    if (widatraBuf) {
      widatraImgId = wb.addImage({ buffer: widatraBuf, extension: "png" });
    }
    if (k3Buf) {
      k3ImgId = wb.addImage({ buffer: k3Buf, extension: "png" });
    }
  }

  for (const cfg of targetConfigs) {
    const ws = wb.addWorksheet(cfg.sheetName, {
      views: [{ showGridLines: true }],
      pageSetup: {
        paperSize: 9, // A4
        orientation: "portrait",
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 1,
        margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
      },
    });

    // 9-column framed form layout inside B..J (with col A left margin)
    ws.columns = [
      { width: 3 },  // A: outside left margin
      { width: 3 },  // B: inner left padding inside outer frame
      { width: 15 }, // C: logo left / category label 1 / summary label / sig 1 left
      { width: 8 },  // D: checkbox box 1 / PT Widatra text / sig 1 right
      { width: 18 }, // E: category label 2 / PT Widatra text / sig 2 left
      { width: 7 },  // F: checkbox box 2 / PT Widatra text / sig 2 right
      { width: 4 },  // G: separator ':' / K3 logo left
      { width: 12 }, // H: Tahun/Periode/Tanggal label / HSE text
      { width: 16 }, // I: Tahun/Periode/Tanggal value / HSE text / sig 3 right
      { width: 3 },  // J: inner right padding inside outer frame
    ];

    ws.getRow(1).height = 10;

    // Row 2: Top padding inside thick outer border
    ws.getRow(2).height = 10;

    // Rows 3..6: Corporate Logo (left) & HSE Logo (right)
    for (let r = 3; r <= 6; r++) {
      ws.getRow(r).height = 17;
    }

    if (widatraImgId !== null) {
      ws.addImage(widatraImgId, {
        tl: { col: 2.1, row: 2.1 }, // Inside C3:C6
        ext: { width: 68, height: 61 },
        editAs: "oneCell",
      });
    }
    ws.mergeCells("D3:F6");
    const cWidatraText = ws.getCell("D3");
    cWidatraText.value = {
      richText: [
        {
          text: "PT WIDATRA BHAKTI\n",
          font: { name: "Calibri", size: 12.5, bold: true, color: { argb: "FF1D4ED8" } },
        },
        {
          text: "Partner in Health And Hope",
          font: { name: "Calibri", size: 9.5, italic: true, color: { argb: "FF1E293B" } },
        },
      ],
    };
    cWidatraText.alignment = { vertical: "middle", horizontal: "left", wrapText: true };

    if (k3ImgId !== null) {
      ws.addImage(k3ImgId, {
        tl: { col: 6.15, row: 2.15 }, // Inside G3:H6
        ext: { width: 58, height: 55 },
        editAs: "oneCell",
      });
    }
    ws.mergeCells("H3:I6");
    const cK3Text = ws.getCell("H3");
    cK3Text.value = {
      richText: [
        {
          text: "HSE\n",
          font: { name: "Calibri", size: 16, bold: true, color: { argb: "FF047857" } },
        },
        {
          text: "Health Safety\nEnvironment",
          font: { name: "Calibri", size: 8.5, bold: true, color: { argb: "FF0F172A" } },
        },
      ],
    };
    cK3Text.alignment = { vertical: "middle", horizontal: "left", wrapText: true, indent: 1 };

    // Row 7: Main Document Title (C7:I7 keeps B and J unmerged for crisp outer box borders)
    ws.mergeCells("C7:I7");
    const titleCell = ws.getCell("C7");
    titleCell.value = "LAPORAN MONITORING ALAT KESELAMATAN KERJA";
    titleCell.font = { name: "Times New Roman", size: 13.5, bold: true, color: { argb: "FF000000" } };
    titleCell.alignment = { vertical: "middle", horizontal: "center" };
    ws.getRow(7).height = 24;

    // Row 8: Zona scope note (clean small subtitle inside box)
    ws.mergeCells("C8:I8");
    const zoneSubCell = ws.getCell("C8");
    zoneSubCell.value = `Zona Kawasan: ${zoneDisplay}`;
    zoneSubCell.font = { name: "Calibri", size: 9, italic: true, color: { argb: "FF475569" } };
    zoneSubCell.alignment = { vertical: "middle", horizontal: "center" };
    ws.getRow(8).height = 15;
    ws.getRow(9).height = 8;

    // Rows 10..12: Checkbox Grid (6 categories) + Tahun/Periode/Tanggal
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
      ["Tahun", year],
      ["Periode", monthName],
      ["Tanggal", exportDateStr],
    ];

    for (let i = 0; i < 3; i++) {
      const rNum = 10 + i;
      ws.getRow(rNum).height = 20;
      const [lKey, lLabel] = leftChecks[i];
      const [rKey, rLabel] = rightChecks[i];
      const [pLabel, pVal] = periodMeta[i];

      const cLeftLabel = ws.getCell(`C${rNum}`);
      cLeftLabel.value = lLabel;
      cLeftLabel.font = { name: "Calibri", size: 10, bold: lKey === cfg.key, color: { argb: "FF000000" } };
      cLeftLabel.alignment = { vertical: "middle", horizontal: "left", indent: 1 };

      const cLeftBox = ws.getCell(`D${rNum}`);
      cLeftBox.value = lKey === cfg.key ? "☑" : "☐";
      cLeftBox.font = { name: "Segoe UI Symbol", size: 11, color: { argb: "FF000000" } };
      cLeftBox.alignment = { vertical: "middle", horizontal: "center" };

      const cRightLabel = ws.getCell(`E${rNum}`);
      cRightLabel.value = rLabel;
      cRightLabel.font = { name: "Calibri", size: 10, bold: rKey === cfg.key, color: { argb: "FF000000" } };
      cRightLabel.alignment = { vertical: "middle", horizontal: "left", indent: 1 };

      const cRightBox = ws.getCell(`F${rNum}`);
      cRightBox.value = rKey === cfg.key ? "☑" : "☐";
      cRightBox.font = { name: "Segoe UI Symbol", size: 11, color: { argb: "FF000000" } };
      cRightBox.alignment = { vertical: "middle", horizontal: "center" };

      const cMetaLabel = ws.getCell(`H${rNum}`);
      cMetaLabel.value = pLabel;
      cMetaLabel.font = { name: "Calibri", size: 10, color: { argb: "FF000000" } };
      cMetaLabel.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
      cMetaLabel.border = BLACK_THIN;

      const cMetaVal = ws.getCell(`I${rNum}`);
      cMetaVal.value = pVal;
      cMetaVal.font = { name: "Calibri", size: 10, color: { argb: "FF000000" } };
      cMetaVal.alignment = { vertical: "middle", horizontal: "center" };
      cMetaVal.border = BLACK_THIN;
    }

    styleCellRange(ws, 3, 6, 10, 12, { border: BLACK_THIN });
    ws.getRow(13).height = 10;

    // Calculate stats
    const stats = buildCategoryAuditStats(items, cfg);

    // Helper for clean white-background bordered summary rows (Label C:F | ':' G | Value H:I)
    const writeSummaryRow = (rowNum: number, label: string, value: number) => {
      ws.getRow(rowNum).height = 20;
      ws.mergeCells(`C${rowNum}:F${rowNum}`);
      ws.mergeCells(`H${rowNum}:I${rowNum}`);

      const cLbl = ws.getCell(`C${rowNum}`);
      cLbl.value = label;
      cLbl.font = { name: "Calibri", size: 10, color: { argb: "FF000000" } };
      cLbl.alignment = { vertical: "middle", horizontal: "left", indent: 1 };

      const cColon = ws.getCell(`G${rowNum}`);
      cColon.value = ":";
      cColon.font = { name: "Calibri", size: 10, color: { argb: "FF000000" } };
      cColon.alignment = { vertical: "middle", horizontal: "center" };

      const cVal = ws.getCell(`H${rowNum}`);
      cVal.value = value;
      cVal.font = { name: "Calibri", size: 10.5, bold: true, color: { argb: "FF000000" } };
      cVal.alignment = { vertical: "middle", horizontal: "center" };

      styleCellRange(ws, 3, 9, rowNum, rowNum, { border: BLACK_THIN });
    };

    // Rows 14..15: Inspection progress
    writeSummaryRow(14, "Sudah diperiksa", stats.checked);
    writeSummaryRow(15, "Belum diperiksa", stats.unchecked);

    ws.getRow(16).height = 10;

    // Rows 17..19/20: Condition metrics
    let curRow = 17;
    writeSummaryRow(curRow++, cfg.totalLabel, stats.total);
    writeSummaryRow(curRow++, cfg.goodLabel, stats.good);
    writeSummaryRow(curRow++, cfg.badLabel, stats.bad);
    if (cfg.extraLabel && stats.extraValue !== null) {
      writeSummaryRow(curRow++, cfg.extraLabel, stats.extraValue);
    }

    // Spacer
    ws.getRow(curRow++).height = 10;

    // Detail Header
    const detailHeaderRow = curRow++;
    ws.getRow(detailHeaderRow).height = 20;
    ws.mergeCells(`C${detailHeaderRow}:I${detailHeaderRow}`);
    const cDetHead = ws.getCell(`C${detailHeaderRow}`);
    cDetHead.value = "Detail :";
    cDetHead.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF000000" } };
    cDetHead.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    styleCellRange(ws, 3, 9, detailHeaderRow, detailHeaderRow, { border: BLACK_THIN });

    // Detail Content Box (3 merged rows with dynamic total height based on line count)
    const detStart = curRow;
    const detEnd = curRow + 2;
    ws.mergeCells(`C${detStart}:I${detEnd}`);
    const cDetBody = ws.getCell(`C${detStart}`);
    cDetBody.value = stats.detailText;
    cDetBody.font = { name: "Calibri", size: 10, color: { argb: "FF000000" } };
    cDetBody.alignment = { vertical: "top", horizontal: "left", wrapText: true, indent: 1 };
    styleCellRange(ws, 3, 9, detStart, detEnd, { border: BLACK_THIN });

    const estimatedLines = stats.detailText
      .split("\n")
      .reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 72)), 0);
    const totalBoxHeight = Math.max(66, estimatedLines * 15 + 12);
    const rowH = Math.ceil(totalBoxHeight / 3);
    for (let r = detStart; r <= detEnd; r++) {
      ws.getRow(r).height = rowH;
    }
    curRow = detEnd + 1;

    // Spacer before signature
    ws.getRow(curRow++).height = 12;

    // Signature Header Row
    const sigHeadRow = curRow++;
    ws.getRow(sigHeadRow).height = 20;
    ws.mergeCells(`C${sigHeadRow}:D${sigHeadRow}`);
    ws.mergeCells(`E${sigHeadRow}:F${sigHeadRow}`);
    ws.mergeCells(`G${sigHeadRow}:I${sigHeadRow}`);

    ws.getCell(`C${sigHeadRow}`).value = "Dibuat Oleh";
    ws.getCell(`E${sigHeadRow}`).value = "Diketahui Oleh";
    ws.getCell(`G${sigHeadRow}`).value = "Disetujui Oleh";
    styleCellRange(ws, 3, 9, sigHeadRow, sigHeadRow, {
      font: { name: "Calibri", size: 10, color: { argb: "FF000000" } },
      alignment: { vertical: "middle", horizontal: "center" },
      border: BLACK_THIN,
    });

    // Signature Space (3 rows)
    const sigBoxStart = curRow;
    const sigBoxEnd = curRow + 2;
    ws.mergeCells(`C${sigBoxStart}:D${sigBoxEnd}`);
    ws.mergeCells(`E${sigBoxStart}:F${sigBoxEnd}`);
    ws.mergeCells(`G${sigBoxStart}:I${sigBoxEnd}`);
    for (let r = sigBoxStart; r <= sigBoxEnd; r++) {
      ws.getRow(r).height = 18;
    }
    styleCellRange(ws, 3, 9, sigBoxStart, sigBoxEnd, { border: BLACK_THIN });
    curRow = sigBoxEnd + 1;

    // Signature Role Titles Row
    const sigFootRow = curRow++;
    ws.getRow(sigFootRow).height = 20;
    ws.mergeCells(`C${sigFootRow}:D${sigFootRow}`);
    ws.mergeCells(`E${sigFootRow}:F${sigFootRow}`);
    ws.mergeCells(`G${sigFootRow}:I${sigFootRow}`);

    ws.getCell(`C${sigFootRow}`).value = "Safety Unit Head";
    ws.getCell(`E${sigFootRow}`).value = "Safety Officer";
    ws.getCell(`G${sigFootRow}`).value = "HSE Section Head";
    styleCellRange(ws, 3, 9, sigFootRow, sigFootRow, {
      font: { name: "Calibri", size: 10, color: { argb: "FF000000" } },
      alignment: { vertical: "middle", horizontal: "center" },
      border: BLACK_THIN,
    });

    // Bottom padding row inside outer thick frame
    const outerEndRow = curRow;
    ws.getRow(outerEndRow).height = 12;

    // Fill entire framed area B2:J{outerEndRow} with clean white paper fill (hiding inner gridlines)
    for (let r = 2; r <= outerEndRow; r++) {
      for (let c = 2; c <= 10; c++) {
        ws.getRow(r).getCell(c).fill = WHITE_FILL;
      }
    }

    // Apply outer thick black box border around B2:J{outerEndRow}
    applyOuterBoxBorder(ws, 2, 10, 2, outerEndRow);
  }

  return wb;
}

export async function exportAuditReportToExcel(
  items: any[],
  options: AuditReportExportOptions
): Promise<boolean> {
  const wb = await buildAuditReportWorkbook(items, options);
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });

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

  const filename = `Laporan_Audit_K3_${catSlug}${zoneSlug}_${periodSlug}.xlsx`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return true;
}

export async function downloadFacilityAuditExcel(params: {
  category: string;
  zoneLabel: string;
  month: string;
}): Promise<{ exported: boolean; count: number; message?: string }> {
  const res = await api.getAllInspections({
    category: params.category || "all",
    area_zone: params.zoneLabel || "ALL",
    month: params.month,
    per_page: 0,
    active_only: true,
  });

  if (!res?.success) {
    return { exported: false, count: 0, message: res?.message || "Gagal mengambil data audit K3." };
  }

  const rows: any[] = res.data?.items || res.data?.inspections || [];
  const normCat = normalizeAuditCategoryKey(params.category);
  const relevantRows = rows.filter(
    (r) =>
      r?.status_aktif !== false &&
      (normCat === "all" || normalizeAuditCategoryKey(r?.category || r?.facility?.category) === normCat)
  );

  if (relevantRows.length === 0) {
    return {
      exported: false,
      count: 0,
      message: "Tidak ada fasilitas aktif pada filter yang dipilih untuk diekspor.",
    };
  }

  await exportAuditReportToExcel(relevantRows, {
    category: params.category,
    zoneLabel: params.zoneLabel,
    month: params.month,
  });

  return { exported: true, count: relevantRows.length };
}
