import React, { useEffect, useMemo, useState } from 'react';
import { Download, ExternalLink, Eye, FileText, Folder, Link as LinkIcon, Trash2, Upload, X } from 'lucide-react';
import {
  ADMIN_CATEGORIES,
  DEFAULT_MAPEL_LIST,
  TAHUN_PELAJARAN_PRESETS,
  getMapelLabel,
  isAgamaOrBahasaBaliMapel,
} from '../../constants';
import {
  buildDriveImageCandidates,
  extractGoogleDriveId,
  fileToBase64,
  formatWaktuIndo,
  gasPost,
  getAdminDocSyncKeys,
  markItemsDeleted,
  normalizeMapelCode,
  toDriveFileOpenUrl,
  toDrivePreviewUrl,
} from '../../services/gasApi';
import { AdministrasiDocItem } from '../../types';

function isLikelyImageDoc(doc: AdministrasiDocItem): boolean {
  const url = String(doc.Link_Drive || doc.File_URL || '').toLowerCase();
  const title = String(doc.Judul_Dokumen || doc.Judul || '').toLowerCase();
  if (url.startsWith('data:image/')) return true;
  return /\.(jpg|jpeg|png|gif|webp|bmp|svg)(?:$|\?)/i.test(url) || /\.(jpg|jpeg|png|gif|webp)$/i.test(title);
}

function getDriveDownloadUrl(rawUrl?: string): string {
  if (!rawUrl) return '';
  const id = extractGoogleDriveId(rawUrl);
  if (id) {
    return `https://drive.google.com/uc?export=download&id=${id}`;
  }
  return toDriveFileOpenUrl(rawUrl);
}

interface GuruAdminDriveTabProps {
  administrasi: AdministrasiDocItem[];
  daftarMapel?: string[];
  isGuruMapel?: boolean;
  onAdministrasiChange?: (
    updater: AdministrasiDocItem[] | ((prev: AdministrasiDocItem[]) => AdministrasiDocItem[])
  ) => void;
  onRefreshData: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', title: string, description?: string) => void;
}

