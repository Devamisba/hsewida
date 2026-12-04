import { useEffect, useState } from "react";
import { AlertCircle, AlertTriangle, Info, Lock, ShieldAlert, X } from "lucide-react";

export type AlertVariant = "denied" | "error" | "warning" | "info";

export interface SystemAlertOptions {
  title?: string;
  message: string;
  variant?: AlertVariant;
  confirmText?: string;
}

export interface SystemConfirmOptions {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: "danger" | "warning" | "info";
}

type Listener = (options: SystemAlertOptions) => void;
type ConfirmListener = (options: SystemConfirmOptions, resolve: (ok: boolean) => void) => void;

const listeners = new Set<Listener>();
const confirmListeners = new Set<ConfirmListener>();

function inferAlertMeta(message: string, variant?: AlertVariant, title?: string): Required<SystemAlertOptions> {
  const lower = (message || "").toLowerCase();
  let resolvedVariant: AlertVariant = variant || "warning";

  if (!variant) {
    if (
      lower.includes("akses ditolak") ||
      lower.includes("tidak memiliki izin") ||
      lower.includes("view only") ||
      lower.includes("wewenang") ||
      lower.includes("tidak diizinkan")
    ) {
      resolvedVariant = "denied";
    } else if (
      lower.includes("gagal") ||
      lower.includes("kesalahan") ||
      lower.includes("error") ||
      lower.includes("tidak valid") ||
      lower.includes("tidak ditemukan")
    ) {
      resolvedVariant = "error";
    } else if (
      lower.includes("hubungi it") ||
      lower.includes("silakan") ||
      lower.includes("mohon")
    ) {
      resolvedVariant = "info";
    }
  }

  let resolvedTitle = title;
  if (!resolvedTitle) {
    if (resolvedVariant === "denied") resolvedTitle = "Akses Dibatasi";
    else if (resolvedVariant === "error") resolvedTitle = "Permintaan Gagal";
    else if (resolvedVariant === "info") resolvedTitle = "Informasi Sistem K3";
    else resolvedTitle = "Perhatian";
  }

  return {
    title: resolvedTitle,
    message,
    variant: resolvedVariant,
    confirmText: "Mengerti",
  };
}

/**
 * Trigger styled K3 notification modal anywhere in the app (replaces native browser alert).
 */
export function showSystemAlert(messageOrOptions: string | SystemAlertOptions) {
  const raw: SystemAlertOptions =
    typeof messageOrOptions === "string"
      ? { message: messageOrOptions }
      : messageOrOptions;

  if (listeners.size === 0) {
    // Fallback only if host has not mounted yet
    window.alert(raw.message);
    return;
  }

  listeners.forEach((fn) => fn(raw));
}

/**
 * Trigger styled K3 confirmation modal anywhere in the app (replaces native window.confirm).
 */
export function showSystemConfirm(messageOrOptions: string | SystemConfirmOptions): Promise<boolean> {
  const raw: SystemConfirmOptions =
    typeof messageOrOptions === "string"
      ? { message: messageOrOptions }
      : messageOrOptions;

  if (confirmListeners.size === 0) {
    return Promise.resolve(window.confirm(raw.message));
  }

  return new Promise<boolean>((resolve) => {
    confirmListeners.forEach((fn) => fn(raw, resolve));
  });
}

