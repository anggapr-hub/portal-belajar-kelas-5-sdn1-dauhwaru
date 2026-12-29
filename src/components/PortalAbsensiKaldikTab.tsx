import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';

export type PortalScope = 'KELAS_5' | 'MAPEL_AGAMA' | 'MAPEL_BALI';

export interface SiswaRow {
  No_Absen: string | number;
  Nama_Siswa: string;
  NISN?: string;
}

export interface JadwalRow {
  ID_Jadwal?: string;
  Tahun_Ajaran: string;
  Semester: string;
  Hari: string;
  Jam_Ke: string;
  Jam_Mulai: string;
  Jam_Selesai: string;
  Mapel: string;
  Target_Scope: PortalScope;
  Nama_Guru: string;
  NIP_Atau_NIPPPK: string;
  Keterangan?: string;
}

export interface KaldikRow {
  Tanggal: string;
  Tahun_Ajaran: string;
  Semester: string;
  Target_Scope: 'SEMUA' | PortalScope;
  Jenis_Hari: 'HEB' | 'HES_NON_KBM' | 'LIBUR_NASIONAL' | 'LIBUR_BALI' | 'LIBUR_SEMESTER' | 'EVALUASI';
  Keterangan: string;
}

export interface AbsensiRow {
  Tanggal: string;
  Bulan: string;
  Tahun_Ajaran: string;
  Semester: string;
  Target_Scope: PortalScope;
  Mapel: string;
  No_Absen: string | number;
  Nama_Siswa: string;
  Status: 'H' | 'S' | 'I' | 'A' | 'D';
  Keterangan?: string;
}

export interface RekapBulananRow {
  Tahun_Ajaran: string;
  Bulan: string;
  Semester: string;
  Target_Scope: PortalScope;
  Mapel: string;
  Total_HEB: number;
  Rekap_JSON: string;
  Status_Pengesahan: string;
  Nama_Kepsek: string;
  NIP_Kepsek: string;
  Tanggal_Pengesahan: string;
  Catatan_Kepsek: string;
}

export interface AnalisisHebHesResponse {
  tahunAjaran: string;
  scope: PortalScope;
  identitasGuru: { nama: string; idLabel: string; nomor: string };
  totalJpMinggu: number;
  totalHes: number;
  totalHeb: number;
  totalEstimasiJp: number;
  bulanan: Array<{
    bulan: string;
    label: string;
    semester: string;
    hes: number;
    heb: number;
    estimasiJp: number;
  }>;
}

interface Props {
  gasUrl: string;
  scope: PortalScope;
  mode: 'guru' | 'supervisi';
  supervisiKey?: string;
  siswaList: SiswaRow[];
  pengaturan: Record<string, any>;
}

const HARI_LIST = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN_TA = [
  { ymOffset: 0, m: '07', label: 'Jul', sem: 'Semester 1' },
  { ymOffset: 0, m: '08', label: 'Agu', sem: 'Semester 1' },
  { ymOffset: 0, m: '09', label: 'Sep', sem: 'Semester 1' },
  { ymOffset: 0, m: '10', label: 'Okt', sem: 'Semester 1' },
  { ymOffset: 0, m: '11', label: 'Nov', sem: 'Semester 1' },
  { ymOffset: 0, m: '12', label: 'Des', sem: 'Semester 1' },
  { ymOffset: 1, m: '01', label: 'Jan', sem: 'Semester 2' },
  { ymOffset: 1, m: '02', label: 'Feb', sem: 'Semester 2' },
  { ymOffset: 1, m: '03', label: 'Mar', sem: 'Semester 2' },
  { ymOffset: 1, m: '04', label: 'Apr', sem: 'Semester 2' },
  { ymOffset: 1, m: '05', label: 'Mei', sem: 'Semester 2' },
  { ymOffset: 1, m: '06', label: 'Jun', sem: 'Semester 2' },
];

function resolveIdentity(cfg: Record<string, any>, scope: PortalScope) {
  if (scope === 'MAPEL_AGAMA') {
    return {
      mapel: 'Agama',
      namaGuru: String(cfg.NAMA_GURU_AGAMA || 'Guru Mapel Agama'),
      idLabel: 'NIPPPK',
      nomor: String(cfg.NIPPPK_GURU_AGAMA || cfg.NIP_GURU_AGAMA || '-'),
    };
  }
  if (scope === 'MAPEL_BALI') {
    return {
      mapel: 'Bahasa_Bali',
      namaGuru: String(cfg.NAMA_GURU_BALI || 'Guru Mapel Bahasa Bali'),
      idLabel: 'NIPPPK',
      nomor: String(cfg.NIPPPK_GURU_BALI || cfg.NIP_GURU_BALI || '-'),
    };
  }
  return {
    mapel: 'Kelas_5',
    namaGuru: String(cfg.NAMA_GURU || 'I G N Pt. Angga Pr., S.Pd.'),
    idLabel: 'NIP',
    nomor: String(cfg.NIP_GURU || '-'),
  };
}

const TAHUN_AJARAN_DEFAULT_LIST = Array.from({ length: 7 }, (_, i) => {
  const start = 2024 + i;
  return `${start}-${start + 1}`;
});

const STATUS_BADGE_CLASS: Record<AbsensiRow['Status'], string> = {
  H: 'bg-emerald-50 text-emerald-800 border-emerald-200 focus:ring-emerald-300',
  S: 'bg-amber-50 text-amber-800 border-amber-300 focus:ring-amber-300',
  I: 'bg-sky-50 text-sky-800 border-sky-300 focus:ring-sky-300',
  A: 'bg-rose-50 text-rose-800 border-rose-300 focus:ring-rose-300',
  D: 'bg-violet-50 text-violet-800 border-violet-300 focus:ring-violet-300',
};

const STATUS_ROW_CLASS: Record<Exclude<AbsensiRow['Status'], 'H'>, string> = {
  S: 'bg-amber-50/45 border-l-4 border-l-amber-400',
  I: 'bg-sky-50/60 border-l-4 border-l-sky-400',
  A: 'bg-rose-50/55 border-l-4 border-l-rose-400',
  D: 'bg-violet-50/50 border-l-4 border-l-violet-400',
};

const JENIS_HARI_BADGE_CLASS: Record<KaldikRow['Jenis_Hari'], string> = {
  LIBUR_SEMESTER: 'bg-slate-200 text-slate-800 border-slate-300',
  LIBUR_BALI: 'bg-amber-50 text-amber-800 border-amber-300',
  LIBUR_NASIONAL: 'bg-rose-50 text-rose-800 border-rose-300',
  EVALUASI: 'bg-violet-50 text-violet-800 border-violet-300',
  HES_NON_KBM: 'bg-sky-50 text-sky-800 border-sky-300',
  HEB: 'bg-emerald-50 text-emerald-800 border-emerald-200',
};

const JENIS_HARI_PRIORITY: Record<KaldikRow['Jenis_Hari'], number> = {
  LIBUR_SEMESTER: 6,
  LIBUR_BALI: 5,
  LIBUR_NASIONAL: 4,
  EVALUASI: 3,
  HES_NON_KBM: 2,
  HEB: 1,
};

const BULAN_ID_MAP: Record<string, string> = {
  JANUARI: '01',
  JAN: '01',
  FEBRUARI: '02',
  PEBRUARI: '02',
  FEB: '02',
  PEB: '02',
  MARET: '03',
  MAR: '03',
  APRIL: '04',
  APR: '04',
  MEI: '05',
  JUNI: '06',
  JUN: '06',
  JULI: '07',
  JUL: '07',
  AGUSTUS: '08',
  AGUST: '08',
  AGT: '08',
  SEPTEMBER: '09',
  SEPT: '09',
  SEP: '09',
  OKTOBER: '10',
  OKT: '10',
  NOVEMBER: '11',
  NOPEMBER: '11',
  NOV: '11',
  NOP: '11',
  DESEMBER: '12',
  DES: '12',
};

const BULAN_HEADER_RE =
  /\b(JANUARI|FEBRUARI|PEBRUARI|MARET|APRIL|MEI|JUNI|JULI|AGUSTUS|SEPTEMBER|OKTOBER|NOVEMBER|NOPEMBER|DESEMBER)\s+(\d{4})\b/i;

interface ImportedKaldikItem {
  Tanggal: string;
  Semester: 'Semester 1' | 'Semester 2';
  Jenis_Hari: KaldikRow['Jenis_Hari'];
  Keterangan: string;
}

function classifyJenisHari(uraian: string): KaldikRow['Jenis_Hari'] {
  const t = uraian.toUpperCase();
  if (t.includes('LIBUR SEMESTER') || t.includes('AKHIR TAHUN')) return 'LIBUR_SEMESTER';
  if (
    t.includes('GALUNGAN') ||
    t.includes('KUNINGAN') ||
    t.includes('NYEPI') ||
    t.includes('SIWALATRI') ||
    t.includes('SARASWATI') ||
    t.includes('PAGERWESI') ||
    t.includes('PURNAMA') ||
    t.includes('TILEM') ||
    t.includes('BALI')
  ) {
    return 'LIBUR_BALI';
  }
  if (
    t.includes('LIBUR') ||
    t.includes('HUT RI') ||
    t.includes('TAHUN BARU') ||
    t.includes('IMLEK') ||
    t.includes('ISRA') ||
    t.includes('WAFAT') ||
    t.includes('KENAIKAN') ||
    t.includes('IDUL') ||
    t.includes('NATAL') ||
    t.includes('WAISAK')
  ) {
    return 'LIBUR_NASIONAL';
  }
  if (
    t.includes('UTS') ||
    t.includes('UAS') ||
    t.includes('STS') ||
    t.includes('SAS') ||
    t.includes('SAT') ||
    t.includes('EVALUASI') ||
    t.includes('PENILAIAN') ||
    t.includes('ASESMEN') ||
    t.includes('UJIAN')
  ) {
    return 'EVALUASI';
  }
  if (t.includes('MPLS') || t.includes('RAPOR') || t.includes('RAPAT') || t.includes('JEDA')) {
    return 'HES_NON_KBM';
  }
  return 'HEB';
}

