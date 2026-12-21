import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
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
import { DEFAULT_MAPEL_LIST, TAHUN_PELAJARAN_PRESETS, getMapelLabel, isAgamaOrBahasaBaliMapel } from '../../constants';
import {
  buildRaportRowsFromEvaluasi,
  clearDeletedCategory,
  deduplicateLogEvaluasi,
  extractGoogleDriveId,
  fileToBase64,
  filterRaportRowsByDeleted,
  formatWaktuIndo,
  gasPost,
  getActiveGuruPin,
  getAdminDocSyncKeys,
  getEvaluasiCompositeKey,
  getEvaluasiSyncKeys,
  isNonPgTipe,
  markItemsDeleted,
  normalizeJenisTes,
  normalizeMapelCode,
  normalizePaketSoal,
  normalizeSemester,
  parseDetailJawaban,
  recordPendingSavedEvaluasi,
  toDriveFileOpenUrl,
  toDrivePreviewUrl,
} from '../../services/gasApi';
import {
  AdministrasiDocItem,
  DetailJawabanItem,
  LogEvaluasiItem,
  PengaturanData,
  RaportRow,
  SoalItem,
} from '../../types';
import {
  buildDocHtmlDocument,
  buildRaportDetailDocHtml,
  downloadBlob,
  exportToCsv,
  exportToJson,
  fetchKopImageDataUri,
} from './GuruExportHelpers';
import {
  AnalisisSemesterFilter,
  GuruAnalisisEvaluasiPanel,
  exportDynamicAnalisisExcel,
  exportRaportToExcel,
} from './GuruAnalisisEvaluasiPanel';

import {
  formatReadableStudentAnswer,
  getSoalTipeShortLabel,
  isManualReviewSoalTipe,
} from '../../utils/soalTypes';

function isItemManualEditable(d: DetailJawabanItem): boolean {
  return isManualReviewSoalTipe(d.tipe) || isNonPgTipe(d.tipe) || d.benar === null || d.benar === undefined;
}

function getAutoGradedItemScore(d: DetailJawabanItem, bobot: number): number {
  if (d.skorItem !== undefined && d.skorItem !== null && Number.isFinite(Number(d.skorItem))) {
    return Math.min(bobot, Math.max(0, Number(d.skorItem)));
  }
  return d.benar ? bobot : 0;
}

function isRowPendingEssay(row: LogEvaluasiItem): boolean {
  const statusStr = String(row.Status_Koreksi || '').trim().toLowerCase();
  if (statusStr.includes('sudah dikoreksi')) return false;
  const details = parseDetailJawaban(row.Detail_Jawaban);
  if (details.length === 0) return statusStr.includes('menunggu');
  return details.some(
    (d) =>
      d.benar === null ||
      d.benar === undefined ||
      (isManualReviewSoalTipe(d.tipe) && statusStr.includes('menunggu'))
  );
}

function getDetailItemKey(d: DetailJawabanItem, idx: number): string {
  return `${d.idSoal || 'q'}::${idx}`;
}

interface GuruRekapRaportTabProps {
  logEvaluasi: LogEvaluasiItem[];
  soal?: SoalItem[];
  siswa?: Array<Record<string, unknown>>;
  raportSem1: RaportRow[];
  raportSem2: RaportRow[];
  administrasi?: AdministrasiDocItem[];
  pengaturan: PengaturanData;
  daftarMapel: string[];
  isGuruMapel?: boolean;
  onAdministrasiChange?: (
    updater: AdministrasiDocItem[] | ((prev: AdministrasiDocItem[]) => AdministrasiDocItem[])
  ) => void;
  onLogEvaluasiChange?: (
    updater: LogEvaluasiItem[] | ((prev: LogEvaluasiItem[]) => LogEvaluasiItem[])
  ) => void;
  onRefreshData: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', title: string, description?: string) => void;
  initialSection?: 'evaluasi' | 'analisis' | 'raport1' | 'raport2';
}

