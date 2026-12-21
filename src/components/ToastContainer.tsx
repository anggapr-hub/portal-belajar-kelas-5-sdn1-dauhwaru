import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { ToastMessage } from '../types';

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2rem)] no-print"
    >
      {toasts.map((toast) => {
        const tone =
          toast.type === 'success'
            ? 'border-[#A7F3D0] bg-[#FFFFFF] text-[#0F172A]'
            : toast.type === 'error'
            ? 'border-[#FECACA] bg-[#FFFFFF] text-[#0F172A]'
            : toast.type === 'warning'
            ? 'border-[#FDE68A] bg-[#FFFFFF] text-[#0F172A]'
            : 'border-[#BFDBFE] bg-[#FFFFFF] text-[#0F172A]';

        const Icon =
          toast.type === 'success'
            ? CheckCircle2
            : toast.type === 'error' || toast.type === 'warning'
            ? AlertCircle
            : Info;

        const iconColor =
          toast.type === 'success'
            ? 'text-[#047857]'
            : toast.type === 'error'
            ? 'text-[#B91C1C]'
            : toast.type === 'warning'
            ? 'text-[#B45309]'
            : 'text-[#2563EB]';

        return (
          <div
            key={toast.id}
            role="status"
            className={`flex items-start gap-3 p-4 rounded-xl border shadow-lg transition-all duration-200 ${tone}`}
          >
            <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${iconColor}`} />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-slate-900">{toast.title}</p>
              {toast.description && (
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{toast.description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Tutup notifikasi"
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
