import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Folder,
  Link as LinkIcon,
  Loader2,
  MessageSquare,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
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
  gasGet,
  gasPost,
  getAdminDocSyncKeys,
  markItemsDeleted,
  normalizeMapelCode,
  toDriveFileOpenUrl,
  toDrivePreviewUrl,
} from '../../services/gasApi';
import { AdministrasiDocItem, PengaturanData } from '../../types';

function isLikelyImageDoc(doc: AdministrasiDocItem): boolean {
  const url = String(doc.Link_Drive || doc.File_URL || '').toLowerCase();
  const title = String(doc.Judul_Dokumen || doc.Judul || '').toLowerCase();
  if (url.startsWith('data:image/')) return true;
  return /\.(jpg|jpeg|png|gif|webp|bmp|svg)(?:$|\?)/i.test(url) || /\.(jpg|jpeg|png|gif|webp)$/i.test(title);
}

function isTestDoc(doc: AdministrasiDocItem): boolean {
  const title = String(doc.Judul_Dokumen || doc.Judul || '').trim();
  const note = String(doc.Catatan || doc.Keterangan || '').trim();
  return /^test\b/i.test(title) || /\b(uji coba|dummy|testing)\b/i.test(`${title} ${note}`);
}

function shouldShowMapelBadge(scopeVal: string, mapelVal: string): boolean {
  const s = String(scopeVal || '').trim().toUpperCase();
  const m = String(mapelVal || '').trim().toLowerCase();
  if (!m) return false;
  if (s === 'KELAS_5' || s === 'KELAS 5' || m.includes('kelas 5') || m === 'umum') {
    return false;
  }
  return s === 'MAPEL_AGAMA' || s === 'MAPEL_BALI' || isAgamaOrBahasaBaliMapel(mapelVal);
}

interface DirectDownloadMeta {
  downloadUrl: string;
  openUrl: string;
  fileName: string;
  kind: 'gdoc' | 'gsheet' | 'gslide' | 'gdrive' | 'data' | 'external' | 'missing';
  formatLabel: string;
}

function sanitizeDownloadFileName(rawTitle: string, fallbackExt = ''): string {
  const cleaned = String(rawTitle || 'dokumen-administrasi')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90);
  const base = cleaned || 'dokumen-administrasi';
  if (!fallbackExt) return base;
  return base.toLowerCase().endsWith(fallbackExt.toLowerCase()) ? base : `${base}${fallbackExt}`;
}

function getDirectDownloadMeta(rawUrl?: string, title?: string): DirectDownloadMeta {
  const url = String(rawUrl || '').trim();
  const safeTitle = String(title || 'dokumen-administrasi').trim();
  if (!url) {
    return {
      downloadUrl: '',
      openUrl: '',
      fileName: sanitizeDownloadFileName(safeTitle),
      kind: 'missing',
      formatLabel: '',
    };
  }

  if (url.startsWith('data:')) {
    return {
      downloadUrl: url,
      openUrl: url,
      fileName: sanitizeDownloadFileName(safeTitle),
      kind: 'data',
      formatLabel: 'File',
    };
  }

  const gdocMatch = url.match(/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/i);
  if (gdocMatch) {
    const id = gdocMatch[1];
    return {
      downloadUrl: `https://docs.google.com/document/d/${id}/export?format=pdf`,
      openUrl: toDriveFileOpenUrl(url),
      fileName: sanitizeDownloadFileName(safeTitle, '.pdf'),
      kind: 'gdoc',
      formatLabel: 'PDF',
    };
  }

  const gsheetMatch = url.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/i);
  if (gsheetMatch) {
    const id = gsheetMatch[1];
    return {
      downloadUrl: `https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx`,
      openUrl: toDriveFileOpenUrl(url),
      fileName: sanitizeDownloadFileName(safeTitle, '.xlsx'),
      kind: 'gsheet',
      formatLabel: 'XLSX',
    };
  }

  const gslideMatch = url.match(/docs\.google\.com\/presentation\/d\/([a-zA-Z0-9_-]+)/i);
  if (gslideMatch) {
    const id = gslideMatch[1];
    return {
      downloadUrl: `https://docs.google.com/presentation/d/${id}/export?format=pdf`,
      openUrl: toDriveFileOpenUrl(url),
      fileName: sanitizeDownloadFileName(safeTitle, '.pdf'),
      kind: 'gslide',
      formatLabel: 'PDF',
    };
  }

  const fileId = extractGoogleDriveId(url);
  if (fileId) {
    return {
      downloadUrl: `https://drive.google.com/uc?export=download&id=${fileId}`,
      openUrl: toDriveFileOpenUrl(url),
      fileName: sanitizeDownloadFileName(safeTitle),
      kind: 'gdrive',
      formatLabel: 'Drive',
    };
  }

  return {
    downloadUrl: url,
    openUrl: toDriveFileOpenUrl(url),
    fileName: sanitizeDownloadFileName(safeTitle),
    kind: 'external',
    formatLabel: 'Tautan',
  };
}

