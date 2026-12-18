import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Image as ImageIcon,
  PauseCircle,
  PenTool,
  Plus,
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
import { GasingSoalItem, HasilGasingItem } from '../../types';
import { DriveImage } from '../DriveImage';
import { GasingAnnotationModal } from './GasingAnnotationModal';

interface GuruGasingTabProps {
  gasingSoal: GasingSoalItem[];
  hasilGasing: HasilGasingItem[];
  hideHasilGasingSiswa?: boolean;
  savingHideHasilGasing?: boolean;
  onToggleHideHasilGasing?: () => void;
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
  hideHasilGasingSiswa = true,
  savingHideHasilGasing = false,
  onToggleHideHasilGasing,
  onGasingSoalChange,
  onHasilGasingChange,
  onRefreshData,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'koreksi' | 'kelola'>('koreksi');
  const [statusFilter, setStatusFilter] = useState<'semua' | 'belum' | 'sudah'>('semua');
  const [saving, setSaving] = useState(false);
  const [togglingPkgId, setTogglingPkgId] = useState<string | null>(null);
  const [editingGasingId, setEditingGasingId] = useState<string | null>(null);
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

  const sudahDikoreksiCount = useMemo(
    () => deduplicatedHasil.filter((item) => String(item.Nilai_Guru ?? '').trim() !== '').length,
    [deduplicatedHasil]
  );
  const belumDikoreksiCount = deduplicatedHasil.length - sudahDikoreksiCount;

  const filteredSubmissions = useMemo(() => {
    return [...deduplicatedHasil]
      .sort((a, b) => String(b.Waktu).localeCompare(String(a.Waktu)))
      .filter((item) => {
        const sudah = String(item.Nilai_Guru ?? '').trim() !== '';
        if (statusFilter === 'belum') return !sudah;
        if (statusFilter === 'sudah') return sudah;
        return true;
      });
  }, [deduplicatedHasil, statusFilter]);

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
        `${pkg.Judul} kini berstatus ${nextStatus}.`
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

