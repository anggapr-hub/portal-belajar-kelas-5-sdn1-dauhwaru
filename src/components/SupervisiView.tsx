import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  FileText,
  KeyRound,
  Loader2,
  MessageSquare,
  PenTool,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { GAS_WEBAPP_URL } from '../constants';
import { getSupervisiKeyFromLocation } from '../services/deepLink';
import { formatWaktuIndo, gasGet, gasPost, toDriveFileOpenUrl } from '../services/gasApi';
import { PengaturanData } from '../types';
import { PortalAbsensiKaldikTab, PortalScope, SiswaRow } from './PortalAbsensiKaldikTab';

interface SupervisiDocItem {
  id: string;
  judul: string;
  kategori: string;
  tahunPelajaran: string;
  semester: string;
  mapel?: string;
  scope?: string;
  waktu: string;
  url: string;
  keterangan: string;
  catatanSupervisi: string;
  penulisCatatan: string;
  waktuCatatan: string;
}

interface EvaluasiSupervisiData {
  catatanUmum: string;
  tandaTangan: string;
  namaKepalaSekolah: string;
  waktuSimpan: string;
}

interface SupervisiResponse {
  sekolah?: string;
  kelas?: string;
  namaGuru?: string;
  nipGuru?: string;
  scope?: string;
  mapel?: string;
  items?: Array<Record<string, unknown>>;
  evaluasiSupervisi?: Record<string, unknown> | null;
}

interface SupervisiViewProps {
  pengaturan: PengaturanData;
  siswa?: Array<Record<string, unknown>>;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', title: string, description?: string) => void;
}

const SUPERVISI_CATEGORIES = [
  'Semua',
  'Modul Ajar',
  'ATP / Prota / Promes',
  'Jurnal Mengajar',
  'Daftar Nilai',
  'Kisi-Kisi Soal',
  'Lainnya',
] as const;

function asText(val: unknown): string {
  return String(val ?? '').trim();
}

function normalizeSupervisiDoc(raw: Record<string, unknown>, idx: number): SupervisiDocItem {
  const id =
    asText(raw.id) ||
    asText(raw.ID_Admin) ||
    asText(raw.docId) ||
    asText(raw.idDokumen) ||
    `DOC-${idx + 1}`;
  const judul =
    asText(raw.judul) ||
    asText(raw.Judul_Dokumen) ||
    asText(raw.Judul) ||
    asText(raw.nama) ||
    'Dokumen Administrasi';
  const kategori = asText(raw.kategori) || asText(raw.Kategori) || 'Lainnya';
  const tahunPelajaran = asText(raw.tahunPelajaran) || asText(raw.Tahun_Pelajaran);
  const semester = asText(raw.semester) || asText(raw.Semester);
  const mapel = asText(raw.mapel) || asText(raw.Mapel) || asText(raw.mata_pelajaran);
  const scope = asText(raw.scope) || asText(raw.Scope);
  const waktu = asText(raw.waktu) || asText(raw.Waktu) || asText(raw.tanggal);
  const url =
    asText(raw.url) ||
    asText(raw.Link_Drive) ||
    asText(raw.File_URL) ||
    asText(raw.linkDrive);
  const keterangan = asText(raw.keterangan) || asText(raw.Keterangan) || asText(raw.Catatan);
  const catatanSupervisi =
    asText(raw.catatanSupervisi) ||
    asText(raw.Catatan_Supervisi) ||
    asText(raw.catatanKepalaSekolah) ||
    asText(raw.catatan_supervisi);
  const penulisCatatan =
    asText(raw.penulisCatatan) ||
    asText(raw.penulisSupervisi) ||
    asText(raw.Penulis_Supervisi) ||
    asText(raw.penulis);
  const waktuCatatan =
    asText(raw.waktuCatatan) ||
    asText(raw.waktuCatatanSupervisi) ||
    asText(raw.Waktu_Supervisi) ||
    asText(raw.updatedAt);

  return {
    id,
    judul,
    kategori,
    tahunPelajaran,
    semester,
    mapel,
    scope,
    waktu,
    url,
    keterangan,
    catatanSupervisi,
    penulisCatatan,
    waktuCatatan,
  };
}

function matchCategory(docKategori: string, filter: string): boolean {
  if (filter === 'Semua') return true;
  const k = docKategori.trim().toLowerCase();
  if (filter === 'Lainnya') {
    const known = SUPERVISI_CATEGORIES.slice(1, -1).map((c) => c.toLowerCase());
    return !known.some((label) => k === label || k.includes(label.split(' ')[0]));
  }
  const f = filter.toLowerCase();
  if (k === f) return true;
  if (f === 'atp / prota / promes') {
    return k.includes('atp') || k.includes('prota') || k.includes('promes');
  }
  if (f === 'kisi-kisi soal') {
    return k.includes('kisi') || k.includes('soal');
  }
  return k.includes(f);
}

const AGAMA_DOC_RE =
  /(?:^|[\s_.,\-/()])(agama|pendidikan agama|pabp|pais|pak|pah|pab|hindu|islam|kristen|katolik|buddha|khonghucu)(?:$|[\s_.,\-/()])/i;
const BALI_DOC_RE =
  /(?:^|[\s_.,\-/()])(bahasa bali|basa bali|basa_bali|b_bali|b\.bali|bali)(?:$|[\s_.,\-/()])/i;

