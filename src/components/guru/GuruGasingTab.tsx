import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  Image as ImageIcon,
  PauseCircle,
  PenTool,
  Plus,
  Search,
  Star,
  Trash2,
} from 'lucide-react';
import {
  deduplicateHasilGasing,
  deepPick,
  extractGasingInstruksi,
  extractGasingRawSoal,
  extractGoogleDriveId,
  formatGasingSoalForEdit,
  formatWaktuIndo,
  gasPost,
  getGasingBaseSubmissionId,
  getGasingHasilSyncKeys,
  getGasingPackageId,
  getGasingSoalSyncKeys,
  hasGasingStar100,
  isExternalHttpUrl,
  isLegacyGasingExampleId,
  isSoalStatusAktif,
  markItemsDeleted,
  parseGasingQuestions,
  parseMultiImageUrls,
  recordPendingSavedGasingHasil,
  recordPendingSavedGasingSoal,
  removePendingSavedGasingSoalByIds,
  resolveGasingFotoKoreksiList,
  resolveGasingFotoSiswaList,
  resolveGasingNamaSiswa,
  resolveGasingNoAbsen,
  toDriveFileOpenUrl,
} from '../../services/gasApi';
import { GasingSoalItem, HasilGasingItem, PengaturanData } from '../../types';
import { DriveImage } from '../DriveImage';
import { GasingExportModal } from '../GasingExportModal';
import { GasingAnnotationModal } from './GasingAnnotationModal';

interface GuruGasingTabProps {
  gasingSoal: GasingSoalItem[];
  hasilGasing: HasilGasingItem[];
  pengaturan?: PengaturanData;
  onGasingSoalChange?: (
    updater: GasingSoalItem[] | ((prev: GasingSoalItem[]) => GasingSoalItem[])
  ) => void;
  onHasilGasingChange?: (
    updater: HasilGasingItem[] | ((prev: HasilGasingItem[]) => HasilGasingItem[])
  ) => void;
  onRefreshData: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', title: string, description?: string) => void;
}

