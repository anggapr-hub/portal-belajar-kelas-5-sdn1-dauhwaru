import React, { useMemo, useState } from 'react';
import { BookOpen, Edit3, FileQuestion, Image as ImageIcon, Plus, Trash2, Upload } from 'lucide-react';
import { DEFAULT_MAPEL_LIST, JENIS_TES_OPTIONS, getMapelLabel } from '../../constants';
import {
  extractGoogleDriveId,
  fileToBase64,
  gasPost,
  getMateriSyncKeys,
  getSoalSyncKeys,
  isNonPgTipe,
  markItemsDeleted,
  normalizeMapelCode,
  normalizePaketSoal,
} from '../../services/gasApi';
import { MateriItem, SoalItem } from '../../types';
import { DriveImage } from '../DriveImage';

interface GuruMateriSoalTabProps {
  mode: 'materi' | 'soal';
  materi: MateriItem[];
  soal: SoalItem[];
  daftarMapel: string[];
  onMateriChange?: (updater: MateriItem[] | ((prev: MateriItem[]) => MateriItem[])) => void;
  onSoalChange?: (updater: SoalItem[] | ((prev: SoalItem[]) => SoalItem[])) => void;
  onRefreshData: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', title: string, description?: string) => void;
}

function parseKisiParts(kisiStr: string): { cp: string; tp: string; indikator: string; level: string } {
  const parts = { cp: '', tp: '', indikator: '', level: '' };
  if (!kisiStr.includes('|') && !kisiStr.toLowerCase().includes('indikator:')) {
    parts.indikator = kisiStr;
    return parts;
  }
  kisiStr.split('|').forEach((seg) => {
    const trimmed = seg.trim();
    if (/^CP\s*:/i.test(trimmed)) parts.cp = trimmed.replace(/^CP\s*:/i, '').trim();
    else if (/^TP\s*:/i.test(trimmed)) parts.tp = trimmed.replace(/^TP\s*:/i, '').trim();
    else if (/^Indikator\s*:/i.test(trimmed)) parts.indikator = trimmed.replace(/^Indikator\s*:/i, '').trim();
    else if (/^Level\s*:/i.test(trimmed)) parts.level = trimmed.replace(/^Level\s*:/i, '').trim();
  });
  return parts;
}

function buildKisiString(parts: { cp: string; tp: string; indikator: string; level: string }): string {
  const segs: string[] = [];
  if (parts.cp.trim()) segs.push(`CP: ${parts.cp.trim()}`);
  if (parts.tp.trim()) segs.push(`TP: ${parts.tp.trim()}`);
  if (parts.indikator.trim()) segs.push(`Indikator: ${parts.indikator.trim()}`);
  if (parts.level.trim()) segs.push(`Level: ${parts.level.trim()}`);
  return segs.join(' | ');
}

