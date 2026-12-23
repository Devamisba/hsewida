import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Camera } from "lucide-react";
import { QrScanFieldModal } from "@/components/QrScanFieldModal";
import { InspectionModal } from "@/components/InspectionModal";
import { getFacilityCategoryTheme } from "@/utils/facilityCategoryTheme";

interface FloatingCameraScanButtonProps {
  visible: boolean;
  onClick: () => void;
}

/**
 * Mobile-only floating action button for one-tap QR camera inspection.
 */
export function FloatingCameraScanButton({ visible, onClick }: FloatingCameraScanButtonProps) {
  if (!visible) return null;

  return (
    <button
      type="button"
      onClick={onClick}
      className="md:hidden fixed bottom-5 right-5 z-30 min-h-[48px] px-4 rounded-full bg-slate-900 hover:bg-slate-800 text-white shadow-xl border border-slate-700/80 flex items-center gap-2 text-xs font-bold active:scale-95 transition-all cursor-pointer"
      title="Buka Kamera Scan QR Inspeksi"
      aria-label="Buka Kamera Scan QR Inspeksi"
    >
      <Camera size={18} />
      <span>Scan Kamera</span>
    </button>
  );
}

interface DashboardCameraModalsProps {
  scannerOpen: boolean;
  onCloseScanner: () => void;
  onInspectionSuccess?: () => void;
  onInspectModalOpenChange?: (open: boolean) => void;
}

/**
 * Shared QR scanner + inline non-APAR inspection modal flow for dashboards.
 */
export function DashboardCameraModals({
  scannerOpen,
  onCloseScanner,
  onInspectionSuccess,
  onInspectModalOpenChange,
}: DashboardCameraModalsProps) {
  const navigate = useNavigate();
  const [inspectFacility, setInspectFacility] = useState<any | null>(null);
  const [inspectModalOpen, setInspectModalOpen] = useState(false);

  const handleScanSuccess = (facility: any) => {
    onCloseScanner();
    if (!facility?.category || facility.category === "apar") {
      navigate(`/scan/apar/${facility.code}`);
      return;
    }
    setInspectFacility(facility);
    setInspectModalOpen(true);
    onInspectModalOpenChange?.(true);
  };

  return (
    <>
      <QrScanFieldModal
        isOpen={scannerOpen}
        onClose={onCloseScanner}
        onScanSuccess={handleScanSuccess}
      />
      <InspectionModal
        isOpen={inspectModalOpen}
        onClose={() => {
          setInspectModalOpen(false);
          setInspectFacility(null);
          onInspectModalOpenChange?.(false);
        }}
        item={inspectFacility}
        type={getFacilityCategoryTheme(inspectFacility?.category)?.label || "Fasilitas K3"}
        onSuccess={() => {
          onInspectionSuccess?.();
        }}
      />
    </>
  );
}