      const res = await gasPost<Record<string, unknown>>('gradeGasingGuru', {
        ID_Gasing: primaryId,
        Nilai_Guru: payload.nilaiGuru,
        Catatan_Guru: payload.catatanGuru,
        Status: 'Sudah Dikoreksi',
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
              Catatan_Guru: payload.catatanGuru,
              Status: 'Sudah Dikoreksi',
              ...(returnedUrls[0] ? { Link_Foto_Koreksi: returnedUrls[0] } : {}),
              targetFolder: '04_Aset_Soal_&_GASING/GASING_02_Sudah_Dinilai_Guru',
            }).catch(() => {})
          )
        );
      }

      const updatedItem: HasilGasingItem = {
        ...gradingItem,
        Nilai_Guru: payload.nilaiGuru,
        Catatan_Guru: payload.catatanGuru,
        Status: 'Sudah Dikoreksi',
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
                Catatan_Guru: payload.catatanGuru,
                Status: 'Sudah Dikoreksi',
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
        `Nilai ${payload.nilaiGuru} untuk ${namaSiswa} berhasil dikirim.`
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
                ? 'bg-[#0D9488] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(15,23,42,0.22)]'
                : 'bg-white text-[#334155] border-[#CBD5E1] shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:bg-slate-50'
            }`}
          >
            Koreksi Kiriman Siswa ({deduplicatedHasil.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('kelola')}
            className={`tab-capsule px-4 py-2 text-xs sm:text-sm font-bold ${
              subTab === 'kelola'
                ? 'bg-[#059669] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(15,23,42,0.22)]'
                : 'bg-white text-[#334155] border-[#CBD5E1] shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:bg-slate-50'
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
                ? 'bg-[#0D9488] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(15,23,42,0.22)]'
                : 'bg-white text-[#334155] border-[#CBD5E1] shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:bg-slate-50'
            }`}
          >
            Semua ({deduplicatedHasil.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('koreksi');
              setStatusFilter('belum');
            }}
            className={`tab-capsule inline-flex items-center gap-1.5 px-3.5 py-1.5 ${
              statusFilter === 'belum'
                ? 'bg-[#B45309] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(15,23,42,0.22)]'
                : 'bg-white text-[#334155] border-[#CBD5E1] shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:bg-slate-50'
            }`}
          >
            <Clock className={`w-3.5 h-3.5 ${statusFilter === 'belum' ? 'text-white' : 'text-[#B45309]'}`} />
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
                ? 'bg-[#059669] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(15,23,42,0.22)]'
                : 'bg-white text-[#334155] border-[#CBD5E1] shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:bg-slate-50'
            }`}
          >
            <CheckCircle2 className={`w-3.5 h-3.5 ${statusFilter === 'sudah' ? 'text-white' : 'text-[#059669]'}`} />
            <span>Sudah Dikoreksi: {sudahDikoreksiCount}</span>
          </button>
          {onToggleHideHasilGasing && (
            <button
              type="button"
              role="switch"
              aria-checked={!hideHasilGasingSiswa}
              disabled={savingHideHasilGasing}
              onClick={onToggleHideHasilGasing}
              title={
                hideHasilGasingSiswa
                  ? 'Klik untuk menampilkan hasil koreksi GASING ke halaman siswa'
                  : 'Klik untuk menyembunyikan hasil koreksi GASING dari halaman siswa'
              }
              className={`tab-capsule inline-flex items-center gap-1.5 px-3.5 py-1.5 transition-colors disabled:opacity-60 ${
                hideHasilGasingSiswa
                  ? 'bg-amber-50 text-amber-900 border-amber-300 shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:bg-amber-100/80'
                  : 'bg-[#059669] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(5,150,105,0.28)] hover:bg-[#047857]'
              }`}
            >
              {hideHasilGasingSiswa ? (
                <EyeOff className="w-3.5 h-3.5 text-amber-700" />
              ) : (
                <Eye className="w-3.5 h-3.5 text-white" />
              )}
              <span>
                {hideHasilGasingSiswa
                  ? 'Hasil Siswa: Disembunyikan'
                  : 'Tampilkan Hasil Koreksi GASING: AKTIF'}
              </span>
            </button>
          )}
        </div>
      </div>

      {subTab === 'koreksi' ? (
        <div key="gasing-sub-koreksi" className="surface-card rounded-2xl overflow-hidden animate-view-enter">
          {filteredSubmissions.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-600">
              {deduplicatedHasil.length === 0
                ? 'Belum ada siswa yang mengirimkan foto latihan GASING.'
                : 'Tidak ada kiriman pada filter status koreksi ini.'}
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
                                className="relative w-12 h-12 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 shrink-0 hover:border-emerald-500 transition-colors flex items-center justify-center"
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
                                className="relative w-12 h-12 rounded-lg overflow-hidden border-2 border-emerald-400 bg-emerald-50 shrink-0 hover:border-emerald-600 transition-colors flex items-center justify-center"
                              >
                                <DriveImage
                                  src={kUrl}
                                  alt={`Hasil koreksi ${namaSiswa || 'siswa'} ${kIdx + 1}`}
                                  className="w-full h-full object-cover"
                                  fallback={<CheckCircle2 className="w-4 h-4 text-emerald-600" />}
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
                                      className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:underline"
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
                                      className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:underline text-left"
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
                                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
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
                                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline text-left"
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
                              <span className="inline-flex items-center gap-1 font-mono font-bold text-emerald-700 tabular-nums">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {item.Nilai_Guru}
                              </span>
                              {item.Catatan_Guru && (
                                <p className="text-xs text-slate-500 truncate max-w-xs">
                                  {item.Catatan_Guru}
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-amber-700 font-medium">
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
                              className="btn-depth inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 border border-emerald-600 rounded-xl"
                            >
                              <PenTool className="w-3.5 h-3.5" />
                              <span>{sudahDinilai ? 'Edit Koreksi' : 'Corat-Coret & Nilai'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleDeleteHasilGasing(item)}
                              title="Hapus kiriman & file Drive"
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
          )}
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
                  className="text-xs font-medium text-sky-700 hover:underline"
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
                Judul Latihan <span className="text-rose-600">*</span>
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
              className="btn-depth w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 border border-emerald-600 rounded-xl disabled:opacity-50"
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
            <h2 className="text-base font-bold text-slate-900 mb-4">
              Daftar Paket Soal GASING ({gasingSoal.length})
            </h2>
            {gasingSoal.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">Belum ada paket soal GASING.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {gasingSoal.map((pkg, idx) => {
                  const pkgId = getGasingPackageId(pkg);
                  const rawSoal = extractGasingRawSoal(pkg);
                  const parsed = parseGasingQuestions(rawSoal);
                  const starCount = parsed.filter((q) => q.tipe === 'tantangan').length;
                  const isAktif = isSoalStatusAktif(pkg.Status);
                  const isToggling = togglingPkgId === pkgId;
                  return (
                    <div key={`${pkgId || 'gasing'}-${idx}`} className="py-4 flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          <span className="text-xs font-mono text-slate-500">{pkgId || '-'}</span>
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                              isAktif
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                : 'bg-slate-200/80 text-slate-700 border-slate-300'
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
                        <h3 className="text-sm font-bold text-slate-900">{pkg.Judul}</h3>
                        <p className="text-xs text-slate-600 mt-1 flex items-center gap-2">
                          <span>{parsed.length} butir soal</span>
                          {starCount > 0 && (
                            <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                              <Star className="w-3 h-3 fill-current" />
                              {starCount} tantangan
                            </span>
                          )}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={isToggling || saving}
                          onClick={() => handleToggleGasingStatus(pkg)}
                          className={`btn-depth px-2.5 py-1.5 rounded-xl text-xs font-bold border disabled:opacity-50 ${
                            isAktif
                              ? 'bg-white text-slate-700 border-slate-300 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200'
                              : 'bg-emerald-700 text-white border-emerald-600 hover:bg-emerald-800'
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
                          className="p-2 rounded-lg text-slate-600 hover:text-sky-700 hover:bg-sky-50"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteGasingSoal(pkg)}
                          disabled={saving}
                          title="Hapus paket GASING"
                          className="p-2 rounded-lg text-slate-600 hover:text-rose-700 hover:bg-rose-50"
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
    </div>
  );
};