export const GuruMateriSoalTab: React.FC<GuruMateriSoalTabProps> = ({
  mode,
  materi,
  soal,
  daftarMapel,
  onMateriChange,
  onSoalChange,
  onRefreshData,
  onNotify,
}) => {
  const mapelOptions = daftarMapel.length > 0 ? daftarMapel : DEFAULT_MAPEL_LIST;
  const [selectedMapel, setSelectedMapel] = useState<string>(mapelOptions[0]);
  const [saving, setSaving] = useState(false);

  // Materi Form State
  const [materiForm, setMateriForm] = useState({
    ID_Materi: '',
    Semester: 'Semester 1',
    Topik: '',
    Judul_Materi: '',
    Ringkasan_Materi: '',
    Isi_Materi: '',
    Video_URL: '',
    Dokumen_URL: '',
    Status: 'Aktif',
  });
  const [materiFile, setMateriFile] = useState<File | null>(null);

  // Soal Form State
  const [soalForm, setSoalForm] = useState({
    ID_Soal: '',
    Semester: 'Semester 1',
    Jenis_Tes: 'UH',
    Paket_Soal: 'Paket 1',
    Bab_Topik: '',
    Status: 'Aktif',
    Tipe_Soal: 'PG',
    Pertanyaan: '',
    Gambar_URL: '',
    Opsi_A: '',
    Opsi_B: '',
    Opsi_C: '',
    Opsi_D: '',
    Kunci_Jawaban: 'A',
    Kisi_Kisi: '',
    Bobot: 1,
  });
  const [soalImageFile, setSoalImageFile] = useState<File | null>(null);
  const [showKisiHelper, setShowKisiHelper] = useState(false);

  const filteredMateri = useMemo(
    () => materi.filter((m) => normalizeMapelCode(m.Mapel) === normalizeMapelCode(selectedMapel)),
    [materi, selectedMapel]
  );

  const filteredSoal = useMemo(
    () => soal.filter((s) => normalizeMapelCode(s.Mapel) === normalizeMapelCode(selectedMapel)),
    [soal, selectedMapel]
  );

  const resetMateriForm = () => {
    setMateriForm({
      ID_Materi: '',
      Semester: 'Semester 1',
      Topik: '',
      Judul_Materi: '',
      Ringkasan_Materi: '',
      Isi_Materi: '',
      Video_URL: '',
      Dokumen_URL: '',
      Status: 'Aktif',
    });
    setMateriFile(null);
  };

  const resetSoalForm = (preserveContext = false) => {
    setSoalForm((prev) => ({
      ID_Soal: '',
      Semester: preserveContext ? prev.Semester : 'Semester 1',
      Jenis_Tes: preserveContext ? prev.Jenis_Tes : 'UH',
      Paket_Soal: preserveContext ? prev.Paket_Soal : 'Paket 1',
      Bab_Topik: preserveContext ? prev.Bab_Topik : '',
      Status: 'Aktif',
      Tipe_Soal: preserveContext ? prev.Tipe_Soal : 'PG',
      Pertanyaan: '',
      Gambar_URL: '',
      Opsi_A: '',
      Opsi_B: '',
      Opsi_C: '',
      Opsi_D: '',
      Kunci_Jawaban: preserveContext && isNonPgTipe(prev.Tipe_Soal) ? '' : 'A',
      Kisi_Kisi: '',
      Bobot: 1,
    }));
    setSoalImageFile(null);
  };

  const handleSaveMateri = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!materiForm.Judul_Materi.trim()) {
      onNotify('warning', 'Judul materi wajib diisi');
      return;
    }
    setSaving(true);
    try {
      const activeMapel = normalizeMapelCode(selectedMapel);
      const id =
        materiForm.ID_Materi.trim() ||
        `MTR-${activeMapel.slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-4)}`;

      let fileFields: Record<string, string> = {};
      if (materiFile) {
        const enc = await fileToBase64(materiFile);
        fileFields = {
          fileBase64: enc.base64,
          fileName: enc.fileName,
          mimeType: enc.mimeType,
          targetFolder: '03_Materi_Pembelajaran',
        };
      }

      const payload = {
        ID_Materi: id,
        id,
        kode: id,
        Semester: materiForm.Semester,
        semester: materiForm.Semester,
        Mapel: activeMapel,
        mapel: activeMapel,
        mata_pelajaran: activeMapel,
        Mata_Pelajaran: activeMapel,
        sheetName: activeMapel,
        tab: activeMapel,
        Bab_Topik: materiForm.Topik.trim(),
        bab_topik: materiForm.Topik.trim(),
        Topik: materiForm.Topik.trim(),
        Judul_Materi: materiForm.Judul_Materi.trim(),
        judul_materi: materiForm.Judul_Materi.trim(),
        Judul: materiForm.Judul_Materi.trim(),
        Ringkasan_Materi: materiForm.Ringkasan_Materi.trim(),
        ringkasan_materi: materiForm.Ringkasan_Materi.trim(),
        Ringkasan: materiForm.Ringkasan_Materi.trim(),
        Isi_Materi: materiForm.Isi_Materi.trim(),
        isi_materi: materiForm.Isi_Materi.trim(),
        Isi: materiForm.Isi_Materi.trim(),
        Link_Video_Youtube: materiForm.Video_URL.trim(),
        link_video_youtube: materiForm.Video_URL.trim(),
        Video_URL: materiForm.Video_URL.trim(),
        Link_Dokumen_Drive: materiForm.Dokumen_URL.trim(),
        link_dokumen_drive: materiForm.Dokumen_URL.trim(),
        Dokumen_URL: materiForm.Dokumen_URL.trim(),
        Status: materiForm.Status,
        status: materiForm.Status,
        ...fileFields,
      };

      const res = await gasPost<Record<string, unknown>>('upsertMateri', payload);
      const returnedDocUrl = String(
        res.data?.Link_Dokumen_Drive ?? res.data?.Dokumen_URL ?? res.data?.url ?? materiForm.Dokumen_URL ?? ''
      ).trim();

      const savedMateri: MateriItem = {
        ID_Materi: id,
        Semester: materiForm.Semester,
        Mapel: activeMapel,
        Bab_Topik: materiForm.Topik.trim(),
        Topik: materiForm.Topik.trim(),
        Judul_Materi: materiForm.Judul_Materi.trim(),
        Ringkasan_Materi: materiForm.Ringkasan_Materi.trim(),
        Isi_Materi: materiForm.Isi_Materi.trim(),
        Link_Video_Youtube: materiForm.Video_URL.trim(),
        Video_URL: materiForm.Video_URL.trim(),
        Link_Dokumen_Drive: returnedDocUrl,
        Dokumen_URL: returnedDocUrl,
        Status: materiForm.Status,
      };

      onMateriChange?.((prev) => {
        const exists = prev.some((m) => m.ID_Materi === id);
        return exists ? prev.map((m) => (m.ID_Materi === id ? savedMateri : m)) : [savedMateri, ...prev];
      });

      onNotify('success', 'Materi disimpan', `${materiForm.Judul_Materi} (${getMapelLabel(activeMapel)})`);
      resetMateriForm();
      await onRefreshData();
    } catch (err) {
      onNotify('error', 'Gagal menyimpan materi', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteMateri = async (item: MateriItem) => {
    const targetId = String(item.ID_Materi || item.id || item.kode || '').trim();
    if (!targetId) {
      onNotify('error', 'Gagal menghapus materi', 'Kode/ID Materi tidak ditemukan.');
      return;
    }
    setSaving(true);
    try {
      const targetMapel = normalizeMapelCode(item.Mapel || selectedMapel);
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

      markItemsDeleted('materi', getMateriSyncKeys(item));
      onMateriChange?.((prev) => prev.filter((m) => m.ID_Materi !== item.ID_Materi));
      if (materiForm.ID_Materi === item.ID_Materi) {
        resetMateriForm();
      }
      onNotify('success', 'Materi dihapus', `Kode ${targetId} telah dihapus.`);
      await onRefreshData();
    } catch (err) {
      onNotify('error', 'Gagal menghapus materi', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!soalForm.Pertanyaan.trim()) {
      onNotify('warning', 'Pertanyaan soal wajib diisi');
      return;
    }
    setSaving(true);
    try {
      const activeMapel = normalizeMapelCode(selectedMapel);
      const isEditing = soalForm.ID_Soal.trim() !== '';
      const randSuffix = Math.random().toString(36).slice(2, 6).toUpperCase();
      const seqNum = soal.length + 1;
      const id = isEditing
        ? soalForm.ID_Soal.trim()
        : `SOAL-${activeMapel.slice(0, 3).toUpperCase()}-${Date.now()}-${seqNum}-${randSuffix}`;

      const paketBersih = normalizePaketSoal(soalForm.Paket_Soal);
      const nonPg = isNonPgTipe(soalForm.Tipe_Soal);

      let imageFields: Record<string, string> = {};
      if (soalImageFile) {
        const enc = await fileToBase64(soalImageFile);
        imageFields = {
          fileBase64: enc.base64,
          fileName: enc.fileName,
          mimeType: enc.mimeType,
          targetFolder: '04_Aset_Soal_&_GASING/Aset_Soal',
        };
      }

      const payload = {
        ID_Soal: id,
        id,
        kode: id,
        Semester: soalForm.Semester,
        semester: soalForm.Semester,
        Jenis_Tes: soalForm.Jenis_Tes,
        jenis_tes: soalForm.Jenis_Tes,
        Mapel: activeMapel,
        mapel: activeMapel,
        mata_pelajaran: activeMapel,
        Mata_Pelajaran: activeMapel,
        sheetName: activeMapel,
        tab: activeMapel,
        Paket_Soal: paketBersih,
        paket_soal: paketBersih,
        Paket: paketBersih,
        Bab_Topik: soalForm.Bab_Topik.trim(),
        bab_topik: soalForm.Bab_Topik.trim(),
        Tipe_Soal: soalForm.Tipe_Soal,
        Pertanyaan: soalForm.Pertanyaan.trim(),
        Opsi_A: nonPg ? '' : soalForm.Opsi_A,
        Opsi_B: nonPg ? '' : soalForm.Opsi_B,
        Opsi_C: nonPg ? '' : soalForm.Opsi_C,
        Opsi_D: nonPg ? '' : soalForm.Opsi_D,
        Kunci_Jawaban: soalForm.Kunci_Jawaban.trim(),
        Bobot: Number(soalForm.Bobot || 1),
        Gambar_URL: soalForm.Gambar_URL.trim(),
        Status: soalForm.Status,
        Kisi_Kisi: soalForm.Kisi_Kisi.trim(),
        kisi_kisi: soalForm.Kisi_Kisi.trim(),
        ...imageFields,
      };

      const res = await gasPost<Record<string, unknown>>('upsertSoal', payload);
      const returnedImgUrl = String(
        res.data?.Gambar_URL ?? res.data?.url ?? soalForm.Gambar_URL ?? ''
      ).trim();

      const savedSoal: SoalItem = {
        ID_Soal: id,
        Semester: soalForm.Semester,
        Jenis_Tes: soalForm.Jenis_Tes,
        Mapel: activeMapel,
        Paket_Soal: paketBersih,
        Bab_Topik: soalForm.Bab_Topik.trim(),
        Status: soalForm.Status,
        Tipe_Soal: soalForm.Tipe_Soal,
        Pertanyaan: soalForm.Pertanyaan.trim(),
        Gambar_URL: returnedImgUrl,
        Opsi_A: nonPg ? '' : soalForm.Opsi_A,
        Opsi_B: nonPg ? '' : soalForm.Opsi_B,
        Opsi_C: nonPg ? '' : soalForm.Opsi_C,
        Opsi_D: nonPg ? '' : soalForm.Opsi_D,
        Kunci_Jawaban: soalForm.Kunci_Jawaban.trim(),
        Kisi_Kisi: soalForm.Kisi_Kisi.trim(),
        Bobot: Number(soalForm.Bobot || 1),
      };

      onSoalChange?.((prev) => {
        const exists = prev.some((s) => s.ID_Soal === id);
        return exists ? prev.map((s) => (s.ID_Soal === id ? savedSoal : s)) : [...prev, savedSoal];
      });

      onNotify('success', 'Soal disimpan', `ID ${id} · ${paketBersih} (${getMapelLabel(activeMapel)})`);
      resetSoalForm(!isEditing);
      await onRefreshData();
      // Safeguard: keep newly saved item if backend sheet response was slow to reflect
      onSoalChange?.((prev) => {
        const hasItem = prev.some((s) => s.ID_Soal === id);
        return hasItem ? prev : [...prev, savedSoal];
      });
    } catch (err) {
      onNotify('error', 'Gagal menyimpan soal', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSoal = async (item: SoalItem) => {
    const targetId = String(item.ID_Soal || item.id || item.kode || '').trim();
    if (!targetId) {
      onNotify('error', 'Gagal menghapus soal', 'ID Soal tidak ditemukan.');
      return;
    }
    setSaving(true);
    try {
      const targetMapel = normalizeMapelCode(item.Mapel || selectedMapel);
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

      markItemsDeleted('soal', getSoalSyncKeys(item));
      onSoalChange?.((prev) => prev.filter((s) => s.ID_Soal !== item.ID_Soal));
      if (soalForm.ID_Soal === item.ID_Soal) {
        resetSoalForm();
      }
      onNotify('success', 'Soal dihapus', `ID ${targetId} telah dihapus.`);
      await onRefreshData();
    } catch (err) {
      onNotify('error', 'Gagal menghapus soal', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Mapel Selector */}
      <div className="surface-card rounded-2xl p-4 flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold text-[#475569] mr-2">Mata Pelajaran:</span>
        {mapelOptions.map((code) => (
          <button
            key={code}
            type="button"
            onClick={() => {
              setSelectedMapel(code);
              if (materiForm.ID_Materi) resetMateriForm();
              if (soalForm.ID_Soal) resetSoalForm();
            }}
            className={`tab-capsule px-3.5 py-1.5 text-xs sm:text-sm font-bold whitespace-nowrap ${
              selectedMapel === code
                ? mode === 'materi'
                  ? 'bg-[#2563EB] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(15,23,42,0.22)]'
                  : 'bg-[#7C3AED] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(15,23,42,0.22)]'
                : 'bg-white text-[#334155] border-[#CBD5E1] shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:bg-slate-50'
            }`}
          >
            {getMapelLabel(code)}
          </button>
        ))}
      </div>

      {mode === 'materi' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Form Materi */}
          <form
            onSubmit={handleSaveMateri}
            className="lg:col-span-5 surface-card rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">
                {materiForm.ID_Materi ? 'Edit Materi' : 'Tambah Materi Baru'}
              </h2>
              {materiForm.ID_Materi && (
                <button
                  type="button"
                  onClick={resetMateriForm}
                  className="text-xs font-medium text-sky-700 hover:underline"
                >
                  Buat Baru
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Kode/ID Materi</label>
                <input
                  type="text"
                  value={materiForm.ID_Materi}
                  onChange={(e) => setMateriForm({ ...materiForm, ID_Materi: e.target.value })}
                  placeholder="Otomatis jika kosong"
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Semester</label>
                <select
                  value={materiForm.Semester}
                  onChange={(e) => setMateriForm({ ...materiForm, Semester: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="Semester 1">Semester 1</option>
                  <option value="Semester 2">Semester 2</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Topik / Bab</label>
                <input
                  type="text"
                  value={materiForm.Topik}
                  onChange={(e) => setMateriForm({ ...materiForm, Topik: e.target.value })}
                  placeholder="Contoh: Bab 1 Ekosistem"
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                <select
                  value={materiForm.Status}
                  onChange={(e) => setMateriForm({ ...materiForm, Status: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="Aktif">Aktif</option>
                  <option value="Nonaktif">Nonaktif</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Judul Materi <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                value={materiForm.Judul_Materi}
                onChange={(e) => setMateriForm({ ...materiForm, Judul_Materi: e.target.value })}
                placeholder="Judul lengkap materi"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Ringkasan Materi</label>
              <textarea
                rows={2}
                value={materiForm.Ringkasan_Materi}
                onChange={(e) => setMateriForm({ ...materiForm, Ringkasan_Materi: e.target.value })}
                placeholder="Ringkasan singkat poin utama..."
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Isi Materi</label>
              <textarea
                rows={4}
                value={materiForm.Isi_Materi}
                onChange={(e) => setMateriForm({ ...materiForm, Isi_Materi: e.target.value })}
                placeholder="Penjelasan lengkap materi..."
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tautan Video YouTube (Opsional)
              </label>
              <input
                type="url"
                value={materiForm.Video_URL}
                onChange={(e) => setMateriForm({ ...materiForm, Video_URL: e.target.value })}
                placeholder="https://www.youtube.com/watch?v=..."
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700">
                Dokumen Pendukung Drive (Opsional)
              </label>
              <label className="flex items-center justify-center gap-2 px-3 py-2.5 border border-dashed border-sky-300 rounded-lg bg-sky-50/40 hover:bg-sky-50 cursor-pointer text-xs font-semibold text-sky-800">
                <Upload className="w-3.5 h-3.5" />
                <span className="truncate">
                  {materiFile ? materiFile.name : 'Unggah File Materi ke Drive (PDF/Word/PPT/Gambar)'}
                </span>
                <input
                  type="file"
                  accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.jpg,.jpeg,.png"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f && f.size > 15 * 1024 * 1024) {
                      onNotify('warning', 'File terlalu besar', 'Maksimal ukuran file 15 MB.');
                      return;
                    }
                    setMateriFile(f || null);
                  }}
                  className="sr-only"
                />
              </label>
              <input
                type="url"
                value={materiForm.Dokumen_URL}
                onChange={(e) => setMateriForm({ ...materiForm, Dokumen_URL: e.target.value })}
                placeholder="Atau tempel tautan Drive: https://drive.google.com/..."
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="btn-depth w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold text-white bg-sky-700 hover:bg-sky-800 border border-sky-600 rounded-xl disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Materi'}</span>
            </button>
          </form>

          {/* List Materi */}
          <div className="lg:col-span-7 surface-card rounded-2xl p-6">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 className="text-base font-bold text-slate-900">
                Daftar Materi {getMapelLabel(selectedMapel)} ({filteredMateri.length})
              </h2>
            </div>

            {filteredMateri.length === 0 ? (
              <div className="py-10 text-center">
                <BookOpen className="w-9 h-9 text-slate-300 mx-auto mb-2" />
                <p className="text-sm text-slate-600">Belum ada materi untuk mata pelajaran ini.</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredMateri.map((item) => (
                  <div key={item.ID_Materi} className="py-4 flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-xs text-slate-500 mb-1">
                        <span className="font-mono">{item.ID_Materi}</span> · {item.Semester}
                        {(item.Bab_Topik || item.Topik) ? ` · ${item.Bab_Topik || item.Topik}` : ''} ·{' '}
                        {item.Status || 'Aktif'}
                      </p>
                      <h3 className="text-sm font-bold text-slate-900">{item.Judul_Materi}</h3>
                      <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                        {item.Ringkasan_Materi || item.Isi_Materi}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setMateriFile(null);
                          setMateriForm({
                            ID_Materi: item.ID_Materi,
                            Semester: item.Semester,
                            Topik: item.Bab_Topik || item.Topik || '',
                            Judul_Materi: item.Judul_Materi,
                            Ringkasan_Materi: item.Ringkasan_Materi,
                            Isi_Materi: item.Isi_Materi,
                            Video_URL: item.Link_Video_Youtube || item.Video_URL || '',
                            Dokumen_URL: item.Link_Dokumen_Drive || item.Dokumen_URL || '',
                            Status: item.Status || 'Aktif',
                          });
                        }}
                        title="Edit materi"
                        className="p-2 rounded-lg text-slate-600 hover:text-sky-700 hover:bg-sky-50"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteMateri(item)}
                        disabled={saving}
                        title="Hapus materi"
                        className="p-2 rounded-lg text-slate-600 hover:text-rose-700 hover:bg-rose-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Bank Soal & Kisi-Kisi */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveSoal}
            className="lg:col-span-5 surface-card rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">
                {soalForm.ID_Soal ? 'Edit Butir Soal' : 'Tambah Soal & Kisi-Kisi'}
              </h2>
              {soalForm.ID_Soal && (
                <button
                  type="button"
                  onClick={() => resetSoalForm(false)}
                  className="text-xs font-medium text-sky-700 hover:underline"
                >
                  Buat Baru
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ID Soal</label>
                <input
                  type="text"
                  value={soalForm.ID_Soal}
                  onChange={(e) => setSoalForm({ ...soalForm, ID_Soal: e.target.value })}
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

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Jenis Tes</label>
                <select
                  value={soalForm.Jenis_Tes}
                  onChange={(e) => setSoalForm({ ...soalForm, Jenis_Tes: e.target.value })}
                  className="w-full px-2.5 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  {JENIS_TES_OPTIONS.map((j) => (
                    <option key={j.value} value={j.value}>
                      {j.short}
                    </option>
                  ))}
                  <option value="Semua">Semua</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Paket Soal</label>
                <input
                  type="text"
                  value={soalForm.Paket_Soal}
                  onChange={(e) => setSoalForm({ ...soalForm, Paket_Soal: e.target.value })}
                  placeholder="Paket 1"
                  className="w-full px-2.5 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                <select
                  value={soalForm.Status}
                  onChange={(e) => setSoalForm({ ...soalForm, Status: e.target.value })}
                  className="w-full px-2.5 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="Aktif">Aktif</option>
                  <option value="Nonaktif">Nonaktif</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Bab / Topik</label>
                <input
                  type="text"
                  value={soalForm.Bab_Topik}
                  onChange={(e) => setSoalForm({ ...soalForm, Bab_Topik: e.target.value })}
                  placeholder="Contoh: Bab 1"
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Bobot Skor</label>
                <input
                  type="number"
                  min={1}
                  value={soalForm.Bobot}
                  onChange={(e) => setSoalForm({ ...soalForm, Bobot: Number(e.target.value) || 1 })}
                  className="w-full px-3 py-2 text-sm tabular-nums bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tipe Soal</label>
              <select
                value={isNonPgTipe(soalForm.Tipe_Soal) ? (soalForm.Tipe_Soal.toLowerCase().includes('uraian') || soalForm.Tipe_Soal.toLowerCase().includes('essay') ? 'Uraian' : 'Jawaban Singkat') : 'PG'}
                onChange={(e) => {
                  const nextTipe = e.target.value;
                  const wasNonPg = isNonPgTipe(soalForm.Tipe_Soal);
                  const nextIsNonPg = isNonPgTipe(nextTipe);
                  setSoalForm({
                    ...soalForm,
                    Tipe_Soal: nextTipe,
                    Kunci_Jawaban: nextIsNonPg
                      ? !wasNonPg && ['A', 'B', 'C', 'D'].includes(soalForm.Kunci_Jawaban)
                        ? ''
                        : soalForm.Kunci_Jawaban
                      : !['A', 'B', 'C', 'D'].includes(soalForm.Kunci_Jawaban)
                      ? 'A'
                      : soalForm.Kunci_Jawaban,
                  });
                }}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              >
                <option value="PG">Pilihan Ganda (PG)</option>
                <option value="Jawaban Singkat">Jawaban Singkat</option>
                <option value="Uraian">Uraian</option>
              </select>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-medium text-slate-700">
                  Kisi-Kisi / Indikator Soal
                </label>
                <button
                  type="button"
                  onClick={() => setShowKisiHelper((v) => !v)}
                  className="text-[11px] font-bold text-violet-700 hover:underline"
                >
                  {showKisiHelper ? 'Sembunyikan Format Terstruktur' : '+ Format Kisi-Kisi Terstruktur'}
                </button>
              </div>
              <input
                type="text"
                value={soalForm.Kisi_Kisi}
                onChange={(e) => setSoalForm({ ...soalForm, Kisi_Kisi: e.target.value })}
                placeholder="Contoh: Siswa dapat menentukan ide pokok paragraf"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
              {showKisiHelper && (() => {
                const kisiParts = parseKisiParts(soalForm.Kisi_Kisi);
                const updatePart = (field: 'cp' | 'tp' | 'indikator' | 'level', val: string) => {
                  const updated = { ...kisiParts, [field]: val };
                  setSoalForm({ ...soalForm, Kisi_Kisi: buildKisiString(updated) });
                };
                return (
                  <div className="p-3 rounded-xl bg-violet-50/70 border border-violet-200 grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={kisiParts.cp}
                      onChange={(e) => updatePart('cp', e.target.value)}
                      placeholder="CP / Elemen"
                      className="px-2.5 py-1.5 text-xs bg-white border border-violet-200 rounded-lg"
                    />
                    <input
                      type="text"
                      value={kisiParts.tp}
                      onChange={(e) => updatePart('tp', e.target.value)}
                      placeholder="Tujuan Pembelajaran"
                      className="px-2.5 py-1.5 text-xs bg-white border border-violet-200 rounded-lg"
                    />
                    <input
                      type="text"
                      value={kisiParts.indikator}
                      onChange={(e) => updatePart('indikator', e.target.value)}
                      placeholder="Indikator Soal"
                      className="px-2.5 py-1.5 text-xs bg-white border border-violet-200 rounded-lg"
                    />
                    <input
                      type="text"
                      value={kisiParts.level}
                      onChange={(e) => updatePart('level', e.target.value)}
                      placeholder="Level Kognitif (L1/L2/L3)"
                      className="px-2.5 py-1.5 text-xs bg-white border border-violet-200 rounded-lg"
                    />
                  </div>
                );
              })()}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Pertanyaan <span className="text-rose-600">*</span>
              </label>
              <textarea
                rows={3}
                required
                value={soalForm.Pertanyaan}
                onChange={(e) => setSoalForm({ ...soalForm, Pertanyaan: e.target.value })}
                placeholder="Tuliskan pertanyaan soal..."
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700">
                Gambar Pendukung Soal (Opsional)
              </label>
              <label className="flex items-center justify-center gap-2 px-3 py-2 border border-dashed border-violet-300 rounded-lg bg-violet-50/40 hover:bg-violet-50 cursor-pointer text-xs font-semibold text-violet-800">
                <ImageIcon className="w-3.5 h-3.5" />
                <span className="truncate">
                  {soalImageFile ? soalImageFile.name : 'Unggah Gambar ke Drive (Aset Soal)'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f && f.size > 10 * 1024 * 1024) {
                      onNotify('warning', 'Gambar terlalu besar', 'Maksimal ukuran gambar 10 MB.');
                      return;
                    }
                    setSoalImageFile(f || null);
                  }}
                  className="sr-only"
                />
              </label>
              <input
                type="url"
                value={soalForm.Gambar_URL}
                onChange={(e) => setSoalForm({ ...soalForm, Gambar_URL: e.target.value })}
                placeholder="Atau tempel URL Gambar: https://..."
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>

            {!isNonPgTipe(soalForm.Tipe_Soal) ? (
              <div className="space-y-2.5 pt-2 border-t border-slate-100">
                <div className="grid grid-cols-1 gap-2">
                  {(['A', 'B', 'C', 'D'] as const).map((letter) => {
                    const key = `Opsi_${letter}` as 'Opsi_A' | 'Opsi_B' | 'Opsi_C' | 'Opsi_D';
                    return (
                      <div key={letter} className="flex items-center gap-2">
                        <span className="w-7 h-7 rounded bg-slate-100 text-xs font-bold flex items-center justify-center shrink-0">
                          {letter}
                        </span>
                        <input
                          type="text"
                          value={soalForm[key]}
                          onChange={(e) => setSoalForm({ ...soalForm, [key]: e.target.value })}
                          placeholder={`Pilihan ${letter}`}
                          className="flex-1 px-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                        />
                      </div>
                    );
                  })}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Kunci Jawaban</label>
                  <select
                    value={soalForm.Kunci_Jawaban}
                    onChange={(e) => setSoalForm({ ...soalForm, Kunci_Jawaban: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <option value="A">A</option>
                    <option value="B">B</option>
                    <option value="C">C</option>
                    <option value="D">D</option>
                  </select>
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Kunci / Pedoman Penskoran ({soalForm.Tipe_Soal}, Opsional)
                </label>
                <textarea
                  rows={2}
                  value={soalForm.Kunci_Jawaban}
                  onChange={(e) => setSoalForm({ ...soalForm, Kunci_Jawaban: e.target.value })}
                  placeholder="Kata kunci atau pedoman penskoran (opsional)..."
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              className="btn-depth w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold text-white bg-violet-700 hover:bg-violet-800 border border-violet-600 rounded-xl disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Butir Soal'}</span>
            </button>
          </form>

          {/* List Bank Soal */}
          <div className="lg:col-span-7 surface-card rounded-2xl p-6">
            <h2 className="text-base font-bold text-slate-900 mb-4">
              Bank Soal &amp; Kisi-Kisi {getMapelLabel(selectedMapel)} ({filteredSoal.length})
            </h2>

            {filteredSoal.length === 0 ? (
              <div className="py-10 text-center">
                <FileQuestion className="w-9 h-9 text-slate-300 mx-auto mb-2" />
                <p className="text-sm text-slate-600">Belum ada soal untuk mata pelajaran ini.</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredSoal.map((item, idx) => (
                  <div key={`${item.ID_Soal}-${idx}`} className="py-4 flex items-start justify-between gap-4">
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs text-slate-500">
                        <span className="font-mono">{item.ID_Soal}</span> · {item.Jenis_Tes} ·{' '}
                        {item.Paket_Soal}
                        {item.Bab_Topik ? ` · ${item.Bab_Topik}` : ''} · {item.Semester} ·{' '}
                        {item.Tipe_Soal} ·{' '}
                        <span
                          className={
                            String(item.Status).toLowerCase() === 'aktif'
                              ? 'text-emerald-700 font-semibold'
                              : 'text-slate-400'
                          }
                        >
                          {item.Status}
                        </span>
                      </p>
                      <p className="text-sm font-medium text-slate-900 line-clamp-2">
                        {item.Pertanyaan}
                      </p>
                      {item.Gambar_URL && (
                        <div className="pt-1">
                          <DriveImage
                            src={item.Gambar_URL}
                            alt={`Gambar ${item.ID_Soal}`}
                            className="max-h-24 rounded-lg border border-slate-200 object-contain"
                          />
                        </div>
                      )}
                      {item.Kisi_Kisi && (
                        <p className="text-xs text-violet-800 bg-violet-50 border border-violet-200/70 rounded-lg px-2.5 py-1 inline-block">
                          Kisi-kisi: {item.Kisi_Kisi}
                        </p>
                      )}
                      <p className="text-xs text-slate-500">
                        Kunci: <span className="font-mono font-semibold">{item.Kunci_Jawaban || '-'}</span>{' '}
                        · Bobot: {item.Bobot || 1}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setSoalImageFile(null);
                          const normalizedTipe = isNonPgTipe(item.Tipe_Soal)
                            ? String(item.Tipe_Soal).toLowerCase().includes('uraian') ||
                              String(item.Tipe_Soal).toLowerCase().includes('essay')
                              ? 'Uraian'
                              : 'Jawaban Singkat'
                            : 'PG';
                          setSoalForm({
                            ID_Soal: item.ID_Soal,
                            Semester: item.Semester,
                            Jenis_Tes: item.Jenis_Tes,
                            Paket_Soal: normalizePaketSoal(item.Paket_Soal),
                            Bab_Topik: item.Bab_Topik || '',
                            Status: item.Status,
                            Tipe_Soal: normalizedTipe,
                            Pertanyaan: item.Pertanyaan,
                            Gambar_URL: item.Gambar_URL || '',
                            Opsi_A: item.Opsi_A || '',
                            Opsi_B: item.Opsi_B || '',
                            Opsi_C: item.Opsi_C || '',
                            Opsi_D: item.Opsi_D || '',
                            Kunci_Jawaban: item.Kunci_Jawaban || (isNonPgTipe(item.Tipe_Soal) ? '' : 'A'),
                            Kisi_Kisi: item.Kisi_Kisi || '',
                            Bobot: Number(item.Bobot || 1),
                          });
                        }}
                        title="Edit soal"
                        className="p-2 rounded-lg text-slate-600 hover:text-sky-700 hover:bg-sky-50"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSoal(item)}
                        disabled={saving}
                        title="Hapus soal"
                        className="p-2 rounded-lg text-slate-600 hover:text-rose-700 hover:bg-rose-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