function expandTanggalTokens(rawValue: string, year: number, monthStr: string): string[] {
  const cleaned = String(rawValue || '')
    .trim()
    .replace(/[–—−]/g, '-')
    .replace(/\bs\.?\s*d\.?\b/gi, '-')
    .replace(/\bdan\b/gi, ',')
    .replace(/&/g, ',');
  if (!cleaned || !/\d/.test(cleaned)) return [];
  const upper = cleaned.toUpperCase();
  if (upper.includes('JUMLAH') || upper.includes('TOTAL') || upper.includes('TANGGAL')) return [];

  const monthNum = Number(monthStr);
  const maxDay = new Date(year, monthNum, 0).getDate();
  const days = new Set<number>();

  const parts = cleaned.split(/[,;]+/);
  for (const rawPart of parts) {
    const part = rawPart.trim();
    if (!part) continue;
    const rangeMatch = part.match(/^(\d{1,2})\s*-\s*(\d{1,2})$/);
    if (rangeMatch) {
      const a = Number(rangeMatch[1]);
      const b = Number(rangeMatch[2]);
      const start = Math.max(1, Math.min(a, b));
      const end = Math.min(maxDay, Math.max(a, b));
      for (let d = start; d <= end; d++) days.add(d);
      continue;
    }
    const singleMatch = part.match(/^(\d{1,2})$/);
    if (singleMatch) {
      const d = Number(singleMatch[1]);
      if (d >= 1 && d <= maxDay) days.add(d);
      continue;
    }
    // Fallback: ambil pola rentang atau angka di awal teks bila ada (mis. "7 (Libur)")
    const prefixRange = part.match(/^(\d{1,2})\s*-\s*(\d{1,2})\b/);
    if (prefixRange) {
      const a = Number(prefixRange[1]);
      const b = Number(prefixRange[2]);
      const start = Math.max(1, Math.min(a, b));
      const end = Math.min(maxDay, Math.max(a, b));
      for (let d = start; d <= end; d++) days.add(d);
      continue;
    }
    const prefixSingle = part.match(/^(\d{1,2})\b/);
    if (prefixSingle && part.length <= 12) {
      const d = Number(prefixSingle[1]);
      if (d >= 1 && d <= maxDay) days.add(d);
    }
  }

  return Array.from(days)
    .sort((a, b) => a - b)
    .map((d) => `${year}-${monthStr}-${String(d).padStart(2, '0')}`);
}