export function SystemAlertHost() {
  const [active, setActive] = useState<Required<SystemAlertOptions> | null>(null);
  const [confirmState, setConfirmState] = useState<{
    options: Required<SystemConfirmOptions>;
    resolve: (ok: boolean) => void;
  } | null>(null);

  useEffect(() => {
    const onShow: Listener = (opts) => {
      setActive(inferAlertMeta(opts.message, opts.variant, opts.title));
    };
    const onConfirm: ConfirmListener = (opts, resolve) => {
      setConfirmState({
        options: {
          title: opts.title || "Konfirmasi Tindakan",
          message: opts.message,
          confirmText: opts.confirmText || "Ya, Lanjutkan",
          cancelText: opts.cancelText || "Batal",
          variant: opts.variant || "warning",
        },
        resolve,
      });
    };
    listeners.add(onShow);
    confirmListeners.add(onConfirm);
    return () => {
      listeners.delete(onShow);
      confirmListeners.delete(onConfirm);
    };
  }, []);

  useEffect(() => {
    if (!active && !confirmState) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (confirmState) {
          confirmState.resolve(false);
          setConfirmState(null);
        } else {
          setActive(null);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active, confirmState]);

  const closeConfirm = (result: boolean) => {
    if (!confirmState) return;
    confirmState.resolve(result);
    setConfirmState(null);
  };

  if (!active && !confirmState) return null;

  if (confirmState) {
    const cTheme = {
      danger: {
        badgeBg: "bg-rose-50 border-rose-200 text-rose-600",
        topBar: "bg-rose-600",
        confirmBtn: "bg-rose-600 hover:bg-rose-700 text-white",
        Icon: AlertCircle,
      },
      warning: {
        badgeBg: "bg-amber-50 border-amber-200 text-amber-600",
        topBar: "bg-amber-500",
        confirmBtn: "bg-slate-900 hover:bg-slate-800 text-white",
        Icon: AlertTriangle,
      },
      info: {
        badgeBg: "bg-blue-50 border-blue-200 text-blue-600",
        topBar: "bg-primary",
        confirmBtn: "bg-primary hover:bg-primary/90 text-white",
        Icon: Info,
      },
    }[confirmState.options.variant];
    const ConfirmIcon = cTheme.Icon;

    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="system-confirm-title"
        className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-in fade-in duration-150"
        onClick={() => closeConfirm(false)}
      >
        <div
          className="relative bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-sm sm:max-w-md w-full overflow-hidden animate-in zoom-in-95 duration-150"
          onClick={(e) => e.stopPropagation()}
        >
          <div className={`h-1.5 w-full ${cTheme.topBar}`} />
          <button
            type="button"
            onClick={() => closeConfirm(false)}
            aria-label="Tutup konfirmasi"
            className="absolute top-3.5 right-3.5 p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
          >
            <X size={16} />
          </button>

          <div className="p-6 text-center space-y-4">
            <div className={`w-14 h-14 rounded-2xl border flex items-center justify-center mx-auto shadow-inner ${cTheme.badgeBg}`}>
              <ConfirmIcon size={28} />
            </div>

            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                SIM-K3 • PT WIDATRA BHAKTI
              </div>
              <h3 id="system-confirm-title" className="text-base font-bold text-slate-900">
                {confirmState.options.title}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                {confirmState.options.message}
              </p>
            </div>

            <div className="pt-1 flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => closeConfirm(false)}
                className="flex-1 min-h-[44px] py-2.5 px-4 rounded-xl text-xs sm:text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition cursor-pointer"
              >
                {confirmState.options.cancelText}
              </button>
              <button
                type="button"
                onClick={() => closeConfirm(true)}
                className={`flex-1 min-h-[44px] py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold transition shadow-xs cursor-pointer active:scale-98 ${cTheme.confirmBtn}`}
              >
                {confirmState.options.confirmText}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!active) return null;

  const theme = {
    denied: {
      badgeBg: "bg-rose-50 border-rose-200 text-rose-600",
      topBar: "bg-gradient-to-r from-rose-600 to-amber-600",
      btn: "bg-slate-900 hover:bg-slate-800 text-white",
      hintBg: "bg-amber-50/80 border-amber-200 text-amber-900",
      Icon: ShieldAlert,
    },
    error: {
      badgeBg: "bg-rose-50 border-rose-200 text-rose-600",
      topBar: "bg-rose-600",
      btn: "bg-rose-600 hover:bg-rose-700 text-white",
      hintBg: "bg-slate-50 border-slate-200 text-slate-600",
      Icon: AlertCircle,
    },
    warning: {
      badgeBg: "bg-amber-50 border-amber-200 text-amber-600",
      topBar: "bg-amber-500",
      btn: "bg-slate-900 hover:bg-slate-800 text-white",
      hintBg: "bg-slate-50 border-slate-200 text-slate-600",
      Icon: AlertTriangle,
    },
    info: {
      badgeBg: "bg-blue-50 border-blue-200 text-blue-600",
      topBar: "bg-primary",
      btn: "bg-primary hover:bg-primary/90 text-white",
      hintBg: "bg-blue-50/70 border-blue-200 text-blue-900",
      Icon: Info,
    },
  }[active.variant];

  const Icon = theme.Icon;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="system-alert-title"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-in fade-in duration-150"
      onClick={() => setActive(null)}
    >
      <div
        className="relative bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-sm sm:max-w-md w-full overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={`h-1.5 w-full ${theme.topBar}`} />

        <button
          type="button"
          onClick={() => setActive(null)}
          aria-label="Tutup peringatan"
          className="absolute top-3.5 right-3.5 p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
        >
          <X size={16} />
        </button>

        <div className="p-6 text-center space-y-4">
          <div className={`w-14 h-14 rounded-2xl border flex items-center justify-center mx-auto shadow-inner ${theme.badgeBg}`}>
            <Icon size={28} />
          </div>

          <div className="space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
              SIM-K3 • PT WIDATRA BHAKTI
            </div>
            <h3 id="system-alert-title" className="text-base font-bold text-slate-900">
              {active.title}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              {active.message}
            </p>
          </div>

          {active.variant === "denied" && (
            <div className={`p-3 rounded-xl border text-left text-[11px] flex items-start gap-2 ${theme.hintBg}`}>
              <Lock size={14} className="shrink-0 mt-0.5 text-amber-700" />
              <span>
                Peran akun Anda saat ini tidak memiliki izin untuk aksi ini. Hubungi Administrator HSE jika memerlukan akses tambahan pada Permission Matrix.
              </span>
            </div>
          )}

          <div className="pt-1">
            <button
              type="button"
              onClick={() => setActive(null)}
              className={`w-full min-h-[44px] py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold transition shadow-xs cursor-pointer active:scale-98 ${theme.btn}`}
            >
              {active.confirmText}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