function triggerInPlaceDownload(meta: DirectDownloadMeta): boolean {
  if (!meta.downloadUrl || meta.kind === 'missing') return false;
  try {
    if (meta.kind === 'data') {
      const a = document.createElement('a');
      a.href = meta.downloadUrl;
      a.download = meta.fileName;
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return true;
    }

    if (
      meta.kind === 'gdrive' ||
      meta.kind === 'gdoc' ||
      meta.kind === 'gsheet' ||
      meta.kind === 'gslide'
    ) {
      const iframe = document.createElement('iframe');
      iframe.style.display = 'none';
      iframe.setAttribute('aria-hidden', 'true');
      iframe.setAttribute('title', `Unduh ${meta.fileName}`);
      iframe.src = meta.downloadUrl;
      document.body.appendChild(iframe);
      window.setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 25000);
      return true;
    }

    const a = document.createElement('a');
    a.href = meta.downloadUrl;
    a.download = meta.fileName;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  } catch {
    return false;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

interface GuruAdminDriveTabProps {
  administrasi: AdministrasiDocItem[];
  daftarMapel?: string[];
  isGuruMapel?: boolean;
  pengaturan?: PengaturanData;
  onPengaturanChange?: (patch: Partial<PengaturanData>) => void;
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
  pengaturan,
  onPengaturanChange,
  onAdministrasiChange,
  onRefreshData,
  onNotify,
}) => {
  const mapelOptions =
    daftarMapel && daftarMapel.length > 0 ? daftarMapel : DEFAULT_MAPEL_LIST;
  const [saving, setSaving] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<AdministrasiDocItem | null>(null);
  const [previewForceEmbed, setPreviewForceEmbed] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadingBulk, setDownloadingBulk] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<{
    current: number;
    total: number;
    currentTitle: string;
  } | null>(null);
  const [downloadFallbacks, setDownloadFallbacks] = useState<
    Array<{
      id: string;
      title: string;
      downloadUrl: string;
      openUrl: string;
      formatLabel: string;
      reason: string;
    }>
  >([]);
  const cancelBulkRef = useRef(false);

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
  const [kodeSupervisi, setKodeSupervisi] = useState(
    String(pengaturan?.KODE_SUPERVISI || '').trim()
  );
  const [savingKodeSupervisi, setSavingKodeSupervisi] = useState(false);
  const [supervisiDocNotes, setSupervisiDocNotes] = useState<
    Record<string, { catatan: string; penulis: string; waktu: string }>
  >({});
  const [supervisiContext, setSupervisiContext] = useState<{
    scope: string;
    mapel: string;
  }>({ scope: '', mapel: '' });
  const [supervisiSummary, setSupervisiSummary] = useState<{
    catatan: string;
    namaKepsek: string;
    tandaTangan: string;
    waktu: string;
  } | null>(null);
  const [mapelSupervisiSummaries, setMapelSupervisiSummaries] = useState<
    Array<{
      scope: string;
      mapel: string;
      catatan: string;
      namaKepsek: string;
      tandaTangan: string;
      waktu: string;
    }>
  >([]);

  const isStrictMapelSupervisiScope = useCallback((scopeVal: string, mapelVal: string) => {
    const s = String(scopeVal || '').trim().toUpperCase();
    const m = String(mapelVal || '').trim().toLowerCase();
    if (s === 'KELAS_5' || s === 'KELAS 5' || m.includes('kelas 5') || m.includes('umum')) {
      return false;
    }
    return Boolean(
      s === 'MAPEL_AGAMA' || s === 'MAPEL_BALI' || isAgamaOrBahasaBaliMapel(mapelVal)
    );
  }, []);

  const loadSupervisiReadOnly = useCallback(async (kodeRaw: string) => {
    const cleanKey = String(kodeRaw || '').trim();
    if (!cleanKey) {
      setSupervisiDocNotes({});
      setSupervisiContext({ scope: '', mapel: '' });
      setSupervisiSummary(null);
      return;
    }
    try {
      const data = await gasGet<{
        scope?: string;
        mapel?: string;
        items?: Array<Record<string, unknown>>;
        evaluasiSupervisi?: Record<string, unknown> | null;
      }>('getAdministrasiPublik', { key: cleanKey });

      const nextScope = String(data?.scope ?? '').trim();
      const nextMapel = String(data?.mapel ?? '').trim();
      if (isGuruMapel && !isStrictMapelSupervisiScope(nextScope, nextMapel)) {
        setSupervisiContext({ scope: '', mapel: '' });
        setSupervisiDocNotes({});
        setSupervisiSummary(null);
        return;
      }
      setSupervisiContext({ scope: nextScope, mapel: nextMapel });

      const nextMap: Record<string, { catatan: string; penulis: string; waktu: string }> = {};
      const rawItems = Array.isArray(data?.items) ? data.items : [];
      rawItems.forEach((raw) => {
        const catatan = String(
          raw.catatanSupervisi ??
            raw.Catatan_Supervisi ??
            raw.catatanKepalaSekolah ??
            raw.catatan_supervisi ??
            ''
        ).trim();
        if (!catatan) return;
        const entry = {
          catatan,
          penulis: String(
            raw.penulisCatatan ??
              raw.penulisSupervisi ??
              raw.Penulis_Supervisi ??
              raw.penulis ??
              ''
          ).trim(),
          waktu: String(
            raw.waktuCatatan ??
              raw.waktuCatatanSupervisi ??
              raw.Waktu_Supervisi ??
              raw.updatedAt ??
              ''
          ).trim(),
        };
        [raw.ID_Admin, raw.Target_ID, raw.docId, raw.idDokumen, raw.id].forEach((k) => {
          const cleanId = String(k ?? '').trim();
          if (cleanId) nextMap[cleanId] = entry;
        });
      });
      setSupervisiDocNotes(nextMap);

      const ev = data?.evaluasiSupervisi;
      if (ev) {
        const evScope = String(ev.scope ?? ev.Scope ?? '').trim();
        const evMapel = String(ev.mapel ?? ev.Mapel ?? '').trim();
        const evAllowed =
          !isGuruMapel ||
          ((!evScope && !evMapel) || isStrictMapelSupervisiScope(evScope, evMapel));
        const catatan = String(ev.catatanUmum ?? ev.catatan ?? ev.Catatan ?? '').trim();
        const tandaTangan = String(ev.tandaTangan ?? ev.Tanda_Tangan ?? '').trim();
        const namaKepsek = String(
          ev.namaKepalaSekolah ?? ev.Nama_Kepala_Sekolah ?? ''
        ).trim();
        const waktu = String(ev.waktuSimpan ?? ev.waktu ?? ev.updatedAt ?? '').trim();
        if (evAllowed && (catatan || tandaTangan || waktu)) {
          setSupervisiSummary({ catatan, namaKepsek, tandaTangan, waktu });
        } else {
          setSupervisiSummary(null);
        }
      } else {
        setSupervisiSummary(null);
      }
    } catch {
      // Abaikan diam-diam bila kode belum valid/offline agar tidak mengganggu arsip utama
    }
  }, [isGuruMapel, isStrictMapelSupervisiScope]);

  const loadMapelSupervisiReadOnly = useCallback(async () => {
    const kelas5Key = String(pengaturan?.KODE_SUPERVISI || '').trim().toUpperCase();
    const sanitizeKey = (raw: unknown): string => {
      const clean = String(raw ?? '').trim();
      if (!clean) return '';
      const upper = clean.toUpperCase();
      if (upper === 'KS1DW2026' || (kelas5Key && upper === kelas5Key)) return '';
      return clean;
    };
    const targets = [
      {
        expectedScope: 'MAPEL_AGAMA',
        key: sanitizeKey(
          pengaturan?.KODE_SUPERVISI_AGAMA ?? pengaturan?.kode_supervisi_agama
        ),
      },
      {
        expectedScope: 'MAPEL_BALI',
        key: sanitizeKey(
          pengaturan?.KODE_SUPERVISI_BALI ?? pengaturan?.kode_supervisi_bali
        ),
      },
    ].filter((t) => Boolean(t.key));

    if (targets.length === 0) {
      setSupervisiContext({ scope: '', mapel: '' });
      setSupervisiDocNotes({});
      setSupervisiSummary(null);
      setMapelSupervisiSummaries([]);
      return;
    }

    const nextNotes: Record<string, { catatan: string; penulis: string; waktu: string }> = {};
    const nextSummaries: Array<{
      scope: string;
      mapel: string;
      catatan: string;
      namaKepsek: string;
      tandaTangan: string;
      waktu: string;
    }> = [];

    for (const target of targets) {
      try {
        const data = await gasGet<{
          scope?: string;
          mapel?: string;
          items?: Array<Record<string, unknown>>;
          evaluasiSupervisi?: Record<string, unknown> | null;
        }>('getAdministrasiPublik', { key: target.key });

        const nextScope = String(data?.scope ?? '').trim().toUpperCase();
        const nextMapel = String(data?.mapel ?? '').trim();
        if (
          !isStrictMapelSupervisiScope(nextScope, nextMapel) ||
          (nextScope && nextScope !== target.expectedScope)
        ) {
          continue;
        }
        const resolvedScope = nextScope || target.expectedScope;
        const rawItems = Array.isArray(data?.items) ? data.items : [];
        rawItems.forEach((raw) => {
          const itemScope = String(raw.scope ?? raw.Scope ?? '').trim().toUpperCase();
          if (itemScope === 'KELAS_5' || itemScope === 'KELAS 5') return;
          if (itemScope && itemScope !== resolvedScope) return;
          const catatan = String(
            raw.catatanSupervisi ??
              raw.Catatan_Supervisi ??
              raw.catatanKepalaSekolah ??
              raw.catatan_supervisi ??
              ''
          ).trim();
          if (!catatan) return;
          const entry = {
            catatan,
            penulis: String(
              raw.penulisCatatan ??
                raw.penulisSupervisi ??
                raw.Penulis_Supervisi ??
                raw.penulis ??
                ''
            ).trim(),
            waktu: String(
              raw.waktuCatatan ??
                raw.waktuCatatanSupervisi ??
                raw.Waktu_Supervisi ??
                raw.updatedAt ??
                ''
            ).trim(),
          };
          [raw.ID_Admin, raw.Target_ID, raw.docId, raw.idDokumen, raw.id].forEach((k) => {
            const cleanId = String(k ?? '').trim();
            if (cleanId) nextNotes[cleanId] = entry;
          });
        });

        const ev = data?.evaluasiSupervisi;
        if (ev) {
          const evScope = String(ev.scope ?? ev.Scope ?? '').trim().toUpperCase();
          const evMapel = String(ev.mapel ?? ev.Mapel ?? '').trim();
          const evMatches =
            (!evScope && (!evMapel || isStrictMapelSupervisiScope(resolvedScope, evMapel))) ||
            evScope === resolvedScope;
          const catatan = String(ev.catatanUmum ?? ev.catatan ?? ev.Catatan ?? '').trim();
          const tandaTangan = String(ev.tandaTangan ?? ev.Tanda_Tangan ?? '').trim();
          const namaKepsek = String(
            ev.namaKepalaSekolah ?? ev.Nama_Kepala_Sekolah ?? ''
          ).trim();
          const waktu = String(ev.waktuSimpan ?? ev.waktu ?? ev.updatedAt ?? '').trim();
          if (evMatches && (catatan || tandaTangan)) {
            nextSummaries.push({
              scope: resolvedScope,
              mapel: nextMapel || (resolvedScope === 'MAPEL_AGAMA' ? 'Pendidikan Agama' : 'Bahasa Bali'),
              catatan,
              namaKepsek,
              tandaTangan,
              waktu,
            });
          }
        }
      } catch {
        // Abaikan diam-diam bila kode mapel belum valid/offline
      }
    }

    setSupervisiDocNotes(nextNotes);
    setMapelSupervisiSummaries(nextSummaries);
    setSupervisiContext({ scope: '', mapel: '' });
    setSupervisiSummary(null);
  }, [
    pengaturan?.KODE_SUPERVISI,
    pengaturan?.KODE_SUPERVISI_AGAMA,
    pengaturan?.kode_supervisi_agama,
    pengaturan?.KODE_SUPERVISI_BALI,
    pengaturan?.kode_supervisi_bali,
    isStrictMapelSupervisiScope,
  ]);

  useEffect(() => {
    if (isGuruMapel) {
      void loadMapelSupervisiReadOnly();
      return;
    }
    setMapelSupervisiSummaries([]);
    const incoming = String(pengaturan?.KODE_SUPERVISI || '').trim();
    if (incoming) {
      setKodeSupervisi(incoming);
      void loadSupervisiReadOnly(incoming);
    } else {
      setSupervisiContext({ scope: '', mapel: '' });
      setSupervisiDocNotes({});
      setSupervisiSummary(null);
    }
  }, [
    pengaturan?.KODE_SUPERVISI,
    isGuruMapel,
    loadSupervisiReadOnly,
    loadMapelSupervisiReadOnly,
  ]);

  const supervisiLink = useMemo(() => {
    const clean = kodeSupervisi.trim();
    if (!clean || typeof window === 'undefined') return '';
    return `${window.location.origin}/?menu=supervisi&key=${encodeURIComponent(clean)}`;
  }, [kodeSupervisi]);

  const handleSaveKodeSupervisi = async () => {
    const clean = kodeSupervisi.trim();
    if (!clean) {
      onNotify('warning', 'Kode supervisi kosong', 'Isi kode akses supervisi terlebih dahulu.');
      return;
    }
    setSavingKodeSupervisi(true);
    try {
      await gasPost('savePengaturan', {
        KODE_SUPERVISI: clean,
        kode_supervisi: clean,
      });
      onPengaturanChange?.({ KODE_SUPERVISI: clean });
      void loadSupervisiReadOnly(clean);
      onNotify(
        'success',
        'Kode Supervisi disimpan',
        'Tautan supervisi siap dibagikan kepada Kepala Sekolah.'
      );
    } catch (err) {
      onNotify(
        'error',
        'Gagal menyimpan Kode Supervisi',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setSavingKodeSupervisi(false);
    }
  };

  const handleCopySupervisiLink = async () => {
    if (!supervisiLink) {
      onNotify('warning', 'Simpan kode dulu', 'Masukkan Kode Supervisi sebelum menyalin tautan.');
      return;
    }
    try {
      await navigator.clipboard.writeText(supervisiLink);
      onNotify('success', 'Link Supervisi disalin', supervisiLink);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = supervisiLink;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      onNotify('success', 'Link Supervisi disalin', supervisiLink);
    }
  };

  useEffect(() => {
    if (isGuruMapel && !mapelOptions.includes(mapel)) {
      setMapel(mapelOptions[0] || 'Agama');
    }
  }, [isGuruMapel, mapelOptions, mapel]);

  // Browser filters (hierarchical Year -> Semester -> Category)
  const [filterTahun, setFilterTahun] = useState<string>('Semua');
  const [filterSemester, setFilterSemester] = useState<string>('Semua');
  const [filterKategori, setFilterKategori] = useState<string>('Semua');
  const [hideTestDocs, setHideTestDocs] = useState(false);

  const availableYears = useMemo(() => {
    const set = new Set<string>(TAHUN_PELAJARAN_PRESETS);
    administrasi.forEach((doc) => {
      if (doc.Tahun_Pelajaran) set.add(doc.Tahun_Pelajaran);
    });
    return Array.from(set);
  }, [administrasi]);

  const baseFilteredDocs = useMemo(() => {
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

  const testDocCount = useMemo(
    () => baseFilteredDocs.filter((doc) => isTestDoc(doc)).length,
    [baseFilteredDocs]
  );

  const filteredDocs = useMemo(() => {
    if (!hideTestDocs) return baseFilteredDocs;
    return baseFilteredDocs.filter((doc) => !isTestDoc(doc));
  }, [baseFilteredDocs, hideTestDocs]);

  const getKepsekNote = useCallback(
    (doc: AdministrasiDocItem) => {
      const idAdmin = String(doc.ID_Admin || '').trim();
      const targetId = String(doc.Target_ID ?? '').trim();
      const mapped =
        (idAdmin ? supervisiDocNotes[idAdmin] : undefined) ||
        (targetId ? supervisiDocNotes[targetId] : undefined);
      if (mapped) return mapped;
      const fallbackCatatan = String(
        doc.catatanSupervisi ??
          doc.Catatan_Supervisi ??
          doc.catatanKepalaSekolah ??
          ''
      ).trim();
      if (!fallbackCatatan) return null;
      return {
        catatan: fallbackCatatan,
        penulis: String(
          doc.penulisCatatan ??
            doc.penulisSupervisi ??
            doc.Penulis_Supervisi ??
            ''
        ).trim(),
        waktu: String(
          doc.waktuCatatan ??
            doc.waktuCatatanSupervisi ??
            doc.Waktu_Supervisi ??
            ''
        ).trim(),
      };
    },
    [supervisiDocNotes]
  );

  const supervisiDocStats = useMemo(() => {
    const baseDocs = isGuruMapel
      ? administrasi.filter((doc) => {
          const docMapel = String(doc.Mapel ?? doc.mapel ?? '');
          const textHay = `${doc.Judul_Dokumen || doc.Judul} ${doc.Catatan || doc.Keterangan || ''}`;
          return isAgamaOrBahasaBaliMapel(docMapel) || isAgamaOrBahasaBaliMapel(textHay);
        })
      : administrasi;
    const total = baseDocs.length;
    const noted = baseDocs.reduce(
      (acc, doc) => (getKepsekNote(doc) ? acc + 1 : acc),
      0
    );
    return { noted, total };
  }, [administrasi, isGuruMapel, getKepsekNote]);

  const isMapelSupervisiScope = useMemo(
    () => isStrictMapelSupervisiScope(supervisiContext.scope, supervisiContext.mapel),
    [supervisiContext, isStrictMapelSupervisiScope]
  );

  const hasMapelSupervisiBlock = Boolean(
    isGuruMapel &&
      isMapelSupervisiScope &&
      (supervisiSummary?.catatan ||
        supervisiSummary?.tandaTangan ||
        supervisiDocStats.noted > 0)
  );

  const downloadableFilteredDocs = useMemo(() => {
    return filteredDocs.filter((doc) => {
      const url = String(doc.Link_Drive || doc.File_URL || '').trim();
      return Boolean(url);
    });
  }, [filteredDocs]);

  const handleDownloadSingleDoc = async (doc: AdministrasiDocItem) => {
    const title = String(doc.Judul_Dokumen || doc.Judul || 'Dokumen Administrasi').trim();
    const rawUrl = String(doc.Link_Drive || doc.File_URL || '').trim();
    const meta = getDirectDownloadMeta(rawUrl, title);

    if (meta.kind === 'missing') {
      onNotify('warning', 'Tautan berkas belum tersedia', `${title} belum memiliki tautan Google Drive.`);
      return;
    }

    setDownloadingId(doc.ID_Admin);
    try {
      // Try blob download only for data URLs or same-origin URLs to avoid noisy CORS failures on Drive.
      if (meta.kind === 'data') {
        const ok = triggerInPlaceDownload(meta);
        if (!ok) {
          throw new Error('Peramban menolak unduhan otomatis.');
        }
        onNotify('success', 'Mengunduh dokumen', title);
        return;
      }

      const isSameOrigin = (() => {
        try {
          return new URL(meta.downloadUrl, window.location.href).origin === window.location.origin;
        } catch {
          return false;
        }
      })();

      if (isSameOrigin) {
        const resp = await fetch(meta.downloadUrl);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const blob = await resp.blob();
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = meta.fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
        onNotify('success', 'Dokumen berhasil diunduh', title);
        return;
      }

      const started = triggerInPlaceDownload(meta);
      if (!started) {
        throw new Error('Unduhan otomatis diblokir peramban.');
      }

      const extraNote =
        meta.kind === 'gdoc' || meta.kind === 'gslide'
          ? 'Mengekspor langsung sebagai PDF. Jika belum mulai, gunakan tautan fallback di bawah.'
          : meta.kind === 'gsheet'
          ? 'Mengekspor langsung sebagai Excel (.xlsx). Jika belum mulai, gunakan tautan fallback di bawah.'
          : 'Mengunduh langsung dari Google Drive. Jika file dibatasi izin/CORS, gunakan tautan fallback di bawah.';

      setDownloadFallbacks((prev) => {
        const filtered = prev.filter((item) => item.id !== doc.ID_Admin);
        return [
          {
            id: doc.ID_Admin,
            title,
            downloadUrl: meta.downloadUrl,
            openUrl: meta.openUrl,
            formatLabel: meta.formatLabel,
            reason:
              meta.kind === 'external'
                ? 'Jika unduhan tidak berjalan otomatis, klik tombol Unduh atau Buka.'
                : 'Jika unduhan diblokir izin Drive/browser, klik tautan manual ini.',
          },
          ...filtered,
        ].slice(0, 8);
      });
      onNotify('info', `Unduhan dimulai: ${title}`, extraNote);
    } catch (err) {
      setDownloadFallbacks((prev) => {
        const filtered = prev.filter((item) => item.id !== doc.ID_Admin);
        return [
          {
            id: doc.ID_Admin,
            title,
            downloadUrl: meta.downloadUrl,
            openUrl: meta.openUrl,
            formatLabel: meta.formatLabel,
            reason: err instanceof Error ? err.message : 'Unduhan otomatis gagal, gunakan tautan manual.',
          },
          ...filtered,
        ].slice(0, 8);
      });
      onNotify(
        'warning',
        'Gunakan tautan unduhan cadangan',
        `Unduhan otomatis untuk "${title}" tertahan. Silakan klik tautan manual di bagian bawah daftar.`
      );
    } finally {
      window.setTimeout(() => {
        setDownloadingId((curr) => (curr === doc.ID_Admin ? null : curr));
      }, 450);
    }
  };

  const handleDownloadFiltered = async () => {
    if (filteredDocs.length === 0) {
      onNotify('warning', 'Tidak ada arsip untuk diunduh', 'Ubah filter agar terdapat minimal 1 dokumen.');
      return;
    }

    if (downloadableFilteredDocs.length === 0) {
      onNotify(
        'warning',
        'Tautan berkas belum tersedia',
        'Seluruh dokumen pada filter aktif belum memiliki tautan Google Drive.'
      );
      return;
    }

    if (downloadableFilteredDocs.length === 1) {
      await handleDownloadSingleDoc(downloadableFilteredDocs[0]);
      return;
    }

    cancelBulkRef.current = false;
    setDownloadingBulk(true);
    setBulkProgress({
      current: 0,
      total: downloadableFilteredDocs.length,
      currentTitle: '',
    });

    const missingCount = filteredDocs.length - downloadableFilteredDocs.length;
    const fallbacks: Array<{
      id: string;
      title: string;
      downloadUrl: string;
      openUrl: string;
      formatLabel: string;
      reason: string;
    }> = [];
    let startedCount = 0;

    try {
      for (let i = 0; i < downloadableFilteredDocs.length; i += 1) {
        if (cancelBulkRef.current) break;
        const doc = downloadableFilteredDocs[i];
        const title = String(doc.Judul_Dokumen || doc.Judul || `Dokumen ${i + 1}`).trim();
        const rawUrl = String(doc.Link_Drive || doc.File_URL || '').trim();
        const meta = getDirectDownloadMeta(rawUrl, title);

        setBulkProgress({
          current: i + 1,
          total: downloadableFilteredDocs.length,
          currentTitle: title,
        });

        const ok = triggerInPlaceDownload(meta);
        if (ok) {
          startedCount += 1;
        }
        fallbacks.push({
          id: doc.ID_Admin,
          title,
          downloadUrl: meta.downloadUrl,
          openUrl: meta.openUrl,
          formatLabel: meta.formatLabel,
          reason: ok
            ? 'Cadangan unduhan manual jika diblokir izin Drive/browser'
            : 'Unduhan otomatis diblokir; klik manual',
        });

        if (i < downloadableFilteredDocs.length - 1 && !cancelBulkRef.current) {
          await sleep(850);
        }
      }

      setDownloadFallbacks(fallbacks);

      if (cancelBulkRef.current) {
        onNotify(
          'info',
          'Unduhan massal dihentikan',
          `${startedCount} dari ${downloadableFilteredDocs.length} dokumen sempat dipicu.`
        );
      } else {
        onNotify(
          'success',
          `Memulai unduhan ${startedCount} dokumen`,
          missingCount > 0
            ? `${missingCount} dokumen tanpa tautan dilewati. Tautan cadangan tersedia di bawah jika browser menahan multi-unduhan.`
            : 'Jika peramban membatasi unduhan otomatis massal, gunakan daftar tautan cadangan di bawah.'
        );
      }
    } finally {
      setDownloadingBulk(false);
      setBulkProgress(null);
      cancelBulkRef.current = false;
    }
  };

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
    <div className="space-y-6">
      {!isGuruMapel && (
        <div className="surface-card rounded-2xl p-5 border border-[#CBD5E1] flex flex-col lg:flex-row lg:items-end gap-3.5">
          <div className="flex-1 space-y-1.5 min-w-0">
            <h2 className="text-sm font-bold text-slate-900">
              Link Supervisi Kepala Sekolah (Terpisah dari PIN Guru)
            </h2>
            <p className="text-xs text-slate-500">
              Atur <strong>KODE_SUPERVISI</strong> untuk membuka halaman khusus baca dokumen &amp; beri catatan supervisi.
            </p>
            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <input
                type="text"
                value={kodeSupervisi}
                onChange={(e) => setKodeSupervisi(e.target.value)}
                placeholder="Contoh: SUP-KEPSEK-2026"
                aria-label="Kode Supervisi"
                className="flex-1 sm:max-w-xs px-3 py-2 text-sm font-mono bg-slate-50 border border-[#CBD5E1] rounded-xl focus:outline-none focus:border-[#0F766E] focus:bg-white"
              />
              <button
                type="button"
                disabled={savingKodeSupervisi}
                onClick={() => void handleSaveKodeSupervisi()}
                className="btn-depth inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 shrink-0"
              >
                {savingKodeSupervisi && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{savingKodeSupervisi ? 'Menyimpan...' : 'Simpan Kode'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopySupervisiLink()}
                className="btn-depth inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-[#0F766E] bg-[#ECFDF5] border border-[#A7F3D0] hover:bg-[#D1FAE5] shrink-0"
              >
                <LinkIcon className="w-3.5 h-3.5" />
                <span>Salin Link Supervisi</span>
              </button>
            </div>
            {supervisiLink && (
              <div className="min-w-0 max-w-full overflow-hidden pt-0.5">
                <p
                  title={supervisiLink}
                  className="block max-w-md truncate text-[11px] font-mono text-slate-500"
                >
                  {supervisiLink}
                </p>
              </div>
            )}
            {supervisiSummary ? (
              <div className="mt-3 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5]/60 p-3.5 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-extrabold text-[#0F766E] tracking-tight">
                      CATATAN &amp; EVALUASI SUPERVISI
                    </p>
                    {supervisiContext.scope && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE]">
                        {supervisiContext.scope}
                      </span>
                    )}
                    {shouldShowMapelBadge(supervisiContext.scope, supervisiContext.mapel) && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-white text-slate-700 border border-slate-200">
                        {supervisiContext.mapel}
                      </span>
                    )}
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-white text-[#0F766E] border border-[#A7F3D0] tabular-nums">
                      {supervisiDocStats.noted} dari {supervisiDocStats.total} dokumen tercatat
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {supervisiSummary.tandaTangan && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-white text-[#047857] border border-[#A7F3D0]">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Terverifikasi</span>
                      </span>
                    )}
                    {supervisiSummary.waktu && (
                      <span className="text-[11px] text-[#047857] tabular-nums">
                        Diperbarui: {formatWaktuIndo(supervisiSummary.waktu)}
                      </span>
                    )}
                  </div>
                </div>
                {supervisiSummary.catatan && (
                  <p className="text-slate-800 whitespace-pre-line leading-relaxed">
                    {supervisiSummary.catatan}
                  </p>
                )}
                {(supervisiSummary.namaKepsek || supervisiSummary.tandaTangan) && (
                  <div className="pt-1.5 border-t border-[#A7F3D0]/70 flex flex-wrap items-center justify-between gap-2">
                    {supervisiSummary.namaKepsek && (
                      <span className="font-semibold text-slate-700">
                        Kepala Sekolah: {supervisiSummary.namaKepsek}
                      </span>
                    )}
                    {supervisiSummary.tandaTangan &&
                      (supervisiSummary.tandaTangan.startsWith('data:image/') ? (
                        <img
                          src={supervisiSummary.tandaTangan}
                          alt="Tanda tangan Kepala Sekolah"
                          className="h-10 max-w-[160px] object-contain bg-white border border-[#A7F3D0] rounded-lg px-1.5 py-0.5"
                        />
                      ) : (
                        <span className="text-[11px] font-semibold text-[#047857]">
                          {supervisiSummary.tandaTangan}
                        </span>
                      ))}
                  </div>
                )}
              </div>
            ) : (
              supervisiDocStats.noted > 0 && (
                <div className="pt-1.5">
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#ECFDF5] text-[#0F766E] border border-[#A7F3D0] tabular-nums">
                    {supervisiDocStats.noted} dari {supervisiDocStats.total} dokumen tercatat
                  </span>
                </div>
              )
            )}
          </div>
        </div>
      )}
      {isGuruMapel &&
        mapelSupervisiSummaries.map((entry) => (
          <div
            key={entry.scope}
            className="surface-card rounded-2xl p-4 sm:p-5 border border-[#A7F3D0] bg-[#ECFDF5]/60 space-y-2 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-extrabold text-[#0F766E] tracking-tight">
                  CATATAN &amp; EVALUASI SUPERVISI
                </p>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE]">
                  {entry.scope}
                </span>
                {shouldShowMapelBadge(entry.scope, entry.mapel) && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-white text-slate-700 border border-slate-200">
                    {entry.mapel}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {entry.tandaTangan && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-white text-[#047857] border border-[#A7F3D0]">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Terverifikasi</span>
                  </span>
                )}
                {entry.waktu && (
                  <span className="text-[11px] text-[#047857] tabular-nums">
                    Diperbarui: {formatWaktuIndo(entry.waktu)}
                  </span>
                )}
              </div>
            </div>
            {entry.catatan && (
              <p className="text-slate-800 whitespace-pre-line leading-relaxed">
                {entry.catatan}
              </p>
            )}
            {(entry.namaKepsek || entry.tandaTangan) && (
              <div className="pt-1.5 border-t border-[#A7F3D0]/70 flex flex-wrap items-center justify-between gap-2">
                {entry.namaKepsek && (
                  <span className="font-semibold text-slate-700">
                    Kepala Sekolah: {entry.namaKepsek}
                  </span>
                )}
                {entry.tandaTangan &&
                  (entry.tandaTangan.startsWith('data:image/') ? (
                    <img
                      src={entry.tandaTangan}
                      alt="Tanda tangan Kepala Sekolah"
                      className="h-10 max-w-[160px] object-contain bg-white border border-[#A7F3D0] rounded-lg px-1.5 py-0.5"
                    />
                  ) : (
                    <span className="text-[11px] font-semibold text-[#047857]">
                      {entry.tandaTangan}
                    </span>
                  ))}
              </div>
            )}
          </div>
        ))}
      {!isGuruMapel && hasMapelSupervisiBlock && (
        <div className="surface-card rounded-2xl p-4 sm:p-5 border border-[#A7F3D0] bg-[#ECFDF5]/60 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-extrabold text-[#0F766E] tracking-tight">
                CATATAN &amp; EVALUASI SUPERVISI
              </p>
              {supervisiContext.scope && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE]">
                  {supervisiContext.scope}
                </span>
              )}
              {shouldShowMapelBadge(supervisiContext.scope, supervisiContext.mapel) && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-white text-slate-700 border border-slate-200">
                  {supervisiContext.mapel}
                </span>
              )}
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-white text-[#0F766E] border border-[#A7F3D0] tabular-nums">
                {supervisiDocStats.noted} dari {supervisiDocStats.total} dokumen tercatat
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {supervisiSummary?.tandaTangan && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-white text-[#047857] border border-[#A7F3D0]">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Terverifikasi</span>
                </span>
              )}
              {supervisiSummary?.waktu && (
                <span className="text-[11px] text-[#047857] tabular-nums">
                  Diperbarui: {formatWaktuIndo(supervisiSummary.waktu)}
                </span>
              )}
            </div>
          </div>
          {supervisiSummary?.catatan && (
            <p className="text-slate-800 whitespace-pre-line leading-relaxed">
              {supervisiSummary.catatan}
            </p>
          )}
          {(supervisiSummary?.namaKepsek || supervisiSummary?.tandaTangan) && (
            <div className="pt-1.5 border-t border-[#A7F3D0]/70 flex flex-wrap items-center justify-between gap-2">
              {supervisiSummary?.namaKepsek && (
                <span className="font-semibold text-slate-700">
                  Kepala Sekolah: {supervisiSummary.namaKepsek}
                </span>
              )}
              {supervisiSummary?.tandaTangan &&
                (supervisiSummary.tandaTangan.startsWith('data:image/') ? (
                  <img
                    src={supervisiSummary.tandaTangan}
                    alt="Tanda tangan Kepala Sekolah"
                    className="h-10 max-w-[160px] object-contain bg-white border border-[#A7F3D0] rounded-lg px-1.5 py-0.5"
                  />
                ) : (
                  <span className="text-[11px] font-semibold text-[#047857]">
                    {supervisiSummary.tandaTangan}
                  </span>
                ))}
            </div>
          )}
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Upload / Link Form */}
      <form
        onSubmit={handleUploadDoc}
        className={`lg:col-span-5 surface-card rounded-2xl p-6 space-y-4 ${
          isGuruMapel
            ? 'border-[#CBD5E1] shadow-[0_12px_28px_-10px_rgba(15,118,110,0.12)]'
            : 'border-[#CBD5E1] shadow-[0_12px_28px_-10px_rgba(37,99,235,0.12)]'
        }`}
      >
        <div>
          <h2 className={`text-base font-bold ${isGuruMapel ? 'text-[#1E293B]' : 'text-slate-900'}`}>
            Arsipkan Administrasi Guru
          </h2>
          <p className={`text-xs mt-0.5 ${isGuruMapel ? 'text-[#52606D]' : 'text-slate-500'}`}>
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
                isGuruMapel ? 'text-[#0F766E]' : 'text-[#2563EB]'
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
            Judul Dokumen <span className="text-[#B91C1C]">*</span>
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
                    ? 'bg-[#0F766E] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(15,118,110,0.25)]'
                    : 'bg-[#2563EB] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(37,99,235,0.22)]'
                  : 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1] shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:bg-[#F8FAFC]'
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
                    ? 'bg-[#0F766E] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(15,118,110,0.25)]'
                    : 'bg-[#2563EB] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(37,99,235,0.22)]'
                  : 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1] shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:bg-[#F8FAFC]'
              }`}
            >
              Tempel Tautan Drive
            </button>
          </div>

          {uploadMode === 'file' ? (
            <label
              className={`flex flex-col items-center justify-center p-5 border-2 border-dashed rounded-xl ui-smooth cursor-pointer text-center ${
                isGuruMapel
                  ? 'border-[#CBD5E1] bg-[#F8FAFC] hover:bg-[#ECFDF5] hover:border-[#0F766E]'
                  : 'border-[#CBD5E1] bg-[#F8FAFC] hover:bg-[#EFF6FF] hover:border-[#2563EB]'
              }`}
            >
              <Upload className={`w-6 h-6 mb-1.5 ${isGuruMapel ? 'text-[#0F766E]' : 'text-[#2563EB]'}`} />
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
          className={`btn-depth w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-bold text-white border border-transparent rounded-xl disabled:opacity-50 ${
            isGuruMapel
              ? 'bg-[#0F766E] hover:bg-[#115E59]'
              : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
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

          {testDocCount > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-1.5 text-[11px] text-amber-900">
              <span>
                Terdeteksi <strong className="tabular-nums">{testDocCount}</strong> entri uji coba
                ({hideTestDocs ? 'disembunyikan sementara' : 'ditandai warna amber untuk dibersihkan manual di Drive/Sheet'}).
              </span>
              <button
                type="button"
                onClick={() => setHideTestDocs((prev) => !prev)}
                className="rounded-lg border border-amber-300 bg-white px-2.5 py-0.5 font-bold text-amber-800 hover:bg-amber-100 shrink-0"
              >
                {hideTestDocs ? `Tampilkan Uji Coba (${testDocCount})` : 'Sembunyikan Uji Coba'}
              </button>
            </div>
          )}
        </div>

        {filteredDocs.length === 0 ? (
          <div className="py-10 text-center">
            <Folder className={`w-9 h-9 mx-auto mb-2 ${isGuruMapel ? 'text-[#0F766E]/60' : 'text-[#2563EB]/50'}`} />
            <p className="text-sm text-slate-600">
              Belum ada dokumen administrasi untuk filter folder ini.
            </p>
          </div>
        ) : (
          <div className={`divide-y ${isGuruMapel ? 'divide-[#D8E2DF]' : 'divide-slate-100'}`}>
            {filteredDocs.map((doc) => {
              const docTitle = doc.Judul_Dokumen || doc.Judul;
              const docNote = doc.Catatan || doc.Keterangan;
              const docUrl = doc.Link_Drive || doc.File_URL;
              const dlMeta = getDirectDownloadMeta(docUrl, docTitle);
              const isRowDownloading = downloadingId === doc.ID_Admin;
              const isSample = isTestDoc(doc);
              return (
                <div
                  key={doc.ID_Admin}
                  className={`py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-4 ${
                    isSample ? 'bg-amber-50/40 px-2.5 -mx-2.5 rounded-xl' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-xs font-medium mb-1 tabular-nums break-words ${
                        isGuruMapel ? 'text-[#0F766E]' : 'text-[#2563EB]'
                      }`}
                    >
                      {doc.Tahun_Pelajaran} / {doc.Semester} / {doc.Kategori.replace(/_/g, ' ')}
                      {doc.Waktu ? ` · ${formatWaktuIndo(doc.Waktu)}` : ''}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="text-sm font-bold text-slate-900 break-words">{docTitle}</h3>
                      {isSample && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                          Uji Coba
                        </span>
                      )}
                    </div>
                    {docNote && (
                      <p className="text-xs text-slate-600 mt-1 break-words">{docNote}</p>
                    )}
                    {(() => {
                      const kepsekNote = getKepsekNote(doc);
                      if (!kepsekNote) return null;
                      return (
                        <div className="mt-2 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5]/60 px-3 py-2 text-xs space-y-0.5">
                          <p className="inline-flex items-center gap-1 font-bold text-[#0F766E]">
                            <MessageSquare className="w-3 h-3 shrink-0" />
                            <span>Catatan Kepala Sekolah</span>
                          </p>
                          <p className="text-slate-800 whitespace-pre-line break-words">
                            {kepsekNote.catatan}
                          </p>
                          <p className="text-[11px] text-[#047857]">
                            Kepala Sekolah{kepsekNote.waktu ? ` · ${formatWaktuIndo(kepsekNote.waktu)}` : ''}
                          </p>
                        </div>
                      );
                    })()}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewForceEmbed(false);
                        setPreviewDoc(doc);
                      }}
                      className="btn-depth inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-bold border rounded-xl whitespace-nowrap text-[#0F172A] bg-[#FFFFFF] hover:bg-[#F8FAFC] border-[#CBD5E1]"
                    >
                      <Eye className="w-3.5 h-3.5 shrink-0" />
                      <span>Preview</span>
                    </button>
                    {docUrl && (
                      <button
                        type="button"
                        disabled={isRowDownloading || downloadingBulk}
                        onClick={() => handleDownloadSingleDoc(doc)}
                        title={
                          dlMeta.formatLabel
                            ? `Unduh langsung (${dlMeta.formatLabel})`
                            : 'Unduh langsung'
                        }
                        className="btn-depth inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-bold border rounded-xl whitespace-nowrap disabled:opacity-60 text-[#0F172A] bg-[#FFFFFF] hover:bg-[#F8FAFC] border-[#CBD5E1]"
                      >
                        {isRowDownloading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        ) : (
                          <Download className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>Unduh</span>
                      </button>
                    )}
                    {docUrl && (
                      <a
                        href={toDriveFileOpenUrl(docUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`btn-depth inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-bold text-white border border-transparent rounded-xl whitespace-nowrap ${
                          isGuruMapel
                            ? 'bg-[#0F766E] hover:bg-[#115E59]'
                            : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
                        }`}
                      >
                        <span>Buka</span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleDeleteDoc(doc)}
                      title="Hapus dokumen"
                      aria-label={`Hapus ${docTitle}`}
                      className="p-2 rounded-xl text-slate-500 hover:text-[#B91C1C] hover:bg-[#FEF2F2] border border-transparent hover:border-[#FECACA] ui-smooth shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Bottom bar: Unduh Arsip Terfilter */}
        {filteredDocs.length > 0 && (
          <div
            className={`pt-4 border-t space-y-3 ${
              isGuruMapel ? 'border-[#D8E2DF]/60' : 'border-slate-200'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <p className={`text-xs font-medium ${isGuruMapel ? 'text-[#134E4A]' : 'text-slate-600'}`}>
                Menampilkan <strong className="tabular-nums">{filteredDocs.length}</strong> arsip
                {downloadableFilteredDocs.length < filteredDocs.length
                  ? ` (${downloadableFilteredDocs.length} siap diunduh)`
                  : ' siap diunduh langsung'}
              </p>

              <div className="flex flex-wrap items-center gap-2">
                {downloadingBulk && (
                  <button
                    type="button"
                    onClick={() => {
                      cancelBulkRef.current = true;
                    }}
                    className="btn-depth inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] hover:bg-[#FEE2E2] whitespace-nowrap"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Hentikan</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={downloadingBulk || downloadableFilteredDocs.length === 0}
                  onClick={handleDownloadFiltered}
                  className={`btn-depth w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold text-white border border-transparent rounded-xl whitespace-nowrap disabled:opacity-50 ${
                    isGuruMapel
                      ? 'bg-[#0F766E] hover:bg-[#115E59]'
                      : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
                  }`}
                >
                  {downloadingBulk ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <Download className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    {downloadingBulk && bulkProgress
                      ? `Mengunduh ${bulkProgress.current}/${bulkProgress.total}...`
                      : `Unduh Arsip Terfilter (${downloadableFilteredDocs.length})`}
                  </span>
                </button>
              </div>
            </div>

            {downloadingBulk && bulkProgress && (
              <div
                className={`rounded-xl border p-3 space-y-1.5 ${
                  isGuruMapel
                    ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
                    : 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1E3A8A]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                  <span className="truncate">Memproses: {bulkProgress.currentTitle}</span>
                  <span className="tabular-nums shrink-0">
                    {bulkProgress.current}/{bulkProgress.total}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-black/10 overflow-hidden">
                  <div
                    className={`h-full rounded-full ui-smooth ${
                      isGuruMapel ? 'bg-[#0F766E]' : 'bg-[#2563EB]'
                    }`}
                    style={{
                      width: `${Math.round((bulkProgress.current / Math.max(1, bulkProgress.total)) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {downloadFallbacks.length > 0 && (
              <div
                className={`rounded-xl border p-3 space-y-2 ${
                  isGuruMapel
                    ? 'bg-[#FFFBEB] border-[#FDE68A]'
                    : 'bg-[#FFFBEB] border-[#FDE68A]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#B45309]" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#B45309]">
                        Tautan Unduhan Cadangan (CORS / Izin Drive)
                      </p>
                      <p className="text-[11px] text-[#B45309]/90">
                        Jika browser membatasi unduhan otomatis atau file perlu izin Google Drive, klik langsung tautan di bawah.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDownloadFallbacks([])}
                    aria-label="Tutup daftar tautan cadangan"
                    className="p-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-white/60 shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                  {downloadFallbacks.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-lg border px-2.5 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#FFFFFF] border-[#FDE68A]"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{item.title}</p>
                        <p className="text-[10px] text-slate-600 truncate">{item.reason}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <a
                          href={item.downloadUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          download
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-white whitespace-nowrap ${
                            isGuruMapel
                              ? 'bg-[#0F766E] hover:bg-[#115E59]'
                              : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
                          }`}
                        >
                          <Download className="w-3 h-3" />
                          <span>Unduh{item.formatLabel ? ` (${item.formatLabel})` : ''}</span>
                        </a>
                        <a
                          href={item.openUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-[#0F172A] bg-[#FFFFFF] border border-[#CBD5E1] hover:bg-[#F8FAFC] whitespace-nowrap"
                        >
                          <span>Buka</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modal Preview Dokumen Drive */}
      {previewDoc && (() => {
        const previewUrl = String(previewDoc.Link_Drive || previewDoc.File_URL || '').trim();
        const showAsImage = Boolean(previewUrl) && !previewForceEmbed && isLikelyImageDoc(previewDoc);
        const imageCandidates = showAsImage ? buildDriveImageCandidates(previewUrl) : [];
        const previewDlMeta = getDirectDownloadMeta(previewUrl, previewDoc.Judul_Dokumen || previewDoc.Judul);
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
                  <p className={`text-xs font-semibold ${isGuruMapel ? 'text-[#0F766E]' : 'text-[#2563EB]'}`}>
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
                        href={previewDlMeta.downloadUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        download={previewDlMeta.fileName}
                        className="btn-depth inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold border rounded-xl text-[#0F172A] bg-[#FFFFFF] border-[#CBD5E1] hover:bg-[#F8FAFC]"
                      >
                        <Download className={`w-3.5 h-3.5 ${isGuruMapel ? 'text-[#0F766E]' : 'text-[#2563EB]'}`} />
                        <span>Unduh</span>
                      </a>
                      <a
                        href={toDriveFileOpenUrl(previewUrl)}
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
    </div>
  );
};
