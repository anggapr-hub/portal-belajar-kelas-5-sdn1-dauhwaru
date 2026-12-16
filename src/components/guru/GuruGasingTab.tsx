import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  Image as ImageIcon,
  PenTool,
  Plus,
  Star,
  Trash2,
} from 'lucide-react';
import {
  deepPick,
  extractGasingInstruksi,
  extractGasingRawSoal,
  extractGoogleDriveId,
  formatGasingSoalForEdit,
  formatWaktuIndo,
  gasPost,
  getGasingHasilSyncKeys,
  getGasingPackageId,
  getGasingSoalSyncKeys,
  markItemsDeleted,
  parseGasingQuestions,
  resolveGasingFotoKoreksi,
  resolveGasingFotoSiswa,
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
  onGasingSoalChange,
  onHasilGasingChange,
  onRefreshData,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'koreksi' | 'kelola'>('koreksi');
  const [statusFilter, setStatusFilter] = useState<'semua' | 'belum' | 'sudah'>('semua');
  const [saving, setSaving] = useState(false);

  // Soal GASING form
  const [soalForm, setSoalForm] = useState({
    ID_Paket: '',
    Semester: 'Semester 1',
    Judul: '',
    Tahap: '',
    Status: 'Aktif',
    Instruksi: '',
    Daftar_Soal: '',
  });

  // Grade student submission modal state
  const [gradingItem, setGradingItem] = useState<HasilGasingItem | null>(null);

  const sudahDikoreksiCount = useMemo(
    () => hasilGasing.filter((item) => String(item.Nilai_Guru ?? '').trim() !== '').length,
    [hasilGasing]
  );
  const belumDikoreksiCount = hasilGasing.length - sudahDikoreksiCount;

  const filteredSubmissions = useMemo(() => {
    return [...hasilGasing]
      .sort((a, b) => String(b.Waktu).localeCompare(String(a.Waktu)))
      .filter((item) => {
        const sudah = String(item.Nilai_Guru ?? '').trim() !== '';
        if (statusFilter === 'belum') return !sudah;
        if (statusFilter === 'sudah') return sudah;
        return true;
      });
  }, [hasilGasing, statusFilter]);

  const resetSoalForm = () => {
    setSoalForm({
      ID_Paket: '',
      Semester: 'Semester 1',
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
      const idPaket = soalForm.ID_Paket.trim() || `GSG-${Date.now().toString().slice(-4)}`;
      const savedItem: GasingSoalItem = {
        ...soalForm,
        Judul: soalForm.Judul.trim(),
        ID_Paket: idPaket,
        ID_Soal: idPaket,
        id: idPaket,
        kode: idPaket,
        Instruksi: soalForm.Instruksi,
        Instruksi_Soal: soalForm.Instruksi,
        Daftar_Soal: soalForm.Daftar_Soal,
        Daftar_Soal_10_Plus_1: soalForm.Daftar_Soal,
      };
      await gasPost('upsertGasingSoal', savedItem);

      onGasingSoalChange?.((prev) => {
        const exists = prev.some((p) => getGasingPackageId(p) === idPaket);
        if (exists) {
          return prev.map((p) => (getGasingPackageId(p) === idPaket ? savedItem : p));
        }
        return [savedItem, ...prev];
      });

      onNotify('success', 'Paket GASING disimpan', soalForm.Judul.trim());
      resetSoalForm();
      await onRefreshData();
    } catch (err) {
      onNotify('error', 'Gagal menyimpan paket GASING', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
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
      const fotoSiswa = resolveGasingFotoSiswa(item);
      const fotoKoreksi = resolveGasingFotoKoreksi(item);
      const namaSiswa = resolveGasingNamaSiswa(item) || 'Siswa';
      const siswaFileId = extractGoogleDriveId(fotoSiswa) || '';
      const koreksiFileId = extractGoogleDriveId(fotoKoreksi) || '';
      const fileIds = [siswaFileId, koreksiFileId].filter(Boolean);
      const linkDrives = [fotoSiswa, fotoKoreksi].filter(Boolean);

      await gasPost('deleteGasingHasil', {
        id: item.ID_Gasing,
        ID_Gasing: item.ID_Gasing,
        kode: item.ID_Gasing,
        fileId: siswaFileId || koreksiFileId,
        koreksiFileId,
        fileIds,
        linkDrive: fotoSiswa || fotoKoreksi,
        Link_Drive: fotoSiswa || fotoKoreksi,
        Link_Foto_Drive: fotoSiswa,
        Link_Foto_Koreksi: fotoKoreksi,
        linkDrives,
        trashDriveFile: true,
      });

      markItemsDeleted('gasingHasil', getGasingHasilSyncKeys(item));
      onHasilGasingChange?.((prev) => prev.filter((h) => h.ID_Gasing !== item.ID_Gasing));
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
      const res = await gasPost<Record<string, unknown>>('gradeGasingGuru', {
        ID_Gasing: gradingItem.ID_Gasing,
        Nilai_Guru: payload.nilaiGuru,
        Catatan_Guru: payload.catatanGuru,
        Status: 'Sudah Dikoreksi',
        fileBase64: payload.fileBase64,
        fileName: payload.fileName,
        mimeType: payload.mimeType,
        targetFolder: '04_Aset_Soal_&_GASING/GASING_02_Sudah_Dinilai_Guru',
      });

      const returnedKoreksiUrl = String(
        deepPick(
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
        )
      ).trim();

      const resolvedKoreksiUrl =
        returnedKoreksiUrl ||
        payload.localPreviewDataUrl ||
        resolveGasingFotoKoreksi(gradingItem);

      const updatedItem: HasilGasingItem = {
        ...gradingItem,
        Nilai_Guru: payload.nilaiGuru,
        Catatan_Guru: payload.catatanGuru,
        Status: 'Sudah Dikoreksi',
        ...(resolvedKoreksiUrl
          ? {
              Link_Foto_Koreksi: resolvedKoreksiUrl,
              Foto_Koreksi_URL: resolvedKoreksiUrl,
            }
          : {}),
      };

      onHasilGasingChange?.((prev) =>
        prev.map((h) => (h.ID_Gasing === gradingItem.ID_Gasing ? updatedItem : h))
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
            Koreksi Kiriman Siswa ({hasilGasing.length})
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
            Semua ({hasilGasing.length})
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
        </div>
      </div>

      {subTab === 'koreksi' ? (
        <div className="surface-card rounded-2xl overflow-hidden">
          {filteredSubmissions.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-600">
              {hasilGasing.length === 0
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
                    <th className="py-3 px-4">Semester · Paket</th>
                    <th className="py-3 px-4">Foto Siswa &amp; Koreksi</th>
                    <th className="py-3 px-4">Status &amp; Nilai</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredSubmissions.map((item) => {
                    const noAbsen = resolveGasingNoAbsen(item);
                    const namaSiswa = resolveGasingNamaSiswa(item);
                    const fotoSiswa = resolveGasingFotoSiswa(item);
                    const fotoKoreksi = resolveGasingFotoKoreksi(item);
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
                          {item.Semester} · <span className="font-mono">{item.ID_Paket || '-'}</span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap items-center gap-3">
                            {fotoSiswa && (
                              <button
                                type="button"
                                onClick={() => setGradingItem(item)}
                                title="Klik untuk melihat & mengoreksi foto kiriman siswa"
                                className="w-12 h-12 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 shrink-0 hover:border-emerald-500 transition-colors flex items-center justify-center"
                              >
                                <DriveImage
                                  src={fotoSiswa}
                                  alt={`Foto kiriman ${namaSiswa || 'siswa'}`}
                                  className="w-full h-full object-cover"
                                  fallback={<ImageIcon className="w-4 h-4 text-slate-400" />}
                                />
                              </button>
                            )}
                            {fotoKoreksi && (
                              <button
                                type="button"
                                onClick={() => setGradingItem(item)}
                                title="Klik untuk melihat foto hasil koreksi guru"
                                className="w-12 h-12 rounded-lg overflow-hidden border-2 border-emerald-400 bg-emerald-50 shrink-0 hover:border-emerald-600 transition-colors flex items-center justify-center"
                              >
                                <DriveImage
                                  src={fotoKoreksi}
                                  alt={`Hasil koreksi ${namaSiswa || 'siswa'}`}
                                  className="w-full h-full object-cover"
                                  fallback={<CheckCircle2 className="w-4 h-4 text-emerald-600" />}
                                />
                              </button>
                            )}
                            <div className="flex flex-col gap-1">
                              {fotoSiswa ? (
                                <a
                                  href={toDriveFileOpenUrl(fotoSiswa)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:underline"
                                >
                                  <span>Foto Siswa</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              ) : (
                                <span className="text-xs text-slate-400">-</span>
                              )}
                              {fotoKoreksi && (
                                <a
                                  href={toDriveFileOpenUrl(fotoKoreksi)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
                                >
                                  <span>Hasil Coretan</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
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
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveGasingSoal}
            className="lg:col-span-5 surface-card rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">
                {soalForm.ID_Paket ? 'Edit Paket GASING' : 'Tambah Paket Soal GASING'}
              </h2>
              {soalForm.ID_Paket && (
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
                  value={soalForm.ID_Paket}
                  onChange={(e) => setSoalForm({ ...soalForm, ID_Paket: e.target.value })}
                  placeholder="Otomatis jika kosong"
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Semester</label>
                <select
                  value={soalForm.Semester}
                  onChange={(e) => setSoalForm({ ...soalForm, Semester: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="Semester 1">Semester 1</option>
                  <option value="Semester 2">Semester 2</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={soalForm.Status}
                onChange={(e) => setSoalForm({ ...soalForm, Status: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              >
                <option value="Aktif">Aktif</option>
                <option value="Nonaktif">Nonaktif</option>
              </select>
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
              <span>{saving ? 'Menyimpan...' : 'Simpan Paket GASING'}</span>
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
                  return (
                    <div key={`${pkgId || 'gasing'}-${idx}`} className="py-4 flex items-start justify-between gap-4">
                      <div>
                        <p className="text-xs text-slate-500 mb-1">
                          <span className="font-mono">{pkgId || '-'}</span> · {pkg.Semester} ·{' '}
                          {pkg.Status}
                        </p>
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
                          onClick={() =>
                            setSoalForm({
                              ID_Paket: pkgId,
                              Semester: pkg.Semester,
                              Judul: pkg.Judul,
                              Tahap: pkg.Tahap,
                              Status: pkg.Status,
                              Instruksi: extractGasingInstruksi(pkg),
                              Daftar_Soal: formatGasingSoalForEdit(rawSoal),
                            })
                          }
                          className="p-2 rounded-lg text-slate-600 hover:text-sky-700 hover:bg-sky-50"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteGasingSoal(pkg)}
                          disabled={saving}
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
