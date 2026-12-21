import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Printer,
  X,
} from 'lucide-react';
import { getMapelLabel } from '../../constants';
import {
  isSoalStatusAktif,
  normalizeJenisTes,
  normalizeMapelCode,
  normalizePaketSoal,
  normalizeSemester,
} from '../../services/gasApi';
import { PengaturanData, SoalItem } from '../../types';
import {
  exportBankSoalExcel,
  printBankSoalDocument,
} from '../../utils/soalAndGasingExport';
import {
  getSoalTipeShortLabel,
  isPackageFilterMatch,
  normalizeAtomicSoalTipe,
  SOAL_TIPE_DROPDOWN_OPTIONS,
  SoalTipeDropdownValue,
} from '../../utils/soalTypes';

interface GuruExportSoalModalProps {
  soal: SoalItem[];
  allowedMapel: string[];
  isGuruMapel?: boolean;
  pengaturan?: PengaturanData;
  initialMapel: string;
  initialSemester: 'Semester 1' | 'Semester 2';
  initialJenisTes?: string;
  initialPaketSoal?: string;
  initialStatus?: 'ALL' | 'Aktif' | 'Nonaktif';
  initialTipe?: 'ALL' | SoalTipeDropdownValue;
  onClose: () => void;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', title: string, description?: string) => void;
}

