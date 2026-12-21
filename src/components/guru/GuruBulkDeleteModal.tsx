import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  CheckSquare,
  ClipboardCheck,
  FileQuestion,
  Loader2,
  ShieldAlert,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { DEFAULT_MAPEL_LIST, JENIS_TES_OPTIONS, getMapelLabel } from '../../constants';
import {
  clearDeletedCategory,
  deduplicateLogEvaluasi,
  extractGoogleDriveId,
  gasPost,
  getAdminDocSyncKeys,
  getEvaluasiCompositeKey,
  getEvaluasiSyncKeys,
  getGasingHasilSyncKeys,
  getGasingPackageId,
  getGasingSoalSyncKeys,
  getMateriSyncKeys,
  getRaportRowSyncKeys,
  getSoalSyncKeys,
  markItemsDeleted,
  normalizeMapelCode,
  normalizeSemester,
  parseMultiImageUrls,
} from '../../services/gasApi';
import {
  AdministrasiDocItem,
  GasingSoalItem,
  HasilGasingItem,
  LogEvaluasiItem,
  MateriItem,
  PortalData,
  RaportRow,
  SoalItem,
} from '../../types';

export type BulkDeleteCategoryId = 'materi' | 'soal' | 'evaluasi' | 'gasing' | 'raport';

interface GuruBulkDeleteModalProps {
  open: boolean;
  onClose: () => void;
  data: PortalData;
  isGuruMapel?: boolean;
  initialCategory?: BulkDeleteCategoryId;
  onMateriChange?: (updater: MateriItem[] | ((prev: MateriItem[]) => MateriItem[])) => void;
  onSoalChange?: (updater: SoalItem[] | ((prev: SoalItem[]) => SoalItem[])) => void;
  onLogEvaluasiChange?: (
    updater: LogEvaluasiItem[] | ((prev: LogEvaluasiItem[]) => LogEvaluasiItem[])
  ) => void;
  onGasingSoalChange?: (
    updater: GasingSoalItem[] | ((prev: GasingSoalItem[]) => GasingSoalItem[])
  ) => void;
  onHasilGasingChange?: (
    updater: HasilGasingItem[] | ((prev: HasilGasingItem[]) => HasilGasingItem[])
  ) => void;
  onAdministrasiChange?: (
    updater: AdministrasiDocItem[] | ((prev: AdministrasiDocItem[]) => AdministrasiDocItem[])
  ) => void;
  onRaportSem1Change?: (updater: RaportRow[] | ((prev: RaportRow[]) => RaportRow[])) => void;
  onRaportSem2Change?: (updater: RaportRow[] | ((prev: RaportRow[]) => RaportRow[])) => void;
  onRefreshData: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', title: string, description?: string) => void;
}

const ALL_CATEGORIES: BulkDeleteCategoryId[] = ['materi', 'soal', 'evaluasi', 'gasing', 'raport'];

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<void>,
  onProgress?: (done: number, total: number) => void
): Promise<{ succeeded: T[]; failed: Array<{ item: T; reason: string }> }> {
  const succeeded: T[] = [];
  const failed: Array<{ item: T; reason: string }> = [];
  let cursor = 0;
  let completed = 0;

  async function next(): Promise<void> {
    while (cursor < items.length) {
      const currentIdx = cursor;
      cursor += 1;
      const item = items[currentIdx];
      try {
        await worker(item, currentIdx);
        succeeded.push(item);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal menghapus';
        if (/tidak ditemukan|not found|sudah dihapus/i.test(msg)) {
          succeeded.push(item);
        } else {
          failed.push({ item, reason: msg });
        }
      } finally {
        completed += 1;
        onProgress?.(completed, items.length);
      }
    }
  }

  const runners = Array.from({ length: Math.min(limit, Math.max(1, items.length)) }, () => next());
  await Promise.all(runners);
  return { succeeded, failed };
}

