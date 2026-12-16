import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Folder,
  Printer,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { DEFAULT_MAPEL_LIST, TAHUN_PELAJARAN_PRESETS, getMapelLabel } from '../../constants';
import {
  clearDeletedCategory,
  extractGoogleDriveId,
  fileToBase64,
  formatWaktuIndo,
  gasPost,
  getAdminDocSyncKeys,
  getEvaluasiSyncKeys,
  isNonPgTipe,
  markItemsDeleted,
  normalizeMapelCode,
  parseDetailJawaban,
  toDriveFileOpenUrl,
  toDrivePreviewUrl,
} from '../../services/gasApi';
import {
  AdministrasiDocItem,
  DetailJawabanItem,
  LogEvaluasiItem,
  PengaturanData,
  RaportRow,
} from '../../types';
import {
  buildDocHtmlDocument,
  downloadBlob,
  exportToCsv,
  exportToJson,
  fetchKopImageDataUri,
} from './GuruExportHelpers';

interface GuruRekapRaportTabProps {
  logEvaluasi: LogEvaluasiItem[];
  raportSem1: RaportRow[];
  raportSem2: RaportRow[];
  administrasi?: AdministrasiDocItem[];
  pengaturan: PengaturanData;
  daftarMapel: string[];
  onAdministrasiChange?: (
    updater: AdministrasiDocItem[] | ((prev: AdministrasiDocItem[]) => AdministrasiDocItem[])
  ) => void;
  onLogEvaluasiChange?: (
    updater: LogEvaluasiItem[] | ((prev: LogEvaluasiItem[]) => LogEvaluasiItem[])
  ) => void;
  onRefreshData: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', title: string, description?: string) => void;
  initialSection?: 'evaluasi' | 'raport1' | 'raport2';
}

