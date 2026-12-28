import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calculator,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  EyeOff,
  Image as ImageIcon,
  Info,
  Lock,
  Search,
  Star,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  compressImageToBase64,
  deduplicateHasilGasing,
  extractGasingInstruksi,
  extractGasingRawSoal,
  fileToBase64,
  formatWaktuIndo,
  gasPost,
  getGasingPackageId,
  getGasingSoalSyncKeys,
  hasGasingStar100,
  isExternalHttpUrl,
  isItemMarkedDeleted,
  isLegacyGasingExampleId,
  isSoalStatusAktif,
  parseGasingQuestions,
  parseMultiImageUrls,
  recordPendingSavedGasingHasil,
  resolveGasingFotoKoreksiList,
  resolveGasingFotoSiswaList,
  resolveGasingNamaSiswa,
  resolveGasingNoAbsen,
  toDriveFileOpenUrl,
} from '../services/gasApi';
import { GasingSoalItem, HasilGasingItem, PengaturanData } from '../types';
import { DriveImage } from './DriveImage';
import { GasingExportModal } from './GasingExportModal';

interface GasingViewProps {
  gasingSoal: GasingSoalItem[];
  hasilGasing: HasilGasingItem[];
  pengaturan?: PengaturanData;
  onRefreshData: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', title: string, description?: string) => void;
}

interface SelectedPhotoItem {
  id: string;
  file: File;
  previewUrl: string;
}