export const GuruExportSoalModal: React.FC<GuruExportSoalModalProps> = ({
  soal,
  allowedMapel,
  isGuruMapel = false,
  pengaturan,
  initialMapel,
  initialSemester,
  initialJenisTes = 'ALL',
  initialPaketSoal = 'ALL',
  initialStatus = 'ALL',
  initialTipe = 'ALL',
  onClose,
  onNotify,
}) => {
  const allowedNormalizedSet = useMemo(
    () => new Set(allowedMapel.map((m) => normalizeMapelCode(m).toLowerCase())),
    [allowedMapel]
  );

  const [mapelFilter, setMapelFilter] = useState<string>(initialMapel || allowedMapel[0] || 'ALL');
  const [semesterFilter, setSemesterFilter] = useState<string>(initialSemester || 'ALL');
  const [jenisTesFilter, setJenisTesFilter] = useState<string>(initialJenisTes || 'ALL');
  const [paketFilter, setPaketFilter] = useState<string>(initialPaketSoal || 'ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Aktif' | 'Nonaktif'>(initialStatus);
  const [tipeFilter, setTipeFilter] = useState<'ALL' | SoalTipeDropdownValue>(initialTipe);
  const [busyMode, setBusyMode] = useState<'' | 'excel' | 'pdf-siswa' | 'pdf-guru'>('');

  // Enforce role scope defensively on all soal items
  const roleScopedSoal = useMemo(() => {
    if (!isGuruMapel) return soal;
    return soal.filter((s) => allowedNormalizedSet.has(normalizeMapelCode(s.Mapel).toLowerCase()));
  }, [soal, isGuruMapel, allowedNormalizedSet]);

  const availablePaketOptions = useMemo(() => {
    const set = new Set<string>();
    roleScopedSoal.forEach((s) => {
      if (
        mapelFilter !== 'ALL' &&
        normalizeMapelCode(s.Mapel) !== normalizeMapelCode(mapelFilter)
      ) {
        return;
      }
      if (semesterFilter !== 'ALL' && normalizeSemester(s.Semester) !== semesterFilter) {
        return;
      }
      if (
        jenisTesFilter !== 'ALL' &&
        (normalizeJenisTes(s.Jenis_Tes) || '').toUpperCase() !== jenisTesFilter.toUpperCase()
      ) {
        return;
      }
      const pkt = normalizePaketSoal(s.Paket_Soal);
      if (pkt) set.add(pkt);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
  }, [roleScopedSoal, mapelFilter, semesterFilter, jenisTesFilter]);

  const matchedSoal = useMemo(() => {
    const jenisOrder: Record<string, number> = { UH: 1, STS: 2, SAS: 3, SAT: 4 };
    return roleScopedSoal
      .filter((s) => {
        if (
          mapelFilter !== 'ALL' &&
          normalizeMapelCode(s.Mapel) !== normalizeMapelCode(mapelFilter)
        ) {
          return false;
        }
        if (semesterFilter !== 'ALL' && normalizeSemester(s.Semester) !== semesterFilter) {
          return false;
        }
        if (
          jenisTesFilter !== 'ALL' &&
          (normalizeJenisTes(s.Jenis_Tes) || '').toUpperCase() !== jenisTesFilter.toUpperCase()
        ) {
          return false;
        }
        if (paketFilter !== 'ALL' && normalizePaketSoal(s.Paket_Soal) !== paketFilter) {
          return false;
        }
        if (statusFilter === 'Aktif' && !isSoalStatusAktif(s.Status)) {
          return false;
        }
        if (statusFilter === 'Nonaktif' && isSoalStatusAktif(s.Status)) {
          return false;
        }
        if (tipeFilter !== 'ALL' && !isPackageFilterMatch(s.Tipe_Soal, tipeFilter)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const ma = normalizeMapelCode(a.Mapel).localeCompare(normalizeMapelCode(b.Mapel), 'id');
        if (ma !== 0) return ma;
        const sa = normalizeSemester(a.Semester).localeCompare(normalizeSemester(b.Semester), 'id');
        if (sa !== 0) return sa;
        const ja =
          (jenisOrder[(normalizeJenisTes(a.Jenis_Tes) || '').toUpperCase()] ?? 99) -
          (jenisOrder[(normalizeJenisTes(b.Jenis_Tes) || '').toUpperCase()] ?? 99);
        if (ja !== 0) return ja;
        const pa = normalizePaketSoal(a.Paket_Soal).localeCompare(
          normalizePaketSoal(b.Paket_Soal),
          'id',
          { numeric: true }
        );
        if (pa !== 0) return pa;
        return String(a.ID_Soal || '').localeCompare(String(b.ID_Soal || ''), 'id', {
          numeric: true,
        });
      });
  }, [
    roleScopedSoal,
    mapelFilter,
    semesterFilter,
    jenisTesFilter,
    paketFilter,
    statusFilter,
    tipeFilter,
  ]);

  const totalBobot = useMemo(
    () => matchedSoal.reduce((sum, q) => sum + Number(q.Bobot || 1), 0),
    [matchedSoal]
  );

  const tipeBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    matchedSoal.forEach((q) => {
      const label = getSoalTipeShortLabel(normalizeAtomicSoalTipe(q.Tipe_Soal));
      counts.set(label, (counts.get(label) || 0) + 1);
    });
    return Array.from(counts.entries());
  }, [matchedSoal]);

  const buildMeta = () => ({
    mapelLabel:
      mapelFilter === 'ALL'
        ? isGuruMapel
          ? 'Agama & Bahasa Bali'
          : 'Semua Mata Pelajaran'
        : getMapelLabel(mapelFilter),
    semesterLabel: semesterFilter === 'ALL' ? 'Semua Semester' : semesterFilter,
    jenisTesLabel: jenisTesFilter === 'ALL' ? 'Semua (UH-STS-SAS-SAT)' : jenisTesFilter,
    paketLabel: paketFilter === 'ALL' ? 'Semua Paket' : paketFilter,
    statusLabel: statusFilter === 'ALL' ? 'Semua Status' : statusFilter,
    tipeLabel:
      tipeFilter === 'ALL'
        ? 'Semua Tipe'
        : SOAL_TIPE_DROPDOWN_OPTIONS.find((o) => o.value === tipeFilter)?.label || tipeFilter,
    roleLabel: isGuruMapel ? 'Mode Guru Agama & Bahasa Bali' : 'Guru Kelas 5',
    isGuruMapel,
  });

  const handleExportExcel = async () => {
    if (matchedSoal.length === 0) {
      onNotify('warning', 'Tidak ada soal untuk diunduh', 'Sesuaikan filter agar minimal 1 butir soal terpilih.');
      return;
    }
    setBusyMode('excel');
    try {
      const fileName = await exportBankSoalExcel(matchedSoal, buildMeta());
      onNotify(
        'success',
        'Excel Soal & Kunci berhasil diunduh',
        `${matchedSoal.length} soal diekspor ke ${fileName} (sheet Soal_dan_Kisi & Kunci_Jawaban).`
      );
    } catch (err) {
      onNotify(
        'error',
        'Gagal mengekspor Excel',
        err instanceof Error ? err.message : 'Terjadi kesalahan saat membuat file .xlsx.'
      );
    } finally {
      setBusyMode('');
    }
  };

  const handlePrint = async (mode: 'siswa' | 'guru') => {
    if (matchedSoal.length === 0) {
      onNotify('warning', 'Tidak ada soal untuk dicetak', 'Sesuaikan filter agar minimal 1 butir soal terpilih.');
      return;
    }
    setBusyMode(mode === 'guru' ? 'pdf-guru' : 'pdf-siswa');
    try {
      await printBankSoalDocument({
        items: matchedSoal,
        meta: buildMeta(),
        mode,
        pengaturan,
      });
      onNotify(
        'info',
        mode === 'guru' ? 'Membuka pratinjau cetak Lembar Guru + Kunci' : 'Membuka pratinjau cetak Lembar Soal',
        'Pilih "Simpan sebagai PDF" pada dialog cetak browser untuk menyimpan file PDF.'
      );
    } catch (err) {
      onNotify(
        'error',
        'Gagal menyiapkan tampilan cetak',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setBusyMode('');
    }
  };

  const inputClass = isGuruMapel
    ? 'w-full px-3 py-2 text-xs sm:text-sm font-semibold bg-[#FFFBEB] border border-[#F59E0B] rounded-xl text-[#1C1917] focus:outline-none focus:border-[#C2410C]'
    : 'w-full px-3 py-2 text-xs sm:text-sm font-semibold bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-violet-600 focus:bg-white';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-export-soal-title"
    >
      <div
        className={`w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl border shadow-2xl ${
          isGuruMapel
            ? 'bg-[#FFF4D6] border-[#F59E0B]'
            : 'bg-white border-slate-200'
        }`}
      >
        {/* Header */}
        <div
          className={`sticky top-0 z-10 px-5 py-4 border-b flex items-start justify-between gap-3 ${
            isGuruMapel
              ? 'bg-[#FEF3C7] border-[#F59E0B]'
              : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Download
                className={`w-5 h-5 shrink-0 ${
                  isGuruMapel ? 'text-[#C2410C]' : 'text-violet-700'
                }`}
              />
              <h2
                id="modal-export-soal-title"
                className={`text-base font-bold ${
                  isGuruMapel ? 'text-[#1C1917]' : 'text-slate-900'
                }`}
              >
                Unduh Soal, Kisi-Kisi &amp; Kunci Jawaban
              </h2>
            </div>
            <p className={`text-xs mt-1 ${isGuruMapel ? 'text-[#7C2D12]' : 'text-slate-600'}`}>
              {isGuruMapel
                ? 'Cakupan terkunci pada Mata Pelajaran Agama & Bahasa Bali.'
                : 'Ekspor seluruh mapel kelas dalam format Excel (.xlsx) atau Cetak / Simpan PDF.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal unduh soal"
            className={`p-1.5 rounded-lg shrink-0 ${
              isGuruMapel
                ? 'text-[#7C2D12] hover:bg-[#FDE68A]'
                : 'text-slate-500 hover:bg-slate-200/70'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5">
          {/* Filters Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Mata Pelajaran
              </label>
              <select
                value={mapelFilter}
                onChange={(e) => {
                  setMapelFilter(e.target.value);
                  setPaketFilter('ALL');
                }}
                className={inputClass}
              >
                <option value="ALL">
                  {isGuruMapel ? 'Semua (Agama & Bahasa Bali)' : 'Semua Mata Pelajaran'}
                </option>
                {allowedMapel.map((code) => (
                  <option key={code} value={code}>
                    {getMapelLabel(code)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Semester
              </label>
              <select
                value={semesterFilter}
                onChange={(e) => {
                  setSemesterFilter(e.target.value);
                  setPaketFilter('ALL');
                }}
                className={inputClass}
              >
                <option value="ALL">Semua Semester</option>
                <option value="Semester 1">Semester 1</option>
                <option value="Semester 2">Semester 2</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Jenis Tes
              </label>
              <select
                value={jenisTesFilter}
                onChange={(e) => {
                  setJenisTesFilter(e.target.value);
                  setPaketFilter('ALL');
                }}
                className={inputClass}
              >
                <option value="ALL">Semua Jenis (UH / STS / SAS / SAT)</option>
                <option value="UH">UH (Ulangan Harian)</option>
                <option value="STS">STS (Sumatif Tengah Semester)</option>
                <option value="SAS">SAS (Sumatif Akhir Semester)</option>
                <option value="SAT">SAT (Sumatif Akhir Tahun)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Paket Soal
              </label>
              <select
                value={paketFilter}
                onChange={(e) => setPaketFilter(e.target.value)}
                className={inputClass}
              >
                <option value="ALL">Semua Paket ({availablePaketOptions.length})</option>
                {availablePaketOptions.map((pkt) => (
                  <option key={pkt} value={pkt}>
                    {pkt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Status Soal
              </label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'Aktif' | 'Nonaktif')}
                className={inputClass}
              >
                <option value="ALL">Semua Status</option>
                <option value="Aktif">Aktif Diujikan</option>
                <option value="Nonaktif">Nonaktif / Draf</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Tipe Soal
              </label>
              <select
                value={tipeFilter}
                onChange={(e) => setTipeFilter(e.target.value as 'ALL' | SoalTipeDropdownValue)}
                className={inputClass}
              >
                <option value="ALL">Semua Tipe Soal</option>
                {SOAL_TIPE_DROPDOWN_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Live Summary */}
          <div
            className={`rounded-xl border p-4 space-y-2 ${
              matchedSoal.length === 0
                ? 'bg-rose-50 border-rose-200'
                : isGuruMapel
                ? 'bg-[#FEF3C7] border-[#F59E0B]'
                : 'bg-violet-50/70 border-violet-200'
            }`}
          >
            {matchedSoal.length === 0 ? (
              <div className="flex items-start gap-2.5 text-rose-800 text-xs sm:text-sm">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Tidak ada soal yang cocok dengan filter ini.</p>
                  <p className="text-xs mt-0.5">
                    Ubah pilihan Mapel, Semester, Jenis Tes, Paket, atau Status untuk melihat data.
                  </p>
                </div>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p
                    className={`text-sm font-bold tabular-nums ${
                      isGuruMapel ? 'text-[#1C1917]' : 'text-violet-950'
                    }`}
                  >
                    Siap diunduh: {matchedSoal.length} butir soal · Total Bobot: {totalBobot}
                  </p>
                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${
                      isGuruMapel
                        ? 'bg-[#FFEDD5] text-[#7C2D12] border-[#FB923C]'
                        : 'bg-white text-violet-800 border-violet-200'
                    }`}
                  >
                    Termasuk Teks Bacaan, Gambar URL, Opsi, Kisi-Kisi &amp; Kunci
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {tipeBreakdown.map(([label, count]) => (
                    <span
                      key={label}
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border tabular-nums ${
                        isGuruMapel
                          ? 'bg-[#FFFBEB] border-[#F59E0B] text-[#7C2D12]'
                          : 'bg-white border-violet-200 text-slate-700'
                      }`}
                    >
                      {label}: {count}
                    </span>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Export Action Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              disabled={busyMode !== '' || matchedSoal.length === 0}
              onClick={() => void handleExportExcel()}
              className="btn-depth flex flex-col items-start gap-1.5 p-3.5 rounded-xl border text-left transition-colors disabled:opacity-50 bg-emerald-700 hover:bg-emerald-800 text-white border-emerald-600"
            >
              <div className="flex items-center gap-2 font-bold text-xs sm:text-sm">
                {busyMode === 'excel' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileSpreadsheet className="w-4 h-4" />
                )}
                <span>Excel (.xlsx)</span>
              </div>
              <p className="text-[11px] text-emerald-50 leading-snug">
                2 sheet terpisah: Soal_dan_Kisi &amp; Kunci_Jawaban.
              </p>
            </button>

            <button
              type="button"
              disabled={busyMode !== '' || matchedSoal.length === 0}
              onClick={() => void handlePrint('siswa')}
              className={`btn-depth flex flex-col items-start gap-1.5 p-3.5 rounded-xl border text-left transition-colors disabled:opacity-50 ${
                isGuruMapel
                  ? 'bg-[#FFFBEB] hover:bg-[#FDE68A] text-[#1C1917] border-[#F59E0B]'
                  : 'bg-white hover:bg-slate-50 text-slate-900 border-slate-300'
              }`}
            >
              <div className="flex items-center gap-2 font-bold text-xs sm:text-sm">
                {busyMode === 'pdf-siswa' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileText className="w-4 h-4" />
                )}
                <span>Cetak / PDF Siswa</span>
              </div>
              <p
                className={`text-[11px] leading-snug ${
                  isGuruMapel ? 'text-[#7C2D12]' : 'text-slate-600'
                }`}
              >
                Lembar Soal saja (tanpa kunci &amp; kisi-kisi).
              </p>
            </button>

            <button
              type="button"
              disabled={busyMode !== '' || matchedSoal.length === 0}
              onClick={() => void handlePrint('guru')}
              className={`btn-depth flex flex-col items-start gap-1.5 p-3.5 rounded-xl border text-left transition-colors disabled:opacity-50 ${
                isGuruMapel
                  ? 'bg-[#C2410C] hover:bg-[#9A3412] text-white border-[#9A3412]'
                  : 'bg-violet-700 hover:bg-violet-800 text-white border-violet-600'
              }`}
            >
              <div className="flex items-center gap-2 font-bold text-xs sm:text-sm">
                {busyMode === 'pdf-guru' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Printer className="w-4 h-4" />
                )}
                <span>Cetak / PDF Guru</span>
              </div>
              <p
                className={`text-[11px] leading-snug ${
                  isGuruMapel ? 'text-orange-50' : 'text-violet-100'
                }`}
              >
                Lembar Guru + Kisi-Kisi, Kunci &amp; Pengesahan.
              </p>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
