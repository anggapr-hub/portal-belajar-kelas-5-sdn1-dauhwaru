import React, { useMemo, useState } from 'react';
import { BookOpen, Edit3, FileQuestion, Plus, Trash2 } from 'lucide-react';
import { DEFAULT_MAPEL_LIST, JENIS_TES_OPTIONS, getMapelLabel } from '../../constants';
import { gasPost } from '../../services/gasApi';
import { MateriItem, SoalItem } from '../../types';

interface GuruMateriSoalTabProps {
  mode: 'materi' | 'soal';
  materi: MateriItem[];
  soal: SoalItem[];
  daftarMapel: string[];
  onRefreshData: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', title: string, description?: string) => void;
}

export const GuruMateriSoalTab: React.FC<GuruMateriSoalTabProps> = ({
  mode,
  materi,
  soal,
  daftarMapel,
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

  // Soal Form State
  const [soalForm, setSoalForm] = useState({
    ID_Soal: '',
    Semester: 'Semester 1',
    Jenis_Tes: 'UH',
    Paket_Soal: 'Paket 1',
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

  const filteredMateri = useMemo(
    () => materi.filter((m) => m.Mapel === selectedMapel),
    [materi, selectedMapel]
  );

  const filteredSoal = useMemo(
    () => soal.filter((s) => s.Mapel === selectedMapel),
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
  };

  const resetSoalForm = () => {
    setSoalForm({
      ID_Soal: '',
      Semester: 'Semester 1',
      Jenis_Tes: 'UH',
      Paket_Soal: 'Paket 1',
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
  };

  const handleSaveMateri = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!materiForm.Judul_Materi.trim()) {
      onNotify('warning', 'Judul materi wajib diisi');
      return;
    }
    setSaving(true);
    try {
      const id =
        materiForm.ID_Materi.trim() ||
        `MTR-${selectedMapel.slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-4)}`;
      await gasPost('upsertMateri', {
        ...materiForm,
        ID_Materi: id,
        Mapel: selectedMapel,
        Judul: materiForm.Judul_Materi,
        Ringkasan: materiForm.Ringkasan_Materi,
        Isi: materiForm.Isi_Materi,
      });
      onNotify('success', 'Materi disimpan', `${materiForm.Judul_Materi} (${getMapelLabel(selectedMapel)})`);
      resetMateriForm();
      await onRefreshData();
    } catch (err) {
      onNotify('error', 'Gagal menyimpan materi', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteMateri = async (item: MateriItem) => {
    setSaving(true);
    try {
      await gasPost('deleteMateri', {
        ID_Materi: item.ID_Materi,
        Mapel: item.Mapel,
      });
      onNotify('success', 'Materi dihapus', `Kode ${item.ID_Materi} telah dihapus.`);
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
      const id =
        soalForm.ID_Soal.trim() ||
        `SL-${selectedMapel.slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-4)}`;
      await gasPost('upsertSoal', {
        ...soalForm,
        ID_Soal: id,
        Mapel: selectedMapel,
      });
      onNotify('success', 'Soal disimpan', `ID ${id} (${getMapelLabel(selectedMapel)})`);
      resetSoalForm();
      await onRefreshData();
    } catch (err) {
      onNotify('error', 'Gagal menyimpan soal', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSoal = async (item: SoalItem) => {
    setSaving(true);
    try {
      await gasPost('deleteSoal', {
        ID_Soal: item.ID_Soal,
        Mapel: item.Mapel,
      });
      onNotify('success', 'Soal dihapus', `ID ${item.ID_Soal} telah dihapus.`);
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
            onClick={() => setSelectedMapel(code)}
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

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tautan Dokumen Drive (Opsional)
              </label>
              <input
                type="url"
                value={materiForm.Dokumen_URL}
                onChange={(e) => setMateriForm({ ...materiForm, Dokumen_URL: e.target.value })}
                placeholder="https://drive.google.com/..."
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
                        <span className="font-mono">{item.ID_Materi}</span> · {item.Semester} ·{' '}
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
                        onClick={() =>
                          setMateriForm({
                            ID_Materi: item.ID_Materi,
                            Semester: item.Semester,
                            Topik: item.Topik || '',
                            Judul_Materi: item.Judul_Materi,
                            Ringkasan_Materi: item.Ringkasan_Materi,
                            Isi_Materi: item.Isi_Materi,
                            Video_URL: item.Video_URL || '',
                            Dokumen_URL: item.Dokumen_URL || '',
                            Status: item.Status || 'Aktif',
                          })
                        }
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
                  onClick={resetSoalForm}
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
                <label className="block text-xs font-medium text-slate-700 mb-1">Tipe Soal</label>
                <select
                  value={soalForm.Tipe_Soal}
                  onChange={(e) => setSoalForm({ ...soalForm, Tipe_Soal: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="PG">Pilihan Ganda (PG)</option>
                  <option value="Uraian">Uraian / Isian</option>
                </select>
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
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Kisi-Kisi / Indikator Soal
              </label>
              <input
                type="text"
                value={soalForm.Kisi_Kisi}
                onChange={(e) => setSoalForm({ ...soalForm, Kisi_Kisi: e.target.value })}
                placeholder="Contoh: Siswa dapat menentukan ide pokok paragraf"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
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

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                URL Gambar Soal (Opsional)
              </label>
              <input
                type="url"
                value={soalForm.Gambar_URL}
                onChange={(e) => setSoalForm({ ...soalForm, Gambar_URL: e.target.value })}
                placeholder="https://..."
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>

            {soalForm.Tipe_Soal === 'PG' ? (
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
                  Pedoman Kunci Jawaban Uraian
                </label>
                <textarea
                  rows={2}
                  value={soalForm.Kunci_Jawaban}
                  onChange={(e) => setSoalForm({ ...soalForm, Kunci_Jawaban: e.target.value })}
                  placeholder="Kata kunci / pedoman penskoran..."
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
                {filteredSoal.map((item) => (
                  <div key={item.ID_Soal} className="py-4 flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-xs text-slate-500 mb-1">
                        <span className="font-mono">{item.ID_Soal}</span> · {item.Jenis_Tes} ·{' '}
                        {item.Paket_Soal} · {item.Semester} · {item.Tipe_Soal} ·{' '}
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
                      {item.Kisi_Kisi && (
                        <p className="text-xs text-slate-500 mt-1">Kisi-kisi: {item.Kisi_Kisi}</p>
                      )}
                      <p className="text-xs text-slate-500 mt-1">
                        Kunci: <span className="font-mono font-semibold">{item.Kunci_Jawaban || '-'}</span>{' '}
                        · Bobot: {item.Bobot || 1}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setSoalForm({
                            ID_Soal: item.ID_Soal,
                            Semester: item.Semester,
                            Jenis_Tes: item.Jenis_Tes,
                            Paket_Soal: item.Paket_Soal,
                            Status: item.Status,
                            Tipe_Soal: item.Tipe_Soal === 'Uraian' ? 'Uraian' : 'PG',
                            Pertanyaan: item.Pertanyaan,
                            Gambar_URL: item.Gambar_URL || '',
                            Opsi_A: item.Opsi_A || '',
                            Opsi_B: item.Opsi_B || '',
                            Opsi_C: item.Opsi_C || '',
                            Opsi_D: item.Opsi_D || '',
                            Kunci_Jawaban: item.Kunci_Jawaban || 'A',
                            Kisi_Kisi: item.Kisi_Kisi || '',
                            Bobot: Number(item.Bobot || 1),
                          })
                        }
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