export const GuruRekapRaportTab: React.FC<GuruRekapRaportTabProps> = ({
  logEvaluasi,
  soal = [],
  siswa = [],
  raportSem1,
  raportSem2,
  administrasi = [],
  pengaturan,
  daftarMapel,
  isGuruMapel = false,
  onAdministrasiChange,
  onLogEvaluasiChange,
  onRefreshData,
  onNotify,
  initialSection = 'evaluasi',
}) => {
  const mapelList = daftarMapel.length > 0 ? daftarMapel : DEFAULT_MAPEL_LIST;
  const kktp = Number(pengaturan.KKTP || 75);

  // Main section toggle: Rekap Ulangan vs Analisis & Grafik vs Raport Sem 1 vs Raport Sem 2
  const [section, setSection] = useState<'evaluasi' | 'analisis' | 'raport1' | 'raport2'>(initialSection);
  const prevSectionRef = useRef<string | null>(null);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    const isRaport = section === 'raport1' || section === 'raport2';
    const wasRaport =
      prevSectionRef.current === 'raport1' || prevSectionRef.current === 'raport2';
    prevSectionRef.current = section;
    if (isRaport && !wasRaport) {
      void onRefreshData();
    }
  }, [section, onRefreshData]);

  // Rekap Evaluasi Filters & View Modes
  const [filterSemesterAnalisis, setFilterSemesterAnalisis] = useState<AnalisisSemesterFilter>('Semua');
  const [filterJenis, setFilterJenis] = useState<'SEMUA' | 'UH' | 'STS' | 'SAS' | 'SAT'>('SEMUA');
  const [filterMapel, setFilterMapel] = useState<string>('Semua');
  const [filterPaketAnalisis, setFilterPaketAnalisis] = useState<string>('Semua');
  const [filterPendingEssay, setFilterPendingEssay] = useState(false);
  const [viewMode, setViewMode] = useState<'seluruh' | 'per_siswa' | 'matrik'>('seluruh');
  const [selectedStudentKey, setSelectedStudentKey] = useState<string>('');
  const [filterRaportStatus, setFilterRaportStatus] = useState<'semua' | 'tuntas' | 'bimbingan'>('semua');

  // Essay / Uraian grading modal
  const [gradingRow, setGradingRow] = useState<LogEvaluasiItem | null>(null);
  const [essayScores, setEssayScores] = useState<Record<string, number>>({});
  const [gradingCatatanGuru, setGradingCatatanGuru] = useState('');
  const [savingAction, setSavingAction] = useState(false);

  // KOP Preview modal
  const [showKopPreview, setShowKopPreview] = useState(false);

  // Arsip Evaluasi & Raport (Google Drive)
  const [arsipTahun, setArsipTahun] = useState<string>(TAHUN_PELAJARAN_PRESETS[0]);
  const [arsipSemester, setArsipSemester] = useState<'Semester 1' | 'Semester 2'>(
    initialSection === 'raport2' ? 'Semester 2' : 'Semester 1'
  );
  const [arsipMapel, setArsipMapel] = useState<string>(isGuruMapel ? mapelList[0] || 'Agama' : 'Umum');
  const [arsipJudul, setArsipJudul] = useState('');
  const [arsipCatatan, setArsipCatatan] = useState('');
  const [arsipFile, setArsipFile] = useState<File | null>(null);
  const [previewArsipDoc, setPreviewArsipDoc] = useState<AdministrasiDocItem | null>(null);

  useEffect(() => {
    if (section === 'raport1') setArsipSemester('Semester 1');
    if (section === 'raport2') setArsipSemester('Semester 2');
  }, [section]);

  useEffect(() => {
    if (
      filterMapel !== 'Semua' &&
      !mapelList.some((m) => normalizeMapelCode(m) === normalizeMapelCode(filterMapel))
    ) {
      setFilterMapel('Semua');
    }
  }, [mapelList, filterMapel]);

  useEffect(() => {
    if (isGuruMapel && !mapelList.includes(arsipMapel)) {
      setArsipMapel(mapelList[0] || 'Agama');
    }
  }, [isGuruMapel, mapelList, arsipMapel]);

  const nilaiArchives = useMemo(() => {
    return administrasi.filter((doc) => {
      const isNilai =
        doc.Kategori === 'Daftar_Nilai' ||
        /nilai|raport|evaluasi|ulangan/i.test(`${doc.Judul_Dokumen || doc.Judul} ${doc.Kategori}`);
      if (!isNilai) return false;
      if (isGuruMapel) {
        const docMapel = String(doc.Mapel ?? doc.mapel ?? '');
        return (
          isAgamaOrBahasaBaliMapel(docMapel) ||
          isAgamaOrBahasaBaliMapel(`${doc.Judul_Dokumen || doc.Judul} ${doc.Catatan || doc.Keterangan || ''}`)
        );
      }
      return true;
    });
  }, [administrasi, isGuruMapel]);

  const availableAnalisisPakets = useMemo(() => {
    const set = new Set<string>();
    const matchesFilters = (rawMapel: unknown, rawSem: unknown, rawJenis: unknown) => {
      if (filterMapel !== 'Semua' && normalizeMapelCode(String(rawMapel || '')) !== normalizeMapelCode(filterMapel)) {
        return false;
      }
      if (filterSemesterAnalisis !== 'Semua' && normalizeSemester(String(rawSem || '')) !== filterSemesterAnalisis) {
        return false;
      }
      if (filterJenis !== 'SEMUA') {
        const j = normalizeJenisTes(String(rawJenis || '')).toUpperCase();
        if (!j.includes(filterJenis)) return false;
      }
      return true;
    };

    soal.forEach((s) => {
      if (!matchesFilters(s.Mapel, s.Semester, s.Jenis_Tes)) return;
      const p = normalizePaketSoal(s.Paket_Soal);
      if (p) set.add(p);
    });

    deduplicateLogEvaluasi(logEvaluasi).forEach((r) => {
      if (!matchesFilters(r.Mapel, r.Semester, r.Jenis_Tes)) return;
      const p = normalizePaketSoal(r.Paket_Soal);
      if (p) set.add(p);
    });

    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
  }, [soal, logEvaluasi, filterMapel, filterSemesterAnalisis, filterJenis]);

  useEffect(() => {
    if (filterPaketAnalisis !== 'Semua' && !availableAnalisisPakets.includes(filterPaketAnalisis)) {
      setFilterPaketAnalisis('Semua');
    }
  }, [availableAnalisisPakets, filterPaketAnalisis]);

  const baseFilteredEvaluasi = useMemo(() => {
    return deduplicateLogEvaluasi(logEvaluasi)
      .slice()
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

  const pendingEssayCount = useMemo(
    () => baseFilteredEvaluasi.filter(isRowPendingEssay).length,
    [baseFilteredEvaluasi]
  );

  const filteredEvaluasi = useMemo(() => {
    if (!filterPendingEssay) return baseFilteredEvaluasi;
    return baseFilteredEvaluasi.filter(isRowPendingEssay);
  }, [baseFilteredEvaluasi, filterPendingEssay]);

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
      clearDeletedCategory('raportSem1');
      clearDeletedCategory('raportSem2');
      try {
        await gasPost('rekapRaport', {});
      } catch {
        // Tetap lanjut menyegarkan agar rekap dihitung dari evaluasi resmi terbaru
      }
      await onRefreshData();
      onNotify(
        'success',
        'Raport Semester 1 & 2 dihitung ulang',
        'Nilai evaluasi (UH, STS, SAS, SAT) terbaru telah direkap ulang dan disinkronkan.'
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
    details.forEach((d, idx) => {
      const bobot = Number(d.bobot || 1);
      initial[getDetailItemKey(d, idx)] = isItemManualEditable(d)
        ? d.skorItem !== undefined && d.skorItem !== null && Number.isFinite(Number(d.skorItem))
          ? Number(d.skorItem)
          : 0
        : getAutoGradedItemScore(d, bobot);
    });
    setEssayScores(initial);
    setGradingCatatanGuru(String(row.Catatan_Guru || ''));
    setGradingRow(row);
  };

  const gradingLiveSummary = useMemo(() => {
    if (!gradingRow) return null;
    const details = parseDetailJawaban(gradingRow.Detail_Jawaban);
    let pgCount = 0;
    let pgMax = 0;
    let pgEarned = 0;
    let essayCount = 0;
    let essayMax = 0;
    let essayEarned = 0;

    details.forEach((d, idx) => {
      const bobot = Number(d.bobot || 1);
      if (isItemManualEditable(d)) {
        essayCount += 1;
        essayMax += bobot;
        const raw = Number(essayScores[getDetailItemKey(d, idx)] ?? d.skorItem ?? 0);
        const clamped = Math.min(bobot, Math.max(0, Number.isFinite(raw) ? raw : 0));
        essayEarned += clamped;
      } else {
        pgCount += 1;
        pgMax += bobot;
        pgEarned += getAutoGradedItemScore(d, bobot);
      }
    });

    pgEarned = Math.round(pgEarned * 100) / 100;
    essayEarned = Math.round(essayEarned * 100) / 100;
    const totalMax = pgMax + essayMax;
    const totalEarned = pgEarned + essayEarned;
    const finalScore =
      totalMax > 0 ? Math.round((totalEarned / totalMax) * 100) : Number(gradingRow.Skor || 0);

    return {
      details,
      pgCount,
      pgMax,
      pgEarned,
      essayCount,
      essayMax,
      essayEarned,
      finalScore,
    };
  }, [gradingRow, essayScores]);

  const handleSaveEssayGrade = async () => {
    if (!gradingRow) return;
    setSavingAction(true);
    try {
      const details = parseDetailJawaban(gradingRow.Detail_Jawaban);
      let totalBobot = 0;
      let earned = 0;
      const updatedDetails: DetailJawabanItem[] = details.map((d, idx) => {
        const bobot = Number(d.bobot || 1);
        totalBobot += bobot;
        const manual = isItemManualEditable(d);
        const key = getDetailItemKey(d, idx);
        const rawVal = Number(essayScores[key] ?? d.skorItem ?? 0);
        const skorItem = manual
          ? Math.min(bobot, Math.max(0, Number.isFinite(rawVal) ? rawVal : 0))
          : getAutoGradedItemScore(d, bobot);
        earned += skorItem;
        return {
          ...d,
          skorItem,
          benar: manual ? skorItem >= bobot * 0.5 : d.benar,
        };
      });
      const finalScore = totalBobot > 0 ? Math.round((earned / totalBobot) * 100) : gradingRow.Skor;
      const catatan = gradingCatatanGuru.trim();
      const serializedDetail = JSON.stringify(updatedDetails);

      const targetSemester = normalizeSemester(gradingRow.Semester || 'Semester 1');
      const targetMapel = normalizeMapelCode(gradingRow.Mapel || '');
      const activePin = getActiveGuruPin();
      const gradePayload = {
        ID_Hasil: gradingRow.ID_Hasil,
        id: gradingRow.ID_Hasil,
        Waktu: gradingRow.Waktu || '',
        Nama_Siswa: gradingRow.Nama_Siswa || '',
        No_Absen: gradingRow.No_Absen || '',
        Semester: targetSemester,
        semester: targetSemester,
        Jenis_Tes: gradingRow.Jenis_Tes || '',
        Mapel: targetMapel,
        mapel: targetMapel,
        Paket_Soal: gradingRow.Paket_Soal || '',
        Skor: finalScore,
        Detail_Jawaban: serializedDetail,
        Status_Koreksi: 'Sudah Dikoreksi',
        Catatan_Guru: catatan,
        catatan_guru: catatan,
      };

      try {
        await gasPost('gradeEvaluasi', gradePayload);
      } catch (gradeErr) {
        const msg = gradeErr instanceof Error ? gradeErr.message.toLowerCase() : '';
        if (
          msg.includes('tidak dikenali') ||
          msg.includes('unknown') ||
          msg.includes('action')
        ) {
          await gasPost('submitEvaluasi', {
            ...gradingRow,
            ...(activePin ? { pin: activePin } : {}),
            ID_Hasil: gradingRow.ID_Hasil,
            Waktu: gradingRow.Waktu || new Date().toISOString(),
            Semester: targetSemester,
            semester: targetSemester,
            Jenis_Tes: gradingRow.Jenis_Tes || 'UH',
            Mapel: targetMapel,
            mapel: targetMapel,
            Paket_Soal: gradingRow.Paket_Soal || 'Paket 1',
            Nama_Siswa: gradingRow.Nama_Siswa || '',
            No_Absen: gradingRow.No_Absen || '',
            NISN: gradingRow.NISN || '',
            Tanggal_Lahir: gradingRow.Tanggal_Lahir || '',
            Pelanggaran_Tab: Number(gradingRow.Pelanggaran_Tab || 0),
            Skor: finalScore,
            Detail_Jawaban: serializedDetail,
            Status_Koreksi: 'Sudah Dikoreksi',
            Catatan_Guru: catatan,
            catatan_guru: catatan,
          });
        } else {
          throw gradeErr;
        }
      }

      const updatedRow: LogEvaluasiItem = {
        ...gradingRow,
        Skor: finalScore,
        Detail_Jawaban: serializedDetail,
        Status_Koreksi: 'Sudah Dikoreksi',
        Catatan_Guru: catatan,
      };

      recordPendingSavedEvaluasi(updatedRow);
      clearDeletedCategory('raportSem1');
      clearDeletedCategory('raportSem2');

      const targetComp = getEvaluasiCompositeKey(gradingRow);
      onLogEvaluasiChange?.((prev) =>
        deduplicateLogEvaluasi(
          prev.map((item) =>
            item.ID_Hasil === gradingRow.ID_Hasil ||
            (targetComp !== '' && getEvaluasiCompositeKey(item) === targetComp)
              ? updatedRow
              : item
          )
        )
      );

      try {
        await gasPost('rekapRaport', {});
      } catch {
        // Ignore if rekapRaport fails silently
      }

      onNotify('success', 'Hasil koreksi disimpan', `Skor akhir ${gradingRow.Nama_Siswa}: ${finalScore}`);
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
      const selectedMapelCode =
        arsipMapel && arsipMapel !== 'Umum' ? normalizeMapelCode(arsipMapel) : '';
      const isSpecialMapel = Boolean(selectedMapelCode && isAgamaOrBahasaBaliMapel(selectedMapelCode));
      const targetFolder = isSpecialMapel
        ? `05_Mapel_Agama_Bahasa_Bali/${selectedMapelCode}/${arsipSemester}/Daftar_Nilai`
        : '02_Administrasi_Guru';
      const res = await gasPost<Record<string, unknown>>('uploadAdminDoc', {
        Tahun_Pelajaran: arsipTahun,
        Semester: arsipSemester,
        semester: arsipSemester,
        Kategori: 'Daftar_Nilai',
        ...(selectedMapelCode
          ? {
              Mapel: selectedMapelCode,
              mapel: selectedMapelCode,
              mata_pelajaran: selectedMapelCode,
            }
          : {}),
        Judul_Dokumen: arsipJudul.trim(),
        Judul: arsipJudul.trim(),
        Catatan: arsipCatatan.trim(),
        Keterangan: arsipCatatan.trim(),
        Link_Drive: '',
        File_URL: '',
        fileBase64: enc.base64,
        fileName: enc.fileName,
        mimeType: enc.mimeType,
        targetFolder,
        folderPath: `WEB SDN1 DAUHWARU/${targetFolder}`,
      });

      const returnedUrl = String(res.data?.Link_Drive ?? res.data?.File_URL ?? res.data?.url ?? '').trim();
      const createdItem: AdministrasiDocItem = {
        ID_Admin: String(res.data?.ID_Admin ?? `ADM-${Date.now().toString().slice(-5)}`),
        Waktu: new Date().toISOString(),
        Tahun_Pelajaran: arsipTahun,
        Semester: arsipSemester,
        Kategori: 'Daftar_Nilai',
        ...(selectedMapelCode ? { Mapel: selectedMapelCode } : {}),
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
      const docMapel = doc.Mapel || doc.mapel ? normalizeMapelCode(String(doc.Mapel || doc.mapel)) : '';
      const docSemester = doc.Semester || 'Semester 1';
      await gasPost('deleteAdminDoc', {
        id: doc.ID_Admin,
        ID_Admin: doc.ID_Admin,
        kode: doc.ID_Admin,
        Semester: docSemester,
        semester: docSemester,
        ...(docMapel
          ? {
              Mapel: docMapel,
              mapel: docMapel,
            }
          : {}),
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
      const res = await gasPost<{ deleted?: number }>('deleteEvaluasi', {
        id: row.ID_Hasil,
        ID_Hasil: row.ID_Hasil,
        kode: row.ID_Hasil,
        Nama_Siswa: row.Nama_Siswa,
        No_Absen: row.No_Absen,
        NISN: row.NISN || '',
        Mapel: normalizeMapelCode(row.Mapel || ''),
        Jenis_Tes: row.Jenis_Tes,
        Semester: row.Semester,
        Paket_Soal: row.Paket_Soal || '',
        Waktu: row.Waktu,
        Skor: row.Skor,
      });

      if (res.data && typeof res.data.deleted === 'number' && res.data.deleted <= 0) {
        throw new Error(
          'Baris evaluasi tidak ditemukan atau gagal dihapus di Google Sheets (Log_Evaluasi). Pastikan Kode.gs terbaru sudah di-deploy.'
        );
      }

      const targetComp = getEvaluasiCompositeKey(row);
      markItemsDeleted('evaluasi', getEvaluasiSyncKeys(row));
      clearDeletedCategory('raportSem1');
      clearDeletedCategory('raportSem2');
      onLogEvaluasiChange?.((prev) =>
        deduplicateLogEvaluasi(
          prev.filter(
            (e) =>
              e.ID_Hasil !== row.ID_Hasil &&
              (targetComp === '' || getEvaluasiCompositeKey(e) !== targetComp)
          )
        )
      );
      try {
        await gasPost('rekapRaport', {});
      } catch {
        // Ignore if rekapRaport fails silently
      }
      onNotify(
        'success',
        'Hasil evaluasi dihapus',
        `${row.Nama_Siswa} (${row.Jenis_Tes}) telah dihapus dari Google Sheets.`
      );
      await onRefreshData();
    } catch (err) {
      const detail =
        err instanceof Error && err.message
          ? err.message
          : 'Koneksi ke Google Apps Script gagal atau server menolak penghapusan.';
      onNotify(
        'error',
        'Gagal menghapus hasil evaluasi',
        `${detail} Data tidak dihapus agar tetap sinkron dengan Google Sheets.`
      );
    } finally {
      setSavingAction(false);
    }
  };

  const liveRaportSem1 = useMemo(
    () =>
      filterRaportRowsByDeleted(
        'raportSem1',
        buildRaportRowsFromEvaluasi(logEvaluasi, 'Semester 1', mapelList)
      ),
    [logEvaluasi, mapelList, raportSem1]
  );

  const liveRaportSem2 = useMemo(
    () =>
      filterRaportRowsByDeleted(
        'raportSem2',
        buildRaportRowsFromEvaluasi(logEvaluasi, 'Semester 2', mapelList)
      ),
    [logEvaluasi, mapelList, raportSem2]
  );

  const currentRaportRows = section === 'raport1' ? liveRaportSem1 : liveRaportSem2;

  const computeRaportAvg = (row: (typeof currentRaportRows)[number]): number | null => {
    const numeric = mapelList
      .map((m) => {
        const val = row[m];
        return val !== '' && val !== null && val !== undefined ? Number(val) : NaN;
      })
      .filter((n) => !Number.isNaN(n));
    if (numeric.length > 0) {
      return numeric.reduce((a, b) => a + b, 0) / numeric.length;
    }
    if (row.Rata_Rata !== undefined && row.Rata_Rata !== null && String(row.Rata_Rata).trim() !== '') {
      const parsed = Number(row.Rata_Rata);
      return Number.isNaN(parsed) ? null : parsed;
    }
    return null;
  };

  const filteredRaportRows = useMemo(() => {
    if (filterRaportStatus === 'semua') return currentRaportRows;
    return currentRaportRows.filter((row) => {
      const avg = computeRaportAvg(row);
      if (avg === null) return false;
      return filterRaportStatus === 'tuntas' ? avg >= kktp : avg < kktp;
    });
  }, [currentRaportRows, filterRaportStatus, kktp, mapelList]);

  const getExportTableData = (): { title: string; subtitle: string; headers: string[]; rows: Array<Array<string | number>> } => {
    if (section === 'evaluasi' || section === 'analisis') {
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
    const rows = filteredRaportRows.map((row) => {
      const scores = mapelList.map((m) => {
        const val = row[m];
        return val !== undefined && val !== null && val !== '' ? Number(val) : '-';
      });
      const avg = computeRaportAvg(row);
      const rata = avg !== null ? avg.toFixed(1) : '-';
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

  const handleExportExcel = async () => {
    try {
      if (section === 'raport1' || section === 'raport2') {
        const semLabel = section === 'raport1' ? 'Semester 1' : 'Semester 2';
        const count = await exportRaportToExcel(filteredRaportRows, mapelList, semLabel, kktp);
        onNotify(
          'success',
          `File Excel Raport ${semLabel} diunduh`,
          `${count} baris siswa telah diekspor ke format .xlsx.`
        );
        return;
      }
      const res = await exportDynamicAnalisisExcel({
        soal,
        logEvaluasi,
        siswa,
        pengaturan,
        filterSemester: section === 'analisis' ? filterSemesterAnalisis : 'Semua',
        filterMapel,
        filterJenis,
        filterPaket: section === 'analisis' ? filterPaketAnalisis : 'Semua',
      });
      onNotify(
        'success',
        'File Excel Analisis & Nilai (.xlsx) diunduh',
        `${res.studentCount} siswa & ${res.questionCount} butir soal diekspor ke 2 sheet ("${res.sheet1Name}" & "Rekap & Grafik") lengkap dengan warna, freeze panes, dan grafik.`
      );
    } catch (err) {
      onNotify(
        'error',
        'Gagal mengekspor file Excel',
        err instanceof Error ? err.message : undefined
      );
    }
  };

  const handleExportJson = () => {
    const payload =
      section === 'evaluasi' || section === 'analisis' ? filteredEvaluasi : filteredRaportRows;
    exportToJson(payload, `rekap-${section}-${Date.now()}.json`);
  };

  const handleDownloadDoc = async () => {
    const kopImageDataUri = await fetchKopImageDataUri();
    if (section === 'raport1' || section === 'raport2') {
      const semLabel = section === 'raport1' ? 'Semester 1' : 'Semester 2';
      const scopedDocMapelList = isGuruMapel
        ? mapelList.filter((m) => isAgamaOrBahasaBaliMapel(m))
        : mapelList.filter((m) => !/gasing/i.test(String(m || '')));

      const title = isGuruMapel
        ? `Rekapitulasi Nilai Raport ${semLabel} (Agama & Bahasa Bali)`
        : `Rekapitulasi Nilai Raport ${semLabel}`;
      const subtitle = isGuruMapel
        ? `Mode Guru Agama & Bahasa Bali · Kelas 5 · SD Negeri 1 Dauh Waru · KKTP ${kktp}`
        : `Kelas 5 · SD Negeri 1 Dauh Waru · KKTP ${kktp}`;

      const students = filteredRaportRows.map((row) => {
        const subjects = scopedDocMapelList.map((m) => {
          const val = row[m];
          const num =
            val !== '' && val !== null && val !== undefined && !Number.isNaN(Number(val))
              ? Number(val)
              : null;
          return {
            mapelLabel: getMapelLabel(m),
            nilai: num,
          };
        });
        const numericScores = subjects
          .map((s) => s.nilai)
          .filter((n): n is number => n !== null && !Number.isNaN(n));
        const rataRata =
          numericScores.length > 0
            ? numericScores.reduce((a, b) => a + b, 0) / numericScores.length
            : null;
        const nisnVal = String(
          (row as unknown as Record<string, unknown>).NISN ??
            (row as unknown as Record<string, unknown>).nisn ??
            ''
        ).trim();
        return {
          noAbsen: row.No_Absen,
          namaSiswa: row.Nama_Siswa,
          nisn: nisnVal || undefined,
          subjects,
          rataRata,
        };
      });

      const html = buildRaportDetailDocHtml({
        title,
        subtitle,
        semesterLabel: semLabel,
        kktp,
        pengaturan,
        students,
        kopImageDataUri,
        isGuruMapel,
      });
      const roleSuffix = isGuruMapel ? '-agama-bali' : '';
      downloadBlob(
        html,
        `laporan-${section}${roleSuffix}-${Date.now()}.doc`,
        'application/msword;charset=utf-8;'
      );
      return;
    }

    const { title, subtitle, headers, rows } = getExportTableData();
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
                ? isGuruMapel
                  ? 'bg-[#0F766E] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(15,118,110,0.28)]'
                  : 'bg-[#2563EB] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(37,99,235,0.28)]'
                : 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1] shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:bg-[#F8FAFC]'
            }`}
          >
            Rekap Nilai Evaluasi
          </button>
          <button
            type="button"
            onClick={() => setSection('analisis')}
            className={`tab-capsule inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-bold ${
              section === 'analisis'
                ? isGuruMapel
                  ? 'bg-[#0F766E] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(15,118,110,0.28)]'
                  : 'bg-[#2563EB] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(37,99,235,0.28)]'
                : 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1] shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:bg-[#F8FAFC]'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Analisis &amp; Grafik Nilai</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (section === 'evaluasi' || section === 'analisis') setSection('raport1');
            }}
            className={`tab-capsule px-4 py-2 text-xs sm:text-sm font-bold ${
              section === 'raport1' || section === 'raport2'
                ? isGuruMapel
                  ? 'bg-[#0F766E] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(15,118,110,0.28)]'
                  : 'bg-[#2563EB] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(37,99,235,0.28)]'
                : 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1] shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:bg-[#F8FAFC]'
            }`}
          >
            Rekap Raport
          </button>
          <select
            aria-label="Pilih semester raport"
            value={section === 'raport2' ? 'raport2' : 'raport1'}
            onChange={(e) => setSection(e.target.value as 'raport1' | 'raport2')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-bold bg-[#FFFFFF] border border-[#CBD5E1] rounded-xl text-[#334155] shadow-[0_2px_6px_rgba(15,23,42,0.06)] focus:outline-none ${
              isGuruMapel ? 'focus:border-[#0F766E]' : 'focus:border-[#2563EB]'
            }`}
          >
            <option value="raport1">Semester 1</option>
            <option value="raport2">Semester 2</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(section === 'raport1' || section === 'raport2') && (
            <button
              type="button"
              disabled={savingAction}
              onClick={handleHitungUlangRaport}
              className={`btn-depth inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white border border-transparent rounded-xl disabled:opacity-50 ${
                isGuruMapel
                  ? 'bg-[#0F766E] hover:bg-[#115E59]'
                  : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
              }`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${savingAction ? 'animate-spin' : ''}`} />
              <span>Hitung Ulang Raport</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleExportExcel}
            className="btn-depth inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold border border-[#CBD5E1] bg-[#FFFFFF] text-[#0F172A] hover:bg-[#F8FAFC] rounded-xl"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#047857]" />
            <span>Excel (.xlsx)</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="btn-depth inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#0F172A] bg-[#FFFFFF] border border-[#CBD5E1] hover:bg-[#F8FAFC] rounded-xl"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#047857]" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="btn-depth inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#0F172A] bg-[#FFFFFF] border border-[#CBD5E1] hover:bg-[#F8FAFC] rounded-xl"
          >
            <Download className="w-3.5 h-3.5 text-[#2563EB]" />
            <span>JSON</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="btn-depth inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#0F172A] bg-[#FFFFFF] border border-[#CBD5E1] hover:bg-[#F8FAFC] rounded-xl"
          >
            <Printer className="w-3.5 h-3.5 text-[#334155]" />
            <span>Cetak / PDF</span>
          </button>
          <button
            type="button"
            onClick={() => setShowKopPreview(true)}
            className="btn-depth inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#0F172A] bg-[#FFFFFF] border border-[#CBD5E1] hover:bg-[#F8FAFC] rounded-xl"
          >
            <Eye className="w-3.5 h-3.5 text-[#334155]" />
            <span>Pratinjau KOP</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadDoc}
            className="btn-depth inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-[#0F172A] bg-[#FFFFFF] border border-[#CBD5E1] hover:bg-[#F8FAFC] rounded-xl"
          >
            <FileText className="w-3.5 h-3.5 text-[#334155]" />
            <span>Unduh Detail (.doc)</span>
          </button>
        </div>
      </div>

      {section === 'evaluasi' ? (
        <div key="sec-evaluasi" className="space-y-5 animate-view-enter">
          {/* Filters */}
          <div className="surface-card rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 no-print">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter jenis evaluasi"
                value={filterJenis}
                onChange={(e) => setFilterJenis(e.target.value as 'SEMUA' | 'UH' | 'STS' | 'SAS' | 'SAT')}
                className="px-3.5 py-1.5 text-xs sm:text-sm font-semibold bg-white border border-[#CBD5E1] rounded-xl text-[#334155] shadow-[0_2px_6px_rgba(15,23,42,0.06)] focus:outline-none focus:border-[#2563EB]"
              >
                {(['SEMUA', 'UH', 'STS', 'SAS', 'SAT'] as const).map((j) => (
                  <option key={j} value={j}>
                    {j}
                  </option>
                ))}
              </select>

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

              <button
                type="button"
                onClick={() => setFilterPendingEssay((prev) => !prev)}
                className={`tab-capsule inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold ${
                  filterPendingEssay
                    ? 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A] shadow-[0_2px_6px_rgba(180,83,9,0.12)]'
                    : 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1] shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:bg-[#F8FAFC]'
                }`}
              >
                <span>Uraian Belum Diperiksa</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[11px] font-mono tabular-nums ${
                    filterPendingEssay
                      ? 'bg-[#FDE68A]/70 text-[#B45309]'
                      : pendingEssayCount > 0
                      ? 'bg-[#FFFBEB] text-[#B45309]'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {pendingEssayCount}
                </span>
              </button>
            </div>

            <div className="flex items-center gap-2 self-start lg:self-auto w-full sm:w-auto">
              <label
                htmlFor="guru-evaluasi-viewmode"
                className="text-xs font-bold text-[#475569] whitespace-nowrap"
              >
                Tampilan:
              </label>
              <select
                id="guru-evaluasi-viewmode"
                aria-label="Mode tampilan hasil evaluasi"
                value={viewMode}
                onChange={(e) => setViewMode(e.target.value as 'seluruh' | 'per_siswa' | 'matrik')}
                className="w-full sm:w-auto px-3.5 py-1.5 text-xs sm:text-sm font-semibold bg-white border border-[#CBD5E1] rounded-xl text-[#334155] shadow-[0_2px_6px_rgba(15,23,42,0.06)] focus:outline-none focus:border-[#059669]"
              >
                <option value="seluruh">Seluruh Siswa</option>
                <option value="per_siswa">Per Siswa Lengkap</option>
                <option value="matrik">Matrik Respon</option>
              </select>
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
                      const hasEssay = details.some(isItemManualEditable);
                      const hasPg = details.some((d) => !isItemManualEditable(d));
                      const isPending = isRowPendingEssay(row);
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
                            <span>
                              {row.Semester ? `${row.Semester} · ` : ''}
                              {row.Jenis_Tes} · {getMapelLabel(row.Mapel)} · {row.Paket_Soal}
                            </span>
                            {isPending && (
                              <span className="ml-2 inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FFFBEB] border border-[#FDE68A] text-[#B45309]">
                                Menunggu Koreksi
                              </span>
                            )}
                            {String(row.Catatan_Guru || '').trim() !== '' && (
                              <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">
                                Catatan: {row.Catatan_Guru}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-600">
                            {row.Pelanggaran_Tab}/3
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono font-bold tabular-nums ${
                              isPending
                                ? 'text-[#B45309]'
                                : tuntas
                                ? 'text-[#047857]'
                                : 'text-[#B45309]'
                            }`}
                          >
                            {isPending ? (hasPg ? `${row.Skor} (Otomatis)` : '-') : row.Skor}
                          </td>
                          <td className="py-3 px-4 text-right no-print">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEssayGrading(row)}
                                className={`btn-depth px-3.5 py-1.5 text-xs font-bold rounded-xl border ${
                                  isPending
                                    ? 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A] hover:bg-[#FEF3C7]'
                                    : 'text-[#0F172A] bg-[#FFFFFF] border-[#CBD5E1] hover:bg-[#F8FAFC]'
                                }`}
                              >
                                {isPending
                                  ? 'Koreksi Uraian'
                                  : hasEssay
                                  ? 'Edit Koreksi'
                                  : 'Detail Jawaban'}
                              </button>
                              <button
                                type="button"
                                disabled={savingAction}
                                onClick={() => handleDeleteEvaluasi(row)}
                                title="Hapus hasil evaluasi"
                                className="p-2 rounded-xl text-slate-500 hover:text-[#B91C1C] hover:bg-[#FEF2F2] border border-transparent hover:border-[#FECACA] ui-smooth disabled:opacity-50"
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
                          ? isGuruMapel
                            ? 'bg-[#0F766E] text-white shadow-[0_6px_14px_-3px_rgba(15,118,110,0.3)]'
                            : 'bg-[#2563EB] text-white shadow-[0_6px_14px_-3px_rgba(37,99,235,0.3)]'
                          : 'hover:bg-[#F8FAFC] text-[#334155]'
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
                            {String(r.Catatan_Guru || '').trim() !== '' && (
                              <p className="text-xs text-slate-600 mt-0.5">
                                Catatan Guru: {r.Catatan_Guru}
                              </p>
                            )}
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
                              className="p-2 rounded-xl text-slate-500 hover:text-[#B91C1C] hover:bg-[#FEF2F2] border border-transparent hover:border-[#FECACA] ui-smooth disabled:opacity-50 no-print"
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
                                        ? 'bg-[#ECFDF5] text-[#047857]'
                                        : d.benar === false
                                        ? 'bg-[#FEF2F2] text-[#B91C1C]'
                                        : 'bg-[#FFFBEB] text-[#B45309]'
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
      ) : section === 'analisis' ? (
        <GuruAnalisisEvaluasiPanel
          key="sec-analisis"
          logEvaluasi={logEvaluasi}
          soal={soal}
          siswa={siswa}
          mapelList={mapelList}
          kktp={kktp}
          filterSemester={filterSemesterAnalisis}
          filterMapel={filterMapel}
          filterJenis={filterJenis}
          filterPaket={filterPaketAnalisis}
          paketOptions={availableAnalisisPakets}
          onFilterSemesterChange={setFilterSemesterAnalisis}
          onFilterMapelChange={setFilterMapel}
          onFilterJenisChange={setFilterJenis}
          onFilterPaketChange={setFilterPaketAnalisis}
          onExportExcel={handleExportExcel}
        />
      ) : (
        /* Rekap Raport Semester 1 & Semester 2 */
        <div key={section} className="surface-card rounded-2xl overflow-hidden animate-view-enter">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Rekap Raport {section === 'raport1' ? 'Semester 1' : 'Semester 2'}
              </h2>
              <p className="text-xs text-slate-500">
                {isGuruMapel
                  ? `KKTP Kelas 5: ${kktp} · Mode Guru Agama & Bahasa Bali (khusus kolom Agama & Bahasa Bali; nilai tetap masuk rekap penuh Wali Kelas).`
                  : `KKTP Kelas 5: ${kktp} · Menampilkan nilai per mata pelajaran dan rata-rata semester.`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 no-print">
              <select
                aria-label="Filter semester raport pada tabel"
                value={section === 'raport2' ? 'raport2' : 'raport1'}
                onChange={(e) => setSection(e.target.value as 'raport1' | 'raport2')}
                className="px-3 py-1.5 text-xs sm:text-sm font-semibold bg-white border border-[#CBD5E1] rounded-xl text-[#334155] shadow-[0_2px_6px_rgba(15,23,42,0.06)] focus:outline-none focus:border-[#2563EB]"
              >
                <option value="raport1">Semester 1</option>
                <option value="raport2">Semester 2</option>
              </select>
              <select
                aria-label="Filter ketuntasan raport"
                value={filterRaportStatus}
                onChange={(e) => setFilterRaportStatus(e.target.value as 'semua' | 'tuntas' | 'bimbingan')}
                className="px-3 py-1.5 text-xs sm:text-sm font-semibold bg-white border border-[#CBD5E1] rounded-xl text-[#334155] shadow-[0_2px_6px_rgba(15,23,42,0.06)] focus:outline-none focus:border-[#2563EB]"
              >
                <option value="semua">Semua Siswa</option>
                <option value="tuntas">Tuntas (≥ {kktp})</option>
                <option value="bimbingan">Perlu Bimbingan (&lt; {kktp})</option>
              </select>
              <span className="text-xs font-medium text-slate-600 tabular-nums">
                {filteredRaportRows.length} siswa tercatat
              </span>
            </div>
          </div>

          {filteredRaportRows.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-600">
              {currentRaportRows.length === 0 ? (
                <>
                  Belum ada data raport pada {section === 'raport1' ? 'Semester 1' : 'Semester 2'}. Klik{' '}
                  <strong>Hitung Ulang Raport</strong> untuk merekap nilai terbaru dari server.
                </>
              ) : (
                'Tidak ada siswa pada kategori filter ketuntasan yang dipilih.'
              )}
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
                  {filteredRaportRows.map((row, idx) => {
                    const avg = computeRaportAvg(row);
                    const rata = avg !== null ? avg.toFixed(1) : '-';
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
                                num !== null && num < kktp ? 'text-[#B45309] font-semibold' : 'text-slate-700'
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
          <div className="lg:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Mata Pelajaran</label>
            <select
              value={arsipMapel}
              onChange={(e) => setArsipMapel(e.target.value)}
              className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl"
            >
              {!isGuruMapel && <option value="Umum">Umum / Semua</option>}
              {mapelList.map((m) => (
                <option key={m} value={m}>
                  {getMapelLabel(m)}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2">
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
            <label className="flex items-center gap-2 px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-dashed border-[#CBD5E1] hover:border-[#2563EB] rounded-xl cursor-pointer truncate">
              <Upload className="w-4 h-4 text-[#2563EB] shrink-0" />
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
          <div className="lg:col-span-1">
            <button
              type="submit"
              disabled={savingAction}
              className={`btn-depth w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-bold text-white rounded-xl disabled:opacity-50 ${
                isGuruMapel
                  ? 'bg-[#0F766E] hover:bg-[#115E59]'
                  : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
              }`}
            >
              <Upload className="w-4 h-4" />
              <span>{savingAction ? '...' : 'Unggah'}</span>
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
          <div className={`divide-y ${isGuruMapel ? 'divide-[#D8E2DF]' : 'divide-slate-100'}`}>
            {nilaiArchives.map((doc) => {
              const docTitle = doc.Judul_Dokumen || doc.Judul;
              const docNote = doc.Catatan || doc.Keterangan;
              const docUrl = doc.Link_Drive || doc.File_URL;
              return (
                <div key={doc.ID_Admin} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p
                      className={`text-xs font-medium tabular-nums ${
                        isGuruMapel ? 'text-[#0F766E]' : 'text-[#2563EB]'
                      }`}
                    >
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
                          className="btn-depth inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold border rounded-xl text-[#0F172A] bg-[#FFFFFF] hover:bg-[#F8FAFC] border-[#CBD5E1]"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Preview</span>
                        </button>
                        <a
                          href={toDriveFileOpenUrl(docUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`btn-depth inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white rounded-xl ${
                            isGuruMapel
                              ? 'bg-[#0F766E] hover:bg-[#115E59]'
                              : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
                          }`}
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
                      className="p-2 rounded-xl text-slate-500 hover:text-[#B91C1C] hover:bg-[#FEF2F2] border border-transparent hover:border-[#FECACA] ui-smooth"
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
      {gradingRow && gradingLiveSummary && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs no-print"
          onClick={() => setGradingRow(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-enter bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-3xl w-full max-h-[88vh] flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-[#2563EB]">
                  {gradingRow.Jenis_Tes} · {getMapelLabel(gradingRow.Mapel)} · {gradingRow.Semester} ·{' '}
                  {gradingRow.Paket_Soal}
                </p>
                <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                  No. Absen #{gradingRow.No_Absen} · {gradingRow.Nama_Siswa}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  Dikirim: {formatWaktuIndo(gradingRow.Waktu)} · Status:{' '}
                  <span className="font-semibold text-slate-700">
                    {isRowPendingEssay(gradingRow) ? 'Menunggu Koreksi Guru' : 'Sudah Dikoreksi'}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGradingRow(null)}
                aria-label="Tutup panel koreksi"
                className="p-2 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-3 text-slate-700 tabular-nums">
                {gradingLiveSummary.pgCount > 0 && (
                  <span>
                    Bagian Otomatis (PG/PGK/B-S/Menjodohkan):{' '}
                    <strong>{gradingLiveSummary.pgEarned}</strong>/{gradingLiveSummary.pgMax}
                  </span>
                )}
                {gradingLiveSummary.essayCount > 0 && (
                  <span>
                    Uraian / Jawaban Singkat:{' '}
                    <strong>{gradingLiveSummary.essayEarned}</strong>/{gradingLiveSummary.essayMax}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-600">Total Nilai Akhir (Otomatis):</span>
                <span
                  className={`px-2.5 py-1 rounded-lg font-mono font-bold text-sm tabular-nums ${
                    gradingLiveSummary.finalScore >= kktp
                      ? 'bg-[#ECFDF5] text-[#047857]'
                      : 'bg-[#FFFBEB] text-[#B45309]'
                  }`}
                >
                  {gradingLiveSummary.finalScore}
                </span>
              </div>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              {gradingLiveSummary.details.map((d, idx) => {
                const manual = isItemManualEditable(d);
                const bobot = Number(d.bobot || 1);
                const itemKey = getDetailItemKey(d, idx);
                const currentScore = manual
                  ? Number(essayScores[itemKey] ?? d.skorItem ?? 0)
                  : getAutoGradedItemScore(d, bobot);
                const isPartialAuto = !manual && currentScore > 0 && currentScore < bobot;
                const isFullAuto = !manual && currentScore >= bobot;
                const readableAnswer = formatReadableStudentAnswer(d.tipe, d.jawabanSiswa);
                const readableKey = d.kunciJawaban
                  ? formatReadableStudentAnswer(d.tipe, d.kunciJawaban)
                  : '';
                return (
                  <div
                    key={itemKey}
                    className={`p-4 rounded-xl border space-y-2 ${
                      manual
                        ? 'border-[#FDE68A] bg-[#FFFBEB]/60'
                        : isFullAuto
                        ? 'border-[#A7F3D0] bg-[#ECFDF5]/60'
                        : isPartialAuto
                        ? 'border-[#CBD5E1] bg-[#F8FAFC]'
                        : 'border-slate-200 bg-slate-50/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-slate-600 tabular-nums">
                        Butir {idx + 1} · {getSoalTipeShortLabel(d.tipe)} · Bobot Maks: {bobot}
                      </p>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums border ${
                          manual
                            ? 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                            : isFullAuto
                            ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                            : isPartialAuto
                            ? 'bg-[#F1F5F9] text-[#0F172A] border-[#CBD5E1]'
                            : 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
                        }`}
                      >
                        {manual
                          ? `Skor: ${currentScore}/${bobot}`
                          : isFullAuto
                          ? `Benar (${currentScore}/${bobot})`
                          : isPartialAuto
                          ? `Sebagian (${currentScore}/${bobot})`
                          : `Salah (${currentScore}/${bobot})`}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-slate-900 whitespace-pre-line">
                      {d.pertanyaan}
                    </p>
                    <div className="p-3 rounded-lg bg-white border border-slate-200/80 text-sm text-slate-800 whitespace-pre-line">
                      <span className="text-xs font-semibold text-slate-500 block mb-0.5">
                        Jawaban Siswa:
                      </span>
                      {readableAnswer}
                    </div>
                    {readableKey && (
                      <p className="text-xs text-slate-600 whitespace-pre-line">
                        <span className="font-semibold">Kunci / Pedoman:</span> {readableKey}
                      </p>
                    )}
                    {manual && (
                      <div className="pt-2 flex flex-wrap items-center gap-3">
                        <label
                          htmlFor={`grade-score-${idx}`}
                          className="text-xs font-semibold text-slate-800"
                        >
                          Nilai Butir (0–{bobot}):
                        </label>
                        <input
                          id={`grade-score-${idx}`}
                          type="number"
                          min={0}
                          max={bobot}
                          step="0.5"
                          value={essayScores[itemKey] ?? 0}
                          onChange={(e) =>
                            setEssayScores((prev) => ({
                              ...prev,
                              [itemKey]: Number(e.target.value),
                            }))
                          }
                          className="w-24 px-2.5 py-1.5 text-sm font-mono font-bold bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2563EB]"
                        />
                        <span className="text-xs text-slate-500 tabular-nums">
                          / {bobot} poin maksimal
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}

              <div className="pt-2">
                <label
                  htmlFor="grading-catatan-guru"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Catatan / Umpan Balik Guru (Opsional)
                </label>
                <textarea
                  id="grading-catatan-guru"
                  rows={2}
                  value={gradingCatatanGuru}
                  onChange={(e) => setGradingCatatanGuru(e.target.value)}
                  placeholder="Tulis umpan balik atau catatan koreksi untuk siswa..."
                  className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#2563EB] focus:bg-white"
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-slate-600 tabular-nums">
                Nilai akhir tersimpan: <strong className="font-mono">{gradingLiveSummary.finalScore}</strong>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setGradingRow(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  disabled={savingAction}
                  onClick={handleSaveEssayGrade}
                  className={`btn-depth px-4 py-2 text-sm font-semibold text-white rounded-lg disabled:opacity-50 ${
                    isGuruMapel
                      ? 'bg-[#0F766E] hover:bg-[#115E59]'
                      : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
                  }`}
                >
                  {savingAction ? 'Menyimpan...' : 'Simpan Hasil Koreksi'}
                </button>
              </div>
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
                className="btn-depth inline-flex items-center gap-1.5 px-4 py-2 text-sm font-bold text-[#0F172A] bg-[#FFFFFF] hover:bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl"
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
                <p className="text-xs font-semibold text-[#2563EB]">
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
                    className={`btn-depth inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white rounded-xl ${
                      isGuruMapel
                        ? 'bg-[#0F766E] hover:bg-[#115E59]'
                        : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
                    }`}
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
