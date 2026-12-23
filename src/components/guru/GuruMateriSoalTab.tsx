import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileQuestion,
  FileText,
  Image as ImageIcon,
  Layers,
  Link2,
  PauseCircle,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { DEFAULT_MAPEL_LIST, JENIS_TES_OPTIONS, getMapelLabel, isAgamaOrBahasaBaliMapel } from '../../constants';
import {
  extractGoogleDriveId,
  fileToBase64,
  gasPost,
  getActiveGuruPin,
  getDurasiPaketMenit,
  getMateriSyncKeys,
  getSoalSyncKeys,
  isNonPgTipe,
  isSoalStatusAktif,
  makePaketDurationKey,
  markItemsDeleted,
  normalizeJenisTes,
  normalizeMapelCode,
  normalizePaketSoal,
  normalizeSemester,
  recordPendingSavedSoal,
  removePendingSavedSoalByIds,
  resolveSoalTeksBacaan,
  saveDurasiPaketToServer,
  saveSoalWacana,
  syncSoalWacanaToServer,
} from '../../services/gasApi';
import { MateriItem, PengaturanData, SoalItem } from '../../types';
import { isWacanaEmpty, sanitizeWacanaHtml, WacanaRichEditor } from '../../utils/wacanaFormat';
import {
  AtomicSoalType,
  decodeBsStatements,
  decodeMatchingData,
  decodePgkOptions,
  detectPackageModeLabel,
  encodeBsStatements,
  encodeMatchingData,
  encodePgkOptions,
  formatReadableStudentAnswer,
  GABUNGAN_OBJEKTIF_TYPES,
  GABUNGAN_TYPES,
  getSoalTipeShortLabel,
  isPackageFilterMatch,
  normalizeAtomicSoalTipe,
  normalizeBsKey,
  normalizePgkKey,
  OPTION_LETTERS,
  parseMatchingPairs,
  serializeMatchingPairs,
  SOAL_TIPE_DROPDOWN_OPTIONS,
  SoalPackageMode,
  SoalTipeDropdownValue,
} from '../../utils/soalTypes';
import {
  buildMasterMateriDocxFileName,
  generateMasterMateriDocxBlob,
} from '../../utils/materiDocxMaster';
import {
  compressImageDataUrl,
  MateriDocxParseResult,
  parseMateriDocxFile,
  parseMateriRichBlocks,
  serializeMateriBlocksToPlainText,
} from '../../utils/materiDocxParser';
import {
  createMateriSectionId,
  extractSubSectionImagesFromContent,
  formatPastedMateri,
  groupMateriTextLines,
  MateriSubSection,
  MateriSubSectionImage,
  parseMateriSubSections,
  serializeMateriSubSections,
  sortMateriList,
  splitInlineBold,
  stripMateriFormattingForPreview,
} from '../../utils/materiFormat';
import {
  appendReferensiToIsiMateri,
  getReferensiDisplayLabel,
  isValidHttpUrl,
  MateriReferensiLink,
  normalizeReferensiLinks,
} from '../../utils/materiReferensi';
import { DriveImage } from '../DriveImage';
import { GuruBulkImportSoalModal } from './GuruBulkImportSoalModal';
import { GuruExportSoalModal } from './GuruExportSoalModal';