export const GuruGasingTab: React.FC<GuruGasingTabProps> = ({
  gasingSoal,
  hasilGasing,
  pengaturan,
  onGasingSoalChange,
  onHasilGasingChange,
  onRefreshData,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'koreksi' | 'kelola'>('koreksi');
  const [statusFilter, setStatusFilter] = useState<'semua' | 'belum' | 'sudah'>('semua');
  const [paketFilter, setPaketFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showMultiPaketRekap, setShowMultiPaketRekap] = useState<boolean>(false);
  const [saving, setSaving] = useState(false);
  const [togglingPkgId, setTogglingPkgId] = useState<string | null>(null);
  const [editingGasingId, setEditingGasingId] = useState<string | null>(null);
  const [selectedExportIds, setSelectedExportIds] = useState<string[]>([]);
  const [exportModalPackages, setExportModalPackages] = useState<GasingSoalItem[] | null>(null);
  const gasingFormRef = useRef<HTMLFormElement>(null);

  // Soal GASING form
  const [soalForm, setSoalForm] = useState({
    ID_Paket: '',
    Judul: '',
    Tahap: '',
    Status: 'Aktif',
    Instruksi: '',
    Daftar_Soal: '',
  });

  // Grade student submission modal state
  const [gradingItem, setGradingItem] = useState<HasilGasingItem | null>(null);

  const deduplicatedHasil = useMemo(() => deduplicateHasilGasing(hasilGasing), [hasilGasing]);

  const availablePaketOptions = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number }>();
    deduplicatedHasil.forEach((item) => {
      const raw = String(
        item.ID_Paket || (item as Record<string, unknown>).Paket_Soal || ''
      ).trim();
      if (!raw) return;
      const key = raw.toUpperCase();
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, { key, label: raw, count: 1 });
      }
    });
    const collator = new Intl.Collator('id', { numeric: true, sensitivity: 'base' });
    return Array.from(map.values()).sort((a, b) => collator.compare(a.label, b.label));
  }, [deduplicatedHasil]);

  const effectivePaketFilter =
    paketFilter !== 'ALL' && availablePaketOptions.some((p) => p.key === paketFilter)
      ? paketFilter
      : 'ALL';

  const paketScopedHasil = useMemo(() => {
    if (effectivePaketFilter === 'ALL') return deduplicatedHasil;
    return deduplicatedHasil.filter((item) => {
      const key = String(item.ID_Paket || (item as Record<string, unknown>).Paket_Soal || '')
        .trim()
        .toUpperCase();
      return key === effectivePaketFilter;
    });
  }, [deduplicatedHasil, effectivePaketFilter]);

  const sudahDikoreksiCount = useMemo(
    () => paketScopedHasil.filter((item) => String(item.Nilai_Guru ?? '').trim() !== '').length,
    [paketScopedHasil]
  );
  const belumDikoreksiCount = paketScopedHasil.length - sudahDikoreksiCount;

  const filteredSubmissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...paketScopedHasil]
      .sort((a, b) => String(b.Waktu).localeCompare(String(a.Waktu)))
      .filter((item) => {
        const sudah = String(item.Nilai_Guru ?? '').trim() !== '';
        if (statusFilter === 'belum' && sudah) return false;
        if (statusFilter === 'sudah' && !sudah) return false;
        if (q) {
          const nama = resolveGasingNamaSiswa(item);
          const absen = resolveGasingNoAbsen(item);
          const hay = `${nama} ${absen} ${item.ID_Paket || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }, [paketScopedHasil, statusFilter, searchQuery]);

  const multiPaketSummaryRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sorted = [...deduplicatedHasil].sort((a, b) =>
      String(b.Waktu).localeCompare(String(a.Waktu))
    );
    const map = new Map<
      string,
      {
        key: string;
        nama: string;
        absen: string;
        scores: Record<string, { display: string; num: number | null; isStar100: boolean }>;
      }
    >();
    sorted.forEach((item) => {
      const nama = resolveGasingNamaSiswa(item) || 'Siswa';
      const absen = resolveGasingNoAbsen(item) || '-';
      const pkgKey = String(item.ID_Paket || (item as Record<string, unknown>).Paket_Soal || '')
        .trim()
        .toUpperCase();
      if (!pkgKey) return;
      const studentKey = `${absen.trim().toLowerCase()}__${nama.trim().toLowerCase()}`;
      let entry = map.get(studentKey);
      if (!entry) {
        entry = { key: studentKey, nama, absen, scores: {} };
        map.set(studentKey, entry);
      }
      if (entry.scores[pkgKey]) return;
      const rawNilai = String(item.Nilai_Guru ?? '').trim();
      if (rawNilai === '') {
        entry.scores[pkgKey] = { display: 'Belum', num: null, isStar100: false };
      } else {
        const parsed = Number(rawNilai);
        const isStar100 = hasGasingStar100(item);
        entry.scores[pkgKey] = {
          display: isStar100 ? '100 ⭐' : rawNilai,
          num: Number.isFinite(parsed) ? parsed : null,
          isStar100,
        };
      }
    });
    return Array.from(map.values())
      .filter((row) => (!q ? true : `${row.nama} ${row.absen}`.toLowerCase().includes(q)))
      .sort((a, b) => {
        const numA = parseInt(a.absen, 10);
        const numB = parseInt(b.absen, 10);
        if (Number.isFinite(numA) && Number.isFinite(numB) && numA !== numB) return numA - numB;
        return a.nama.localeCompare(b.nama, 'id');
      });
  }, [deduplicatedHasil, searchQuery]);

  const resetSoalForm = () => {
    setEditingGasingId(null);
    setSoalForm({
      ID_Paket: '',
      Judul: '',
      Tahap: '',
      Status: 'Aktif',
      Instruksi: '',
      Daftar_Soal: '',
    });
  };

  const handleSaveGasingSoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!soalForm.Judul.trim()) {
      onNotify('warning', 'Judul paket GASING wajib diisi');
      return;
    }
    setSaving(true);
    try {
      const existingPkgIds = new Set(
        gasingSoal.map((p) => getGasingPackageId(p).toUpperCase()).filter(Boolean)
      );
      const generateSafePaketId = () => {
        let candidate = '';
        do {
          candidate = `GSG-${Math.floor(1000 + Math.random() * 9000)}`;
        } while (isLegacyGasingExampleId(candidate) || existingPkgIds.has(candidate.toUpperCase()));
        return candidate;
      };
      const idPaket =
        editingGasingId ||
        soalForm.ID_Paket.trim() ||
        generateSafePaketId();
      const normalizedStatus = isSoalStatusAktif(soalForm.Status) ? 'Aktif' : 'Tidak Aktif';
      const savedItem: GasingSoalItem = {
        Semester: 'Umum',
        Judul: soalForm.Judul.trim(),
        Tahap: soalForm.Tahap,
        Status: normalizedStatus,
        ID_Paket: idPaket,
        ID_Soal: idPaket,
        id: idPaket,
        kode: idPaket,
        Instruksi: soalForm.Instruksi,
        Instruksi_Soal: soalForm.Instruksi,
        Daftar_Soal: soalForm.Daftar_Soal,
        Daftar_Soal_10_Plus_1: soalForm.Daftar_Soal,
      };
      await gasPost('upsertGasingSoal', {
        ...savedItem,
        isEdit: editingGasingId !== null,
      });

      recordPendingSavedGasingSoal(savedItem);

      onGasingSoalChange?.((prev) => {
        const matchPkg = (p: GasingSoalItem) =>
          getGasingPackageId(p) === idPaket ||
          p.ID_Soal === idPaket ||
          p.ID_Paket === idPaket;
        const exists = prev.some(matchPkg);
        if (exists) {
          return prev.map((p) => (matchPkg(p) ? savedItem : p));
        }
        return [...prev, savedItem];
      });

      onNotify(
        'success',
        editingGasingId ? 'Paket GASING diperbarui' : 'Paket GASING disimpan',
        soalForm.Judul.trim()
      );
      resetSoalForm();
      await onRefreshData();
    } catch (err) {
      onNotify('error', 'Gagal menyimpan paket GASING', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleGasingStatus = async (pkg: GasingSoalItem) => {
    const pkgId = getGasingPackageId(pkg);
    if (!pkgId) return;
    const currentlyActive = isSoalStatusAktif(pkg.Status);
    const nextStatus = currentlyActive ? 'Tidak Aktif' : 'Aktif';
    setTogglingPkgId(pkgId);
    try {
      const rawSoal = extractGasingRawSoal(pkg);
      const instruksi = extractGasingInstruksi(pkg);
      const daftarStr = formatGasingSoalForEdit(rawSoal);
      const updatedItem: GasingSoalItem = {
        ...pkg,
        ID_Paket: pkgId,
        ID_Soal: pkgId,
        id: pkgId,
        kode: pkgId,
        Semester: pkg.Semester || 'Umum',
        Status: nextStatus,
        Instruksi: instruksi,
        Instruksi_Soal: instruksi,
        Daftar_Soal: daftarStr,
        Daftar_Soal_10_Plus_1: daftarStr,
      };
      await gasPost('upsertGasingSoal', { ...updatedItem, isEdit: true });
      recordPendingSavedGasingSoal(updatedItem);
      onGasingSoalChange?.((prev) =>
        prev.map((p) => (getGasingPackageId(p) === pkgId ? updatedItem : p))
      );
      onNotify(
        'success',
        nextStatus === 'Aktif' ? 'Paket GASING Diaktifkan' : 'Paket GASING Dinonaktifkan',
        nextStatus === 'Aktif'
          ? `${pkg.Judul} kini berstatus Aktif — hasil koreksi disembunyikan dari halaman siswa.`
          : `${pkg.Judul} kini berstatus Tidak Aktif — hasil koreksi otomatis dibuka ke halaman siswa.`
      );
      await onRefreshData();
    } catch (err) {
      onNotify(
        'error',
        'Gagal mengubah status paket GASING',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setTogglingPkgId(null);
    }
  };

  const handleDeleteGasingSoal = async (item: GasingSoalItem) => {
    const targetId = String(
      item.ID_Soal || item.id || item.kode || item.ID_Paket || ''
    ).trim();
    if (!targetId) {
      onNotify(
        'error',
        'ID paket tidak ditemukan',
        'Paket soal GASING ini tidak memiliki ID_Soal, id, atau kode yang valid untuk dihapus.'
      );
      return;
    }

    setSaving(true);
    try {
      await gasPost('deleteGasingSoal', {
        id: targetId,
        kode: targetId,
        ID_Soal: targetId,
        ID_Paket: targetId,
      });

      removePendingSavedGasingSoalByIds([targetId]);
      markItemsDeleted('gasingSoal', getGasingSoalSyncKeys(item));
      onGasingSoalChange?.((prev) =>
        prev.filter((p) => getGasingPackageId(p) !== targetId)
      );
      if (soalForm.ID_Paket.trim() === targetId) {
        resetSoalForm();
      }

      onNotify('success', 'Paket GASING dihapus', `Kode ${targetId} dihapus.`);
      await onRefreshData();
    } catch (err) {
      onNotify('error', 'Gagal menghapus paket GASING', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteHasilGasing = async (item: HasilGasingItem) => {
    setSaving(true);
    try {
      const fotoSiswaList = resolveGasingFotoSiswaList(item);
      const fotoSiswa = fotoSiswaList[0] || '';
      const fotoKoreksiList = resolveGasingFotoKoreksiList(item);
      const fotoKoreksi = fotoKoreksiList[0] || '';
      const namaSiswa = resolveGasingNamaSiswa(item) || 'Siswa';
      const siswaFileIds = fotoSiswaList.map((u) => extractGoogleDriveId(u) || '').filter(Boolean);
      const koreksiFileIds = fotoKoreksiList.map((u) => extractGoogleDriveId(u) || '').filter(Boolean);
      const koreksiFileId = koreksiFileIds[0] || '';
      const fileIds = [...siswaFileIds, ...koreksiFileIds].filter(Boolean);
      const linkDrives = [...fotoSiswaList, ...fotoKoreksiList].filter(Boolean);

      const idsToDelete = Array.from(
        new Set(
          [item.ID_Gasing, ...(Array.isArray(item._mergedIds) ? item._mergedIds : [])]
            .map((id) => String(id || '').trim())
            .filter(Boolean)
        )
      );

      for (let i = 0; i < idsToDelete.length; i += 1) {
        const targetId = idsToDelete[i];
        await gasPost('deleteGasingHasil', {
          id: targetId,
          ID_Gasing: targetId,
          kode: targetId,
          ...(i === 0
            ? {
                fileId: siswaFileIds[0] || koreksiFileId,
                koreksiFileId,
                fileIds,
                linkDrive: fotoSiswa || fotoKoreksi,
                Link_Drive: fotoSiswa || fotoKoreksi,
                Link_Foto_Drive: item.Link_Foto_Drive || fotoSiswa,
                Link_Foto_Koreksi: fotoKoreksi,
                linkDrives,
                trashDriveFile: true,
              }
            : { trashDriveFile: false }),
        });
      }

      const idDeleteSet = new Set(idsToDelete);
      const baseTarget = getGasingBaseSubmissionId(item.ID_Gasing);
      markItemsDeleted('gasingHasil', getGasingHasilSyncKeys(item));
      onHasilGasingChange?.((prev) =>
        prev.filter(
          (h) =>
            !idDeleteSet.has(String(h.ID_Gasing || '').trim()) &&
            getGasingBaseSubmissionId(h.ID_Gasing) !== baseTarget
        )
      );
      onNotify('success', 'Kiriman GASING dihapus', `Data ${namaSiswa} dan file Drive terkait telah dihapus.`);
      await onRefreshData();
    } catch (err) {
      onNotify('error', 'Gagal menghapus kiriman GASING', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleAnnotationSubmit = async (payload: {
    nilaiGuru: string;
    bintang100?: boolean;
    catatanGuru: string;
    fileBase64: string;
    fileName: string;
    mimeType: string;
    localPreviewDataUrl?: string;
  }) => {
    if (!gradingItem) return;
    setSaving(true);
    try {
      const namaSiswa = resolveGasingNamaSiswa(gradingItem) || 'Siswa';
      const primaryId = String(gradingItem.ID_Gasing || '').trim();
      const mergedIds = Array.from(
        new Set(
          [primaryId, ...(Array.isArray(gradingItem._mergedIds) ? gradingItem._mergedIds : [])]
            .map((id) => String(id || '').trim())
            .filter(Boolean)
        )
      );
      const isStar100 =
        payload.nilaiGuru.trim() !== '' &&
        Number(payload.nilaiGuru.trim()) === 100 &&
        Boolean(payload.bintang100);
      const statusText = isStar100 ? 'Sudah Dikoreksi ⭐' : 'Sudah Dikoreksi';

      const res = await gasPost<Record<string, unknown>>('gradeGasingGuru', {
        ID_Gasing: primaryId,
        Nilai_Guru: payload.nilaiGuru,
        Bintang_100: isStar100,
        Catatan_Guru: payload.catatanGuru,
        Status: statusText,
        fileBase64: payload.fileBase64,
        fileName: payload.fileName,
        mimeType: payload.mimeType,
        targetFolder: '04_Aset_Soal_&_GASING/GASING_02_Sudah_Dinilai_Guru',
      });

      const rawKoreksiFromServer = deepPick(
        res.data || res,
        [
          'Link_Foto_Koreksi',
          'link_foto_koreksi',
          'Foto_Koreksi_URL',
          'foto_koreksi',
          'hasil_koreksi',
          'url_koreksi',
          'koreksi_url',
          'Link_Drive',
          'File_URL',
          'url',
        ],
        ''
      );
      const returnedUrls = parseMultiImageUrls(rawKoreksiFromServer);
      const existingKoreksiList = resolveGasingFotoKoreksiList(gradingItem);
      const finalKoreksiUrls =
        returnedUrls.length > 0
          ? [returnedUrls[0]]
          : payload.localPreviewDataUrl
          ? [payload.localPreviewDataUrl]
          : existingKoreksiList;
      const unifiedKoreksiUrl = finalKoreksiUrls[0] || '';

      // Synchronize any legacy split helper rows (-P2, -P3) with the exact same single grade, note & correction URL
      const extraIds = mergedIds.filter((id) => id !== primaryId);
      if (extraIds.length > 0) {
        await Promise.all(
          extraIds.map((extraId) =>
            gasPost('gradeGasingGuru', {
              ID_Gasing: extraId,
              Nilai_Guru: payload.nilaiGuru,
              Bintang_100: isStar100,
              Catatan_Guru: payload.catatanGuru,
              Status: statusText,
              ...(returnedUrls[0] ? { Link_Foto_Koreksi: returnedUrls[0] } : {}),
              targetFolder: '04_Aset_Soal_&_GASING/GASING_02_Sudah_Dinilai_Guru',
            }).catch(() => {})
          )
        );
      }

      const updatedItem: HasilGasingItem = {
        ...gradingItem,
        Nilai_Guru: payload.nilaiGuru,
        Bintang_100: isStar100,
        Catatan_Guru: payload.catatanGuru,
        Status: statusText,
        ...(unifiedKoreksiUrl
          ? {
              Link_Foto_Koreksi: unifiedKoreksiUrl,
              Foto_Koreksi_URL: unifiedKoreksiUrl,
            }
          : {}),
      };

      recordPendingSavedGasingHasil(updatedItem);

      const mergedSet = new Set(mergedIds);
      const baseTarget = getGasingBaseSubmissionId(primaryId);
      onHasilGasingChange?.((prev) =>
        prev.map((h) =>
          mergedSet.has(String(h.ID_Gasing || '').trim()) ||
          getGasingBaseSubmissionId(h.ID_Gasing) === baseTarget
            ? {
                ...h,
                Nilai_Guru: payload.nilaiGuru,
                Bintang_100: isStar100,
                Catatan_Guru: payload.catatanGuru,
                Status: statusText,
                ...(unifiedKoreksiUrl
                  ? {
                      Link_Foto_Koreksi: unifiedKoreksiUrl,
                      Foto_Koreksi_URL: unifiedKoreksiUrl,
                    }
                  : {}),
              }
            : h
        )
      );

      onNotify(
        'success',
        'Koreksi GASING disimpan',
        `Nilai ${isStar100 ? '100 ⭐' : payload.nilaiGuru} untuk ${namaSiswa} berhasil dikirim.`
      );
      setGradingItem(null);
      await onRefreshData();
    } catch (err) {
      onNotify('error', 'Gagal menyimpan koreksi GASING', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 self-start">
          <button
            type="button"
            onClick={() => setSubTab('koreksi')}
            className={`tab-capsule px-4 py-2 text-xs sm:text-sm font-bold ${
              subTab === 'koreksi'
                ? 'bg-[#0F766E] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(15,118,110,0.22)]'
                : 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1] shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:bg-[#F8FAFC]'
            }`}
          >
            Koreksi Kiriman Siswa ({deduplicatedHasil.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('kelola')}
            className={`tab-capsule px-4 py-2 text-xs sm:text-sm font-bold ${
              subTab === 'kelola'
                ? 'bg-[#0F766E] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(15,118,110,0.22)]'
                : 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1] shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:bg-[#F8FAFC]'
            }`}
          >
            Kelola Paket Soal GASING ({gasingSoal.length})
          </button>
        </div>

        {/* Graded vs Ungraded Summary */}
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold tabular-nums">
          <button
            type="button"
            onClick={() => {
              setSubTab('koreksi');
              setStatusFilter('semua');
            }}
            className={`tab-capsule px-3.5 py-1.5 ${
              statusFilter === 'semua'
                ? 'bg-[#0F766E] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(15,118,110,0.22)]'
                : 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1] shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:bg-[#F8FAFC]'
            }`}
          >
            Semua ({paketScopedHasil.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('koreksi');
              setStatusFilter('belum');
            }}
            className={`tab-capsule inline-flex items-center gap-1.5 px-3.5 py-1.5 ${
              statusFilter === 'belum'
                ? 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A] shadow-[0_2px_6px_rgba(180,83,9,0.12)]'
                : 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1] shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:bg-[#F8FAFC]'
            }`}
          >
            <Clock className="w-3.5 h-3.5 text-[#B45309]" />
            <span>Belum Dikoreksi: {belumDikoreksiCount}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('koreksi');
              setStatusFilter('sudah');
            }}
            className={`tab-capsule inline-flex items-center gap-1.5 px-3.5 py-1.5 ${
              statusFilter === 'sudah'
                ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0] shadow-[0_2px_6px_rgba(4,120,87,0.12)]'
                : 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1] shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:bg-[#F8FAFC]'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-[#047857]" />
            <span>Sudah Dikoreksi: {sudahDikoreksiCount}</span>
          </button>
        </div>
      </div>

      {subTab === 'koreksi' ? (
        <div key="gasing-sub-koreksi" className="space-y-4 animate-view-enter">
          <div className="surface-card rounded-2xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama siswa, absen, atau kode paket..."
                  className="w-full pl-10 pr-4 py-2 text-sm bg-slate-50 border border-[#CBD5E1] rounded-xl focus:outline-none focus:border-[#0F766E] focus:bg-white"
                />
              </div>
              {availablePaketOptions.length > 0 && multiPaketSummaryRows.length > 0 && (
                <button
                  type="button"
                  aria-expanded={showMultiPaketRekap}
                  onClick={() => setShowMultiPaketRekap((v) => !v)}
                  className={`px-3 py-2 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap self-start sm:self-auto ${
                    showMultiPaketRekap
                      ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                      : 'bg-white text-[#0F172A] border-[#CBD5E1] hover:bg-slate-50'
                  }`}
                >
                  {showMultiPaketRekap
                    ? 'Tutup Rekap Paket'
                    : `Rekap Multi-Paket (${multiPaketSummaryRows.length} siswa)`}
                </button>
              )}
            </div>

            {availablePaketOptions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100" role="group" aria-label="Filter paket GASING guru">
                <button
                  type="button"
                  aria-pressed={effectivePaketFilter === 'ALL'}
                  onClick={() => setPaketFilter('ALL')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap tabular-nums ${
                    effectivePaketFilter === 'ALL'
                      ? 'bg-[#0F766E] text-white border-[#0F766E]'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-[#ECFDF5] hover:border-[#A7F3D0] hover:text-[#047857]'
                  }`}
                >
                  Semua Paket ({deduplicatedHasil.length})
                </button>
                {availablePaketOptions.map((pkg) => {
                  const active = effectivePaketFilter === pkg.key;
                  return (
                    <button
                      key={pkg.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setPaketFilter(pkg.key)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border font-mono transition-colors whitespace-nowrap tabular-nums ${
                        active
                          ? 'bg-[#0F766E] text-white border-[#0F766E]'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-[#ECFDF5] hover:border-[#A7F3D0] hover:text-[#047857]'
                      }`}
                    >
                      {pkg.label} ({pkg.count})
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {showMultiPaketRekap && multiPaketSummaryRows.length > 0 && (
            <div className="surface-card rounded-2xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 bg-[#F4F7F6] flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#0F172A]">
                  Rekap Nilai Siswa per Paket ({availablePaketOptions.length} Paket)
                </h3>
                <span className="text-[11px] font-medium text-slate-500">
                  Rata-rata dihitung dari paket yang sudah dikoreksi.
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-2.5 px-4 whitespace-nowrap">Absen · Nama Siswa</th>
                      {availablePaketOptions.map((pkg) => (
                        <th key={pkg.key} className="py-2.5 px-3 text-center font-mono whitespace-nowrap">
                          {pkg.label}
                        </th>
                      ))}
                      <th className="py-2.5 px-4 text-center whitespace-nowrap">Rata-Rata</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {multiPaketSummaryRows.map((row) => {
                      const nums = availablePaketOptions
                        .map((pkg) => row.scores[pkg.key]?.num)
                        .filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
                      const avg = nums.length > 0 ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
                      return (
                        <tr key={row.key} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-4 font-semibold text-slate-900 whitespace-nowrap">
                            <span className="font-mono text-slate-500 mr-1.5">#{row.absen}</span>
                            {row.nama}
                          </td>
                          {availablePaketOptions.map((pkg) => {
                            const cell = row.scores[pkg.key];
                            if (!cell) {
                              return (
                                <td key={pkg.key} className="py-2.5 px-3 text-center text-slate-400">
                                  -
                                </td>
                              );
                            }
                            if (cell.num === null) {
                              return (
                                <td key={pkg.key} className="py-2.5 px-3 text-center whitespace-nowrap">
                                  <span className="text-[11px] font-bold text-[#B45309]">
                                    Belum Dikoreksi
                                  </span>
                                </td>
                              );
                            }
                            return (
                              <td key={pkg.key} className="py-2.5 px-3 text-center font-mono font-bold tabular-nums whitespace-nowrap">
                                <span
                                  className={
                                    cell.isStar100 ? 'text-[#92400E]' : 'text-[#047857]'
                                  }
                                >
                                  {cell.display}
                                </span>
                              </td>
                            );
                          })}
                          <td className="py-2.5 px-4 text-center font-mono font-extrabold text-[#0F172A] tabular-nums whitespace-nowrap">
                            {avg === null ? '-' : Number.isInteger(avg) ? String(avg) : avg.toFixed(1)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="surface-card rounded-2xl overflow-hidden">
          {filteredSubmissions.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-600">
              {deduplicatedHasil.length === 0
                ? 'Belum ada siswa yang mengirimkan foto latihan GASING.'
                : 'Tidak ada kiriman pada filter status/paket ini.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Waktu</th>
                    <th className="py-3 px-4">Absen · Nama Siswa</th>
                    <th className="py-3 px-4">Paket</th>
                    <th className="py-3 px-4">Foto Siswa &amp; Koreksi</th>
                    <th className="py-3 px-4">Status &amp; Nilai</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredSubmissions.map((item) => {
                    const noAbsen = resolveGasingNoAbsen(item);
                    const namaSiswa = resolveGasingNamaSiswa(item);
                    const fotoSiswaList = resolveGasingFotoSiswaList(item);
                    const fotoKoreksiList = resolveGasingFotoKoreksiList(item);
                    const sudahDinilai = String(item.Nilai_Guru ?? '').trim() !== '';
                    return (
                      <tr key={item.ID_Gasing} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                          {formatWaktuIndo(item.Waktu)}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-900">
                          <span className="font-mono text-slate-500 mr-1.5">
                            #{noAbsen || '-'}
                          </span>
                          <span>{namaSiswa || '-'}</span>
                        </td>
                        <td className="py-3 px-4 text-slate-600">
                          <span className="font-mono">{item.ID_Paket || '-'}</span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap items-center gap-2.5">
                            {fotoSiswaList.map((fotoUrl, photoIdx) => (
                              <button
                                key={`${item.ID_Gasing}-thumb-${photoIdx}`}
                                type="button"
                                onClick={() => setGradingItem(item)}
                                title={`Klik untuk melihat & mengoreksi lembar ${photoIdx + 1}`}
                                className="relative w-12 h-12 rounded-lg overflow-hidden border border-[#CBD5E1] bg-slate-100 shrink-0 hover:border-[#0F766E] transition-colors flex items-center justify-center"
                              >
                                <DriveImage
                                  src={fotoUrl}
                                  alt={`Foto lembar ${photoIdx + 1} ${namaSiswa || 'siswa'}`}
                                  className="w-full h-full object-cover"
                                  fallback={<ImageIcon className="w-4 h-4 text-slate-400" />}
                                />
                                {fotoSiswaList.length > 1 && (
                                  <span className="absolute bottom-0.5 right-0.5 px-1 rounded bg-slate-900/75 text-white text-[9px] font-bold">
                                    {photoIdx + 1}
                                  </span>
                                )}
                              </button>
                            ))}
                            {fotoKoreksiList.map((kUrl, kIdx) => (
                              <button
                                key={`${item.ID_Gasing}-kthumb-${kIdx}`}
                                type="button"
                                onClick={() => setGradingItem(item)}
                                title={`Klik untuk melihat foto hasil koreksi guru${fotoKoreksiList.length > 1 ? ` lembar ${kIdx + 1}` : ''}`}
                                className="relative w-12 h-12 rounded-lg overflow-hidden border-2 border-[#A7F3D0] bg-[#ECFDF5] shrink-0 hover:border-[#047857] transition-colors flex items-center justify-center"
                              >
                                <DriveImage
                                  src={kUrl}
                                  alt={`Hasil koreksi ${namaSiswa || 'siswa'} ${kIdx + 1}`}
                                  className="w-full h-full object-cover"
                                  fallback={<CheckCircle2 className="w-4 h-4 text-[#047857]" />}
                                />
                              </button>
                            ))}
                            <div className="flex flex-col gap-1">
                              {fotoSiswaList.length > 0 ? (
                                fotoSiswaList.map((fotoUrl, photoIdx) =>
                                  isExternalHttpUrl(fotoUrl) ? (
                                    <a
                                      key={`${item.ID_Gasing}-lnk-${photoIdx}`}
                                      href={toDriveFileOpenUrl(fotoUrl)}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:underline"
                                    >
                                      <span>
                                        {fotoSiswaList.length > 1
                                          ? `Lembar ${photoIdx + 1}`
                                          : 'Foto Siswa'}
                                      </span>
                                      <ExternalLink className="w-3 h-3" />
                                    </a>
                                  ) : (
                                    <button
                                      key={`${item.ID_Gasing}-lnk-${photoIdx}`}
                                      type="button"
                                      onClick={() => setGradingItem(item)}
                                      className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:underline text-left"
                                    >
                                      <span>
                                        {fotoSiswaList.length > 1
                                          ? `Lembar ${photoIdx + 1}`
                                          : 'Foto Siswa'}
                                      </span>
                                    </button>
                                  )
                                )
                              ) : (
                                <span className="text-xs text-slate-400">-</span>
                              )}
                              {fotoKoreksiList.map((kUrl, kIdx) =>
                                isExternalHttpUrl(kUrl) ? (
                                  <a
                                    key={`${item.ID_Gasing}-klnk-${kIdx}`}
                                    href={toDriveFileOpenUrl(kUrl)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-xs font-medium text-[#047857] hover:underline"
                                    >
                                      <span>
                                        {fotoKoreksiList.length > 1
                                          ? `Hasil Coretan ${kIdx + 1}`
                                          : 'Hasil Coretan'}
                                      </span>
                                      <ExternalLink className="w-3 h-3" />
                                    </a>
                                  ) : (
                                    <button
                                      key={`${item.ID_Gasing}-klnk-${kIdx}`}
                                      type="button"
                                      onClick={() => setGradingItem(item)}
                                      className="inline-flex items-center gap-1 text-xs font-medium text-[#047857] hover:underline text-left"
                                  >
                                    <span>
                                      {fotoKoreksiList.length > 1
                                        ? `Hasil Coretan ${kIdx + 1}`
                                        : 'Hasil Coretan'}
                                    </span>
                                  </button>
                                )
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          {sudahDinilai ? (
                            <div>
                              {hasGasingStar100(item) ? (
                                <span
                                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#FEF3C7] border-2 border-[#D97706] text-sm font-mono font-extrabold text-[#78350F] tabular-nums whitespace-nowrap shrink-0 shadow-xs"
                                  title="Nilai 100 ⭐ (Benar semua termasuk soal tantangan)"
                                >
                                  <CheckCircle2 className="w-4 h-4 text-[#B45309] shrink-0" />
                                  <span>100 ⭐</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#ECFDF5] border border-[#10B981] text-sm font-mono font-extrabold text-[#065F46] tabular-nums whitespace-nowrap shrink-0">
                                  <CheckCircle2 className="w-4 h-4 text-[#047857] shrink-0" />
                                  <span>{item.Nilai_Guru}</span>
                                </span>
                              )}
                              {item.Catatan_Guru && (
                                <p className="text-xs text-slate-500 truncate max-w-xs">
                                  {item.Catatan_Guru}
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-[#B45309] font-medium">
                              <Clock className="w-3.5 h-3.5" />
                              Belum Dikoreksi
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setGradingItem(item)}
                              className="btn-depth inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-[#0F766E] hover:bg-[#115E59] border border-transparent rounded-xl"
                            >
                              <PenTool className="w-3.5 h-3.5" />
                              <span>{sudahDinilai ? 'Edit Koreksi' : 'Corat-Coret & Nilai'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleDeleteHasilGasing(item)}
                              title="Hapus kiriman & file Drive"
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
          )}
          </div>
        </div>
      ) : (
        <div key="gasing-sub-kelola" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start animate-view-enter">
          <form
            ref={gasingFormRef}
            onSubmit={handleSaveGasingSoal}
            className="lg:col-span-5 surface-card rounded-2xl p-6 space-y-4 scroll-mt-24"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">
                {editingGasingId ? 'Edit Paket GASING' : 'Tambah Paket Soal GASING'}
              </h2>
              {editingGasingId && (
                <button
                  type="button"
                  onClick={resetSoalForm}
                  className="text-xs font-medium text-[#0F766E] hover:underline"
                >
                  Buat Baru
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Kode Paket</label>
                <input
                  type="text"
                  readOnly={editingGasingId !== null}
                  value={soalForm.ID_Paket}
                  onChange={(e) => setSoalForm({ ...soalForm, ID_Paket: e.target.value })}
                  placeholder="Otomatis jika kosong"
                  className={`w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg ${
                    editingGasingId !== null ? 'text-slate-600 cursor-not-allowed' : ''
                  }`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Status Paket</label>
                <select
                  value={soalForm.Status}
                  onChange={(e) => setSoalForm({ ...soalForm, Status: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="Aktif">Aktif</option>
                  <option value="Tidak Aktif">Tidak Aktif</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Judul Latihan <span className="text-[#B91C1C]">*</span>
              </label>
              <input
                type="text"
                required
                value={soalForm.Judul}
                onChange={(e) => setSoalForm({ ...soalForm, Judul: e.target.value })}
                placeholder="Contoh: Perkalian 2 Digit Cepat"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Instruksi</label>
              <input
                type="text"
                value={soalForm.Instruksi}
                onChange={(e) => setSoalForm({ ...soalForm, Instruksi: e.target.value })}
                placeholder="Petunjuk pengerjaan di buku tulis..."
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Daftar Soal (1 soal per baris; awali dengan ★ untuk Soal Tantangan)
              </label>
              <textarea
                rows={6}
                value={soalForm.Daftar_Soal}
                onChange={(e) => setSoalForm({ ...soalForm, Daftar_Soal: e.target.value })}
                placeholder={'1. 24 x 13 = ...\n2. 35 x 14 = ...\n★ 125 x 24 = ...'}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="btn-depth w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold text-white bg-[#0F766E] hover:bg-[#115E59] border border-transparent rounded-xl disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>
                {saving
                  ? 'Menyimpan...'
                  : editingGasingId
                  ? 'Perbarui Paket GASING'
                  : 'Simpan Paket GASING'}
              </span>
            </button>
          </form>

          <div className="lg:col-span-7 surface-card rounded-2xl p-6">
            <div className="mb-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Daftar Paket Soal GASING ({gasingSoal.length})
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Menonaktifkan paket otomatis membuka hasil koreksinya ke halaman siswa; mengaktifkannya kembali menyembunyikan hasilnya.
                </p>
              </div>
              {gasingSoal.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer select-none px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100">
                    <input
                      type="checkbox"
                      checked={
                        gasingSoal.length > 0 &&
                        selectedExportIds.length === gasingSoal.length
                      }
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedExportIds(
                            gasingSoal.map((p, i) => getGasingPackageId(p) || `idx-${i}`)
                          );
                        } else {
                          setSelectedExportIds([]);
                        }
                      }}
                      className="rounded border-[#CBD5E1] text-[#0F766E] focus:ring-[#0F766E]"
                    />
                    <span>Pilih Semua</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const chosen =
                        selectedExportIds.length > 0
                          ? gasingSoal.filter((p, i) =>
                              selectedExportIds.includes(getGasingPackageId(p) || `idx-${i}`)
                            )
                          : gasingSoal;
                      if (chosen.length === 0) return;
                      setExportModalPackages(chosen);
                    }}
                    className="btn-depth inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-white bg-[#0F766E] hover:bg-[#115E59] border border-transparent"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>
                      {selectedExportIds.length > 0
                        ? `Unduh Paket Terpilih (${selectedExportIds.length})`
                        : `Unduh Semua Paket (${gasingSoal.length})`}
                    </span>
                  </button>
                </div>
              )}
            </div>
            {gasingSoal.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">Belum ada paket soal GASING.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {gasingSoal.map((pkg, idx) => {
                  const pkgId = getGasingPackageId(pkg);
                  const selectKey = pkgId || `idx-${idx}`;
                  const isChecked = selectedExportIds.includes(selectKey);
                  const rawSoal = extractGasingRawSoal(pkg);
                  const parsed = parseGasingQuestions(rawSoal);
                  const starCount = parsed.filter((q) => q.tipe === 'tantangan').length;
                  const isAktif = isSoalStatusAktif(pkg.Status);
                  const isToggling = togglingPkgId === pkgId;
                  return (
                    <div
                      key={`${pkgId || 'gasing'}-${idx}`}
                      className="py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                    >
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            setSelectedExportIds((prev) =>
                              e.target.checked
                                ? Array.from(new Set([...prev, selectKey]))
                                : prev.filter((k) => k !== selectKey)
                            );
                          }}
                          aria-label={`Pilih paket ${pkg.Judul}`}
                          className="mt-1 rounded border-[#CBD5E1] text-[#0F766E] focus:ring-[#0F766E] shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 mb-1">
                            <span className="text-xs font-mono text-slate-500">{pkgId || '-'}</span>
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                                isAktif
                                  ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                                  : 'bg-slate-100 text-slate-600 border-[#CBD5E1]'
                              }`}
                            >
                              {isAktif ? (
                                <CheckCircle2 className="w-3 h-3" />
                              ) : (
                                <PauseCircle className="w-3 h-3" />
                              )}
                              <span>{isAktif ? 'Aktif' : 'Tidak Aktif'}</span>
                            </span>
                          </div>
                          <h3 className="text-sm font-bold text-slate-900 break-words">{pkg.Judul}</h3>
                          <p className="text-xs text-slate-600 mt-1 flex flex-wrap items-center gap-2">
                            <span>{parsed.length} butir soal</span>
                            {starCount > 0 && (
                              <span className="inline-flex items-center gap-1 text-[#B45309] font-medium">
                                <Star className="w-3 h-3 fill-current" />
                                {starCount} tantangan
                              </span>
                            )}
                          </p>
                          <p className={`text-[11px] mt-1 font-medium ${isAktif ? 'text-[#B45309]' : 'text-[#047857]'}`}>
                            {isAktif
                              ? 'Hasil koreksi disembunyikan di halaman siswa — nonaktifkan paket untuk merilis.'
                              : 'Hasil koreksi terbuka otomatis di halaman siswa — aktifkan untuk menyembunyikan.'}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setExportModalPackages([pkg])}
                          title="Unduh paket soal ini (TXT / JSON / Cetak PDF)"
                          className="btn-depth inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold border bg-[#FFFFFF] text-[#0F172A] border-[#CBD5E1] hover:bg-[#F8FAFC]"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Unduh</span>
                        </button>
                        <button
                          type="button"
                          disabled={isToggling || saving}
                          onClick={() => handleToggleGasingStatus(pkg)}
                          title={
                            isAktif
                              ? 'Nonaktifkan paket ini untuk otomatis membuka hasil koreksinya ke siswa'
                              : 'Aktifkan paket ini untuk kembali menyembunyikan hasil koreksinya dari siswa'
                          }
                          className={`btn-depth px-2.5 py-1.5 rounded-xl text-xs font-bold border disabled:opacity-50 ${
                            isAktif
                              ? 'bg-[#FFFFFF] text-[#0F172A] border-[#CBD5E1] hover:bg-[#FEF2F2] hover:text-[#B91C1C] hover:border-[#FECACA]'
                              : 'bg-[#0F766E] text-white border-transparent hover:bg-[#115E59]'
                          }`}
                        >
                          {isToggling ? '...' : isAktif ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingGasingId(pkgId);
                            setSoalForm({
                              ID_Paket: pkgId,
                              Judul: pkg.Judul || '',
                              Tahap: pkg.Tahap || '',
                              Status: isAktif ? 'Aktif' : 'Tidak Aktif',
                              Instruksi: extractGasingInstruksi(pkg),
                              Daftar_Soal: formatGasingSoalForEdit(rawSoal),
                            });
                            window.setTimeout(() => {
                              gasingFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                            }, 40);
                          }}
                          title="Edit paket GASING"
                          className="p-2 rounded-lg text-slate-600 hover:text-[#0F766E] hover:bg-[#ECFDF5]"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteGasingSoal(pkg)}
                          disabled={saving}
                          title="Hapus paket GASING"
                          className="p-2 rounded-lg text-slate-600 hover:text-[#B91C1C] hover:bg-[#FEF2F2]"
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
        </div>
      )}

      {/* Interactive Mouse / Pen-Touch / Touch Annotation & Grading Modal */}
      {gradingItem && (
        <GasingAnnotationModal
          item={gradingItem}
          saving={saving}
          onClose={() => setGradingItem(null)}
          onSubmit={handleAnnotationSubmit}
        />
      )}

      {exportModalPackages && (
        <GasingExportModal
          packages={exportModalPackages}
          pengaturan={pengaturan}
          onClose={() => setExportModalPackages(null)}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};