function matchDocToScope(doc: SupervisiDocItem, activeScope: string): boolean {
  const s = activeScope.trim().toUpperCase();
  if (s !== 'MAPEL_AGAMA' && s !== 'MAPEL_BALI') return true;

  const docScope = (doc.scope || '').trim().toUpperCase();
  if (docScope === 'KELAS_5' || docScope === 'KELAS 5') return false;
  if (docScope === 'MAPEL_AGAMA' || docScope === 'MAPEL_BALI') {
    return docScope === s;
  }

  const docMapel = (doc.mapel || '').trim();
  const target = docMapel || `${doc.judul} ${doc.kategori} ${doc.keterangan}`;
  return s === 'MAPEL_AGAMA' ? AGAMA_DOC_RE.test(target) : BALI_DOC_RE.test(target);
}

export const SupervisiView: React.FC<SupervisiViewProps> = ({ pengaturan, siswa = [], onNotify }) => {
  const [activeKey, setActiveKey] = useState<string>(() => getSupervisiKeyFromLocation());
  const [keyInput, setKeyInput] = useState<string>(() => getSupervisiKeyFromLocation());
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [verified, setVerified] = useState(false);

  const [sekolah, setSekolah] = useState('SD Negeri 1 Dauh Waru');
  const [kelas, setKelas] = useState('Kelas 5');
  const [namaGuru, setNamaGuru] = useState(String(pengaturan.NAMA_GURU || '').trim());
  const [nipGuru, setNipGuru] = useState(String(pengaturan.NIP_GURU || '').trim());
  const [scope, setScope] = useState('');
  const [mapel, setMapel] = useState('');
  const [items, setItems] = useState<SupervisiDocItem[]>([]);

  const [filterKategori, setFilterKategori] = useState<string>('Semua');
  const [filterTahun, setFilterTahun] = useState<string>('Semua');
  const [filterSemester, setFilterSemester] = useState<string>('Semua');
  const [filterStatusCatatan, setFilterStatusCatatan] = useState<string>('Semua');
  const [filterMapel, setFilterMapel] = useState<string>('Semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [supervisiTab, setSupervisiTab] = useState<'dokumen' | 'absensi'>('dokumen');

  const activePortalScope = useMemo<PortalScope>(() => {
    const s = scope.trim().toUpperCase();
    const k = activeKey.trim().toUpperCase();
    const agamaKey = String(
      pengaturan.KODE_SUPERVISI_AGAMA ?? pengaturan.kode_supervisi_agama ?? ''
    )
      .trim()
      .toUpperCase();
    const baliKey = String(
      pengaturan.KODE_SUPERVISI_BALI ?? pengaturan.kode_supervisi_bali ?? ''
    )
      .trim()
      .toUpperCase();
    if (s === 'MAPEL_AGAMA' || k === 'KSAGAMA2026' || (agamaKey && k === agamaKey)) {
      return 'MAPEL_AGAMA';
    }
    if (s === 'MAPEL_BALI' || k === 'KSBALI2026' || (baliKey && k === baliKey)) {
      return 'MAPEL_BALI';
    }
    return 'KELAS_5';
  }, [scope, activeKey, pengaturan]);

  const normalizedSiswaRows = useMemo<SiswaRow[]>(
    () =>
      (siswa || [])
        .map((s, idx) => ({
          No_Absen: (s.No_Absen ?? s.no_absen ?? s.noAbsen ?? idx + 1) as string | number,
          Nama_Siswa: String(s.Nama_Siswa ?? s.nama_siswa ?? s.Nama ?? ''),
          NISN: s.NISN || s.nisn ? String(s.NISN ?? s.nisn) : undefined,
        }))
        .filter((s) => s.Nama_Siswa.trim()),
    [siswa]
  );

  const scopedAbsensiPengaturan = useMemo<Record<string, unknown>>(() => {
    const waliNama = asText(pengaturan.NAMA_GURU);
    const waliNip = asText(pengaturan.NIP_GURU);
    if (activePortalScope === 'MAPEL_AGAMA') {
      const safeNama = namaGuru && namaGuru !== waliNama ? namaGuru : '';
      const safeNip = nipGuru && nipGuru !== waliNip ? nipGuru : '';
      return {
        NAMA_KEPSEK: pengaturan.NAMA_KEPSEK,
        NIP_KEPSEK: pengaturan.NIP_KEPSEK,
        NAMA_GURU_AGAMA: pengaturan.NAMA_GURU_AGAMA || safeNama,
        NIPPPK_GURU_AGAMA:
          pengaturan.NIPPPK_GURU_AGAMA || pengaturan.NIP_GURU_AGAMA || safeNip,
      };
    }
    if (activePortalScope === 'MAPEL_BALI') {
      const safeNama = namaGuru && namaGuru !== waliNama ? namaGuru : '';
      const safeNip = nipGuru && nipGuru !== waliNip ? nipGuru : '';
      return {
        NAMA_KEPSEK: pengaturan.NAMA_KEPSEK,
        NIP_KEPSEK: pengaturan.NIP_KEPSEK,
        NAMA_GURU_BALI: pengaturan.NAMA_GURU_BALI || safeNama,
        NIPPPK_GURU_BALI:
          pengaturan.NIPPPK_GURU_BALI || pengaturan.NIP_GURU_BALI || safeNip,
      };
    }
    return {
      NAMA_KEPSEK: pengaturan.NAMA_KEPSEK,
      NIP_KEPSEK: pengaturan.NIP_KEPSEK,
      NAMA_GURU: namaGuru || pengaturan.NAMA_GURU,
      NIP_GURU: nipGuru || pengaturan.NIP_GURU,
    };
  }, [activePortalScope, pengaturan, namaGuru, nipGuru]);

  // Per-document note modal state
  const [noteDoc, setNoteDoc] = useState<SupervisiDocItem | null>(null);
  const [noteText, setNoteText] = useState('');
  const [notePenulis, setNotePenulis] = useState(String(pengaturan.NAMA_KEPSEK || '').trim());
  const [savingNote, setSavingNote] = useState(false);
  const [deletingNote, setDeletingNote] = useState(false);
  const [confirmDeleteNote, setConfirmDeleteNote] = useState(false);

  // Evaluasi supervisi state
  const [catatanEvaluasi, setCatatanEvaluasi] = useState('');
  const [savedCatatanEvaluasi, setSavedCatatanEvaluasi] = useState('');
  const [namaKepsek, setNamaKepsek] = useState(String(pengaturan.NAMA_KEPSEK || '').trim());
  const [tandaTangan, setTandaTangan] = useState('');
  const [savedTandaTangan, setSavedTandaTangan] = useState('');
  const [waktuSimpanEvaluasi, setWaktuSimpanEvaluasi] = useState('');
  const [savingEvaluasi, setSavingEvaluasi] = useState(false);
  const [deletingEvaluasi, setDeletingEvaluasi] = useState(false);
  const [confirmDeleteEvaluasi, setConfirmDeleteEvaluasi] = useState(false);
  const [showSignPad, setShowSignPad] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  const fetchSupervisiData = useCallback(async (kode: string) => {
    const cleanKey = kode.trim();
    if (!cleanKey) {
      setVerified(false);
      setScope('');
      setMapel('');
      setItems([]);
      setLoadError('');
      return;
    }

    setLoading(true);
    setLoadError('');
    try {
      const data = await gasGet<SupervisiResponse>('getAdministrasiPublik', { key: cleanKey });
      const rawItems = Array.isArray(data?.items) ? data.items : [];
      const normalized = rawItems.map((it, idx) =>
        normalizeSupervisiDoc((it || {}) as Record<string, unknown>, idx)
      );

      const nextScope = asText(data?.scope);
      const nextMapel = asText(data?.mapel);
      const scopedItems = normalized.filter((doc) => matchDocToScope(doc, nextScope));

      setSekolah(asText(data?.sekolah) || 'SD Negeri 1 Dauh Waru');
      setKelas(asText(data?.kelas) || 'Kelas 5');
      setNamaGuru(asText(data?.namaGuru) || asText(pengaturan.NAMA_GURU));
      setNipGuru(asText(data?.nipGuru) || asText(pengaturan.NIP_GURU));
      setScope(nextScope);
      setMapel(nextMapel);
      setItems(scopedItems);

      const ev = (data?.evaluasiSupervisi || null) as Record<string, unknown> | null;
      if (ev) {
        const savedKepsek =
          asText(ev.namaKepalaSekolah) ||
          asText(ev.Nama_Kepala_Sekolah) ||
          asText(pengaturan.NAMA_KEPSEK);
        const savedSign = asText(ev.tandaTangan) || asText(ev.Tanda_Tangan);
        const savedCatatan =
          asText(ev.catatanUmum) || asText(ev.catatan) || asText(ev.Catatan);
        setCatatanEvaluasi(savedCatatan);
        setSavedCatatanEvaluasi(savedCatatan);
        setTandaTangan(savedSign);
        setSavedTandaTangan(savedSign);
        setNamaKepsek(savedKepsek);
        setNotePenulis((prev) => prev || savedKepsek);
        setWaktuSimpanEvaluasi(
          asText(ev.waktuSimpan) || asText(ev.waktu) || asText(ev.updatedAt)
        );
      } else {
        const fallbackKepsek = asText(pengaturan.NAMA_KEPSEK);
        setCatatanEvaluasi('');
        setSavedCatatanEvaluasi('');
        setTandaTangan('');
        setSavedTandaTangan('');
        setWaktuSimpanEvaluasi('');
        setNamaKepsek((prev) => prev || fallbackKepsek);
        setNotePenulis((prev) => prev || fallbackKepsek);
      }
      setConfirmDeleteEvaluasi(false);

      setVerified(true);
      setActiveKey(cleanKey);

      if (typeof window !== 'undefined' && window.history) {
        try {
          const url = new URL(window.location.href);
          url.searchParams.set('menu', 'supervisi');
          url.searchParams.set('key', cleanKey);
          window.history.replaceState({ view: 'supervisi' }, '', `${url.pathname}${url.search}`);
        } catch {
          // Ignore sandbox history restriction
        }
      }
    } catch (err) {
      setVerified(false);
      setScope('');
      setMapel('');
      setFilterMapel('Semua');
      setItems([]);
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Kode Supervisi tidak valid atau gagal memuat data dari server.'
      );
    } finally {
      setLoading(false);
    }
  }, [pengaturan.NAMA_GURU, pengaturan.NIP_GURU, pengaturan.NAMA_KEPSEK]);

  useEffect(() => {
    const initialKey = getSupervisiKeyFromLocation();
    if (initialKey) {
      void fetchSupervisiData(initialKey);
    }
  }, [fetchSupervisiData]);

  const availableYears = useMemo(() => {
    const set = new Set<string>();
    items.forEach((doc) => {
      const y = doc.tahunPelajaran.trim();
      if (y) set.add(y);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a, 'id', { numeric: true }));
  }, [items]);

  const availableMapels = useMemo(() => {
    const set = new Set<string>();
    items.forEach((doc) => {
      const m = (doc.mapel || '').trim();
      if (m) set.add(m);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((doc) => {
      if (!matchCategory(doc.kategori, filterKategori)) return false;
      if (filterTahun !== 'Semua' && doc.tahunPelajaran.trim() !== filterTahun) return false;
      if (filterSemester !== 'Semua') {
        const docSem = doc.semester.trim().toLowerCase();
        if (filterSemester === 'Semester 1' && !docSem.includes('1') && !docSem.includes('ganjil')) {
          return false;
        }
        if (filterSemester === 'Semester 2' && !docSem.includes('2') && !docSem.includes('genap')) {
          return false;
        }
      }
      if (filterMapel !== 'Semua' && (doc.mapel || '').trim() !== filterMapel) return false;
      if (filterStatusCatatan === 'Sudah Dicatati' && !doc.catatanSupervisi.trim()) return false;
      if (filterStatusCatatan === 'Belum Dicatati' && doc.catatanSupervisi.trim()) return false;
      if (!q) return true;
      return `${doc.judul} ${doc.kategori} ${doc.semester} ${doc.tahunPelajaran} ${doc.mapel || ''} ${doc.keterangan} ${doc.catatanSupervisi}`
        .toLowerCase()
        .includes(q);
    });
  }, [items, filterKategori, filterTahun, filterSemester, filterMapel, filterStatusCatatan, searchQuery]);

  const handleSubmitKey = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = keyInput.trim();
    if (!clean) {
      setLoadError('Masukkan Kode Supervisi terlebih dahulu.');
      return;
    }
    void fetchSupervisiData(clean);
  };

  const openNoteModal = (doc: SupervisiDocItem) => {
    setNoteDoc(doc);
    setNoteText(doc.catatanSupervisi);
    setNotePenulis(doc.penulisCatatan || namaKepsek || asText(pengaturan.NAMA_KEPSEK));
    setConfirmDeleteNote(false);
  };

  const handleSaveDocNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteDoc || !activeKey) return;
    const cleanNote = noteText.trim();
    const cleanAuthor = notePenulis.trim() || namaKepsek.trim() || 'Kepala Sekolah';
    if (!cleanNote) {
      onNotify('warning', 'Catatan belum diisi', 'Tuliskan catatan supervisi untuk dokumen ini.');
      return;
    }

    setSavingNote(true);
    try {
      await gasPost('simpanCatatanDokumenSupervisi', {
        key: activeKey,
        docId: noteDoc.id,
        catatan: cleanNote,
        penulis: cleanAuthor,
        ...(scope ? { scope } : {}),
      });
      const nowIso = new Date().toISOString();
      setItems((prev) =>
        prev.map((it) =>
          it.id === noteDoc.id
            ? {
                ...it,
                catatanSupervisi: cleanNote,
                penulisCatatan: cleanAuthor,
                waktuCatatan: nowIso,
              }
            : it
        )
      );
      setNoteDoc(null);
      onNotify('success', 'Catatan dokumen tersimpan', noteDoc.judul);
    } catch (err) {
      onNotify(
        'error',
        'Gagal menyimpan catatan',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setSavingNote(false);
    }
  };

  const handleDeleteDocNote = async () => {
    if (!noteDoc || !activeKey || !noteDoc.catatanSupervisi.trim()) return;
    const cleanAuthor = notePenulis.trim() || namaKepsek.trim() || 'Kepala Sekolah';

    setDeletingNote(true);
    try {
      await gasPost('simpanCatatanDokumenSupervisi', {
        key: activeKey,
        docId: noteDoc.id,
        penulis: cleanAuthor,
        catatan: '',
        ...(scope ? { scope } : {}),
      });
      setItems((prev) =>
        prev.map((it) =>
          it.id === noteDoc.id
            ? {
                ...it,
                catatanSupervisi: '',
                penulisCatatan: '',
                waktuCatatan: '',
              }
            : it
        )
      );
      setConfirmDeleteNote(false);
      setNoteDoc(null);
      onNotify('success', 'Catatan dokumen dihapus', noteDoc.judul);
    } catch (err) {
      onNotify(
        'error',
        'Gagal menghapus catatan',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setDeletingNote(false);
    }
  };

  const handleStampVerification = () => {
    const signer = namaKepsek.trim() || asText(pengaturan.NAMA_KEPSEK) || 'Kepala Sekolah';
    const stampDate = new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    setTandaTangan(`Terverifikasi Kepala Sekolah — ${signer} (${stampDate})`);
    setShowSignPad(false);
  };

  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    drawingRef.current = true;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const moveDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const endDraw = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas) {
      setTandaTangan(canvas.toDataURL('image/png'));
    }
  };

  const clearPad = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    setTandaTangan('');
  };

  const handleSaveEvaluasi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeKey) return;
    const cleanCatatan = catatanEvaluasi.trim();
    const cleanKepsek = namaKepsek.trim() || asText(pengaturan.NAMA_KEPSEK) || 'Kepala Sekolah';
    if (!cleanCatatan && !tandaTangan) {
      onNotify(
        'warning',
        'Lengkapi catatan atau verifikasi',
        'Isi catatan supervisi atau lakukan tanda tangan / verifikasi Kepala Sekolah.'
      );
      return;
    }

    setSavingEvaluasi(true);
    setConfirmDeleteEvaluasi(false);
    try {
      await gasPost('simpanSupervisiUmum', {
        key: activeKey,
        catatanUmum: cleanCatatan,
        tandaTangan,
        namaKepalaSekolah: cleanKepsek,
        ...(scope ? { scope } : {}),
      });
      setSavedCatatanEvaluasi(cleanCatatan);
      setSavedTandaTangan(tandaTangan);
      setWaktuSimpanEvaluasi(new Date().toISOString());
      onNotify(
        'success',
        'Catatan & Verifikasi Supervisi tersimpan',
        'Data supervisi telah disimpan ke server.'
      );
    } catch (err) {
      onNotify(
        'error',
        'Gagal menyimpan evaluasi supervisi',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setSavingEvaluasi(false);
    }
  };

  const handleDeleteEvaluasiCatatan = async () => {
    if (!activeKey) return;
    const cleanKepsek = namaKepsek.trim() || asText(pengaturan.NAMA_KEPSEK) || 'Kepala Sekolah';

    setDeletingEvaluasi(true);
    try {
      await gasPost('simpanSupervisiUmum', {
        key: activeKey,
        catatanUmum: '',
        catatan: '',
        tandaTangan,
        namaKepalaSekolah: cleanKepsek,
        ...(scope ? { scope } : {}),
      });
      setCatatanEvaluasi('');
      setSavedCatatanEvaluasi('');
      setSavedTandaTangan(tandaTangan);
      setWaktuSimpanEvaluasi(new Date().toISOString());
      setConfirmDeleteEvaluasi(false);
      onNotify(
        'success',
        'Catatan evaluasi umum dihapus',
        tandaTangan
          ? 'Nama Kepala Sekolah dan tanda tangan verifikasi tetap dipertahankan.'
          : 'Catatan evaluasi umum telah dikosongkan.'
      );
    } catch (err) {
      onNotify(
        'error',
        'Gagal menghapus catatan evaluasi',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setDeletingEvaluasi(false);
    }
  };

  if (!verified) {
    return (
      <div className="max-w-lg mx-auto px-4 sm:px-6 py-12 sm:py-16">
        <div className="surface-card rounded-2xl p-6 sm:p-8 space-y-5 border border-[#CBD5E1]">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#0F766E] shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0] mb-1.5">
                Mode Supervisi (Hanya Lihat + Catatan)
              </span>
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-900">
                SUPERVISI ADMINISTRASI GURU
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                {kelas} · {sekolah}
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmitKey} className="space-y-3.5 pt-2 border-t border-slate-100">
            <label
              htmlFor="supervisi-key-input"
              className="block text-xs sm:text-sm font-bold text-slate-800"
            >
              Masukkan Kode Supervisi
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="supervisi-key-input"
                type="text"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="Tempel atau ketik Kode Supervisi..."
                autoFocus
                className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 border border-[#CBD5E1] rounded-xl focus:outline-none focus:border-[#0F766E] focus:bg-white"
              />
            </div>

            {loadError && (
              <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#B91C1C]">
                {loadError}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="btn-depth w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{loading ? 'Memverifikasi...' : 'Buka Halaman Supervisi'}</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Header */}
      <div className="surface-card rounded-2xl p-5 sm:p-6 border border-[#CBD5E1] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0]">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Mode Supervisi (Hanya Lihat + Catatan)</span>
            </span>
            {scope && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE]">
                {scope}
              </span>
            )}
            {mapel && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                {mapel}
              </span>
            )}
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            SUPERVISI ADMINISTRASI GURU
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 font-medium">
            {kelas} — Guru:{' '}
            <span className="font-bold text-slate-900">
              {namaGuru || asText(pengaturan.NAMA_GURU) || '-'}
            </span>
            {nipGuru
              ? scope.trim().toUpperCase() === 'MAPEL_AGAMA' ||
                scope.trim().toUpperCase() === 'MAPEL_BALI'
                ? ` (NIPPPK: ${nipGuru})`
                : ` (NIP. ${nipGuru})`
              : ''}
            {mapel || scope ? ` · ${[mapel, scope].filter(Boolean).join(' / ')}` : ''} — {sekolah}
          </p>
        </div>
        <div className="text-xs text-slate-500 sm:text-right shrink-0">
          <p className="font-bold text-slate-800 text-sm tabular-nums">{items.length} Dokumen</p>
          <p>Hanya lihat &amp; beri catatan</p>
        </div>
      </div>

      {/* Mode Switcher: Dokumen & Catatan | Absensi & Kaldik */}
      <div className="no-print flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSupervisiTab('dokumen')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border ui-smooth ${
            supervisiTab === 'dokumen'
              ? 'bg-[#0F766E] text-white border-[#0F766E]'
              : 'bg-white text-slate-700 border-[#CBD5E1] hover:bg-slate-50'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>Dokumen &amp; Catatan</span>
        </button>
        <button
          type="button"
          onClick={() => setSupervisiTab('absensi')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border ui-smooth ${
            supervisiTab === 'absensi'
              ? 'bg-[#0F766E] text-white border-[#0F766E]'
              : 'bg-white text-slate-700 border-[#CBD5E1] hover:bg-slate-50'
          }`}
        >
          <CalendarDays className="w-3.5 h-3.5" />
          <span>Absensi, Kaldik &amp; Jadwal</span>
        </button>
      </div>

      {supervisiTab === 'absensi' ? (
        <PortalAbsensiKaldikTab
          key={`${activePortalScope}-${activeKey}`}
          gasUrl={GAS_WEBAPP_URL}
          scope={activePortalScope}
          mode="supervisi"
          supervisiKey={activeKey}
          siswaList={normalizedSiswaRows}
          pengaturan={scopedAbsensiPengaturan}
        />
      ) : (
        <>
      {/* Filter & Search */}
      <div className="surface-card rounded-2xl p-4 space-y-3 border border-[#CBD5E1]">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari judul dokumen, semester, atau catatan..."
              className="w-full pl-10 pr-4 py-2 text-sm bg-slate-50 border border-[#CBD5E1] rounded-xl focus:outline-none focus:border-[#0F766E] focus:bg-white"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter Tahun Pelajaran"
              value={filterTahun}
              onChange={(e) => setFilterTahun(e.target.value)}
              className="px-3 py-2 text-xs font-semibold bg-white border border-[#CBD5E1] rounded-xl text-slate-700 focus:outline-none focus:border-[#0F766E]"
            >
              <option value="Semua">Semua Tahun</option>
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter Semester"
              value={filterSemester}
              onChange={(e) => setFilterSemester(e.target.value)}
              className="px-3 py-2 text-xs font-semibold bg-white border border-[#CBD5E1] rounded-xl text-slate-700 focus:outline-none focus:border-[#0F766E]"
            >
              <option value="Semua">Semua Semester</option>
              <option value="Semester 1">Semester 1</option>
              <option value="Semester 2">Semester 2</option>
            </select>
            {availableMapels.length > 0 && (
              <select
                aria-label="Filter Mapel"
                value={filterMapel}
                onChange={(e) => setFilterMapel(e.target.value)}
                className="px-3 py-2 text-xs font-semibold bg-white border border-[#CBD5E1] rounded-xl text-slate-700 focus:outline-none focus:border-[#0F766E]"
              >
                <option value="Semua">Semua Mapel</option>
                {availableMapels.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            )}
            <select
              aria-label="Filter Status Catatan"
              value={filterStatusCatatan}
              onChange={(e) => setFilterStatusCatatan(e.target.value)}
              className="px-3 py-2 text-xs font-semibold bg-white border border-[#CBD5E1] rounded-xl text-slate-700 focus:outline-none focus:border-[#0F766E]"
            >
              <option value="Semua">Semua</option>
              <option value="Sudah Dicatati">Sudah Dicatati</option>
              <option value="Belum Dicatati">Belum Dicatati</option>
            </select>
          </div>
          <span className="text-xs font-semibold text-slate-500 tabular-nums shrink-0">
            Menampilkan {filteredItems.length} dari {items.length} dokumen
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {SUPERVISI_CATEGORIES.map((kat) => {
            const active = filterKategori === kat;
            return (
              <button
                key={kat}
                type="button"
                onClick={() => setFilterKategori(kat)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border ui-smooth ${
                  active
                    ? 'bg-[#0F766E] text-white border-[#0F766E]'
                    : 'bg-white text-slate-700 border-[#CBD5E1] hover:bg-slate-50'
                }`}
              >
                {kat}
              </button>
            );
          })}
        </div>
      </div>

      {/* Document Cards (Read-Only + Notes) */}
      {filteredItems.length === 0 ? (
        <div className="surface-card rounded-2xl p-10 text-center border border-[#CBD5E1]">
          <FileText className="w-10 h-10 text-slate-300 mx-auto mb-2.5" />
          <p className="text-sm font-bold text-slate-800">
            {items.length === 0 &&
            (scope.trim().toUpperCase() === 'MAPEL_AGAMA' ||
              scope.trim().toUpperCase() === 'MAPEL_BALI')
              ? 'Belum ada dokumen untuk mapel ini'
              : 'Tidak ada dokumen yang sesuai filter'}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">
            {items.length === 0 &&
            (scope.trim().toUpperCase() === 'MAPEL_AGAMA' ||
              scope.trim().toUpperCase() === 'MAPEL_BALI')
              ? `0 Dokumen tersedia untuk ${mapel || scope.replace(/_/g, ' ')}.`
              : 'Ubah kategori atau kata kunci pencarian untuk melihat dokumen administrasi lainnya.'}
          </p>
        </div>
      ) : (
        <div
          className={`grid grid-cols-1 gap-4 ${
            filteredItems.length > 1 ? 'md:grid-cols-2' : ''
          }`}
        >
          {filteredItems.map((doc) => {
            const openUrl = doc.url ? toDriveFileOpenUrl(doc.url) : '';
            return (
              <div
                key={doc.id}
                className="surface-card rounded-2xl p-4 sm:p-5 border border-[#CBD5E1] flex flex-col justify-between gap-3.5"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0]">
                      {doc.kategori}
                    </span>
                    {doc.semester && (
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                        {doc.semester}
                      </span>
                    )}
                    {doc.tahunPelajaran && (
                      <span className="text-[11px] text-slate-500">{doc.tahunPelajaran}</span>
                    )}
                  </div>

                  <h2 className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                    {doc.judul}
                  </h2>

                  {doc.keterangan && (
                    <p className="text-xs text-slate-600 line-clamp-2">{doc.keterangan}</p>
                  )}

                  {doc.catatanSupervisi ? (
                    <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5]/70 px-3 py-2.5 text-xs space-y-1">
                      <p className="font-bold text-[#0F766E]">Catatan Supervisi Tersimpan:</p>
                      <p className="text-slate-800 whitespace-pre-line">{doc.catatanSupervisi}</p>
                      {(doc.penulisCatatan || doc.waktuCatatan) && (
                        <p className="text-[11px] text-[#047857]">
                          {doc.penulisCatatan || 'Kepala Sekolah'}
                          {doc.waktuCatatan ? ` · ${formatWaktuIndo(doc.waktuCatatan)}` : ''}
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-400 italic">
                      Belum ada catatan supervisi untuk dokumen ini.
                    </p>
                  )}
                </div>

                <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-2">
                  {openUrl ? (
                    <a
                      href={openUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-depth inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold text-white bg-[#0F766E] hover:bg-[#115E59]"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Lihat Dokumen</span>
                    </a>
                  ) : (
                    <span className="text-xs text-slate-400">Tautan belum tersedia</span>
                  )}
                  <button
                    type="button"
                    onClick={() => openNoteModal(doc)}
                    className="btn-depth inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold text-[#0F172A] bg-white border border-[#CBD5E1] hover:bg-slate-50"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>{doc.catatanSupervisi ? 'Perbarui Catatan' : 'Beri Catatan'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Bottom Section: CATATAN & EVALUASI SUPERVISI */}
      <form
        onSubmit={handleSaveEvaluasi}
        className="surface-card rounded-2xl p-5 sm:p-6 border border-[#CBD5E1] space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#0F766E]">
              <ClipboardCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                CATATAN &amp; EVALUASI SUPERVISI
              </h2>
              {waktuSimpanEvaluasi && (
                <p className="text-[11px] text-[#047857] font-medium">
                  Terakhir disimpan: {formatWaktuIndo(waktuSimpanEvaluasi)}
                </p>
              )}
            </div>
          </div>
          {Boolean(tandaTangan) && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0]">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Terverifikasi</span>
            </span>
          )}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="supervisi-catatan-evaluasi"
            className="block text-xs font-bold text-slate-700"
          >
            Catatan, Rekomendasi &amp; Tindak Lanjut
          </label>
          <textarea
            id="supervisi-catatan-evaluasi"
            rows={4}
            value={catatanEvaluasi}
            onChange={(e) => setCatatanEvaluasi(e.target.value)}
            placeholder="Tuliskan catatan, rekomendasi, atau rencana tindak lanjut hasil supervisi administrasi..."
            className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-[#CBD5E1] rounded-xl focus:outline-none focus:border-[#0F766E] focus:bg-white"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
          <div className="space-y-1.5">
            <label
              htmlFor="supervisi-nama-kepsek"
              className="block text-xs font-bold text-slate-700"
            >
              Nama Kepala Sekolah
            </label>
            <input
              id="supervisi-nama-kepsek"
              type="text"
              value={namaKepsek}
              onChange={(e) => setNamaKepsek(e.target.value)}
              placeholder="Nama lengkap Kepala Sekolah"
              className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-[#CBD5E1] rounded-xl focus:outline-none focus:border-[#0F766E] focus:bg-white"
            />
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-bold text-slate-700">
              Tanda Tangan Kepala Sekolah (Klik untuk tanda tangan / verifikasi)
            </span>
            <div className="rounded-xl border border-dashed border-[#94A3B8] bg-slate-50 p-3 space-y-2.5">
              {tandaTangan ? (
                <div className="flex items-center justify-between gap-3">
                  {tandaTangan.startsWith('data:image/') ? (
                    <img
                      src={tandaTangan}
                      alt="Tanda tangan Kepala Sekolah"
                      className="h-14 max-w-[200px] object-contain bg-white border border-slate-200 rounded-lg px-2 py-1"
                    />
                  ) : (
                    <p className="text-xs font-bold text-[#047857]">{tandaTangan}</p>
                  )}
                  <button
                    type="button"
                    onClick={clearPad}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Hapus</span>
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleStampVerification}
                    className="btn-depth inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-[#0F766E] bg-[#ECFDF5] border border-[#A7F3D0] hover:bg-[#D1FAE5]"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Klik untuk Verifikasi</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSignPad((v) => !v)}
                    className="btn-depth inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-slate-700 bg-white border border-[#CBD5E1] hover:bg-slate-100"
                  >
                    <PenTool className="w-3.5 h-3.5" />
                    <span>{showSignPad ? 'Tutup Papan TTD' : 'Gambar TTD'}</span>
                  </button>
                </div>
              )}

              {showSignPad && !tandaTangan && (
                <div className="space-y-1.5">
                  <canvas
                    ref={canvasRef}
                    width={360}
                    height={110}
                    onPointerDown={startDraw}
                    onPointerMove={moveDraw}
                    onPointerUp={endDraw}
                    onPointerCancel={endDraw}
                    className="w-full h-24 bg-white border border-slate-300 rounded-lg touch-none cursor-crosshair"
                  />
                  <p className="text-[10px] text-slate-500">
                    Goreskan tanda tangan dengan mouse atau jari pada kotak di atas.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {(savedCatatanEvaluasi.trim() || catatanEvaluasi.trim()) && confirmDeleteEvaluasi && (
          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#991B1B]">
              Hapus catatan evaluasi umum? Nama Kepala Sekolah &amp; tanda tangan verifikasi tetap dipertahankan.
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={deletingEvaluasi}
                onClick={() => setConfirmDeleteEvaluasi(false)}
                className="px-2.5 py-1 rounded-lg font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingEvaluasi || savingEvaluasi}
                onClick={() => void handleDeleteEvaluasiCatatan()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-bold text-white bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-60"
              >
                {deletingEvaluasi && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{deletingEvaluasi ? 'Menghapus...' : 'Ya, Hapus'}</span>
              </button>
            </div>
          </div>
        )}

        <div className="pt-2 flex flex-wrap items-center justify-end gap-2">
          {(savedCatatanEvaluasi.trim() || catatanEvaluasi.trim()) && !confirmDeleteEvaluasi && (
            <button
              type="button"
              disabled={savingEvaluasi || deletingEvaluasi}
              onClick={() => setConfirmDeleteEvaluasi(true)}
              className="mr-auto inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] hover:bg-[#FEE2E2] disabled:opacity-60"
            >
              <Trash2 className="w-4 h-4" />
              <span>Hapus Catatan</span>
            </button>
          )}
          <button
            type="submit"
            disabled={savingEvaluasi || deletingEvaluasi}
            className="btn-depth inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-white bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60"
          >
            {savingEvaluasi ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CheckCircle2 className="w-4 h-4" />
            )}
            <span>
              {savingEvaluasi
                ? 'Menyimpan...'
                : 'Simpan Catatan & Verifikasi Supervisi'}
            </span>
          </button>
        </div>
      </form>
        </>
      )}

      {/* Per-Document Note Modal */}
      {noteDoc && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => {
            if (!savingNote && !deletingNote) {
              setConfirmDeleteNote(false);
              setNoteDoc(null);
            }
          }}
        >
          <form
            onSubmit={handleSaveDocNote}
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-enter bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-lg w-full p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold text-[#0F766E] uppercase">
                  Catatan Supervisi · {noteDoc.kategori}
                </p>
                <h3 className="text-base font-bold text-slate-900 mt-0.5">{noteDoc.judul}</h3>
              </div>
              <button
                type="button"
                disabled={savingNote || deletingNote}
                onClick={() => {
                  setConfirmDeleteNote(false);
                  setNoteDoc(null);
                }}
                aria-label="Tutup modal catatan"
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 disabled:opacity-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="supervisi-note-penulis"
                className="block text-xs font-bold text-slate-700"
              >
                Penulis Catatan
              </label>
              <input
                id="supervisi-note-penulis"
                type="text"
                value={notePenulis}
                onChange={(e) => setNotePenulis(e.target.value)}
                placeholder="Nama Kepala Sekolah"
                className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-[#CBD5E1] rounded-xl focus:outline-none focus:border-[#0F766E] focus:bg-white"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="supervisi-note-text"
                className="block text-xs font-bold text-slate-700"
              >
                Catatan Dokumen
              </label>
              <textarea
                id="supervisi-note-text"
                rows={4}
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="Tuliskan catatan supervisi untuk dokumen ini..."
                className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-[#CBD5E1] rounded-xl focus:outline-none focus:border-[#0F766E] focus:bg-white"
              />
            </div>

            {noteDoc.catatanSupervisi.trim() && confirmDeleteNote && (
              <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#991B1B]">
                  Hapus catatan tersimpan untuk dokumen ini?
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={deletingNote}
                    onClick={() => setConfirmDeleteNote(false)}
                    className="px-2.5 py-1 rounded-lg font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={deletingNote || savingNote}
                    onClick={() => void handleDeleteDocNote()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-bold text-white bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-60"
                  >
                    {deletingNote && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{deletingNote ? 'Menghapus...' : 'Ya, Hapus'}</span>
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              {noteDoc.catatanSupervisi.trim() && !confirmDeleteNote && (
                <button
                  type="button"
                  disabled={savingNote || deletingNote}
                  onClick={() => setConfirmDeleteNote(true)}
                  className="mr-auto inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] hover:bg-[#FEE2E2] disabled:opacity-60"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Hapus Catatan</span>
                </button>
              )}
              <button
                type="button"
                disabled={savingNote || deletingNote}
                onClick={() => {
                  setConfirmDeleteNote(false);
                  setNoteDoc(null);
                }}
                className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingNote || deletingNote}
                className="btn-depth inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-white bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60"
              >
                {savingNote && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{savingNote ? 'Menyimpan...' : 'Simpan Catatan'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