const normalizeGasingAbsenKey = (raw: unknown): string => {
  const s = String(raw ?? '').trim().replace(/^#/, '').trim();
  if (!s) return '';
  if (/^\d+$/.test(s)) return String(parseInt(s, 10));
  return s.replace(/^0+(?=\d)/, '').toUpperCase();
};

const normalizeGasingPaketKey = (raw: unknown): string =>
  String(raw ?? '').trim().toUpperCase();

export const GasingView: React.FC<GasingViewProps> = ({
  gasingSoal,
  hasilGasing,
  pengaturan,
  onRefreshData,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<'latihan' | 'hasil'>('latihan');
  const [selectedPaketId, setSelectedPaketId] = useState<string>('');

  // Upload form (supports 2+ photos)
  const [namaSiswa, setNamaSiswa] = useState('');
  const [noAbsen, setNoAbsen] = useState('');
  const [selectedFiles, setSelectedFiles] = useState<SelectedPhotoItem[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // Results search, packet filter & lightbox preview modal
  const [searchQuery, setSearchQuery] = useState('');
  const [paketFilter, setPaketFilter] = useState<string>('ALL');
  const [showMultiPaketRekap, setShowMultiPaketRekap] = useState(false);
  const [lightboxData, setLightboxData] = useState<{
    title: string;
    subtitle?: string;
    paketKey?: string;
    urls: string[];
    activeIdx: number;
    zoom: number;
  } | null>(null);
  const [showExportModal, setShowExportModal] = useState(false);
  const questionsSectionRef = useRef<HTMLDivElement>(null);

  const paketActiveMap = useMemo(() => {
    const map = new Map<string, boolean>();
    gasingSoal.forEach((pkg) => {
      const isAktif = isSoalStatusAktif(pkg.Status);
      const candidates = [
        getGasingPackageId(pkg),
        pkg.ID_Paket,
        pkg.ID_Soal,
        pkg.id,
        pkg.kode,
      ];
      candidates.forEach((c) => {
        const clean = String(c || '').trim().toUpperCase();
        if (clean) {
          map.set(clean, isAktif);
        }
      });
    });
    return map;
  }, [gasingSoal]);

  useEffect(() => {
    if (lightboxData?.paketKey && paketActiveMap.get(lightboxData.paketKey) === true) {
      setLightboxData(null);
    }
  }, [lightboxData?.paketKey, paketActiveMap]);

  useEffect(() => {
    void onRefreshData().catch(() => {});
  }, [onRefreshData]);

  useEffect(() => {
    if (!lightboxData) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxData(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxData]);

  const activePackages = useMemo(() => {
    return gasingSoal.filter((item) => {
      const pkgId = getGasingPackageId(item);
      if (!pkgId || isLegacyGasingExampleId(pkgId)) return false;
      if (isItemMarkedDeleted('gasingSoal', getGasingSoalSyncKeys(item))) return false;
      if (!isSoalStatusAktif(item.Status)) return false;
      if (String(item.Judul || '').trim() === '') return false;
      return true;
    });
  }, [gasingSoal]);

  useEffect(() => {
    if (activePackages.length === 0) {
      if (selectedPaketId !== '') setSelectedPaketId('');
      return;
    }
    const stillExists = activePackages.some((p) => getGasingPackageId(p) === selectedPaketId);
    if (!selectedPaketId || !stillExists) {
      setSelectedPaketId(getGasingPackageId(activePackages[0]));
    }
  }, [activePackages, selectedPaketId]);

  const currentPaket = useMemo(() => {
    if (activePackages.length === 0) return null;
    return activePackages.find((p) => getGasingPackageId(p) === selectedPaketId) || activePackages[0];
  }, [activePackages, selectedPaketId]);

  const currentQuestions = useMemo(() => {
    if (!currentPaket) return [];
    return parseGasingQuestions(extractGasingRawSoal(currentPaket));
  }, [currentPaket]);

  const currentInstruksi = useMemo(() => {
    return extractGasingInstruksi(currentPaket);
  }, [currentPaket]);

  const readFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    });

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    if (picked.length === 0) return;

    const validFiles: File[] = [];
    for (const file of picked) {
      if (!file.type.startsWith('image/')) {
        onNotify(
          'warning',
          'Format file tidak didukung',
          'Unggah foto hasil pekerjaan dalam format JPG, PNG, atau WEBP.'
        );
        continue;
      }
      if (file.size > 15 * 1024 * 1024) {
        onNotify(
          'warning',
          'Ukuran foto terlalu besar',
          `Foto "${file.name}" melebihi batas maksimal 15 MB.`
        );
        continue;
      }
      validFiles.push(file);
    }

    if (validFiles.length === 0) return;

    const newItems = await Promise.all(
      validFiles.map(async (file, idx) => ({
        id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        file,
        previewUrl: await readFileAsDataUrl(file),
      }))
    );

    setSelectedFiles((prev) => [...prev, ...newItems].slice(0, 10));
  };

  const handleRemovePhoto = (id: string) => {
    setSelectedFiles((prev) => prev.filter((item) => item.id !== id));
  };

  const loadImageElementFromFile = (file: File): Promise<HTMLImageElement | null> =>
    new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    });

  const mergeGasingPhotosToSingleFile = async (
    files: File[],
    studentLabel: string
  ): Promise<File> => {
    if (files.length <= 1) return files[0];
    const loaded = (await Promise.all(files.map((f) => loadImageElementFromFile(f)))).filter(
      (img): img is HTMLImageElement => img !== null && img.naturalWidth > 0 && img.naturalHeight > 0
    );
    if (loaded.length <= 1) {
      return files[0];
    }

    const headerH = 40;
    const gapY = 12;
    let targetW = loaded.length <= 3 ? 1080 : 920;

    const computeRawHeight = (w: number) =>
      loaded.reduce((acc, img, i) => {
        const scaledH = Math.max(240, Math.round(w * (img.naturalHeight / img.naturalWidth)));
        return acc + headerH + scaledH + (i < loaded.length - 1 ? gapY : 0);
      }, 0);

    let totalH = computeRawHeight(targetW);
    if (totalH > 3600) {
      const shrink = 3600 / totalH;
      targetW = Math.max(680, Math.round(targetW * shrink));
      totalH = computeRawHeight(targetW);
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = totalH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return files[0];

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    let curY = 0;
    loaded.forEach((img, idx) => {
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(0, curY, targetW, headerH);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText(`Lembar ${idx + 1} dari ${loaded.length}`, 16, curY + 26);

      curY += headerH;
      const drawH = Math.max(240, Math.round(targetW * (img.naturalHeight / img.naturalWidth)));
      ctx.drawImage(img, 0, curY, targetW, drawH);
      curY += drawH + gapY;
    });

    const slugName = studentLabel
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '') || 'siswa';
    const outName = `gasing_${slugName}_${loaded.length}lembar_${Date.now()}.jpg`;

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.78)
    );
    if (blob) {
      return new File([blob], outName, { type: 'image/jpeg' });
    }

    const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
    const byteString = atob(dataUrl.split(',')[1] || '');
    const ab = new ArrayBuffer(byteString.length);
    const ia = new Uint8Array(ab);
    for (let i = 0; i < byteString.length; i += 1) {
      ia[i] = byteString.charCodeAt(i);
    }
    return new File([ab], outName, { type: 'image/jpeg' });
  };

  const handleSubmitGasing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPaket) {
      onNotify('warning', 'Paket belum dipilih', 'Pilih paket latihan GASING terlebih dahulu.');
      return;
    }
    if (!namaSiswa.trim() || !noAbsen.trim()) {
      onNotify('warning', 'Identitas belum lengkap', 'Isi Nama Lengkap Siswa dan No. Absen.');
      return;
    }
    if (selectedFiles.length === 0) {
      onNotify(
        'warning',
        'Foto pekerjaan belum dipilih',
        'Ambil atau pilih minimal 1 foto hasil pekerjaan Anda.'
      );
      return;
    }

    const targetPaketId = getGasingPackageId(currentPaket);
    const targetPaketKey = normalizeGasingPaketKey(targetPaketId);
    const targetAbsenKey = normalizeGasingAbsenKey(noAbsen);
    const existingDuplicate = deduplicatedHasil.find((row) => {
      const rowPaketKey = normalizeGasingPaketKey(
        row.ID_Paket || (row as Record<string, unknown>).Paket_Soal || ''
      );
      const rowAbsenKey = normalizeGasingAbsenKey(resolveGasingNoAbsen(row) || row.No_Absen);
      return (
        Boolean(targetPaketKey) &&
        Boolean(targetAbsenKey) &&
        rowPaketKey === targetPaketKey &&
        rowAbsenKey === targetAbsenKey
      );
    });
    if (existingDuplicate) {
      const existingName = resolveGasingNamaSiswa(existingDuplicate) || 'Siswa';
      onNotify(
        'warning',
        'Nomor Absen sudah mengirim paket ini',
        `Nomor Absen ${targetAbsenKey} sudah mengirim pada paket ${targetPaketId} (${existingName}). Silakan hubungi guru agar kiriman lama dihapus terlebih dahulu sebelum mengirim ulang.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const rawFiles = selectedFiles.map((item) => item.file);
      const uploadedCount = rawFiles.length;
      const singleUnifiedFile =
        rawFiles.length > 1
          ? await mergeGasingPhotosToSingleFile(rawFiles, namaSiswa)
          : rawFiles[0];

      const primaryFile =
        rawFiles.length > 1
          ? await fileToBase64(singleUnifiedFile)
          : await compressImageToBase64(singleUnifiedFile);

      const idGasing = `HG-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      const paketId = getGasingPackageId(currentPaket);

      const primaryRes = await gasPost<Record<string, unknown>>('submitGasingSiswa', {
        ID_Gasing: idGasing,
        id: idGasing,
        Semester: currentPaket.Semester || 'Umum',
        ID_Paket: paketId,
        Judul_Paket: currentPaket.Judul || '',
        Nama_Siswa: namaSiswa.trim(),
        No_Absen: noAbsen.trim(),
        Status: 'Belum Dikoreksi',
        fileBase64: primaryFile.base64,
        fileName: primaryFile.fileName,
        mimeType: primaryFile.mimeType,
        targetFolder: '04_Aset_Soal_&_GASING/GASING_01_Hasil_Siswa',
      });

      const returnedRaw =
        primaryRes.data?.Link_Foto_Drive ??
        primaryRes.data?.Foto_Siswa_URL ??
        primaryRes.data?.File_URL ??
        primaryRes.data?.url ??
        '';
      const collectedUrls = parseMultiImageUrls(returnedRaw);
      const finalUrls =
        collectedUrls.length > 0
          ? collectedUrls
          : [
              `data:${primaryFile.mimeType};base64,${primaryFile.base64}`,
            ];
      const finalLinkJoined = finalUrls.join(' | ');

      recordPendingSavedGasingHasil({
        ID_Gasing: idGasing,
        Waktu: new Date().toISOString(),
        Semester: currentPaket.Semester || 'Umum',
        ID_Paket: paketId,
        Nama_Siswa: namaSiswa.trim(),
        No_Absen: noAbsen.trim(),
        Link_Foto_Drive: finalLinkJoined,
        Foto_Siswa_URL: finalUrls[0] || '',
        File_URL: finalUrls[0] || '',
        Nilai_Guru: '',
        Catatan_Guru: '',
        Link_Foto_Koreksi: '',
        Status: 'Belum Dikoreksi',
      });

      setSelectedFiles([]);
      onNotify(
        'success',
        'Foto GASING berhasil dikirim',
        uploadedCount > 1
          ? `${uploadedCount} foto telah digabung menjadi 1 pekerjaan utuh dan masuk ke Panel Guru.`
          : 'Foto hasil pekerjaan Anda sudah masuk ke Panel Guru untuk diperiksa dan dinilai.'
      );
      await onRefreshData();
      setActiveTab('hasil');
    } catch (err) {
      onNotify(
        'error',
        'Gagal mengirim hasil GASING',
        err instanceof Error ? err.message : 'Silakan coba lagi.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const deduplicatedHasil = useMemo(() => deduplicateHasilGasing(hasilGasing), [hasilGasing]);

  const duplicateForCurrentInput = useMemo(() => {
    if (!currentPaket) return null;
    const targetPaketKey = normalizeGasingPaketKey(getGasingPackageId(currentPaket));
    const targetAbsenKey = normalizeGasingAbsenKey(noAbsen);
    if (!targetPaketKey || !targetAbsenKey) return null;
    return (
      deduplicatedHasil.find((row) => {
        const rowPaketKey = normalizeGasingPaketKey(
          row.ID_Paket || (row as Record<string, unknown>).Paket_Soal || ''
        );
        const rowAbsenKey = normalizeGasingAbsenKey(resolveGasingNoAbsen(row) || row.No_Absen);
        return rowPaketKey === targetPaketKey && rowAbsenKey === targetAbsenKey;
      }) || null
    );
  }, [currentPaket, noAbsen, deduplicatedHasil]);

  const availablePaketOptions = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number }>();
    deduplicatedHasil.forEach((row) => {
      const raw = String(
        row.ID_Paket || (row as Record<string, unknown>).Paket_Soal || ''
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

  useEffect(() => {
    if (paketFilter !== 'ALL' && !availablePaketOptions.some((p) => p.key === paketFilter)) {
      setPaketFilter('ALL');
    }
  }, [paketFilter, availablePaketOptions]);

  const paketScopedHasil = useMemo(() => {
    if (paketFilter === 'ALL') return deduplicatedHasil;
    return deduplicatedHasil.filter((row) => {
      const key = String(row.ID_Paket || (row as Record<string, unknown>).Paket_Soal || '')
        .trim()
        .toUpperCase();
      return key === paketFilter;
    });
  }, [deduplicatedHasil, paketFilter]);

  const filteredHasil = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return paketScopedHasil
      .slice()
      .sort((a, b) => String(b.Waktu).localeCompare(String(a.Waktu)))
      .filter((row) => {
        if (!q) return true;
        const nama = resolveGasingNamaSiswa(row);
        const absen = resolveGasingNoAbsen(row);
        const hay = `${row.Nama_Siswa} ${nama} ${row.No_Absen} ${absen} ${row.ID_Paket}`.toLowerCase();
        return hay.includes(q);
      });
  }, [paketScopedHasil, searchQuery]);

  const multiPaketSummaryRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sorted = deduplicatedHasil
      .slice()
      .sort((a, b) => String(b.Waktu).localeCompare(String(a.Waktu)));
    const studentMap = new Map<
      string,
      {
        key: string;
        nama: string;
        absen: string;
        scores: Record<string, { display: string; num: number | null; isStar100: boolean; locked: boolean }>;
      }
    >();
    sorted.forEach((row) => {
      const nama = resolveGasingNamaSiswa(row) || 'Siswa';
      const absen = resolveGasingNoAbsen(row) || '-';
      const studentKey = `${absen.trim().toLowerCase()}__${nama.trim().toLowerCase()}`;
      const pkgKey = String(row.ID_Paket || (row as Record<string, unknown>).Paket_Soal || '')
        .trim()
        .toUpperCase();
      if (!pkgKey) return;
      let entry = studentMap.get(studentKey);
      if (!entry) {
        entry = { key: studentKey, nama, absen, scores: {} };
        studentMap.set(studentKey, entry);
      }
      if (entry.scores[pkgKey]) return;
      const isPaketAktif = paketActiveMap.get(pkgKey) === true;
      const rawNilai = String(row.Nilai_Guru ?? '').trim();
      if (rawNilai === '') {
        entry.scores[pkgKey] = { display: 'Menunggu', num: null, isStar100: false, locked: false };
      } else if (isPaketAktif) {
        entry.scores[pkgKey] = { display: 'Terkunci', num: null, isStar100: false, locked: true };
      } else {
        const parsed = Number(rawNilai);
        const isStar100 = hasGasingStar100(row);
        entry.scores[pkgKey] = {
          display: isStar100 ? '100 ⭐' : rawNilai,
          num: Number.isFinite(parsed) ? parsed : null,
          isStar100,
          locked: false,
        };
      }
    });
    return Array.from(studentMap.values())
      .filter((row) => {
        if (!q) return true;
        return `${row.nama} ${row.absen}`.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const numA = parseInt(a.absen, 10);
        const numB = parseInt(b.absen, 10);
        if (Number.isFinite(numA) && Number.isFinite(numB) && numA !== numB) return numA - numB;
        return a.nama.localeCompare(b.nama, 'id');
      });
  }, [deduplicatedHasil, searchQuery, paketActiveMap]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Header & Capsule Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
        <div className="flex items-center gap-3.5">
          <div className="w-14 h-12 rounded-xl bg-white border-2 border-[#0F766E] p-1.5 shadow-[0_6px_14px_-4px_rgba(15,118,110,0.18)] flex items-center justify-center shrink-0">
            <img
              src="/assets/aistudio/Logo_Gasing_4cf24f85.jpg"
              alt="Logo Matematika GASING"
              className="w-full h-full object-contain"
            />
          </div>
          <div>
            <p className="text-xs font-bold tracking-wider uppercase text-[#0F766E] mb-0.5">
              Numerasi Kelas 5 · Gampang, Asik &amp; Menyenangkan
            </p>
            <h1 className="font-display-bebas text-2xl sm:text-3xl lg:text-[2.1rem] text-[#0F172A] leading-tight">
              Matematika GASING
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'latihan'}
            onClick={() => setActiveTab('latihan')}
            className={`tab-capsule px-5 py-2.5 text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 ${
              activeTab === 'latihan'
                ? 'bg-[#0F766E] text-[#FFFFFF] border-transparent shadow-[0_6px_16px_-4px_rgba(15,23,42,0.22)]'
                : 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1] shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:border-[#0F766E]/50 hover:text-[#0F172A]'
            }`}
          >
            Kerjakan Latihan
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'hasil'}
            onClick={() => setActiveTab('hasil')}
            className={`tab-capsule px-5 py-2.5 text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 ${
              activeTab === 'hasil'
                ? 'bg-[#0F766E] text-[#FFFFFF] border-transparent shadow-[0_6px_16px_-4px_rgba(15,23,42,0.22)]'
                : 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1] shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:border-[#0F766E]/50 hover:text-[#0F172A]'
            }`}
          >
            Cek Hasil GASING
          </button>
        </div>
      </div>

      {activeTab === 'latihan' ? (
        <div key="gasing-latihan" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start animate-view-enter">
          {/* Left: Paket selector & Questions */}
          <div className="lg:col-span-7 space-y-5">
            <div className="surface-card rounded-2xl p-5 space-y-4 border-[#D8E2DF] shadow-[0_10px_24px_-6px_rgba(15,118,110,0.08)]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-bold text-[#0F172A]">Pilih Paket Latihan</h2>
                <span className="px-2.5 py-1 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[11px] font-bold text-[#047857] tabular-nums">
                  {activePackages.length} Paket Aktif
                </span>
              </div>

              {activePackages.length === 0 ? (
                <div className="p-8 text-center rounded-xl bg-[#F4F7F6] border border-[#D8E2DF]">
                  <Calculator className="w-8 h-8 text-[#0F766E] mx-auto mb-2" />
                  <p className="text-sm font-bold text-[#0F172A]">Belum ada paket GASING aktif</p>
                  <p className="text-xs text-[#475569] mt-1">
                    Guru dapat mengaktifkan atau menambahkan paket melalui Panel Guru.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {activePackages.map((pkg, idx) => {
                    const pkgId = getGasingPackageId(pkg);
                    const selected = getGasingPackageId(currentPaket || {}) === pkgId;
                    return (
                      <button
                        key={`${pkgId || 'pkg'}-${idx}`}
                        type="button"
                        onClick={() => {
                          setSelectedPaketId(pkgId);
                          window.setTimeout(() => {
                            questionsSectionRef.current?.scrollIntoView({
                              behavior: 'smooth',
                              block: 'start',
                            });
                          }, 60);
                        }}
                        className={`ui-smooth text-left p-4 rounded-xl border ${
                          selected
                            ? 'border-[#0F766E] bg-[#ECFDF5]/80 shadow-[0_8px_18px_-4px_rgba(15,118,110,0.16)]'
                            : 'border-[#CBD5E1] bg-[#FFFFFF] hover:border-[#0F766E]/60 hover:bg-[#F8FAFC] shadow-[0_2px_6px_rgba(15,23,42,0.06)]'
                        }`}
                      >
                        <p className="text-xs font-mono font-medium text-[#475569] mb-1">
                          {pkgId || '-'}
                        </p>
                        <p className="text-sm font-bold text-[#0F172A]">{pkg.Judul}</p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {currentPaket && (
              <div ref={questionsSectionRef} className="surface-card rounded-2xl p-6 scroll-mt-24">
                <div className="pb-4 mb-5 border-b border-slate-100">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-mono font-bold text-[#B45309] mb-1">
                        Paket {getGasingPackageId(currentPaket) || '-'}
                      </p>
                      <h3 className="text-xl font-bold text-slate-900 break-words">
                        {currentPaket.Judul}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowExportModal(true)}
                      className="btn-depth inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-[#0F172A] bg-[#FFFFFF] hover:bg-[#F8FAFC] border border-[#CBD5E1] shrink-0"
                    >
                      <Download className="w-3.5 h-3.5 text-[#0F766E]" />
                      <span>Unduh Paket Soal</span>
                    </button>
                  </div>
                  {currentInstruksi && (
                    <div className="mt-3.5 rounded-xl bg-[#ECFDF5]/60 border border-[#A7F3D0] px-4 py-3 flex items-start gap-2.5 text-left">
                      <Info className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#047857] mb-0.5">
                          Petunjuk Latihan
                        </p>
                        <p className="text-xs sm:text-sm text-[#0F172A] leading-relaxed whitespace-pre-line">
                          {currentInstruksi}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {currentQuestions.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    Daftar butir soal pada paket ini masih kosong.
                  </p>
                ) : (
                  <ol className="space-y-3">
                    {currentQuestions.map((q) => {
                      const isStar = q.tipe === 'tantangan';
                      return (
                        <li
                          key={q.nomor}
                          className={`p-4 rounded-xl border flex items-start gap-3.5 ${
                            isStar
                              ? 'bg-[#FFFBEB] border-[#FDE68A] shadow-xs'
                              : 'bg-slate-50/80 border-slate-200'
                          }`}
                        >
                          <span
                            className={`w-7 h-7 rounded-lg text-xs font-bold tabular-nums flex items-center justify-center shrink-0 ${
                              isStar
                                ? 'bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A] shadow-xs'
                                : 'bg-[#0F766E] text-[#FFFFFF]'
                            }`}
                          >
                            {isStar ? <Star className="w-4 h-4 fill-current" /> : q.nomor}
                          </span>
                          <div className="flex-1 min-w-0">
                            {isStar && (
                              <p className="text-xs font-bold text-[#B45309] mb-0.5">
                                ★ Soal Tantangan
                              </p>
                            )}
                            <p className="text-sm sm:text-base font-semibold text-slate-900 leading-relaxed whitespace-pre-line">
                              {q.soal}
                            </p>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>
            )}
          </div>

          {/* Right: Photo upload form */}
          <form
            onSubmit={handleSubmitGasing}
            className="lg:col-span-5 surface-card rounded-2xl p-6 space-y-5 border-[#D8E2DF] shadow-[0_12px_28px_-10px_rgba(15,118,110,0.08)]"
          >
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Kirim Foto Hasil Pekerjaan
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Tulis langkah pengerjaan pada buku tulis, lalu foto dan kirimkan.
              </p>
            </div>

            <div className="space-y-3.5">
              <div>
                <label
                  htmlFor="gasing-nama"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Nama Lengkap Siswa <span className="text-rose-600">*</span>
                </label>
                <input
                  id="gasing-nama"
                  type="text"
                  required
                  value={namaSiswa}
                  onChange={(e) => setNamaSiswa(e.target.value)}
                  placeholder="Contoh: I Made Arya Putra"
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-[#CBD5E1] rounded-xl focus:outline-none focus:border-[#0F766E] focus:bg-white"
                />
              </div>

              <div>
                <label
                  htmlFor="gasing-absen"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  No. Absen <span className="text-[#B91C1C]">*</span>
                </label>
                <input
                  id="gasing-absen"
                  type="number"
                  min={1}
                  required
                  value={noAbsen}
                  onChange={(e) => setNoAbsen(e.target.value)}
                  placeholder="Contoh: 5"
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-[#CBD5E1] rounded-xl tabular-nums focus:outline-none focus:border-[#0F766E] focus:bg-white"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="block text-xs font-semibold text-slate-700">
                    Foto Hasil Pekerjaan <span className="text-[#B91C1C]">*</span>
                  </span>
                  {selectedFiles.length > 0 && (
                    <span className="text-[11px] font-bold text-[#047857] tabular-nums">
                      {selectedFiles.length} foto terpilih
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="flex flex-col items-center justify-center p-4 border-2 border-dashed border-[#A7F3D0] rounded-xl bg-[#ECFDF5]/50 hover:bg-[#ECFDF5] hover:border-[#0F766E] ui-smooth cursor-pointer text-center">
                    <Camera className="w-6 h-6 text-[#0F766E] mb-1.5" />
                    <span className="text-xs sm:text-sm font-bold text-slate-800">
                      Ambil Foto Kamera
                    </span>
                    <span className="text-[11px] text-slate-500 mt-0.5">
                      Bisa tambah beberapa lembar
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handleFileChange}
                      className="sr-only"
                    />
                  </label>
                  <label className="flex flex-col items-center justify-center p-4 border-2 border-dashed border-[#CBD5E1] rounded-xl bg-[#F4F7F6] hover:bg-[#ECFDF5]/50 hover:border-[#0F766E] ui-smooth cursor-pointer text-center">
                    <ImageIcon className="w-6 h-6 text-[#0F766E] mb-1.5" />
                    <span className="text-xs sm:text-sm font-bold text-slate-800">
                      Pilih dari Galeri
                    </span>
                    <span className="text-[11px] text-slate-500 mt-0.5">
                      Pilih 1 atau lebih foto · Maks. 15 MB
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={handleFileChange}
                      className="sr-only"
                    />
                  </label>
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5">
                  Jika pengerjaan lebih dari 1 halaman buku, silakan tambah foto lembar ke-2 dan seterusnya.
                </p>
              </div>

              {selectedFiles.length > 0 && (
                <div className="grid grid-cols-2 gap-2.5">
                  {selectedFiles.map((photo, idx) => (
                    <div
                      key={photo.id}
                      className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-50 shadow-xs"
                    >
                      <span className="absolute top-1.5 left-1.5 z-10 px-2 py-0.5 rounded-md bg-slate-900/75 text-white text-[10px] font-bold tabular-nums">
                        Lembar {idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemovePhoto(photo.id)}
                        aria-label={`Hapus foto lembar ${idx + 1}`}
                        className="absolute top-1.5 right-1.5 z-10 p-1 rounded-full bg-white/90 text-rose-700 border border-rose-200 hover:bg-rose-50 shadow-xs"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                      <img
                        src={photo.previewUrl}
                        alt={`Pratinjau lembar ${idx + 1}`}
                        className="w-full h-36 object-cover"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {duplicateForCurrentInput && currentPaket && (
              <div
                role="alert"
                className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-3.5 py-2.5 text-xs text-[#92400E] leading-relaxed"
              >
                <p className="font-bold">
                  Kiriman sudah ada (batas 1x kirim per paket)
                </p>
                <p className="mt-0.5">
                  Nomor Absen{' '}
                  <span className="font-mono font-bold">
                    {normalizeGasingAbsenKey(noAbsen)}
                  </span>{' '}
                  sudah mengirim pada paket{' '}
                  <span className="font-mono font-bold">
                    {getGasingPackageId(currentPaket)}
                  </span>
                  . Hubungi guru agar kiriman lama dihapus terlebih dahulu jika ingin mengirim ulang.
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !currentPaket}
              className="btn-depth w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-bold text-[#FFFFFF] bg-[#0F766E] hover:bg-[#115E59] border border-transparent rounded-xl disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              <span>
                {submitting
                  ? 'Mengunggah Foto...'
                  : selectedFiles.length > 1
                  ? `Kirim ${selectedFiles.length} Foto Pekerjaan`
                  : 'Kirim Pekerjaan GASING'}
              </span>
            </button>
          </form>
        </div>
      ) : (
        /* Cek Hasil GASING */
        <div key="gasing-hasil" className="space-y-5 animate-view-enter">
          <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
              <div className="flex flex-wrap items-center gap-2.5 text-xs tabular-nums">
                <span className="px-3 py-1.5 rounded-full bg-[#FFFBEB] border border-[#FDE68A] text-[#B45309] font-bold">
                  Belum Dikoreksi:{' '}
                  {paketScopedHasil.filter((h) => String(h.Nilai_Guru ?? '').trim() === '').length}
                </span>
                <span className="px-3 py-1.5 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#047857] font-bold">
                  Sudah Dikoreksi:{' '}
                  {paketScopedHasil.filter((h) => String(h.Nilai_Guru ?? '').trim() !== '').length}
                </span>
                <span className="text-slate-500 font-medium">
                  {filteredHasil.length} kiriman
                </span>
              </div>
            </div>

            {availablePaketOptions.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter paket GASING">
                  <button
                    type="button"
                    aria-pressed={paketFilter === 'ALL'}
                    onClick={() => setPaketFilter('ALL')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap tabular-nums ${
                      paketFilter === 'ALL'
                        ? 'bg-[#0F766E] text-white border-[#0F766E]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-[#ECFDF5] hover:border-[#A7F3D0] hover:text-[#047857]'
                    }`}
                  >
                    Semua Paket ({deduplicatedHasil.length})
                  </button>
                  {availablePaketOptions.map((pkg) => {
                    const active = paketFilter === pkg.key;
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

                {multiPaketSummaryRows.length > 0 && (
                  <button
                    type="button"
                    aria-expanded={showMultiPaketRekap}
                    onClick={() => setShowMultiPaketRekap((v) => !v)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap ${
                      showMultiPaketRekap
                        ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                        : 'bg-white text-[#0F172A] border-[#CBD5E1] hover:bg-slate-50'
                    }`}
                  >
                    {showMultiPaketRekap
                      ? 'Tutup Rekap Paket'
                      : `Rekap Nilai Paket (${multiPaketSummaryRows.length} siswa)`}
                  </button>
                )}
              </div>
            )}
          </div>

          {showMultiPaketRekap && multiPaketSummaryRows.length > 0 && (
            <div className="surface-card rounded-2xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 bg-[#F4F7F6] flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#0F172A]">
                  Rekap Nilai per Paket ({availablePaketOptions.length} Paket)
                </h3>
                <span className="text-[11px] font-medium text-slate-500">
                  Nilai paket yang masih Aktif tetap disembunyikan sampai paket ditutup.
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
                            if (cell.locked) {
                              return (
                                <td key={pkg.key} className="py-2.5 px-3 text-center text-slate-500 whitespace-nowrap">
                                  <span className="inline-flex items-center gap-1 text-[11px] font-medium">
                                    <Lock className="w-3 h-3" />
                                    Terkunci
                                  </span>
                                </td>
                              );
                            }
                            if (cell.num === null) {
                              return (
                                <td key={pkg.key} className="py-2.5 px-3 text-center whitespace-nowrap">
                                  <span className="text-[11px] font-bold text-[#B45309]">
                                    Belum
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
              <p className="text-xs text-slate-500 px-4 py-2.5">
                Catatan: Rata-rata diambil dari paket yang sudah dinilai. Tanda '-' tidak dihitung sebagai nilai 0, dan nilai paket yang masih dibuka baru tampil setelah ditutup.
              </p>
            </div>
          )}

          {filteredHasil.length === 0 ? (
            <div className="surface-card rounded-2xl p-10 text-center">
              <ImageIcon className="w-10 h-10 text-amber-300 mx-auto mb-3" />
              <h2 className="text-lg font-bold text-slate-900 mb-1">
                Belum ada kiriman hasil GASING
              </h2>
              <p className="text-sm text-slate-600">
                Status koreksi dan nilai guru akan tampil di sini.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {filteredHasil.map((item) => {
                const nilaiStr = String(item.Nilai_Guru ?? '').trim();
                const sudahDinilai = nilaiStr !== '';
                const namaSiswaItem = resolveGasingNamaSiswa(item) || 'Siswa';
                const noAbsenItem = resolveGasingNoAbsen(item) || '-';
                const fotoSiswaList = resolveGasingFotoSiswaList(item);
                const fotoKoreksiList = resolveGasingFotoKoreksiList(item);
                const fotoKoreksi = fotoKoreksiList[0] || '';
                const rawPaketKey = String(
                  item.ID_Paket || (item as Record<string, unknown>).Paket_Soal || ''
                )
                  .trim()
                  .toUpperCase();
                const isPaketAktif = rawPaketKey ? paketActiveMap.get(rawPaketKey) === true : false;
                return (
                  <article
                    key={item.ID_Gasing}
                    className="surface-card ui-smooth rounded-2xl p-6 flex flex-col justify-between gap-4 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_-8px_rgba(15,23,42,0.14)]"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3 mb-3">
                        <div>
                          <p className="text-xs font-medium text-slate-500 mb-1 tabular-nums">
                            Paket <span className="font-mono">{item.ID_Paket}</span> ·{' '}
                            {formatWaktuIndo(item.Waktu)}
                          </p>
                          <h3 className="text-lg font-bold text-slate-900">
                            {namaSiswaItem} (Absen {noAbsenItem})
                          </h3>
                        </div>

                        <div className="text-right shrink-0">
                          {sudahDinilai ? (
                            isPaketAktif ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-xs font-bold text-[#047857]">
                                <EyeOff className="w-3.5 h-3.5" />
                                <span>Sudah Dikoreksi · Menunggu Paket Ditutup</span>
                              </span>
                            ) : (
                              (() => {
                                const isStar100 = hasGasingStar100(item);
                                return (
                                  <div
                                    className={`px-4 py-2.5 rounded-2xl border-2 text-center min-w-[6.75rem] shadow-xs whitespace-nowrap ${
                                      isStar100
                                        ? 'bg-[#FEF3C7] border-[#D97706]'
                                        : 'bg-[#ECFDF5] border-[#059669]'
                                    }`}
                                  >
                                    <p
                                      className={`text-[11px] font-extrabold uppercase tracking-wide ${
                                        isStar100 ? 'text-[#78350F]' : 'text-[#065F46]'
                                      }`}
                                    >
                                      Nilai Guru
                                    </p>
                                    <p
                                      className={`text-2xl sm:text-[1.75rem] font-extrabold font-mono tabular-nums leading-none mt-1 whitespace-nowrap ${
                                        isStar100 ? 'text-[#78350F]' : 'text-[#065F46]'
                                      }`}
                                    >
                                      {isStar100 ? '100 ⭐' : nilaiStr}
                                    </p>
                                  </div>
                                );
                              })()
                            )
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FFFBEB] border border-[#FDE68A] text-xs font-bold text-[#B45309]">
                              <Clock className="w-3.5 h-3.5" />
                              Menunggu Koreksi
                            </span>
                          )}
                        </div>
                      </div>

                      {!isPaketAktif && item.Catatan_Guru && (
                        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-700 mb-3">
                          <p className="text-xs font-bold text-slate-600 mb-1">Catatan Guru</p>
                          <p className="leading-relaxed whitespace-pre-line">{item.Catatan_Guru}</p>
                        </div>
                      )}

                      {!isPaketAktif && fotoKoreksi && (
                        <div className="mb-3 rounded-xl overflow-hidden border border-[#A7F3D0] bg-[#ECFDF5]/40 p-2 space-y-2">
                          <p className="text-[11px] font-bold text-[#047857]">
                            Pratinjau Hasil Koreksi Guru{fotoKoreksiList.length > 1 ? ` (${fotoKoreksiList.length} Lembar)` : ''}:
                          </p>
                          <div className={fotoKoreksiList.length > 1 ? 'grid grid-cols-1 sm:grid-cols-2 gap-2' : ''}>
                            {fotoKoreksiList.map((kUrl, kIdx) => (
                              <button
                                key={`${item.ID_Gasing}-kimg-${kIdx}`}
                                type="button"
                                onClick={() =>
                                  setLightboxData({
                                    title: `Hasil Koreksi Guru · ${namaSiswaItem}`,
                                    subtitle: `Paket ${item.ID_Paket || '-'}${sudahDinilai ? ` · Nilai ${nilaiStr}` : ''}`,
                                    paketKey: rawPaketKey,
                                    urls: fotoKoreksiList,
                                    activeIdx: kIdx,
                                    zoom: 1,
                                  })
                                }
                                title="Ketuk untuk memperbesar foto hasil koreksi"
                                className="w-full block rounded-lg overflow-hidden bg-white hover:opacity-95 focus-visible:outline-2 focus-visible:outline-[#0F766E] cursor-zoom-in"
                              >
                                <DriveImage
                                  src={kUrl}
                                  alt={`Hasil koreksi ${item.Nama_Siswa} lembar ${kIdx + 1}`}
                                  className="w-full max-h-48 object-contain rounded-lg bg-white"
                                />
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2.5">
                      {isPaketAktif ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                          <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>
                            Detail nilai, catatan &amp; foto hasil koreksi disembunyikan selama paket berstatus Aktif.
                          </span>
                        </span>
                      ) : (
                        <>
                          {fotoSiswaList.map((fotoUrl, photoIdx) =>
                            isExternalHttpUrl(fotoUrl) ? (
                              <a
                                key={`${item.ID_Gasing}-foto-${photoIdx}`}
                                href={toDriveFileOpenUrl(fotoUrl)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="btn-depth inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F172A] bg-[#FFFFFF] border border-[#CBD5E1] rounded-xl hover:bg-[#F8FAFC]"
                              >
                                <ImageIcon className="w-3.5 h-3.5" />
                                <span>
                                  {fotoSiswaList.length > 1 ? `Foto Lembar ${photoIdx + 1}` : 'Foto Siswa'}
                                </span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : (
                              <button
                                key={`${item.ID_Gasing}-foto-${photoIdx}`}
                                type="button"
                                onClick={() =>
                                  setLightboxData({
                                    title: `Foto Pekerjaan · ${namaSiswaItem}`,
                                    subtitle: `Paket ${item.ID_Paket || '-'}`,
                                    paketKey: rawPaketKey,
                                    urls: fotoSiswaList,
                                    activeIdx: photoIdx,
                                    zoom: 1,
                                  })
                                }
                                className="btn-depth inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F172A] bg-[#FFFFFF] border border-[#CBD5E1] rounded-xl hover:bg-[#F8FAFC]"
                              >
                                <ImageIcon className="w-3.5 h-3.5" />
                                <span>
                                  {fotoSiswaList.length > 1 ? `Foto Lembar ${photoIdx + 1}` : 'Foto Siswa'}
                                </span>
                              </button>
                            )
                          )}
                          {fotoKoreksiList.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setLightboxData({
                                  title: `Hasil Koreksi Guru · ${namaSiswaItem}`,
                                  subtitle: `Paket ${item.ID_Paket || '-'}${sudahDinilai ? ` · Nilai ${nilaiStr}` : ''}`,
                                  paketKey: rawPaketKey,
                                  urls: fotoKoreksiList,
                                  activeIdx: 0,
                                  zoom: 1,
                                })
                              }
                              className="btn-depth inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#FFFFFF] bg-[#0F766E] border border-transparent rounded-xl hover:bg-[#115E59] cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Lihat Foto Koreksi Guru</span>
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Fullscreen Responsive Lightbox Modal for Viewing Correction Photos */}
      {lightboxData && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightboxData.title}
          className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
          onClick={() => setLightboxData(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-enter bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[94vh] flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-4 py-3 sm:px-5 sm:py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5 bg-white">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                  {lightboxData.title}
                </h3>
                {lightboxData.subtitle && (
                  <p className="text-xs text-slate-500 truncate">{lightboxData.subtitle}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                {/* Zoom Controls */}
                <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5">
                  <button
                    type="button"
                    aria-label="Perkecil gambar"
                    onClick={() =>
                      setLightboxData((prev) =>
                        prev ? { ...prev, zoom: Math.max(0.75, Number((prev.zoom - 0.25).toFixed(2))) } : null
                      )
                    }
                    className="p-1.5 rounded-lg text-slate-700 hover:bg-white transition-colors"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxData((prev) => (prev ? { ...prev, zoom: 1 } : null))
                    }
                    className="px-2 py-1 text-xs font-bold font-mono tabular-nums text-slate-700 hover:bg-white rounded-lg"
                  >
                    {Math.round(lightboxData.zoom * 100)}%
                  </button>
                  <button
                    type="button"
                    aria-label="Perbesar gambar"
                    onClick={() =>
                      setLightboxData((prev) =>
                        prev ? { ...prev, zoom: Math.min(2.5, Number((prev.zoom + 0.25).toFixed(2))) } : null
                      )
                    }
                    className="p-1.5 rounded-lg text-slate-700 hover:bg-white transition-colors"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                </div>

                {isExternalHttpUrl(lightboxData.urls[lightboxData.activeIdx]) && (
                  <a
                    href={toDriveFileOpenUrl(lightboxData.urls[lightboxData.activeIdx])}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F172A] bg-[#FFFFFF] border border-[#CBD5E1] rounded-xl hover:bg-[#F8FAFC]"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-[#0F766E]" />
                    <span className="hidden sm:inline">Buka di Tab Baru</span>
                    <span className="sm:hidden">Tab Baru</span>
                  </a>
                )}

                <button
                  type="button"
                  onClick={() => setLightboxData(null)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-[#0F172A] bg-[#FFFFFF] border border-[#CBD5E1] hover:bg-[#F8FAFC] rounded-xl"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Tutup</span>
                </button>
              </div>
            </div>

            {lightboxData.urls.length > 1 && (
              <div className="px-4 py-2 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center gap-1.5">
                {lightboxData.urls.map((_, uIdx) => (
                  <button
                    key={`lb-tab-${uIdx}`}
                    type="button"
                    onClick={() =>
                      setLightboxData((prev) => (prev ? { ...prev, activeIdx: uIdx, zoom: 1 } : null))
                    }
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                      lightboxData.activeIdx === uIdx
                        ? 'bg-[#0F766E] text-[#FFFFFF]'
                        : 'bg-[#FFFFFF] text-[#334155] border border-[#CBD5E1] hover:bg-[#F8FAFC]'
                    }`}
                  >
                    Lembar {uIdx + 1}
                  </button>
                ))}
              </div>
            )}

            {/* Scrollable & Zoomable Image Stage */}
            <div className="flex-1 overflow-auto bg-slate-900/10 p-3 sm:p-5 flex items-start justify-center">
              <div
                style={{
                  width: lightboxData.zoom === 1 ? '100%' : `${Math.round(lightboxData.zoom * 100)}%`,
                  maxWidth: lightboxData.zoom === 1 ? '56rem' : 'none',
                }}
                className="mx-auto transition-[width] duration-150"
              >
                <DriveImage
                  src={lightboxData.urls[lightboxData.activeIdx]}
                  alt={lightboxData.title}
                  className="w-full h-auto rounded-xl border border-slate-200 bg-white shadow-md"
                  fallback={
                    <div className="p-8 rounded-xl bg-white border border-slate-200 text-center space-y-3">
                      <ImageIcon className="w-10 h-10 text-slate-400 mx-auto" />
                      <p className="text-sm font-semibold text-slate-800">
                        Pratinjau gambar belum dapat ditampilkan langsung.
                      </p>
                      {isExternalHttpUrl(lightboxData.urls[lightboxData.activeIdx]) && (
                        <a
                          href={toDriveFileOpenUrl(lightboxData.urls[lightboxData.activeIdx])}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-[#FFFFFF] bg-[#0F766E] rounded-xl hover:bg-[#115E59]"
                        >
                          <span>Buka File di Google Drive</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  }
                />
              </div>
            </div>
          </div>
        </div>
      )}
      {showExportModal && currentPaket && (
        <GasingExportModal
          packages={[currentPaket]}
          pengaturan={pengaturan}
          onClose={() => setShowExportModal(false)}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};
