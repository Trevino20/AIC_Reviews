import { QRCodeSVG } from 'qrcode.react';
import { Download, Printer, X } from 'lucide-react';
import { downloadProtectedFile, type QRNFCDeviceRecord } from '../lib/api';

interface QrPrintModalProps {
  device: QRNFCDeviceRecord;
  businessName: string;
  onClose: () => void;
}

export function QrPrintModal({ device, businessName, onClose }: QrPrintModalProps) {
  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
        <div className="no-print mb-4 flex items-center justify-between">
          <h3 className="font-display text-lg font-bold text-slate-900">QR Stand & Print Card</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Printable Card */}
        <div className="rounded-2xl border-2 border-slate-900 bg-white p-6 text-center">
          <div className="text-xs font-bold uppercase tracking-widest text-indigo-600">
            Share Your Experience
          </div>
          <h4 className="mt-1 font-display text-xl font-extrabold text-slate-900">{businessName}</h4>
          <p className="mt-1 text-xs text-slate-500">{device.device_label}</p>

          <div className="my-5 flex justify-center">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <QRCodeSVG value={device.redirect_url} size={200} level="H" />
            </div>
          </div>

          <p className="text-sm font-semibold text-slate-800">
            Scan with your phone camera to write a quick Google review with AI assistance
          </p>
          <p className="mt-2 break-all font-mono text-[11px] text-slate-400">{device.redirect_url}</p>
        </div>

        <div className="no-print mt-5 grid grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={() =>
              void downloadProtectedFile(
                `/api/devices/${device.device_id}/download?format=png`,
                `${device.device_code}.png`,
              )
            }
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" /> PNG
          </button>
          <button
            type="button"
            onClick={() =>
              void downloadProtectedFile(
                `/api/devices/${device.device_id}/download?format=svg`,
                `${device.device_code}.svg`,
              )
            }
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" /> SVG
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Printer className="h-4 w-4" /> Print
          </button>
        </div>
      </div>
    </div>
  );
}
