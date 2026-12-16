import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, FileCode2, X } from 'lucide-react';
import { downloadBlob } from './GuruExportHelpers';
import { KODE_GS_SOURCE } from './kodeGsTemplate';

interface KodeGsModalProps {
  open: boolean;
  onClose: () => void;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', title: string, description?: string) => void;
}

export const KodeGsModal: React.FC<KodeGsModalProps> = ({ open, onClose, onNotify }) => {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) {
      setCopied(false);
    }
  }, [open]);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(KODE_GS_SOURCE);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = KODE_GS_SOURCE;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopied(true);
      onNotify('success', 'Kode.gs berhasil disalin', 'Tempelkan kode ini ke editor Google Apps Script Anda.');
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      onNotify('error', 'Gagal menyalin kode', 'Silakan salin secara manual atau gunakan tombol Unduh .gs.');
    }
  };

  const handleDownload = () => {
    downloadBlob(KODE_GS_SOURCE, 'Kode.gs', 'text/plain;charset=utf-8;');
    onNotify('success', 'File Kode.gs diunduh', 'Berkas Kode.gs siap dibuka atau disalin ke Google Apps Script.');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kode-gs-modal-title"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/80">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-700 text-white flex items-center justify-center shrink-0 shadow-xs">
              <FileCode2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 id="kode-gs-modal-title" className="text-base font-bold text-slate-900 truncate">
                Script Google Apps Script (Kode.gs)
              </h2>
              <p className="text-xs text-slate-600 truncate">
                Backend Drive (WEB SDN1 DAUHWARU) &amp; Spreadsheet · Deploy sebagai Web App
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className={`btn-depth inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl border ${
                copied
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-indigo-700 hover:bg-indigo-800 text-white border-indigo-600'
              }`}
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Tersalin!' : 'Salin Kode'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="btn-depth inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl"
            >
              <Download className="w-3.5 h-3.5 text-indigo-700" />
              <span>Unduh .gs</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup modal Kode.gs"
              className="p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-200/60"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Code Body */}
        <div className="flex-1 overflow-auto bg-slate-900 text-slate-100 p-4 sm:p-5">
          <pre className="text-xs font-mono leading-relaxed whitespace-pre select-all">
            <code>{KODE_GS_SOURCE}</code>
          </pre>
        </div>
      </div>
    </div>
  );
};