export const GuruRekapRaportTab: React.FC<GuruRekapRaportTabProps> = ({
  logEvaluasi,
  raportSem1,
  raportSem2,
  administrasi = [],
  pengaturan,
  daftarMapel,
  onAdministrasiChange,
  onLogEvaluasiChange,
  onRefreshData,
  onNotify,
  initialSection = 'evaluasi',
}) => {
  const mapelList = daftarMapel.length > 0 ? daftarMapel : DEFAULT_MAPEL_LIST;
  const kktp = Number(pengaturan.KKTP || 75);

  // Main section toggle: Rekap Ulangan vs Raport Sem 1 vs Raport Sem 2
  const [section, setSection] = useState<'evaluasi' | 'raport1' | 'raport2'>(initialSection);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  // Rekap Evaluasi Filters & View Modes
  const [filterJenis, setFilterJenis] = useState<'SEMUA' | 'UH' | 'STS' | 'SAS' | 'SAT'>('SEMUA');
  const [filterMapel, setFilterMapel] = useState<string>('Semua');
  const [viewMode, setViewMode] = useState<'seluruh' | 'per_siswa' | 'matrik'>('seluruh');
  const [selectedStudentKey, setSelectedStudentKey] = useState<string>('');

  // Essay / Uraian grading modal
  const [gradingRow, setGradingRow] = useState<LogEvaluasiItem | null>(null);
  const [essayScores, setEssayScores] = useState<Record<string, number>>({});
  const [savingAction, setSavingAction] = useState(false);

  // KOP Preview modal
  const [showKopPreview, setShowKopPreview] = useState(false);

  // Arsip Evaluasi & Raport (Google Drive)
  const [arsipTahun, setArsipTahun] = useState<string>(TAHUN_PELAJARAN_PRESETS[0]);
  const [arsipSemester, setArsipSemester] = useState<'Semester 1' | 'Semester 2'>(
    initialSection === 'raport2' ? 'Semester 2' : 'Semester 1'
  );
  const [arsipJudul, setArsipJudul] = useState('');
  const [arsipCatatan, setArsipCatatan] = useState('');
  const [arsipFile, setArsipFile] = useState<File | null>(null);
  const [previewArsipDoc, setPreviewArsipDoc] = useState<AdministrasiDocItem | null>(null);

  useEffect(() => {
    if (section === 'raport1') setArsipSemester('Semester 1');
    if (section === 'raport2') setArsipSemester('Semester 2');
  }, [section]);

  const nilaiArchives = useMemo(() => {
    return administrasi.filter(
      (doc) =>
        doc.Kategori === 'Daftar_Nilai' ||
        /nilai|raport|evaluasi|ulangan/i.test(`${doc.Judul_Dokumen || doc.Judul} ${doc.Kategori}`)
    );
  }, [administrasi]);

  const filteredEvaluasi = useMemo(() => {
    return [...logEvaluasi]
      .sort((a, b) => String(b.Waktu).localeCompare(String(a.Waktu)))
      .filter((r) => {
        if (filterJenis !== 'SEMUA' && !String(r.Jenis_Tes).toUpperCase().includes(filterJenis)) {
          return false;
        }
        if (filterMapel !== 'Semua' && normalizeMapelCode(r.Mapel) !== normalizeMapelCode(filterMapel)) {
          return false;
        }
        return true;
      });
  }, [logEvaluasi, filterJenis, filterMapel]);

  // Unique students for "Per Siswa Lengkap"
  const studentList = useMemo(() => {
    const map = new Map<string, { key: string; nama: string; absen: string; rows: LogEvaluasiItem[] }>();
    filteredEvaluasi.forEach((row) => {
      const key = `${row.No_Absen}::${row.Nama_Siswa}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          nama: row.Nama_Siswa,
          absen: String(row.No_Absen),
          rows: [],
        });
      }
      map.get(key)!.rows.push(row);
    });
    return Array.from(map.values()).sort((a, b) => Number(a.absen) - Number(b.absen));
  }, [filteredEvaluasi]);

  const activeStudent = useMemo(() => {
    if (studentList.length === 0) return null;
    return studentList.find((s) => s.key === selectedStudentKey) || studentList[0];
  }, [studentList, selectedStudentKey]);

  const handleHitungUlangRaport = async () => {
    setSavingAction(true);
    try {
      await gasPost('rekapRaport', {});
      clearDeletedCategory('raportSem1');
      clearDeletedCategory('raportSem2');
      await onRefreshData();
      onNotify(
        'success',
        'Raport Semester 1 & 2 dihitung ulang',
        'Data nilai raport terbaru telah disinkronkan dari Spreadsheet.'
      );
    } catch (err) {
      onNotify('error', 'Gagal menghitung ulang raport', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingAction(false);
    }
  };

  const openEssayGrading = (row: LogEvaluasiItem) => {
    const details = parseDetailJawaban(row.Detail_Jawaban);
    const initial: Record<string, number> = {};
    details.forEach((d) => {
      initial[d.idSoal] = Number(d.skorItem || (d.benar ? d.bobot || 1 : 0));
    });
    setEssayScores(initial);
    setGradingRow(row);
  };

  const handleSaveEssayGrade = async () => {
    if (!gradingRow) return;
    setSavingAction(true);
    try {
      const details = parseDetailJawaban(gradingRow.Detail_Jawaban);
      let totalBobot = 0;
      let earned = 0;
      const updatedDetails: DetailJawabanItem[] = details.map((d) => {
        const bobot = Number(d.bobot || 1);
        totalBobot += bobot;
        const nonPg = isNonPgTipe(d.tipe);
        const skorItem = nonPg
          ? Math.min(bobot, Math.max(0, Number(essayScores[d.idSoal] || 0)))
          : Number(d.benar ? bobot : 0);
        earned += skorItem;
        return {
          ...d,
          skorItem,
          benar: nonPg ? skorItem >= bobot * 0.5 : d.benar,
        };
      });
      const finalScore = totalBobot > 0 ? Math.round((earned / totalBobot) * 100) : gradingRow.Skor;

      await gasPost('gradeEvaluasi', {
        ID_Hasil: gradingRow.ID_Hasil,
        Skor: finalScore,
        Detail_Jawaban: JSON.stringify(updatedDetails),
        Status_Koreksi: 'Sudah Dikoreksi',
      });

      onNotify('success', 'Koreksi jawaban disimpan', `Skor akhir ${gradingRow.Nama_Siswa}: ${finalScore}`);
      setGradingRow(null);
      await onRefreshData();
    } catch (err) {
      onNotify(
        'error',
        'Gagal menyimpan koreksi uraian',
        err instanceof Error ? err.message : 'Pastikan endpoint backend mendukung koreksi uraian.'
      );
    } finally {
      setSavingAction(false);
    }
  };

  const handleArsipFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      onNotify('warning', 'Ukuran file melebihi batas', 'Maksimal ukuran file unggahan adalah 15 MB.');
      return;
    }
    setArsipFile(file);
    if (!arsipJudul.trim()) {
      setArsipJudul(file.name.replace(/\.[^/.]+$/, ''));
    }
  };

  const handleUploadArsipNilai = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!arsipJudul.trim()) {
      onNotify('warning', 'Judul arsip wajib diisi');
      return;
    }
    if (!arsipFile) {
      onNotify('warning', 'Pilih berkas hasil evaluasi/raport terlebih dahulu');
      return;
    }

    setSavingAction(true);
    try {
      const enc = await fileToBase64(arsipFile);
      const res = await gasPost<Record<string, unknown>>('uploadAdminDoc', {
        Tahun_Pelajaran: arsipTahun,
        Semester: arsipSemester,
        Kategori: 'Daftar_Nilai',
        Judul_Dokumen: arsipJudul.trim(),
        Judul: arsipJudul.trim(),
        Catatan: arsipCatatan.trim(),
        Keterangan: arsipCatatan.trim(),
        Link_Drive: '',
        File_URL: '',
        fileBase64: enc.base64,
        fileName: enc.fileName,
        mimeType: enc.mimeType,
        targetFolder: '02_Administrasi_Guru',
      });

      const returnedUrl = String(res.data?.Link_Drive ?? res.data?.File_URL ?? res.data?.url ?? '').trim();
      const createdItem: AdministrasiDocItem = {
        ID_Admin: String(res.data?.ID_Admin ?? `ADM-${Date.now().toString().slice(-5)}`),
        Waktu: new Date().toISOString(),
        Tahun_Pelajaran: arsipTahun,
        Semester: arsipSemester,
        Kategori: 'Daftar_Nilai',
        Judul_Dokumen: arsipJudul.trim(),
        Judul: arsipJudul.trim(),
        Link_Drive: returnedUrl,
        File_URL: returnedUrl,
        Catatan: arsipCatatan.trim(),
        Keterangan: arsipCatatan.trim(),
      };
      onAdministrasiChange?.((prev) => [createdItem, ...prev]);

      onNotify('success', 'Arsip nilai berhasil diunggah ke Drive', arsipJudul.trim());
      setArsipJudul('');
      setArsipCatatan('');
      setArsipFile(null);
      await onRefreshData();
    } catch (err) {
      onNotify('error', 'Gagal mengunggah arsip nilai', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingAction(false);
    }
  };

  const handleDeleteArsip = async (doc: AdministrasiDocItem) => {
    setSavingAction(true);
    try {
      const docUrl = doc.Link_Drive || doc.File_URL || '';
      const fileId = extractGoogleDriveId(docUrl) || '';
      await gasPost('deleteAdminDoc', {
        id: doc.ID_Admin,
        ID_Admin: doc.ID_Admin,
        kode: doc.ID_Admin,
        fileId,
        linkDrive: docUrl,
        Link_Drive: docUrl,
        File_URL: docUrl,
        trashDriveFile: true,
      });
      markItemsDeleted('administrasi', getAdminDocSyncKeys(doc));
      onAdministrasiChange?.((prev) => prev.filter((d) => d.ID_Admin !== doc.ID_Admin));
      onNotify('success', 'Arsip dihapus', `${doc.Judul_Dokumen || doc.Judul} dan file Drive terkait telah dihapus.`);
      await onRefreshData();
    } catch (err) {
      onNotify('error', 'Gagal menghapus arsip', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingAction(false);
    }
  };

  const handleDeleteEvaluasi = async (row: LogEvaluasiItem) => {
    setSavingAction(true);
    try {
      await gasPost('deleteEvaluasi', {
        id: row.ID_Hasil,
        ID_Hasil: row.ID_Hasil,
        kode: row.ID_Hasil,
        Nama_Siswa: row.Nama_Siswa,
        No_Absen: row.No_Absen,
        Mapel: row.Mapel,
        Jenis_Tes: row.Jenis_Tes,
        Semester: row.Semester,
        Waktu: row.Waktu,
      });
      markItemsDeleted('evaluasi', getEvaluasiSyncKeys(row));
      onLogEvaluasiChange?.((prev) => prev.filter((e) => e.ID_Hasil !== row.ID_Hasil));
      try {
        await gasPost('rekapRaport', {});
      } catch {
        // Ignore if rekapRaport fails silently
      }
      onNotify('success', 'Hasil evaluasi dihapus', `${row.Nama_Siswa} (${row.Jenis_Tes}) telah dihapus.`);
      await onRefreshData();
    } catch (err) {
      onNotify('error', 'Gagal menghapus hasil evaluasi', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingAction(false);
    }
  };

  const currentRaportRows = section === 'raport1' ? raportSem1 : raportSem2;

  const getExportTableData = (): { title: string; subtitle: string; headers: string[]; rows: Array<Array<string | number>> } => {
    if (section === 'evaluasi') {
      return {
        title: `Rekapitulasi Nilai Evaluasi (${filterJenis})`,
        subtitle: `Mata Pelajaran: ${filterMapel === 'Semua' ? 'Semua Mata Pelajaran' : getMapelLabel(filterMapel)} · KKTP ${kktp}`,
        headers: ['No. Absen', 'Nama Siswa', 'Semester', 'Jenis Tes', 'Mata Pelajaran', 'Paket', 'Skor', 'Status'],
        rows: filteredEvaluasi.map((r) => [
          r.No_Absen,
          r.Nama_Siswa,
          r.Semester,
          r.Jenis_Tes,
          getMapelLabel(r.Mapel),
          r.Paket_Soal,
          r.Skor,
          Number(r.Skor) >= kktp ? 'Tuntas' : 'Perlu Bimbingan',
        ]),
      };
    }

    const semLabel = section === 'raport1' ? 'Semester 1' : 'Semester 2';
    const headers = ['No. Absen', 'Nama Siswa', ...mapelList.map(getMapelLabel), 'Rata-Rata'];
    const rows = currentRaportRows.map((row) => {
      const scores = mapelList.map((m) => {
        const val = row[m];
        return val !== undefined && val !== null && val !== '' ? Number(val) : '-';
      });
      const numericVals = scores.filter((v): v is number => typeof v === 'number' && !Number.isNaN(v));
      const rata =
        row.Rata_Rata !== undefined && row.Rata_Rata !== null && String(row.Rata_Rata).trim() !== ''
          ? Number(row.Rata_Rata).toFixed(1)
          : numericVals.length > 0
          ? (numericVals.reduce((a, b) => a + b, 0) / numericVals.length).toFixed(1)
          : '-';
      return [row.No_Absen, row.Nama_Siswa, ...scores, rata];
    });

    return {
      title: `Rekapitulasi Nilai Raport ${semLabel}`,
      subtitle: `Kelas 5 · SD Negeri 1 Dauh Waru · KKTP ${kktp}`,
      headers,
      rows,
    };
  };

  const handleExportCsv = () => {
    const { headers, rows } = getExportTableData();
    exportToCsv(headers, rows, `rekap-${section}-${Date.now()}.csv`);
  };

  const handleExportJson = () => {
    const payload =
      section === 'evaluasi' ? filteredEvaluasi : section === 'raport1' ? raportSem1 : raportSem2;
    exportToJson(payload, `rekap-${section}-${Date.now()}.json`);
  };

  const handleDownloadDoc = async () => {
    const { title, subtitle, headers, rows } = getExportTableData();
    const kopImageDataUri = await fetchKopImageDataUri();
    const html = buildDocHtmlDocument({
      title,
      subtitle,
      pengaturan,
      tableHeaders: headers,
      tableRows: rows,
      kopImageDataUri,
    });
    downloadBlob(html, `laporan-${section}-${Date.now()}.doc`, 'application/msword;charset=utf-8;');
  };

  return (
    <div className="space-y-6 print-century">
      {/* Print-only Official KOP Header (KOP image kept intact, text below uses Century Gothic) */}
      <div className="hidden print-only mb-6 text-center">
        <img
          src="/assets/aistudio/KOP_Surat_16b28f26.png"
          alt="KOP Surat SD Negeri 1 Dauh Waru"
          className="w-full max-w-2xl mx-auto mb-2"
        />
        <div className="border-b-4 border-double border-black mb-4" />
        <div className="font-century-gothic">
          <h2 className="text-base font-bold uppercase underline">{getExportTableData().title}</h2>
          <p className="text-xs mt-1">{getExportTableData().subtitle}</p>
        </div>
      </div>

      {/* Top Section Switcher & Export Bar */}
      <div className="surface-card rounded-2xl p-4 sm:p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4 no-print">
        <div className="flex flex-wrap items-center gap-2 self-start">
          <button
            type="button"
            onClick={() => setSection('evaluasi')}
            className={`tab-capsule px-4 py-2 text-xs sm:text-sm font-bold ${
              section === 'evaluasi'
                ? 'bg-[#059669] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(15,23,42,0.22)]'
                : 'bg-white text-[#334155] border-[#CBD5E1] shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:bg-slate-50'
            }`}
          >
            Rekap Nilai Evaluasi
          </button>
          <button
            type="button"
            onClick={() => setSection('raport1')}
            className={`tab-capsule px-4 py-2 text-xs sm:text-sm font-bold ${
              section === 'raport1'
                ? 'bg-[#E11D48] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(15,23,42,0.22)]'
                : 'bg-white text-[#334155] border-[#CBD5E1] shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:bg-slate-50'
            }`}
          >
            Rekap Raport Semester 1
          </button>
          <button
            type="button"
            onClick={() => setSection('raport2')}
            className={`tab-capsule px-4 py-2 text-xs sm:text-sm font-bold ${
              section === 'raport2'
                ? 'bg-[#E11D48] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(15,23,42,0.22)]'
                : 'bg-white text-[#334155] border-[#CBD5E1] shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:bg-slate-50'
            }`}
          >
            Rekap Raport Semester 2
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(section === 'raport1' || section === 'raport2') && (
            <button
              type="button"
              disabled={savingAction}
              onClick={handleHitungUlangRaport}
              className="btn-depth inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-[#2563EB] hover:bg-[#1D4ED8] border border-transparent rounded-xl disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${savingAction ? 'animate-spin' : ''}`} />
              <span>Hitung Ulang Raport</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            className="btn-depth inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#334155] bg-white border border-[#CBD5E1] hover:bg-slate-50 rounded-xl"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#059669]" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="btn-depth inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#334155] bg-white border border-[#CBD5E1] hover:bg-slate-50 rounded-xl"
          >
            <Download className="w-3.5 h-3.5 text-[#2563EB]" />
            <span>JSON</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="btn-depth inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#334155] bg-white border border-[#CBD5E1] hover:bg-slate-50 rounded-xl"
          >
            <Printer className="w-3.5 h-3.5 text-[#4F46E5]" />
            <span>Cetak / PDF</span>
          </button>
          <button
            type="button"
            onClick={() => setShowKopPreview(true)}
            className="btn-depth inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#334155] bg-white border border-[#CBD5E1] hover:bg-slate-50 rounded-xl"
          >
            <Eye className="w-3.5 h-3.5 text-[#7C3AED]" />
            <span>Pratinjau KOP</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadDoc}
            className="btn-depth inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#0F172A] hover:bg-[#1E293B] border border-transparent rounded-xl"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Unduh Detail (.doc)</span>
          </button>
        </div>
      </div>

      {section === 'evaluasi' ? (
        <div className="space-y-5">
          {/* Filters */}
          <div className="surface-card rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 no-print">
            <div className="flex flex-wrap items-center gap-2">
              {(['SEMUA', 'UH', 'STS', 'SAS', 'SAT'] as const).map((j) => (
                <button
                  key={j}
                  type="button"
                  onClick={() => setFilterJenis(j)}
                  className={`tab-capsule px-3.5 py-1.5 text-xs font-bold ${
                    filterJenis === j
                      ? 'bg-[#2563EB] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(15,23,42,0.22)]'
                      : 'bg-white text-[#334155] border-[#CBD5E1] shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:bg-slate-50'
                  }`}
                >
                  {j}
                </button>
              ))}

              <select
                aria-label="Filter mata pelajaran"
                value={filterMapel}
                onChange={(e) => setFilterMapel(e.target.value)}
                className="px-3.5 py-1.5 text-xs sm:text-sm font-semibold bg-white border border-[#CBD5E1] rounded-xl text-[#334155] shadow-[0_2px_6px_rgba(15,23,42,0.06)]"
              >
                <option value="Semua">Semua Mapel</option>
                {mapelList.map((m) => (
                  <option key={m} value={m}>
                    {getMapelLabel(m)}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
              {(
                [
                  { id: 'seluruh', label: 'Seluruh Siswa' },
                  { id: 'per_siswa', label: 'Per Siswa Lengkap' },
                  { id: 'matrik', label: 'Matrik Respon' },
                ] as const
              ).map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setViewMode(v.id)}
                  className={`tab-capsule px-3.5 py-1.5 text-xs font-bold ${
                    viewMode === v.id
                      ? 'bg-[#059669] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(15,23,42,0.22)]'
                      : 'bg-white text-[#334155] border-[#CBD5E1] shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:bg-slate-50'
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>

          {filteredEvaluasi.length === 0 ? (
            <div className="surface-card rounded-2xl p-10 text-center text-sm text-slate-600">
              Belum ada data hasil evaluasi untuk filter yang dipilih.
            </div>
          ) : viewMode === 'seluruh' ? (
            <div className="surface-card rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">Waktu</th>
                      <th className="py-3 px-4">Absen · Nama</th>
                      <th className="py-3 px-4">Jenis · Mapel · Paket</th>
                      <th className="py-3 px-4 text-right">Tab</th>
                      <th className="py-3 px-4 text-right">Skor</th>
                      <th className="py-3 px-4 text-right no-print">Koreksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredEvaluasi.map((row) => {
                      const details = parseDetailJawaban(row.Detail_Jawaban);
                      const hasEssay = details.some((d) => isNonPgTipe(d.tipe));
                      const tuntas = Number(row.Skor) >= kktp;
                      return (
                        <tr key={row.ID_Hasil} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                            {formatWaktuIndo(row.Waktu)}
                          </td>
                          <td className="py-3 px-4 font-medium text-slate-900">
                            <span className="font-mono text-slate-500 mr-1.5">#{row.No_Absen}</span>
                            {row.Nama_Siswa}
                          </td>
                          <td className="py-3 px-4 text-slate-700">
                            {row.Jenis_Tes} · {getMapelLabel(row.Mapel)} · {row.Paket_Soal}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-600">
                            {row.Pelanggaran_Tab}/3
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono font-bold tabular-nums ${
                              tuntas ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {row.Skor}
                          </td>
                          <td className="py-3 px-4 text-right no-print">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEssayGrading(row)}
                                className="btn-depth px-3.5 py-1.5 text-xs font-bold text-slate-800 bg-white border border-slate-300 rounded-xl hover:bg-slate-50"
                              >
                                {hasEssay ? 'Koreksi Uraian' : 'Detail Jawaban'}
                              </button>
                              <button
                                type="button"
                                disabled={savingAction}
                                onClick={() => handleDeleteEvaluasi(row)}
                                title="Hapus hasil evaluasi"
                                className="p-2 rounded-xl text-slate-500 hover:text-rose-700 hover:bg-rose-50 border border-transparent hover:border-rose-200 ui-smooth disabled:opacity-50"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : viewMode === 'per_siswa' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-4 surface-card rounded-2xl p-4 space-y-1.5">
                <p className="text-xs font-bold text-slate-600 px-2 pb-2">
                  Pilih Siswa ({studentList.length})
                </p>
                {studentList.map((st) => {
                  const active = activeStudent?.key === st.key;
                  return (
                    <button
                      key={st.key}
                      type="button"
                      onClick={() => setSelectedStudentKey(st.key)}
                      className={`ui-smooth w-full text-left px-3 py-2.5 rounded-xl text-sm flex items-center justify-between ${
                        active
                          ? 'bg-indigo-700 text-white shadow-[0_6px_14px_-3px_rgba(67,56,202,0.4)]'
                          : 'hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                      <span className="truncate font-semibold">
                        <span className="font-mono opacity-75 mr-1.5">#{st.absen}</span>
                        {st.nama}
                      </span>
                      <span className="text-xs font-mono tabular-nums opacity-80">
                        {st.rows.length}x
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="lg:col-span-8 surface-card rounded-2xl p-6">
                {activeStudent && (
                  <div>
                    <h3 className="text-lg font-bold text-slate-900 mb-4">
                      Riwayat Lengkap: {activeStudent.nama} (Absen {activeStudent.absen})
                    </h3>
                    <div className="divide-y divide-slate-100">
                      {activeStudent.rows.map((r) => (
                        <div key={r.ID_Hasil} className="py-3.5 flex items-center justify-between gap-4">
                          <div>
                            <p className="text-xs text-slate-500 tabular-nums">
                              {formatWaktuIndo(r.Waktu)} · {r.Semester}
                            </p>
                            <p className="text-sm font-semibold text-slate-900">
                              {r.Jenis_Tes} · {getMapelLabel(r.Mapel)} ({r.Paket_Soal})
                            </p>
                          </div>
                          <div className="flex items-center gap-3">
                            <div className="text-right">
                              <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
                                {r.Skor}
                              </p>
                              <p className="text-xs text-slate-500">
                                {Number(r.Skor) >= kktp ? 'Tuntas' : 'Perlu Bimbingan'}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={savingAction}
                              onClick={() => handleDeleteEvaluasi(r)}
                              title="Hapus hasil evaluasi"
                              className="p-2 rounded-xl text-slate-500 hover:text-rose-700 hover:bg-rose-50 border border-transparent hover:border-rose-200 ui-smooth disabled:opacity-50 no-print"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Matrik Respon */
            <div className="surface-card rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">Absen · Nama Siswa</th>
                      <th className="py-3 px-4">Mapel · Paket</th>
                      <th className="py-3 px-4">Matrik Butir Soal (B = Benar, S = Salah, U = Uraian)</th>
                      <th className="py-3 px-4 text-right">Skor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredEvaluasi.map((row) => {
                      const details = parseDetailJawaban(row.Detail_Jawaban);
                      return (
                        <tr key={row.ID_Hasil}>
                          <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                            #{row.No_Absen} {row.Nama_Siswa}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                            {row.Jenis_Tes} · {getMapelLabel(row.Mapel)}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex flex-wrap gap-1">
                              {details.length === 0 ? (
                                <span className="text-xs text-slate-400">Tidak ada detail</span>
                              ) : (
                                details.map((d, idx) => (
                                  <span
                                    key={`${row.ID_Hasil}-${idx}`}
                                    title={`${d.pertanyaan}\nJawaban: ${d.jawabanSiswa || '-'}`}
                                    className={`w-6 h-6 rounded text-[11px] font-mono font-bold flex items-center justify-center ${
                                      d.benar === true
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : d.benar === false
                                        ? 'bg-rose-100 text-rose-800'
                                        : 'bg-amber-100 text-amber-800'
                                    }`}
                                  >
                                    {d.benar === true ? 'B' : d.benar === false ? 'S' : 'U'}
                                  </span>
                                ))
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold tabular-nums">
                            {row.Skor}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Rekap Raport Semester 1 & Semester 2 */
        <div className="surface-card rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Rekap Raport {section === 'raport1' ? 'Semester 1' : 'Semester 2'}
              </h2>
              <p className="text-xs text-slate-500">
                KKTP Kelas 5: {kktp} · Menampilkan nilai per mata pelajaran dan rata-rata semester.
              </p>
            </div>
            <span className="text-xs font-medium text-slate-600 tabular-nums">
              {currentRaportRows.length} siswa tercatat
            </span>
          </div>

          {currentRaportRows.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-600">
              Belum ada data raport pada {section === 'raport1' ? 'Semester 1' : 'Semester 2'}. Klik{' '}
              <strong>Hitung Ulang Raport</strong> untuk merekap nilai terbaru dari server.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Absen</th>
                    <th className="py-3 px-4">Nama Siswa</th>
                    {mapelList.map((m) => (
                      <th key={m} className="py-3 px-3 text-right whitespace-nowrap">
                        {getMapelLabel(m)}
                      </th>
                    ))}
                    <th className="py-3 px-4 text-right">Rata-Rata</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {currentRaportRows.map((row, idx) => {
                    const values = mapelList.map((m) => row[m]);
                    const numeric = values
                      .map((v) => (v !== '' && v !== null && v !== undefined ? Number(v) : NaN))
                      .filter((n) => !Number.isNaN(n));
                    const rata =
                      row.Rata_Rata !== undefined && row.Rata_Rata !== null && String(row.Rata_Rata).trim() !== ''
                        ? Number(row.Rata_Rata).toFixed(1)
                        : numeric.length > 0
                        ? (numeric.reduce((a, b) => a + b, 0) / numeric.length).toFixed(1)
                        : '-';
                    return (
                      <tr key={`${row.No_Absen}-${idx}`} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                          {row.No_Absen}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                          {row.Nama_Siswa}
                        </td>
                        {mapelList.map((m) => {
                          const val = row[m];
                          const num = val !== '' && val !== undefined && val !== null ? Number(val) : null;
                          return (
                            <td
                              key={m}
                              className={`py-3 px-3 text-right font-mono tabular-nums ${
                                num !== null && num < kktp ? 'text-amber-700 font-semibold' : 'text-slate-700'
                              }`}
                            >
                              {num !== null && !Number.isNaN(num) ? num : '-'}
                            </td>
                          );
                        })}
                        <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-slate-900">
                          {rata}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Arsip Dokumen Hasil Evaluasi & Raport (Google Drive) */}
      <div className="surface-card rounded-2xl p-5 sm:p-6 space-y-5 no-print">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Arsip Dokumen Hasil Evaluasi &amp; Raport (Google Drive)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Unggah rekap nilai atau berkas raport (PDF/Word/Excel) ke folder Google Drive 02_Administrasi_Guru untuk pratinjau langsung.
            </p>
          </div>
          <span className="text-xs font-semibold text-slate-600 tabular-nums">
            {nilaiArchives.length} berkas tersimpan
          </span>
        </div>

        <form onSubmit={handleUploadArsipNilai} className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tahun Pelajaran</label>
            <select
              value={arsipTahun}
              onChange={(e) => setArsipTahun(e.target.value)}
              className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl"
            >
              {TAHUN_PELAJARAN_PRESETS.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Semester</label>
            <select
              value={arsipSemester}
              onChange={(e) => setArsipSemester(e.target.value as 'Semester 1' | 'Semester 2')}
              className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl"
            >
              <option value="Semester 1">Semester 1</option>
              <option value="Semester 2">Semester 2</option>
            </select>
          </div>
          <div className="lg:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Judul Arsip</label>
            <input
              type="text"
              value={arsipJudul}
              onChange={(e) => setArsipJudul(e.target.value)}
              placeholder="Contoh: Rekap Raport Semester 1"
              className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
          <div className="lg:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Berkas (≤15 MB)</label>
            <label className="flex items-center gap-2 px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-dashed border-slate-300 hover:border-blue-400 rounded-xl cursor-pointer truncate">
              <Upload className="w-4 h-4 text-blue-600 shrink-0" />
              <span className="truncate text-slate-700">
                {arsipFile ? arsipFile.name : 'Pilih PDF / Word / Excel'}
              </span>
              <input
                type="file"
                accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png"
                onChange={handleArsipFileSelect}
                className="sr-only"
              />
            </label>
          </div>
          <div className="lg:col-span-2">
            <button
              type="submit"
              disabled={savingAction}
              className="btn-depth w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-xl disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              <span>{savingAction ? 'Mengunggah...' : 'Unggah'}</span>
            </button>
          </div>
          <div className="lg:col-span-12">
            <input
              type="text"
              value={arsipCatatan}
              onChange={(e) => setArsipCatatan(e.target.value)}
              placeholder="Catatan arsip (opsional)..."
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
        </form>

        {nilaiArchives.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
            <Folder className="w-7 h-7 text-slate-300 mx-auto mb-1.5" />
            Belum ada arsip dokumen hasil evaluasi atau raport yang diunggah.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {nilaiArchives.map((doc) => {
              const docTitle = doc.Judul_Dokumen || doc.Judul;
              const docNote = doc.Catatan || doc.Keterangan;
              const docUrl = doc.Link_Drive || doc.File_URL;
              return (
                <div key={doc.ID_Admin} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-blue-700 tabular-nums">
                      {doc.Tahun_Pelajaran} · {doc.Semester}
                      {doc.Waktu ? ` · ${formatWaktuIndo(doc.Waktu)}` : ''}
                    </p>
                    <p className="text-sm font-bold text-slate-900">{docTitle}</p>
                    {docNote && <p className="text-xs text-slate-500">{docNote}</p>}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {docUrl && (
                      <>
                        <button
                          type="button"
                          onClick={() => setPreviewArsipDoc(doc)}
                          className="btn-depth inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-xl"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Preview</span>
                        </button>
                        <a
                          href={toDriveFileOpenUrl(docUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-depth inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-xl"
                        >
                          <span>Buka</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </>
                    )}
                    <button
                      type="button"
                      disabled={savingAction}
                      onClick={() => handleDeleteArsip(doc)}
                      title="Hapus arsip"
                      className="p-2 rounded-xl text-slate-500 hover:text-rose-700 hover:bg-rose-50 border border-transparent hover:border-rose-200 ui-smooth"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal Koreksi Uraian / Detail Jawaban */}
      {gradingRow && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs no-print"
          onClick={() => setGradingRow(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-enter bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-500">
                  {gradingRow.Jenis_Tes} · {getMapelLabel(gradingRow.Mapel)} · {gradingRow.Paket_Soal}
                </p>
                <h3 className="text-lg font-bold text-slate-900">
                  {gradingRow.Nama_Siswa} (Absen {gradingRow.No_Absen})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setGradingRow(null)}
                className="p-2 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              {parseDetailJawaban(gradingRow.Detail_Jawaban).map((d, idx) => (
                <div key={`${d.idSoal}-${idx}`} className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                  <p className="text-xs font-semibold text-slate-500">
                    Butir {idx + 1} · {d.tipe} · Bobot {d.bobot || 1}
                  </p>
                  <p className="text-sm font-medium text-slate-900">{d.pertanyaan}</p>
                  <p className="text-sm text-slate-700">
                    <span className="font-semibold">Jawaban Siswa:</span> {d.jawabanSiswa || '(Kosong)'}
                  </p>
                  {d.kunciJawaban && (
                    <p className="text-xs text-slate-500">Kunci: {d.kunciJawaban}</p>
                  )}
                  {isNonPgTipe(d.tipe) && (
                    <div className="pt-2 flex items-center gap-3">
                      <label className="text-xs font-semibold text-slate-700">
                        Skor Butir (0–{d.bobot || 1}):
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={d.bobot || 1}
                        step="0.5"
                        value={essayScores[d.idSoal] ?? 0}
                        onChange={(e) =>
                          setEssayScores((prev) => ({
                            ...prev,
                            [d.idSoal]: Number(e.target.value),
                          }))
                        }
                        className="w-24 px-2.5 py-1 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setGradingRow(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                Tutup
              </button>
              <button
                type="button"
                disabled={savingAction}
                onClick={handleSaveEssayGrade}
                className="px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-50"
              >
                {savingAction ? 'Menyimpan...' : 'Simpan Nilai Akhir'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Pratinjau KOP & Pengesahan */}
      {showKopPreview && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs no-print"
          onClick={() => setShowKopPreview(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-enter bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Pratinjau KOP &amp; Blok Pengesahan Laporan
              </h3>
              <button
                type="button"
                onClick={() => setShowKopPreview(false)}
                className="p-2 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-8 overflow-y-auto space-y-6 text-slate-900">
              {/* KOP tetap utuh (gambar JPG/PNG apa adanya) */}
              <div className="border-b-4 border-double border-slate-900 pb-3">
                <img
                  src="/assets/aistudio/KOP_Surat_16b28f26.png"
                  alt="KOP Surat Resmi SD Negeri 1 Dauh Waru"
                  className="w-full max-w-2xl mx-auto object-contain"
                />
              </div>

              {/* Seluruh bagian di bawah KOP memakai Century Gothic */}
              <div className="font-century-gothic space-y-6">
                <div className="text-center">
                  <p className="text-base font-bold underline uppercase">{getExportTableData().title}</p>
                  <p className="text-xs text-slate-600 mt-1">{getExportTableData().subtitle}</p>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 text-center">
                  Tabel berisi {getExportTableData().rows.length} baris data akan dicetak penuh pada
                  berkas .doc / PDF.
                </div>

                <div className="grid grid-cols-2 gap-8 pt-6 text-center text-sm">
                  <div>
                    <p>Mengetahui,</p>
                    <p>Kepala SD Negeri 1 Dauh Waru</p>
                    <div className="h-16" />
                    <p className="font-bold underline">
                      {pengaturan.NAMA_KEPSEK || '(Belum diisi di Pengaturan)'}
                    </p>
                    <p className="text-xs">NIP. {pengaturan.NIP_KEPSEK || '-'}</p>
                  </div>
                  <div>
                    <p>
                      Dauh Waru,{' '}
                      {new Date().toLocaleDateString('id-ID', {
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                      })}
                    </p>
                    <p>Wali Kelas 5</p>
                    <div className="h-16" />
                    <p className="font-bold underline">
                      {pengaturan.NAMA_GURU || '(Belum diisi di Pengaturan)'}
                    </p>
                    <p className="text-xs">NIP. {pengaturan.NIP_GURU || '-'}</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="font-century-gothic px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={handleDownloadDoc}
                className="btn-depth inline-flex items-center gap-1.5 px-4 py-2 text-sm font-bold text-white bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-xl"
              >
                <FileText className="w-4 h-4" />
                <span>Unduh Detail (.doc)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Preview Arsip Evaluasi & Raport Drive */}
      {previewArsipDoc && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs no-print"
          onClick={() => setPreviewArsipDoc(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-enter bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-4xl w-full h-[85vh] flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-blue-700">
                  {previewArsipDoc.Tahun_Pelajaran} · {previewArsipDoc.Semester}
                </p>
                <h3 className="text-base font-bold text-slate-900 truncate">
                  {previewArsipDoc.Judul_Dokumen || previewArsipDoc.Judul}
                </h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {(previewArsipDoc.Link_Drive || previewArsipDoc.File_URL) && (
                  <a
                    href={toDriveFileOpenUrl(previewArsipDoc.Link_Drive || previewArsipDoc.File_URL)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-depth inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-xl"
                  >
                    <span>Buka di Drive</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewArsipDoc(null)}
                  className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 bg-slate-100 p-2 sm:p-4">
              <iframe
                src={toDrivePreviewUrl(previewArsipDoc.Link_Drive || previewArsipDoc.File_URL)}
                title={previewArsipDoc.Judul_Dokumen || previewArsipDoc.Judul}
                className="w-full h-full rounded-xl border border-slate-200 bg-white"
                allow="autoplay"
              />
            </div>
          </div>
        </div>
      )}

      {/* Print-only Signature Block */}
      <div className="hidden print-only mt-10 grid grid-cols-2 gap-8 text-center font-century-gothic text-sm">
        <div>
          <p>Mengetahui,</p>
          <p>Kepala SD NEGERI 1 DAUH WARU</p>
          <div className="h-16" />
          <p className="font-bold underline">{pengaturan.NAMA_KEPSEK || '........................................'}</p>
          <p className="text-xs">NIP. {pengaturan.NIP_KEPSEK || '-'}</p>
        </div>
        <div>
          <p>
            Dauh Waru,{' '}
            {new Date().toLocaleDateString('id-ID', {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
          </p>
          <p>Wali Kelas 5</p>
          <div className="h-16" />
          <p className="font-bold underline">{pengaturan.NAMA_GURU || '........................................'}</p>
          <p className="text-xs">NIP. {pengaturan.NIP_GURU || '-'}</p>
        </div>
      </div>
    </div>
  );
};
