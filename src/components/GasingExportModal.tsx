import React, { useState } from 'react';
import { Download, FileCode2, FileText, Loader2, Printer, X } from 'lucide-react';
import { getGasingPackageId } from '../services/gasApi';
import { GasingSoalItem, PengaturanData } from '../types';
import {
  buildGasingExportRecords,
  exportGasingPackagesJson,
  exportGasingPackagesTxt,
  printGasingPackagesDocument,
} from '../utils/soalAndGasingExport';

interface GasingExportModalProps {
  packages: GasingSoalItem[];
  pengaturan?: PengaturanData;
  onClose: () => void;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', title: string, description?: string) => void;
}

export const GasingExportModal: React.FC<GasingExportModalProps> = ({
  packages,
  pengaturan,
  onClose,
  onNotify,
}) => {
  const [printing, setPrinting] = useState(false);
  const records = buildGasingExportRecords(packages);
  const isSingle = records.length === 1;
  const totalQuestions = records.reduce((s, r) => s + r.Daftar_Soal_10_Plus_1.length, 0);

  const handleTxt = () => {
    try {
      const fileName = exportGasingPackagesTxt(packages);
      onNotify(
        'success',
        'Paket GASING diunduh (TXT)',
        `${records.length} paket disimpan sebagai ${fileName}.`
      );
      onClose();
    } catch (err) {
      onNotify('error', 'Gagal mengunduh TXT', err instanceof Error ? err.message : undefined);
    }
  };

  const handleJson = () => {
    try {
      const fileName = exportGasingPackagesJson(packages);
      onNotify(
        'success',
        'Paket GASING diunduh (JSON)',
        `${records.length} paket disimpan sebagai ${fileName}.`
      );
      onClose();
    } catch (err) {
      onNotify('error', 'Gagal mengunduh JSON', err instanceof Error ? err.message : undefined);
    }
  };

  const handlePrint = async () => {
    setPrinting(true);
    try {
      await printGasingPackagesDocument(packages, pengaturan);
      onNotify(
        'info',
        'Membuka tampilan cetak GASING',
        'Pilih "Simpan sebagai PDF" pada dialog cetak browser untuk menyimpan file PDF.'
      );
    } catch (err) {
      onNotify('error', 'Gagal menyiapkan cetak GASING', err instanceof Error ? err.message : undefined);
    } finally {
      setPrinting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gasing-export-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-[#5EEAD4] bg-white shadow-2xl overflow-hidden">
        <div className="px-5 py-4 bg-[#F0FDFA] border-b border-[#99F6E4] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Download className="w-5 h-5 text-[#0F766E] shrink-0" />
              <h2 id="gasing-export-title" className="text-base font-bold text-[#0F172A]">
                Unduh Paket Soal GASING
              </h2>
            </div>
            <p className="text-xs text-[#115E59] mt-1">
              {isSingle
                ? `${records[0].ID_Soal} · ${records[0].Judul} (${totalQuestions} soal)`
                : `${records.length} paket terpilih · total ${totalQuestions} butir soal`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog unduh paket GASING"
            className="p-1.5 rounded-lg text-[#115E59] hover:bg-[#CCFBF1] shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 max-h-36 overflow-y-auto space-y-1.5">
            {packages.map((pkg, idx) => {
              const pkgId = getGasingPackageId(pkg) || pkg.ID_Soal || '-';
              return (
                <div
                  key={`${pkgId}-${idx}`}
                  className="flex items-center justify-between gap-2 text-xs text-slate-700"
                >
                  <span className="truncate font-semibold">
                    <span className="font-mono text-[#0F766E] mr-1.5">{pkgId}</span>
                    {pkg.Judul}
                  </span>
                  <span className="shrink-0 text-[11px] text-slate-500">
                    {pkg.Tahap || 'Tahap 1'}
                  </span>
                </div>
              );
            })}
          </div>

          <p className="text-xs text-slate-600">
            Memuat lengkap <strong>ID_Soal</strong>, <strong>Judul</strong>, <strong>Tahap</strong>,{' '}
            <strong>Semester</strong>, <strong>Instruksi_Soal</strong>, dan{' '}
            <strong>Daftar_Soal_10_Plus_1</strong>.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              disabled={printing || packages.length === 0}
              onClick={handleTxt}
              className="btn-depth flex flex-col items-start gap-1.5 p-3 rounded-xl border border-[#CBD5E1] bg-[#FFFFFF] hover:bg-[#F8FAFC] text-[#0F172A] text-left disabled:opacity-50"
            >
              <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#0F172A]">
                <FileText className="w-4 h-4 text-[#0F766E]" />
                TXT
              </span>
              <span className="text-[11px] text-[#475569] leading-snug">
                Teks rapi siap salin atau baca.
              </span>
            </button>

            <button
              type="button"
              disabled={printing || packages.length === 0}
              onClick={handleJson}
              className="btn-depth flex flex-col items-start gap-1.5 p-3 rounded-xl border border-[#CBD5E1] bg-[#FFFFFF] hover:bg-[#F8FAFC] text-[#0F172A] text-left disabled:opacity-50"
            >
              <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#0F172A]">
                <FileCode2 className="w-4 h-4 text-[#0F766E]" />
                JSON
              </span>
              <span className="text-[11px] text-[#475569] leading-snug">
                Data terstruktur untuk arsip/impor.
              </span>
            </button>

            <button
              type="button"
              disabled={printing || packages.length === 0}
              onClick={() => void handlePrint()}
              className="btn-depth flex flex-col items-start gap-1.5 p-3 rounded-xl border border-[#CBD5E1] bg-[#FFFFFF] hover:bg-[#F8FAFC] text-[#0F172A] text-left disabled:opacity-50"
            >
              <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#0F172A]">
                {printing ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#0F766E]" />
                ) : (
                  <Printer className="w-4 h-4 text-[#0F766E]" />
                )}
                Cetak / PDF
              </span>
              <span className="text-[11px] text-[#475569] leading-snug">
                Lembar latihan siap cetak.
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
