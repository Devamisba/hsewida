import { useState } from "react";
import { ArrowRight, MapPin, Navigation, Clock, User, ChevronDown, ChevronUp } from "lucide-react";
import { FacilityRelocationHistory } from "@/services/api";
import { parseLocalDate } from "@/lib/utils";

interface FacilityRelocationTimelineProps {
  items: FacilityRelocationHistory[];
  initialVisibleCount?: number;
  compact?: boolean;
}

function formatMovedAt(dateStr?: string | null): string {
  if (!dateStr) return "-";
  const d = parseLocalDate(dateStr);
  if (!d) return String(dateStr).slice(0, 16);
  return (
    d.toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }) + " WIB"
  );
}

function formatPlaceLabel(loc?: string | null, zone?: string | null): { locText: string; zoneText: string | null } {
  return {
    locText: loc?.trim() || "Belum tercatat",
    zoneText: zone?.trim() || null,
  };
}

export function FacilityRelocationTimeline({
  items,
  initialVisibleCount = 3,
  compact = false,
}: FacilityRelocationTimelineProps) {
  const [expanded, setExpanded] = useState(false);

  if (!items || items.length === 0) {
    return null;
  }

  const totalCount = items.length;
  const hasOverflow = totalCount > initialVisibleCount;
  const visibleItems = expanded || !hasOverflow ? items : items.slice(0, initialVisibleCount);

  return (
    <div className="space-y-2.5">
      <div className="relative pl-5 space-y-3 before:content-[''] before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-px before:bg-slate-200">
        {visibleItems.map((reloc, idx) => {
          const stepNum = totalCount - idx;
          const isLatest = idx === 0;
          const from = formatPlaceLabel(reloc.from_location_name, reloc.from_area_zone);
          const to = formatPlaceLabel(reloc.to_location_name, reloc.to_area_zone);
          const hasCoordChange =
            reloc.from_latitude != null &&
            reloc.from_longitude != null &&
            reloc.to_latitude != null &&
            reloc.to_longitude != null &&
            (Math.abs(reloc.from_latitude - reloc.to_latitude) > 0.00001 ||
              Math.abs(reloc.from_longitude - reloc.to_longitude) > 0.00001);

          return (
            <div key={reloc.id} className="relative">
              {/* Node indicator on vertical line */}
              <span
                className={`absolute -left-5 top-1.5 w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center ${
                  isLatest
                    ? "bg-blue-600 border-blue-100 ring-2 ring-blue-500/20"
                    : "bg-white border-slate-300"
                }`}
              />

              <div
                className={`rounded-xl border transition-colors ${
                  compact ? "p-2.5" : "p-3"
                } ${
                  isLatest
                    ? "bg-blue-50/40 border-blue-200/80"
                    : "bg-slate-50/70 border-slate-200/80"
                }`}
              >
                {/* Meta header: step #, timestamp, actor */}
                <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] mb-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`px-1.5 py-0.5 rounded font-bold text-[10px] ${
                        isLatest
                          ? "bg-blue-600 text-white"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      #{stepNum}
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                      <Clock size={11} className="text-slate-400" />
                      {formatMovedAt(reloc.moved_at)}
                    </span>
                  </div>

                  <span className="inline-flex items-center gap-1 text-slate-500 font-medium">
                    <User size={11} className="text-slate-400" />
                    {reloc.moved_by_name || reloc.user?.name || "System"}
                  </span>
                </div>

                {/* Origin -> Destination */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 text-xs">
                  <div className="flex-1 min-w-0 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
                    <span className="block text-[10px] font-bold uppercase text-slate-400">
                      Lokasi Asal
                    </span>
                    <div className="font-semibold text-slate-700 break-words flex items-center gap-1 flex-wrap mt-0.5">
                      <MapPin size={11} className="text-slate-400 shrink-0" />
                      <span>{from.locText}</span>
                      {from.zoneText && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                          {from.zoneText}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="hidden sm:flex items-center justify-center text-blue-600 shrink-0">
                    <ArrowRight size={15} />
                  </div>

                  <div className="flex-1 min-w-0 bg-white border border-emerald-200 rounded-lg px-2.5 py-1.5">
                    <span className="block text-[10px] font-bold uppercase text-emerald-600">
                      Pindah Ke
                    </span>
                    <div className="font-bold text-slate-900 break-words flex items-center gap-1 flex-wrap mt-0.5">
                      <MapPin size={11} className="text-emerald-600 shrink-0" />
                      <span>{to.locText}</span>
                      {to.zoneText && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                          {to.zoneText}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {(hasCoordChange || reloc.reason) && (
                  <div className="mt-2 pt-1.5 border-t border-slate-200/70 flex flex-col gap-1 text-[11px]">
                    {hasCoordChange && (
                      <div className="inline-flex items-center gap-1 text-slate-500 font-mono text-[10.5px]">
                        <Navigation size={10} className="text-blue-500 shrink-0" />
                        <span>
                          GPS: {reloc.from_latitude?.toFixed(5)}, {reloc.from_longitude?.toFixed(5)} →{" "}
                          {reloc.to_latitude?.toFixed(5)}, {reloc.to_longitude?.toFixed(5)}
                        </span>
                      </div>
                    )}
                    {reloc.reason && (
                      <div className="text-slate-600 italic break-words">
                        Catatan: &ldquo;{reloc.reason}&rdquo;
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {hasOverflow && (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-700 hover:text-blue-900 hover:underline cursor-pointer px-1 py-1"
        >
          {expanded ? (
            <>
              <ChevronUp size={14} />
              <span>Ringkas Riwayat</span>
            </>
          ) : (
            <>
              <ChevronDown size={14} />
              <span>Lihat semua ({totalCount} perpindahan)</span>
            </>
          )}
        </button>
      )}
    </div>
  );
}