interface GuruMateriSoalTabProps {
  mode: 'materi' | 'soal';
  materi: MateriItem[];
  soal: SoalItem[];
  daftarMapel: string[];
  isGuruMapel?: boolean;
  pengaturan?: PengaturanData;
  onPengaturanChange?: (patch: Partial<PengaturanData>) => void;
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
  isGuruMapel = false,
  pengaturan,
  onPengaturanChange,
  onMateriChange,
  onSoalChange,
  onRefreshData,
  onNotify,
}) => {
  const mapelOptions = daftarMapel.length > 0 ? daftarMapel : DEFAULT_MAPEL_LIST;
  const [selectedMapel, setSelectedMapel] = useState<string>(mapelOptions[0]);

  useEffect(() => {
    if (!mapelOptions.some((code) => normalizeMapelCode(code) === normalizeMapelCode(selectedMapel))) {
      setSelectedMapel(mapelOptions[0]);
    }
  }, [mapelOptions, selectedMapel]);
  const [filterSemesterMateri, setFilterSemesterMateri] = useState<'Semester 1' | 'Semester 2'>('Semester 1');
  const [filterSemesterSoal, setFilterSemesterSoal] = useState<'Semester 1' | 'Semester 2'>('Semester 1');
  const [filterPaketKey, setFilterPaketKey] = useState<string>('ALL');
  const [filterJenisTes, setFilterJenisTes] = useState<string>('ALL');
  const [filterStatusSoal, setFilterStatusSoal] = useState<'ALL' | 'Aktif' | 'Nonaktif'>('ALL');
  const [filterTipeSoal, setFilterTipeSoal] = useState<'ALL' | SoalTipeDropdownValue>('ALL');
  const [showExportSoalModal, setShowExportSoalModal] = useState(false);
  const [togglingPaketKey, setTogglingPaketKey] = useState<string | null>(null);
  const [deletingPaketKey, setDeletingPaketKey] = useState<string | null>(null);
  const [confirmDeletePaket, setConfirmDeletePaket] = useState<{
    key: string;
    jenisTes: string;
    paketSoal: string;
    items: SoalItem[];
    activeCount: number;
  } | null>(null);
  const [togglingSoalId, setTogglingSoalId] = useState<string | null>(null);
  const [durasiDrafts, setDurasiDrafts] = useState<Record<string, string>>({});
  const [savingDurasiKey, setSavingDurasiKey] = useState<string | null>(null);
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
  const [editingMateriId, setEditingMateriId] = useState<string | null>(null);
  const [editingMateriOriginalJudul, setEditingMateriOriginalJudul] = useState<string>('');
  const [downloadingMasterMateri, setDownloadingMasterMateri] = useState(false);
  const [togglingMateriId, setTogglingMateriId] = useState<string | null>(null);
  const [parsingMateriDocx, setParsingMateriDocx] = useState(false);
  const [materiDocxPreview, setMateriDocxPreview] = useState<MateriDocxParseResult | null>(null);
  const [materiInputMode, setMateriInputMode] = useState<'paste' | 'sections'>('paste');
  const [materiSubSections, setMateriSubSections] = useState<MateriSubSection[]>(() => [
    { id: createMateriSectionId(), title: '', content: '' },
  ]);
  const [referensiDrafts, setReferensiDrafts] = useState<Array<{ id: string; title: string; url: string }>>(() => [
    { id: createMateriSectionId(), title: '', url: '' },
  ]);
  const [uploadingSubImgId, setUploadingSubImgId] = useState<string | null>(null);
  const [previewMateriItem, setPreviewMateriItem] = useState<MateriItem | null>(null);
  const [previewActiveTab, setPreviewActiveTab] = useState<string>('ALL');
  const materiFormRef = useRef<HTMLFormElement>(null);

  // Soal Form State
  const [soalForm, setSoalForm] = useState({
    ID_Soal: '',
    Semester: 'Semester 1',
    Jenis_Tes: 'UH',
    Paket_Soal: 'Paket 1',
    Bab_Topik: '',
    Status: 'Aktif',
    Tipe_Soal: 'PG',
    Teks_Bacaan: '',
    Pertanyaan: '',
    Gambar_URL: '',
    Opsi_A: '',
    Opsi_B: '',
    Opsi_C: '',
    Opsi_D: '',
    Kunci_Jawaban: 'A',
    Kisi_Kisi: '',
    Bobot: 1,
    Durasi_Paket: '',
  });
  const [soalImageFile, setSoalImageFile] = useState<File | null>(null);
  const [editingSoalId, setEditingSoalId] = useState<string | null>(null);
  const [activePackageMode, setActivePackageMode] = useState<'' | SoalPackageMode>('');
  const [pgkOptions, setPgkOptions] = useState<string[]>(['', '', '', '']);
  const [pgkKeys, setPgkKeys] = useState<string[]>(['A']);
  const [bsRows, setBsRows] = useState<Array<{ statement: string; key: 'B' | 'S' }>>([
    { statement: '', key: 'B' },
    { statement: '', key: 'S' },
  ]);
  const [matchLeft, setMatchLeft] = useState<string[]>(['', '']);
  const [matchRight, setMatchRight] = useState<string[]>(['', '']);
  const [matchKeys, setMatchKeys] = useState<Record<number, string>>({ 1: 'A', 2: 'B' });
  const [soalEditorSeq, setSoalEditorSeq] = useState(0);
  const [showKisiHelper, setShowKisiHelper] = useState(false);
  const [showBulkImportModal, setShowBulkImportModal] = useState(false);
  const soalFormRef = useRef<HTMLFormElement>(null);

  const filteredMateri = useMemo(
    () =>
      sortMateriList(
        materi.filter(
          (m) =>
            normalizeMapelCode(m.Mapel) === normalizeMapelCode(selectedMapel) &&
            normalizeSemester(m.Semester) === filterSemesterMateri
        )
      ),
    [materi, selectedMapel, filterSemesterMateri]
  );

  const filteredSoal = useMemo(
    () =>
      soal.filter(
        (s) =>
          normalizeMapelCode(s.Mapel) === normalizeMapelCode(selectedMapel) &&
          normalizeSemester(s.Semester) === filterSemesterSoal
      ),
    [soal, selectedMapel, filterSemesterSoal]
  );

  const materiRecapByMapel = useMemo(() => {
    const order = new Set<string>(mapelOptions.map((c) => normalizeMapelCode(c)));
    materi.forEach((m) => order.add(normalizeMapelCode(m.Mapel)));
    const map = new Map<
      string,
      {
        code: string;
        total: number;
        sem1: number;
        sem2: number;
        aktif: number;
      }
    >();
    order.forEach((code) => {
      map.set(code, { code, total: 0, sem1: 0, sem2: 0, aktif: 0 });
    });
    materi.forEach((m) => {
      const code = normalizeMapelCode(m.Mapel);
      const entry = map.get(code) || { code, total: 0, sem1: 0, sem2: 0, aktif: 0 };
      entry.total += 1;
      const sem = normalizeSemester(m.Semester);
      if (sem === 'Semester 1') entry.sem1 += 1;
      else if (sem === 'Semester 2') entry.sem2 += 1;
      if ((m.Status || 'Aktif').toLowerCase() !== 'nonaktif') entry.aktif += 1;
      map.set(code, entry);
    });
    return Array.from(map.values()).sort((a, b) => {
      if ((a.total > 0) !== (b.total > 0)) return a.total > 0 ? -1 : 1;
      return b.total - a.total;
    });
  }, [materi, mapelOptions]);

  const soalRecapByMapel = useMemo(() => {
    const jenisOrder: Record<string, number> = { UH: 1, STS: 2, SAS: 3, SAT: 4 };
    const order = new Set<string>(mapelOptions.map((c) => normalizeMapelCode(c)));
    soal.forEach((s) => order.add(normalizeMapelCode(s.Mapel)));
    const map = new Map<
      string,
      {
        code: string;
        total: number;
        sem1: number;
        sem2: number;
        jenisSet: Set<string>;
        paketSet: Set<string>;
      }
    >();
    order.forEach((code) => {
      map.set(code, {
        code,
        total: 0,
        sem1: 0,
        sem2: 0,
        jenisSet: new Set(),
        paketSet: new Set(),
      });
    });
    soal.forEach((s) => {
      const code = normalizeMapelCode(s.Mapel);
      const entry = map.get(code) || {
        code,
        total: 0,
        sem1: 0,
        sem2: 0,
        jenisSet: new Set<string>(),
        paketSet: new Set<string>(),
      };
      entry.total += 1;
      const sem = normalizeSemester(s.Semester);
      if (sem === 'Semester 1') entry.sem1 += 1;
      else if (sem === 'Semester 2') entry.sem2 += 1;
      const jt = (normalizeJenisTes(s.Jenis_Tes) || 'UH').toUpperCase();
      if (jt === 'UH' || jt === 'STS' || jt === 'SAS' || jt === 'SAT') {
        entry.jenisSet.add(jt);
      }
      const pkt = normalizePaketSoal(s.Paket_Soal);
      entry.paketSet.add(`${sem}::${jt}::${pkt}`);
      map.set(code, entry);
    });
    return Array.from(map.values())
      .map((item) => ({
        code: item.code,
        total: item.total,
        sem1: item.sem1,
        sem2: item.sem2,
        jenisList: Array.from(item.jenisSet).sort(
          (a, b) => (jenisOrder[a] || 99) - (jenisOrder[b] || 99)
        ),
        paketCount: item.paketSet.size,
      }))
      .sort((a, b) => {
        if ((a.total > 0) !== (b.total > 0)) return a.total > 0 ? -1 : 1;
        return b.total - a.total;
      });
  }, [soal, mapelOptions]);

  const paketSummaryList = useMemo(() => {
    const jenisOrder: Record<string, number> = { UH: 1, STS: 2, SAS: 3, SAT: 4, SEMUA: 5 };
    const map = new Map<
      string,
      {
        key: string;
        jenisTes: string;
        paketSoal: string;
        items: SoalItem[];
        activeCount: number;
      }
    >();

    filteredSoal.forEach((item) => {
      const jenis = normalizeJenisTes(item.Jenis_Tes) || 'UH';
      const paket = normalizePaketSoal(item.Paket_Soal);
      const key = `${jenis.toUpperCase()}::${paket}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          jenisTes: jenis,
          paketSoal: paket,
          items: [],
          activeCount: 0,
        });
      }
      const entry = map.get(key)!;
      entry.items.push(item);
      if (isSoalStatusAktif(item.Status)) {
        entry.activeCount += 1;
      }
    });

    return Array.from(map.values()).sort((a, b) => {
      const oa = jenisOrder[a.jenisTes.toUpperCase()] ?? 99;
      const ob = jenisOrder[b.jenisTes.toUpperCase()] ?? 99;
      if (oa !== ob) return oa - ob;
      return a.paketSoal.localeCompare(b.paketSoal, 'id', { numeric: true });
    });
  }, [filteredSoal]);

  const displayedSoal = useMemo(() => {
    return filteredSoal.filter((item) => {
      const jenis = (normalizeJenisTes(item.Jenis_Tes) || 'UH').toUpperCase();
      const paket = normalizePaketSoal(item.Paket_Soal);
      if (filterPaketKey !== 'ALL') {
        if (`${jenis}::${paket}` !== filterPaketKey) return false;
      }
      if (filterJenisTes !== 'ALL' && jenis !== filterJenisTes.toUpperCase()) {
        return false;
      }
      if (filterStatusSoal === 'Aktif' && !isSoalStatusAktif(item.Status)) {
        return false;
      }
      if (filterStatusSoal === 'Nonaktif' && isSoalStatusAktif(item.Status)) {
        return false;
      }
      if (filterTipeSoal !== 'ALL' && !isPackageFilterMatch(item.Tipe_Soal, filterTipeSoal)) {
        return false;
      }
      return true;
    });
  }, [filteredSoal, filterPaketKey, filterJenisTes, filterStatusSoal, filterTipeSoal]);

  const resetMateriForm = (overrideSemester?: 'Semester 1' | 'Semester 2') => {
    setEditingMateriId(null);
    setEditingMateriOriginalJudul('');
    setMateriForm({
      ID_Materi: '',
      Semester: overrideSemester || filterSemesterMateri,
      Topik: '',
      Judul_Materi: '',
      Ringkasan_Materi: '',
      Isi_Materi: '',
      Video_URL: '',
      Dokumen_URL: '',
      Status: 'Aktif',
    });
    setMateriFile(null);
    setMateriDocxPreview(null);
    setMateriInputMode('paste');
    setMateriSubSections([{ id: createMateriSectionId(), title: '', content: '' }]);
    setReferensiDrafts([{ id: createMateriSectionId(), title: '', url: '' }]);
  };

  const handleSwitchMateriInputMode = (nextMode: 'paste' | 'sections') => {
    if (nextMode === materiInputMode) return;
    if (nextMode === 'sections') {
      const parsed = parseMateriSubSections(materiForm.Isi_Materi);
      if (parsed.sections.length > 0) {
        const nextList: MateriSubSection[] = [];
        if (parsed.introText.trim()) {
          const introSplit = extractSubSectionImagesFromContent(parsed.introText.trim());
          nextList.push({
            id: createMateriSectionId(),
            title: 'Pendahuluan',
            content: introSplit.textContent,
            images: introSplit.images,
          });
        }
        parsed.sections.forEach((s) => {
          const secSplit = extractSubSectionImagesFromContent(s.content);
          nextList.push({
            id: createMateriSectionId(),
            title: s.title,
            content: secSplit.textContent,
            images: secSplit.images,
          });
        });
        setMateriSubSections(nextList);
      } else {
        const singleSplit = extractSubSectionImagesFromContent(materiForm.Isi_Materi.trim());
        setMateriSubSections([
          {
            id: createMateriSectionId(),
            title: '',
            content: singleSplit.textContent,
            images: singleSplit.images,
          },
        ]);
      }
      setMateriInputMode('sections');
    } else {
      const merged = serializeMateriSubSections(materiSubSections);
      setMateriForm((prev) => ({ ...prev, Isi_Materi: merged }));
      setMateriInputMode('paste');
    }
  };

  const handleFormatPasteMateri = () => {
    const raw = materiForm.Isi_Materi;
    if (!raw.trim()) {
      onNotify('warning', 'Isi materi masih kosong', 'Tempel teks materi terlebih dahulu sebelum dirapikan.');
      return;
    }
    const result = formatPastedMateri(raw);
    setMateriForm((prev) => ({ ...prev, Isi_Materi: result.formatted }));
    if (result.changed) {
      const parts: string[] = [];
      if (result.stats.headingsBolded > 0) parts.push(`${result.stats.headingsBolded} heading ditebalkan`);
      if (result.stats.paragraphsSpaced > 0) parts.push(`${result.stats.paragraphsSpaced} spasi paragraf`);
      if (result.stats.bulletsTidied > 0) parts.push(`${result.stats.bulletsTidied} bullet`);
      if (result.stats.lettersTidied > 0) parts.push(`${result.stats.lettersTidied} daftar a–e`);
      onNotify(
        'success',
        'Format paste dirapikan',
        parts.length > 0 ? parts.join(' · ') : 'Struktur spasi dan baris sudah rapi.'
      );
    } else {
      onNotify('info', 'Format sudah rapi', 'Tidak ada perubahan tambahan yang diperlukan.');
    }
  };

  const handleFormatSectionContent = (sectionId: string) => {
    const target = materiSubSections.find((s) => s.id === sectionId);
    if (!target || !target.content.trim()) {
      onNotify('warning', 'Isi sub-bagian kosong', 'Isi teks sub-bagian terlebih dahulu.');
      return;
    }
    const result = formatPastedMateri(target.content);
    setMateriSubSections((prev) =>
      prev.map((s) => (s.id === sectionId ? { ...s, content: result.formatted } : s))
    );
    onNotify(
      result.changed ? 'success' : 'info',
      result.changed ? 'Isi sub-bagian dirapikan' : 'Format sudah rapi',
      result.changed ? 'Heading bernomor, paragraf, bullet, dan daftar a–e telah disesuaikan.' : undefined
    );
  };

  const handleMoveSubSection = (index: number, direction: -1 | 1) => {
    setMateriSubSections((prev) => {
      const targetIndex = index + direction;
      if (targetIndex < 0 || targetIndex >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(targetIndex, 0, moved);
      return copy;
    });
  };

  const handleDownloadMasterMateriDocx = async () => {
    if (downloadingMasterMateri) return;
    setDownloadingMasterMateri(true);
    try {
      const opts = {
        mapel: selectedMapel,
        semester: filterSemesterMateri,
        topik: materiForm.Topik.trim() || undefined,
        kodeMateri: materiForm.ID_Materi.trim() || undefined,
      };
      const blob = await generateMasterMateriDocxBlob(opts);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = buildMasterMateriDocxFileName(opts);
      a.click();
      URL.revokeObjectURL(url);
      onNotify(
        'success',
        'Master Materi (.docx) diunduh',
        'Silakan edit di Word (pertahankan posisi gambar & tabel identitas), lalu unggah kembali.'
      );
    } catch (err) {
      onNotify(
        'error',
        'Gagal membuat Master Materi (.docx)',
        err instanceof Error ? err.message : 'Silakan coba ulangi beberapa saat lagi.'
      );
    } finally {
      setDownloadingMasterMateri(false);
    }
  };

  const handleImportMateriDocx = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 15 * 1024 * 1024) {
      onNotify('warning', 'File terlalu besar', 'Maksimal ukuran file Word adalah 15 MB.');
      return;
    }
    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith('.doc')) {
      onNotify(
        'warning',
        'Format .doc lama tidak didukung langsung',
        'Simpan ulang dokumen di Word sebagai .docx terlebih dahulu.'
      );
      return;
    }
    if (!lowerName.endsWith('.docx')) {
      onNotify('warning', 'Format file tidak sesuai', 'Pilih file Word berformat .docx.');
      return;
    }

    setParsingMateriDocx(true);
    try {
      const parsed = await parseMateriDocxFile(file);
      if (parsed.blocks.length === 0) {
        setMateriDocxPreview(null);
        onNotify(
          'warning',
          'Isi materi kosong',
          'Tidak ditemukan teks atau gambar yang dapat dibaca dari file Word tersebut.'
        );
        return;
      }
      setMateriDocxPreview(parsed);
      setMateriForm((prev) => ({
        ...prev,
        ID_Materi:
          editingMateriId !== null
            ? prev.ID_Materi
            : parsed.meta.kodeMateri || prev.ID_Materi,
        Semester: parsed.meta.semester || prev.Semester,
        Topik: parsed.meta.topik || prev.Topik,
        Judul_Materi: parsed.meta.judulMateri || prev.Judul_Materi,
        Ringkasan_Materi: parsed.meta.ringkasanMateri || prev.Ringkasan_Materi,
        Isi_Materi: parsed.isiMateriText || prev.Isi_Materi,
        Video_URL: parsed.meta.videoUrl || prev.Video_URL,
      }));
      onNotify(
        parsed.warnings.length > 0 ? 'warning' : 'success',
        `Materi Word berhasil dibaca (${parsed.imageCount} gambar)`,
        parsed.warnings.length > 0
          ? 'Periksa pratinjau dan peringatan gambar sebelum menyimpan.'
          : 'Field form terisi otomatis sesuai urutan dokumen. Periksa pratinjau lalu klik Simpan Materi.'
      );
    } catch (err) {
      onNotify(
        'error',
        'Gagal membaca file Materi Word (.docx)',
        err instanceof Error ? err.message : 'Pastikan file .docx valid dan tidak dikunci kata sandi.'
      );
    } finally {
      setParsingMateriDocx(false);
    }
  };

  const resetSoalForm = (preserveContext = false) => {
    setEditingSoalId(null);
    setSoalEditorSeq((n) => n + 1);
    if (!preserveContext) {
      setActivePackageMode('');
    }
    setPgkOptions(['', '', '', '']);
    setPgkKeys(['A']);
    setBsRows([
      { statement: '', key: 'B' },
      { statement: '', key: 'S' },
    ]);
    setMatchLeft(['', '']);
    setMatchRight(['', '']);
    setMatchKeys({ 1: 'A', 2: 'B' });
    setSoalForm((prev) => {
      const nextTipe = preserveContext ? prev.Tipe_Soal : 'PG';
      const normTipe = normalizeAtomicSoalTipe(nextTipe);
      return {
        ID_Soal: '',
        Semester: preserveContext ? prev.Semester : filterSemesterSoal,
        Jenis_Tes: preserveContext ? prev.Jenis_Tes : 'UH',
        Paket_Soal: preserveContext ? prev.Paket_Soal : 'Paket 1',
        Bab_Topik: preserveContext ? prev.Bab_Topik : '',
        Status: 'Aktif',
        Tipe_Soal: normTipe,
        Teks_Bacaan: '',
        Pertanyaan: '',
        Gambar_URL: '',
        Opsi_A: '',
        Opsi_B: '',
        Opsi_C: '',
        Opsi_D: '',
        Kunci_Jawaban: normTipe === 'PG' ? 'A' : '',
        Kisi_Kisi: '',
        Bobot: normTipe === 'Uraian' ? 3 : normTipe === 'Jawaban Singkat' || normTipe === 'BS' || normTipe === 'Menjodohkan' ? 2 : 1,
        Durasi_Paket: preserveContext ? prev.Durasi_Paket : '',
      };
    });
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
      const isEditing = editingMateriId !== null || materiForm.ID_Materi.trim() !== '';
      const activeSemester = isEditing
        ? normalizeSemester(materiForm.Semester || filterSemesterMateri)
        : filterSemesterMateri;
      const id =
        editingMateriId ||
        materiForm.ID_Materi.trim() ||
        `MTR-${activeMapel.slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-4)}`;

      let fileFields: Record<string, string | boolean> = {
        skipDriveUpload: true,
      };
      if (materiFile) {
        const enc = await fileToBase64(materiFile);
        const targetFolder = isAgamaOrBahasaBaliMapel(activeMapel)
          ? `05_Mapel_Agama_Bahasa_Bali/${activeMapel}/${activeSemester}`
          : '03_Materi_Pembelajaran';
        fileFields = {
          fileBase64: enc.base64,
          fileName: enc.fileName,
          mimeType: enc.mimeType,
          targetFolder,
        };
      }

      const handleValidateSubSectionImages = (): boolean => {
        if (materiInputMode !== 'sections') return true;
        for (let sIdx = 0; sIdx < materiSubSections.length; sIdx += 1) {
          const imgs = materiSubSections[sIdx].images || [];
          for (let iIdx = 0; iIdx < imgs.length; iIdx += 1) {
            const url = imgs[iIdx].url.trim();
            if (!url) continue;
            const ok =
              /^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(url) || isValidHttpUrl(url);
            if (!ok) {
              onNotify(
                'warning',
                `URL Gambar Bagian ${sIdx + 1} (#${iIdx + 1}) tidak valid`,
                'Unggah file gambar atau tempel tautan Drive / URL yang diawali http:// atau https://.'
              );
              return false;
            }
          }
        }
        return true;
      };

      if (!handleValidateSubSectionImages()) {
        setSaving(false);
        return;
      }

      const resolveFinalIsiMateri = (): string => {
        const currentText =
          materiInputMode === 'sections'
            ? serializeMateriSubSections(materiSubSections).trim()
            : materiForm.Isi_Materi.trim();
        if (!materiDocxPreview) return currentText;

        const imgByIndex = new Map<number, { dataUrl: string; caption: string }>();
        materiDocxPreview.blocks.forEach((b) => {
          if (b.type === 'image' && b.dataUrl && !b.isPlaceholder && b.imageIndex) {
            const cap = (b.caption || `Gambar ${b.imageIndex}`)
              .replace(/[\[\]\r\n]+/g, ' ')
              .replace(/\s+/g, ' ')
              .trim();
            imgByIndex.set(b.imageIndex, { dataUrl: b.dataUrl, caption: cap });
          }
        });

        if (imgByIndex.size === 0) return currentText;

        // If textarea still has [Gambar N...] markers, substitute each marker in-place with the real ![alt](dataUrl)
        let substitutedCount = 0;
        const merged = currentText.replace(
          /\[Gambar\s+(\d+)(?:\s*:\s*[^\]]*)?\]/gi,
          (fullMatch, numStr: string) => {
            const hit = imgByIndex.get(Number(numStr));
            if (!hit) return fullMatch;
            substitutedCount += 1;
            return `![${hit.caption}](${hit.dataUrl})`;
          }
        );

        if (substitutedCount > 0) return merged.trim();
        // If user already holds markdown images in textarea, keep as-is
        if (/!\[[^\]]*\]\((?:data:image\/|https?:\/\/)/i.test(currentText)) {
          return currentText;
        }
        // Fallback to exact ordered rich content from parsed .docx
        return materiDocxPreview.isiMateriRich || currentText;
      };

      const nonEmptyRefDrafts = referensiDrafts.filter(
        (row) => row.title.trim() !== '' || row.url.trim() !== ''
      );
      const validRefLinks: MateriReferensiLink[] = [];
      for (let i = 0; i < nonEmptyRefDrafts.length; i += 1) {
        const row = nonEmptyRefDrafts[i];
        const cleanUrl = row.url.trim();
        const cleanTitle = row.title.trim();
        if (!cleanUrl) {
          onNotify(
            'warning',
            `URL Referensi #${i + 1} belum diisi`,
            'Isi URL lengkap (diawali http:// atau https://) atau hapus baris referensi tersebut.'
          );
          setSaving(false);
          return;
        }
        if (!isValidHttpUrl(cleanUrl)) {
          onNotify(
            'warning',
            `URL Referensi #${i + 1} tidak valid`,
            'URL harus diawali dengan http:// atau https://.'
          );
          setSaving(false);
          return;
        }
        validRefLinks.push(cleanTitle ? { title: cleanTitle, url: cleanUrl } : { url: cleanUrl });
      }
      const normalizedRefLinks = normalizeReferensiLinks(validRefLinks);

      const finalIsiMateri = resolveFinalIsiMateri();
      const isiMateriForPayload = appendReferensiToIsiMateri(finalIsiMateri, normalizedRefLinks);

      const includeIsiAliases = isiMateriForPayload.length < 15000;
      const payload = {
        isEdit: editingMateriId !== null,
        Original_ID_Materi: editingMateriId || '',
        Original_Judul_Materi: editingMateriOriginalJudul || '',
        ID_Materi: id,
        id,
        kode: id,
        Semester: activeSemester,
        semester: activeSemester,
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
        Isi_Materi: isiMateriForPayload,
        ...(includeIsiAliases
          ? { isi_materi: isiMateriForPayload, Isi: isiMateriForPayload }
          : {}),
        Link_Video_Youtube: materiForm.Video_URL.trim(),
        link_video_youtube: materiForm.Video_URL.trim(),
        Video_URL: materiForm.Video_URL.trim(),
        Link_Dokumen_Drive: materiForm.Dokumen_URL.trim(),
        link_dokumen_drive: materiForm.Dokumen_URL.trim(),
        Dokumen_URL: materiForm.Dokumen_URL.trim(),
        Referensi_Links: normalizedRefLinks.length > 0 ? JSON.stringify(normalizedRefLinks) : '',
        referensiLinks: normalizedRefLinks,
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
        Semester: activeSemester,
        Mapel: activeMapel,
        Bab_Topik: materiForm.Topik.trim(),
        Topik: materiForm.Topik.trim(),
        Judul_Materi: materiForm.Judul_Materi.trim(),
        Ringkasan_Materi: materiForm.Ringkasan_Materi.trim(),
        Isi_Materi: finalIsiMateri,
        Link_Video_Youtube: materiForm.Video_URL.trim(),
        Video_URL: materiForm.Video_URL.trim(),
        Link_Dokumen_Drive: returnedDocUrl,
        Dokumen_URL: returnedDocUrl,
        Referensi_Links: normalizedRefLinks,
        referensiLinks: normalizedRefLinks,
        Status: materiForm.Status,
      };

      onMateriChange?.((prev) => {
        const exists = prev.some(
          (m) => m.ID_Materi === id || (editingMateriId && m.ID_Materi === editingMateriId)
        );
        return exists
          ? prev.map((m) =>
              m.ID_Materi === id || (editingMateriId && m.ID_Materi === editingMateriId)
                ? savedMateri
                : m
            )
          : [savedMateri, ...prev];
      });

      onNotify(
        'success',
        editingMateriId ? 'Materi diperbarui' : 'Materi disimpan',
        `${materiForm.Judul_Materi} (${getMapelLabel(activeMapel)} · ${activeSemester})`
      );
      resetMateriForm(activeSemester === 'Semester 2' ? 'Semester 2' : 'Semester 1');
      await onRefreshData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err || '');
      const hasEmbeddedBase64 =
        materiInputMode === 'sections'
          ? materiSubSections.some((s) => (s.images || []).some((im) => im.url.startsWith('data:image/')))
          : /data:image\//i.test(materiForm.Isi_Materi);
      const isFetchOrSizeError =
        /failed to fetch|networkerror|load failed|payload|too large|entity|413/i.test(msg) ||
        hasEmbeddedBase64;
      if (isFetchOrSizeError) {
        onNotify(
          'error',
          'Gagal mengirim data materi (ukuran gambar terlalu besar)',
          'Input Anda tidak direset. Hapus/unggah ulang gambar ke Google Drive atau tempel tautan Drive pada sub-bagian lalu klik simpan lagi.'
        );
      } else {
        onNotify('error', 'Gagal menyimpan materi', msg || undefined);
      }
    } finally {
      setSaving(false);
    }
  };

  const uploadSubSectionImageToDrive = async (
    rawDataUrl: string,
    originalFileName: string,
    sectionNumber: number
  ): Promise<string> => {
    const activeMapel = normalizeMapelCode(selectedMapel);
    const activeSemester = normalizeSemester(materiForm.Semester || filterSemesterMateri);
    const activePin = getActiveGuruPin();
    const targetFolder = isAgamaOrBahasaBaliMapel(activeMapel)
      ? `05_Mapel_Agama_Bahasa_Bali/${activeMapel}/${activeSemester}`
      : '03_Materi_Pembelajaran';

    const compressedDataUrl = await compressImageDataUrl(rawDataUrl, 1080, 0.78);
    const cleanBase64 = compressedDataUrl.replace(/^data:[^;]+;base64,/, '');
    const safeBaseName = String(originalFileName || `bagian_${sectionNumber}.jpg`)
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .slice(0, 40);
    const safeFileName = `MTR_IMG_${activeMapel}_B${sectionNumber}_${safeBaseName || 'foto'}_${Date.now().toString().slice(-5)}.jpg`;
    const tempId = `TMP-IMG-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    const uploadRes = await gasPost<Record<string, unknown>>('upsertMateri', {
      ...(activePin ? { pin: activePin } : {}),
      ID_Materi: tempId,
      id: tempId,
      kode: tempId,
      Semester: activeSemester,
      semester: activeSemester,
      Mapel: activeMapel,
      mapel: activeMapel,
      mata_pelajaran: activeMapel,
      Mata_Pelajaran: activeMapel,
      sheetName: activeMapel,
      tab: activeMapel,
      Judul_Materi: `[TEMP_IMG] ${safeFileName}`,
      Ringkasan_Materi: '',
      Isi_Materi: '',
      Status: 'Nonaktif',
      fileBase64: cleanBase64,
      fileName: safeFileName,
      mimeType: 'image/jpeg',
      targetFolder,
    });

    const driveUrl = String(
      uploadRes.data?.Link_Dokumen_Drive ??
        uploadRes.data?.Dokumen_URL ??
        uploadRes.data?.Link_Drive ??
        uploadRes.data?.url ??
        ''
    ).trim();

    // Remove only the temporary sheet row (do NOT pass trashDriveFile so the Drive image stays live!)
    try {
      await gasPost('deleteMateri', {
        ...(activePin ? { pin: activePin } : {}),
        ID_Materi: tempId,
        id: tempId,
        Mapel: activeMapel,
        mapel: activeMapel,
        sheetName: activeMapel,
        tab: activeMapel,
      });
    } catch {
      // Non-fatal: temp row is marked Nonaktif so students never see it
    }

    if (!driveUrl || !/^https?:\/\//i.test(driveUrl)) {
      throw new Error('Server tidak mengembalikan tautan Google Drive. Coba tempel tautan Drive secara manual.');
    }
    return driveUrl;
  };

  const handleToggleMateriStatus = async (item: MateriItem) => {
    const targetId = String(item.ID_Materi || item.id || item.kode || '').trim();
    if (!targetId) {
      onNotify('error', 'Gagal memperbarui status materi', 'Kode/ID Materi tidak ditemukan.');
      return;
    }
    const isCurrentlyActive = String(item.Status || 'Aktif').trim().toLowerCase() !== 'nonaktif';
    const nextStatus: 'Aktif' | 'Nonaktif' = isCurrentlyActive ? 'Nonaktif' : 'Aktif';
    const targetMapel = normalizeMapelCode(item.Mapel || selectedMapel);
    const targetSemester = normalizeSemester(item.Semester || filterSemesterMateri);
    const activePin = getActiveGuruPin();

    setTogglingMateriId(targetId);
    try {
      const payload: Record<string, unknown> = {
        ...(activePin ? { pin: activePin } : {}),
        ID_Materi: targetId,
        id: targetId,
        kode: targetId,
        Semester: targetSemester,
        semester: targetSemester,
        Mapel: targetMapel,
        mapel: targetMapel,
        mata_pelajaran: targetMapel,
        Mata_Pelajaran: targetMapel,
        sheetName: targetMapel,
        tab: targetMapel,
        Bab_Topik: item.Bab_Topik || item.Topik || '',
        bab_topik: item.Bab_Topik || item.Topik || '',
        Topik: item.Bab_Topik || item.Topik || '',
        Judul_Materi: item.Judul_Materi || '',
        judul_materi: item.Judul_Materi || '',
        Judul: item.Judul_Materi || '',
        Ringkasan_Materi: item.Ringkasan_Materi || '',
        ringkasan_materi: item.Ringkasan_Materi || '',
        Ringkasan: item.Ringkasan_Materi || '',
        Isi_Materi: appendReferensiToIsiMateri(
          item.Isi_Materi || '',
          normalizeReferensiLinks(item.Referensi_Links ?? item.referensiLinks)
        ),
        isi_materi: appendReferensiToIsiMateri(
          item.Isi_Materi || '',
          normalizeReferensiLinks(item.Referensi_Links ?? item.referensiLinks)
        ),
        Isi: appendReferensiToIsiMateri(
          item.Isi_Materi || '',
          normalizeReferensiLinks(item.Referensi_Links ?? item.referensiLinks)
        ),
        Link_Video_Youtube: item.Link_Video_Youtube || item.Video_URL || '',
        link_video_youtube: item.Link_Video_Youtube || item.Video_URL || '',
        Video_URL: item.Link_Video_Youtube || item.Video_URL || '',
        Link_Dokumen_Drive: item.Link_Dokumen_Drive || item.Dokumen_URL || '',
        link_dokumen_drive: item.Link_Dokumen_Drive || item.Dokumen_URL || '',
        Dokumen_URL: item.Link_Dokumen_Drive || item.Dokumen_URL || '',
        Referensi_Links:
          normalizeReferensiLinks(item.Referensi_Links ?? item.referensiLinks).length > 0
            ? JSON.stringify(normalizeReferensiLinks(item.Referensi_Links ?? item.referensiLinks))
            : '',
        referensiLinks: normalizeReferensiLinks(item.Referensi_Links ?? item.referensiLinks),
        Status: nextStatus,
        status: nextStatus,
      };

      await gasPost('upsertMateri', payload);
      onMateriChange?.((prev) =>
        prev.map((m) =>
          String(m.ID_Materi || m.id || m.kode || '').trim() === targetId
            ? { ...m, Status: nextStatus }
            : m
        )
      );
      onNotify(
        'success',
        nextStatus === 'Aktif' ? 'Materi Diaktifkan' : 'Materi Dinonaktifkan',
        `${item.Judul_Materi} (${getMapelLabel(targetMapel)}) kini berstatus ${nextStatus}.`
      );
      await onRefreshData();
    } catch (err) {
      onNotify(
        'error',
        'Gagal memperbarui status materi',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setTogglingMateriId(null);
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

      const targetSemester = normalizeSemester(item.Semester || filterSemesterMateri);
      await gasPost('deleteMateri', {
        id: targetId,
        ID_Materi: targetId,
        kode: targetId,
        Mapel: targetMapel,
        mapel: targetMapel,
        mata_pelajaran: targetMapel,
        Mata_Pelajaran: targetMapel,
        Semester: targetSemester,
        semester: targetSemester,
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
      const isEditing = editingSoalId !== null;
      const activeSemester = isEditing
        ? normalizeSemester(soalForm.Semester || filterSemesterSoal)
        : filterSemesterSoal;

      const paketBersih = normalizePaketSoal(soalForm.Paket_Soal);
      const existingIds = new Set(
        soal.map((s) => String(s.ID_Soal || '').trim().toLowerCase()).filter(Boolean)
      );
      const generateUniqueSoalId = () => {
        let candidate = '';
        do {
          const rand4 = Math.floor(Math.random() * 10000)
            .toString()
            .padStart(4, '0');
          candidate = `SOAL-${Date.now()}-${rand4}`;
        } while (existingIds.has(candidate.toLowerCase()));
        return candidate;
      };

      const typedId = soalForm.ID_Soal.trim();
      const hasManualId = !isEditing && typedId !== '';
      if (hasManualId) {
        const typedLower = typedId.toLowerCase();
        const duplicateInSameMapel = soal.find(
          (s) =>
            normalizeMapelCode(s.Mapel) === activeMapel &&
            String(s.ID_Soal || '').trim().toLowerCase() === typedLower
        );
        if (duplicateInSameMapel) {
          const dupPaket = normalizePaketSoal(duplicateInSameMapel.Paket_Soal);
          const samePaket = dupPaket === paketBersih;
          onNotify(
            'warning',
            'ID Soal sudah digunakan',
            samePaket
              ? `ID "${typedId}" sudah dipakai pada mapel ${getMapelLabel(activeMapel)} · ${paketBersih}. Gunakan ID lain atau edit soal yang sudah ada.`
              : `ID "${typedId}" sudah dipakai pada mapel ${getMapelLabel(activeMapel)} (${dupPaket}). Gunakan ID lain agar tidak menimpa soal yang sudah ada.`
          );
          setSaving(false);
          return;
        }
      }

      const id = isEditing
        ? editingSoalId
        : typedId
        ? typedId
        : generateUniqueSoalId();

      const atomicTipe: AtomicSoalType = normalizeAtomicSoalTipe(soalForm.Tipe_Soal);

      let encodedOpsi = {
        Opsi_A: '',
        Opsi_B: '',
        Opsi_C: '',
        Opsi_D: '',
      };
      let encodedKunci = soalForm.Kunci_Jawaban.trim();

      if (atomicTipe === 'PG') {
        encodedOpsi = {
          Opsi_A: soalForm.Opsi_A,
          Opsi_B: soalForm.Opsi_B,
          Opsi_C: soalForm.Opsi_C,
          Opsi_D: soalForm.Opsi_D,
        };
        encodedKunci = (encodedKunci || 'A').toUpperCase().slice(0, 1);
      } else if (atomicTipe === 'PGK') {
        const cleanedOpts = pgkOptions.map((o) => o.trim());
        const nonEmptyCount = cleanedOpts.filter(Boolean).length;
        if (nonEmptyCount < 2) {
          onNotify('warning', 'Opsi PGK minimal 2 pilihan', 'Isi minimal 2 opsi jawaban untuk soal Pilihan Ganda Kompleks.');
          setSaving(false);
          return;
        }
        const validKeys = pgkKeys
          .filter((k) => {
            const idx = OPTION_LETTERS.indexOf(k as (typeof OPTION_LETTERS)[number]);
            return idx >= 0 && Boolean(cleanedOpts[idx]);
          })
          .sort();
        if (validKeys.length === 0) {
          onNotify('warning', 'Pilih minimal 1 kunci PGK', 'Centang satu atau lebih opsi benar pada soal PGK.');
          setSaving(false);
          return;
        }
        encodedOpsi = encodePgkOptions(cleanedOpts);
        encodedKunci = validKeys.join(',');
      } else if (atomicTipe === 'BS') {
        const validRows = bsRows.filter((r) => r.statement.trim() !== '');
        if (validRows.length === 0) {
          onNotify('warning', 'Pernyataan B/S kosong', 'Tambahkan minimal 1 pernyataan untuk soal Benar / Salah.');
          setSaving(false);
          return;
        }
        encodedOpsi = encodeBsStatements(validRows.map((r) => r.statement.trim()));
        encodedKunci = validRows.map((r) => r.key).join(',');
      } else if (atomicTipe === 'Menjodohkan') {
        const validLeft = matchLeft.map((s) => s.trim()).filter(Boolean);
        const validRight = matchRight.map((s) => s.trim()).filter(Boolean);
        if (validLeft.length < 2 || validRight.length < 2) {
          onNotify(
            'warning',
            'Pasangan Menjodohkan belum lengkap',
            'Isi minimal 2 premis di Kolom Kiri dan 2 jawaban di Kolom Kanan.'
          );
          setSaving(false);
          return;
        }
        const cleanPairs: Record<number, string> = {};
        validLeft.forEach((_, idx) => {
          const picked = matchKeys[idx + 1] || OPTION_LETTERS[idx] || 'A';
          cleanPairs[idx + 1] = picked;
        });
        encodedOpsi = encodeMatchingData(validLeft, validRight);
        encodedKunci = serializeMatchingPairs(cleanPairs);
      }

      let imageFields: Record<string, string> = {};
      if (soalImageFile) {
        const enc = await fileToBase64(soalImageFile);
        const targetFolder = isAgamaOrBahasaBaliMapel(activeMapel)
          ? `05_Mapel_Agama_Bahasa_Bali/${activeMapel}/${activeSemester}/Aset_Soal`
          : '04_Aset_Soal_&_GASING/Aset_Soal';
        imageFields = {
          fileBase64: enc.base64,
          fileName: enc.fileName,
          mimeType: enc.mimeType,
          targetFolder,
        };
      }

      const cleanWacana = isWacanaEmpty(soalForm.Teks_Bacaan)
        ? ''
        : sanitizeWacanaHtml(soalForm.Teks_Bacaan);
      const payload = {
        isNew: !isEditing,
        manualId: hasManualId,
        ID_Soal: id,
        id,
        kode: id,
        Semester: activeSemester,
        semester: activeSemester,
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
        Tipe_Soal: atomicTipe,
        Teks_Bacaan: cleanWacana,
        teks_bacaan: cleanWacana,
        teksBacaan: cleanWacana,
        TeksBacaan: cleanWacana,
        Wacana: cleanWacana,
        wacana: cleanWacana,
        Bacaan: cleanWacana,
        bacaan: cleanWacana,
        Teks_Wacana: cleanWacana,
        Stimulus: cleanWacana,
        Pertanyaan: soalForm.Pertanyaan.trim(),
        Opsi_A: encodedOpsi.Opsi_A,
        Opsi_B: encodedOpsi.Opsi_B,
        Opsi_C: encodedOpsi.Opsi_C,
        Opsi_D: encodedOpsi.Opsi_D,
        Kunci_Jawaban: encodedKunci,
        Bobot: Number(soalForm.Bobot || 1),
        Gambar_URL: soalForm.Gambar_URL.trim(),
        Status: soalForm.Status,
        Kisi_Kisi: soalForm.Kisi_Kisi.trim(),
        kisi_kisi: soalForm.Kisi_Kisi.trim(),
        ...imageFields,
      };

      const res = await gasPost<Record<string, unknown>>('upsertSoal', payload);
      const finalId = String(res.data?.ID_Soal ?? id).trim() || id;
      const returnedImgUrl = String(
        res.data?.Gambar_URL ?? res.data?.url ?? soalForm.Gambar_URL ?? ''
      ).trim();

      const serverSavedWacana = res.data ? resolveSoalTeksBacaan(res.data) : '';
      if (cleanWacana !== serverSavedWacana || (isEditing && !cleanWacana)) {
        try {
          await syncSoalWacanaToServer(activeMapel, finalId, cleanWacana, soal);
        } catch {
          // Non-fatal fallback: localStorage cache still keeps wacana
        }
      }

      const savedSoal: SoalItem = {
        ID_Soal: finalId,
        Semester: activeSemester,
        Jenis_Tes: soalForm.Jenis_Tes,
        Mapel: activeMapel,
        Paket_Soal: paketBersih,
        Bab_Topik: soalForm.Bab_Topik.trim(),
        Status: soalForm.Status,
        Tipe_Soal: atomicTipe,
        Teks_Bacaan: cleanWacana,
        Pertanyaan: soalForm.Pertanyaan.trim(),
        Gambar_URL: returnedImgUrl,
        Opsi_A: encodedOpsi.Opsi_A,
        Opsi_B: encodedOpsi.Opsi_B,
        Opsi_C: encodedOpsi.Opsi_C,
        Opsi_D: encodedOpsi.Opsi_D,
        Kunci_Jawaban: encodedKunci,
        Kisi_Kisi: soalForm.Kisi_Kisi.trim(),
        Bobot: Number(soalForm.Bobot || 1),
      };

      saveSoalWacana(finalId, cleanWacana);
      recordPendingSavedSoal(savedSoal, !isEditing);

      const durasiRaw = soalForm.Durasi_Paket.trim();
      if (durasiRaw !== '') {
        const parsedMenit = Math.max(0, Math.min(240, Math.round(Number(durasiRaw) || 0)));
        const durasiKey = makePaketDurationKey(
          activeMapel,
          activeSemester,
          soalForm.Jenis_Tes,
          paketBersih
        );
        const existingMenit = getDurasiPaketMenit(
          pengaturan,
          activeMapel,
          activeSemester,
          soalForm.Jenis_Tes,
          paketBersih
        );
        if (parsedMenit !== existingMenit) {
          try {
            const updatedJson = await saveDurasiPaketToServer(pengaturan, durasiKey, parsedMenit);
            onPengaturanChange?.({ DURASI_PAKET_JSON: updatedJson });
          } catch {
            // Durasi tetap dapat diubah lewat panel kontrol paket
          }
        }
      }

      onSoalChange?.((prev) => {
        if (isEditing) {
          return prev.some((s) => s.ID_Soal === finalId)
            ? prev.map((s) => (s.ID_Soal === finalId ? savedSoal : s))
            : [...prev, savedSoal];
        }
        return prev.some((s) => s.ID_Soal === finalId)
          ? prev.map((s) => (s.ID_Soal === finalId ? savedSoal : s))
          : [...prev, savedSoal];
      });

      onNotify(
        'success',
        isEditing ? 'Butir soal diperbarui' : 'Butir soal ditambahkan',
        `ID ${finalId} · ${paketBersih} (${getMapelLabel(activeMapel)} · ${activeSemester})`
      );
      if (activeSemester === 'Semester 1' || activeSemester === 'Semester 2') {
        setFilterSemesterSoal(activeSemester);
      }
      resetSoalForm(!isEditing);
      await onRefreshData();
    } catch (err) {
      onNotify('error', 'Gagal menyimpan soal', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const buildSoalUpsertPayload = (item: SoalItem, nextStatus: 'Aktif' | 'Nonaktif') => {
    const targetMapel = normalizeMapelCode(item.Mapel || selectedMapel);
    const atomicTipe = normalizeAtomicSoalTipe(item.Tipe_Soal);
    const clearOpts = atomicTipe === 'Jawaban Singkat' || atomicTipe === 'Uraian';
    const paketBersih = normalizePaketSoal(item.Paket_Soal);
    const jenisBersih = normalizeJenisTes(item.Jenis_Tes);
    const semBersih = normalizeSemester(item.Semester);
    return {
      ID_Soal: item.ID_Soal,
      id: item.ID_Soal,
      kode: item.ID_Soal,
      Semester: semBersih,
      semester: semBersih,
      Jenis_Tes: jenisBersih,
      jenis_tes: jenisBersih,
      Mapel: targetMapel,
      mapel: targetMapel,
      mata_pelajaran: targetMapel,
      Mata_Pelajaran: targetMapel,
      sheetName: targetMapel,
      tab: targetMapel,
      Paket_Soal: paketBersih,
      paket_soal: paketBersih,
      Paket: paketBersih,
      Bab_Topik: item.Bab_Topik || '',
      bab_topik: item.Bab_Topik || '',
      Tipe_Soal: atomicTipe,
      Teks_Bacaan: resolveSoalTeksBacaan(item),
      teks_bacaan: resolveSoalTeksBacaan(item),
      teksBacaan: resolveSoalTeksBacaan(item),
      Wacana: resolveSoalTeksBacaan(item),
      Bacaan: resolveSoalTeksBacaan(item),
      Pertanyaan: item.Pertanyaan,
      Opsi_A: clearOpts ? '' : item.Opsi_A || '',
      Opsi_B: clearOpts ? '' : item.Opsi_B || '',
      Opsi_C: clearOpts ? '' : item.Opsi_C || '',
      Opsi_D: clearOpts ? '' : item.Opsi_D || '',
      Kunci_Jawaban: item.Kunci_Jawaban || '',
      Bobot: Number(item.Bobot || 1),
      Gambar_URL: item.Gambar_URL || '',
      Status: nextStatus,
      status: nextStatus,
      Kisi_Kisi: item.Kisi_Kisi || '',
      kisi_kisi: item.Kisi_Kisi || '',
    };
  };

  const handleTogglePaketStatus = async (group: {
    key: string;
    jenisTes: string;
    paketSoal: string;
    items: SoalItem[];
    activeCount: number;
  }) => {
    if (group.items.length === 0) return;
    const nextStatus: 'Aktif' | 'Nonaktif' = group.activeCount > 0 ? 'Nonaktif' : 'Aktif';
    setTogglingPaketKey(group.key);
    try {
      const targetMapel = normalizeMapelCode(group.items[0]?.Mapel || selectedMapel);
      const ids = group.items.map((item) => item.ID_Soal).filter(Boolean);
      let batchDone = false;
      try {
        const targetSemester = normalizeSemester(group.items[0]?.Semester || filterSemesterSoal);
        await gasPost('batchUpdateSoalStatus', {
          Mapel: targetMapel,
          mapel: targetMapel,
          Semester: targetSemester,
          semester: targetSemester,
          sheetName: targetMapel,
          tab: targetMapel,
          IDs: ids,
          ids,
          Status: nextStatus,
          status: nextStatus,
        });
        batchDone = true;
      } catch (batchErr) {
        const msg = batchErr instanceof Error ? batchErr.message : '';
        if (!msg.toLowerCase().includes('action tidak dikenali')) {
          throw batchErr;
        }
      }

      if (!batchDone) {
        const chunkSize = 5;
        for (let i = 0; i < group.items.length; i += chunkSize) {
          const chunk = group.items.slice(i, i + chunkSize);
          await Promise.all(
            chunk.map((item) => gasPost('upsertSoal', buildSoalUpsertPayload(item, nextStatus)))
          );
        }
      }

      group.items.forEach((item) => {
        recordPendingSavedSoal({ ...item, Status: nextStatus }, false);
      });

      const targetIds = new Set(ids);
      onSoalChange?.((prev) =>
        prev.map((s) => (targetIds.has(s.ID_Soal) ? { ...s, Status: nextStatus } : s))
      );
      onNotify(
        'success',
        nextStatus === 'Aktif' ? 'Paket Soal Diaktifkan' : 'Paket Soal Dinonaktifkan',
        `${group.jenisTes} · ${group.paketSoal} (${group.items.length} soal · ${getMapelLabel(selectedMapel)}, ${filterSemesterSoal}) kini berstatus ${
          nextStatus === 'Aktif' ? 'Aktif Diujikan' : 'Nonaktif'
        }.`
      );
      await onRefreshData();
    } catch (err) {
      onNotify(
        'error',
        'Gagal memperbarui status paket soal',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setTogglingPaketKey(null);
    }
  };

  const handleDeletePaketSoal = async (group: {
    key: string;
    jenisTes: string;
    paketSoal: string;
    items: SoalItem[];
    activeCount: number;
  }) => {
    if (group.items.length === 0) return;
    setDeletingPaketKey(group.key);
    try {
      const targetMapel = normalizeMapelCode(group.items[0]?.Mapel || selectedMapel);
      const targetSemester = normalizeSemester(group.items[0]?.Semester || filterSemesterSoal);
      const targetJenis = normalizeJenisTes(group.jenisTes || group.items[0]?.Jenis_Tes);
      const targetPaket = normalizePaketSoal(group.paketSoal || group.items[0]?.Paket_Soal);
      const uniqueTipes = Array.from(
        new Set(group.items.map((item) => normalizeAtomicSoalTipe(item.Tipe_Soal)))
      );
      const tipePayload = uniqueTipes.length === 1 ? uniqueTipes[0] : '';
      const activePin = getActiveGuruPin();

      await gasPost('deletePaketSoal', {
        ...(activePin ? { pin: activePin } : {}),
        Mapel: targetMapel,
        Semester: targetSemester,
        Jenis_Tes: targetJenis,
        Paket_Soal: targetPaket,
        Tipe_Soal: tipePayload,
        trashDriveFile: true,
      });

      const ids = group.items
        .map((item) => String(item.ID_Soal || item.id || item.kode || '').trim())
        .filter(Boolean);
      const deletedIdSet = new Set(group.items.map((item) => item.ID_Soal));

      if (ids.length > 0) {
        removePendingSavedSoalByIds(ids);
        ids.forEach((id) => saveSoalWacana(id, ''));
      }
      const deletedKeys = group.items.flatMap((item) => getSoalSyncKeys(item));
      if (deletedKeys.length > 0) {
        markItemsDeleted('soal', deletedKeys);
      }

      onSoalChange?.((prev) => prev.filter((s) => !deletedIdSet.has(s.ID_Soal)));
      if (filterPaketKey === group.key) {
        setFilterPaketKey('ALL');
      }
      if (editingSoalId && deletedIdSet.has(editingSoalId)) {
        resetSoalForm();
      }
      setConfirmDeletePaket(null);
      onNotify(
        'success',
        'Paket soal dihapus',
        `${getMapelLabel(targetMapel)} · ${targetSemester} · ${targetJenis} · ${targetPaket} (${group.items.length} soal) telah dihapus.`
      );
      await onRefreshData();
    } catch (err) {
      onNotify(
        'error',
        'Gagal menghapus paket soal',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setDeletingPaketKey(null);
    }
  };

  const handleToggleSingleSoalStatus = async (item: SoalItem) => {
    const nextStatus: 'Aktif' | 'Nonaktif' = isSoalStatusAktif(item.Status) ? 'Nonaktif' : 'Aktif';
    setTogglingSoalId(item.ID_Soal);
    try {
      await gasPost('upsertSoal', buildSoalUpsertPayload(item, nextStatus));
      recordPendingSavedSoal({ ...item, Status: nextStatus }, false);
      onSoalChange?.((prev) =>
        prev.map((s) => (s.ID_Soal === item.ID_Soal ? { ...s, Status: nextStatus } : s))
      );
      onNotify(
        'success',
        nextStatus === 'Aktif' ? 'Soal Diaktifkan' : 'Soal Dinonaktifkan',
        `ID ${item.ID_Soal} kini berstatus ${nextStatus}.`
      );
      await onRefreshData();
    } catch (err) {
      onNotify(
        'error',
        'Gagal memperbarui status soal',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setTogglingSoalId(null);
    }
  };

  const handleSavePaketDurasi = async (
    durasiKey: string,
    jenisTes: string,
    paketSoal: string,
    rawMinutes: string
  ) => {
    const parsedMinutes = Math.max(0, Math.min(240, Math.round(Number(rawMinutes) || 0)));
    setSavingDurasiKey(durasiKey);
    try {
      const updatedJson = await saveDurasiPaketToServer(pengaturan, durasiKey, parsedMinutes);
      onPengaturanChange?.({ DURASI_PAKET_JSON: updatedJson });
      setDurasiDrafts((prev) => ({
        ...prev,
        [durasiKey]: parsedMinutes > 0 ? String(parsedMinutes) : '',
      }));
      onNotify(
        'success',
        parsedMinutes > 0 ? `Durasi ${paketSoal} disimpan (${parsedMinutes} menit)` : `Batas waktu ${paketSoal} dinonaktifkan`,
        parsedMinutes > 0
          ? `Timer ${parsedMinutes} menit otomatis berjalan saat siswa mengerjakan ${jenisTes} · ${paketSoal}.`
          : `Siswa dapat mengerjakan ${jenisTes} · ${paketSoal} tanpa batas waktu.`
      );
    } catch (err) {
      onNotify(
        'error',
        'Gagal menyimpan durasi paket',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setSavingDurasiKey(null);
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

      const targetSemester = normalizeSemester(item.Semester || filterSemesterSoal);
      await gasPost('deleteSoal', {
        id: targetId,
        ID_Soal: targetId,
        kode: targetId,
        Mapel: targetMapel,
        mapel: targetMapel,
        mata_pelajaran: targetMapel,
        Mata_Pelajaran: targetMapel,
        Semester: targetSemester,
        semester: targetSemester,
        sheetName: targetMapel,
        tab: targetMapel,
        fileId: imgFileId,
        linkDrive: imgUrl,
        Link_Drive: imgUrl,
        Gambar_URL: imgUrl,
        trashDriveFile: true,
      });

      removePendingSavedSoalByIds([targetId]);
      saveSoalWacana(targetId, '');
      if (resolveSoalTeksBacaan(item)) {
        void syncSoalWacanaToServer(targetMapel, targetId, '', soal).catch(() => {});
      }
      markItemsDeleted('soal', getSoalSyncKeys(item));
      onSoalChange?.((prev) => prev.filter((s) => s.ID_Soal !== item.ID_Soal));
      if (editingSoalId === item.ID_Soal || soalForm.ID_Soal === item.ID_Soal) {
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
      {/* Mapel & Semester Selector */}
      {mode === 'materi' ? (
        <div className="space-y-3">
          <div className="surface-card rounded-2xl p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4 items-end">
            <div className="lg:col-span-5">
              <label
                htmlFor="guru-materi-mapel"
                className="block text-xs font-bold text-[#475569] mb-1.5"
              >
                Mata Pelajaran (Tab 03_Materi_Pembelajaran)
              </label>
              <select
                id="guru-materi-mapel"
                value={selectedMapel}
                onChange={(e) => {
                  setSelectedMapel(e.target.value);
                  if (materiForm.ID_Materi) resetMateriForm();
                  void onRefreshData();
                }}
                className={`w-full px-3.5 py-2.5 text-sm font-semibold bg-slate-50 border border-[#CBD5E1] rounded-xl text-slate-900 focus:outline-none focus:bg-white ${isGuruMapel ? 'focus:border-[#0F766E]' : 'focus:border-[#2563EB]'}`}
              >
                {mapelOptions.map((code) => (
                  <option key={code} value={code}>
                    {getMapelLabel(code)}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-4">
              <label
                htmlFor="guru-materi-semester"
                className="block text-xs font-bold text-[#475569] mb-1.5"
              >
                Semester
              </label>
              <select
                id="guru-materi-semester"
                value={filterSemesterMateri}
                onChange={(e) => {
                  const nextSem = e.target.value as 'Semester 1' | 'Semester 2';
                  setFilterSemesterMateri(nextSem);
                  if (!materiForm.ID_Materi) {
                    setMateriForm((prev) => ({ ...prev, Semester: nextSem }));
                  }
                  void onRefreshData();
                }}
                className={`w-full px-3.5 py-2.5 text-sm font-semibold bg-slate-50 border border-[#CBD5E1] rounded-xl text-slate-900 focus:outline-none focus:bg-white ${isGuruMapel ? 'focus:border-[#0F766E]' : 'focus:border-[#2563EB]'}`}
              >
                <option value="Semester 1">Semester 1</option>
                <option value="Semester 2">Semester 2</option>
              </select>
            </div>

            <div
              className={`lg:col-span-3 flex items-center justify-between sm:justify-end gap-2 px-3.5 py-2.5 rounded-xl border text-xs font-bold tabular-nums ${
                isGuruMapel
                  ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
                  : 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1E3A8A]'
              }`}
            >
              <span>Total Materi: {filteredMateri.length}</span>
              <span>·</span>
              <span>
                Aktif: {filteredMateri.filter((m) => (m.Status || 'Aktif').toLowerCase() !== 'nonaktif').length}
              </span>
            </div>
          </div>

          {/* Strip Rekap Per Mapel - Materi Ajar */}
          <div className="surface-card rounded-2xl px-3.5 py-2.5 sm:px-4 sm:py-3">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <p
                className={`text-[11px] font-bold uppercase tracking-wider ${
                  isGuruMapel ? 'text-[#0F766E]' : 'text-[#2563EB]'
                }`}
              >
                Rekap Materi per Mapel ({materiRecapByMapel.filter((r) => r.total > 0).length} mapel terisi)
              </p>
              <span className="text-[11px] text-slate-500 font-medium tabular-nums">
                Total: {materi.length} materi
              </span>
            </div>
            <div className="flex items-stretch gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
              {materiRecapByMapel.map((rec) => {
                const isSelected = normalizeMapelCode(selectedMapel) === rec.code;
                const hasData = rec.total > 0;
                const semTag =
                  rec.sem1 > 0 && rec.sem2 > 0
                    ? 'S1/S2'
                    : rec.sem1 > 0
                    ? 'S1'
                    : rec.sem2 > 0
                    ? 'S2'
                    : '-';
                return (
                  <button
                    key={rec.code}
                    type="button"
                    onClick={() => {
                      setSelectedMapel(rec.code);
                      if (
                        rec.total > 0 &&
                        filterSemesterMateri === 'Semester 1' &&
                        rec.sem1 === 0 &&
                        rec.sem2 > 0
                      ) {
                        setFilterSemesterMateri('Semester 2');
                      } else if (
                        rec.total > 0 &&
                        filterSemesterMateri === 'Semester 2' &&
                        rec.sem2 === 0 &&
                        rec.sem1 > 0
                      ) {
                        setFilterSemesterMateri('Semester 1');
                      }
                      if (materiForm.ID_Materi) resetMateriForm();
                    }}
                    className={`shrink-0 sm:shrink text-left rounded-xl border px-3 py-1.5 transition-colors ${
                      isSelected
                        ? isGuruMapel
                          ? 'bg-[#0F766E] text-[#FFFFFF] border-[#0F766E] shadow-xs'
                          : 'bg-[#2563EB] text-[#FFFFFF] border-[#2563EB] shadow-xs'
                        : isGuruMapel
                        ? 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1] hover:bg-[#F8FAFC]'
                        : hasData
                        ? 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1] hover:bg-[#F8FAFC]'
                        : 'bg-[#FFFFFF] text-slate-500 border-[#CBD5E1] hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 whitespace-nowrap">
                      <span className="text-xs font-bold">{getMapelLabel(rec.code)}</span>
                      <span
                        className={`text-[11px] font-bold font-mono tabular-nums px-1.5 py-0.5 rounded-md ${
                          isSelected
                            ? 'bg-white/20 text-[#FFFFFF]'
                            : isGuruMapel
                            ? 'bg-[#ECFDF5] text-[#047857]'
                            : hasData
                            ? 'bg-[#EFF6FF] text-[#1E3A8A]'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {rec.total}
                      </span>
                    </div>
                    <p
                      className={`text-[10px] font-semibold whitespace-nowrap mt-0.5 tabular-nums ${
                        isSelected
                          ? isGuruMapel
                            ? 'text-white/90'
                            : 'text-white/90'
                          : isGuruMapel
                          ? 'text-[#0F766E]'
                          : hasData
                          ? 'text-[#2563EB]'
                          : 'text-slate-400'
                      }`}
                    >
                      {hasData ? `Sem ${semTag} · ${rec.aktif} aktif` : 'Belum ada materi'}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="surface-card rounded-2xl p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4 items-end">
            <div className="lg:col-span-5">
              <label
                htmlFor="guru-banksoal-mapel"
                className="block text-xs font-bold text-[#475569] mb-1.5"
              >
                Mata Pelajaran (Tab 02_Bank_Soal_Mapel)
              </label>
              <select
                id="guru-banksoal-mapel"
                value={selectedMapel}
                onChange={(e) => {
                  setSelectedMapel(e.target.value);
                  setFilterPaketKey('ALL');
                  if (editingSoalId || soalForm.ID_Soal) resetSoalForm();
                  void onRefreshData();
                }}
                className={`w-full px-3.5 py-2.5 text-sm font-semibold bg-slate-50 border border-[#CBD5E1] rounded-xl text-slate-900 focus:outline-none focus:bg-white ${isGuruMapel ? 'focus:border-[#0F766E]' : 'focus:border-[#2563EB]'}`}
              >
                {mapelOptions.map((code) => (
                  <option key={code} value={code}>
                    {getMapelLabel(code)}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-4">
              <label
                htmlFor="guru-banksoal-semester"
                className="block text-xs font-bold text-[#475569] mb-1.5"
              >
                Semester
              </label>
              <select
                id="guru-banksoal-semester"
                value={filterSemesterSoal}
                onChange={(e) => {
                  const nextSem = e.target.value as 'Semester 1' | 'Semester 2';
                  setFilterSemesterSoal(nextSem);
                  setFilterPaketKey('ALL');
                  if (!editingSoalId) {
                    setSoalForm((prev) => ({ ...prev, Semester: nextSem }));
                  }
                  void onRefreshData();
                }}
                className={`w-full px-3.5 py-2.5 text-sm font-semibold bg-slate-50 border border-[#CBD5E1] rounded-xl text-slate-900 focus:outline-none focus:bg-white ${isGuruMapel ? 'focus:border-[#0F766E]' : 'focus:border-[#2563EB]'}`}
              >
                <option value="Semester 1">Semester 1</option>
                <option value="Semester 2">Semester 2</option>
              </select>
            </div>

            <div
              className={`lg:col-span-3 flex items-center justify-between sm:justify-end gap-2 px-3.5 py-2.5 rounded-xl border text-xs font-bold tabular-nums ${
                isGuruMapel
                  ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
                  : 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1E3A8A]'
              }`}
            >
              <span>Total Paket: {paketSummaryList.length}</span>
              <span>·</span>
              <span>
                Aktif: {paketSummaryList.filter((p) => p.activeCount > 0).length}
              </span>
            </div>
          </div>

          {/* Strip Rekap Per Mapel - Bank Soal & Kisi */}
          <div className="surface-card rounded-2xl px-3.5 py-2.5 sm:px-4 sm:py-3">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <p
                className={`text-[11px] font-bold uppercase tracking-wider ${
                  isGuruMapel ? 'text-[#0F766E]' : 'text-[#2563EB]'
                }`}
              >
                Rekap Bank Soal per Mapel ({soalRecapByMapel.filter((r) => r.total > 0).length} mapel terisi)
              </p>
              <span className="text-[11px] text-slate-500 font-medium tabular-nums">
                Total: {soal.length} soal
              </span>
            </div>
            <div className="flex items-stretch gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
              {soalRecapByMapel.map((rec) => {
                const isSelected = normalizeMapelCode(selectedMapel) === rec.code;
                const hasData = rec.total > 0;
                const jenisText = rec.jenisList.length > 0 ? rec.jenisList.join('/') : '-';
                return (
                  <button
                    key={rec.code}
                    type="button"
                    onClick={() => {
                      setSelectedMapel(rec.code);
                      setFilterPaketKey('ALL');
                      if (
                        rec.total > 0 &&
                        filterSemesterSoal === 'Semester 1' &&
                        rec.sem1 === 0 &&
                        rec.sem2 > 0
                      ) {
                        setFilterSemesterSoal('Semester 2');
                      } else if (
                        rec.total > 0 &&
                        filterSemesterSoal === 'Semester 2' &&
                        rec.sem2 === 0 &&
                        rec.sem1 > 0
                      ) {
                        setFilterSemesterSoal('Semester 1');
                      }
                      if (editingSoalId || soalForm.ID_Soal) resetSoalForm();
                    }}
                    className={`shrink-0 sm:shrink text-left rounded-xl border px-3 py-1.5 transition-colors ${
                      isSelected
                        ? isGuruMapel
                          ? 'bg-[#0F766E] text-[#FFFFFF] border-[#0F766E] shadow-xs'
                          : 'bg-[#2563EB] text-[#FFFFFF] border-[#2563EB] shadow-xs'
                        : isGuruMapel
                        ? 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1] hover:bg-[#F8FAFC]'
                        : hasData
                        ? 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1] hover:bg-[#F8FAFC]'
                        : 'bg-[#FFFFFF] text-slate-500 border-[#CBD5E1] hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 whitespace-nowrap">
                      <span className="text-xs font-bold">{getMapelLabel(rec.code)}</span>
                      <span
                        className={`text-[11px] font-bold font-mono tabular-nums px-1.5 py-0.5 rounded-md ${
                          isSelected
                            ? 'bg-white/20 text-[#FFFFFF]'
                            : isGuruMapel
                            ? 'bg-[#ECFDF5] text-[#047857]'
                            : hasData
                            ? 'bg-[#EFF6FF] text-[#1E3A8A]'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {rec.total}
                      </span>
                    </div>
                    <p
                      className={`text-[10px] font-semibold whitespace-nowrap mt-0.5 tabular-nums ${
                        isSelected
                          ? isGuruMapel
                            ? 'text-white/90'
                            : 'text-white/90'
                          : isGuruMapel
                          ? 'text-[#0F766E]'
                          : hasData
                          ? 'text-[#2563EB]'
                          : 'text-slate-400'
                      }`}
                    >
                      {hasData ? `${jenisText} · ${rec.paketCount} paket` : 'Belum ada soal'}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {mode === 'materi' ? (
        <div
          key="tab-materi"
          className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] gap-6 items-start animate-view-enter"
        >
          {/* Form Materi */}
          <form
            ref={materiFormRef}
            onSubmit={handleSaveMateri}
            className="surface-card rounded-2xl p-6 space-y-4 scroll-mt-24"
          >
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-slate-900">
                    {editingMateriId || materiForm.ID_Materi
                      ? `Edit Materi ${getMapelLabel(selectedMapel)}`
                      : `Tambah Materi ${getMapelLabel(selectedMapel)}`}
                  </h2>
                  <button
                    type="button"
                    disabled={downloadingMasterMateri || saving}
                    onClick={handleDownloadMasterMateriDocx}
                    title="Unduh file Word (.docx) master materi siap pakai"
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border disabled:opacity-50 transition-colors ${
                      isGuruMapel
                        ? 'bg-[#FFFFFF] text-[#0F172A] border-[#CBD5E1] hover:bg-[#F8FAFC]'
                        : 'bg-[#FFFFFF] text-[#0F172A] border-[#CBD5E1] hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <Download className="w-3 h-3" />
                    <span>
                      {downloadingMasterMateri ? 'Menyiapkan...' : 'Unduh Master Materi'}
                    </span>
                  </button>
                </div>
                {(editingMateriId || materiForm.ID_Materi) && (
                  <button
                    type="button"
                    onClick={() => resetMateriForm()}
                    className={`text-xs font-medium hover:underline ${
                      isGuruMapel ? 'text-[#0F766E]' : 'text-[#2563EB]'
                    }`}
                  >
                    Buat Baru
                  </button>
                )}
              </div>

              <label
                aria-disabled={parsingMateriDocx || saving}
                className={`btn-depth w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-bold border transition-colors ${
                  isGuruMapel
                    ? 'text-[#FFFFFF] bg-[#0F766E] border-transparent hover:bg-[#115E59]'
                    : 'text-[#FFFFFF] bg-[#2563EB] border-transparent hover:bg-[#1D4ED8]'
                } ${
                  parsingMateriDocx || saving
                    ? 'opacity-50 pointer-events-none cursor-not-allowed'
                    : 'cursor-pointer'
                }`}
              >
                <FileText className="w-3.5 h-3.5 text-[#FFFFFF]" />
                <span>
                  {parsingMateriDocx ? 'Membaca file .DOCX...' : 'Unggah Materi'}
                </span>
                <input
                  type="file"
                  accept=".docx"
                  disabled={parsingMateriDocx || saving}
                  onChange={handleImportMateriDocx}
                  className="sr-only"
                />
              </label>

              {materiDocxPreview && (
                <div
                  className={`rounded-xl border p-3 space-y-2.5 text-xs ${
                    isGuruMapel
                      ? 'border-[#D8E2DF] bg-[#F4F7F6]'
                      : 'border-[#CBD5E1] bg-[#F8FAFC]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p
                        className={`font-bold inline-flex items-center gap-1.5 ${
                          isGuruMapel ? 'text-[#0F172A]' : 'text-[#0F172A]'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#047857] shrink-0" />
                        <span className="truncate">Pratinjau: {materiDocxPreview.fileName}</span>
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold tabular-nums ${
                            isGuruMapel
                              ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
                              : 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1E3A8A]'
                          }`}
                        >
                          <ImageIcon
                            className={`w-3 h-3 ${isGuruMapel ? 'text-[#047857]' : 'text-[#2563EB]'}`}
                          />
                          {materiDocxPreview.imageCount} gambar terbaca
                        </span>
                        {materiDocxPreview.placeholderCount > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FFFBEB] border border-[#FDE68A] text-[10px] font-bold text-[#B45309] tabular-nums">
                            {materiDocxPreview.placeholderCount} penanda gambar
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMateriDocxPreview(null)}
                      title="Tutup pratinjau"
                      className="p-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-white/80 shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div
                    className={`rounded-lg border px-2.5 py-2 space-y-1 text-[11px] text-slate-700 ${
                      isGuruMapel ? 'bg-[#FFFFFF] border-[#D8E2DF]' : 'bg-white border-[#CBD5E1]'
                    }`}
                  >
                    <p>
                      <span className="font-bold text-slate-900">Judul:</span>{' '}
                      {materiDocxPreview.meta.judulMateri || '-'}
                    </p>
                    <p>
                      <span className="font-bold text-slate-900">Bab/Topik:</span>{' '}
                      {materiDocxPreview.meta.topik || '-'}
                    </p>
                    <p className="line-clamp-2">
                      <span className="font-bold text-slate-900">Ringkasan:</span>{' '}
                      {materiDocxPreview.meta.ringkasanMateri || '-'}
                    </p>
                  </div>

                  {materiDocxPreview.warnings.length > 0 && (
                    <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-2 text-[11px] text-[#B45309] space-y-1">
                      <p className="font-bold inline-flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>Perlu dicek sebelum menyimpan:</span>
                      </p>
                      <ul className="list-disc pl-4 space-y-0.5">
                        {materiDocxPreview.warnings.map((w, idx) => (
                          <li key={idx}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div
                    className={`rounded-lg border p-2.5 max-h-60 overflow-y-auto space-y-2.5 ${
                      isGuruMapel ? 'bg-[#FFFFFF] border-[#D8E2DF]' : 'bg-white border-slate-200'
                    }`}
                  >
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1">
                      Urutan Isi Materi &amp; Gambar
                    </p>
                    {materiDocxPreview.blocks.map((blk, bIdx) => {
                      if (blk.type === 'heading') {
                        return (
                          <h4
                            key={bIdx}
                            className={`text-xs font-bold pt-1 border-t border-slate-100 first:border-t-0 first:pt-0 ${
                              isGuruMapel ? 'text-[#0F766E]' : 'text-[#0F172A]'
                            }`}
                          >
                            {blk.text}
                          </h4>
                        );
                      }
                      if (blk.type === 'image') {
                        return (
                          <figure
                            key={bIdx}
                            className={`rounded-lg border p-2 ${
                              blk.warning || blk.isPlaceholder
                                ? 'border-[#FDE68A] bg-[#FFFBEB]'
                                : 'border-slate-200 bg-slate-50/70'
                            }`}
                          >
                            {blk.dataUrl && !blk.isPlaceholder ? (
                              <img
                                src={blk.dataUrl}
                                alt={blk.caption || `Gambar ${blk.imageIndex || bIdx + 1}`}
                                className="max-h-36 w-auto mx-auto rounded border border-slate-200 bg-white object-contain"
                              />
                            ) : (
                              <div className="py-3 text-center text-[11px] font-semibold text-[#B45309] flex flex-col items-center gap-1">
                                <ImageIcon className="w-5 h-5 text-[#B45309]" />
                                <span>Gambar {blk.imageIndex} perlu diunggah terpisah</span>
                              </div>
                            )}
                            <figcaption className="mt-1.5 text-[10px] text-slate-600 text-center">
                              <span className="font-bold text-slate-800">
                                Gambar {blk.imageIndex}
                              </span>
                              {blk.caption ? ` — ${blk.caption}` : ''}
                            </figcaption>
                          </figure>
                        );
                      }
                      if (blk.type === 'list' && blk.items) {
                        return (
                          <ul key={bIdx} className="text-[11px] text-slate-700 space-y-0.5 pl-2">
                            {blk.items.map((it, ii) => (
                              <li key={ii}>{it}</li>
                            ))}
                          </ul>
                        );
                      }
                      if (blk.type === 'table' && blk.rows) {
                        return (
                          <div key={bIdx} className="overflow-x-auto">
                            <table className="w-full text-[10px] border border-slate-200 border-collapse">
                              <tbody>
                                {blk.rows.map((row, ri) => (
                                  <tr key={ri} className={ri === 0 ? 'bg-slate-50 font-semibold' : ''}>
                                    {row.map((cell, ci) => (
                                      <td key={ci} className="border border-slate-200 px-1.5 py-1">
                                        {cell}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        );
                      }
                      return (
                        <p key={bIdx} className="text-[11px] text-slate-700 leading-relaxed">
                          {blk.text}
                        </p>
                      );
                    })}
                  </div>
                  <p className="text-[10px] text-slate-500 leading-snug">
                    Teks materi terisi berurutan ke kolom <strong>Isi Materi</strong> tanpa mengirim gambar ke Drive saat klik <strong>Simpan Materi</strong> (aman dari batas kuota Drive). Untuk melampirkan file bergambar lengkap ke siswa, unggah di <strong>Dokumen Pendukung Drive</strong>.
                  </p>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Kode/ID Materi</label>
              <input
                type="text"
                readOnly={editingMateriId !== null}
                value={materiForm.ID_Materi}
                onChange={(e) => setMateriForm({ ...materiForm, ID_Materi: e.target.value })}
                placeholder="Otomatis jika kosong"
                className={`w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg ${
                  editingMateriId !== null ? 'text-slate-600 cursor-not-allowed' : ''
                }`}
              />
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

            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-xs font-medium text-slate-700">Isi Materi</label>
                <div
                  role="tablist"
                  aria-label="Mode input isi materi"
                  className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={materiInputMode === 'paste'}
                    onClick={() => handleSwitchMateriInputMode('paste')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                      materiInputMode === 'paste'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <FileText className="w-3 h-3" />
                    <span>Paste Teks</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={materiInputMode === 'sections'}
                    onClick={() => handleSwitchMateriInputMode('sections')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                      materiInputMode === 'sections'
                        ? isGuruMapel
                          ? 'bg-white text-[#0F766E] shadow-xs'
                          : 'bg-white text-[#2563EB] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Layers className="w-3 h-3" />
                    <span>Sub-Bagian</span>
                  </button>
                </div>
              </div>

              {materiInputMode === 'paste' ? (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500">
                      Paste langsung atau pisah dengan heading 1., 2., 3.
                    </span>
                    <button
                      type="button"
                      onClick={handleFormatPasteMateri}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors whitespace-nowrap ${
                        isGuruMapel
                          ? 'text-[#0F766E] bg-[#ECFDF5] border-[#A7F3D0] hover:bg-[#D1FAE5]'
                          : 'text-[#2563EB] bg-[#EFF6FF] border-[#BFDBFE] hover:bg-[#DBEAFE]'
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Rapikan Format Paste</span>
                    </button>
                  </div>
                  <textarea
                    rows={5}
                    value={materiForm.Isi_Materi}
                    onChange={(e) => setMateriForm({ ...materiForm, Isi_Materi: e.target.value })}
                    placeholder="Penjelasan lengkap materi... (gunakan 1. Judul, 2. Judul untuk tab otomatis di siswa)"
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg leading-relaxed"
                  />
                </div>
              ) : (
                <div className="space-y-3">
                  {materiSubSections.map((sec, idx) => (
                    <div
                      key={sec.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold ${
                            isGuruMapel
                              ? 'bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0]'
                              : 'bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE]'
                          }`}
                        >
                          Bagian {idx + 1}
                        </span>
                        <div className="flex flex-wrap items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              const newImg: MateriSubSectionImage = {
                                id: createMateriSectionId(),
                                url: '',
                                caption: '',
                              };
                              setMateriSubSections((prev) =>
                                prev.map((item) =>
                                  item.id === sec.id
                                    ? { ...item, images: [...(item.images || []), newImg] }
                                    : item
                                )
                              );
                            }}
                            title="Tambahkan gambar pada sub-bagian ini"
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-bold border transition-colors whitespace-nowrap ${
                              isGuruMapel
                                ? 'text-[#0F766E] bg-[#ECFDF5] border-[#A7F3D0] hover:bg-[#D1FAE5]'
                                : 'text-[#2563EB] bg-[#EFF6FF] border-[#BFDBFE] hover:bg-[#DBEAFE]'
                            }`}
                          >
                            <ImageIcon className="w-3 h-3" />
                            <span>+ Gambar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleFormatSectionContent(sec.id)}
                            title="Rapikan isi sub-bagian ini"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-bold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100"
                          >
                            <Sparkles className="w-3 h-3" />
                            <span>Rapikan</span>
                          </button>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveSubSection(idx, -1)}
                            title="Pindah ke atas"
                            className="p-1 rounded-md text-slate-500 hover:text-slate-900 hover:bg-white disabled:opacity-30"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === materiSubSections.length - 1}
                            onClick={() => handleMoveSubSection(idx, 1)}
                            title="Pindah ke bawah"
                            className="p-1 rounded-md text-slate-500 hover:text-slate-900 hover:bg-white disabled:opacity-30"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          {materiSubSections.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setMateriSubSections((prev) =>
                                  prev.filter((item) => item.id !== sec.id)
                                )
                              }
                              title="Hapus sub-bagian"
                              className="p-1 rounded-md text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <input
                        type="text"
                        value={sec.title}
                        onChange={(e) => {
                          const val = e.target.value;
                          setMateriSubSections((prev) =>
                            prev.map((item) => (item.id === sec.id ? { ...item, title: val } : item))
                          );
                        }}
                        placeholder={`Judul Sub-Bagian (contoh: ${idx + 1}. Pengertian)`}
                        className="w-full px-3 py-1.5 text-sm font-semibold bg-white border border-slate-200 rounded-lg"
                      />
                      <textarea
                        rows={5}
                        value={sec.content}
                        onChange={(e) => {
                          const val = e.target.value;
                          setMateriSubSections((prev) =>
                            prev.map((item) =>
                              item.id === sec.id ? { ...item, content: val } : item
                            )
                          );
                        }}
                        placeholder="Isi penjelasan sub-bagian (mendukung bullet - dan daftar a–e)..."
                        className="w-full min-h-[120px] resize-y px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg leading-relaxed"
                      />
                      {(sec.images || []).length > 0 && (
                        <div className="space-y-2 pt-1">
                          {(sec.images || []).map((imgItem, imgIdx) => {
                            const isUploadingThis = uploadingSubImgId === imgItem.id;
                            const isLegacyBase64 = imgItem.url.startsWith('data:image/');
                            const hasImgUrl = imgItem.url.trim() !== '';
                            return (
                              <div
                                key={imgItem.id}
                                className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-2"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-[11px] font-bold text-slate-600">
                                    Gambar {imgIdx + 1}
                                  </span>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {isLegacyBase64 && (
                                      <button
                                        type="button"
                                        disabled={isUploadingThis}
                                        onClick={async () => {
                                          setUploadingSubImgId(imgItem.id);
                                          try {
                                            const driveUrl = await uploadSubSectionImageToDrive(
                                              imgItem.url,
                                              `gambar_${imgIdx + 1}.jpg`,
                                              idx + 1
                                            );
                                            setMateriSubSections((prev) =>
                                              prev.map((s) =>
                                                s.id === sec.id
                                                  ? {
                                                      ...s,
                                                      images: (s.images || []).map((im) =>
                                                        im.id === imgItem.id
                                                          ? { ...im, url: driveUrl }
                                                          : im
                                                      ),
                                                    }
                                                  : s
                                              )
                                            );
                                            onNotify(
                                              'success',
                                              'Gambar dipindahkan ke Google Drive',
                                              'Payload simpan kini ringan dan aman.'
                                            );
                                          } catch (err) {
                                            onNotify(
                                              'error',
                                              'Gagal mengunggah ke Drive',
                                              err instanceof Error
                                                ? err.message
                                                : 'Gunakan tautan Drive secara manual. Teks Anda tidak direset.'
                                            );
                                          } finally {
                                            setUploadingSubImgId(null);
                                          }
                                        }}
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-bold text-[#B45309] bg-[#FFFBEB] border border-[#FDE68A] hover:bg-[#FEF3C7] disabled:opacity-50"
                                      >
                                        <Upload className="w-3 h-3" />
                                        <span>{isUploadingThis ? 'Mengunggah...' : 'Pindah ke Drive'}</span>
                                      </button>
                                    )}
                                    <label
                                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-bold border cursor-pointer transition-colors ${
                                        isUploadingThis ? 'opacity-60 pointer-events-none' : ''
                                      } ${
                                        isGuruMapel
                                          ? 'text-[#0F766E] bg-[#ECFDF5] border-[#A7F3D0] hover:bg-[#D1FAE5]'
                                          : 'text-[#2563EB] bg-[#EFF6FF] border-[#BFDBFE] hover:bg-[#DBEAFE]'
                                      }`}
                                    >
                                      <Upload className="w-3 h-3" />
                                      <span>{isUploadingThis ? 'Mengunggah...' : 'Unggah Gambar'}</span>
                                      <input
                                        type="file"
                                        accept="image/jpeg,image/png,image/webp,image/gif"
                                        className="sr-only"
                                        disabled={isUploadingThis}
                                        onChange={async (e) => {
                                          const f = e.target.files?.[0];
                                          e.target.value = '';
                                          if (!f) return;
                                          if (!f.type.startsWith('image/')) {
                                            onNotify('warning', 'File bukan gambar', 'Pilih file JPG, PNG, WebP, atau GIF.');
                                            return;
                                          }
                                          if (f.size > 15 * 1024 * 1024) {
                                            onNotify('warning', 'Gambar terlalu besar', 'Maksimal ukuran file gambar 15 MB.');
                                            return;
                                          }
                                          setUploadingSubImgId(imgItem.id);
                                          try {
                                            const rawDataUrl = await new Promise<string>((resolve, reject) => {
                                              const reader = new FileReader();
                                              reader.onload = () => resolve(String(reader.result || ''));
                                              reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
                                              reader.readAsDataURL(f);
                                            });
                                            const driveUrl = await uploadSubSectionImageToDrive(
                                              rawDataUrl,
                                              f.name,
                                              idx + 1
                                            );
                                            setMateriSubSections((prev) =>
                                              prev.map((s) =>
                                                s.id === sec.id
                                                  ? {
                                                      ...s,
                                                      images: (s.images || []).map((im) =>
                                                        im.id === imgItem.id ? { ...im, url: driveUrl } : im
                                                      ),
                                                    }
                                                  : s
                                              )
                                            );
                                            onNotify(
                                              'success',
                                              'Gambar diunggah ke Google Drive',
                                              `Tautan Drive tersimpan di Bagian ${idx + 1}.`
                                            );
                                          } catch (err) {
                                            const msg = err instanceof Error ? err.message : '';
                                            onNotify(
                                              'error',
                                              'Gagal mengunggah gambar ke Drive',
                                              /failed to fetch|networkerror|load failed|too large|entity/i.test(msg)
                                                ? 'Ukuran gambar terlalu besar atau koneksi terputus. Perkecil file atau tempel tautan Drive secara manual — teks Anda tidak direset.'
                                                : msg || 'Gunakan tautan Google Drive secara manual. Teks Anda tidak direset.'
                                            );
                                          } finally {
                                            setUploadingSubImgId(null);
                                          }
                                        }}
                                      />
                                    </label>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setMateriSubSections((prev) =>
                                          prev.map((s) =>
                                            s.id === sec.id
                                              ? {
                                                  ...s,
                                                  images: (s.images || []).filter(
                                                    (im) => im.id !== imgItem.id
                                                  ),
                                                }
                                              : s
                                          )
                                        )
                                      }
                                      title="Hapus gambar"
                                      className="p-1 rounded-md text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                                <input
                                  type="text"
                                  value={imgItem.url.startsWith('data:image/') ? '' : imgItem.url}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setMateriSubSections((prev) =>
                                      prev.map((s) =>
                                        s.id === sec.id
                                          ? {
                                              ...s,
                                              images: (s.images || []).map((im) =>
                                                im.id === imgItem.id ? { ...im, url: val } : im
                                              ),
                                            }
                                          : s
                                      )
                                    );
                                  }}
                                  placeholder={
                                    imgItem.url.startsWith('data:image/')
                                      ? 'Gambar lokal terkompresi siap disimpan (atau tempel tautan Drive untuk ganti)'
                                      : 'Atau tempel tautan gambar Drive / https://...'
                                  }
                                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md"
                                />
                                <input
                                  type="text"
                                  value={imgItem.caption || ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setMateriSubSections((prev) =>
                                      prev.map((s) =>
                                        s.id === sec.id
                                          ? {
                                              ...s,
                                              images: (s.images || []).map((im) =>
                                                im.id === imgItem.id ? { ...im, caption: val } : im
                                              ),
                                            }
                                          : s
                                      )
                                    );
                                  }}
                                  placeholder="Caption singkat gambar (opsional)"
                                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md"
                                />
                                {hasImgUrl && (
                                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-center">
                                    <DriveImage
                                      src={imgItem.url}
                                      alt={imgItem.caption || `Gambar ${imgIdx + 1}`}
                                      className="max-h-40 w-auto max-w-full mx-auto rounded-md object-contain"
                                    />
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setMateriSubSections((prev) => [
                        ...prev,
                        { id: createMateriSectionId(), title: '', content: '' },
                      ])
                    }
                    className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-dashed text-xs font-bold transition-colors ${
                      isGuruMapel
                        ? 'border-[#0F766E]/45 text-[#0F766E] bg-[#F4F7F6] hover:bg-[#ECFDF5]'
                        : 'border-[#2563EB]/45 text-[#2563EB] bg-[#F8FAFC] hover:bg-[#EFF6FF]'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah Sub-Bagian</span>
                  </button>
                </div>
              )}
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
              <label className={`flex items-center justify-center gap-2 px-3 py-2.5 border border-dashed rounded-lg cursor-pointer text-xs font-semibold ${isGuruMapel ? 'border-[#0F766E]/50 bg-[#F4F7F6] hover:bg-[#ECFDF5] text-[#0F766E]' : 'border-[#CBD5E1] bg-[#F8FAFC] hover:bg-[#EFF6FF] text-[#2563EB]'}`}>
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

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-medium text-slate-700">
                  Tautan Web / Referensi Lainnya (Opsional)
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setReferensiDrafts((prev) => [
                      ...prev,
                      { id: createMateriSectionId(), title: '', url: '' },
                    ])
                  }
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors whitespace-nowrap ${
                    isGuruMapel
                      ? 'text-[#0F766E] bg-[#ECFDF5] border-[#A7F3D0] hover:bg-[#D1FAE5]'
                      : 'text-[#2563EB] bg-[#EFF6FF] border-[#BFDBFE] hover:bg-[#DBEAFE]'
                  }`}
                >
                  <Plus className="w-3 h-3" />
                  <span>Tambah Referensi</span>
                </button>
              </div>
              <div className="space-y-2">
                {referensiDrafts.map((refRow, rIdx) => (
                  <div
                    key={refRow.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-2"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={refRow.title}
                        onChange={(e) => {
                          const val = e.target.value;
                          setReferensiDrafts((prev) =>
                            prev.map((row) => (row.id === refRow.id ? { ...row, title: val } : row))
                          );
                        }}
                        placeholder="Judul / Nama Sumber (opsional)"
                        className="flex-1 min-w-0 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                      />
                      {referensiDrafts.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setReferensiDrafts((prev) => prev.filter((row) => row.id !== refRow.id))
                          }
                          title={`Hapus referensi #${rIdx + 1}`}
                          aria-label={`Hapus referensi #${rIdx + 1}`}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <input
                      type="url"
                      value={refRow.url}
                      onChange={(e) => {
                        const val = e.target.value;
                        setReferensiDrafts((prev) =>
                          prev.map((row) => (row.id === refRow.id ? { ...row, url: val } : row))
                        );
                      }}
                      placeholder="https://... (contoh: artikel, Rumah Belajar, buku digital)"
                      className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                    />
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-slate-500">
                Boleh dikosongkan. Jika diisi, URL harus diawali <span className="font-mono">http://</span> atau <span className="font-mono">https://</span>.
              </p>
            </div>

            <button
              type="submit"
              disabled={saving}
              className={`btn-depth w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold text-[#FFFFFF] border border-transparent rounded-xl disabled:opacity-50 ${
                isGuruMapel
                  ? 'bg-[#0F766E] hover:bg-[#115E59]'
                  : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
              }`}
            >
              <Plus className="w-4 h-4" />
              <span>
                {saving
                  ? 'Menyimpan...'
                  : editingMateriId
                  ? 'Perbarui Materi'
                  : 'Simpan Materi'}
              </span>
            </button>
          </form>

          {/* List Materi */}
          <div className="surface-card rounded-2xl p-5 lg:sticky lg:top-20 lg:max-h-[75vh] lg:flex lg:flex-col">
            <div className="flex items-center justify-between gap-2 mb-3 shrink-0">
              <h2 className="text-base font-bold text-slate-900">
                Daftar Materi {getMapelLabel(selectedMapel)} · {filterSemesterMateri} ({filteredMateri.length})
              </h2>
            </div>

            {filteredMateri.length === 0 ? (
              <div className="py-10 text-center">
                <BookOpen className="w-9 h-9 text-slate-300 mx-auto mb-2" />
                <p className="text-sm text-slate-600">Belum ada materi untuk mata pelajaran ini.</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
                {filteredMateri.map((item) => {
                  const itemId = String(item.ID_Materi || item.id || item.kode || '').trim();
                  const isActiveMateri =
                    String(item.Status || 'Aktif').trim().toLowerCase() !== 'nonaktif';
                  const isToggling = togglingMateriId === itemId;
                  return (
                  <div key={item.ID_Materi} className="py-2.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs text-slate-500 mb-0.5 flex flex-wrap items-center gap-1.5">
                        <span>
                          <span className="font-mono">{item.ID_Materi}</span> · {item.Semester}
                          {(item.Bab_Topik || item.Topik) ? ` · ${item.Bab_Topik || item.Topik}` : ''}
                        </span>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            isActiveMateri
                              ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                              : 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                          }`}
                        >
                          {isActiveMateri ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </p>
                      <h3 className="text-sm font-bold text-slate-900 leading-snug">{item.Judul_Materi}</h3>
                      <p className="text-xs text-slate-600 mt-0.5 line-clamp-1">
                        {item.Ringkasan_Materi || stripMateriFormattingForPreview(item.Isi_Materi)}
                      </p>
                      {(() => {
                        const itemRefs = normalizeReferensiLinks(
                          item.Referensi_Links ?? item.referensiLinks
                        );
                        if (itemRefs.length === 0) return null;
                        return (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            {itemRefs.map((refItem, refIdx) => (
                              <a
                                key={`${itemId}-ref-${refIdx}`}
                                href={refItem.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#F1F5F9] text-[#0F172A] border border-[#CBD5E1] hover:bg-[#ECFDF5] hover:border-[#A7F3D0] hover:text-[#047857] transition-colors max-w-full"
                              >
                                <Link2 className="w-3 h-3 shrink-0" />
                                <span className="truncate max-w-[180px]">
                                  {getReferensiDisplayLabel(refItem)}
                                </span>
                                <ExternalLink className="w-3 h-3 shrink-0 opacity-70" />
                              </a>
                            ))}
                          </div>
                        );
                      })()}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isToggling || saving}
                        onClick={() => void handleToggleMateriStatus(item)}
                        aria-pressed={isActiveMateri}
                        title={
                          isActiveMateri
                            ? 'Klik untuk menonaktifkan materi agar tidak tampil di siswa'
                            : 'Klik untuk mengaktifkan materi agar tampil di siswa'
                        }
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors whitespace-nowrap disabled:opacity-50 ${
                          isActiveMateri
                            ? 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A] hover:bg-[#FEF3C7]'
                            : 'text-[#047857] bg-[#ECFDF5] border-[#A7F3D0] hover:bg-[#D1FAE5]'
                        }`}
                      >
                        {isToggling ? '...' : isActiveMateri ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewActiveTab('ALL');
                          setPreviewMateriItem(item);
                        }}
                        title="Pratinjau materi"
                        className="p-2 rounded-lg text-slate-600 hover:text-[#0F766E] hover:bg-[#ECFDF5]"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const targetId = String(item.ID_Materi || item.id || item.kode || '').trim();
                          const rawIsi = item.Isi_Materi || '';
                          const parsedRawSections = parseMateriSubSections(rawIsi);
                          const parsedBlocks = parseMateriRichBlocks(rawIsi);
                          const embeddedImgs = parsedBlocks.filter(
                            (b) => b.type === 'image' && b.dataUrl && !b.isPlaceholder
                          );
                          setMateriFile(null);
                          setEditingMateriId(targetId);
                          setEditingMateriOriginalJudul(item.Judul_Materi || '');
                          if (parsedRawSections.source === 'explicit') {
                            setMateriDocxPreview(null);
                            const editSecs: MateriSubSection[] = [];
                            if (parsedRawSections.introText.trim()) {
                              const introSplit = extractSubSectionImagesFromContent(
                                parsedRawSections.introText.trim()
                              );
                              editSecs.push({
                                id: createMateriSectionId(),
                                title: 'Pendahuluan',
                                content: introSplit.textContent,
                                images: introSplit.images,
                              });
                            }
                            parsedRawSections.sections.forEach((s) => {
                              const secSplit = extractSubSectionImagesFromContent(s.content);
                              editSecs.push({
                                id: createMateriSectionId(),
                                title: s.title,
                                content: secSplit.textContent,
                                images: secSplit.images,
                              });
                            });
                            setMateriSubSections(
                              editSecs.length > 0
                                ? editSecs
                                : [{ id: createMateriSectionId(), title: '', content: rawIsi, images: [] }]
                            );
                            setMateriInputMode('sections');
                          } else {
                            if (embeddedImgs.length > 0) {
                              setMateriDocxPreview({
                                fileName: `${item.Judul_Materi || targetId} (gambar tersemat)`,
                                meta: {
                                  kodeMateri: targetId,
                                  semester:
                                    normalizeSemester(item.Semester) === 'Semester 2'
                                      ? 'Semester 2'
                                      : 'Semester 1',
                                  topik: item.Bab_Topik || item.Topik || '',
                                  judulMateri: item.Judul_Materi || '',
                                  ringkasanMateri: item.Ringkasan_Materi || '',
                                  videoUrl: item.Link_Video_Youtube || item.Video_URL || '',
                                },
                                blocks: parsedBlocks,
                                isiMateriText: serializeMateriBlocksToPlainText(parsedBlocks),
                                isiMateriRich: rawIsi,
                                imageCount: embeddedImgs.length,
                                placeholderCount: 0,
                                warnings: [],
                              });
                            } else {
                              setMateriDocxPreview(null);
                            }
                            setMateriSubSections([
                              {
                                id: createMateriSectionId(),
                                title: '',
                                content:
                                  embeddedImgs.length > 0
                                    ? serializeMateriBlocksToPlainText(parsedBlocks)
                                    : rawIsi,
                                images: [],
                              },
                            ]);
                            setMateriInputMode('paste');
                          }
                          const editableIsi =
                            parsedRawSections.source === 'explicit'
                              ? rawIsi
                              : embeddedImgs.length > 0
                              ? serializeMateriBlocksToPlainText(parsedBlocks)
                              : rawIsi;
                          const existingRefs = normalizeReferensiLinks(
                            item.Referensi_Links ?? item.referensiLinks
                          );
                          setReferensiDrafts(
                            existingRefs.length > 0
                              ? existingRefs.map((r) => ({
                                  id: createMateriSectionId(),
                                  title: r.title || '',
                                  url: r.url,
                                }))
                              : [{ id: createMateriSectionId(), title: '', url: '' }]
                          );
                          setMateriForm({
                            ID_Materi: targetId,
                            Semester: normalizeSemester(item.Semester),
                            Topik: item.Bab_Topik || item.Topik || '',
                            Judul_Materi: item.Judul_Materi || '',
                            Ringkasan_Materi: item.Ringkasan_Materi || '',
                            Isi_Materi: editableIsi,
                            Video_URL: item.Link_Video_Youtube || item.Video_URL || '',
                            Dokumen_URL: item.Link_Dokumen_Drive || item.Dokumen_URL || '',
                            Status: item.Status || 'Aktif',
                          });
                          window.setTimeout(() => {
                            materiFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                          }, 40);
                        }}
                        title="Edit materi"
                        className="p-2 rounded-lg text-slate-600 hover:text-[#2563EB] hover:bg-[#EFF6FF]"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteMateri(item)}
                        disabled={saving}
                        title="Hapus materi"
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

          {previewMateriItem && (() => {
            const parsedPrev = parseMateriSubSections(previewMateriItem.Isi_Materi);
            const hasTabs =
              parsedPrev.sections.length >= 2 ||
              (parsedPrev.source === 'explicit' && parsedPrev.sections.length >= 1);
            const tabItems = hasTabs
              ? [
                  ...(parsedPrev.introText.trim()
                    ? [{ id: 'sec-intro', title: 'Pendahuluan', content: parsedPrev.introText.trim() }]
                    : []),
                  ...parsedPrev.sections.map((s) => ({
                    id: s.id,
                    title: s.title,
                    content: s.content,
                  })),
                ]
              : [];
            const prevRefs = normalizeReferensiLinks(
              previewMateriItem.Referensi_Links ?? previewMateriItem.referensiLinks
            );
            const renderPreviewBold = (t: string) =>
              splitInlineBold(t).map((seg, i) =>
                seg.bold ? (
                  <strong key={i} className="font-bold text-slate-900">
                    {seg.text}
                  </strong>
                ) : (
                  <React.Fragment key={i}>{seg.text}</React.Fragment>
                )
              );
            const renderPreviewBlocks = (raw: string, prefix: string) => {
              const blks = parseMateriRichBlocks(raw);
              if (blks.length === 0) return null;
              return (
                <div className="space-y-3.5">
                  {blks.map((blk, bIdx) => {
                    if (blk.type === 'heading' && blk.text) {
                      return (
                        <h4
                          key={`${prefix}-h-${bIdx}`}
                          className="text-[15px] sm:text-base font-bold text-[#0F172A] pt-2 first:pt-0"
                        >
                          {renderPreviewBold(blk.text.replace(/^\*\*(.+)\*\*$/, '$1'))}
                        </h4>
                      );
                    }
                    if (blk.type === 'image' && blk.dataUrl) {
                      return (
                        <figure
                          key={`${prefix}-img-${bIdx}`}
                          className="my-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 text-center"
                        >
                          <DriveImage
                            src={blk.dataUrl}
                            alt={blk.caption || `Gambar ${blk.imageIndex || bIdx + 1}`}
                            className="max-w-full max-h-[380px] w-auto mx-auto rounded-xl border border-slate-200 bg-white object-contain"
                          />
                          {blk.caption && (
                            <figcaption className="mt-2 text-xs font-medium text-slate-600">
                              {blk.caption}
                            </figcaption>
                          )}
                        </figure>
                      );
                    }
                    if (blk.text) {
                      return (
                        <div key={`${prefix}-g-${bIdx}`} className="space-y-2.5">
                          {groupMateriTextLines(blk.text).map((grp, gIdx) => {
                            if (grp.type === 'heading') {
                              return (
                                <h4
                                  key={`${prefix}-gh-${bIdx}-${gIdx}`}
                                  className="text-[15px] sm:text-base font-bold text-[#0F172A] pt-2 first:pt-0"
                                >
                                  {grp.text}
                                </h4>
                              );
                            }
                            if (grp.type === 'bullets') {
                              return (
                                <ul
                                  key={`${prefix}-ul-${bIdx}-${gIdx}`}
                                  className="list-disc pl-5 sm:pl-6 space-y-1.5 text-[15px] sm:text-base font-normal text-slate-700 leading-[1.65]"
                                >
                                  {grp.items.map((li, liIdx) => (
                                    <li key={liIdx} className="pl-0.5">
                                      {renderPreviewBold(li)}
                                    </li>
                                  ))}
                                </ul>
                              );
                            }
                            if (grp.type === 'letters') {
                              return (
                                <div
                                  key={`${prefix}-lt-${bIdx}-${gIdx}`}
                                  className="pl-1 sm:pl-2 space-y-2"
                                >
                                  {grp.items.map((li, liIdx) => (
                                    <div
                                      key={liIdx}
                                      className="flex items-start gap-1.5 text-[15px] sm:text-base text-slate-700 leading-[1.65]"
                                    >
                                      <span className="font-bold text-[#0F766E] shrink-0">
                                        {li.label}
                                      </span>
                                      <span className="min-w-0 flex-1">
                                        {renderPreviewBold(li.text)}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              );
                            }
                            if (grp.type === 'numbered') {
                              return (
                                <div
                                  key={`${prefix}-num-${bIdx}-${gIdx}`}
                                  className="pl-6 sm:pl-8 space-y-1.5"
                                >
                                  {grp.items.map((li, liIdx) => (
                                    <div
                                      key={liIdx}
                                      className="flex items-start gap-1.5 text-[15px] sm:text-base font-normal text-slate-700 leading-[1.65]"
                                    >
                                      <span className="font-normal text-slate-600 tabular-nums shrink-0">
                                        {li.label}
                                      </span>
                                      <span className="min-w-0 flex-1 font-normal">
                                        {renderPreviewBold(li.text)}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              );
                            }
                            return (
                              <p
                                key={`${prefix}-p-${bIdx}-${gIdx}`}
                                className="text-[15px] sm:text-base font-normal text-slate-700 leading-[1.65] whitespace-pre-line"
                              >
                                {renderPreviewBold(grp.text)}
                              </p>
                            );
                          })}
                        </div>
                      );
                    }
                    return null;
                  })}
                </div>
              );
            };
            const visibleTabs =
              previewActiveTab === 'ALL' ? tabItems : tabItems.filter((t) => t.id === previewActiveTab);
            const activeTabIdx =
              previewActiveTab === 'ALL' ? -1 : tabItems.findIndex((t) => t.id === previewActiveTab);
            return (
              <div
                role="dialog"
                aria-modal="true"
                className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-xs"
                onClick={() => setPreviewMateriItem(null)}
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="animate-modal-enter bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-3xl w-full max-h-[88vh] flex flex-col overflow-hidden"
                >
                  <div className="px-6 py-4 border-b border-slate-200 bg-[#F4F7F6] flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#0F766E]">
                        Pratinjau Guru · {getMapelLabel(previewMateriItem.Mapel)} · {previewMateriItem.Semester}
                      </p>
                      <h3 className="text-lg font-bold text-slate-900 mt-0.5 truncate">
                        {previewMateriItem.Judul_Materi}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPreviewMateriItem(null)}
                      aria-label="Tutup pratinjau materi"
                      className="p-2 rounded-xl text-slate-500 hover:bg-white shrink-0"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                  <div className="p-6 pb-10 sm:pb-12 overflow-y-auto space-y-5">
                    {previewMateriItem.Ringkasan_Materi && (
                      <div className="p-4 rounded-xl bg-[#ECFDF5]/60 border border-[#A7F3D0] text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                        {previewMateriItem.Ringkasan_Materi}
                      </div>
                    )}
                    {hasTabs && tabItems.length > 0 ? (
                      <div className="space-y-4">
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => setPreviewActiveTab('ALL')}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                              previewActiveTab === 'ALL'
                                ? 'bg-[#0F766E] text-white border-[#0F766E]'
                                : 'bg-slate-50 text-slate-700 border-slate-200'
                            }`}
                          >
                            Semua Bagian
                          </button>
                          {tabItems.map((sec) => (
                            <button
                              key={sec.id}
                              type="button"
                              onClick={() => setPreviewActiveTab(sec.id)}
                              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border max-w-full truncate ${
                                previewActiveTab === sec.id
                                  ? 'bg-[#0F766E] text-white border-[#0F766E]'
                                  : 'bg-white text-slate-700 border-slate-200'
                              }`}
                            >
                              {sec.title}
                            </button>
                          ))}
                        </div>
                        <div className="space-y-4">
                          {visibleTabs.map((sec, sIdx) => (
                            <article
                              key={sec.id}
                              className="rounded-2xl border border-slate-200 bg-slate-50/40 p-4 sm:p-5 space-y-3"
                            >
                              <div className="flex items-start gap-2.5 pb-2 border-b border-slate-200/80">
                                <span className="w-1.5 self-stretch rounded-full bg-[#0F766E] shrink-0" />
                                <h4 className="text-base font-bold text-[#0F172A]">{sec.title}</h4>
                              </div>
                              {renderPreviewBlocks(sec.content, `prev-${sec.id}-${sIdx}`)}
                            </article>
                          ))}
                        </div>
                        {activeTabIdx !== -1 && tabItems.length > 1 && (
                          <div className="flex items-center justify-between gap-2 pt-1">
                            <button
                              type="button"
                              disabled={activeTabIdx === 0}
                              onClick={() => setPreviewActiveTab(tabItems[activeTabIdx - 1].id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold text-slate-700 bg-white border border-slate-200 disabled:opacity-40"
                            >
                              <ChevronLeft className="w-4 h-4" />
                              Sebelumnya
                            </button>
                            <button
                              type="button"
                              disabled={activeTabIdx === tabItems.length - 1}
                              onClick={() => setPreviewActiveTab(tabItems[activeTabIdx + 1].id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold text-white bg-[#0F766E] disabled:opacity-40"
                            >
                              Berikutnya
                              <ChevronRight className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      renderPreviewBlocks(previewMateriItem.Isi_Materi, 'prev-full')
                    )}
                    {prevRefs.length > 0 && (
                      <div className="pt-3 border-t border-slate-100 space-y-2">
                        <p className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                          Tautan Web / Referensi Lainnya
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {prevRefs.map((r, rIdx) => (
                            <a
                              key={`${r.url}-${rIdx}`}
                              href={r.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-white text-[#0F172A] border border-[#CBD5E1] hover:bg-[#ECFDF5] hover:border-[#A7F3D0] hover:text-[#047857]"
                            >
                              <Link2 className="w-3.5 h-3.5" />
                              <span>{getReferensiDisplayLabel(r)}</span>
                              <ExternalLink className="w-3 h-3 opacity-70" />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      ) : (
        /* Bank Soal & Kisi-Kisi */
        <div key="tab-soal" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start animate-view-enter">
          <form
            ref={soalFormRef}
            onSubmit={handleSaveSoal}
            className="lg:col-span-5 surface-card rounded-2xl p-6 space-y-4 scroll-mt-24"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">
                {editingSoalId
                  ? `Edit Butir Soal ${getMapelLabel(selectedMapel)}`
                  : `Tambah Soal & Kisi-Kisi ${getMapelLabel(selectedMapel)}`}
              </h2>
              {editingSoalId ? (
                <button
                  type="button"
                  onClick={() => resetSoalForm(false)}
                  className={`text-xs font-medium hover:underline ${
                    isGuruMapel ? 'text-[#0F766E]' : 'text-[#2563EB]'
                  }`}
                >
                  Buat Baru
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowBulkImportModal(true)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border ${
                    isGuruMapel
                      ? 'text-[#0F172A] bg-[#FFFFFF] border-[#CBD5E1] hover:bg-[#F8FAFC]'
                      : 'text-[#0F172A] bg-[#FFFFFF] border-[#CBD5E1] hover:bg-[#F8FAFC]'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Unggah Massal</span>
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ID Soal</label>
              <input
                type="text"
                readOnly={editingSoalId !== null}
                value={soalForm.ID_Soal}
                onChange={(e) => setSoalForm({ ...soalForm, ID_Soal: e.target.value })}
                placeholder="Otomatis unik (SOAL-...) jika kosong"
                className={`w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg ${
                  editingSoalId !== null ? 'text-slate-600 cursor-not-allowed' : ''
                }`}
              />
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">Jenis Tes</label>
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
                <label className="block text-xs font-bold text-slate-800 mb-1">Paket Soal</label>
                <input
                  type="text"
                  value={soalForm.Paket_Soal}
                  onChange={(e) => setSoalForm({ ...soalForm, Paket_Soal: e.target.value })}
                  placeholder="Paket 1"
                  className="w-full px-2.5 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">Status</label>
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

            <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1]">
              <div className="min-w-0">
                <label
                  htmlFor="soal-form-durasi-paket"
                  className="block text-xs font-bold text-slate-800"
                >
                  Durasi Pengerjaan Paket (Menit)
                </label>
                <p className="text-[11px] text-slate-500">
                  Berlaku untuk {soalForm.Jenis_Tes} · {normalizePaketSoal(soalForm.Paket_Soal)} (0/kosong = tanpa batas waktu)
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <input
                  id="soal-form-durasi-paket"
                  type="number"
                  min={0}
                  max={240}
                  value={soalForm.Durasi_Paket}
                  onChange={(e) => setSoalForm({ ...soalForm, Durasi_Paket: e.target.value })}
                  placeholder="60"
                  className="w-20 px-2.5 py-1.5 text-xs sm:text-sm font-mono font-bold text-right bg-white border border-[#CBD5E1] rounded-lg"
                />
                <span className="text-[11px] font-semibold text-slate-600">mnt</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">Bab / Topik</label>
                <input
                  type="text"
                  value={soalForm.Bab_Topik}
                  onChange={(e) => setSoalForm({ ...soalForm, Bab_Topik: e.target.value })}
                  placeholder="Contoh: Bab 1"
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">Bobot Skor</label>
                <input
                  type="number"
                  min={1}
                  value={soalForm.Bobot}
                  onChange={(e) => setSoalForm({ ...soalForm, Bobot: Number(e.target.value) || 1 })}
                  className="w-full px-3 py-2 text-sm tabular-nums bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-800 mb-1">Tipe Soal</label>
              <select
                value={activePackageMode || normalizeAtomicSoalTipe(soalForm.Tipe_Soal)}
                onChange={(e) => {
                  const picked = e.target.value as SoalTipeDropdownValue;
                  if (picked === 'Gabungan' || picked === 'Gabungan Objektif') {
                    setActivePackageMode(picked);
                    const firstAllowed: AtomicSoalType =
                      picked === 'Gabungan' ? 'PG' : 'PG';
                    setSoalForm((prev) => ({
                      ...prev,
                      Tipe_Soal: firstAllowed,
                      Kunci_Jawaban: firstAllowed === 'PG' ? 'A' : '',
                    }));
                    return;
                  }
                  setActivePackageMode('');
                  const nextAtomic = normalizeAtomicSoalTipe(picked);
                  setSoalForm((prev) => ({
                    ...prev,
                    Tipe_Soal: nextAtomic,
                    Bobot:
                      nextAtomic === 'Uraian'
                        ? Math.max(prev.Bobot, 3)
                        : nextAtomic === 'Jawaban Singkat' || nextAtomic === 'BS' || nextAtomic === 'Menjodohkan'
                        ? Math.max(prev.Bobot, 2)
                        : prev.Bobot || 1,
                    Kunci_Jawaban:
                      nextAtomic === 'PG'
                        ? ['A', 'B', 'C', 'D'].includes(prev.Kunci_Jawaban)
                          ? prev.Kunci_Jawaban
                          : 'A'
                        : nextAtomic === 'Jawaban Singkat' || nextAtomic === 'Uraian'
                        ? prev.Tipe_Soal === nextAtomic
                          ? prev.Kunci_Jawaban
                          : ''
                        : '',
                  }));
                }}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              >
                {SOAL_TIPE_DROPDOWN_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              {activePackageMode && (
                <div
                  className={`rounded-xl border p-2.5 space-y-2 ${
                    isGuruMapel
                      ? 'bg-[#F4F7F6] border-[#D8E2DF]'
                      : 'bg-[#F8FAFC] border-[#CBD5E1]'
                  }`}
                >
                  <p
                    className={`text-[11px] font-bold ${
                      isGuruMapel ? 'text-[#0F172A]' : 'text-[#0F172A]'
                    }`}
                  >
                    Mode {activePackageMode}: pilih tipe butir yang sedang ditulis dalam{' '}
                    {soalForm.Jenis_Tes} · {normalizePaketSoal(soalForm.Paket_Soal)}:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(activePackageMode === 'Gabungan'
                      ? GABUNGAN_TYPES
                      : GABUNGAN_OBJEKTIF_TYPES
                    ).map((t) => {
                      const active = normalizeAtomicSoalTipe(soalForm.Tipe_Soal) === t;
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() =>
                            setSoalForm((prev) => ({
                              ...prev,
                              Tipe_Soal: t,
                              Kunci_Jawaban: t === 'PG' ? 'A' : '',
                              Bobot:
                                t === 'Uraian'
                                  ? 3
                                  : t === 'Jawaban Singkat' || t === 'BS' || t === 'Menjodohkan'
                                  ? 2
                                  : 1,
                            }))
                          }
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ui-smooth ${
                            active
                              ? isGuruMapel
                                ? 'bg-[#0F766E] text-[#FFFFFF] border-[#0F766E]'
                                : 'bg-[#2563EB] text-[#FFFFFF] border-[#2563EB]'
                              : isGuruMapel
                              ? 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1] hover:bg-[#F8FAFC]'
                              : 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1] hover:bg-[#F8FAFC]'
                          }`}
                        >
                          + {getSoalTipeShortLabel(t)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-bold text-slate-800">
                  Kisi-Kisi / Indikator Soal
                </label>
                <button
                  type="button"
                  onClick={() => setShowKisiHelper((v) => !v)}
                  className={`text-[11px] font-bold hover:underline ${
                    isGuruMapel ? 'text-[#0F766E]' : 'text-[#2563EB]'
                  }`}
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
                  <div
                    className={`p-3 rounded-xl border grid grid-cols-1 sm:grid-cols-2 gap-2 ${
                      isGuruMapel
                        ? 'bg-[#F4F7F6] border-[#D8E2DF]'
                        : 'bg-[#F8FAFC] border-[#CBD5E1]'
                    }`}
                  >
                    <input
                      type="text"
                      value={kisiParts.cp}
                      onChange={(e) => updatePart('cp', e.target.value)}
                      placeholder="CP / Elemen"
                      className={`px-2.5 py-1.5 text-xs border rounded-lg ${
                        isGuruMapel ? 'bg-[#FFFFFF] border-[#D8E2DF]' : 'bg-white border-[#CBD5E1]'
                      }`}
                    />
                    <input
                      type="text"
                      value={kisiParts.tp}
                      onChange={(e) => updatePart('tp', e.target.value)}
                      placeholder="Tujuan Pembelajaran"
                      className={`px-2.5 py-1.5 text-xs border rounded-lg ${
                        isGuruMapel ? 'bg-[#FFFFFF] border-[#D8E2DF]' : 'bg-white border-[#CBD5E1]'
                      }`}
                    />
                    <input
                      type="text"
                      value={kisiParts.indikator}
                      onChange={(e) => updatePart('indikator', e.target.value)}
                      placeholder="Indikator Soal"
                      className={`px-2.5 py-1.5 text-xs border rounded-lg ${
                        isGuruMapel ? 'bg-[#FFFFFF] border-[#D8E2DF]' : 'bg-white border-[#CBD5E1]'
                      }`}
                    />
                    <input
                      type="text"
                      value={kisiParts.level}
                      onChange={(e) => updatePart('level', e.target.value)}
                      placeholder="Level Kognitif (L1/L2/L3)"
                      className={`px-2.5 py-1.5 text-xs border rounded-lg ${
                        isGuruMapel ? 'bg-[#FFFFFF] border-[#D8E2DF]' : 'bg-white border-[#CBD5E1]'
                      }`}
                    />
                  </div>
                );
              })()}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">
                Teks Bacaan / Wacana (Opsional)
              </label>
              <WacanaRichEditor
                value={soalForm.Teks_Bacaan}
                editorResetKey={`${editingSoalId || 'new'}-${soalEditorSeq}`}
                onChange={(nextHtml) =>
                  setSoalForm((prev) => ({ ...prev, Teks_Bacaan: nextHtml }))
                }
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Wacana tampil rapi di atas pertanyaan saat ujian siswa agar aman saat soal diacak.
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">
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
              <label className="block text-xs font-bold text-slate-800">
                Gambar Pendukung Soal (Opsional)
              </label>
              <label
                className={`flex items-center justify-center gap-2 px-3 py-2 border border-dashed rounded-lg cursor-pointer text-xs font-semibold ${
                  isGuruMapel
                    ? 'border-[#0F766E]/50 bg-[#F4F7F6] hover:bg-[#ECFDF5] text-[#0F766E]'
                    : 'border-[#CBD5E1] bg-[#F8FAFC] hover:bg-[#EFF6FF] text-[#2563EB]'
                }`}
              >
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

            {(() => {
              const currentAtomic = normalizeAtomicSoalTipe(soalForm.Tipe_Soal);
              if (currentAtomic === 'PG') {
                return (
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
                      <label className="block text-xs font-bold text-slate-800 mb-1">
                        Kunci Jawaban (1 Opsi)
                      </label>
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
                );
              }

              if (currentAtomic === 'PGK') {
                return (
                  <div className="space-y-2.5 pt-2 border-t border-slate-100">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold text-slate-800">
                        Opsi PGK &amp; Kunci (Centang &gt;1 Jawaban Benar)
                      </label>
                      {pgkOptions.length < OPTION_LETTERS.length && (
                        <button
                          type="button"
                          onClick={() => setPgkOptions((prev) => [...prev, ''])}
                          className={`text-[11px] font-bold hover:underline ${
                            isGuruMapel ? 'text-[#0F766E]' : 'text-[#2563EB]'
                          }`}
                        >
                          + Tambah Opsi
                        </button>
                      )}
                    </div>
                    <div className="space-y-2">
                      {pgkOptions.map((val, idx) => {
                        const letter = OPTION_LETTERS[idx] || String.fromCharCode(65 + idx);
                        const checked = pgkKeys.includes(letter);
                        return (
                          <div key={letter} className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              title={`Tandai opsi ${letter} sebagai kunci benar`}
                              onChange={() =>
                                setPgkKeys((prev) =>
                                  prev.includes(letter)
                                    ? prev.filter((k) => k !== letter)
                                    : [...prev, letter].sort()
                                )
                              }
                              className="w-4 h-4 rounded border-[#CBD5E1] text-[#047857] focus:ring-[#0F766E] shrink-0"
                            />
                            <span
                              className={`w-7 h-7 rounded text-xs font-bold flex items-center justify-center shrink-0 ${
                                checked ? 'bg-[#047857] text-[#FFFFFF]' : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {letter}
                            </span>
                            <input
                              type="text"
                              value={val}
                              onChange={(e) =>
                                setPgkOptions((prev) =>
                                  prev.map((o, i) => (i === idx ? e.target.value : o))
                                )
                              }
                              placeholder={`Pilihan ${letter}`}
                              className="flex-1 px-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                            />
                            {pgkOptions.length > 2 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPgkOptions((prev) => prev.filter((_, i) => i !== idx));
                                  setPgkKeys((prev) => prev.filter((k) => k !== letter));
                                }}
                                aria-label={`Hapus opsi ${letter}`}
                                className="p-1.5 rounded text-slate-400 hover:text-[#B91C1C]"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    <p className="text-[11px] text-[#047857] font-semibold">
                      Kunci PGK terpilih: {pgkKeys.length > 0 ? pgkKeys.join(', ') : 'Belum dipilih'}
                    </p>
                  </div>
                );
              }

              if (currentAtomic === 'BS') {
                return (
                  <div className="space-y-2.5 pt-2 border-t border-slate-100">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold text-slate-800">
                        Daftar Pernyataan Benar / Salah
                      </label>
                      <button
                        type="button"
                        onClick={() => setBsRows((prev) => [...prev, { statement: '', key: 'B' }])}
                        className={`text-[11px] font-bold hover:underline ${
                          isGuruMapel ? 'text-[#0F766E]' : 'text-[#2563EB]'
                        }`}
                      >
                        + Tambah Pernyataan
                      </button>
                    </div>
                    <div className="space-y-2">
                      {bsRows.map((row, idx) => (
                        <div
                          key={idx}
                          className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
                        >
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-600 w-5">{idx + 1}.</span>
                            <input
                              type="text"
                              value={row.statement}
                              onChange={(e) =>
                                setBsRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, statement: e.target.value } : r
                                  )
                                )
                              }
                              placeholder={`Pernyataan ${idx + 1}...`}
                              className="flex-1 px-2.5 py-1.5 text-sm bg-white border border-slate-200 rounded-lg"
                            />
                            {bsRows.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setBsRows((prev) => prev.filter((_, i) => i !== idx))}
                                aria-label={`Hapus pernyataan ${idx + 1}`}
                                className="p-1 text-slate-400 hover:text-[#B91C1C]"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          <div className="flex items-center gap-2 pl-7 text-xs">
                            <span className="text-slate-600 font-semibold">Kunci:</span>
                            <button
                              type="button"
                              onClick={() =>
                                setBsRows((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, key: 'B' } : r))
                                )
                              }
                              className={`px-3 py-1 rounded-lg font-bold border ${
                                row.key === 'B'
                                  ? 'bg-[#047857] text-[#FFFFFF] border-[#047857]'
                                  : 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1]'
                              }`}
                            >
                              Benar
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setBsRows((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, key: 'S' } : r))
                                )
                              }
                              className={`px-3 py-1 rounded-lg font-bold border ${
                                row.key === 'S'
                                  ? 'bg-[#B91C1C] text-[#FFFFFF] border-[#B91C1C]'
                                  : 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1]'
                              }`}
                            >
                              Salah
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              }

              if (currentAtomic === 'Menjodohkan') {
                return (
                  <div className="space-y-3 pt-2 border-t border-slate-100">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold text-slate-800">
                            Kolom Kiri (Premis)
                          </label>
                          <button
                            type="button"
                            onClick={() => setMatchLeft((prev) => [...prev, ''])}
                            className={`text-[11px] font-bold hover:underline ${
                              isGuruMapel ? 'text-[#0F766E]' : 'text-[#2563EB]'
                            }`}
                          >
                            + Baris
                          </button>
                        </div>
                        {matchLeft.map((val, idx) => (
                          <div key={idx} className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-slate-600 w-4">{idx + 1}.</span>
                            <input
                              type="text"
                              value={val}
                              onChange={(e) =>
                                setMatchLeft((prev) =>
                                  prev.map((s, i) => (i === idx ? e.target.value : s))
                                )
                              }
                              placeholder={`Premis ${idx + 1}`}
                              className="flex-1 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                            />
                            {matchLeft.length > 2 && (
                              <button
                                type="button"
                                onClick={() => setMatchLeft((prev) => prev.filter((_, i) => i !== idx))}
                                className="p-1 text-slate-400 hover:text-[#B91C1C]"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold text-slate-800">
                            Kolom Kanan (Jawaban)
                          </label>
                          {matchRight.length < OPTION_LETTERS.length && (
                            <button
                              type="button"
                              onClick={() => setMatchRight((prev) => [...prev, ''])}
                              className={`text-[11px] font-bold hover:underline ${
                                isGuruMapel ? 'text-[#0F766E]' : 'text-[#2563EB]'
                              }`}
                            >
                              + Opsi
                            </button>
                          )}
                        </div>
                        {matchRight.map((val, idx) => {
                          const letter = OPTION_LETTERS[idx] || String.fromCharCode(65 + idx);
                          return (
                            <div key={letter} className="flex items-center gap-1.5">
                              <span
                                className={`text-xs font-bold w-4 ${
                                  isGuruMapel ? 'text-[#0F766E]' : 'text-[#2563EB]'
                                }`}
                              >
                                {letter}.
                              </span>
                              <input
                                type="text"
                                value={val}
                                onChange={(e) =>
                                  setMatchRight((prev) =>
                                    prev.map((s, i) => (i === idx ? e.target.value : s))
                                  )
                                }
                                placeholder={`Jawaban ${letter}`}
                                className="flex-1 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                              />
                              {matchRight.length > 2 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setMatchRight((prev) => prev.filter((_, i) => i !== idx))
                                  }
                                  className="p-1 text-slate-400 hover:text-[#B91C1C]"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div
                      className={`p-2.5 rounded-xl border space-y-1.5 ${
                        isGuruMapel
                          ? 'bg-[#F4F7F6] border-[#D8E2DF]'
                          : 'bg-[#F8FAFC] border-[#CBD5E1]'
                      }`}
                    >
                      <p
                        className={`text-xs font-bold ${
                          isGuruMapel ? 'text-[#0F172A]' : 'text-[#0F172A]'
                        }`}
                      >
                        Kunci Pasangan:
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {matchLeft.map((_, idx) => {
                          const leftNo = idx + 1;
                          return (
                            <label
                              key={leftNo}
                              className={`inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 border px-2 py-1 rounded-lg ${
                                isGuruMapel
                                  ? 'bg-[#FFFFFF] border-[#D8E2DF]'
                                  : 'bg-white border-[#CBD5E1]'
                              }`}
                            >
                              <span>{leftNo} →</span>
                              <select
                                value={matchKeys[leftNo] || OPTION_LETTERS[idx] || 'A'}
                                onChange={(e) =>
                                  setMatchKeys((prev) => ({
                                    ...prev,
                                    [leftNo]: e.target.value,
                                  }))
                                }
                                className={`font-mono font-bold bg-transparent focus:outline-none ${
                                  isGuruMapel ? 'text-[#0F766E]' : 'text-[#2563EB]'
                                }`}
                              >
                                {matchRight.map((__, rIdx) => {
                                  const l = OPTION_LETTERS[rIdx] || String.fromCharCode(65 + rIdx);
                                  return (
                                    <option key={l} value={l}>
                                      {l}
                                    </option>
                                  );
                                })}
                              </select>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              }

              if (currentAtomic === 'Jawaban Singkat') {
                return (
                  <div className="pt-2 border-t border-slate-100">
                    <label className="block text-xs font-bold text-slate-800 mb-1">
                      Kunci Jawaban Singkat (Pisahkan alternatif dengan &quot;|&quot;)
                    </label>
                    <input
                      type="text"
                      value={soalForm.Kunci_Jawaban}
                      onChange={(e) => setSoalForm({ ...soalForm, Kunci_Jawaban: e.target.value })}
                      placeholder="Contoh: Denpasar|Kota Denpasar"
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      Penilaian otomatis tidak sensitif huruf besar/kecil. Kosongkan jika ingin dikoreksi manual oleh guru.
                    </p>
                  </div>
                );
              }

              return (
                <div className="pt-2 border-t border-slate-100">
                  <label className="block text-xs font-bold text-slate-800 mb-1">
                    Rubrik / Kata Kunci Acuan Uraian (Koreksi Manual Guru)
                  </label>
                  <textarea
                    rows={3}
                    value={soalForm.Kunci_Jawaban}
                    onChange={(e) => setSoalForm({ ...soalForm, Kunci_Jawaban: e.target.value })}
                    placeholder="Tuliskan kata kunci atau pedoman penskoran per poin..."
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
              );
            })()}

            <button
              type="submit"
              disabled={saving}
              className={`btn-depth w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold text-[#FFFFFF] border border-transparent rounded-xl disabled:opacity-50 ${
                isGuruMapel
                  ? 'bg-[#0F766E] hover:bg-[#115E59]'
                  : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
              }`}
            >
              <Plus className="w-4 h-4" />
              <span>
                {saving
                  ? 'Menyimpan...'
                  : editingSoalId
                  ? 'Perbarui Butir Soal'
                  : 'Simpan Butir Soal'}
              </span>
            </button>
          </form>

          {/* List Bank Soal & Kontrol Paket Soal Aktif */}
          <div className="lg:col-span-7 space-y-5">
            {/* Kontrol Paket Soal Aktif */}
            <div className="surface-card rounded-2xl p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Kontrol Paket Soal Aktif ({getMapelLabel(selectedMapel)} · {filterSemesterSoal})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Hanya paket berstatus <strong>Aktif Diujikan</strong> yang tampil di halaman Evaluasi siswa.
                  </p>
                </div>
                {filterPaketKey !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setFilterPaketKey('ALL')}
                    className={`text-xs font-bold hover:underline ${
                      isGuruMapel ? 'text-[#0F766E]' : 'text-[#2563EB]'
                    }`}
                  >
                    Tampilkan Semua Paket
                  </button>
                )}
              </div>

              {paketSummaryList.length === 0 ? (
                <p className="text-xs text-slate-500 py-2">
                  Belum ada paket soal pada {getMapelLabel(selectedMapel)} ({filterSemesterSoal}).
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {paketSummaryList.map((group) => {
                    const isActive = group.activeCount > 0;
                    const isSelectedFilter = filterPaketKey === group.key;
                    const isBusy = togglingPaketKey === group.key;
                    const isDeleting = deletingPaketKey === group.key;
                    const durasiKey = makePaketDurationKey(
                      selectedMapel,
                      filterSemesterSoal,
                      group.jenisTes,
                      group.paketSoal
                    );
                    const savedDurasi = getDurasiPaketMenit(
                      pengaturan,
                      selectedMapel,
                      filterSemesterSoal,
                      group.jenisTes,
                      group.paketSoal,
                      group.items
                    );
                    const draftVal =
                      durasiDrafts[durasiKey] !== undefined
                        ? durasiDrafts[durasiKey]
                        : savedDurasi > 0
                        ? String(savedDurasi)
                        : '';
                    const isSavingDurasi = savingDurasiKey === durasiKey;
                    return (
                      <div
                        key={group.key}
                        className={`rounded-xl border p-3 flex flex-col gap-2.5 ui-smooth ${
                          isSelectedFilter
                            ? isGuruMapel
                              ? 'border-[#0F766E] bg-[#ECFDF5]/60'
                              : 'border-[#2563EB] bg-[#EFF6FF]/60'
                            : isActive
                            ? 'border-[#A7F3D0] bg-[#ECFDF5]/40'
                            : isGuruMapel
                            ? 'border-[#D8E2DF] bg-[#FFFFFF]'
                            : 'border-[#CBD5E1] bg-[#FFFFFF]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              setFilterPaketKey((prev) => (prev === group.key ? 'ALL' : group.key))
                            }
                            className="text-left min-w-0 flex-1"
                            title="Klik untuk menyaring daftar butir soal paket ini"
                          >
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                                  isGuruMapel
                                    ? 'bg-[#FFFFFF] border-[#CBD5E1] text-[#334155]'
                                    : 'bg-[#FFFFFF] border-[#CBD5E1] text-[#334155]'
                                }`}
                              >
                                {group.jenisTes}
                              </span>
                              <span className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                                {group.paketSoal}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${
                                  isGuruMapel
                                    ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
                                    : 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1E3A8A]'
                                }`}
                              >
                                {detectPackageModeLabel(group.items)}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 mt-1.5">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                                  isActive
                                    ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                                    : 'bg-slate-100 text-slate-600 border-[#CBD5E1]'
                                }`}
                              >
                                {isActive ? (
                                  <CheckCircle2 className="w-3 h-3" />
                                ) : (
                                  <PauseCircle className="w-3 h-3" />
                                )}
                                <span>{isActive ? 'Aktif Diujikan' : 'Nonaktif'}</span>
                              </span>
                              <span className="text-[11px] text-slate-500 tabular-nums">
                                {group.activeCount}/{group.items.length} soal aktif
                              </span>
                            </div>
                          </button>

                          <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={isBusy || isDeleting || saving}
                              onClick={() => handleTogglePaketStatus(group)}
                              className={`btn-depth px-3 py-1.5 rounded-xl text-xs font-bold border shrink-0 disabled:opacity-50 ${
                                isActive
                                  ? 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1] hover:bg-[#FEF2F2] hover:text-[#B91C1C] hover:border-[#FECACA]'
                                  : isGuruMapel
                                  ? 'bg-[#0F766E] text-[#FFFFFF] border-transparent hover:bg-[#115E59]'
                                  : 'bg-[#2563EB] text-[#FFFFFF] border-transparent hover:bg-[#1D4ED8]'
                              }`}
                            >
                              {isBusy
                                ? 'Menyimpan...'
                                : isActive
                                ? 'Nonaktifkan'
                                : 'Aktifkan'}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy || isDeleting || saving}
                              onClick={() => setConfirmDeletePaket(group)}
                              className="btn-depth inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] hover:bg-[#FEE2E2] shrink-0 disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>{isDeleting ? 'Menghapus...' : 'Hapus Paket'}</span>
                            </button>
                          </div>
                        </div>

                        <div className="pt-2 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-2">
                          <label
                            htmlFor={`durasi-${durasiKey}`}
                            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700"
                          >
                            <Clock
                              className={`w-3.5 h-3.5 shrink-0 ${
                                isGuruMapel ? 'text-[#0F766E]' : 'text-[#2563EB]'
                              }`}
                            />
                            <span>Durasi (menit):</span>
                          </label>
                          <div className="flex items-center gap-1.5">
                            <input
                              id={`durasi-${durasiKey}`}
                              type="number"
                              min={0}
                              max={240}
                              value={draftVal}
                              onChange={(e) =>
                                setDurasiDrafts((prev) => ({
                                  ...prev,
                                  [durasiKey]: e.target.value,
                                }))
                              }
                              placeholder="Bebas"
                              title="Isi 0 atau kosongkan untuk tanpa batas waktu"
                              className={`w-20 px-2 py-1 text-xs font-mono font-bold tabular-nums border rounded-lg text-slate-900 focus:outline-none ${
                                isGuruMapel
                                  ? 'bg-[#FFFFFF] border-[#D8E2DF] focus:border-[#0F766E]'
                                  : 'bg-[#FFFFFF] border-[#CBD5E1] focus:border-[#2563EB]'
                              }`}
                            />
                            <button
                              type="button"
                              disabled={isSavingDurasi || saving}
                              onClick={() =>
                                handleSavePaketDurasi(durasiKey, group.jenisTes, group.paketSoal, draftVal)
                              }
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border disabled:opacity-50 ${
                                isGuruMapel
                                  ? 'text-[#0F172A] bg-[#FFFFFF] border-[#CBD5E1] hover:bg-[#F8FAFC]'
                                  : 'text-[#0F172A] bg-[#FFFFFF] border-[#CBD5E1] hover:bg-[#F8FAFC]'
                              }`}
                            >
                              {isSavingDurasi ? '...' : 'Simpan'}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Daftar Butir Soal */}
            <div className="surface-card rounded-2xl p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h2 className="text-base font-bold text-slate-900">
                  Bank Soal &amp; Kisi-Kisi {getMapelLabel(selectedMapel)} · {filterSemesterSoal} ({displayedSoal.length})
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filter jenis tes"
                    value={filterJenisTes}
                    onChange={(e) => setFilterJenisTes(e.target.value)}
                    className="px-2.5 py-1.5 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl text-slate-800"
                  >
                    <option value="ALL">Semua Jenis</option>
                    <option value="UH">UH</option>
                    <option value="STS">STS</option>
                    <option value="SAS">SAS</option>
                    <option value="SAT">SAT</option>
                  </select>
                  <select
                    aria-label="Filter status soal"
                    value={filterStatusSoal}
                    onChange={(e) => setFilterStatusSoal(e.target.value as 'ALL' | 'Aktif' | 'Nonaktif')}
                    className="px-2.5 py-1.5 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl text-slate-800"
                  >
                    <option value="ALL">Semua Status</option>
                    <option value="Aktif">Aktif</option>
                    <option value="Nonaktif">Nonaktif</option>
                  </select>
                  <select
                    aria-label="Filter tipe soal"
                    value={filterTipeSoal}
                    onChange={(e) => setFilterTipeSoal(e.target.value as 'ALL' | SoalTipeDropdownValue)}
                    className="px-2.5 py-1.5 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl text-slate-800"
                  >
                    <option value="ALL">Semua Tipe Soal</option>
                    {SOAL_TIPE_DROPDOWN_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setShowExportSoalModal(true)}
                    className="btn-depth inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold border rounded-xl text-[#0F172A] bg-[#FFFFFF] border-[#CBD5E1] hover:bg-[#F8FAFC]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Unduh Soal &amp; Kunci</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowBulkImportModal(true)}
                    className="btn-depth inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold border rounded-xl text-[#0F172A] bg-[#FFFFFF] border-[#CBD5E1] hover:bg-[#F8FAFC]"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Impor Soal (.DOCX / JSON / CSV)</span>
                  </button>
                </div>
              </div>

              {displayedSoal.length === 0 ? (
                <div className="py-10 text-center">
                  <FileQuestion className="w-9 h-9 text-slate-300 mx-auto mb-2" />
                  <p className="text-sm text-slate-600">
                    Belum ada soal untuk {getMapelLabel(selectedMapel)} pada {filterSemesterSoal}.
                  </p>
                </div>
              ) : (
                <div className="max-h-[580px] overflow-y-auto pr-1.5 divide-y divide-slate-100">
                  {displayedSoal.map((item, idx) => {
                    const soalAktif = isSoalStatusAktif(item.Status);
                    const isItemToggling = togglingSoalId === item.ID_Soal;
                    const hasWacana = !isWacanaEmpty(resolveSoalTeksBacaan(item));
                    return (
                      <div key={`${item.ID_Soal}-${idx}`} className="py-3 flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                            <span
                              className={`font-bold tabular-nums ${
                                isGuruMapel ? 'text-[#0F766E]' : 'text-[#2563EB]'
                              }`}
                            >
                              #{idx + 1}
                            </span>
                            <span>·</span>
                            <span className="font-mono">{item.ID_Soal}</span>
                            <span>·</span>
                            <span>{item.Jenis_Tes}</span>
                            <span>·</span>
                            <span>{item.Paket_Soal}</span>
                            {item.Bab_Topik && (
                              <>
                                <span>·</span>
                                <span>{item.Bab_Topik}</span>
                              </>
                            )}
                            <span>·</span>
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-bold text-slate-700">
                              {getSoalTipeShortLabel(item.Tipe_Soal)}
                            </span>
                            {hasWacana && (
                              <span
                                className={`px-1.5 py-0.5 rounded border font-semibold ${
                                  isGuruMapel
                                    ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                                    : 'bg-[#EFF6FF] text-[#1E3A8A] border-[#BFDBFE]'
                                }`}
                              >
                                Wacana
                              </span>
                            )}
                            <button
                              type="button"
                              disabled={isItemToggling || saving}
                              onClick={() => handleToggleSingleSoalStatus(item)}
                              title="Klik untuk mengubah status Aktif / Nonaktif butir soal ini"
                              className={`ml-0.5 px-2 py-0.5 rounded-full text-[11px] font-bold border ui-smooth disabled:opacity-50 ${
                                soalAktif
                                  ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0] hover:bg-[#D1FAE5]'
                                  : 'bg-slate-100 text-slate-600 border-[#CBD5E1] hover:bg-slate-200'
                              }`}
                            >
                              {isItemToggling ? '...' : soalAktif ? 'Aktif Diujikan' : 'Nonaktif'}
                            </button>
                          </div>
                          <p className="text-xs sm:text-sm font-medium text-slate-900 line-clamp-2">
                            {item.Pertanyaan}
                          </p>
                          {item.Gambar_URL && (
                            <div className="pt-0.5">
                              <DriveImage
                                src={item.Gambar_URL}
                                alt={`Gambar ${item.ID_Soal}`}
                                className="max-h-20 rounded-lg border border-slate-200 object-contain"
                              />
                            </div>
                          )}
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                            <span>
                              Kunci:{' '}
                              <span className="font-mono font-semibold text-slate-700">
                                {formatReadableStudentAnswer(item.Tipe_Soal, item.Kunci_Jawaban)}
                              </span>
                            </span>
                            <span>Bobot: {item.Bobot || 1}</span>
                            {item.Kisi_Kisi && (
                              <span
                                className={`truncate max-w-xs ${
                                  isGuruMapel ? 'text-[#0F766E]' : 'text-[#2563EB]'
                                }`}
                                title={item.Kisi_Kisi}
                              >
                                Kisi-kisi: {item.Kisi_Kisi}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setSoalImageFile(null);
                              setEditingSoalId(item.ID_Soal);
                              setActivePackageMode('');
                              setSoalEditorSeq((n) => n + 1);
                              const normalizedTipe = normalizeAtomicSoalTipe(item.Tipe_Soal);
                              if (normalizedTipe === 'PGK') {
                                const decoded = decodePgkOptions(item);
                                setPgkOptions(
                                  decoded.length >= 2
                                    ? decoded.map((d) => d.text)
                                    : [item.Opsi_A || '', item.Opsi_B || '', item.Opsi_C || '', item.Opsi_D || '']
                                );
                                const kn = normalizePgkKey(item.Kunci_Jawaban);
                                setPgkKeys(kn ? kn.split(',') : []);
                              } else if (normalizedTipe === 'BS') {
                                const stmts = decodeBsStatements(item);
                                const kList = normalizeBsKey(item.Kunci_Jawaban, stmts.length).split(',');
                                setBsRows(
                                  stmts.length > 0
                                    ? stmts.map((st, sIdx) => ({
                                        statement: st,
                                        key: kList[sIdx] === 'S' ? 'S' : 'B',
                                      }))
                                    : [{ statement: '', key: 'B' }]
                                );
                              } else if (normalizedTipe === 'Menjodohkan') {
                                const md = decodeMatchingData(item);
                                setMatchLeft(md.left.length >= 2 ? md.left : ['', '']);
                                setMatchRight(
                                  md.right.length >= 2 ? md.right.map((r) => r.text) : ['', '']
                                );
                                const parsedPairs = parseMatchingPairs(item.Kunci_Jawaban);
                                const nextMap: Record<number, string> = {};
                                parsedPairs.forEach((v, k) => {
                                  nextMap[k] = v;
                                });
                                setMatchKeys(nextMap);
                              }
                              const existingDurasi = getDurasiPaketMenit(
                                pengaturan,
                                item.Mapel || selectedMapel,
                                item.Semester,
                                normalizeJenisTes(item.Jenis_Tes),
                                normalizePaketSoal(item.Paket_Soal)
                              );
                              setSoalForm({
                                ID_Soal: item.ID_Soal,
                                Semester: item.Semester,
                                Jenis_Tes: normalizeJenisTes(item.Jenis_Tes),
                                Paket_Soal: normalizePaketSoal(item.Paket_Soal),
                                Bab_Topik: item.Bab_Topik || '',
                                Status: isSoalStatusAktif(item.Status) ? 'Aktif' : 'Nonaktif',
                                Tipe_Soal: normalizedTipe,
                                Teks_Bacaan: resolveSoalTeksBacaan(item),
                                Pertanyaan: item.Pertanyaan,
                                Gambar_URL: item.Gambar_URL || '',
                                Opsi_A: item.Opsi_A || '',
                                Opsi_B: item.Opsi_B || '',
                                Opsi_C: item.Opsi_C || '',
                                Opsi_D: item.Opsi_D || '',
                                Kunci_Jawaban:
                                  item.Kunci_Jawaban || (normalizedTipe === 'PG' ? 'A' : ''),
                                Kisi_Kisi: item.Kisi_Kisi || '',
                                Bobot: Number(item.Bobot || 1),
                                Durasi_Paket: existingDurasi > 0 ? String(existingDurasi) : '',
                              });
                              window.setTimeout(() => {
                                soalFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                              }, 40);
                            }}
                            title="Edit soal"
                            className="p-2 rounded-lg text-slate-600 hover:text-[#2563EB] hover:bg-[#EFF6FF]"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSoal(item)}
                            disabled={saving}
                            title="Hapus soal"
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
        </div>
      )}

      <GuruBulkImportSoalModal
        isOpen={showBulkImportModal}
        onClose={() => setShowBulkImportModal(false)}
        existingSoal={soal}
        daftarMapel={mapelOptions}
        activeMapel={selectedMapel}
        activeSemester={filterSemesterSoal}
        pengaturan={pengaturan}
        onPengaturanChange={onPengaturanChange}
        onSoalChange={onSoalChange}
        onImportComplete={async (importedItems) => {
          if (importedItems.length > 0) {
            const matchesCurrent = importedItems.some(
              (s) =>
                normalizeMapelCode(s.Mapel) === normalizeMapelCode(selectedMapel) &&
                normalizeSemester(s.Semester) === filterSemesterSoal
            );
            if (!matchesCurrent) {
              const first = importedItems[0];
              setSelectedMapel(normalizeMapelCode(first.Mapel));
              const sem = normalizeSemester(first.Semester);
              if (sem === 'Semester 1' || sem === 'Semester 2') {
                setFilterSemesterSoal(sem);
              }
              setFilterPaketKey('ALL');
            }
          }
          await onRefreshData();
        }}
        onNotify={onNotify}
      />

      {showExportSoalModal && (
        <GuruExportSoalModal
          soal={soal}
          allowedMapel={mapelOptions}
          isGuruMapel={isGuruMapel}
          pengaturan={pengaturan}
          initialMapel={selectedMapel}
          initialSemester={filterSemesterSoal}
          initialJenisTes={
            filterPaketKey !== 'ALL'
              ? filterPaketKey.split('::')[0] || filterJenisTes
              : filterJenisTes
          }
          initialPaketSoal={
            filterPaketKey !== 'ALL' ? filterPaketKey.split('::')[1] || 'ALL' : 'ALL'
          }
          initialStatus={filterStatusSoal}
          initialTipe={filterTipeSoal}
          onClose={() => setShowExportSoalModal(false)}
          onNotify={onNotify}
        />
      )}
      {confirmDeletePaket && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-delete-paket-title"
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => {
            if (!deletingPaketKey) setConfirmDeletePaket(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-enter bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-5 sm:p-6 space-y-4"
          >
            <div className="space-y-1.5">
              <h3
                id="confirm-delete-paket-title"
                className="text-base font-bold text-slate-900"
              >
                Hapus Paket Soal?
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                Seluruh butir soal pada paket berikut akan dihapus permanen dari Bank Soal:
              </p>
            </div>
            <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3.5 text-xs text-slate-800 space-y-1">
              <p>
                <span className="font-semibold">Mapel:</span>{' '}
                {getMapelLabel(confirmDeletePaket.items[0]?.Mapel || selectedMapel)}
              </p>
              <p>
                <span className="font-semibold">Semester:</span>{' '}
                {normalizeSemester(confirmDeletePaket.items[0]?.Semester || filterSemesterSoal)}
              </p>
              <p>
                <span className="font-semibold">Jenis Tes:</span> {confirmDeletePaket.jenisTes}
              </p>
              <p>
                <span className="font-semibold">Paket Soal:</span> {confirmDeletePaket.paketSoal}
              </p>
              <p>
                <span className="font-semibold">Jumlah Soal:</span>{' '}
                <strong>{confirmDeletePaket.items.length} soal</strong>
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deletingPaketKey !== null}
                onClick={() => setConfirmDeletePaket(null)}
                className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingPaketKey !== null}
                onClick={() => void handleDeletePaketSoal(confirmDeletePaket)}
                className="btn-depth inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-white bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                <span>{deletingPaketKey ? 'Menghapus...' : 'Ya, Hapus Paket'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