export const GuruAdminDriveTab: React.FC<GuruAdminDriveTabProps> = ({
  administrasi,
  daftarMapel,
  isGuruMapel = false,
  onAdministrasiChange,
  onRefreshData,
  onNotify,
}) => {
  const mapelOptions =
    daftarMapel && daftarMapel.length > 0 ? daftarMapel : DEFAULT_MAPEL_LIST;
  const [saving, setSaving] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<AdministrasiDocItem | null>(null);
  const [previewForceEmbed, setPreviewForceEmbed] = useState(false);

  // Upload form state
  const [tahunPreset, setTahunPreset] = useState<string>(TAHUN_PELAJARAN_PRESETS[0]);
  const [customTahun, setCustomTahun] = useState<string>('');
  const [useCustomTahun, setUseCustomTahun] = useState(false);
  const [semester, setSemester] = useState<'Semester 1' | 'Semester 2'>('Semester 1');
  const [kategori, setKategori] = useState<string>(ADMIN_CATEGORIES[0].value);
  const [mapel, setMapel] = useState<string>(isGuruMapel ? mapelOptions[0] || 'Agama' : 'Umum');
  const [judul, setJudul] = useState('');
  const [keterangan, setKeterangan] = useState('');
  const [uploadMode, setUploadMode] = useState<'file' | 'link'>('file');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [driveLink, setDriveLink] = useState('');

  useEffect(() => {
    if (isGuruMapel && !mapelOptions.includes(mapel)) {
      setMapel(mapelOptions[0] || 'Agama');
    }
  }, [isGuruMapel, mapelOptions, mapel]);

  // Browser filters (hierarchical Year -> Semester -> Category)
  const [filterTahun, setFilterTahun] = useState<string>('Semua');
  const [filterSemester, setFilterSemester] = useState<string>('Semua');
  const [filterKategori, setFilterKategori] = useState<string>('Semua');

  const availableYears = useMemo(() => {
    const set = new Set<string>(TAHUN_PELAJARAN_PRESETS);
    administrasi.forEach((doc) => {
      if (doc.Tahun_Pelajaran) set.add(doc.Tahun_Pelajaran);
    });
    return Array.from(set);
  }, [administrasi]);

  const filteredDocs = useMemo(() => {
    return administrasi.filter((doc) => {
      if (isGuruMapel) {
        const docMapel = String(doc.Mapel ?? doc.mapel ?? '');
        const textHay = `${doc.Judul_Dokumen || doc.Judul} ${doc.Catatan || doc.Keterangan || ''}`;
        if (!isAgamaOrBahasaBaliMapel(docMapel) && !isAgamaOrBahasaBaliMapel(textHay)) {
          return false;
        }
      }
      if (filterTahun !== 'Semua' && doc.Tahun_Pelajaran !== filterTahun) return false;
      if (filterSemester !== 'Semua' && doc.Semester !== filterSemester) return false;
      if (filterKategori !== 'Semua' && doc.Kategori !== filterKategori) return false;
      return true;
    });
  }, [administrasi, filterTahun, filterSemester, filterKategori, isGuruMapel]);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      onNotify('warning', 'Ukuran file melebihi batas', 'Maksimal ukuran file unggahan adalah 15 MB.');
      return;
    }
    setSelectedFile(file);
    if (!judul.trim()) {
      setJudul(file.name.replace(/\.[^/.]+$/, ''));
    }
  };

  const handleUploadDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    const tahunPelajaran = useCustomTahun ? customTahun.trim() : tahunPreset;
    if (!tahunPelajaran) {
      onNotify('warning', 'Tahun Pelajaran wajib diisi');
      return;
    }
    if (!judul.trim()) {
      onNotify('warning', 'Judul dokumen wajib diisi');
      return;
    }
    if (uploadMode === 'file' && !selectedFile) {
      onNotify('warning', 'Pilih berkas dokumen terlebih dahulu');
      return;
    }
    if (uploadMode === 'link' && !driveLink.trim()) {
      onNotify('warning', 'Tempel tautan Google Drive terlebih dahulu');
      return;
    }

    setSaving(true);
    try {
      let fileBase64 = '';
      let fileName = '';
      let mimeType = '';
      if (uploadMode === 'file' && selectedFile) {
        const enc = await fileToBase64(selectedFile);
        fileBase64 = enc.base64;
        fileName = enc.fileName;
        mimeType = enc.mimeType;
      }

      const linkVal = uploadMode === 'link' ? driveLink.trim() : '';
      const activeMapelCode = mapel && mapel !== 'Umum' ? normalizeMapelCode(mapel) : '';
      const isSpecialMapel = Boolean(activeMapelCode && isAgamaOrBahasaBaliMapel(activeMapelCode));
      const nestedTargetFolder = isSpecialMapel
        ? `05_Mapel_Agama_Bahasa_Bali/${activeMapelCode}/${semester}/${kategori}`
        : `02_Administrasi_Guru/${tahunPelajaran}/${semester}/${kategori}`;
      const folderHierarchy = isSpecialMapel
        ? ['05_Mapel_Agama_Bahasa_Bali', activeMapelCode, semester, kategori]
        : ['02_Administrasi_Guru', tahunPelajaran, semester, kategori];
      const res = await gasPost<Record<string, unknown>>('uploadAdminDoc', {
        Tahun_Pelajaran: tahunPelajaran,
        Semester: semester,
        semester,
        ...(activeMapelCode
          ? {
              Mapel: activeMapelCode,
              mapel: activeMapelCode,
              mata_pelajaran: activeMapelCode,
            }
          : {}),
        Kategori: kategori,
        Judul_Dokumen: judul.trim(),
        Judul: judul.trim(),
        Catatan: keterangan.trim(),
        Keterangan: keterangan.trim(),
        Link_Drive: linkVal,
        File_URL: linkVal,
        fileBase64,
        fileName,
        mimeType,
        targetFolder: nestedTargetFolder,
        folderPath: `WEB SDN1 DAUHWARU/${nestedTargetFolder}`,
        folderHierarchy,
      });

      const returnedUrl =
        String(res.data?.Link_Drive ?? res.data?.File_URL ?? res.data?.url ?? linkVal ?? '').trim();
      const createdItem: AdministrasiDocItem = {
        ID_Admin: String(res.data?.ID_Admin ?? `ADM-${Date.now().toString().slice(-5)}`),
        Waktu: new Date().toISOString(),
        Tahun_Pelajaran: tahunPelajaran,
        Semester: semester,
        Kategori: kategori,
        ...(activeMapelCode ? { Mapel: activeMapelCode } : {}),
        Judul_Dokumen: judul.trim(),
        Judul: judul.trim(),
        Link_Drive: returnedUrl,
        File_URL: returnedUrl,
        Catatan: keterangan.trim(),
        Keterangan: keterangan.trim(),
      };
      onAdministrasiChange?.((prev) => [createdItem, ...prev]);

      onNotify('success', 'Dokumen administrasi tersimpan', `${judul.trim()} (${tahunPelajaran})`);
      setJudul('');
      setKeterangan('');
      setSelectedFile(null);
      setDriveLink('');
      await onRefreshData();
    } catch (err) {
      onNotify('error', 'Gagal mengunggah dokumen', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDoc = async (doc: AdministrasiDocItem) => {
    setSaving(true);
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
      onNotify('success', 'Dokumen dihapus', `${doc.Judul_Dokumen || doc.Judul} dan file Drive terkait telah dihapus.`);
      await onRefreshData();
    } catch (err) {
      onNotify('error', 'Gagal menghapus dokumen', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Upload / Link Form */}
      <form
        onSubmit={handleUploadDoc}
        className={`lg:col-span-5 surface-card rounded-2xl p-6 space-y-4 ${
          isGuruMapel
            ? 'border-orange-300/90 shadow-[0_12px_28px_-10px_rgba(234,88,12,0.2)]'
            : 'border-blue-200/80 shadow-[0_12px_28px_-10px_rgba(37,99,235,0.18)]'
        }`}
      >
        <div>
          <h2 className={`text-base font-bold ${isGuruMapel ? 'text-amber-950' : 'text-slate-900'}`}>
            Arsipkan Administrasi Guru
          </h2>
          <p className={`text-xs mt-0.5 ${isGuruMapel ? 'text-amber-900/75' : 'text-slate-500'}`}>
            Unggah file maks. 15 MB atau tempel tautan Drive.
          </p>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-semibold text-slate-700">Tahun Pelajaran</label>
            <button
              type="button"
              onClick={() => setUseCustomTahun((v) => !v)}
              className={`text-xs font-bold hover:underline ${
                isGuruMapel ? 'text-orange-700' : 'text-blue-700'
              }`}
            >
              {useCustomTahun ? 'Pilih dari daftar' : '+ Ketik tahun baru'}
            </button>
          </div>
          {useCustomTahun ? (
            <input
              type="text"
              value={customTahun}
              onChange={(e) => setCustomTahun(e.target.value)}
              placeholder="Contoh: 2031 - 2032"
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl"
            />
          ) : (
            <select
              value={tahunPreset}
              onChange={(e) => setTahunPreset(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl"
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Semester</label>
            <select
              value={semester}
              onChange={(e) => setSemester(e.target.value as 'Semester 1' | 'Semester 2')}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl"
            >
              <option value="Semester 1">Semester 1</option>
              <option value="Semester 2">Semester 2</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Mata Pelajaran</label>
            <select
              value={mapel}
              onChange={(e) => setMapel(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl"
            >
              {!isGuruMapel && <option value="Umum">Umum / Semua</option>}
              {mapelOptions.map((code) => (
                <option key={code} value={code}>
                  {getMapelLabel(code)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Kategori</label>
            <select
              value={kategori}
              onChange={(e) => setKategori(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl"
            >
              {ADMIN_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Judul Dokumen <span className="text-rose-600">*</span>
          </label>
          <input
            type="text"
            required
            value={judul}
            onChange={(e) => setJudul(e.target.value)}
            placeholder="Contoh: Modul Ajar Matematika Bab 2"
            className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl"
          />
        </div>

        <div>
          <span className="block text-xs font-semibold text-slate-700 mb-2">Metode Penyimpanan</span>
          <div className="flex flex-wrap gap-2 mb-3">
            <button
              type="button"
              onClick={() => setUploadMode('file')}
              className={`tab-capsule px-3.5 py-1.5 text-xs font-bold ${
                uploadMode === 'file'
                  ? isGuruMapel
                    ? 'bg-[#EA580C] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(234,88,12,0.3)]'
                    : 'bg-[#2563EB] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(15,23,42,0.22)]'
                  : 'bg-white text-[#334155] border-[#CBD5E1] shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:bg-slate-50'
              }`}
            >
              Unggah File (≤15 MB)
            </button>
            <button
              type="button"
              onClick={() => setUploadMode('link')}
              className={`tab-capsule px-3.5 py-1.5 text-xs font-bold ${
                uploadMode === 'link'
                  ? isGuruMapel
                    ? 'bg-[#EA580C] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(234,88,12,0.3)]'
                    : 'bg-[#2563EB] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(15,23,42,0.22)]'
                  : 'bg-white text-[#334155] border-[#CBD5E1] shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:bg-slate-50'
              }`}
            >
              Tempel Tautan Drive
            </button>
          </div>

          {uploadMode === 'file' ? (
            <label
              className={`flex flex-col items-center justify-center p-5 border-2 border-dashed rounded-xl ui-smooth cursor-pointer text-center ${
                isGuruMapel
                  ? 'border-orange-300 bg-amber-50/70 hover:bg-orange-50 hover:border-orange-500'
                  : 'border-blue-200 bg-blue-50/40 hover:bg-blue-50/80 hover:border-blue-400'
              }`}
            >
              <Upload className={`w-6 h-6 mb-1.5 ${isGuruMapel ? 'text-orange-600' : 'text-blue-700'}`} />
              <span className="text-xs sm:text-sm font-semibold text-slate-800">
                {selectedFile ? selectedFile.name : 'Pilih Dokumen (PDF, Word, Excel, PPT, JPG/PNG)'}
              </span>
              <input
                type="file"
                accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png"
                onChange={handleFileSelect}
                className="sr-only"
              />
            </label>
          ) : (
            <div className="relative">
              <LinkIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="url"
                value={driveLink}
                onChange={(e) => setDriveLink(e.target.value)}
                placeholder="https://drive.google.com/file/d/..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl"
              />
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Keterangan (Opsional)</label>
          <input
            type="text"
            value={keterangan}
            onChange={(e) => setKeterangan(e.target.value)}
            placeholder="Catatan tambahan dokumen..."
            className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className={`btn-depth w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-bold text-white bg-gradient-to-r border rounded-xl disabled:opacity-50 ${
            isGuruMapel
              ? 'from-[#EA580C] to-[#D97706] hover:from-[#C2410C] hover:to-[#B45309] border-orange-700'
              : 'from-[#1D4ED8] to-[#3730A3] hover:from-[#1E40AF] hover:to-[#312E81] border-blue-600'
          }`}
        >
          <Upload className="w-4 h-4" />
          <span>{saving ? 'Menyimpan ke Drive...' : 'Simpan Dokumen Administrasi'}</span>
        </button>
      </form>

      {/* Right: Hierarchical Drive Explorer */}
      <div className="lg:col-span-7 surface-card rounded-2xl p-6 space-y-5">
        <div>
          <h2 className="text-base font-bold text-slate-900 mb-3">
            Arsip Administrasi
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <select
              aria-label="Filter Tahun Pelajaran"
              value={filterTahun}
              onChange={(e) => setFilterTahun(e.target.value)}
              className="px-3 py-2 text-xs sm:text-sm font-semibold bg-white border border-slate-200 rounded-xl shadow-xs"
            >
              <option value="Semua">Semua Tahun Pelajaran</option>
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter Semester"
              value={filterSemester}
              onChange={(e) => setFilterSemester(e.target.value)}
              className="px-3 py-2 text-xs sm:text-sm font-semibold bg-white border border-slate-200 rounded-xl shadow-xs"
            >
              <option value="Semua">Semua Semester</option>
              <option value="Semester 1">Semester 1</option>
              <option value="Semester 2">Semester 2</option>
            </select>

            <select
              aria-label="Filter Kategori"
              value={filterKategori}
              onChange={(e) => setFilterKategori(e.target.value)}
              className="px-3 py-2 text-xs sm:text-sm font-semibold bg-white border border-slate-200 rounded-xl shadow-xs"
            >
              <option value="Semua">Semua Kategori</option>
              {ADMIN_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredDocs.length === 0 ? (
          <div className="py-10 text-center">
            <Folder className={`w-9 h-9 mx-auto mb-2 ${isGuruMapel ? 'text-amber-300' : 'text-blue-300'}`} />
            <p className="text-sm text-slate-600">
              Belum ada dokumen administrasi untuk filter folder ini.
            </p>
          </div>
        ) : (
          <div className={`divide-y ${isGuruMapel ? 'divide-amber-100' : 'divide-slate-100'}`}>
            {filteredDocs.map((doc) => {
              const docTitle = doc.Judul_Dokumen || doc.Judul;
              const docNote = doc.Catatan || doc.Keterangan;
              const docUrl = doc.Link_Drive || doc.File_URL;
              return (
                <div key={doc.ID_Admin} className="py-4 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p
                      className={`text-xs font-medium mb-1 tabular-nums ${
                        isGuruMapel ? 'text-orange-700' : 'text-blue-700'
                      }`}
                    >
                      {doc.Tahun_Pelajaran} / {doc.Semester} / {doc.Kategori.replace(/_/g, ' ')}
                      {doc.Waktu ? ` · ${formatWaktuIndo(doc.Waktu)}` : ''}
                    </p>
                    <h3 className="text-sm font-bold text-slate-900">{docTitle}</h3>
                    {docNote && (
                      <p className="text-xs text-slate-600 mt-1">{docNote}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewForceEmbed(false);
                        setPreviewDoc(doc);
                      }}
                      className={`btn-depth inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold border rounded-xl ${
                        isGuruMapel
                          ? 'text-orange-800 bg-orange-50 hover:bg-orange-100 border-orange-200'
                          : 'text-blue-800 bg-blue-50 hover:bg-blue-100 border-blue-200'
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Preview</span>
                    </button>
                    {docUrl && (
                      <a
                        href={toDriveFileOpenUrl(docUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`btn-depth inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white border rounded-xl ${
                          isGuruMapel
                            ? 'bg-orange-600 hover:bg-orange-700 border-orange-700'
                            : 'bg-blue-700 hover:bg-blue-800 border-blue-600'
                        }`}
                      >
                        <span>Buka</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleDeleteDoc(doc)}
                      title="Hapus dokumen"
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

      {/* Modal Preview Dokumen Drive */}
      {previewDoc && (() => {
        const previewUrl = String(previewDoc.Link_Drive || previewDoc.File_URL || '').trim();
        const showAsImage = Boolean(previewUrl) && !previewForceEmbed && isLikelyImageDoc(previewDoc);
        const imageCandidates = showAsImage ? buildDriveImageCandidates(previewUrl) : [];
        const downloadHref = getDriveDownloadUrl(previewUrl);
        return (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
            onClick={() => setPreviewDoc(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-modal-enter bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-4xl w-full h-[85vh] flex flex-col overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-blue-700">
                    {previewDoc.Tahun_Pelajaran} · {previewDoc.Semester} · {previewDoc.Kategori.replace(/_/g, ' ')}
                  </p>
                  <h3 className="text-base font-bold text-slate-900 truncate">
                    {previewDoc.Judul_Dokumen || previewDoc.Judul}
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {previewUrl && (
                    <>
                      <a
                        href={downloadHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        download
                        className="btn-depth inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl"
                      >
                        <Download className="w-3.5 h-3.5 text-blue-700" />
                        <span>Unduh</span>
                      </a>
                      <a
                        href={toDriveFileOpenUrl(previewUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-depth inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-xl"
                      >
                        <span>Buka di Drive</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setPreviewDoc(null)}
                    aria-label="Tutup pratinjau dokumen"
                    className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div className="flex-1 bg-slate-100 p-2 sm:p-4 overflow-auto flex items-center justify-center">
                {!previewUrl ? (
                  <div className="bg-white rounded-xl border border-slate-200 p-8 text-center max-w-md space-y-2">
                    <FileText className="w-9 h-9 text-slate-400 mx-auto" />
                    <p className="text-sm font-bold text-slate-800">Tautan berkas belum tersedia</p>
                    <p className="text-xs text-slate-500">
                      Dokumen ini belum memiliki tautan Google Drive atau berkas terlampir.
                    </p>
                  </div>
                ) : showAsImage && imageCandidates.length > 0 ? (
                  <img
                    src={imageCandidates[0]}
                    alt={previewDoc.Judul_Dokumen || previewDoc.Judul}
                    onError={() => setPreviewForceEmbed(true)}
                    className="max-w-full max-h-full object-contain rounded-xl border border-slate-200 bg-white shadow-xs"
                  />
                ) : (
                  <iframe
                    src={toDrivePreviewUrl(previewUrl)}
                    title={previewDoc.Judul_Dokumen || previewDoc.Judul}
                    className="w-full h-full rounded-xl border border-slate-200 bg-white"
                    allow="autoplay"
                  />
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