function parseKaldikWorkbook(
  workbook: XLSX.WorkBook,
  fallbackSemester: 'Semester 1' | 'Semester 2'
): { items: ImportedKaldikItem[]; sheetsUsed: string[] } {
  const sheetEntries: Array<{ name: string; semester: 'Semester 1' | 'Semester 2' }> = [];
  for (const name of workbook.SheetNames) {
    const norm = name.trim().toUpperCase().replace(/\s+/g, ' ');
    if (norm === 'SMTR 1' || norm === 'SEMESTER 1' || norm.includes('SMTR 1') || norm.includes('SMT 1')) {
      sheetEntries.push({ name, semester: 'Semester 1' });
    } else if (
      norm === 'SMTR 2' ||
      norm === 'SEMESTER 2' ||
      norm.includes('SMTR 2') ||
      norm.includes('SMT 2')
    ) {
      sheetEntries.push({ name, semester: 'Semester 2' });
    }
  }

  if (sheetEntries.length === 0 && workbook.SheetNames.length > 0) {
    sheetEntries.push({ name: workbook.SheetNames[0], semester: fallbackSemester });
  }

  const byDate = new Map<string, ImportedKaldikItem>();
  const sheetsUsed: string[] = [];

  for (const entry of sheetEntries) {
    const ws = workbook.Sheets[entry.name];
    if (!ws) continue;
    sheetsUsed.push(entry.name);

    const rows = XLSX.utils.sheet_to_json<any[]>(ws, {
      header: 1,
      raw: false,
      defval: '',
    });

    let currentMonth: { year: number; monthStr: string; sem: 'Semester 1' | 'Semester 2' } | null = null;
    let tglCol = 11;
    let uraianCol = 12;

    for (let r = 0; r < rows.length; r++) {
      const row = Array.isArray(rows[r]) ? rows[r] : [];
      if (row.length === 0) continue;

      // Deteksi header kolom TANGGAL & URAIAN KEGIATAN secara dinamis (fallback indeks 11 & 12)
      let foundUraianCol = -1;
      let foundTglCol = -1;
      for (let c = 0; c < row.length; c++) {
        const cellUpper = String(row[c] ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
        if (cellUpper.includes('URAIAN KEGIATAN') || cellUpper === 'URAIAN') {
          foundUraianCol = c;
        }
      }
      if (foundUraianCol >= 0) {
        for (let c = foundUraianCol - 1; c >= Math.max(0, foundUraianCol - 4); c--) {
          const cellUpper = String(row[c] ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
          if (cellUpper === 'TANGGAL' || cellUpper === 'TGL' || cellUpper.includes('TANGGAL')) {
            foundTglCol = c;
            break;
          }
        }
        uraianCol = foundUraianCol;
        if (foundTglCol >= 0) tglCol = foundTglCol;
      }

      // Deteksi header bulan Indonesia pada baris ini
      for (let c = 0; c < Math.min(row.length, 10); c++) {
        const cellText = String(row[c] ?? '').trim().replace(/\s+/g, ' ');
        if (!cellText || cellText.length > 40) continue;
        const m = cellText.match(BULAN_HEADER_RE);
        if (m) {
          const monthStr = BULAN_ID_MAP[m[1].toUpperCase()];
          const year = Number(m[2]);
          if (monthStr && year >= 2000 && year <= 2100) {
            const mNum = Number(monthStr);
            const inferredSem: 'Semester 1' | 'Semester 2' =
              mNum >= 7 ? 'Semester 1' : 'Semester 2';
            currentMonth = { year, monthStr, sem: entry.semester || inferredSem };
            break;
          }
        }
      }

      if (!currentMonth) continue;

      const rawTanggal = String(row[tglCol] ?? '').trim();
      const rawUraian = String(row[uraianCol] ?? '').trim().replace(/\s+/g, ' ');
      if (!rawTanggal || !rawUraian) continue;

      const uraianUpper = rawUraian.toUpperCase();
      if (uraianUpper === 'URAIAN KEGIATAN' || uraianUpper === 'KETERANGAN') continue;

      const isoDates = expandTanggalTokens(rawTanggal, currentMonth.year, currentMonth.monthStr);
      if (isoDates.length === 0) continue;

      const jenisHari = classifyJenisHari(rawUraian);

      for (const iso of isoDates) {
        const prev = byDate.get(iso);
        if (!prev) {
          byDate.set(iso, {
            Tanggal: iso,
            Semester: currentMonth.sem,
            Jenis_Hari: jenisHari,
            Keterangan: rawUraian,
          });
        } else {
          const existingParts = prev.Keterangan.split(';').map((x) => x.trim().toLowerCase());
          const nextKeterangan = existingParts.includes(rawUraian.toLowerCase())
            ? prev.Keterangan
            : `${prev.Keterangan}; ${rawUraian}`;
          const nextJenis =
            JENIS_HARI_PRIORITY[jenisHari] > JENIS_HARI_PRIORITY[prev.Jenis_Hari]
              ? jenisHari
              : prev.Jenis_Hari;
          byDate.set(iso, {
            ...prev,
            Jenis_Hari: nextJenis,
            Keterangan: nextKeterangan,
          });
        }
      }
    }
  }

  const items = Array.from(byDate.values()).sort((a, b) => a.Tanggal.localeCompare(b.Tanggal));
  return { items, sheetsUsed };
}

export const PortalAbsensiKaldikTab: React.FC<Props> = ({
  gasUrl,
  scope,
  mode,
  supervisiKey = '',
  siswaList,
  pengaturan,
}) => {
  const [subTab, setSubTab] = useState<'absensi' | 'rekap' | 'jadwal' | 'kaldik'>(
    mode === 'supervisi' ? 'rekap' : 'absensi'
  );
  const [tahunAjaran, setTahunAjaran] = useState('2026-2027');
  const [showCustomTA, setShowCustomTA] = useState(false);
  const [customTAInput, setCustomTAInput] = useState('');
  const [semester, setSemester] = useState<'Semester 1' | 'Semester 2'>('Semester 1');
  const [semesterLockedManual, setSemesterLockedManual] = useState(false);
  const [tanggalAbsen, setTanggalAbsen] = useState(() => new Date().toISOString().slice(0, 10));
  const [bulanSah, setBulanSah] = useState('2026-12');
  const [catatanKepsek, setCatatanKepsek] = useState('');

  const [jadwal, setJadwal] = useState<JadwalRow[]>([]);
  const [kaldik, setKaldik] = useState<KaldikRow[]>([]);
  const [absensiTahun, setAbsensiTahun] = useState<AbsensiRow[]>([]);
  const [rekapSah, setRekapSah] = useState<RekapBulananRow[]>([]);
  const [analisis, setAnalisis] = useState<AnalisisHebHesResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState('');
  const [msgType, setMsgType] = useState<'success' | 'error'>('success');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importFileName, setImportFileName] = useState('');
  const [importSheetsFound, setImportSheetsFound] = useState<string[]>([]);
  const [importItems, setImportItems] = useState<ImportedKaldikItem[]>([]);
  const [importSaving, setImportSaving] = useState(false);
  const [importProgress, setImportProgress] = useState<{ current: number; total: number } | null>(null);

  const msgTimerRef = useRef<number | null>(null);

  function clearMsg() {
    if (msgTimerRef.current !== null) {
      window.clearTimeout(msgTimerRef.current);
      msgTimerRef.current = null;
    }
    setMsg('');
  }

  function scheduleAutoDismiss() {
    if (msgTimerRef.current !== null) {
      window.clearTimeout(msgTimerRef.current);
    }
    msgTimerRef.current = window.setTimeout(() => {
      setMsg('');
      msgTimerRef.current = null;
    }, 4000);
  }

  useEffect(() => {
    return () => {
      if (msgTimerRef.current !== null) {
        window.clearTimeout(msgTimerRef.current);
      }
    };
  }, []);

  function showSuccess(text: string) {
    setMsgType('success');
    setMsg(text);
    scheduleAutoDismiss();
  }

  function showError(text: string) {
    setMsgType('error');
    setMsg(text);
    scheduleAutoDismiss();
  }

  const identity = useMemo(() => resolveIdentity(pengaturan || {}, scope), [pengaturan, scope]);

  const [formJadwal, setFormJadwal] = useState({
    Hari: 'Senin',
    Jam_Ke: '1',
    Jam_Mulai: '07:30',
    Jam_Selesai: '08:05',
    Mapel: identity.mapel,
    Keterangan: '',
  });

  const [formKaldik, setFormKaldik] = useState({
    Tanggal: new Date().toISOString().slice(0, 10),
    Target_Scope: 'SEMUA' as 'SEMUA' | PortalScope,
    Jenis_Hari: 'LIBUR_BALI' as KaldikRow['Jenis_Hari'],
    Keterangan: '',
  });

  const [draftStatus, setDraftStatus] = useState<
    Record<string, { Status: AbsensiRow['Status']; Keterangan: string }>
  >({});

  async function apiGet(action: string, extra: Record<string, string>) {
    const q = new URLSearchParams({ action, scope, tahunAjaran, ...extra });
    const res = await fetch(`${gasUrl}?${q.toString()}`);
    const json = await res.json();
    if (!json.success) throw new Error(json.error || `Gagal ${action}`);
    return json.data;
  }

  async function apiPost(action: string, body: Record<string, any>) {
    const res = await fetch(gasUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action,
        Target_Scope: scope,
        Tahun_Ajaran: tahunAjaran,
        ...body,
      }),
    });
    const json = await res.json();
    if (!json.success) throw new Error(json.error || `Gagal ${action}`);
    return json.data;
  }

  function syncDraftFromRows(rows: AbsensiRow[], tgl: string) {
    const nextDraft: Record<string, { Status: AbsensiRow['Status']; Keterangan: string }> = {};
    siswaList.forEach((s) => {
      const key = String(s.No_Absen);
      const found = rows.find(
        (r) =>
          String(r.Tanggal).slice(0, 10) === tgl &&
          String(r.No_Absen) === key &&
          String(r.Mapel) === identity.mapel
      );
      nextDraft[key] = {
        Status: (found?.Status as AbsensiRow['Status']) || 'H',
        Keterangan: found?.Keterangan || '',
      };
    });
    setDraftStatus(nextDraft);
  }

  async function muatSemua(preserveMsg = false) {
    if (!gasUrl) return;
    setLoading(true);
    if (!preserveMsg) setMsg('');
    try {
      const [jdw, kld, sah, heb, absRows] = await Promise.all([
        apiGet('getJadwalPelajaran', { semester }),
        apiGet('getKalenderPendidikan', {}),
        apiGet('getRekapAbsensiBulanan', {}),
        apiGet('getAnalisisHebHes', {}),
        apiGet('getAbsensiHarian', {}),
      ]);
      const safeAbs = Array.isArray(absRows) ? absRows : [];
      setJadwal(Array.isArray(jdw) ? jdw : []);
      setKaldik(Array.isArray(kld) ? kld : []);
      setRekapSah(Array.isArray(sah) ? sah : []);
      setAnalisis(heb || null);
      setAbsensiTahun(safeAbs);
      syncDraftFromRows(safeAbs, tanggalAbsen);
    } catch (e: any) {
      showError(e.message || 'Gagal memuat data.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setFormJadwal((prev) => ({ ...prev, Mapel: identity.mapel }));
    muatSemua();
  }, [gasUrl, scope, tahunAjaran, semester]);

  useEffect(() => {
    syncDraftFromRows(absensiTahun, tanggalAbsen);
  }, [tanggalAbsen, siswaList, absensiTahun, identity.mapel]);

  function setSemuaHadir() {
    const next: Record<string, { Status: AbsensiRow['Status']; Keterangan: string }> = {};
    siswaList.forEach((s) => {
      next[String(s.No_Absen)] = { Status: 'H', Keterangan: '' };
    });
    setDraftStatus(next);
  }

  async function simpanAbsensi() {
    setLoading(true);
    setMsg('');
    try {
      const items = siswaList.map((s) => {
        const key = String(s.No_Absen);
        const d = draftStatus[key] || { Status: 'H', Keterangan: '' };
        return {
          No_Absen: s.No_Absen,
          Nama_Siswa: s.Nama_Siswa,
          Status: d.Status,
          Keterangan: d.Keterangan,
        };
      });
      await apiPost('saveAbsensiHarian', {
        Tanggal: tanggalAbsen,
        Bulan: tanggalAbsen.slice(0, 7),
        Semester: semester,
        Mapel: identity.mapel,
        Dicatat_Oleh: identity.namaGuru,
        items,
      });
      showSuccess('Absensi harian tersimpan.');
      await muatSemua(true);
    } catch (e: any) {
      showError(e.message || 'Gagal menyimpan absensi.');
    } finally {
      setLoading(false);
    }
  }

  async function tambahJadwal(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      await apiPost('upsertJadwalPelajaran', {
        ...formJadwal,
        Semester: semester,
        Nama_Guru: identity.namaGuru,
        NIP_Atau_NIPPPK: identity.nomor,
      });
      showSuccess('Jadwal pelajaran tersimpan.');
      await muatSemua(true);
    } catch (e: any) {
      showError(e.message || 'Gagal menyimpan jadwal.');
    } finally {
      setLoading(false);
    }
  }

  async function hapusJadwal(id?: string) {
    if (!id) return;
    setLoading(true);
    try {
      await apiPost('deleteJadwalPelajaran', { ID_Jadwal: id });
      showSuccess('Jadwal pelajaran dihapus.');
      await muatSemua(true);
    } catch (e: any) {
      showError(e.message || 'Gagal menghapus jadwal.');
    } finally {
      setLoading(false);
    }
  }

  async function tambahKaldik(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      await apiPost('upsertKalenderPendidikan', {
        ...formKaldik,
        Semester: semester,
      });
      showSuccess('Tanggal kalender pendidikan tersimpan.');
      await muatSemua(true);
    } catch (e: any) {
      showError(e.message || 'Gagal menyimpan kalender pendidikan.');
    } finally {
      setLoading(false);
    }
  }

  async function handleImportExcel(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setMsg('');
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });
      const { items, sheetsUsed } = parseKaldikWorkbook(workbook, semester);
      setImportFileName(file.name);
      setImportSheetsFound(sheetsUsed);
      setImportItems(items);
      setImportProgress(null);
      if (items.length === 0) {
        showError(
          `Tidak ditemukan tanggal kegiatan pada sheet ${sheetsUsed.join(', ') || file.name}. Pastikan terdapat header bulan Indonesia serta kolom TANGGAL dan URAIAN KEGIATAN.`
        );
      } else {
        showSuccess(
          `Berhasil membaca ${items.length} tanggal dari "${file.name}" (${sheetsUsed.join(', ')}). Periksa pratinjau lalu klik Simpan Hasil Impor ke Sheet.`
        );
      }
    } catch (err: any) {
      setImportItems([]);
      setImportFileName('');
      setImportSheetsFound([]);
      showError(err?.message || 'Gagal membaca file Excel Kaldik.');
    } finally {
      e.target.value = '';
    }
  }

  function bersihkanPratinjauImpor() {
    setImportItems([]);
    setImportFileName('');
    setImportSheetsFound([]);
    setImportProgress(null);
  }

  async function simpanHasilImpor() {
    if (importItems.length === 0 || importSaving) return;
    setImportSaving(true);
    setImportProgress({ current: 0, total: importItems.length });
    setMsg('');

    let sukses = 0;
    let gagal = 0;
    let lastError = '';

    try {
      for (let i = 0; i < importItems.length; i++) {
        const item = importItems[i];
        try {
          await apiPost('upsertKalenderPendidikan', {
            Tanggal: item.Tanggal,
            Tahun_Ajaran: tahunAjaran,
            Semester: item.Semester,
            Target_Scope: 'SEMUA',
            Jenis_Hari: item.Jenis_Hari,
            Keterangan: item.Keterangan,
          });
          sukses++;
        } catch (err: any) {
          gagal++;
          lastError = `${item.Tanggal}: ${err?.message || 'Gagal menyimpan'}`;
        }
        setImportProgress({ current: i + 1, total: importItems.length });
      }

      if (gagal > 0) {
        showError(
          `Impor selesai sebagian: ${sukses} berhasil, ${gagal} gagal dari ${importItems.length} tanggal. Terakhir: ${lastError}`
        );
      } else {
        showSuccess(`Impor selesai: ${sukses} / ${importItems.length} tanggal Kaldik berhasil disimpan ke Sheet.`);
        bersihkanPratinjauImpor();
      }
      await muatSemua(true);
    } finally {
      setImportSaving(false);
    }
  }

  async function sahkanBulanIni() {
    if (mode !== 'supervisi') return;
    setLoading(true);
    setMsg('');
    try {
      const hebBulan = analisis?.bulanan.find((b) => b.bulan === bulanSah)?.heb || 0;
      const rekapSiswa = siswaList.map((s) => {
        const rows = absensiTahun.filter((r) => {
          const rScope = String(r.Target_Scope || '').trim();
          const rMapel = String(r.Mapel || '').trim();
          if (rScope && rScope !== scope) return false;
          if (rMapel && rMapel !== identity.mapel) return false;
          return String(r.No_Absen) === String(s.No_Absen) && String(r.Bulan) === bulanSah;
        });
        return {
          No_Absen: s.No_Absen,
          Nama_Siswa: s.Nama_Siswa,
          S: rows.filter((r) => r.Status === 'S').length,
          I: rows.filter((r) => r.Status === 'I').length,
          A: rows.filter((r) => r.Status === 'A').length,
          D: rows.filter((r) => r.Status === 'D').length,
          H: rows.filter((r) => r.Status === 'H').length,
        };
      });
      await apiPost('sahkanAbsensiBulanan', {
        Bulan: bulanSah,
        Semester: semester,
        Mapel: identity.mapel,
        Total_HEB: hebBulan,
        Rekap_JSON: JSON.stringify(rekapSiswa),
        Status_Pengesahan: 'Disahkan',
        Nama_Kepsek: String(pengaturan?.NAMA_KEPSEK || 'Kepala Sekolah'),
        NIP_Kepsek: String(pengaturan?.NIP_KEPSEK || ''),
        Catatan_Kepsek: catatanKepsek,
        key: supervisiKey,
      });
      showSuccess(`Rekap absensi ${bulanSah} berhasil disahkan.`);
      await muatSemua(true);
    } catch (e: any) {
      showError(e.message || 'Gagal mengesahkan rekap absensi.');
    } finally {
      setLoading(false);
    }
  }

  const tahunAjaranOptions = useMemo(() => {
    const set = new Set<string>(TAHUN_AJARAN_DEFAULT_LIST);
    if (tahunAjaran && tahunAjaran.trim()) set.add(tahunAjaran.trim());
    return Array.from(set).sort();
  }, [tahunAjaran]);

  const [startYear, endYear] = tahunAjaran.split('-').map((n) => Number(n) || 2026);
  const daftarBulan = BULAN_TA.map((b) => ({
    ym: `${b.ymOffset === 0 ? startYear : endYear || startYear + 1}-${b.m}`,
    label: b.label,
    sem: b.sem,
  }));

  function formatTanggalSah(raw?: string) {
    if (!raw) return '-';
    const s = String(raw).trim();
    return s.length >= 10 && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : s;
  }

  const scopedAbsensiTahun = useMemo(() => {
    return absensiTahun.filter((r) => {
      const rScope = String(r.Target_Scope || '').trim();
      const rMapel = String(r.Mapel || '').trim();
      if (rScope && rScope !== scope) return false;
      if (rMapel && rMapel !== identity.mapel) return false;
      return true;
    });
  }, [absensiTahun, scope, identity.mapel]);

  const scopedJadwal = useMemo(() => {
    return jadwal.filter((j) => {
      const jScope = String(j.Target_Scope || '').trim();
      if (jScope && jScope !== scope) return false;
      return true;
    });
  }, [jadwal, scope]);

  const rekapSahMap = useMemo(() => {
    const map = new Map<string, RekapBulananRow>();
    rekapSah.forEach((row) => {
      if (String(row.Status_Pengesahan) !== 'Disahkan') return;
      const rScope = String(row.Target_Scope || '').trim();
      const rMapel = String(row.Mapel || '').trim();
      if (rScope && rScope !== scope) return;
      if (rMapel && rMapel !== identity.mapel) return;
      const key = String(row.Bulan);
      const existing = map.get(key);
      const exactMatch = rScope === scope && rMapel === identity.mapel;
      if (!existing || exactMatch) {
        map.set(key, row);
      }
    });
    return map;
  }, [rekapSah, scope, identity.mapel]);

  const selectedBulanInfo = daftarBulan.find((b) => b.ym === bulanSah);
  const selectedBulanSah = rekapSahMap.get(bulanSah) || null;
  const totalBulanDisahkan = daftarBulan.filter((b) => rekapSahMap.has(b.ym)).length;

  const scopedRekapRows = useMemo(() => {
    return siswaList.map((s) => {
      let totS = 0;
      let totI = 0;
      let totA = 0;
      let totD = 0;
      const perBulan = daftarBulan.map((b) => {
        const rows = scopedAbsensiTahun.filter(
          (r) => String(r.No_Absen) === String(s.No_Absen) && String(r.Bulan) === b.ym
        );
        const S = rows.filter((r) => r.Status === 'S').length;
        const I = rows.filter((r) => r.Status === 'I').length;
        const A = rows.filter((r) => r.Status === 'A').length;
        const D = rows.filter((r) => r.Status === 'D').length;
        totS += S;
        totI += I;
        totA += A;
        totD += D;
        return { ym: b.ym, label: b.label, S, I, A, D };
      });
      return {
        No_Absen: s.No_Absen,
        Nama_Siswa: s.Nama_Siswa,
        perBulan,
        totS,
        totI,
        totA,
        totD,
      };
    });
  }, [siswaList, daftarBulan, scopedAbsensiTahun]);

  function csvCell(val: string | number | null | undefined) {
    const s = String(val ?? '');
    if (/[",\r\n]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  }

  async function salinRingkasanArsip() {
    const roleLabel =
      scope === 'KELAS_5'
        ? 'Wali Kelas 5'
        : scope === 'MAPEL_AGAMA'
        ? 'Guru Mapel Agama'
        : 'Guru Mapel Bahasa Bali';
    const statusBulan = selectedBulanSah
      ? `Disahkan ✓ — ${selectedBulanSah.Nama_Kepsek || pengaturan?.NAMA_KEPSEK || 'Kepala Sekolah'} (${formatTanggalSah(selectedBulanSah.Tanggal_Pengesahan)})${selectedBulanSah.Catatan_Kepsek ? ` | Catatan: ${selectedBulanSah.Catatan_Kepsek}` : ''}`
      : 'Draft / Menunggu Pengesahan Kepala Sekolah';

    const lines: string[] = [
      'ARSIP DIGITAL ABSENSI & KALDIK — SD NEGERI 1 DAUH WARU',
      `Tahun Ajaran: ${tahunAjaran} | Semester: ${semester}`,
      `Target_Scope: ${scope} | Mapel: ${identity.mapel}`,
      `Guru (${roleLabel}): ${identity.namaGuru} (${identity.idLabel}: ${identity.nomor})`,
      `Kepala Sekolah: ${pengaturan?.NAMA_KEPSEK || 'Kepala Sekolah'} (NIP. ${pengaturan?.NIP_KEPSEK || '-'})`,
      `Status Pengesahan Bulan ${selectedBulanInfo?.label || bulanSah} (${bulanSah}): ${statusBulan}`,
      `Total Bulan Disahkan: ${totalBulanDisahkan} / ${daftarBulan.length}`,
      '',
      '--- RINGKASAN HEB / HES / ESTIMASI JP ---',
      analisis
        ? `JP/Minggu: ${analisis.totalJpMinggu} | Total HES: ${analisis.totalHes} | Total HEB: ${analisis.totalHeb} | Estimasi JP: ${analisis.totalEstimasiJp} | Penanda Kaldik: ${kaldik.length} tanggal`
        : `Data analisis HEB/HES belum termuat | Penanda Kaldik: ${kaldik.length} tanggal`,
      '',
      '--- RINGKASAN JADWAL PELAJARAN ---',
      ...(scopedJadwal.length > 0
        ? scopedJadwal.map(
            (j) =>
              `- ${j.Hari} | Jam ${j.Jam_Ke} (${j.Jam_Mulai}-${j.Jam_Selesai}) | ${j.Mapel}`
          )
        : ['- Belum ada jadwal tercatat untuk scope ini.']),
      '',
      '--- REKAP ABSENSI AKHIR TAHUN (TOTAL S/I/A) ---',
      ...scopedRekapRows.map((row) => {
        const bln = row.perBulan.find((x) => x.ym === bulanSah);
        const infoBulan = bln ? ` | ${bln.label}: ${bln.S}/${bln.I}/${bln.A}` : '';
        return `${row.No_Absen}. ${row.Nama_Siswa} — Total S/I/A: ${row.totS}/${row.totI}/${row.totA}${infoBulan}`;
      }),
    ];

    const text = lines.join('\n');
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      showSuccess(
        `Ringkasan arsip digital (${scope} • ${identity.mapel} • ${tahunAjaran}) berhasil disalin ke clipboard.`
      );
    } catch {
      showError('Gagal menyalin ringkasan arsip ke clipboard.');
    }
  }

  function unduhCsvRekapKaldik() {
    try {
      const rows: Array<Array<string | number>> = [];
      rows.push(['METADATA ARSIP DIGITAL']);
      rows.push(['Tahun_Ajaran', tahunAjaran]);
      rows.push(['Semester', semester]);
      rows.push(['Target_Scope', scope]);
      rows.push(['Mapel', identity.mapel]);
      rows.push(['Nama_Guru', identity.namaGuru]);
      rows.push([identity.idLabel, identity.nomor]);
      rows.push(['Nama_Kepsek', String(pengaturan?.NAMA_KEPSEK || 'Kepala Sekolah')]);
      rows.push(['NIP_Kepsek', String(pengaturan?.NIP_KEPSEK || '-')]);
      rows.push(['Bulan_Dipilih', `${selectedBulanInfo?.label || bulanSah} (${bulanSah})`]);
      rows.push([
        'Status_Pengesahan_Bulan',
        selectedBulanSah
          ? `Disahkan (${selectedBulanSah.Nama_Kepsek || pengaturan?.NAMA_KEPSEK || 'Kepala Sekolah'} - ${formatTanggalSah(selectedBulanSah.Tanggal_Pengesahan)})`
          : 'Draft / Menunggu Pengesahan Kepsek',
      ]);
      rows.push(['Catatan_Kepsek_Bulan', selectedBulanSah?.Catatan_Kepsek || '']);
      rows.push([]);

      rows.push(['REKAP ABSENSI AKHIR TAHUN PER SISWA (S/I/A)']);
      rows.push([
        'No_Absen',
        'Nama_Siswa',
        ...daftarBulan.map((b) => `${b.label}_${b.ym}`),
        'Total_S',
        'Total_I',
        'Total_A',
        'Total_S_I_A',
      ]);
      scopedRekapRows.forEach((row) => {
        rows.push([
          row.No_Absen,
          row.Nama_Siswa,
          ...row.perBulan.map((b) => (b.S + b.I + b.A > 0 ? `${b.S}/${b.I}/${b.A}` : '-')),
          row.totS,
          row.totI,
          row.totA,
          `${row.totS}/${row.totI}/${row.totA}`,
        ]);
      });
      rows.push([]);

      rows.push(['RINGKASAN HEB HES DAN ESTIMASI JP']);
      rows.push(['JP_Per_Minggu', analisis?.totalJpMinggu ?? 0]);
      rows.push(['Total_HES', analisis?.totalHes ?? 0]);
      rows.push(['Total_HEB', analisis?.totalHeb ?? 0]);
      rows.push(['Total_Estimasi_JP', analisis?.totalEstimasiJp ?? 0]);
      rows.push(['Penanda_Kaldik_Tersimpan', kaldik.length]);
      rows.push(['Bulan', 'Label', 'Semester', 'HES', 'HEB', 'Estimasi_JP']);
      if (analisis?.bulanan?.length) {
        analisis.bulanan.forEach((b) => {
          rows.push([b.bulan, b.label, b.semester, b.hes, b.heb, b.estimasiJp]);
        });
      }
      rows.push([]);

      rows.push(['JADWAL PELAJARAN']);
      rows.push([
        'Hari',
        'Jam_Ke',
        'Jam_Mulai',
        'Jam_Selesai',
        'Mapel',
        'Target_Scope',
        'Nama_Guru',
        identity.idLabel,
      ]);
      scopedJadwal.forEach((j) => {
        rows.push([
          j.Hari,
          j.Jam_Ke,
          j.Jam_Mulai,
          j.Jam_Selesai,
          j.Mapel,
          scope,
          identity.namaGuru,
          identity.nomor,
        ]);
      });
      rows.push([]);

      rows.push(['STATUS PENGESAHAN BULANAN']);
      rows.push([
        'Bulan',
        'Label',
        'Semester',
        'Status',
        'Nama_Kepsek',
        'Tanggal_Pengesahan',
        'Catatan_Kepsek',
      ]);
      daftarBulan.forEach((b) => {
        const sah = rekapSahMap.get(b.ym);
        rows.push([
          b.ym,
          b.label,
          b.sem,
          sah ? 'Disahkan' : 'Draft / Menunggu',
          sah?.Nama_Kepsek || '',
          sah ? formatTanggalSah(sah.Tanggal_Pengesahan) : '',
          sah?.Catatan_Kepsek || '',
        ]);
      });

      const csvContent =
        '\uFEFF' + rows.map((line) => line.map(csvCell).join(',')).join('\r\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const safeTA = tahunAjaran.replace(/[^0-9a-zA-Z-_]/g, '_');
      a.href = url;
      a.download = `Arsip_Absensi_Kaldik_${scope}_${identity.mapel}_${safeTA}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showSuccess(`File CSV arsip digital (${scope} • ${identity.mapel}) berhasil diunduh.`);
    } catch (e: any) {
      showError(e?.message || 'Gagal mengunduh file CSV arsip.');
    }
  }

  return (
    <div className="space-y-4">
      <style>{`
        .print-only { display: none; }
        @media print {
          @page { size: A4 landscape; margin: 10mm; }
          .no-print { display: none !important; }
          .print-only { display: block !important; }
          .print-area { width: 100%; font-size: 10px; border: none !important; padding: 0 !important; }
          .print-avoid-break { break-inside: avoid; page-break-inside: avoid; }
          table { border-collapse: collapse; width: 100%; }
          th, td { border: 1px solid #334155; padding: 3px 4px; }
        }
      `}</style>

      <div className="no-print relative z-20 rounded-xl border border-slate-200 bg-white overflow-visible">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
          <div>
            <div className="text-sm font-semibold text-slate-800">
              {scope === 'KELAS_5'
                ? 'Wali Kelas 5'
                : scope === 'MAPEL_AGAMA'
                ? 'Guru Mapel Agama'
                : 'Guru Mapel Bahasa Bali'}{' '}
              — {identity.namaGuru}
            </div>
            <div className="text-xs text-slate-500">
              {identity.idLabel}: {identity.nomor} • Kepsek: {pengaturan?.NAMA_KEPSEK || '-'}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-800">
              Periode Aktif: {tahunAjaran} • {semester} •{' '}
              {scope === 'KELAS_5' ? scope : `${scope} (${identity.mapel})`}
            </span>
            <button
              type="button"
              onClick={() => muatSemua()}
              disabled={loading || importSaving}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              Segarkan
            </button>
          </div>
        </div>

        <div className="relative z-20 flex flex-wrap items-end justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-3 py-2.5">
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Tahun Ajaran
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  value={showCustomTA ? '__CUSTOM__' : tahunAjaran}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '__CUSTOM__') {
                      setCustomTAInput(tahunAjaran);
                      setShowCustomTA(true);
                    } else {
                      setShowCustomTA(false);
                      setTahunAjaran(val);
                    }
                  }}
                  className="relative z-20 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                >
                  {tahunAjaranOptions.map((ta) => (
                    <option key={ta} value={ta}>
                      {ta}
                    </option>
                  ))}
                  <option value="__CUSTOM__">Lainnya (Ketik Manual)...</option>
                </select>
                {showCustomTA && (
                  <div className="relative z-20 flex items-center gap-1">
                    <input
                      value={customTAInput}
                      onChange={(e) => setCustomTAInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const trimmed = customTAInput.trim();
                          if (/^\d{4}-\d{4}$/.test(trimmed)) {
                            setTahunAjaran(trimmed);
                            setShowCustomTA(false);
                          } else {
                            showError('Format Tahun Ajaran harus YYYY-YYYY (mis. 2031-2032).');
                          }
                        } else if (e.key === 'Escape') {
                          setShowCustomTA(false);
                        }
                      }}
                      placeholder="Mis. 2031-2032"
                      className="w-28 rounded-lg border border-indigo-300 bg-white px-2 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const trimmed = customTAInput.trim();
                        if (/^\d{4}-\d{4}$/.test(trimmed)) {
                          setTahunAjaran(trimmed);
                          setShowCustomTA(false);
                        } else {
                          showError('Format Tahun Ajaran harus YYYY-YYYY (mis. 2031-2032).');
                        }
                      }}
                      className="rounded-lg bg-indigo-600 px-2 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
                    >
                      Pakai
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCustomTA(false)}
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
                    >
                      Batal
                    </button>
                  </div>
                )}
              </div>
            </label>
            <label className="flex flex-col gap-1">
              <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                <span>Semester</span>
                {semesterLockedManual ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSemesterLockedManual(false);
                      const m = Number(tanggalAbsen.slice(5, 7));
                      if (m >= 1 && m <= 12) {
                        setSemester(m >= 7 ? 'Semester 1' : 'Semester 2');
                      }
                    }}
                    className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[9px] font-semibold normal-case tracking-normal text-amber-800 hover:bg-amber-100"
                    title="Klik untuk mengaktifkan sinkronisasi semester otomatis dari tanggal absen"
                  >
                    Manual · Ikuti Tanggal
                  </button>
                ) : (
                  <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[9px] font-semibold normal-case tracking-normal text-emerald-700">
                    Otomatis
                  </span>
                )}
              </span>
              <select
                value={semester}
                onChange={(e) => {
                  setSemesterLockedManual(true);
                  setSemester(e.target.value as 'Semester 1' | 'Semester 2');
                }}
                className="relative z-20 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              >
                <option value="Semester 1">Semester 1</option>
                <option value="Semester 2">Semester 2</option>
              </select>
            </label>
          </div>
          <div className="text-[11px] text-slate-500">
            Jul–Des otomatis Semester 1 · Jan–Jun otomatis Semester 2
          </div>
        </div>
      </div>

      <div className="no-print flex flex-wrap gap-2">
        {mode === 'guru' && (
          <button
            onClick={() => setSubTab('absensi')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
              subTab === 'absensi' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            Absensi Harian
          </button>
        )}
        <button
          onClick={() => setSubTab('rekap')}
          className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
            subTab === 'rekap' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'
          }`}
        >
          Rekap Akhir Tahun & Pengesahan
        </button>
        {mode === 'guru' && (
          <>
            <button
              onClick={() => setSubTab('jadwal')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                subTab === 'jadwal' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              Jadwal Pelajaran
            </button>
            <button
              onClick={() => setSubTab('kaldik')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                subTab === 'kaldik' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              Kalender & HEB/HES
            </button>
          </>
        )}
      </div>

      {msg && (
        <div
          className={`no-print flex items-start justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
            msgType === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          <span>{msg}</span>
          <button
            type="button"
            onClick={clearMsg}
            aria-label="Tutup pesan"
            className="shrink-0 rounded px-1 font-semibold leading-none opacity-70 hover:opacity-100"
          >
            ×
          </button>
        </div>
      )}
      {loading && <div className="no-print text-xs text-slate-500">Memproses...</div>}

      {subTab === 'absensi' && mode === 'guru' && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              type="date"
              value={tanggalAbsen}
              onChange={(e) => {
                const nextDate = e.target.value;
                setTanggalAbsen(nextDate);
                if (!semesterLockedManual) {
                  const m = Number(nextDate.slice(5, 7));
                  if (m >= 1 && m <= 12) {
                    const autoSem: 'Semester 1' | 'Semester 2' =
                      m >= 7 ? 'Semester 1' : 'Semester 2';
                    if (autoSem !== semester) setSemester(autoSem);
                  }
                }
              }}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
            />
            <div className="flex gap-2">
              <button onClick={setSemuaHadir} className="rounded-lg border px-3 py-1.5 text-xs">
                Hadir Semua
              </button>
              <button
                onClick={simpanAbsensi}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white"
              >
                Simpan Absensi
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50">
                <tr>
                  <th className="p-2">No</th>
                  <th className="p-2">Nama Siswa</th>
                  <th className="p-2">Status</th>
                  <th className="p-2">Keterangan</th>
                </tr>
              </thead>
              <tbody>
                {siswaList.map((s, idx) => {
                  const key = String(s.No_Absen);
                  const cur = draftStatus[key] || { Status: 'H', Keterangan: '' };
                  const rowTone =
                    cur.Status === 'H'
                      ? `${idx % 2 === 0 ? 'bg-white' : 'bg-sky-50/45'} border-l-4 border-l-transparent`
                      : STATUS_ROW_CLASS[cur.Status];
                  const badgeTone = STATUS_BADGE_CLASS[cur.Status] || STATUS_BADGE_CLASS.H;
                  return (
                    <tr key={key} className={`border-t transition-colors ${rowTone}`}>
                      <td className="p-2">{s.No_Absen}</td>
                      <td className="p-2 font-medium text-slate-800">{s.Nama_Siswa}</td>
                      <td className="p-2">
                        <select
                          value={cur.Status}
                          onChange={(e) =>
                            setDraftStatus((p) => ({
                              ...p,
                              [key]: { ...cur, Status: e.target.value as any },
                            }))
                          }
                          className={`rounded border px-2 py-1 font-medium focus:outline-none focus:ring-2 ${badgeTone}`}
                        >
                          <option value="H">H (Hadir)</option>
                          <option value="S">S (Sakit)</option>
                          <option value="I">I (Izin)</option>
                          <option value="A">A (Alpha)</option>
                          <option value="D">D (Dispen)</option>
                        </select>
                      </td>
                      <td className="p-2">
                        <input
                          value={cur.Keterangan}
                          onChange={(e) =>
                            setDraftStatus((p) => ({
                              ...p,
                              [key]: { ...cur, Keterangan: e.target.value },
                            }))
                          }
                          placeholder="Opsional"
                          className="w-full rounded border border-slate-200 bg-white/80 px-2 py-1"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'rekap' && (
        <div className="print-area rounded-xl border border-slate-200 bg-white p-4 space-y-4">
          <div className="text-center">
            <div className="text-sm font-bold uppercase">
              Rekapitulasi Absensi Siswa Akhir Tahun (A4 Lanskap)
            </div>
            <div className="text-xs text-slate-600">
              SD Negeri 1 Dauh Waru • Tahun Ajaran {tahunAjaran} • {semester} •{' '}
              {scope === 'KELAS_5' ? scope : `${scope} • ${identity.mapel}`} ({identity.namaGuru} •{' '}
              {identity.idLabel}: {identity.nomor})
            </div>
          </div>

          <div className="no-print space-y-2 rounded-lg border border-indigo-200 bg-indigo-50/45 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-indigo-900">
                Arsip Digital & Cetak (Opsional)
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="rounded border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-700">
                  {tahunAjaran}
                </span>
                <span className="rounded border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-700">
                  {semester}
                </span>
                <span className="rounded border border-indigo-200 bg-white px-2 py-0.5 font-medium text-indigo-800">
                  {scope}
                </span>
                {scope !== 'KELAS_5' && (
                  <span className="rounded border border-sky-200 bg-white px-2 py-0.5 font-medium text-sky-800">
                    {identity.mapel}
                  </span>
                )}
                <span className="rounded border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-700">
                  {identity.idLabel}: {identity.nomor}
                </span>
                <span
                  className={`rounded border px-2 py-0.5 font-medium ${
                    selectedBulanSah
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                      : 'border-amber-300 bg-amber-50 text-amber-800'
                  }`}
                >
                  {selectedBulanInfo?.label || bulanSah}:{' '}
                  {selectedBulanSah ? 'Disahkan ✓' : 'Draft / Menunggu'}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={salinRingkasanArsip}
                className="rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs font-medium text-indigo-800 hover:bg-indigo-50"
              >
                Salin Ringkasan Arsip
              </button>
              <button
                type="button"
                onClick={unduhCsvRekapKaldik}
                className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
              >
                Unduh CSV Rekap & Kaldik
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-900"
              >
                Cetak A4 Lanskap
              </button>
            </div>
          </div>

          <div className="no-print space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                Status Pengesahan per Bulan (Jul–Jun)
              </div>
              <div className="text-[11px] font-medium text-slate-600">
                <span className="text-emerald-700">{totalBulanDisahkan} Disahkan</span> •{' '}
                <span>{daftarBulan.length - totalBulanDisahkan} Draft / Menunggu</span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-12">
              {daftarBulan.map((b) => {
                const sah = rekapSahMap.get(b.ym);
                const isSelected = bulanSah === b.ym;
                const tooltipText = sah
                  ? `Disahkan • ${sah.Nama_Kepsek || pengaturan?.NAMA_KEPSEK || 'Kepala Sekolah'} (${formatTanggalSah(sah.Tanggal_Pengesahan)})${sah.Catatan_Kepsek ? ` — ${sah.Catatan_Kepsek}` : ''}`
                  : 'Draft / Menunggu Pengesahan Kepsek';
                return (
                  <button
                    key={b.ym}
                    type="button"
                    onClick={() => setBulanSah(b.ym)}
                    title={tooltipText}
                    className={`flex flex-col items-center justify-center rounded-lg border px-1.5 py-1.5 text-center transition ${
                      sah
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                    } ${isSelected ? 'ring-2 ring-indigo-400 ring-offset-1' : ''}`}
                  >
                    <span className="text-[11px] font-semibold leading-tight">{b.label}</span>
                    <span className="mt-0.5 text-[10px] leading-tight">
                      {sah ? 'Disahkan ✓' : 'Draft'}
                    </span>
                  </button>
                );
              })}
            </div>

            {mode === 'supervisi' ? (
              <>
                {selectedBulanSah ? (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/80 px-2.5 py-1.5 text-[11px] text-emerald-900">
                    <span className="font-semibold">
                      {selectedBulanInfo?.label || bulanSah} ({bulanSah}): Disahkan ✓
                    </span>{' '}
                    • Oleh:{' '}
                    {selectedBulanSah.Nama_Kepsek || pengaturan?.NAMA_KEPSEK || 'Kepala Sekolah'} •
                    Tanggal: {formatTanggalSah(selectedBulanSah.Tanggal_Pengesahan)}
                    {selectedBulanSah.Catatan_Kepsek
                      ? ` • Catatan: "${selectedBulanSah.Catatan_Kepsek}"`
                      : ''}
                  </div>
                ) : (
                  <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-[11px] text-amber-900">
                    <span className="font-semibold">
                      {selectedBulanInfo?.label || bulanSah} ({bulanSah}): Draft / Menunggu
                      Pengesahan Kepsek
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 border-t border-slate-200/80 pt-2">
                  <select
                    value={bulanSah}
                    onChange={(e) => setBulanSah(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
                  >
                    {daftarBulan.map((b) => (
                      <option key={b.ym} value={b.ym}>
                        {b.label} ({b.ym})
                      </option>
                    ))}
                  </select>
                  <input
                    value={catatanKepsek}
                    onChange={(e) => setCatatanKepsek(e.target.value)}
                    placeholder="Catatan pengesahan Kepala Sekolah..."
                    className="min-w-[220px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                  />
                  <button
                    type="button"
                    onClick={sahkanBulanIni}
                    disabled={loading}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    Sahkan Bulan Ini
                  </button>
                </div>
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-2 border-t border-slate-200/80 pt-2">
                <select
                  value={bulanSah}
                  onChange={(e) => setBulanSah(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
                >
                  {daftarBulan.map((b) => (
                    <option key={b.ym} value={b.ym}>
                      {b.label} ({b.ym})
                    </option>
                  ))}
                </select>
                <div
                  className={`min-w-[220px] flex-1 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                    selectedBulanSah
                      ? 'border-emerald-200 bg-emerald-50/80 text-emerald-900'
                      : 'border-amber-200 bg-amber-50/70 text-amber-900'
                  }`}
                >
                  {selectedBulanSah ? (
                    <>
                      <span className="font-semibold">
                        {selectedBulanInfo?.label || bulanSah} ({bulanSah}): Disahkan ✓
                      </span>{' '}
                      • Oleh:{' '}
                      {selectedBulanSah.Nama_Kepsek || pengaturan?.NAMA_KEPSEK || 'Kepala Sekolah'}{' '}
                      • Tanggal: {formatTanggalSah(selectedBulanSah.Tanggal_Pengesahan)}
                      {selectedBulanSah.Catatan_Kepsek
                        ? ` • Catatan: "${selectedBulanSah.Catatan_Kepsek}"`
                        : ''}
                    </>
                  ) : (
                    <>
                      <span className="font-semibold">
                        {selectedBulanInfo?.label || bulanSah} ({bulanSah}): Draft / Menunggu
                        Pengesahan Kepsek
                      </span>{' '}
                      • Pengesahan resmi dilakukan di Ruang Supervisi Kepala Sekolah.
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11px]">
              <thead className="bg-slate-50">
                <tr>
                  <th className="p-1.5">No</th>
                  <th className="p-1.5">Nama Siswa</th>
                  {daftarBulan.map((b) => (
                    <th key={b.ym} className="p-1.5 text-center">
                      {b.label}
                    </th>
                  ))}
                  <th className="p-1.5 text-center">Total S/I/A</th>
                </tr>
              </thead>
              <tbody>
                {scopedRekapRows.map((row, idx) => (
                  <tr
                    key={String(row.No_Absen)}
                    className={`border-t border-slate-200 transition-colors hover:bg-sky-100/50 ${
                      idx % 2 === 0 ? 'bg-white' : 'bg-sky-50/55'
                    }`}
                  >
                    <td className="p-1.5 text-slate-700">{row.No_Absen}</td>
                    <td className="p-1.5 whitespace-nowrap font-medium text-slate-800">
                      {row.Nama_Siswa}
                    </td>
                    {row.perBulan.map((b) => {
                      const sah = rekapSahMap.has(b.ym);
                      return (
                        <td key={b.ym} className="p-1.5 text-center">
                          {b.S + b.I + b.A > 0 ? `${b.S}/${b.I}/${b.A}` : '-'}
                          {sah ? <span className="ml-0.5 text-emerald-700">✓</span> : null}
                        </td>
                      );
                    })}
                    <td className="p-1.5 text-center font-medium">
                      {row.totS}/{row.totI}/{row.totA}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="print-only print-avoid-break grid grid-cols-2 gap-3 pt-1 text-[10px]">
            <div className="rounded border border-slate-300 p-2">
              <div className="mb-1 font-semibold uppercase">
                Ringkasan Kaldik & HEB/HES ({tahunAjaran})
              </div>
              {analisis ? (
                <div>
                  JP/Minggu: <strong>{analisis.totalJpMinggu}</strong> • Total HES:{' '}
                  <strong>{analisis.totalHes}</strong> • Total HEB:{' '}
                  <strong>{analisis.totalHeb}</strong> • Estimasi JP:{' '}
                  <strong>{analisis.totalEstimasiJp}</strong> • Penanda Kaldik:{' '}
                  <strong>{kaldik.length}</strong> tanggal
                </div>
              ) : (
                <div>Penanda Kaldik tersimpan: {kaldik.length} tanggal</div>
              )}
            </div>
            <div className="rounded border border-slate-300 p-2">
              <div className="mb-1 font-semibold uppercase">
                Ringkasan Jadwal Pelajaran ({scope === 'KELAS_5' ? scope : `${scope} • ${identity.mapel}`})
              </div>
              {scopedJadwal.length > 0 ? (
                <div>
                  {scopedJadwal
                    .slice(0, 12)
                    .map((j) => `${j.Hari} J${j.Jam_Ke} (${j.Jam_Mulai}-${j.Jam_Selesai}) ${j.Mapel}`)
                    .join(' • ')}
                  {scopedJadwal.length > 12 ? ` (+${scopedJadwal.length - 12} sesi lain)` : ''}
                </div>
              ) : (
                <div>Belum ada jadwal tercatat untuk scope ini.</div>
              )}
            </div>
          </div>

          <div className="print-avoid-break rounded border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-[11px] text-slate-700">
            <span className="font-semibold">
              Status Pengesahan Bulan {selectedBulanInfo?.label || bulanSah} ({bulanSah}):
            </span>{' '}
            {selectedBulanSah ? (
              <span className="font-medium text-emerald-800">
                Disahkan ✓ — {selectedBulanSah.Nama_Kepsek || pengaturan?.NAMA_KEPSEK || 'Kepala Sekolah'}{' '}
                ({formatTanggalSah(selectedBulanSah.Tanggal_Pengesahan)})
                {selectedBulanSah.Catatan_Kepsek
                  ? ` • Catatan: ${selectedBulanSah.Catatan_Kepsek}`
                  : ''}
              </span>
            ) : (
              <span className="text-slate-600">Draft / Menunggu Pengesahan Kepala Sekolah</span>
            )}
          </div>

          <div className="print-avoid-break grid grid-cols-2 gap-6 pt-4 text-xs">
            <div className="text-center">
              <div>Mengetahui, Kepala Sekolah</div>
              <div className="h-14" />
              <div className="font-semibold underline">
                {pengaturan?.NAMA_KEPSEK || 'Kepala Sekolah'}
              </div>
              <div>NIP. {pengaturan?.NIP_KEPSEK || '-'}</div>
            </div>
            <div className="text-center">
              <div>{scope === 'KELAS_5' ? 'Wali Kelas 5' : 'Guru Mata Pelajaran'}</div>
              <div className="h-14" />
              <div className="font-semibold underline">{identity.namaGuru}</div>
              <div>
                {identity.idLabel}. {identity.nomor}
              </div>
            </div>
          </div>

          <div className="no-print rounded-lg border border-sky-200 bg-sky-50/60 px-3 py-2 text-[11px] text-sky-900">
            <span className="font-semibold">Kesiapan Naik Kelas (Arsip Digital):</span> Riwayat
            absensi, jadwal, kaldik, dan pengesahan tersimpan per{' '}
            <code className="rounded bg-white/80 px-1 py-0.5 font-mono text-[10px]">
              Tahun_Ajaran
            </code>{' '}
            &amp;{' '}
            <code className="rounded bg-white/80 px-1 py-0.5 font-mono text-[10px]">
              Target_Scope
            </code>{' '}
            di Google Sheets. Di akhir tahun ajaran, cukup duplikat{' '}
            <code className="rounded bg-white/80 px-1 py-0.5 font-mono text-[10px]">
              01_Master_Data_&amp;_Raport
            </code>{' '}
            ke folder arsip Google Drive (opsional cetak PDF/fisik jika diminta) sebelum mengganti
            daftar{' '}
            <code className="rounded bg-white/80 px-1 py-0.5 font-mono text-[10px]">Siswa</code>{' '}
            untuk angkatan baru.
          </div>
        </div>
      )}

      {subTab === 'jadwal' && mode === 'guru' && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <form onSubmit={tambahJadwal} className="grid grid-cols-2 gap-2 md:grid-cols-6">
            <select
              value={formJadwal.Hari}
              onChange={(e) => setFormJadwal({ ...formJadwal, Hari: e.target.value })}
              className="rounded border px-2 py-1.5 text-xs"
            >
              {HARI_LIST.map((h) => (
                <option key={h} value={h}>
                  {h}
                </option>
              ))}
            </select>
            <input
              value={formJadwal.Jam_Ke}
              onChange={(e) => setFormJadwal({ ...formJadwal, Jam_Ke: e.target.value })}
              placeholder="Jam ke"
              className="rounded border px-2 py-1.5 text-xs"
            />
            <input
              value={formJadwal.Jam_Mulai}
              onChange={(e) => setFormJadwal({ ...formJadwal, Jam_Mulai: e.target.value })}
              placeholder="07:30"
              className="rounded border px-2 py-1.5 text-xs"
            />
            <input
              value={formJadwal.Jam_Selesai}
              onChange={(e) => setFormJadwal({ ...formJadwal, Jam_Selesai: e.target.value })}
              placeholder="08:05"
              className="rounded border px-2 py-1.5 text-xs"
            />
            <input
              value={formJadwal.Mapel}
              onChange={(e) => setFormJadwal({ ...formJadwal, Mapel: e.target.value })}
              placeholder="Mapel"
              className="rounded border px-2 py-1.5 text-xs"
            />
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white"
            >
              Tambah
            </button>
          </form>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50">
                <tr>
                  <th className="p-2">Hari</th>
                  <th className="p-2">Jam</th>
                  <th className="p-2">Waktu</th>
                  <th className="p-2">Mapel</th>
                  <th className="p-2">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {scopedJadwal.map((j, i) => (
                  <tr
                    key={j.ID_Jadwal || i}
                    className={`border-t border-slate-200 transition-colors hover:bg-sky-100/50 ${
                      i % 2 === 0 ? 'bg-white' : 'bg-sky-50/55'
                    }`}
                  >
                    <td className="p-2 font-medium text-slate-800">{j.Hari}</td>
                    <td className="p-2">{j.Jam_Ke}</td>
                    <td className="p-2">
                      {j.Jam_Mulai} - {j.Jam_Selesai}
                    </td>
                    <td className="p-2">{j.Mapel}</td>
                    <td className="p-2">
                      <button
                        onClick={() => hapusJadwal(j.ID_Jadwal)}
                        className="text-rose-600 hover:underline"
                      >
                        Hapus
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'kaldik' && mode === 'guru' && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
          <div className="flex flex-wrap items-start gap-2">
            <form onSubmit={tambahKaldik} className="grid flex-1 grid-cols-1 gap-2 md:grid-cols-5">
              <input
                type="date"
                value={formKaldik.Tanggal}
                onChange={(e) => setFormKaldik({ ...formKaldik, Tanggal: e.target.value })}
                className="rounded border px-2 py-1.5 text-xs"
              />
              <select
                value={formKaldik.Target_Scope}
                onChange={(e) => setFormKaldik({ ...formKaldik, Target_Scope: e.target.value as any })}
                className="rounded border px-2 py-1.5 text-xs"
              >
                <option value="SEMUA">SEMUA</option>
                <option value={scope}>{scope}</option>
              </select>
              <select
                value={formKaldik.Jenis_Hari}
                onChange={(e) => setFormKaldik({ ...formKaldik, Jenis_Hari: e.target.value as any })}
                className="rounded border px-2 py-1.5 text-xs"
              >
                <option value="HEB">HEB</option>
                <option value="HES_NON_KBM">HES_NON_KBM</option>
                <option value="LIBUR_NASIONAL">LIBUR_NASIONAL</option>
                <option value="LIBUR_BALI">LIBUR_BALI</option>
                <option value="LIBUR_SEMESTER">LIBUR_SEMESTER</option>
                <option value="EVALUASI">EVALUASI</option>
              </select>
              <input
                value={formKaldik.Keterangan}
                onChange={(e) => setFormKaldik({ ...formKaldik, Keterangan: e.target.value })}
                placeholder="Keterangan (mis. Galungan)"
                className="rounded border px-2 py-1.5 text-xs"
              />
              <button
                type="submit"
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white"
              >
                Simpan Kaldik
              </button>
            </form>
            <div className="shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept=".xls,.xlsx,.csv"
                onChange={handleImportExcel}
                className="hidden"
              />
              <button
                type="button"
                disabled={importSaving}
                onClick={() => fileInputRef.current?.click()}
                className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
              >
                Impor Excel Kaldik
              </button>
            </div>
          </div>

          {importItems.length > 0 && (
            <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50/40 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-slate-700">
                  <span className="font-semibold text-emerald-900">
                    Pratinjau Impor: {importItems.length} tanggal
                  </span>{' '}
                  dari <span className="font-medium">{importFileName}</span>
                  {importSheetsFound.length > 0 ? ` (${importSheetsFound.join(', ')})` : ''}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={importSaving}
                    onClick={bersihkanPratinjauImpor}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={importSaving}
                    onClick={simpanHasilImpor}
                    className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {importSaving && importProgress
                      ? `Menyimpan ${importProgress.current} / ${importProgress.total}...`
                      : 'Simpan Hasil Impor ke Sheet'}
                  </button>
                </div>
              </div>

              {importProgress && (
                <div className="space-y-1">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-emerald-100">
                    <div
                      className="h-full bg-emerald-600 transition-all"
                      style={{
                        width: `${Math.round((importProgress.current / importProgress.total) * 100)}%`,
                      }}
                    />
                  </div>
                  <div className="text-[11px] text-emerald-800">
                    Progres penyimpanan: {importProgress.current} / {importProgress.total} tanggal
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-1.5 text-[11px]">
                {(['LIBUR_SEMESTER', 'LIBUR_BALI', 'LIBUR_NASIONAL', 'EVALUASI', 'HES_NON_KBM', 'HEB'] as const).map(
                  (jenis) => {
                    const count = importItems.filter((x) => x.Jenis_Hari === jenis).length;
                    if (count === 0) return null;
                    return (
                      <span
                        key={jenis}
                        className={`rounded border px-2 py-0.5 font-medium ${JENIS_HARI_BADGE_CLASS[jenis]}`}
                      >
                        {jenis}: {count}
                      </span>
                    );
                  }
                )}
              </div>

              <div className="max-h-56 overflow-y-auto rounded border border-slate-200 bg-white">
                <table className="w-full text-left text-[11px]">
                  <thead className="sticky top-0 bg-slate-50">
                    <tr>
                      <th className="p-1.5">Tanggal</th>
                      <th className="p-1.5">Semester</th>
                      <th className="p-1.5">Jenis Hari</th>
                      <th className="p-1.5">Keterangan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {importItems.map((it, idx) => (
                      <tr
                        key={it.Tanggal}
                        className={`border-t border-slate-200 ${
                          it.Jenis_Hari !== 'HEB'
                            ? idx % 2 === 0
                              ? 'border-l-4 border-l-amber-300 bg-amber-50/25'
                              : 'border-l-4 border-l-amber-300 bg-amber-50/45'
                            : idx % 2 === 0
                            ? 'border-l-4 border-l-transparent bg-white'
                            : 'border-l-4 border-l-transparent bg-sky-50/55'
                        }`}
                      >
                        <td className="whitespace-nowrap p-1.5 font-mono text-slate-800">
                          {it.Tanggal}
                        </td>
                        <td className="whitespace-nowrap p-1.5">{it.Semester}</td>
                        <td className="whitespace-nowrap p-1.5">
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${JENIS_HARI_BADGE_CLASS[it.Jenis_Hari]}`}
                          >
                            {it.Jenis_Hari}
                          </span>
                        </td>
                        <td className="p-1.5">{it.Keterangan}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {analisis && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-3 text-xs font-medium">
                <span className="rounded bg-slate-100 px-2.5 py-1">
                  JP/Minggu: {analisis.totalJpMinggu}
                </span>
                <span className="rounded bg-sky-50 px-2.5 py-1 text-sky-800">
                  Total HES: {analisis.totalHes}
                </span>
                <span className="rounded bg-emerald-50 px-2.5 py-1 text-emerald-800">
                  Total HEB: {analisis.totalHeb}
                </span>
                <span className="rounded bg-amber-50 px-2.5 py-1 text-amber-800">
                  Estimasi JP: {analisis.totalEstimasiJp}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="p-2">Bulan</th>
                      <th className="p-2">Semester</th>
                      <th className="p-2 text-center">HES</th>
                      <th className="p-2 text-center">HEB</th>
                      <th className="p-2 text-center">Estimasi JP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {analisis.bulanan.map((b, idx) => {
                      const isSem2 = String(b.semester).toLowerCase().includes('2');
                      const isNonHebMonth = b.heb === 0 && b.hes > 0;
                      const rowClass = isNonHebMonth
                        ? 'border-l-4 border-l-amber-300 bg-amber-50/40'
                        : isSem2
                        ? idx % 2 === 0
                          ? 'border-l-4 border-l-indigo-300 bg-indigo-50/25'
                          : 'border-l-4 border-l-indigo-300 bg-indigo-50/55'
                        : idx % 2 === 0
                        ? 'border-l-4 border-l-transparent bg-white'
                        : 'border-l-4 border-l-transparent bg-sky-50/55';
                      return (
                        <tr
                          key={b.bulan}
                          className={`border-t border-slate-200 transition-colors hover:bg-sky-100/50 ${rowClass}`}
                        >
                          <td className="p-2 font-medium text-slate-800">
                            {b.label} ({b.bulan})
                          </td>
                          <td className="p-2 text-slate-700">{b.semester}</td>
                          <td className="p-2 text-center text-slate-800">{b.hes}</td>
                          <td className="p-2 text-center font-medium text-slate-800">{b.heb}</td>
                          <td className="p-2 text-center font-medium text-slate-800">
                            {b.estimasiJp}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="text-xs text-slate-600">Penanda tersimpan: {kaldik.length} tanggal.</div>
        </div>
      )}
    </div>
  );
};