export const GuruBulkDeleteModal: React.FC<GuruBulkDeleteModalProps> = ({
  open,
  onClose,
  data,
  isGuruMapel = false,
  initialCategory = 'evaluasi',
  onMateriChange,
  onSoalChange,
  onLogEvaluasiChange,
  onGasingSoalChange,
  onHasilGasingChange,
  onAdministrasiChange,
  onRaportSem1Change,
  onRaportSem2Change,
  onRefreshData,
  onNotify,
}) => {
  const [selectedCategories, setSelectedCategories] = useState<BulkDeleteCategoryId[]>([
    initialCategory,
  ]);
  const [gasingScope, setGasingScope] = useState<'hasil' | 'paket' | 'keduanya'>('hasil');
  const [filterMapel, setFilterMapel] = useState<string>('Semua');
  const [filterSemester, setFilterSemester] = useState<'Semua' | 'Semester 1' | 'Semester 2'>(
    'Semua'
  );
  const [filterJenisTes, setFilterJenisTes] = useState<string>('Semua');

  const [step, setStep] = useState<'select' | 'confirm'>('select');
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [confirmKeyword, setConfirmKeyword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [progressText, setProgressText] = useState('');

  useEffect(() => {
    if (open) {
      setSelectedCategories([initialCategory]);
      setStep('select');
      setConfirmChecked(false);
      setConfirmKeyword('');
      setProgressText('');
    }
  }, [open, initialCategory]);

  const mapelOptions =
    data.daftarMapel && data.daftarMapel.length > 0 ? data.daftarMapel : DEFAULT_MAPEL_LIST;

  const allowedCategories: BulkDeleteCategoryId[] = isGuruMapel
    ? ['materi', 'soal', 'evaluasi']
    : ALL_CATEGORIES;

  const isSelected = (cat: BulkDeleteCategoryId) =>
    allowedCategories.includes(cat) && selectedCategories.includes(cat);

  const toggleCategory = (cat: BulkDeleteCategoryId) => {
    if (!allowedCategories.includes(cat)) return;
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const allSelected = allowedCategories.every((c) => selectedCategories.includes(c));
  const toggleSelectAll = () => {
    setSelectedCategories(allSelected ? [] : [...allowedCategories]);
  };

  const resetAndClose = () => {
    if (deleting) return;
    setStep('select');
    setConfirmChecked(false);
    setConfirmKeyword('');
    setProgressText('');
    onClose();
  };

  // Matched items preview based on active filters
  const matchedMateri = useMemo(() => {
    return data.materi.filter((m) => {
      if (filterSemester !== 'Semua' && normalizeSemester(m.Semester) !== filterSemester) {
        return false;
      }
      if (filterMapel !== 'Semua' && normalizeMapelCode(m.Mapel) !== normalizeMapelCode(filterMapel)) {
        return false;
      }
      return true;
    });
  }, [data.materi, filterSemester, filterMapel]);

  const matchedSoal = useMemo(() => {
    return data.soal.filter((s) => {
      if (filterSemester !== 'Semua' && normalizeSemester(s.Semester) !== filterSemester) {
        return false;
      }
      if (filterMapel !== 'Semua' && normalizeMapelCode(s.Mapel) !== normalizeMapelCode(filterMapel)) {
        return false;
      }
      if (
        filterJenisTes !== 'Semua' &&
        !String(s.Jenis_Tes || '').toUpperCase().includes(filterJenisTes)
      ) {
        return false;
      }
      return true;
    });
  }, [data.soal, filterSemester, filterMapel, filterJenisTes]);

  const matchedEvaluasi = useMemo(() => {
    return data.logEvaluasi.filter((ev) => {
      if (filterSemester !== 'Semua' && normalizeSemester(ev.Semester) !== filterSemester) {
        return false;
      }
      if (
        filterMapel !== 'Semua' &&
        normalizeMapelCode(ev.Mapel) !== normalizeMapelCode(filterMapel)
      ) {
        return false;
      }
      if (
        filterJenisTes !== 'Semua' &&
        !String(ev.Jenis_Tes || '').toUpperCase().includes(filterJenisTes)
      ) {
        return false;
      }
      return true;
    });
  }, [data.logEvaluasi, filterSemester, filterMapel, filterJenisTes]);

  const matchedGasingHasil = useMemo(() => {
    if (gasingScope === 'paket') return [];
    return data.hasilGasing.filter((h) => {
      if (filterSemester !== 'Semua' && normalizeSemester(h.Semester) !== filterSemester) {
        return false;
      }
      return true;
    });
  }, [data.hasilGasing, filterSemester, gasingScope]);

  const matchedGasingPaket = useMemo(() => {
    if (gasingScope === 'hasil') return [];
    return data.gasingSoal.filter((p) => {
      if (filterSemester !== 'Semua' && normalizeSemester(p.Semester) !== filterSemester) {
        return false;
      }
      return true;
    });
  }, [data.gasingSoal, filterSemester, gasingScope]);

  const matchedRaportDocs = useMemo(() => {
    return data.administrasi.filter((doc) => {
      const isNilaiArchive =
        doc.Kategori === 'Daftar_Nilai' ||
        /nilai|raport|evaluasi|ulangan/i.test(`${doc.Judul_Dokumen || doc.Judul} ${doc.Kategori}`);
      if (!isNilaiArchive) return false;
      if (filterSemester !== 'Semua' && normalizeSemester(doc.Semester) !== filterSemester) {
        return false;
      }
      return true;
    });
  }, [data.administrasi, filterSemester]);

  const matchedRaportSem1 = useMemo(
    () => (filterSemester === 'Semua' || filterSemester === 'Semester 1' ? data.raportSem1 : []),
    [data.raportSem1, filterSemester]
  );

  const matchedRaportSem2 = useMemo(
    () => (filterSemester === 'Semua' || filterSemester === 'Semester 2' ? data.raportSem2 : []),
    [data.raportSem2, filterSemester]
  );

  const categorySummary = useMemo(() => {
    let totalItems = 0;
    let totalDriveFiles = 0;

    if (isSelected('materi')) {
      totalItems += matchedMateri.length;
      totalDriveFiles += matchedMateri.filter((m) =>
        Boolean(extractGoogleDriveId(m.Link_Dokumen_Drive || m.Dokumen_URL || ''))
      ).length;
    }
    if (isSelected('soal')) {
      totalItems += matchedSoal.length;
      totalDriveFiles += matchedSoal.filter((s) =>
        Boolean(extractGoogleDriveId(s.Gambar_URL || ''))
      ).length;
    }
    if (isSelected('evaluasi')) {
      totalItems += matchedEvaluasi.length;
    }
    if (isSelected('gasing')) {
      totalItems += matchedGasingHasil.length + matchedGasingPaket.length;
      matchedGasingHasil.forEach((h) => {
        const siswaUrls = parseMultiImageUrls(
          h.Link_Foto_Drive || h.Foto_Siswa_URL || h.File_URL || ''
        );
        siswaUrls.forEach((url) => {
          if (extractGoogleDriveId(url)) {
            totalDriveFiles += 1;
          }
        });
        if (extractGoogleDriveId(h.Link_Foto_Koreksi || h.Foto_Koreksi_URL || '')) {
          totalDriveFiles += 1;
        }
      });
    }
    if (isSelected('raport')) {
      totalItems +=
        matchedRaportDocs.length + matchedRaportSem1.length + matchedRaportSem2.length;
      totalDriveFiles += matchedRaportDocs.filter((d) =>
        Boolean(extractGoogleDriveId(d.Link_Drive || d.File_URL || ''))
      ).length;
    }

    return { totalItems, totalDriveFiles };
  }, [
    selectedCategories,
    matchedMateri,
    matchedSoal,
    matchedEvaluasi,
    matchedGasingHasil,
    matchedGasingPaket,
    matchedRaportDocs,
    matchedRaportSem1,
    matchedRaportSem2,
  ]);

  if (!open) return null;

  const needsKeywordConfirmation = selectedCategories.length > 1 || categorySummary.totalItems > 5;
  const canProceedToConfirm = selectedCategories.length > 0 && categorySummary.totalItems > 0;
  const canExecuteDelete =
    confirmChecked && (!needsKeywordConfirmation || confirmKeyword.trim().toUpperCase() === 'HAPUS');

  const showMapelFilter =
    isSelected('materi') || isSelected('soal') || isSelected('evaluasi');
  const showJenisTesFilter = isSelected('soal') || isSelected('evaluasi');

  const handleExecuteDelete = async () => {
    if (!canExecuteDelete || deleting) return;
    setDeleting(true);

    let successTotal = 0;
    let failTotal = 0;
    const failedMessages: string[] = [];

    try {
      // 1. Materi Ajar
      if (isSelected('materi') && matchedMateri.length > 0) {
        const res = await runWithConcurrency(
          matchedMateri,
          4,
          async (item) => {
            const targetId = String(item.ID_Materi || item.id || item.kode || '').trim();
            const targetMapel = normalizeMapelCode(item.Mapel);
            const docUrl = item.Link_Dokumen_Drive || item.Dokumen_URL || '';
            const docFileId = extractGoogleDriveId(docUrl) || '';
            await gasPost('deleteMateri', {
              id: targetId,
              ID_Materi: targetId,
              kode: targetId,
              Mapel: targetMapel,
              mapel: targetMapel,
              mata_pelajaran: targetMapel,
              Mata_Pelajaran: targetMapel,
              sheetName: targetMapel,
              tab: targetMapel,
              fileId: docFileId,
              linkDrive: docUrl,
              Link_Drive: docUrl,
              Link_Dokumen_Drive: docUrl,
              Dokumen_URL: docUrl,
              trashDriveFile: true,
            });
          },
          (done, total) => setProgressText(`Menghapus Materi Ajar (${done}/${total})...`)
        );

        if (res.succeeded.length > 0) {
          const deletedIds = new Set(res.succeeded.map((m) => m.ID_Materi));
          const syncKeys = res.succeeded.flatMap(getMateriSyncKeys);
          markItemsDeleted('materi', syncKeys);
          onMateriChange?.((prev) => prev.filter((m) => !deletedIds.has(m.ID_Materi)));
        }
        successTotal += res.succeeded.length;
        failTotal += res.failed.length;
        if (res.failed[0]) failedMessages.push(`Materi: ${res.failed[0].reason}`);
      }

      // 2. Bank Soal & Kisi
      if (isSelected('soal') && matchedSoal.length > 0) {
        const res = await runWithConcurrency(
          matchedSoal,
          4,
          async (item) => {
            const targetId = String(item.ID_Soal || item.id || item.kode || '').trim();
            const targetMapel = normalizeMapelCode(item.Mapel);
            const imgUrl = item.Gambar_URL || '';
            const imgFileId = extractGoogleDriveId(imgUrl) || '';
            await gasPost('deleteSoal', {
              id: targetId,
              ID_Soal: targetId,
              kode: targetId,
              Mapel: targetMapel,
              mapel: targetMapel,
              mata_pelajaran: targetMapel,
              Mata_Pelajaran: targetMapel,
              sheetName: targetMapel,
              tab: targetMapel,
              fileId: imgFileId,
              linkDrive: imgUrl,
              Link_Drive: imgUrl,
              Gambar_URL: imgUrl,
              trashDriveFile: true,
            });
          },
          (done, total) => setProgressText(`Menghapus Bank Soal (${done}/${total})...`)
        );

        if (res.succeeded.length > 0) {
          const deletedIds = new Set(res.succeeded.map((s) => s.ID_Soal));
          const syncKeys = res.succeeded.flatMap(getSoalSyncKeys);
          markItemsDeleted('soal', syncKeys);
          onSoalChange?.((prev) => prev.filter((s) => !deletedIds.has(s.ID_Soal)));
        }
        successTotal += res.succeeded.length;
        failTotal += res.failed.length;
        if (res.failed[0]) failedMessages.push(`Bank Soal: ${res.failed[0].reason}`);
      }

      // 3. Hasil Evaluasi
      if (isSelected('evaluasi') && matchedEvaluasi.length > 0) {
        const res = await runWithConcurrency(
          matchedEvaluasi,
          4,
          async (row) => {
            const resp = await gasPost<{ deleted?: number }>('deleteEvaluasi', {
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
            if (resp.data && typeof resp.data.deleted === 'number' && resp.data.deleted <= 0) {
              throw new Error(
                `Baris "${row.Nama_Siswa} (${row.Jenis_Tes})" tidak ditemukan di Google Sheets (Log_Evaluasi).`
              );
            }
          },
          (done, total) => setProgressText(`Menghapus Hasil Evaluasi (${done}/${total})...`)
        );

        if (res.succeeded.length > 0) {
          const deletedIds = new Set(res.succeeded.map((e) => e.ID_Hasil));
          const deletedComps = new Set(
            res.succeeded.map((e) => getEvaluasiCompositeKey(e)).filter(Boolean)
          );
          const syncKeys = res.succeeded.flatMap(getEvaluasiSyncKeys);
          markItemsDeleted('evaluasi', syncKeys);
          clearDeletedCategory('raportSem1');
          clearDeletedCategory('raportSem2');
          onLogEvaluasiChange?.((prev) =>
            deduplicateLogEvaluasi(
              prev.filter(
                (e) =>
                  !deletedIds.has(e.ID_Hasil) &&
                  !deletedComps.has(getEvaluasiCompositeKey(e))
              )
            )
          );
          try {
            await gasPost('rekapRaport', {});
          } catch {
            // Optional recalculation on backend
          }
        }
        successTotal += res.succeeded.length;
        failTotal += res.failed.length;
        if (res.failed[0]) failedMessages.push(`Hasil Evaluasi: ${res.failed[0].reason}`);
      }

      // 4. Matematika GASING
      if (isSelected('gasing')) {
        if (matchedGasingHasil.length > 0) {
          const resHasil = await runWithConcurrency(
            matchedGasingHasil,
            4,
            async (item) => {
              const fotoSiswa = item.Link_Foto_Drive || item.Foto_Siswa_URL || item.File_URL || '';
              const fotoKoreksi = item.Link_Foto_Koreksi || item.Foto_Koreksi_URL || '';
              const siswaUrls = parseMultiImageUrls(fotoSiswa);
              const siswaFileIds = siswaUrls
                .map((u) => extractGoogleDriveId(u))
                .filter((fid): fid is string => Boolean(fid));
              const koreksiFileId = extractGoogleDriveId(fotoKoreksi) || '';
              const fileIds = [...siswaFileIds, koreksiFileId].filter(Boolean);
              const linkDrives = [...siswaUrls, fotoKoreksi].filter(Boolean);

              await gasPost('deleteGasingHasil', {
                id: item.ID_Gasing,
                ID_Gasing: item.ID_Gasing,
                kode: item.ID_Gasing,
                fileId: siswaFileIds[0] || koreksiFileId,
                koreksiFileId,
                fileIds,
                linkDrive: siswaUrls[0] || fotoKoreksi,
                Link_Drive: siswaUrls[0] || fotoKoreksi,
                Link_Foto_Drive: fotoSiswa,
                Link_Foto_Koreksi: fotoKoreksi,
                linkDrives,
                trashDriveFile: true,
              });
            },
            (done, total) => setProgressText(`Menghapus Kiriman GASING (${done}/${total})...`)
          );

          if (resHasil.succeeded.length > 0) {
            const deletedIds = new Set(resHasil.succeeded.map((h) => h.ID_Gasing));
            markItemsDeleted('gasingHasil', resHasil.succeeded.flatMap(getGasingHasilSyncKeys));
            onHasilGasingChange?.((prev) => prev.filter((h) => !deletedIds.has(h.ID_Gasing)));
          }
          successTotal += resHasil.succeeded.length;
          failTotal += resHasil.failed.length;
          if (resHasil.failed[0]) failedMessages.push(`Kiriman GASING: ${resHasil.failed[0].reason}`);
        }

        if (matchedGasingPaket.length > 0) {
          const resPaket = await runWithConcurrency(
            matchedGasingPaket,
            4,
            async (item) => {
              const targetId = getGasingPackageId(item);
              await gasPost('deleteGasingSoal', {
                id: targetId,
                kode: targetId,
                ID_Soal: targetId,
                ID_Paket: targetId,
              });
            },
            (done, total) => setProgressText(`Menghapus Paket GASING (${done}/${total})...`)
          );

          if (resPaket.succeeded.length > 0) {
            const deletedIds = new Set(resPaket.succeeded.map(getGasingPackageId));
            markItemsDeleted('gasingSoal', resPaket.succeeded.flatMap(getGasingSoalSyncKeys));
            onGasingSoalChange?.((prev) =>
              prev.filter((p) => !deletedIds.has(getGasingPackageId(p)))
            );
          }
          successTotal += resPaket.succeeded.length;
          failTotal += resPaket.failed.length;
          if (resPaket.failed[0]) failedMessages.push(`Paket GASING: ${resPaket.failed[0].reason}`);
        }
      }

      // 5. Rekap Raport (Arsip Nilai Drive + Baris Raport S1/S2)
      if (isSelected('raport')) {
        if (matchedRaportDocs.length > 0) {
          const resDocs = await runWithConcurrency(
            matchedRaportDocs,
            4,
            async (doc) => {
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
            },
            (done, total) => setProgressText(`Menghapus Arsip Raport (${done}/${total})...`)
          );

          if (resDocs.succeeded.length > 0) {
            const deletedIds = new Set(resDocs.succeeded.map((d) => d.ID_Admin));
            markItemsDeleted('administrasi', resDocs.succeeded.flatMap(getAdminDocSyncKeys));
            onAdministrasiChange?.((prev) => prev.filter((d) => !deletedIds.has(d.ID_Admin)));
          }
          successTotal += resDocs.succeeded.length;
          failTotal += resDocs.failed.length;
          if (resDocs.failed[0]) failedMessages.push(`Arsip Raport: ${resDocs.failed[0].reason}`);
        }

        if (matchedRaportSem1.length > 0) {
          setProgressText('Membersihkan rekap raport Semester 1...');
          try {
            await gasPost('deleteRaport', {
              semester: 'Semester 1',
              Semester: 'Semester 1',
              tab: 'Raport_Sem1',
              sheetName: 'Raport_Sem1',
            });
          } catch {
            // Gracefully sync local & trigger rekap if backend only recalculates from Log_Evaluasi
          }
          markItemsDeleted('raportSem1', matchedRaportSem1.flatMap(getRaportRowSyncKeys));
          onRaportSem1Change?.([]);
          successTotal += matchedRaportSem1.length;
        }

        if (matchedRaportSem2.length > 0) {
          setProgressText('Membersihkan rekap raport Semester 2...');
          try {
            await gasPost('deleteRaport', {
              semester: 'Semester 2',
              Semester: 'Semester 2',
              tab: 'Raport_Sem2',
              sheetName: 'Raport_Sem2',
            });
          } catch {
            // Gracefully sync local & trigger rekap if backend only recalculates from Log_Evaluasi
          }
          markItemsDeleted('raportSem2', matchedRaportSem2.flatMap(getRaportRowSyncKeys));
          onRaportSem2Change?.([]);
          successTotal += matchedRaportSem2.length;
        }
      }

      setProgressText('Menyinkronkan data terbaru...');
      await onRefreshData();

      if (failTotal === 0) {
        onNotify(
          'success',
          `${successTotal} data berhasil dihapus`,
          'Data telah dihapus dari portal, Spreadsheet, dan file Drive terkait dipindahkan ke Sampah.'
        );
        resetAndClose();
      } else {
        onNotify(
          'warning',
          `${successTotal} berhasil, ${failTotal} gagal dihapus`,
          failedMessages[0] || 'Sebagian data gagal dihapus dari server. Silakan coba lagi.'
        );
        setStep('select');
        setConfirmChecked(false);
        setConfirmKeyword('');
      }
    } catch (err) {
      onNotify(
        'error',
        'Terjadi kesalahan saat menghapus data',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setDeleting(false);
      setProgressText('');
    }
  };

  const categoryCards: Array<{
    id: BulkDeleteCategoryId;
    label: string;
    desc: string;
    count: number;
    icon: React.ElementType;
    accent: string;
  }> = [
    {
      id: 'materi',
      label: 'Materi Ajar',
      desc: 'Materi pembelajaran & dokumen Drive terkait',
      count: matchedMateri.length,
      icon: BookOpen,
      accent: 'text-[#0F766E] bg-[#ECFDF5] border-[#A7F3D0]',
    },
    {
      id: 'soal',
      label: 'Bank Soal & Kisi',
      desc: 'Butir soal UH–SAT & gambar ilustrasi soal',
      count: matchedSoal.length,
      icon: FileQuestion,
      accent: 'text-[#2563EB] bg-[#EFF6FF] border-[#BFDBFE]',
    },
    {
      id: 'evaluasi',
      label: 'Hasil Evaluasi',
      desc: 'Log nilai siswa & otomatis hilang dari Cek Nilai Saya',
      count: matchedEvaluasi.length,
      icon: ClipboardCheck,
      accent: 'text-[#047857] bg-[#ECFDF5] border-[#A7F3D0]',
    },
    {
      id: 'gasing',
      label: 'Matematika GASING',
      desc: 'Kiriman foto siswa (beserta koreksi) / paket soal',
      count: matchedGasingHasil.length + matchedGasingPaket.length,
      icon: AlertTriangle,
      accent: 'text-[#0F766E] bg-[#ECFDF5] border-[#A7F3D0]',
    },
    {
      id: 'raport',
      label: 'Rekap Raport',
      desc: 'Arsip nilai Drive & data rekap raport S1/S2',
      count: matchedRaportDocs.length + matchedRaportSem1.length + matchedRaportSem2.length,
      icon: Award,
      accent: 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]',
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-delete-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-xs no-print"
      onClick={resetAndClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-enter bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 bg-[#FEF2F2]/70">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#B91C1C] text-white flex items-center justify-center shrink-0 shadow-xs">
              <Trash2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 id="bulk-delete-title" className="text-base sm:text-lg font-bold text-slate-900">
                Hapus Data Akademik &amp; Evaluasi
              </h2>
              <p className="text-xs text-slate-600">
                Pilih target kategori, filter opsional, lalu konfirmasi penghapusan.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={deleting}
            onClick={resetAndClose}
            aria-label="Tutup dialog hapus data"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-white/80 disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          {step === 'select' ? (
            <>
              {/* Category Selection Header + Select All */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  1. Pilih Kategori Data Target
                </span>
                <button
                  type="button"
                  onClick={toggleSelectAll}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] hover:bg-[#FEE2E2] ui-smooth"
                >
                  {allSelected ? (
                    <CheckSquare className="w-3.5 h-3.5" />
                  ) : (
                    <Square className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {allSelected ? 'Batalkan Semua Kategori' : 'Pilih Semua Kategori (Reset)'}
                  </span>
                </button>
              </div>

              {/* Category Checkboxes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {categoryCards
                  .filter((cat) => allowedCategories.includes(cat.id))
                  .map((cat) => {
                  const active = isSelected(cat.id);
                  const Icon = cat.icon;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => toggleCategory(cat.id)}
                      className={`text-left p-3.5 rounded-xl border ui-smooth flex items-start gap-3 ${
                        active
                          ? 'border-[#B91C1C] bg-[#FEF2F2]/70 ring-1 ring-[#FECACA] shadow-xs'
                          : 'border-[#CBD5E1] bg-white hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <div className={`p-2 rounded-lg border shrink-0 ${cat.accent}`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-slate-900">{cat.label}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-bold tabular-nums ${
                              active
                                ? 'bg-[#B91C1C] text-white'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {cat.count}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">{cat.desc}</p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* GASING Sub-Scope */}
              {isSelected('gasing') && (
                <div className="p-3.5 rounded-xl bg-[#ECFDF5]/60 border border-[#A7F3D0] space-y-2">
                  <p className="text-xs font-bold text-[#047857]">Target Data Matematika GASING:</p>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { id: 'hasil', label: `Kiriman Hasil Siswa (${data.hasilGasing.length})` },
                      { id: 'paket', label: `Paket Soal GASING (${data.gasingSoal.length})` },
                      { id: 'keduanya', label: 'Keduanya (Kiriman & Paket)' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setGasingScope(opt.id as 'hasil' | 'paket' | 'keduanya')}
                        className={`px-3 py-1.5 text-xs font-bold rounded-lg border ui-smooth ${
                          gasingScope === opt.id
                            ? 'bg-[#0F766E] text-white border-[#0F766E]'
                            : 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1] hover:bg-[#F8FAFC]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Optional Filters */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  2. Filter Opsional (Sesuai Kategori Terpilih)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Semester
                    </label>
                    <select
                      value={filterSemester}
                      onChange={(e) =>
                        setFilterSemester(e.target.value as 'Semua' | 'Semester 1' | 'Semester 2')
                      }
                      className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-xl text-slate-800"
                    >
                      <option value="Semua">Semua Semester</option>
                      <option value="Semester 1">Semester 1</option>
                      <option value="Semester 2">Semester 2</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Mata Pelajaran
                    </label>
                    <select
                      value={filterMapel}
                      disabled={!showMapelFilter}
                      onChange={(e) => setFilterMapel(e.target.value)}
                      className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-xl text-slate-800 disabled:opacity-50"
                    >
                      <option value="Semua">Semua Mapel</option>
                      {mapelOptions.map((m) => (
                        <option key={m} value={m}>
                          {getMapelLabel(m)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Jenis Tes
                    </label>
                    <select
                      value={filterJenisTes}
                      disabled={!showJenisTesFilter}
                      onChange={(e) => setFilterJenisTes(e.target.value)}
                      className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-xl text-slate-800 disabled:opacity-50"
                    >
                      <option value="Semua">Semua Jenis Tes</option>
                      {JENIS_TES_OPTIONS.map((j) => (
                        <option key={j.value} value={j.value}>
                          {j.short}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Match Summary */}
              <div className="p-4 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-[#B45309]">
                    Total Data Siap Dihapus:{' '}
                    <span className="font-mono text-sm">{categorySummary.totalItems} item</span>
                  </p>
                  <p className="text-[11px] text-[#B45309]/90 mt-0.5">
                    {categorySummary.totalDriveFiles > 0
                      ? `${categorySummary.totalDriveFiles} file Google Drive terkait akan otomatis dipindahkan ke Sampah.`
                      : 'Data di Spreadsheet, state portal, dan tampilan siswa akan langsung disinkronkan.'}
                  </p>
                </div>
              </div>
            </>
          ) : (
            /* Step 2: Double Confirmation */
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] flex items-start gap-3">
                <ShieldAlert className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5" />
                <div className="text-xs sm:text-sm text-[#B91C1C] space-y-1.5">
                  <p className="font-bold">Konfirmasi Penghapusan Permanen</p>
                  <p>
                    Anda akan menghapus{' '}
                    <strong className="font-mono">{categorySummary.totalItems} data</strong>
                    {categorySummary.totalDriveFiles > 0 && (
                      <>
                        {' '}
                        serta memindahkan{' '}
                        <strong className="font-mono">
                          {categorySummary.totalDriveFiles} file Google Drive
                        </strong>{' '}
                        ke Sampah
                      </>
                    )}
                    .
                  </p>
                  <ul className="list-disc pl-4 space-y-0.5 text-xs">
                    {isSelected('materi') && matchedMateri.length > 0 && (
                      <li>Materi Ajar: {matchedMateri.length} data</li>
                    )}
                    {isSelected('soal') && matchedSoal.length > 0 && (
                      <li>Bank Soal &amp; Kisi: {matchedSoal.length} butir soal</li>
                    )}
                    {isSelected('evaluasi') && matchedEvaluasi.length > 0 && (
                      <li>
                        Hasil Evaluasi: {matchedEvaluasi.length} nilai siswa (langsung hilang dari
                        Cek Hasil &amp; Nilai Saya)
                      </li>
                    )}
                    {isSelected('gasing') &&
                      matchedGasingHasil.length + matchedGasingPaket.length > 0 && (
                        <li>
                          Matematika GASING: {matchedGasingHasil.length} kiriman siswa &amp;{' '}
                          {matchedGasingPaket.length} paket soal
                        </li>
                      )}
                    {isSelected('raport') &&
                      matchedRaportDocs.length +
                        matchedRaportSem1.length +
                        matchedRaportSem2.length >
                        0 && (
                        <li>
                          Rekap Raport: {matchedRaportDocs.length} arsip Drive &amp;{' '}
                          {matchedRaportSem1.length + matchedRaportSem2.length} baris rekap
                          raport
                        </li>
                      )}
                  </ul>
                </div>
              </div>

              <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmChecked}
                  disabled={deleting}
                  onChange={(e) => setConfirmChecked(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-rose-600 rounded"
                />
                <span className="text-xs font-semibold text-slate-800 leading-relaxed">
                  Saya yakin ingin menghapus seluruh data terpilih dari portal, Spreadsheet, dan
                  memindahkan file Google Drive terkait ke Sampah.
                </span>
              </label>

              {needsKeywordConfirmation && (
                <div>
                  <label
                    htmlFor="confirm-delete-keyword"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    Konfirmasi Ganda: Ketik <span className="font-mono text-[#B91C1C]">HAPUS</span>{' '}
                    untuk melanjutkan
                  </label>
                  <input
                    id="confirm-delete-keyword"
                    type="text"
                    disabled={deleting}
                    value={confirmKeyword}
                    onChange={(e) => setConfirmKeyword(e.target.value)}
                    placeholder="Ketik HAPUS"
                    className="w-full px-3.5 py-2.5 text-sm font-mono uppercase bg-slate-50 border border-[#FECACA] rounded-xl focus:outline-none focus:border-[#B91C1C] focus:bg-white"
                  />
                </div>
              )}

              {deleting && progressText && (
                <div className="flex items-center gap-2.5 p-3 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-xs font-semibold text-[#1D4ED8]">
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>{progressText}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-end gap-2.5">
          {step === 'select' ? (
            <>
              <button
                type="button"
                onClick={resetAndClose}
                className="px-4 py-2 text-xs sm:text-sm font-bold text-[#0F172A] bg-[#FFFFFF] border border-[#CBD5E1] hover:bg-[#F8FAFC] rounded-xl"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!canProceedToConfirm}
                onClick={() => {
                  setConfirmChecked(false);
                  setConfirmKeyword('');
                  setStep('confirm');
                }}
                className="btn-depth inline-flex items-center gap-1.5 px-5 py-2 text-xs sm:text-sm font-bold text-white bg-[#B91C1C] hover:bg-[#991B1B] border border-transparent rounded-xl disabled:opacity-45"
              >
                <Trash2 className="w-4 h-4" />
                <span>Lanjutkan Konfirmasi ({categorySummary.totalItems})</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setStep('select')}
                className="px-4 py-2 text-xs sm:text-sm font-bold text-[#0F172A] bg-[#FFFFFF] border border-[#CBD5E1] hover:bg-[#F8FAFC] rounded-xl disabled:opacity-45"
              >
                Kembali
              </button>
              <button
                type="button"
                disabled={!canExecuteDelete || deleting}
                onClick={handleExecuteDelete}
                className="btn-depth inline-flex items-center gap-1.5 px-5 py-2 text-xs sm:text-sm font-bold text-white bg-[#B91C1C] hover:bg-[#991B1B] border border-transparent rounded-xl disabled:opacity-45"
              >
                {deleting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Trash2 className="w-4 h-4" />
                )}
                <span>{deleting ? 'Menghapus Data...' : 'Ya, Hapus Data Sekarang'}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
