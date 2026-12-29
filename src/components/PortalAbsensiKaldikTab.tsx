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

const DEFAULT_KEPSEK_NAME = 'Yuliana, S.Pd., M.Pd.';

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

const MAX_KALDIK_RANGE_DAYS = 366;

function parseIsoUtc(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '').trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const utc = Date.UTC(y, mo - 1, d);
  const dt = new Date(utc);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return utc;
}

function buildDateRange(
  startIso: string,
  endIso: string,
  skipWeekend: boolean
): {
  valid: boolean;
  invalidOrder: boolean;
  exceedsLimit: boolean;
  totalSpan: number;
  skippedWeekend: number;
  dates: string[];
} {
  const startMs = parseIsoUtc(startIso);
  const endMs = parseIsoUtc(endIso);
  if (startMs === null || endMs === null) {
    return {
      valid: false,
      invalidOrder: false,
      exceedsLimit: false,
      totalSpan: 0,
      skippedWeekend: 0,
      dates: [],
    };
  }
  if (endMs < startMs) {
    return {
      valid: false,
      invalidOrder: true,
      exceedsLimit: false,
      totalSpan: 0,
      skippedWeekend: 0,
      dates: [],
    };
  }
  const dayMs = 86_400_000;
  const totalSpan = Math.floor((endMs - startMs) / dayMs) + 1;
  if (totalSpan > MAX_KALDIK_RANGE_DAYS) {
    return {
      valid: false,
      invalidOrder: false,
      exceedsLimit: true,
      totalSpan,
      skippedWeekend: 0,
      dates: [],
    };
  }

  const dates: string[] = [];
  let skippedWeekend = 0;
  const cursor = new Date(startMs);
  for (let i = 0; i < totalSpan; i++) {
    const dow = cursor.getUTCDay();
    if (skipWeekend && (dow === 0 || dow === 6)) {
      skippedWeekend++;
    } else {
      dates.push(cursor.toISOString().slice(0, 10));
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return {
    valid: dates.length > 0,
    invalidOrder: false,
    exceedsLimit: false,
    totalSpan,
    skippedWeekend,
    dates,
  };
}

function inferSemesterFromIso(iso: string): 'Semester 1' | 'Semester 2' {
  const month = Number(String(iso || '').slice(5, 7));
  return month >= 7 && month <= 12 ? 'Semester 1' : 'Semester 2';
}

const HARI_INDO_UTC = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

function normalizeKaldikDate(raw: unknown): string {
  const s = String(raw || '').trim();
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : s;
}

function formatTanggalID(raw?: unknown): string {
  const s = String(raw || '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return s || '-';
}

function getNamaHariIndo(iso: string): string {
  const ms = parseIsoUtc(normalizeKaldikDate(iso));
  if (ms === null) return '-';
  return HARI_INDO_UTC[new Date(ms).getUTCDay()] || '-';
}

function isLiburJenisHari(jenis: KaldikRow['Jenis_Hari'] | string): boolean {
  return (
    jenis === 'LIBUR_SEMESTER' ||
    jenis === 'LIBUR_BALI' ||
    jenis === 'LIBUR_NASIONAL'
  );
}

const JENIS_HARI_OPTIONS: KaldikRow['Jenis_Hari'][] = [
  'HEB',
  'HES_NON_KBM',
  'LIBUR_NASIONAL',
  'LIBUR_BALI',
  'LIBUR_SEMESTER',
  'EVALUASI',
];

const JADWAL_DAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat'] as const;

type MatrixBreakKey = 'b1' | 'b2';

interface PembiasaanItemConfig {
  label: string;
  active: boolean;
}

interface BreakRowConfig {
  key: MatrixBreakKey;
  startStr: string;
  endStr: string;
  label: string;
  active: boolean;
}

interface MatrixSlotConfig {
  key: string;
  startStr: string;
  endStr: string;
  jamKe: string;
}

interface JadwalUiConfig {
  menitPerJp: number;
  pembiasaanActive: boolean;
  pembiasaanStart: string;
  pembiasaanEnd: string;
  pembiasaanByDay: Record<(typeof JADWAL_DAYS)[number], PembiasaanItemConfig>;
  breaks: BreakRowConfig[];
  slots: MatrixSlotConfig[];
  targetJpByMapel: Record<string, number>;
  hideDiffWhenNoTarget: boolean;
  jpOverrideBySlot: Record<string, number>;
}

const DEFAULT_JADWAL_SLOTS: MatrixSlotConfig[] = [
  { key: 's1', startStr: '07:30', endStr: '08:40', jamKe: '1-2' },
  { key: 's2', startStr: '08:40', endStr: '09:15', jamKe: '3' },
  { key: 's3', startStr: '09:30', endStr: '10:40', jamKe: '4-5' },
  { key: 's4', startStr: '10:40', endStr: '11:15', jamKe: '6' },
  { key: 's5', startStr: '11:30', endStr: '12:40', jamKe: '7-8' },
];

const DEFAULT_JADWAL_BREAKS: BreakRowConfig[] = [
  { key: 'b1', startStr: '09:15', endStr: '09:30', label: 'ISTIRAHAT', active: true },
  { key: 'b2', startStr: '11:15', endStr: '11:30', label: 'ISTIRAHAT', active: true },
];

function createDefaultTargetJpMap(): Record<string, number> {
  return {
    'Bhs. Indonesia': 6,
    MATEMATIKA: 5,
    IPAS: 5,
    PKn: 4,
    'AGAMA Bp': 3,
    PJOK: 3,
    'Seni Rupa': 3,
    'Bhs. Bali': 2,
    'Bhs. Inggris': 2,
    'Koding & Kecerdasan Artifisial': 2,
    Kokurikuler: 5,
  };
}

function createDefaultJadwalUiConfig(): JadwalUiConfig {
  return {
    menitPerJp: 35,
    pembiasaanActive: true,
    pembiasaanStart: '07:00',
    pembiasaanEnd: '07:30',
    pembiasaanByDay: {
      Senin: { label: 'Upacara Bendera', active: true },
      Selasa: { label: '* Literasi (Gelis Mesari)', active: true },
      Rabu: { label: 'Senam', active: true },
      Kamis: { label: '* Literasi (Gelis Mesari)', active: true },
      Jumat: { label: "* Jum'at Berseri", active: true },
    },
    breaks: DEFAULT_JADWAL_BREAKS.map((b) => ({ ...b })),
    slots: DEFAULT_JADWAL_SLOTS.map((s) => ({ ...s })),
    targetJpByMapel: createDefaultTargetJpMap(),
    hideDiffWhenNoTarget: true,
    jpOverrideBySlot: {},
  };
}

function getJadwalUiStorageKey(tahunAjaran: string, scope: PortalScope): string {
  return `jadwal_ui_cfg_v1:${tahunAjaran}:${scope}`;
}

function loadJadwalUiConfig(tahunAjaran: string, scope: PortalScope): JadwalUiConfig {
  const def = createDefaultJadwalUiConfig();
  try {
    const raw = window.localStorage.getItem(getJadwalUiStorageKey(tahunAjaran, scope));
    if (!raw) return def;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return def;

    const menit = Number(parsed.menitPerJp);
    const pembiasaanByDay = { ...def.pembiasaanByDay };
    if (parsed.pembiasaanByDay && typeof parsed.pembiasaanByDay === 'object') {
      JADWAL_DAYS.forEach((day) => {
        const item = parsed.pembiasaanByDay[day];
        if (item && typeof item === 'object') {
          pembiasaanByDay[day] = {
            label: typeof item.label === 'string' ? item.label : def.pembiasaanByDay[day].label,
            active: typeof item.active === 'boolean' ? item.active : true,
          };
        }
      });
    }

    const breaks =
      Array.isArray(parsed.breaks) && parsed.breaks.length === 2
        ? def.breaks.map((db) => {
            const found = parsed.breaks.find((x: any) => x && x.key === db.key);
            if (!found) return db;
            return {
              key: db.key,
              startStr: typeof found.startStr === 'string' ? found.startStr : db.startStr,
              endStr: typeof found.endStr === 'string' ? found.endStr : db.endStr,
              label: typeof found.label === 'string' ? found.label : db.label,
              active: typeof found.active === 'boolean' ? found.active : db.active,
            };
          })
        : def.breaks;

    const slots =
      Array.isArray(parsed.slots) && parsed.slots.length === 5
        ? def.slots.map((ds) => {
            const found = parsed.slots.find((x: any) => x && x.key === ds.key);
            if (!found) return ds;
            return {
              key: ds.key,
              startStr: typeof found.startStr === 'string' ? found.startStr : ds.startStr,
              endStr: typeof found.endStr === 'string' ? found.endStr : ds.endStr,
              jamKe: typeof found.jamKe === 'string' ? found.jamKe : ds.jamKe,
            };
          })
        : def.slots;

    const targetJpByMapel: Record<string, number> =
      parsed.targetJpByMapel && typeof parsed.targetJpByMapel === 'object'
        ? Object.fromEntries(
            Object.entries(parsed.targetJpByMapel)
              .filter(([, v]) => Number.isFinite(Number(v)) && Number(v) >= 0)
              .map(([k, v]) => [k, Number(v)])
          )
        : def.targetJpByMapel;

    const jpOverrideBySlot: Record<string, number> =
      parsed.jpOverrideBySlot && typeof parsed.jpOverrideBySlot === 'object'
        ? Object.fromEntries(
            Object.entries(parsed.jpOverrideBySlot)
              .filter(([, v]) => Number.isFinite(Number(v)) && Number(v) >= 0)
              .map(([k, v]) => [k, Number(v)])
          )
        : {};

    return {
      menitPerJp: Number.isFinite(menit) && menit >= 5 && menit <= 120 ? menit : 35,
      pembiasaanActive:
        typeof parsed.pembiasaanActive === 'boolean' ? parsed.pembiasaanActive : true,
      pembiasaanStart:
        typeof parsed.pembiasaanStart === 'string' ? parsed.pembiasaanStart : def.pembiasaanStart,
      pembiasaanEnd:
        typeof parsed.pembiasaanEnd === 'string' ? parsed.pembiasaanEnd : def.pembiasaanEnd,
      pembiasaanByDay,
      breaks,
      slots,
      targetJpByMapel,
      hideDiffWhenNoTarget:
        typeof parsed.hideDiffWhenNoTarget === 'boolean' ? parsed.hideDiffWhenNoTarget : true,
      jpOverrideBySlot,
    };
  } catch {
    return def;
  }
}

function getSlotOverrideKey(row: Pick<JadwalRow, 'ID_Jadwal' | 'Hari' | 'Jam_Mulai' | 'Jam_Selesai' | 'Mapel'>): string {
  if (row.ID_Jadwal && String(row.ID_Jadwal).trim()) return `id:${String(row.ID_Jadwal).trim()}`;
  return `slot:${normalizeHariStr(row.Hari)}|${formatTimeColon(row.Jam_Mulai)}|${formatTimeColon(row.Jam_Selesai)}|${String(row.Mapel || '').trim().toLowerCase()}`;
}

interface TemplateJadwalSlot {
  Hari: (typeof JADWAL_DAYS)[number];
  Jam_Ke: string;
  Jam_Mulai: string;
  Jam_Selesai: string;
  Mapel: string;
}

const TEMPLATE_JADWAL_KELAS_5: TemplateJadwalSlot[] = [
  { Hari: 'Senin', Jam_Ke: '1-3', Jam_Mulai: '07:30', Jam_Selesai: '09:15', Mapel: 'Bhs. Indonesia' },
  { Hari: 'Senin', Jam_Ke: '4-6', Jam_Mulai: '09:30', Jam_Selesai: '11:15', Mapel: 'AGAMA Bp' },
  {
    Hari: 'Senin',
    Jam_Ke: '7-8',
    Jam_Mulai: '11:30',
    Jam_Selesai: '12:40',
    Mapel: 'Koding & Kecerdasan Artifisial',
  },
  { Hari: 'Selasa', Jam_Ke: '1-3', Jam_Mulai: '07:30', Jam_Selesai: '09:15', Mapel: 'PJOK' },
  { Hari: 'Selasa', Jam_Ke: '4-6', Jam_Mulai: '09:30', Jam_Selesai: '11:15', Mapel: 'IPAS' },
  { Hari: 'Selasa', Jam_Ke: '7-8', Jam_Mulai: '11:30', Jam_Selesai: '12:40', Mapel: 'Bhs. Inggris' },
  { Hari: 'Rabu', Jam_Ke: '1-3', Jam_Mulai: '07:30', Jam_Selesai: '09:15', Mapel: 'MATEMATIKA' },
  { Hari: 'Rabu', Jam_Ke: '4-6', Jam_Mulai: '09:30', Jam_Selesai: '11:15', Mapel: 'PKn' },
  { Hari: 'Rabu', Jam_Ke: '7-8', Jam_Mulai: '11:30', Jam_Selesai: '12:40', Mapel: 'IPAS' },
  { Hari: 'Kamis', Jam_Ke: '1-2', Jam_Mulai: '07:30', Jam_Selesai: '08:40', Mapel: 'MATEMATIKA' },
  { Hari: 'Kamis', Jam_Ke: '3', Jam_Mulai: '08:40', Jam_Selesai: '09:15', Mapel: 'PKn' },
  { Hari: 'Kamis', Jam_Ke: '4-5', Jam_Mulai: '09:30', Jam_Selesai: '10:40', Mapel: 'Bhs. Bali' },
  { Hari: 'Kamis', Jam_Ke: '6-8', Jam_Mulai: '10:40', Jam_Selesai: '12:40', Mapel: 'Seni Rupa' },
  { Hari: 'Jumat', Jam_Ke: '1-3', Jam_Mulai: '07:30', Jam_Selesai: '09:15', Mapel: 'Bhs. Indonesia' },
  { Hari: 'Jumat', Jam_Ke: '4-8', Jam_Mulai: '09:30', Jam_Selesai: '12:40', Mapel: 'Kokurikuler' },
];

const MAPEL_CANONICAL_META: Array<{
  canonical: string;
  targetJp: number;
  cellClass: string;
  badgeClass: string;
  match: (norm: string) => boolean;
}> = [
  {
    canonical: 'Bhs. Indonesia',
    targetJp: 6,
    cellClass: 'bg-rose-50 text-rose-950 border-rose-300',
    badgeClass: 'bg-rose-100 text-rose-900 border-rose-300',
    match: (n) => n.includes('indonesia'),
  },
  {
    canonical: 'MATEMATIKA',
    targetJp: 5,
    cellClass: 'bg-blue-50 text-blue-950 border-blue-300',
    badgeClass: 'bg-blue-100 text-blue-900 border-blue-300',
    match: (n) => n.includes('matematika') || n === 'mtk',
  },
  {
    canonical: 'IPAS',
    targetJp: 5,
    cellClass: 'bg-emerald-50 text-emerald-950 border-emerald-300',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    match: (n) => n.includes('ipas') || n === 'ipa',
  },
  {
    canonical: 'PKn',
    targetJp: 4,
    cellClass: 'bg-indigo-50 text-indigo-950 border-indigo-300',
    badgeClass: 'bg-indigo-100 text-indigo-900 border-indigo-300',
    match: (n) => n.includes('pkn') || n.includes('ppkn') || n.includes('pancasila'),
  },
  {
    canonical: 'AGAMA Bp',
    targetJp: 3,
    cellClass: 'bg-amber-50 text-amber-950 border-amber-300',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
    match: (n) => n.includes('agama') || n.includes('pabp') || n.includes('pah'),
  },
  {
    canonical: 'PJOK',
    targetJp: 3,
    cellClass: 'bg-lime-50 text-lime-950 border-lime-300',
    badgeClass: 'bg-lime-100 text-lime-900 border-lime-300',
    match: (n) => n.includes('pjok') || n.includes('penjas') || n.includes('olahraga'),
  },
  {
    canonical: 'Seni Rupa',
    targetJp: 3,
    cellClass: 'bg-fuchsia-50 text-fuchsia-950 border-fuchsia-300',
    badgeClass: 'bg-fuchsia-100 text-fuchsia-900 border-fuchsia-300',
    match: (n) => n.includes('seni'),
  },
  {
    canonical: 'Bhs. Bali',
    targetJp: 2,
    cellClass: 'bg-orange-50 text-orange-950 border-orange-300',
    badgeClass: 'bg-orange-100 text-orange-900 border-orange-300',
    match: (n) => n.includes('bali'),
  },
  {
    canonical: 'Bhs. Inggris',
    targetJp: 2,
    cellClass: 'bg-cyan-50 text-cyan-950 border-cyan-300',
    badgeClass: 'bg-cyan-100 text-cyan-900 border-cyan-300',
    match: (n) => n.includes('inggris'),
  },
  {
    canonical: 'Koding & Kecerdasan Artifisial',
    targetJp: 2,
    cellClass: 'bg-violet-50 text-violet-950 border-violet-300',
    badgeClass: 'bg-violet-100 text-violet-900 border-violet-300',
    match: (n) => n.includes('koding') || n.includes('coding') || n.includes('artifisial') || n === 'kka',
  },
  {
    canonical: 'Kokurikuler',
    targetJp: 5,
    cellClass: 'bg-teal-50 text-teal-950 border-teal-300',
    badgeClass: 'bg-teal-100 text-teal-900 border-teal-300',
    match: (n) => n.includes('kokurikuler') || n.includes('p5'),
  },
];

function getMapelMeta(rawMapel: string) {
  const norm = String(rawMapel || '').toLowerCase().replace(/_/g, ' ').trim();
  const found = MAPEL_CANONICAL_META.find((m) => m.match(norm));
  if (found) return found;
  return {
    canonical: String(rawMapel || 'Lainnya').trim() || 'Lainnya',
    targetJp: 0,
    cellClass: 'bg-slate-50 text-slate-900 border-slate-300',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
    match: () => false,
  };
}

function isMapelMatchingScope(rawMapel: string, activeScope: PortalScope): boolean {
  if (activeScope === 'KELAS_5') return true;
  const norm = String(rawMapel || '').toLowerCase().replace(/_/g, ' ').trim();
  if (activeScope === 'MAPEL_AGAMA') {
    return norm.includes('agama') || norm.includes('pabp') || norm.includes('pah');
  }
  if (activeScope === 'MAPEL_BALI') {
    return norm.includes('bali');
  }
  return true;
}

function normalizeHariStr(raw: string): string {
  const h = String(raw || '').trim().toLowerCase();
  if (h.startsWith('sen')) return 'Senin';
  if (h.startsWith('sel')) return 'Selasa';
  if (h.startsWith('rab')) return 'Rabu';
  if (h.startsWith('kam')) return 'Kamis';
  if (h.startsWith('jum')) return 'Jumat';
  if (h.startsWith('sab')) return 'Sabtu';
  return String(raw || '').trim();
}

function parseTimeToMinutes(raw: string): number | null {
  const s = String(raw || '').trim().replace('.', ':');
  const m = /^(\d{1,2}):(\d{2})/.exec(s);
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (!Number.isFinite(hh) || !Number.isFinite(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return null;
  }
  return hh * 60 + mm;
}

function formatTimeDot(raw: string): string {
  const s = String(raw || '').trim().replace(':', '.');
  const m = /^(\d{1,2})\.(\d{2})/.exec(s);
  if (!m) return String(raw || '').trim();
  return `${m[1].padStart(2, '0')}.${m[2]}`;
}

function formatTimeColon(raw: string): string {
  const s = String(raw || '').trim().replace('.', ':');
  const m = /^(\d{1,2}):(\d{2})/.exec(s);
  if (!m) return String(raw || '').trim();
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}

function calcEffectiveMinutes(
  startRaw: string,
  endRaw: string,
  activeBreaks?: BreakRowConfig[]
): number {
  const start = parseTimeToMinutes(startRaw);
  const end = parseTimeToMinutes(endRaw);
  if (start === null || end === null || end <= start) return 0;
  let total = end - start;
  const brList = activeBreaks ?? DEFAULT_JADWAL_BREAKS;
  for (const br of brList) {
    if (!br.active) continue;
    const bs = parseTimeToMinutes(br.startStr);
    const be = parseTimeToMinutes(br.endStr);
    if (bs === null || be === null || be <= bs) continue;
    const overlap = Math.min(end, be) - Math.max(start, bs);
    if (overlap > 0) total -= overlap;
  }
  return Math.max(0, total);
}

function calcEffectiveJp(
  startRaw: string,
  endRaw: string,
  activeBreaks?: BreakRowConfig[],
  menitPerJp = 35
): number {
  const mins = calcEffectiveMinutes(startRaw, endRaw, activeBreaks);
  const unit = Number.isFinite(menitPerJp) && menitPerJp > 0 ? menitPerJp : 35;
  if (mins <= 0) return 0;
  const raw = mins / unit;
  const nearest = Math.round(raw);
  return Math.abs(raw - nearest) < 0.06 ? nearest : Math.round(raw * 10) / 10;
}

function formatJpVal(jp: number): string {
  if (!Number.isFinite(jp) || jp === 0) return '0';
  return Number.isInteger(jp) ? String(jp) : jp.toFixed(1);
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
    Jam_Ke: '1-2',
    Jam_Mulai: '07:30',
    Jam_Selesai: '08:40',
    Mapel: '',
    Keterangan: '',
  });
  const [jadwalConfig, setJadwalConfig] = useState<JadwalUiConfig>(() =>
    loadJadwalUiConfig('2026-2027', scope)
  );
  const [jpManualInput, setJpManualInput] = useState<string>('');
  const [jpManualEdited, setJpManualEdited] = useState(false);
  const [editingJadwalId, setEditingJadwalId] = useState<string | null>(null);
  const [confirmDeleteJadwalId, setConfirmDeleteJadwalId] = useState<string | null>(null);
  const [confirmDeleteExtraKey, setConfirmDeleteExtraKey] = useState<string | null>(null);
  const [showConfirmTemplateJadwal, setShowConfirmTemplateJadwal] = useState(false);
  const [replaceExistingTemplate, setReplaceExistingTemplate] = useState(false);
  const [templateSaving, setTemplateSaving] = useState(false);
  const [templateProgress, setTemplateProgress] = useState<{
    current: number;
    total: number;
    phase: string;
  } | null>(null);
  const [showKodingKls6Note, setShowKodingKls6Note] = useState(false);
  const [showRawJadwalList, setShowRawJadwalList] = useState(false);
  const [fokusScopeJadwal, setFokusScopeJadwal] = useState(false);
  const [editTargetJpMode, setEditTargetJpMode] = useState(false);
  const [activeMatrixEditor, setActiveMatrixEditor] = useState<
    | null
    | { kind: 'pembiasaan'; focusDay?: (typeof JADWAL_DAYS)[number] }
    | { kind: 'break'; key: MatrixBreakKey }
    | { kind: 'slot'; key: string }
  >(null);
  const [editorSlotDraft, setEditorSlotDraft] = useState({
    startStr: '07:30',
    endStr: '08:40',
    jamKe: '1-2',
    label: '',
    active: true,
  });
  const jadwalFormRef = useRef<HTMLFormElement | null>(null);

  const [formKaldik, setFormKaldik] = useState({
    Tanggal: new Date().toISOString().slice(0, 10),
    Target_Scope: 'SEMUA' as 'SEMUA' | PortalScope,
    Jenis_Hari: 'LIBUR_BALI' as KaldikRow['Jenis_Hari'],
    Keterangan: '',
  });
  const [useRangeKaldik, setUseRangeKaldik] = useState(false);
  const [tanggalAkhirKaldik, setTanggalAkhirKaldik] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [lewatiWeekendKaldik, setLewatiWeekendKaldik] = useState(false);
  const [rangeSaving, setRangeSaving] = useState(false);
  const [rangeProgress, setRangeProgress] = useState<{ current: number; total: number } | null>(null);

  const rangePreview = useMemo(
    () => buildDateRange(formKaldik.Tanggal, tanggalAkhirKaldik, lewatiWeekendKaldik),
    [formKaldik.Tanggal, tanggalAkhirKaldik, lewatiWeekendKaldik]
  );

  const daftarKaldikRef = useRef<HTMLDivElement | null>(null);
  const [showDaftarKaldik, setShowDaftarKaldik] = useState(true);
  const [filterKaldikSemester, setFilterKaldikSemester] = useState<
    'SEMUA' | 'Semester 1' | 'Semester 2'
  >(semester);
  const [filterKaldikBulan, setFilterKaldikBulan] = useState('SEMUA');
  const [filterKaldikJenis, setFilterKaldikJenis] = useState<'SEMUA' | KaldikRow['Jenis_Hari']>(
    'SEMUA'
  );
  const [searchKaldik, setSearchKaldik] = useState('');
  const [confirmDeleteKaldikKey, setConfirmDeleteKaldikKey] = useState<string | null>(null);
  const [deletingKaldikKey, setDeletingKaldikKey] = useState<string | null>(null);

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
    muatSemua();
  }, [gasUrl, scope, tahunAjaran, semester]);

  useEffect(() => {
    setJadwalConfig(loadJadwalUiConfig(tahunAjaran, scope));
    setActiveMatrixEditor(null);
  }, [tahunAjaran, scope]);

  function updateJadwalConfig(updater: (prev: JadwalUiConfig) => JadwalUiConfig) {
    setJadwalConfig((prev) => {
      const next = updater(prev);
      try {
        window.localStorage.setItem(getJadwalUiStorageKey(tahunAjaran, scope), JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }

  useEffect(() => {
    setFilterKaldikSemester(semester);
  }, [semester]);

  useEffect(() => {
    setFilterKaldikBulan('SEMUA');
    setConfirmDeleteKaldikKey(null);
    setEditingJadwalId(null);
    setConfirmDeleteJadwalId(null);
    setConfirmDeleteExtraKey(null);
    setShowConfirmTemplateJadwal(false);
  }, [tahunAjaran, scope]);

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

  function getEffectiveJpForRow(row: JadwalRow): { jp: number; isManual: boolean } {
    const idKey = row.ID_Jadwal ? `id:${String(row.ID_Jadwal).trim()}` : '';
    const fbKey = `slot:${normalizeHariStr(row.Hari)}|${formatTimeColon(row.Jam_Mulai)}|${formatTimeColon(row.Jam_Selesai)}|${String(row.Mapel || '').trim().toLowerCase()}`;
    if (idKey && idKey in jadwalConfig.jpOverrideBySlot) {
      return { jp: jadwalConfig.jpOverrideBySlot[idKey], isManual: true };
    }
    if (fbKey in jadwalConfig.jpOverrideBySlot) {
      return { jp: jadwalConfig.jpOverrideBySlot[fbKey], isManual: true };
    }
    return {
      jp: calcEffectiveJp(
        row.Jam_Mulai,
        row.Jam_Selesai,
        jadwalConfig.breaks,
        jadwalConfig.menitPerJp
      ),
      isManual: false,
    };
  }

  function openBreakEditor(br: BreakRowConfig) {
    setActiveMatrixEditor({ kind: 'break', key: br.key });
    setEditorSlotDraft({
      startStr: br.startStr,
      endStr: br.endStr,
      jamKe: '',
      label: br.label,
      active: br.active,
    });
  }

  function openSlotTimeEditor(sl: MatrixSlotConfig) {
    setActiveMatrixEditor({ kind: 'slot', key: sl.key });
    setEditorSlotDraft({
      startStr: sl.startStr,
      endStr: sl.endStr,
      jamKe: sl.jamKe,
      label: '',
      active: true,
    });
  }

  function simpanEditorMatriks() {
    if (!activeMatrixEditor) return;
    if (activeMatrixEditor.kind === 'break') {
      const sMin = parseTimeToMinutes(editorSlotDraft.startStr);
      const eMin = parseTimeToMinutes(editorSlotDraft.endStr);
      if (sMin === null || eMin === null || eMin <= sMin) {
        showError('Jam selesai istirahat harus lebih besar dari jam mulai (HH:MM).');
        return;
      }
      updateJadwalConfig((prev) => ({
        ...prev,
        breaks: prev.breaks.map((b) =>
          b.key === activeMatrixEditor.key
            ? {
                ...b,
                startStr: formatTimeColon(editorSlotDraft.startStr),
                endStr: formatTimeColon(editorSlotDraft.endStr),
                label: editorSlotDraft.label.trim() || 'ISTIRAHAT',
                active: editorSlotDraft.active,
              }
            : b
        ),
      }));
      setActiveMatrixEditor(null);
      showSuccess('Baris istirahat diperbarui.');
      return;
    }
    if (activeMatrixEditor.kind === 'slot') {
      const sMin = parseTimeToMinutes(editorSlotDraft.startStr);
      const eMin = parseTimeToMinutes(editorSlotDraft.endStr);
      if (sMin === null || eMin === null || eMin <= sMin) {
        showError('Jam selesai slot harus lebih besar dari jam mulai (HH:MM).');
        return;
      }
      updateJadwalConfig((prev) => ({
        ...prev,
        slots: prev.slots.map((s) =>
          s.key === activeMatrixEditor.key
            ? {
                ...s,
                startStr: formatTimeColon(editorSlotDraft.startStr),
                endStr: formatTimeColon(editorSlotDraft.endStr),
                jamKe: editorSlotDraft.jamKe.trim() || s.jamKe,
              }
            : s
        ),
      }));
      setActiveMatrixEditor(null);
      showSuccess('Jam slot matriks diperbarui.');
    }
  }

  function resetFormJadwal() {
    setEditingJadwalId(null);
    setConfirmDeleteJadwalId(null);
    setJpManualInput('');
    setJpManualEdited(false);
    setFormJadwal({
      Hari: 'Senin',
      Jam_Ke: jadwalConfig.slots[0]?.jamKe || '1-2',
      Jam_Mulai: jadwalConfig.slots[0]?.startStr || '07:30',
      Jam_Selesai: jadwalConfig.slots[0]?.endStr || '08:40',
      Mapel: '',
      Keterangan: '',
    });
  }

  function pilihSlotJadwal(row: JadwalRow) {
    setConfirmDeleteJadwalId(null);
    setConfirmDeleteExtraKey(null);
    setEditingJadwalId(row.ID_Jadwal || null);
    const { jp, isManual } = getEffectiveJpForRow(row);
    setJpManualInput(jp > 0 ? formatJpVal(jp) : '');
    setJpManualEdited(isManual);
    setFormJadwal({
      Hari: normalizeHariStr(row.Hari) || 'Senin',
      Jam_Ke: String(row.Jam_Ke || ''),
      Jam_Mulai: formatTimeColon(row.Jam_Mulai || '07:30'),
      Jam_Selesai: formatTimeColon(row.Jam_Selesai || '08:40'),
      Mapel: String(row.Mapel || ''),
      Keterangan: String(row.Keterangan || ''),
    });
    window.setTimeout(() => {
      jadwalFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 40);
  }

  function isiSlotKosong(hari: string, startStr: string, endStr: string, jamKe: string) {
    setConfirmDeleteJadwalId(null);
    setEditingJadwalId(null);
    const autoJp = calcEffectiveJp(startStr, endStr, jadwalConfig.breaks, jadwalConfig.menitPerJp);
    setJpManualInput(autoJp > 0 ? formatJpVal(autoJp) : '');
    setJpManualEdited(false);
    setFormJadwal({
      Hari: hari,
      Jam_Ke: jamKe,
      Jam_Mulai: startStr,
      Jam_Selesai: endStr,
      Mapel: '',
      Keterangan: '',
    });
    window.setTimeout(() => {
      jadwalFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 40);
  }

  async function tambahJadwal(e: React.FormEvent) {
    e.preventDefault();
    if (loading || templateSaving) return;
    if (!formJadwal.Mapel.trim()) {
      showError('Nama mata pelajaran wajib diisi.');
      return;
    }
    const startMin = parseTimeToMinutes(formJadwal.Jam_Mulai);
    const endMin = parseTimeToMinutes(formJadwal.Jam_Selesai);
    if (startMin === null || endMin === null || endMin <= startMin) {
      showError('Jam selesai harus lebih besar dari jam mulai (format HH:MM).');
      return;
    }
    const normStart = formatTimeColon(formJadwal.Jam_Mulai);
    const normEnd = formatTimeColon(formJadwal.Jam_Selesai);
    const normMapel = formJadwal.Mapel.trim();
    const parsedManualJp = jpManualInput.trim() === '' ? null : Number(jpManualInput.replace(',', '.'));
    if (jpManualEdited && parsedManualJp !== null && (!Number.isFinite(parsedManualJp) || parsedManualJp < 0)) {
      showError('Nilai JP manual harus berupa angka ≥ 0.');
      return;
    }

    setLoading(true);
    try {
      const payload: Record<string, any> = {
        ...formJadwal,
        Jam_Mulai: normStart,
        Jam_Selesai: normEnd,
        Mapel: normMapel,
        Semester: semester,
        Nama_Guru: identity.namaGuru,
        NIP_Atau_NIPPPK: identity.nomor,
      };
      if (editingJadwalId) {
        payload.ID_Jadwal = editingJadwalId;
      }
      await apiPost('upsertJadwalPelajaran', payload);

      const overrideKey = getSlotOverrideKey({
        ID_Jadwal: editingJadwalId || undefined,
        Hari: formJadwal.Hari,
        Jam_Mulai: normStart,
        Jam_Selesai: normEnd,
        Mapel: normMapel,
      });
      const autoJp = calcEffectiveJp(normStart, normEnd, jadwalConfig.breaks, jadwalConfig.menitPerJp);
      updateJadwalConfig((prev) => {
        const nextOv = { ...prev.jpOverrideBySlot };
        if (jpManualEdited && parsedManualJp !== null && Math.abs(parsedManualJp - autoJp) >= 0.01) {
          nextOv[overrideKey] = Math.round(parsedManualJp * 10) / 10;
        } else {
          delete nextOv[overrideKey];
          if (editingJadwalId) {
            delete nextOv[
              `slot:${normalizeHariStr(formJadwal.Hari)}|${normStart}|${normEnd}|${normMapel.toLowerCase()}`
            ];
          }
        }
        return { ...prev, jpOverrideBySlot: nextOv };
      });

      showSuccess(editingJadwalId ? 'Slot jadwal pelajaran diperbarui.' : 'Jadwal pelajaran tersimpan.');
      resetFormJadwal();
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
      setConfirmDeleteJadwalId(null);
      setConfirmDeleteExtraKey(null);
      updateJadwalConfig((prev) => {
        const nextOv = { ...prev.jpOverrideBySlot };
        delete nextOv[`id:${String(id).trim()}`];
        return { ...prev, jpOverrideBySlot: nextOv };
      });
      if (editingJadwalId === id) {
        resetFormJadwal();
      }
      showSuccess('Jadwal pelajaran dihapus.');
      await muatSemua(true);
    } catch (e: any) {
      showError(e.message || 'Gagal menghapus jadwal.');
    } finally {
      setLoading(false);
    }
  }

  async function muatTemplateKelas5() {
    if (loading || templateSaving) return;
    const toDelete = replaceExistingTemplate
      ? scopedJadwal.filter((j) => Boolean(j.ID_Jadwal))
      : [];
    const totalOps = toDelete.length + TEMPLATE_JADWAL_KELAS_5.length;
    setTemplateSaving(true);
    setShowConfirmTemplateJadwal(false);
    setTemplateProgress({
      current: 0,
      total: totalOps,
      phase: toDelete.length > 0 ? 'Membersihkan slot lama' : 'Menyimpan template',
    });
    clearMsg();

    let done = 0;
    let sukses = 0;
    let gagal = 0;
    let lastError = '';

    try {
      for (const oldRow of toDelete) {
        try {
          await apiPost('deleteJadwalPelajaran', { ID_Jadwal: oldRow.ID_Jadwal });
        } catch (err: any) {
          gagal++;
          lastError = `Hapus ${oldRow.Hari} ${oldRow.Mapel}: ${err?.message || 'Gagal'}`;
        }
        done++;
        setTemplateProgress({ current: done, total: totalOps, phase: 'Membersihkan slot lama' });
      }

      for (const slot of TEMPLATE_JADWAL_KELAS_5) {
        try {
          await apiPost('upsertJadwalPelajaran', {
            ...slot,
            Keterangan: '',
            Semester: semester,
            Nama_Guru: identity.namaGuru,
            NIP_Atau_NIPPPK: identity.nomor,
          });
          sukses++;
        } catch (err: any) {
          gagal++;
          lastError = `${slot.Hari} ${slot.Mapel}: ${err?.message || 'Gagal menyimpan'}`;
        }
        done++;
        setTemplateProgress({ current: done, total: totalOps, phase: 'Menyimpan template' });
      }

      resetFormJadwal();
      if (gagal > 0) {
        showError(
          `Template Kelas 5 selesai sebagian: ${sukses} / ${TEMPLATE_JADWAL_KELAS_5.length} slot tersimpan, ${gagal} kendala. Terakhir: ${lastError}`
        );
      } else {
        showSuccess(
          `Template Kelas 5 SDN 1 Dauhwaru berhasil dimuat (${sukses} slot, 40 JP).`
        );
      }
      await muatSemua(true);
    } finally {
      setTemplateSaving(false);
      setTemplateProgress(null);
    }
  }

  async function tambahKaldik(e: React.FormEvent) {
    e.preventDefault();
    if (loading || rangeSaving || importSaving) return;

    if (!useRangeKaldik) {
      setLoading(true);
      try {
        await apiPost('upsertKalenderPendidikan', {
          ...formKaldik,
          Semester: semester,
        });
        showSuccess('Tanggal kalender pendidikan tersimpan.');
        setShowDaftarKaldik(true);
        await muatSemua(true);
      } catch (e: any) {
        showError(e.message || 'Gagal menyimpan kalender pendidikan.');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!formKaldik.Tanggal || !tanggalAkhirKaldik) {
      showError('Tanggal awal dan tanggal akhir wajib diisi.');
      return;
    }
    if (rangePreview.invalidOrder) {
      showError('Tanggal akhir tidak boleh lebih awal dari tanggal awal.');
      return;
    }
    if (rangePreview.exceedsLimit) {
      showError(
        `Rentang terlalu panjang (${rangePreview.totalSpan} hari). Maksimal ${MAX_KALDIK_RANGE_DAYS} hari sekali simpan.`
      );
      return;
    }
    if (rangePreview.dates.length === 0) {
      showError('Tidak ada tanggal yang dapat disimpan (semua tanggal jatuh pada Sabtu/Minggu).');
      return;
    }

    const targetDates = rangePreview.dates;
    setRangeSaving(true);
    setRangeProgress({ current: 0, total: targetDates.length });
    clearMsg();

    let sukses = 0;
    let gagal = 0;
    let lastError = '';

    try {
      for (let i = 0; i < targetDates.length; i++) {
        const iso = targetDates[i];
        try {
          await apiPost('upsertKalenderPendidikan', {
            Tanggal: iso,
            Tahun_Ajaran: tahunAjaran,
            Semester: inferSemesterFromIso(iso),
            Target_Scope: formKaldik.Target_Scope,
            Jenis_Hari: formKaldik.Jenis_Hari,
            Keterangan: formKaldik.Keterangan,
          });
          sukses++;
        } catch (err: any) {
          gagal++;
          lastError = `${formatTanggalID(iso)}: ${err?.message || 'Gagal menyimpan'}`;
        }
        setRangeProgress({ current: i + 1, total: targetDates.length });
      }

      if (gagal > 0) {
        showError(
          `Simpan rentang selesai sebagian: ${sukses} berhasil, ${gagal} gagal dari ${targetDates.length} tanggal. Terakhir: ${lastError}`
        );
      } else {
        const skipNote =
          rangePreview.skippedWeekend > 0
            ? ` (${rangePreview.skippedWeekend} Sabtu/Minggu dilewati)`
            : '';
        showSuccess(
          `Rentang ${formatTanggalID(formKaldik.Tanggal)} s.d. ${formatTanggalID(tanggalAkhirKaldik)}: ${sukses} tanggal Kaldik tersimpan${skipNote}.`
        );
      }
      setShowDaftarKaldik(true);
      await muatSemua(true);
    } finally {
      setRangeSaving(false);
      setRangeProgress(null);
    }
  }

  async function hapusKaldik(row: KaldikRow, rowKey: string) {
    const tgl = normalizeKaldikDate(row.Tanggal);
    const tglLabel = formatTanggalID(tgl);
    if (!tgl || deletingKaldikKey) return;
    setDeletingKaldikKey(rowKey);
    try {
      await apiPost('deleteKalenderPendidikan', {
        Tanggal: tgl,
        Tahun_Ajaran: row.Tahun_Ajaran || tahunAjaran,
        Semester: row.Semester || inferSemesterFromIso(tgl),
        Target_Scope: row.Target_Scope || 'SEMUA',
      });
      setConfirmDeleteKaldikKey(null);
      showSuccess(`Penanda kalender pendidikan ${tglLabel} dihapus.`);
      await muatSemua(true);
    } catch (e: any) {
      setConfirmDeleteKaldikKey(null);
      const errMsg = String(e?.message || 'Gagal menghapus penanda kalender.');
      if (
        /(tidak dikenal|unknown|belum|invalid action|not found|deleteKalenderPendidikan)/i.test(
          errMsg
        )
      ) {
        showError(
          `Gagal menghapus ${tglLabel}: endpoint deleteKalenderPendidikan belum tersedia di Kode.gs. Untuk membatalkan sementara, timpa tanggal tersebut ke HEB atau hapus barisnya di sheet Kalender_Pendidikan.`
        );
      } else {
        showError(`Gagal menghapus ${tglLabel}: ${errMsg}`);
      }
    } finally {
      setDeletingKaldikKey(null);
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
        Nama_Kepsek: String(pengaturan?.NAMA_KEPSEK || DEFAULT_KEPSEK_NAME),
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
    return formatTanggalID(raw);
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

  const dynamicMatrixRows = useMemo(() => {
    const slotMap = new Map(jadwalConfig.slots.map((s) => [s.key, s]));
    const breakMap = new Map(jadwalConfig.breaks.map((b) => [b.key, b]));
    const mkSlot = (key: string) => {
      const sl = slotMap.get(key) || DEFAULT_JADWAL_SLOTS.find((d) => d.key === key)!;
      const startMin = parseTimeToMinutes(sl.startStr) ?? 0;
      const endMin = parseTimeToMinutes(sl.endStr) ?? 0;
      return {
        kind: 'slot' as const,
        key: sl.key,
        startStr: sl.startStr,
        endStr: sl.endStr,
        jamKe: sl.jamKe,
        startMin,
        endMin,
        waktu: `${formatTimeDot(sl.startStr)} - ${formatTimeDot(sl.endStr)}`,
      };
    };
    const mkBreak = (key: MatrixBreakKey) => {
      const br = breakMap.get(key) || DEFAULT_JADWAL_BREAKS.find((d) => d.key === key)!;
      return {
        kind: 'break' as const,
        ...br,
        waktu: `${formatTimeDot(br.startStr)} - ${formatTimeDot(br.endStr)}`,
      };
    };
    return [
      {
        kind: 'pembiasaan' as const,
        key: 'pemb',
        waktu: `${formatTimeDot(jadwalConfig.pembiasaanStart)} - ${formatTimeDot(jadwalConfig.pembiasaanEnd)}`,
        active: jadwalConfig.pembiasaanActive,
      },
      mkSlot('s1'),
      mkSlot('s2'),
      mkBreak('b1'),
      mkSlot('s3'),
      mkSlot('s4'),
      mkBreak('b2'),
      mkSlot('s5'),
    ];
  }, [jadwalConfig.slots, jadwalConfig.breaks, jadwalConfig.pembiasaanStart, jadwalConfig.pembiasaanEnd, jadwalConfig.pembiasaanActive]);

  const jadwalMatrixData = useMemo(() => {
    const matchedRows = new Set<JadwalRow>();
    const byCell = new Map<string, JadwalRow[]>();

    dynamicMatrixRows.forEach((row) => {
      if (row.kind !== 'slot') return;
      JADWAL_DAYS.forEach((day) => {
        const matches = scopedJadwal.filter((j) => {
          if (normalizeHariStr(j.Hari) !== day) return false;
          const s = parseTimeToMinutes(j.Jam_Mulai);
          const e = parseTimeToMinutes(j.Jam_Selesai);
          if (s === null || e === null || e <= s) return false;
          return s < row.endMin && e > row.startMin;
        });
        matches.forEach((m) => matchedRows.add(m));
        byCell.set(`${day}|${row.key}`, matches);
      });
    });

    const extraRows = scopedJadwal.filter((j) => !matchedRows.has(j));
    return { byCell, extraRows };
  }, [scopedJadwal, dynamicMatrixRows]);

  const rekapJpData = useMemo(() => {
    const byCanonical = new Map<
      string,
      {
        canonical: string;
        targetJp: number;
        actualJp: number;
        sessions: number;
        badgeClass: string;
        isStandard: boolean;
      }
    >();

    MAPEL_CANONICAL_META.forEach((m) => {
      const configuredTarget = Number(jadwalConfig.targetJpByMapel[m.canonical] ?? 0);
      byCanonical.set(m.canonical, {
        canonical: m.canonical,
        targetJp: Number.isFinite(configuredTarget) && configuredTarget > 0 ? configuredTarget : 0,
        actualJp: 0,
        sessions: 0,
        badgeClass: m.badgeClass,
        isStandard: true,
      });
    });

    let totalActual = 0;
    scopedJadwal.forEach((j) => {
      const meta = getMapelMeta(j.Mapel);
      const idKey = j.ID_Jadwal ? `id:${String(j.ID_Jadwal).trim()}` : '';
      const fbKey = `slot:${normalizeHariStr(j.Hari)}|${formatTimeColon(j.Jam_Mulai)}|${formatTimeColon(j.Jam_Selesai)}|${String(j.Mapel || '').trim().toLowerCase()}`;
      const jp =
        idKey && idKey in jadwalConfig.jpOverrideBySlot
          ? jadwalConfig.jpOverrideBySlot[idKey]
          : fbKey in jadwalConfig.jpOverrideBySlot
          ? jadwalConfig.jpOverrideBySlot[fbKey]
          : calcEffectiveJp(
              j.Jam_Mulai,
              j.Jam_Selesai,
              jadwalConfig.breaks,
              jadwalConfig.menitPerJp
            );
      totalActual += jp;
      const existing = byCanonical.get(meta.canonical);
      if (existing) {
        existing.actualJp = Math.round((existing.actualJp + jp) * 10) / 10;
        existing.sessions += 1;
      } else {
        const customTarget = Number(jadwalConfig.targetJpByMapel[meta.canonical] ?? 0);
        byCanonical.set(meta.canonical, {
          canonical: meta.canonical,
          targetJp: Number.isFinite(customTarget) && customTarget > 0 ? customTarget : 0,
          actualJp: Math.round(jp * 10) / 10,
          sessions: 1,
          badgeClass: meta.badgeClass,
          isStandard: false,
        });
      }
    });

    const rows = Array.from(byCanonical.values());
    const configuredRows = rows.filter((r) => r.targetJp > 0);
    const totalTarget = Math.round(configuredRows.reduce((acc, r) => acc + r.targetJp, 0) * 10) / 10;
    const totalRounded = Math.round(totalActual * 10) / 10;
    const totalDiff = Math.round((totalRounded - totalTarget) * 10) / 10;
    const mismatchCount = configuredRows.filter(
      (r) => Math.abs(r.actualJp - r.targetJp) >= 0.05
    ).length;

    return {
      rows,
      totalTarget,
      totalActual: totalRounded,
      totalDiff,
      mismatchCount,
      hasAnyTarget: configuredRows.length > 0,
    };
  }, [scopedJadwal, jadwalConfig]);

  const scopedKaldikAllTA = useMemo(() => {
    return kaldik
      .map((r) => {
        const tgl = normalizeKaldikDate(r.Tanggal);
        const rSem = String(r.Semester || '').trim();
        const normalizedSem: 'Semester 1' | 'Semester 2' =
          rSem === 'Semester 2' || rSem.toLowerCase().includes('2')
            ? 'Semester 2'
            : rSem === 'Semester 1' || rSem.toLowerCase().includes('1')
            ? 'Semester 1'
            : inferSemesterFromIso(tgl);
        return {
          ...r,
          Tanggal: tgl,
          Tahun_Ajaran: String(r.Tahun_Ajaran || tahunAjaran).trim(),
          Semester: normalizedSem,
          Target_Scope: (String(r.Target_Scope || 'SEMUA').trim() || 'SEMUA') as
            | 'SEMUA'
            | PortalScope,
          Keterangan: String(r.Keterangan || '').trim(),
        };
      })
      .filter((r) => {
        if (r.Tahun_Ajaran && r.Tahun_Ajaran !== tahunAjaran) return false;
        if (r.Target_Scope !== 'SEMUA' && r.Target_Scope !== scope) return false;
        return Boolean(r.Tanggal);
      })
      .sort((a, b) => a.Tanggal.localeCompare(b.Tanggal));
  }, [kaldik, tahunAjaran, scope]);

  const isReadOnlyJadwal = mode === 'supervisi';

  const jadwalAuditStats = useMemo(() => {
    const def = createDefaultJadwalUiConfig();
    let hasStoredUiConfig = false;
    try {
      hasStoredUiConfig = Boolean(
        window.localStorage.getItem(getJadwalUiStorageKey(tahunAjaran, scope))
      );
    } catch {
      hasStoredUiConfig = false;
    }

    const manualJpCount = scopedJadwal.filter((j) => getEffectiveJpForRow(j).isManual).length;
    const legacyWithoutIdCount = scopedJadwal.filter((j) => !String(j.ID_Jadwal || '').trim()).length;
    const configuredTargetCount = Object.values(jadwalConfig.targetJpByMapel).filter(
      (v) => Number.isFinite(Number(v)) && Number(v) > 0
    ).length;

    const pembiasaanCustomized =
      jadwalConfig.pembiasaanActive !== def.pembiasaanActive ||
      jadwalConfig.pembiasaanStart !== def.pembiasaanStart ||
      jadwalConfig.pembiasaanEnd !== def.pembiasaanEnd ||
      JADWAL_DAYS.some((d) => {
        const cur = jadwalConfig.pembiasaanByDay[d];
        const base = def.pembiasaanByDay[d];
        return cur.active !== base.active || cur.label !== base.label;
      });

    const breakCustomized = DEFAULT_JADWAL_BREAKS.some((db) => {
      const cur = jadwalConfig.breaks.find((b) => b.key === db.key);
      return (
        !cur ||
        cur.active !== db.active ||
        cur.label !== db.label ||
        cur.startStr !== db.startStr ||
        cur.endStr !== db.endStr
      );
    });

    const slotTimeCustomized = DEFAULT_JADWAL_SLOTS.some((ds) => {
      const cur = jadwalConfig.slots.find((s) => s.key === ds.key);
      return !cur || cur.startStr !== ds.startStr || cur.endStr !== ds.endStr || cur.jamKe !== ds.jamKe;
    });

    return {
      hasStoredUiConfig,
      manualJpCount,
      legacyWithoutIdCount,
      configuredTargetCount,
      pembiasaanCustomized,
      breakCustomized,
      slotTimeCustomized,
      hasAnyUiCustomization:
        pembiasaanCustomized ||
        breakCustomized ||
        slotTimeCustomized ||
        jadwalConfig.menitPerJp !== def.menitPerJp ||
        manualJpCount > 0,
    };
  }, [tahunAjaran, scope, scopedJadwal, jadwalConfig]);

  const kaldikBulanStats = useMemo(() => {
    const map = new Map<
      string,
      {
        total: number;
        liburCount: number;
        otherCount: number;
        byJenis: Record<string, number>;
      }
    >();
    scopedKaldikAllTA.forEach((r) => {
      const ym = r.Tanggal.slice(0, 7);
      const cur = map.get(ym) || { total: 0, liburCount: 0, otherCount: 0, byJenis: {} };
      cur.total += 1;
      if (isLiburJenisHari(r.Jenis_Hari)) {
        cur.liburCount += 1;
      } else {
        cur.otherCount += 1;
      }
      cur.byJenis[r.Jenis_Hari] = (cur.byJenis[r.Jenis_Hari] || 0) + 1;
      map.set(ym, cur);
    });
    return map;
  }, [scopedKaldikAllTA]);

  const filteredKaldikRows = useMemo(() => {
    const q = searchKaldik.trim().toLowerCase();
    return scopedKaldikAllTA.filter((r) => {
      if (filterKaldikSemester !== 'SEMUA' && r.Semester !== filterKaldikSemester) return false;
      if (filterKaldikBulan !== 'SEMUA' && r.Tanggal.slice(0, 7) !== filterKaldikBulan) return false;
      if (filterKaldikJenis !== 'SEMUA' && r.Jenis_Hari !== filterKaldikJenis) return false;
      if (q) {
        const hay = `${formatTanggalID(r.Tanggal)} ${r.Tanggal} ${getNamaHariIndo(r.Tanggal)} ${r.Target_Scope} ${r.Jenis_Hari} ${r.Keterangan}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    scopedKaldikAllTA,
    filterKaldikSemester,
    filterKaldikBulan,
    filterKaldikJenis,
    searchKaldik,
  ]);

  const hasKaldikFilter =
    filterKaldikSemester !== semester ||
    filterKaldikBulan !== 'SEMUA' ||
    filterKaldikJenis !== 'SEMUA' ||
    searchKaldik.trim() !== '';

  function jumpToKaldikMonth(ym: string, semLabel: string) {
    setShowDaftarKaldik(true);
    setFilterKaldikBulan(ym);
    setFilterKaldikSemester(semLabel.toLowerCase().includes('2') ? 'Semester 2' : 'Semester 1');
    setFilterKaldikJenis('SEMUA');
    setConfirmDeleteKaldikKey(null);
    window.setTimeout(() => {
      daftarKaldikRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  }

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

  function calcMingguEfektif(heb: unknown): string {
    const n = Number(heb);
    if (!Number.isFinite(n) || n <= 0) return '0.0';
    return (n / 5).toFixed(1);
  }

  async function salinRingkasanArsip() {
    const roleLabel =
      scope === 'KELAS_5'
        ? 'Wali Kelas 5'
        : scope === 'MAPEL_AGAMA'
        ? 'Guru Mapel Agama'
        : 'Guru Mapel Bahasa Bali';
    const kepsekName = String(pengaturan?.NAMA_KEPSEK || DEFAULT_KEPSEK_NAME);
    const statusBulan = selectedBulanSah
      ? `Disahkan ✓ — ${selectedBulanSah.Nama_Kepsek || kepsekName} (${formatTanggalSah(selectedBulanSah.Tanggal_Pengesahan)})${selectedBulanSah.Catatan_Kepsek ? ` | Catatan: ${selectedBulanSah.Catatan_Kepsek}` : ''}`
      : 'Draft / Menunggu Pengesahan Kepala Sekolah';
    const extraSet = new Set(jadwalMatrixData.extraRows);

    const lines: string[] = [
      'ARSIP DIGITAL ABSENSI, KALDIK & JADWAL — SD NEGERI 1 DAUHWARU',
      `Tahun Ajaran: ${tahunAjaran} | Semester: ${semester}`,
      `Target_Scope: ${scope} | Mapel: ${identity.mapel}`,
      `Guru (${roleLabel}): ${identity.namaGuru} (${identity.idLabel}: ${identity.nomor})`,
      `Kepala Sekolah: ${kepsekName} (NIP. ${pengaturan?.NIP_KEPSEK || '-'})`,
      `Status Pengesahan Bulan ${selectedBulanInfo?.label || bulanSah} (${bulanSah}): ${statusBulan}`,
      `Total Bulan Disahkan: ${totalBulanDisahkan} / ${daftarBulan.length}`,
      '',
      '--- RINGKASAN HEB / HES / ME / ESTIMASI JP ---',
      analisis
        ? `JP/Minggu: ${analisis.totalJpMinggu} | Total HES: ${analisis.totalHes} | Total HEB: ${analisis.totalHeb} | Total ME: ${calcMingguEfektif(analisis.totalHeb)} | Estimasi JP: ${analisis.totalEstimasiJp} | Penanda Kaldik (TA/Scope Aktif): ${scopedKaldikAllTA.length} tanggal`
        : `Data analisis HEB/HES belum termuat | Penanda Kaldik (TA/Scope Aktif): ${scopedKaldikAllTA.length} tanggal`,
      '',
      '--- KONFIGURASI & RINGKASAN JADWAL PELAJARAN ---',
      `Alokasi: ${jadwalConfig.menitPerJp} Menit/JP | Total Aktual: ${formatJpVal(rekapJpData.totalActual)} JP${rekapJpData.hasAnyTarget ? ` / Target: ${formatJpVal(rekapJpData.totalTarget)} JP` : ''}`,
      `Override JP Manual: ${jadwalAuditStats.manualJpCount} slot | Slot Tambahan: ${jadwalMatrixData.extraRows.length} slot | Target JP Diatur: ${jadwalAuditStats.configuredTargetCount} mapel`,
      `Penyesuaian Matriks: Pembiasaan=${jadwalAuditStats.pembiasaanCustomized ? 'Disesuaikan' : 'Default'} | Istirahat=${jadwalAuditStats.breakCustomized ? 'Disesuaikan' : 'Default'} | Jam Slot=${jadwalAuditStats.slotTimeCustomized ? 'Disesuaikan' : 'Default'}`,
      ...(scopedJadwal.length > 0
        ? scopedJadwal.map((j) => {
            const { jp, isManual } = getEffectiveJpForRow(j);
            const kategori = extraSet.has(j) ? ' [Di Luar Jam Standar]' : '';
            return `- ${j.Hari} | Jam ${j.Jam_Ke} (${formatTimeDot(j.Jam_Mulai)}-${formatTimeDot(j.Jam_Selesai)}) | ${j.Mapel} | ${formatJpVal(jp)} JP${isManual ? ' (manual*)' : ''}${kategori}${j.Keterangan ? ` | ${j.Keterangan}` : ''}`;
          })
        : ['- Belum ada jadwal tercatat untuk scope ini.']),
      '',
      '--- REKAP JP PER MAPEL ---',
      ...rekapJpData.rows
        .filter((r) => r.actualJp > 0 || r.targetJp > 0)
        .map(
          (r) =>
            `- ${r.canonical}: ${formatJpVal(r.actualJp)}${r.targetJp > 0 ? ` / ${formatJpVal(r.targetJp)}` : ''} JP (${r.sessions} sesi)`
        ),
      '',
      '--- CATATAN KAKI JADWAL ---',
      '* Literasi Setiap 2 Minggu Sekali',
      "* Jum'at Berseri Setiap Minggu",
      ...(jadwalAuditStats.manualJpCount > 0
        ? ['* Tanda bintang pada JP menunjukkan override manual guru.']
        : []),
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
      const kepsekName = String(pengaturan?.NAMA_KEPSEK || DEFAULT_KEPSEK_NAME);
      const extraSet = new Set(jadwalMatrixData.extraRows);
      const rows: Array<Array<string | number>> = [];
      rows.push(['METADATA ARSIP DIGITAL']);
      rows.push(['Tahun_Ajaran', tahunAjaran]);
      rows.push(['Semester', semester]);
      rows.push(['Target_Scope', scope]);
      rows.push(['Mapel', identity.mapel]);
      rows.push(['Nama_Guru', identity.namaGuru]);
      rows.push([identity.idLabel, identity.nomor]);
      rows.push(['Nama_Kepsek', kepsekName]);
      rows.push(['NIP_Kepsek', String(pengaturan?.NIP_KEPSEK || '-')]);
      rows.push(['Bulan_Dipilih', `${selectedBulanInfo?.label || bulanSah} (${bulanSah})`]);
      rows.push([
        'Status_Pengesahan_Bulan',
        selectedBulanSah
          ? `Disahkan (${selectedBulanSah.Nama_Kepsek || kepsekName} - ${formatTanggalSah(selectedBulanSah.Tanggal_Pengesahan)})`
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

      rows.push(['RINGKASAN HEB HES ME DAN ESTIMASI JP']);
      rows.push(['JP_Per_Minggu', analisis?.totalJpMinggu ?? 0]);
      rows.push(['Total_HES', analisis?.totalHes ?? 0]);
      rows.push(['Total_HEB', analisis?.totalHeb ?? 0]);
      rows.push(['Total_ME', calcMingguEfektif(analisis?.totalHeb ?? 0)]);
      rows.push(['Total_Estimasi_JP', analisis?.totalEstimasiJp ?? 0]);
      rows.push(['Penanda_Kaldik_TA_Scope_Aktif', scopedKaldikAllTA.length]);
      rows.push(['Bulan', 'Label', 'Semester', 'HES', 'HEB', 'Minggu_Efektif', 'Estimasi_JP']);
      if (analisis?.bulanan?.length) {
        analisis.bulanan.forEach((b) => {
          rows.push([
            b.bulan,
            b.label,
            b.semester,
            b.hes,
            b.heb,
            calcMingguEfektif(b.heb),
            b.estimasiJp,
          ]);
        });
      }
      rows.push([]);

      rows.push(['DAFTAR PENANDA KALDIK (TA & SCOPE AKTIF)']);
      rows.push(['Tanggal', 'Tanggal_ISO', 'Hari', 'Semester', 'Target_Scope', 'Jenis_Hari', 'Keterangan']);
      scopedKaldikAllTA.forEach((r) => {
        rows.push([
          formatTanggalID(r.Tanggal),
          r.Tanggal,
          getNamaHariIndo(r.Tanggal),
          r.Semester,
          r.Target_Scope,
          r.Jenis_Hari,
          r.Keterangan,
        ]);
      });
      rows.push([]);

      rows.push(['KONFIGURASI JADWAL DINAMIS']);
      rows.push(['Menit_Per_JP', jadwalConfig.menitPerJp]);
      rows.push(['Pembiasaan_Aktif', jadwalConfig.pembiasaanActive ? 'Ya' : 'Tidak']);
      rows.push([
        'Pembiasaan_Jam',
        `${formatTimeDot(jadwalConfig.pembiasaanStart)} - ${formatTimeDot(jadwalConfig.pembiasaanEnd)}`,
      ]);
      rows.push(['Pembiasaan_Kustom', jadwalAuditStats.pembiasaanCustomized ? 'Ya' : 'Default']);
      rows.push(['Istirahat_Kustom', jadwalAuditStats.breakCustomized ? 'Ya' : 'Default']);
      rows.push(['Jam_Slot_Kustom', jadwalAuditStats.slotTimeCustomized ? 'Ya' : 'Default']);
      rows.push(['Override_JP_Manual_Count', jadwalAuditStats.manualJpCount]);
      rows.push(['Slot_Tambahan_Count', jadwalMatrixData.extraRows.length]);
      rows.push(['Target_JP_Diatur_Count', jadwalAuditStats.configuredTargetCount]);
      rows.push([
        'Sumber_Konfigurasi_UI',
        jadwalAuditStats.hasStoredUiConfig ? 'localStorage_per_TA_Scope' : 'default_sistem',
      ]);
      rows.push([]);

      rows.push(['JADWAL PELAJARAN']);
      rows.push([
        'Hari',
        'Jam_Ke',
        'Jam_Mulai',
        'Jam_Selesai',
        'Mapel',
        'JP_Efektif',
        'Sumber_JP',
        'Kategori_Slot',
        'Keterangan',
        'Target_Scope',
        'Nama_Guru',
        identity.idLabel,
      ]);
      scopedJadwal.forEach((j) => {
        const { jp, isManual } = getEffectiveJpForRow(j);
        rows.push([
          j.Hari,
          j.Jam_Ke,
          j.Jam_Mulai,
          j.Jam_Selesai,
          j.Mapel,
          formatJpVal(jp),
          isManual ? 'Manual' : 'Otomatis',
          extraSet.has(j) ? 'Tambahan' : 'Matriks',
          j.Keterangan || '',
          scope,
          identity.namaGuru,
          identity.nomor,
        ]);
      });
      rows.push([]);

      rows.push(['REKAP JP PER MAPEL']);
      rows.push(['Mapel', 'JP_Aktual', 'Target_JP', 'Selisih_JP', 'Jumlah_Sesi']);
      rekapJpData.rows.forEach((r) => {
        const diff = r.targetJp > 0 ? Math.round((r.actualJp - r.targetJp) * 10) / 10 : '';
        rows.push([
          r.canonical,
          formatJpVal(r.actualJp),
          r.targetJp > 0 ? formatJpVal(r.targetJp) : '',
          diff === '' ? '' : formatJpVal(diff),
          r.sessions,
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

  function unduhSnapshotJsonArsip() {
    try {
      const kepsekName = String(pengaturan?.NAMA_KEPSEK || DEFAULT_KEPSEK_NAME);
      const extraSet = new Set(jadwalMatrixData.extraRows);
      const snapshot = {
        formatVersion: 'arsip-digital-v1',
        exportedAt: new Date().toISOString(),
        metadata: {
          sekolah: 'SD Negeri 1 Dauhwaru',
          tahunAjaran,
          semester,
          targetScope: scope,
          mapel: identity.mapel,
          guru: {
            nama: identity.namaGuru,
            idLabel: identity.idLabel,
            nomor: identity.nomor,
          },
          kepalaSekolah: {
            nama: kepsekName,
            nip: String(pengaturan?.NIP_KEPSEK || '-'),
          },
          bulanDipilih: bulanSah,
          totalBulanDisahkan,
          totalBulan: daftarBulan.length,
        },
        pengesahanBulanan: daftarBulan.map((b) => {
          const sah = rekapSahMap.get(b.ym);
          return {
            bulan: b.ym,
            label: b.label,
            semester: b.sem,
            status: sah ? 'Disahkan' : 'Draft / Menunggu',
            namaKepsek: sah?.Nama_Kepsek || '',
            tanggalPengesahanIso: sah?.Tanggal_Pengesahan || '',
            tanggalPengesahanDisplay: sah ? formatTanggalSah(sah.Tanggal_Pengesahan) : '',
            catatanKepsek: sah?.Catatan_Kepsek || '',
          };
        }),
        absensiHarian: scopedAbsensiTahun,
        rekapAbsensiTahunan: scopedRekapRows,
        kaldik: scopedKaldikAllTA.map((r) => ({
          ...r,
          tanggalDisplay: formatTanggalID(r.Tanggal),
          hari: getNamaHariIndo(r.Tanggal),
        })),
        analisisHebHes: analisis
          ? {
              ...analisis,
              totalMe: calcMingguEfektif(analisis.totalHeb),
              bulanan: analisis.bulanan.map((b) => ({
                ...b,
                mingguEfektif: calcMingguEfektif(b.heb),
              })),
            }
          : null,
        jadwal: scopedJadwal.map((j) => {
          const { jp, isManual } = getEffectiveJpForRow(j);
          return {
            ...j,
            jpEfektif: jp,
            sumberJp: isManual ? 'manual' : 'otomatis',
            kategoriSlot: extraSet.has(j) ? 'tambahan' : 'matriks',
          };
        }),
        jadwalConfig,
        auditJadwal: jadwalAuditStats,
        rekapJp: rekapJpData,
        catatanKaki: [
          '* Literasi Setiap 2 Minggu Sekali',
          "* Jum'at Berseri Setiap Minggu",
          ...(jadwalAuditStats.manualJpCount > 0
            ? ['* Tanda bintang pada JP menunjukkan override manual guru.']
            : []),
        ],
      };

      const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
        type: 'application/json;charset=utf-8;',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const safeTA = tahunAjaran.replace(/[^0-9a-zA-Z-_]/g, '_');
      a.href = url;
      a.download = `Snapshot_Arsip_${scope}_${identity.mapel}_${safeTA}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showSuccess(`Snapshot JSON arsip digital (${scope} • ${identity.mapel}) berhasil diunduh.`);
    } catch (e: any) {
      showError(e?.message || 'Gagal mengunduh snapshot JSON arsip.');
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
          .print-color-exact { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          table { border-collapse: collapse; width: 100%; }
          th, td { border: 1px solid #334155; padding: 3px 4px; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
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
              {identity.idLabel}: {identity.nomor} • Kepsek: {pengaturan?.NAMA_KEPSEK || DEFAULT_KEPSEK_NAME}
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
        <button
          onClick={() => setSubTab('jadwal')}
          className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
            subTab === 'jadwal' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'
          }`}
        >
          Jadwal Pelajaran
        </button>
        {mode === 'guru' && (
          <button
            onClick={() => setSubTab('kaldik')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
              subTab === 'kaldik' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            Kalender & HEB/HES
          </button>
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
            <div className="flex flex-wrap items-center gap-2">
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
              {tanggalAbsen && (
                <span className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700">
                  {getNamaHariIndo(tanggalAbsen)}, {formatTanggalID(tanggalAbsen)}
                </span>
              )}
            </div>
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
                onClick={unduhSnapshotJsonArsip}
                className="rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-800 hover:bg-sky-100"
              >
                Unduh Snapshot JSON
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
                  ? `Disahkan • ${sah.Nama_Kepsek || pengaturan?.NAMA_KEPSEK || DEFAULT_KEPSEK_NAME} (${formatTanggalSah(sah.Tanggal_Pengesahan)})${sah.Catatan_Kepsek ? ` — ${sah.Catatan_Kepsek}` : ''}`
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
                    {selectedBulanSah.Nama_Kepsek || pengaturan?.NAMA_KEPSEK || DEFAULT_KEPSEK_NAME} •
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
                      {selectedBulanSah.Nama_Kepsek || pengaturan?.NAMA_KEPSEK || DEFAULT_KEPSEK_NAME}{' '}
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
                  <strong>{analisis.totalHeb}</strong> • Total ME:{' '}
                  <strong>{calcMingguEfektif(analisis.totalHeb)}</strong> • Estimasi JP:{' '}
                  <strong>{analisis.totalEstimasiJp}</strong> • Penanda Kaldik:{' '}
                  <strong>{scopedKaldikAllTA.length}</strong> tanggal
                </div>
              ) : (
                <div>Penanda Kaldik (TA/Scope aktif): {scopedKaldikAllTA.length} tanggal</div>
              )}
              <div className="mt-1 italic text-slate-600">
                * Literasi Setiap 2 Minggu Sekali • * Jum&apos;at Berseri Setiap Minggu
              </div>
            </div>
            <div className="rounded border border-slate-300 p-2">
              <div className="mb-1 font-semibold uppercase">
                Ringkasan Jadwal Pelajaran ({scope === 'KELAS_5' ? scope : `${scope} • ${identity.mapel}`})
              </div>
              <div className="mb-0.5 text-[9px] text-slate-600">
                Alokasi: <strong>{jadwalConfig.menitPerJp} mnt/JP</strong> • Total:{' '}
                <strong>{formatJpVal(rekapJpData.totalActual)} JP</strong> • Override Manual:{' '}
                <strong>{jadwalAuditStats.manualJpCount}</strong> • Slot Tambahan:{' '}
                <strong>{jadwalMatrixData.extraRows.length}</strong>
              </div>
              {scopedJadwal.length > 0 ? (
                <div>
                  {scopedJadwal
                    .slice(0, 12)
                    .map((j) => {
                      const { jp, isManual } = getEffectiveJpForRow(j);
                      return `${j.Hari} J${j.Jam_Ke} (${formatTimeDot(j.Jam_Mulai)}-${formatTimeDot(j.Jam_Selesai)}) ${j.Mapel} [${formatJpVal(jp)}JP${isManual ? '*' : ''}]`;
                    })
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
                Disahkan ✓ — {selectedBulanSah.Nama_Kepsek || pengaturan?.NAMA_KEPSEK || DEFAULT_KEPSEK_NAME}{' '}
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
                {pengaturan?.NAMA_KEPSEK || DEFAULT_KEPSEK_NAME}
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

      {subTab === 'jadwal' && (
        <div className="print-area rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          {/* Header resmi khusus cetak A4 Lanskap */}
          <div className="print-only print-avoid-break text-center pb-2">
            <div className="text-sm font-bold uppercase tracking-wide text-slate-900">
              JADWAL PELAJARAN KELAS V
            </div>
            <div className="text-xs font-semibold uppercase text-slate-800">
              SD NEGERI 1 DAUHWARU
            </div>
            <div className="text-[10px] text-slate-700 mt-0.5">
              Tahun Ajaran {tahunAjaran.replace('-', '/')} • {semester} • Alokasi{' '}
              {jadwalConfig.menitPerJp} Menit / JP
              {scope !== 'KELAS_5' ? ` • Fokus: ${scope} (${identity.mapel})` : ''}
            </div>
          </div>

          {/* Header layar & toolbar aksi */}
          <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-slate-800">
                  Jadwal Pelajaran Kelas V — SD Negeri 1 Dauhwaru
                </h3>
                <span className="rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-800">
                  {tahunAjaran.replace('-', '/')} • {semester}
                </span>
                <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                  {jadwalConfig.menitPerJp} mnt / JP • {formatJpVal(rekapJpData.totalActual)} JP tercatat
                </span>
                {isReadOnlyJadwal && (
                  <span className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                    Baca-Saja (Supervisi)
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {isReadOnlyJadwal
                  ? 'Pratinjau baca-saja jadwal mengajar guru untuk supervisi Kepala Sekolah. Perubahan hanya dilakukan oleh guru.'
                  : 'Klik jam/slot, baris pembiasaan, ISTIRAHAT, atau sel mapel untuk mengedit secara dinamis.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {scope !== 'KELAS_5' && (
                <button
                  type="button"
                  onClick={() => setFokusScopeJadwal((v) => !v)}
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
                    fokusScopeJadwal
                      ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {fokusScopeJadwal ? 'Sorot Scope Aktif: ON' : 'Sorot Scope Aktif'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowKodingKls6Note((v) => !v)}
                className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
                  showKodingKls6Note
                    ? 'border-violet-300 bg-violet-50 text-violet-800'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {showKodingKls6Note ? 'Sembunyikan Catatan Koding Kls VI' : 'Catatan Koding Kls VI'}
              </button>
              {!isReadOnlyJadwal && (
                <button
                  type="button"
                  disabled={loading || templateSaving}
                  onClick={() => setShowConfirmTemplateJadwal((v) => !v)}
                  className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
                >
                  Muat Template Kelas 5
                </button>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
              >
                Cetak A4 Lanskap
              </button>
            </div>
          </div>

          {/* Strip indikator supervisi baca-saja */}
          {isReadOnlyJadwal && (
            <div className="no-print space-y-1.5 rounded-lg border border-amber-200 bg-amber-50/55 px-3 py-2 text-[11px] text-amber-950">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold">Ringkasan Penyesuaian Jadwal:</span>
                <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                  Override JP Manual: {jadwalAuditStats.manualJpCount} slot
                </span>
                <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                  Target JP Diatur: {jadwalAuditStats.configuredTargetCount} mapel
                </span>
                <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                  Slot Tambahan: {jadwalMatrixData.extraRows.length} slot
                </span>
                {(jadwalAuditStats.pembiasaanCustomized ||
                  jadwalAuditStats.breakCustomized ||
                  jadwalAuditStats.slotTimeCustomized) && (
                  <span className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800">
                    Kustomisasi:{' '}
                    {[
                      jadwalAuditStats.pembiasaanCustomized ? 'Pembiasaan' : null,
                      jadwalAuditStats.breakCustomized ? 'Istirahat' : null,
                      jadwalAuditStats.slotTimeCustomized ? 'Jam Slot' : null,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                )}
              </div>
              {(!jadwalAuditStats.hasStoredUiConfig || jadwalAuditStats.legacyWithoutIdCount > 0) && (
                <div className="text-[10px] text-amber-900/90">
                  {!jadwalAuditStats.hasStoredUiConfig && (
                    <span>
                      Konfigurasi tampilan lokal (jam slot/pembiasaan/override JP manual) belum
                      tersimpan di perangkat ini — menampilkan tata letak default sistem.{' '}
                    </span>
                  )}
                  {jadwalAuditStats.legacyWithoutIdCount > 0 && (
                    <span>
                      Terdeteksi {jadwalAuditStats.legacyWithoutIdCount} baris jadwal lama tanpa{' '}
                      <code>ID_Jadwal</code> (tetap ditampilkan menggunakan pembacaan fallback).
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Panel konfirmasi Muat Template Kelas 5 */}
          {!isReadOnlyJadwal && showConfirmTemplateJadwal && (
            <div className="no-print space-y-2 rounded-lg border border-emerald-300 bg-emerald-50/70 p-3 text-xs text-emerald-950">
              <div className="font-semibold">
                Konfirmasi Muat Template Jadwal Kelas V (SD Negeri 1 Dauhwaru 2026/2027)
              </div>
              <p className="text-[11px] leading-relaxed text-emerald-900">
                Sistem akan menyimpan <strong>15 slot jadwal</strong> (Senin–Jumat, 07.30–12.40, total{' '}
                <strong>40 JP</strong> @ 35 menit) ke Google Sheets untuk tahun ajaran{' '}
                <strong>{tahunAjaran}</strong>, <strong>{semester}</strong>, dan scope{' '}
                <strong>{scope}</strong>.
              </p>
              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-emerald-900 select-none">
                <input
                  type="checkbox"
                  checked={replaceExistingTemplate}
                  onChange={(e) => setReplaceExistingTemplate(e.target.checked)}
                  className="rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
                />
                <span>
                  Hapus {scopedJadwal.filter((j) => Boolean(j.ID_Jadwal)).length} slot jadwal lama
                  pada scope {scope} terlebih dahulu (timpa bersih)
                </span>
              </label>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  disabled={templateSaving}
                  onClick={muatTemplateKelas5}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  Ya, Muat Template
                </button>
                <button
                  type="button"
                  disabled={templateSaving}
                  onClick={() => setShowConfirmTemplateJadwal(false)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
              </div>
            </div>
          )}

          {!isReadOnlyJadwal && templateSaving && templateProgress && (
            <div className="no-print space-y-1 rounded-lg border border-emerald-200 bg-emerald-50/50 p-2.5">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-emerald-100">
                <div
                  className="h-full bg-emerald-600 transition-all"
                  style={{
                    width: `${Math.round(
                      (templateProgress.current / Math.max(1, templateProgress.total)) * 100
                    )}%`,
                  }}
                />
              </div>
              <div className="text-[11px] font-medium text-emerald-800">
                {templateProgress.phase}: {templateProgress.current} / {templateProgress.total} operasi...
              </div>
            </div>
          )}

          {/* Form tambah / edit slot ringkas */}
          {!isReadOnlyJadwal && (
          <form
            ref={jadwalFormRef}
            onSubmit={tambahJadwal}
            className={`no-print space-y-2 rounded-lg border p-3 ${
              editingJadwalId
                ? 'border-indigo-300 bg-indigo-50/50'
                : 'border-slate-200 bg-slate-50/60'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-semibold text-slate-700">
                {editingJadwalId
                  ? `Edit Slot Jadwal: ${formJadwal.Hari} (${formatTimeDot(formJadwal.Jam_Mulai)}–${formatTimeDot(formJadwal.Jam_Selesai)})`
                  : 'Tambah Slot Jadwal'}
              </div>
              {editingJadwalId && (
                <div className="flex items-center gap-1.5">
                  {confirmDeleteJadwalId === editingJadwalId ? (
                    <>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => hapusJadwal(editingJadwalId)}
                        className="rounded bg-rose-600 px-2 py-0.5 text-[10px] font-medium text-white hover:bg-rose-700 disabled:opacity-60"
                      >
                        Ya, Hapus Slot
                      </button>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => setConfirmDeleteJadwalId(null)}
                        className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] text-slate-700 hover:bg-slate-50"
                      >
                        Batal
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => setConfirmDeleteJadwalId(editingJadwalId)}
                      className="rounded border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-medium text-rose-700 hover:bg-rose-100"
                    >
                      Hapus Slot Ini
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={loading}
                    onClick={resetFormJadwal}
                    className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Batal Edit
                  </button>
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-12">
              <select
                value={formJadwal.Hari}
                onChange={(e) => setFormJadwal({ ...formJadwal, Hari: e.target.value })}
                className="col-span-1 rounded border border-slate-300 bg-white px-2 py-1.5 text-xs md:col-span-2"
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
                placeholder="Jam Ke (1-3)"
                title="Label jam ke (mis. 1-3)"
                className="col-span-1 rounded border border-slate-300 bg-white px-2 py-1.5 text-xs md:col-span-1"
              />
              <input
                value={formJadwal.Jam_Mulai}
                onChange={(e) => {
                  const nextStart = e.target.value;
                  setFormJadwal({ ...formJadwal, Jam_Mulai: nextStart });
                  if (!jpManualEdited) {
                    const auto = calcEffectiveJp(
                      nextStart,
                      formJadwal.Jam_Selesai,
                      jadwalConfig.breaks,
                      jadwalConfig.menitPerJp
                    );
                    setJpManualInput(auto > 0 ? formatJpVal(auto) : '');
                  }
                }}
                placeholder="07:30"
                title="Jam mulai (HH:MM)"
                className="col-span-1 rounded border border-slate-300 bg-white px-2 py-1.5 text-xs font-mono md:col-span-1"
              />
              <input
                value={formJadwal.Jam_Selesai}
                onChange={(e) => {
                  const nextEnd = e.target.value;
                  setFormJadwal({ ...formJadwal, Jam_Selesai: nextEnd });
                  if (!jpManualEdited) {
                    const auto = calcEffectiveJp(
                      formJadwal.Jam_Mulai,
                      nextEnd,
                      jadwalConfig.breaks,
                      jadwalConfig.menitPerJp
                    );
                    setJpManualInput(auto > 0 ? formatJpVal(auto) : '');
                  }
                }}
                placeholder="09:15"
                title="Jam selesai (HH:MM)"
                className="col-span-1 rounded border border-slate-300 bg-white px-2 py-1.5 text-xs font-mono md:col-span-1"
              />
              <div className="col-span-1 flex items-center gap-1 md:col-span-1">
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={jpManualInput}
                  onChange={(e) => {
                    setJpManualInput(e.target.value);
                    setJpManualEdited(true);
                  }}
                  placeholder={String(
                    calcEffectiveJp(
                      formJadwal.Jam_Mulai,
                      formJadwal.Jam_Selesai,
                      jadwalConfig.breaks,
                      jadwalConfig.menitPerJp
                    ) || ''
                  )}
                  title={
                    jpManualEdited
                      ? 'JP manual (override durasi). Kosongkan untuk kembali otomatis.'
                      : 'JP otomatis dari durasi. Ketik untuk override manual.'
                  }
                  className={`w-full rounded border px-1.5 py-1.5 text-xs font-mono ${
                    jpManualEdited
                      ? 'border-indigo-400 bg-indigo-50/70 text-indigo-900'
                      : 'border-slate-300 bg-white text-slate-800'
                  }`}
                />
                {jpManualEdited && (
                  <button
                    type="button"
                    title="Kembalikan JP otomatis"
                    onClick={() => {
                      setJpManualEdited(false);
                      const auto = calcEffectiveJp(
                        formJadwal.Jam_Mulai,
                        formJadwal.Jam_Selesai,
                        jadwalConfig.breaks,
                        jadwalConfig.menitPerJp
                      );
                      setJpManualInput(auto > 0 ? formatJpVal(auto) : '');
                    }}
                    className="rounded border border-slate-300 bg-white px-1 py-1 text-[10px] text-slate-600 hover:bg-slate-100"
                  >
                    ↺
                  </button>
                )}
              </div>
              <input
                list="mapel-kelas5-options"
                value={formJadwal.Mapel}
                onChange={(e) => setFormJadwal({ ...formJadwal, Mapel: e.target.value })}
                placeholder="Mapel (ketik bebas / pilih)"
                className="col-span-2 rounded border border-slate-300 bg-white px-2 py-1.5 text-xs md:col-span-2"
              />
              <datalist id="mapel-kelas5-options">
                {MAPEL_CANONICAL_META.map((m) => (
                  <option key={m.canonical} value={m.canonical} />
                ))}
              </datalist>
              <input
                value={formJadwal.Keterangan}
                onChange={(e) => setFormJadwal({ ...formJadwal, Keterangan: e.target.value })}
                placeholder="Catatan (opsional)"
                className="col-span-2 rounded border border-slate-300 bg-white px-2 py-1.5 text-xs md:col-span-2"
              />
              <button
                type="submit"
                disabled={loading || templateSaving}
                className="col-span-2 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60 md:col-span-2"
              >
                {editingJadwalId ? 'Simpan Perubahan' : 'Tambah Slot'}
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
              <span>
                Durasi otomatis:{' '}
                <strong>
                  {calcEffectiveMinutes(
                    formJadwal.Jam_Mulai,
                    formJadwal.Jam_Selesai,
                    jadwalConfig.breaks
                  )}{' '}
                  mnt
                </strong>{' '}
                (≈{' '}
                <strong>
                  {formatJpVal(
                    calcEffectiveJp(
                      formJadwal.Jam_Mulai,
                      formJadwal.Jam_Selesai,
                      jadwalConfig.breaks,
                      jadwalConfig.menitPerJp
                    )
                  )}{' '}
                  JP
                </strong>
                ){jpManualEdited ? ' • JP sedang di-override manual' : ''}
              </span>
              <label className="flex items-center gap-1.5">
                <span>Menit / JP:</span>
                <input
                  type="number"
                  min={5}
                  max={120}
                  value={jadwalConfig.menitPerJp}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    if (Number.isFinite(n) && n >= 5 && n <= 120) {
                      updateJadwalConfig((prev) => ({ ...prev, menitPerJp: n }));
                    }
                  }}
                  className="w-14 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-mono text-slate-800"
                />
              </label>
            </div>
          </form>
          )}

          {/* Editor inline dinamis untuk baris Pembiasaan / ISTIRAHAT / Jam Slot Matriks */}
          {!isReadOnlyJadwal && activeMatrixEditor && (
            <div className="no-print space-y-2.5 rounded-lg border border-indigo-300 bg-indigo-50/55 p-3 text-xs">
              {activeMatrixEditor.kind === 'pembiasaan' && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-indigo-950">
                      Edit Baris Pembiasaan (Teks, Jam &amp; Aktif/Nonaktif per Hari)
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const def = createDefaultJadwalUiConfig();
                          updateJadwalConfig((prev) => ({
                            ...prev,
                            pembiasaanActive: def.pembiasaanActive,
                            pembiasaanStart: def.pembiasaanStart,
                            pembiasaanEnd: def.pembiasaanEnd,
                            pembiasaanByDay: def.pembiasaanByDay,
                          }));
                        }}
                        className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] text-slate-700 hover:bg-slate-50"
                      >
                        Reset Pembiasaan
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveMatrixEditor(null)}
                        className="rounded bg-indigo-600 px-2.5 py-0.5 text-[10px] font-medium text-white hover:bg-indigo-700"
                      >
                        Selesai
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px]">
                    <label className="flex cursor-pointer items-center gap-1.5 font-medium text-slate-800">
                      <input
                        type="checkbox"
                        checked={jadwalConfig.pembiasaanActive}
                        onChange={(e) =>
                          updateJadwalConfig((prev) => ({
                            ...prev,
                            pembiasaanActive: e.target.checked,
                          }))
                        }
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span>Tampilkan baris pembiasaan</span>
                    </label>
                    <div className="flex items-center gap-1">
                      <span className="text-slate-600">Jam:</span>
                      <input
                        value={jadwalConfig.pembiasaanStart}
                        onChange={(e) =>
                          updateJadwalConfig((prev) => ({
                            ...prev,
                            pembiasaanStart: e.target.value,
                          }))
                        }
                        className="w-16 rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px]"
                        placeholder="07:00"
                      />
                      <span>-</span>
                      <input
                        value={jadwalConfig.pembiasaanEnd}
                        onChange={(e) =>
                          updateJadwalConfig((prev) => ({
                            ...prev,
                            pembiasaanEnd: e.target.value,
                          }))
                        }
                        className="w-16 rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px]"
                        placeholder="07:30"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-5">
                    {JADWAL_DAYS.map((day) => {
                      const dcfg = jadwalConfig.pembiasaanByDay[day];
                      const isFocused = activeMatrixEditor.focusDay === day;
                      return (
                        <div
                          key={day}
                          className={`rounded border p-1.5 space-y-1 bg-white ${
                            isFocused ? 'border-indigo-400 ring-1 ring-indigo-300' : 'border-slate-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 text-[10px]">
                            <span className="font-semibold text-slate-800">{day}</span>
                            <label className="flex cursor-pointer items-center gap-1 text-slate-600">
                              <input
                                type="checkbox"
                                checked={dcfg.active}
                                onChange={(e) =>
                                  updateJadwalConfig((prev) => ({
                                    ...prev,
                                    pembiasaanByDay: {
                                      ...prev.pembiasaanByDay,
                                      [day]: { ...prev.pembiasaanByDay[day], active: e.target.checked },
                                    },
                                  }))
                                }
                                className="rounded border-slate-300 text-indigo-600"
                              />
                              <span>Aktif</span>
                            </label>
                          </div>
                          <input
                            value={dcfg.label}
                            onChange={(e) =>
                              updateJadwalConfig((prev) => ({
                                ...prev,
                                pembiasaanByDay: {
                                  ...prev.pembiasaanByDay,
                                  [day]: { ...prev.pembiasaanByDay[day], label: e.target.value },
                                },
                              }))
                            }
                            disabled={!dcfg.active}
                            placeholder="Label pembiasaan"
                            className="w-full rounded border border-slate-300 px-1.5 py-1 text-[11px] disabled:bg-slate-100 disabled:text-slate-400"
                          />
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              {activeMatrixEditor.kind === 'break' && (
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div className="flex flex-wrap items-end gap-2">
                    <div>
                      <div className="mb-0.5 text-[10px] font-semibold text-indigo-950">
                        Label Istirahat ({activeMatrixEditor.key === 'b1' ? 'I' : 'II'})
                      </div>
                      <input
                        value={editorSlotDraft.label}
                        onChange={(e) =>
                          setEditorSlotDraft({ ...editorSlotDraft, label: e.target.value })
                        }
                        className="w-36 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                        placeholder="ISTIRAHAT"
                      />
                    </div>
                    <div>
                      <div className="mb-0.5 text-[10px] font-semibold text-slate-600">Mulai</div>
                      <input
                        value={editorSlotDraft.startStr}
                        onChange={(e) =>
                          setEditorSlotDraft({ ...editorSlotDraft, startStr: e.target.value })
                        }
                        className="w-20 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
                        placeholder="09:15"
                      />
                    </div>
                    <div>
                      <div className="mb-0.5 text-[10px] font-semibold text-slate-600">Selesai</div>
                      <input
                        value={editorSlotDraft.endStr}
                        onChange={(e) =>
                          setEditorSlotDraft({ ...editorSlotDraft, endStr: e.target.value })
                        }
                        className="w-20 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
                        placeholder="09:30"
                      />
                    </div>
                    <label className="flex cursor-pointer items-center gap-1.5 pb-1 text-[11px] font-medium text-slate-800">
                      <input
                        type="checkbox"
                        checked={editorSlotDraft.active}
                        onChange={(e) =>
                          setEditorSlotDraft({ ...editorSlotDraft, active: e.target.checked })
                        }
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span>Aktif</span>
                    </label>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={simpanEditorMatriks}
                      className="rounded bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-700"
                    >
                      Simpan
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveMatrixEditor(null)}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] text-slate-700 hover:bg-slate-50"
                    >
                      Tutup
                    </button>
                  </div>
                </div>
              )}

              {activeMatrixEditor.kind === 'slot' && (
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div className="flex flex-wrap items-end gap-2">
                    <div>
                      <div className="mb-0.5 text-[10px] font-semibold text-indigo-950">
                        Label JP Baris
                      </div>
                      <input
                        value={editorSlotDraft.jamKe}
                        onChange={(e) =>
                          setEditorSlotDraft({ ...editorSlotDraft, jamKe: e.target.value })
                        }
                        className="w-24 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                        placeholder="1-2"
                      />
                    </div>
                    <div>
                      <div className="mb-0.5 text-[10px] font-semibold text-slate-600">Mulai</div>
                      <input
                        value={editorSlotDraft.startStr}
                        onChange={(e) =>
                          setEditorSlotDraft({ ...editorSlotDraft, startStr: e.target.value })
                        }
                        className="w-20 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
                        placeholder="07:30"
                      />
                    </div>
                    <div>
                      <div className="mb-0.5 text-[10px] font-semibold text-slate-600">Selesai</div>
                      <input
                        value={editorSlotDraft.endStr}
                        onChange={(e) =>
                          setEditorSlotDraft({ ...editorSlotDraft, endStr: e.target.value })
                        }
                        className="w-20 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
                        placeholder="08:40"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        updateJadwalConfig((prev) => ({
                          ...prev,
                          slots: DEFAULT_JADWAL_SLOTS.map((s) => ({ ...s })),
                          breaks: DEFAULT_JADWAL_BREAKS.map((b) => ({ ...b })),
                          menitPerJp: 35,
                        }));
                        setActiveMatrixEditor(null);
                        showSuccess('Jam slot matriks dikembalikan ke default.');
                      }}
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-[10px] text-slate-700 hover:bg-slate-50"
                    >
                      Reset Semua Jam Default
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={simpanEditorMatriks}
                      className="rounded bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-700"
                    >
                      Simpan
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveMatrixEditor(null)}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] text-slate-700 hover:bg-slate-50"
                    >
                      Tutup
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Matriks 5 hari kerja (Senin–Jumat) */}
          <div className="overflow-x-auto rounded-lg border border-slate-300">
            <table className="w-full min-w-[740px] border-collapse text-xs">
              <thead>
                <tr className="bg-slate-800 text-white print-color-exact">
                  <th className="w-32 border border-slate-700 px-2 py-2 text-center text-[11px] font-bold tracking-wide">
                    WAKTU
                  </th>
                  {JADWAL_DAYS.map((day) => (
                    <th
                      key={day}
                      className="border border-slate-700 px-2 py-2 text-center text-[11px] font-bold tracking-wide uppercase"
                    >
                      {day}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(() => {
                  const mergedSkip = new Set<string>();
                  return dynamicMatrixRows.map((row) => {
                    if (row.kind === 'pembiasaan') {
                      if (!row.active) {
                        if (isReadOnlyJadwal) return null;
                        return (
                          <tr key={row.key} className="no-print bg-slate-50">
                            <td
                              colSpan={6}
                              className="border border-slate-200 px-2 py-1 text-center text-[10px] text-slate-400"
                            >
                              <button
                                type="button"
                                onClick={() => setActiveMatrixEditor({ kind: 'pembiasaan' })}
                                className="hover:text-indigo-700 hover:underline"
                              >
                                Baris pembiasaan dinonaktifkan — klik untuk mengaktifkan/edit
                              </button>
                            </td>
                          </tr>
                        );
                      }
                      return (
                        <tr key={row.key} className="bg-slate-100/90 print-color-exact">
                          <td className="border border-slate-300 px-1.5 py-1 text-center whitespace-nowrap">
                            {isReadOnlyJadwal ? (
                              <div className="px-1 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                                {row.waktu}
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setActiveMatrixEditor({ kind: 'pembiasaan' })}
                                title="Klik untuk edit jam & status pembiasaan"
                                className="w-full rounded px-1 py-0.5 font-mono text-[10px] font-semibold text-slate-700 hover:bg-indigo-100/70"
                              >
                                {row.waktu}
                              </button>
                            )}
                          </td>
                          {JADWAL_DAYS.map((day) => {
                            const dcfg = jadwalConfig.pembiasaanByDay[day];
                            return (
                              <td
                                key={day}
                                className="border border-slate-300 px-1 py-1 text-center text-[10px] font-medium italic text-slate-700"
                              >
                                {isReadOnlyJadwal ? (
                                  <div
                                    className={`px-1 py-0.5 ${
                                      dcfg.active ? 'text-slate-700' : 'text-slate-300 line-through'
                                    }`}
                                  >
                                    {dcfg.active ? dcfg.label || '—' : '—'}
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setActiveMatrixEditor({ kind: 'pembiasaan', focusDay: day })
                                    }
                                    title="Klik untuk edit teks atau aktif/nonaktif pembiasaan hari ini"
                                    className={`w-full rounded px-1 py-0.5 transition hover:bg-indigo-100/70 ${
                                      dcfg.active ? 'text-slate-700' : 'text-slate-300 line-through'
                                    }`}
                                  >
                                    {dcfg.active ? dcfg.label || '—' : '—'}
                                  </button>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    }

                    if (row.kind === 'break') {
                      if (!row.active) {
                        if (isReadOnlyJadwal) return null;
                        return (
                          <tr key={row.key} className="no-print bg-amber-50/40">
                            <td
                              colSpan={6}
                              className="border border-slate-200 px-2 py-0.5 text-center text-[10px] text-amber-700/70"
                            >
                              <button
                                type="button"
                                onClick={() => openBreakEditor(row)}
                                className="hover:underline"
                              >
                                {row.label || 'ISTIRAHAT'} ({row.waktu}) nonaktif — klik untuk aktifkan/edit
                              </button>
                            </td>
                          </tr>
                        );
                      }
                      return (
                        <tr key={row.key} className="bg-amber-100/75 print-color-exact">
                          <td className="border border-slate-300 px-1 py-0.5 text-center whitespace-nowrap">
                            {isReadOnlyJadwal ? (
                              <div className="px-1 py-0.5 font-mono text-[10px] font-semibold text-amber-900">
                                {row.waktu}
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openBreakEditor(row)}
                                title="Klik untuk edit jam/label istirahat"
                                className="w-full rounded px-1 py-0.5 font-mono text-[10px] font-semibold text-amber-900 hover:bg-amber-200/60"
                              >
                                {row.waktu}
                              </button>
                            )}
                          </td>
                          <td colSpan={5} className="border border-slate-300 px-1 py-0.5 text-center">
                            {isReadOnlyJadwal ? (
                              <div className="px-2 py-0.5 text-[10px] font-bold tracking-[0.25em] text-amber-900 uppercase">
                                {row.label}
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openBreakEditor(row)}
                                title="Klik untuk edit label, jam, atau nonaktifkan istirahat"
                                className="w-full rounded px-2 py-0.5 text-[10px] font-bold tracking-[0.25em] text-amber-900 uppercase hover:bg-amber-200/60"
                              >
                                {row.label}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    }

                    return (
                      <tr key={row.key}>
                        <td className="border border-slate-300 bg-slate-50 px-1 py-1.5 text-center align-middle print-color-exact">
                          {isReadOnlyJadwal ? (
                            <div className="px-1 py-0.5">
                              <div className="font-mono text-[10px] font-semibold text-slate-800 whitespace-nowrap">
                                {row.waktu}
                              </div>
                              <div className="text-[9px] text-slate-500">JP {row.jamKe}</div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openSlotTimeEditor(row)}
                              title="Klik untuk edit jam mulai–selesai dan label JP baris ini"
                              className="w-full rounded px-1 py-0.5 transition hover:bg-indigo-100/70"
                            >
                              <div className="font-mono text-[10px] font-semibold text-slate-800 whitespace-nowrap">
                                {row.waktu}
                              </div>
                              <div className="text-[9px] text-slate-500">JP {row.jamKe}</div>
                            </button>
                          )}
                        </td>
                        {JADWAL_DAYS.map((day) => {
                          const cellKey = `${day}|${row.key}`;
                          if (mergedSkip.has(cellKey)) return null;

                          const cellItems = jadwalMatrixData.byCell.get(cellKey) || [];
                          let span = 1;

                          if (row.key === 's1' && cellItems.length === 1) {
                            const nextItems = jadwalMatrixData.byCell.get(`${day}|s2`) || [];
                            if (nextItems.length === 1 && nextItems[0] === cellItems[0]) {
                              span = 2;
                              mergedSkip.add(`${day}|s2`);
                            }
                          } else if (row.key === 's3' && cellItems.length === 1) {
                            const nextItems = jadwalMatrixData.byCell.get(`${day}|s4`) || [];
                            if (nextItems.length === 1 && nextItems[0] === cellItems[0]) {
                              span = 2;
                              mergedSkip.add(`${day}|s4`);
                            }
                          }

                          if (cellItems.length === 0) {
                            return (
                              <td
                                key={cellKey}
                                rowSpan={span}
                                className="border border-slate-300 bg-white p-1 align-middle text-center"
                              >
                                {isReadOnlyJadwal ? (
                                  <span className="text-[10px] text-slate-300">—</span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      isiSlotKosong(day, row.startStr, row.endStr, row.jamKe)
                                    }
                                    className="no-print w-full rounded border border-dashed border-slate-200 px-1 py-2 text-[10px] text-slate-400 transition hover:border-indigo-300 hover:bg-indigo-50/40 hover:text-indigo-700"
                                  >
                                    + Isi
                                  </button>
                                )}
                              </td>
                            );
                          }

                          return (
                            <td
                              key={cellKey}
                              rowSpan={span}
                              className="border border-slate-300 bg-white p-1 align-stretch"
                            >
                              <div className="flex h-full flex-col gap-1">
                                {cellItems.map((item, idx) => {
                                  const meta = getMapelMeta(item.Mapel);
                                  const inScope = isMapelMatchingScope(item.Mapel, scope);
                                  const isEditing =
                                    !isReadOnlyJadwal &&
                                    Boolean(editingJadwalId) &&
                                    item.ID_Jadwal === editingJadwalId;
                                  const { jp: jpCount, isManual } = getEffectiveJpForRow(item);
                                  const dimClass =
                                    scope !== 'KELAS_5' && !inScope
                                      ? fokusScopeJadwal
                                        ? 'opacity-40 hover:opacity-95'
                                        : 'opacity-70 hover:opacity-100'
                                      : '';
                                  const highlightClass = isEditing
                                    ? 'ring-2 ring-indigo-500 ring-offset-1'
                                    : scope !== 'KELAS_5' && inScope
                                    ? 'ring-2 ring-amber-400'
                                    : '';

                                  if (isReadOnlyJadwal) {
                                    return (
                                      <div
                                        key={item.ID_Jadwal || `${cellKey}-${idx}`}
                                        className={`print-color-exact flex h-full w-full flex-col items-center justify-center rounded border px-1.5 py-2 text-center ${meta.cellClass} ${dimClass} ${highlightClass}`}
                                      >
                                        <div className="text-[11px] font-bold leading-tight">
                                          {item.Mapel}
                                        </div>
                                        <div className="mt-0.5 font-mono text-[9px] opacity-80">
                                          {formatTimeDot(item.Jam_Mulai)}–{formatTimeDot(item.Jam_Selesai)} ({formatJpVal(jpCount)} JP{isManual ? '*' : ''})
                                        </div>
                                        {item.Keterangan && (
                                          <div className="mt-0.5 text-[9px] italic opacity-75">
                                            {item.Keterangan}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  }

                                  return (
                                    <button
                                      key={item.ID_Jadwal || `${cellKey}-${idx}`}
                                      type="button"
                                      onClick={() => pilihSlotJadwal(item)}
                                      title="Klik untuk edit atau hapus slot ini"
                                      className={`print-color-exact flex h-full w-full flex-col items-center justify-center rounded border px-1.5 py-2 text-center transition hover:brightness-[0.97] ${meta.cellClass} ${dimClass} ${highlightClass}`}
                                    >
                                      <div className="text-[11px] font-bold leading-tight">
                                        {item.Mapel}
                                      </div>
                                      <div className="mt-0.5 font-mono text-[9px] opacity-80">
                                        {formatTimeDot(item.Jam_Mulai)}–{formatTimeDot(item.Jam_Selesai)} ({formatJpVal(jpCount)} JP{isManual ? '*' : ''})
                                      </div>
                                      {item.Keterangan && (
                                        <div className="mt-0.5 text-[9px] italic opacity-75">
                                          {item.Keterangan}
                                        </div>
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  });
                })()}
              </tbody>
            </table>
          </div>

          {/* Slot tambahan di luar matriks Senin–Jumat standar (bisa klik edit maupun hapus langsung) */}
          {jadwalMatrixData.extraRows.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50/40 p-2.5 space-y-1.5">
              <div className="text-[11px] font-semibold text-amber-900">
                Slot Tambahan / Di Luar Jam Standar ({jadwalMatrixData.extraRows.length} slot)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {jadwalMatrixData.extraRows.map((item, idx) => {
                  const meta = getMapelMeta(item.Mapel);
                  const extraKey = item.ID_Jadwal || `extra-${idx}`;
                  const { jp: jpCount } = getEffectiveJpForRow(item);
                  const isConfirming = confirmDeleteExtraKey === extraKey;
                  return (
                    <div
                      key={extraKey}
                      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] ${meta.cellClass}`}
                    >
                      {isReadOnlyJadwal ? (
                        <div className="inline-flex items-center gap-1.5 px-1 py-0.5">
                          <span className="font-semibold">{item.Hari}</span>
                          <span className="font-mono text-[10px]">
                            {formatTimeDot(item.Jam_Mulai)}–{formatTimeDot(item.Jam_Selesai)} ({formatJpVal(jpCount)} JP)
                          </span>
                          <span className="font-bold">{item.Mapel}</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => pilihSlotJadwal(item)}
                          title="Klik untuk edit slot ini"
                          className="inline-flex items-center gap-1.5 px-1 py-0.5 hover:underline"
                        >
                          <span className="font-semibold">{item.Hari}</span>
                          <span className="font-mono text-[10px]">
                            {formatTimeDot(item.Jam_Mulai)}–{formatTimeDot(item.Jam_Selesai)} ({formatJpVal(jpCount)} JP)
                          </span>
                          <span className="font-bold">{item.Mapel}</span>
                        </button>
                      )}
                      {!isReadOnlyJadwal && item.ID_Jadwal && (
                        <span className="no-print inline-flex items-center gap-1 border-l border-current/20 pl-1.5">
                          {isConfirming ? (
                            <>
                              <button
                                type="button"
                                disabled={loading}
                                onClick={() => hapusJadwal(item.ID_Jadwal)}
                                className="rounded bg-rose-600 px-1.5 py-0.5 text-[9px] font-semibold text-white hover:bg-rose-700"
                              >
                                Ya
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteExtraKey(null)}
                                className="rounded bg-white px-1.5 py-0.5 text-[9px] text-slate-700 hover:bg-slate-100"
                              >
                                Batal
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteExtraKey(extraKey)}
                              title="Hapus slot tambahan ini"
                              className="rounded px-1 text-[10px] font-bold text-rose-700 hover:bg-rose-100"
                            >
                              Hapus
                            </button>
                          )}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Catatan terpisah KODING KLS VI (tidak menempel di sel Selasa) */}
          {showKodingKls6Note && (
            <div className="print-avoid-break rounded-lg border border-violet-300 bg-violet-50/60 px-3 py-2 text-xs text-violet-950">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold">Catatan Lintas Kelas (Terpisah dari Matriks Kelas V)</div>
                <span className="rounded border border-violet-300 bg-white px-2 py-0.5 text-[10px] font-bold text-violet-800">
                  KODING KLS VI
                </span>
              </div>
              <p className="mt-1 text-[11px] text-violet-900">
                Sesi <strong>KODING KLS VI</strong> dicatat terpisah di sini dan tidak ditempelkan di
                bawah kolom Selasa Kelas V agar beban JP dan jadwal Kelas V tetap akurat.
              </p>
            </div>
          )}

          {/* Catatan kaki resmi jadwal */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-700 pt-0.5">
            <div className="flex flex-wrap gap-x-4 gap-y-0.5 italic">
              <span>* Literasi Setiap 2 Minggu Sekali</span>
              <span>* Jum&apos;at Berseri Setiap Minggu</span>
            </div>
            <div className="no-print text-slate-500">
              Total tersimpan pada scope {scope}: {scopedJadwal.length} slot
            </div>
          </div>

          {/* Panel Rekap JP otomatis per mapel + mode Edit Target JP */}
          <div className="print-avoid-break rounded-lg border border-slate-200 bg-slate-50/50 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="text-xs font-semibold text-slate-800">
                  Rekap JP Otomatis per Mapel ({jadwalConfig.menitPerJp} Menit / JP, Tanpa Istirahat Aktif)
                </div>
                <span className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-800">
                  Total: {formatJpVal(rekapJpData.totalActual)}
                  {rekapJpData.hasAnyTarget ? ` / ${formatJpVal(rekapJpData.totalTarget)}` : ''} JP
                </span>
                {rekapJpData.hasAnyTarget &&
                  (rekapJpData.totalDiff === 0 && rekapJpData.mismatchCount === 0 ? (
                    <span className="rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                      Sesuai Target ✓
                    </span>
                  ) : rekapJpData.totalDiff < 0 ? (
                    <span className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                      Kurang {formatJpVal(Math.abs(rekapJpData.totalDiff))} JP
                    </span>
                  ) : rekapJpData.totalDiff > 0 ? (
                    <span className="rounded border border-rose-300 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-800">
                      Lebih {formatJpVal(rekapJpData.totalDiff)} JP
                    </span>
                  ) : (
                    <span className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                      {rekapJpData.mismatchCount} mapel perlu penyesuaian
                    </span>
                  ))}
              </div>
              <div className="no-print flex flex-wrap items-center gap-2">
                {!isReadOnlyJadwal ? (
                  <>
                    <label className="flex cursor-pointer items-center gap-1.5 text-[10px] text-slate-600 select-none">
                      <input
                        type="checkbox"
                        checked={jadwalConfig.hideDiffWhenNoTarget}
                        onChange={(e) =>
                          updateJadwalConfig((prev) => ({
                            ...prev,
                            hideDiffWhenNoTarget: e.target.checked,
                          }))
                        }
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span>Sembunyikan selisih jika target belum diatur</span>
                    </label>
                    {editTargetJpMode && (
                      <button
                        type="button"
                        onClick={() => {
                          updateJadwalConfig((prev) => ({
                            ...prev,
                            targetJpByMapel: createDefaultTargetJpMap(),
                          }));
                          showSuccess('Target JP dikembalikan ke default Kelas V (40 JP).');
                        }}
                        className="rounded border border-slate-300 bg-white px-2 py-1 text-[10px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Reset Default
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setEditTargetJpMode((v) => !v)}
                      className={`rounded border px-2.5 py-1 text-[10px] font-semibold transition ${
                        editTargetJpMode
                          ? 'border-indigo-500 bg-indigo-600 text-white'
                          : 'border-indigo-300 bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
                      }`}
                    >
                      {editTargetJpMode ? 'Selesai Edit Target' : 'Edit Target JP'}
                    </button>
                  </>
                ) : (
                  <span className="text-[10px] text-slate-500">
                    Mode baca-saja (target JP dikelola guru)
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
              {rekapJpData.rows.map((r) => {
                const hasTarget = r.targetJp > 0;
                const diff = Math.round((r.actualJp - r.targetJp) * 10) / 10;
                const statusBadge = !hasTarget ? (
                  jadwalConfig.hideDiffWhenNoTarget ? null : (
                    <span className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                      Tanpa target
                    </span>
                  )
                ) : Math.abs(diff) < 0.05 ? (
                  <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                    Sesuai ✓
                  </span>
                ) : diff < 0 ? (
                  <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                    Kurang {formatJpVal(Math.abs(diff))} JP
                  </span>
                ) : (
                  <span className="rounded border border-rose-300 bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-800">
                    Lebih {formatJpVal(diff)} JP
                  </span>
                );

                return (
                  <div
                    key={r.canonical}
                    className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-white px-2.5 py-1.5 text-[11px]"
                  >
                    <div className="min-w-0">
                      <span
                        className={`print-color-exact inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${r.badgeClass}`}
                      >
                        {r.canonical}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {!isReadOnlyJadwal && editTargetJpMode ? (
                        <div className="flex items-center gap-1">
                          <span className="font-mono text-[10px] text-slate-500">
                            {formatJpVal(r.actualJp)} /
                          </span>
                          <input
                            type="number"
                            min={0}
                            step="0.5"
                            value={r.targetJp > 0 ? r.targetJp : ''}
                            placeholder="0"
                            onChange={(e) => {
                              const raw = e.target.value;
                              const val = raw === '' ? 0 : Math.max(0, Number(raw));
                              if (!Number.isFinite(val)) return;
                              updateJadwalConfig((prev) => {
                                const nextTargets = { ...prev.targetJpByMapel };
                                if (val > 0) {
                                  nextTargets[r.canonical] = val;
                                } else {
                                  delete nextTargets[r.canonical];
                                }
                                return { ...prev, targetJpByMapel: nextTargets };
                              });
                            }}
                            className="w-12 rounded border border-indigo-300 bg-indigo-50/40 px-1.5 py-0.5 text-center font-mono text-[11px] font-semibold text-slate-800"
                          />
                          <span className="text-[10px] text-slate-500">JP</span>
                        </div>
                      ) : (
                        <>
                          <span className="font-mono text-[11px] font-semibold text-slate-800">
                            {formatJpVal(r.actualJp)}
                            {hasTarget ? `/${formatJpVal(r.targetJp)}` : ''} JP
                          </span>
                          {statusBadge}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Toggle daftar mentah (opsional, untuk cek ID_Jadwal & hapus cepat) */}
          <div className="no-print">
            <button
              type="button"
              onClick={() => setShowRawJadwalList((v) => !v)}
              className="text-[11px] font-medium text-indigo-700 hover:underline"
            >
              {showRawJadwalList
                ? 'Sembunyikan Daftar Slot Mentah ▴'
                : `Lihat Daftar Slot Mentah (${scopedJadwal.length} slot) ▾`}
            </button>
            {showRawJadwalList && (
              <div className="mt-2 overflow-x-auto rounded border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="p-2">Hari</th>
                      <th className="p-2">JP</th>
                      <th className="p-2">Waktu</th>
                      <th className="p-2">Mapel</th>
                      {!isReadOnlyJadwal && <th className="p-2 text-right">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {scopedJadwal.length === 0 ? (
                      <tr>
                        <td colSpan={isReadOnlyJadwal ? 4 : 5} className="p-3 text-center text-slate-500">
                          Belum ada jadwal tersimpan untuk scope {scope}.
                        </td>
                      </tr>
                    ) : (
                      scopedJadwal.map((j, i) => (
                        <tr
                          key={j.ID_Jadwal || i}
                          className={`border-t border-slate-200 transition-colors hover:bg-sky-100/50 ${
                            i % 2 === 0 ? 'bg-white' : 'bg-sky-50/55'
                          }`}
                        >
                          <td className="p-2 font-medium text-slate-800">{j.Hari}</td>
                          <td className="p-2">{j.Jam_Ke}</td>
                          <td className="p-2 font-mono text-[11px]">
                            {formatTimeDot(j.Jam_Mulai)} - {formatTimeDot(j.Jam_Selesai)}
                          </td>
                          <td className="p-2 font-medium">{j.Mapel}</td>
                          {!isReadOnlyJadwal && (
                            <td className="p-2 text-right whitespace-nowrap space-x-2">
                              <button
                                type="button"
                                onClick={() => pilihSlotJadwal(j)}
                                className="text-indigo-700 hover:underline"
                              >
                                Edit
                              </button>
                              {confirmDeleteJadwalId === j.ID_Jadwal && j.ID_Jadwal ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => hapusJadwal(j.ID_Jadwal)}
                                    className="font-semibold text-rose-700 hover:underline"
                                  >
                                    Ya
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteJadwalId(null)}
                                    className="text-slate-600 hover:underline"
                                  >
                                    Batal
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteJadwalId(j.ID_Jadwal || null)}
                                  className="text-rose-600 hover:underline"
                                >
                                  Hapus
                                </button>
                              )}
                            </td>
                          )}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Blok pengesahan Kepala Sekolah khusus cetak A4 Lanskap */}
          <div className="print-only print-avoid-break grid grid-cols-2 gap-6 pt-4 text-xs">
            <div className="text-center">
              <div>Mengetahui, Kepala Sekolah</div>
              <div className="h-14" />
              <div className="font-semibold underline">
                {pengaturan?.NAMA_KEPSEK || 'Yuliana, S.Pd., M.Pd.'}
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
        </div>
      )}

      {subTab === 'kaldik' && mode === 'guru' && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
          <div className="flex flex-wrap items-start gap-2">
            <form onSubmit={tambahKaldik} className="flex-1 space-y-2">
              <div className="grid grid-cols-1 gap-2 md:grid-cols-5">
                <div className="space-y-1">
                  <input
                    type="date"
                    value={formKaldik.Tanggal}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      setFormKaldik({ ...formKaldik, Tanggal: nextStart });
                      if (!useRangeKaldik && nextStart) {
                        setTanggalAkhirKaldik(nextStart);
                      }
                    }}
                    disabled={rangeSaving}
                    className="w-full rounded border px-2 py-1.5 text-xs disabled:opacity-60"
                  />
                  {formKaldik.Tanggal && (
                    <div className="text-[10px] font-medium text-slate-500">
                      Tampilan: {getNamaHariIndo(formKaldik.Tanggal)}, {formatTanggalID(formKaldik.Tanggal)}
                    </div>
                  )}
                  <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600 select-none">
                    <input
                      type="checkbox"
                      checked={useRangeKaldik}
                      disabled={rangeSaving}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setUseRangeKaldik(checked);
                        if (
                          checked &&
                          (!tanggalAkhirKaldik || tanggalAkhirKaldik < formKaldik.Tanggal)
                        ) {
                          setTanggalAkhirKaldik(formKaldik.Tanggal);
                        }
                      }}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Sampai tanggal (s.d.)</span>
                  </label>
                </div>
                <select
                  value={formKaldik.Target_Scope}
                  disabled={rangeSaving}
                  onChange={(e) => setFormKaldik({ ...formKaldik, Target_Scope: e.target.value as any })}
                  className="self-start rounded border px-2 py-1.5 text-xs disabled:opacity-60"
                >
                  <option value="SEMUA">SEMUA</option>
                  <option value={scope}>{scope}</option>
                </select>
                <select
                  value={formKaldik.Jenis_Hari}
                  disabled={rangeSaving}
                  onChange={(e) => setFormKaldik({ ...formKaldik, Jenis_Hari: e.target.value as any })}
                  className="self-start rounded border px-2 py-1.5 text-xs disabled:opacity-60"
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
                  disabled={rangeSaving}
                  onChange={(e) => setFormKaldik({ ...formKaldik, Keterangan: e.target.value })}
                  placeholder={useRangeKaldik ? 'Keterangan (mis. Libur Semester 1)' : 'Keterangan (mis. Galungan)'}
                  className="self-start rounded border px-2 py-1.5 text-xs disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={loading || rangeSaving || importSaving || (useRangeKaldik && !rangePreview.valid)}
                  className="self-start rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {rangeSaving && rangeProgress
                    ? `Menyimpan ${rangeProgress.current} / ${rangeProgress.total}...`
                    : useRangeKaldik
                      ? `Simpan ${rangePreview.dates.length} Tanggal`
                      : 'Simpan Kaldik'}
                </button>
              </div>

              {useRangeKaldik && (
                <div className="flex flex-wrap items-center gap-3 rounded-lg border border-indigo-200 bg-indigo-50/50 px-3 py-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-slate-700">Tanggal Akhir:</span>
                    <input
                      type="date"
                      value={tanggalAkhirKaldik}
                      min={formKaldik.Tanggal || undefined}
                      disabled={rangeSaving}
                      onChange={(e) => setTanggalAkhirKaldik(e.target.value)}
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-xs disabled:opacity-60"
                    />
                    {tanggalAkhirKaldik && (
                      <span className="rounded border border-indigo-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-indigo-800">
                        {formatTanggalID(tanggalAkhirKaldik)}
                      </span>
                    )}
                  </div>
                  <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-700 select-none">
                    <input
                      type="checkbox"
                      checked={lewatiWeekendKaldik}
                      disabled={rangeSaving}
                      onChange={(e) => setLewatiWeekendKaldik(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Lewati Sabtu &amp; Minggu</span>
                  </label>
                  <div className="text-[11px]">
                    {rangePreview.invalidOrder ? (
                      <span className="font-medium text-rose-700">
                        Tanggal akhir tidak boleh lebih awal dari tanggal awal.
                      </span>
                    ) : rangePreview.exceedsLimit ? (
                      <span className="font-medium text-rose-700">
                        Rentang terlalu panjang ({rangePreview.totalSpan} hari, maks {MAX_KALDIK_RANGE_DAYS} hari).
                      </span>
                    ) : rangePreview.dates.length === 0 ? (
                      <span className="font-medium text-amber-700">
                        0 tanggal akan disimpan (semua hari Sabtu/Minggu).
                      </span>
                    ) : (
                      <span className="font-medium text-indigo-800">
                        {rangePreview.dates.length} tanggal akan disimpan
                        {rangePreview.skippedWeekend > 0
                          ? ` (${rangePreview.skippedWeekend} Sabtu/Minggu dilewati)`
                          : ''}
                        .
                      </span>
                    )}
                  </div>
                </div>
              )}

              {rangeSaving && rangeProgress && (
                <div className="space-y-1">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-indigo-100">
                    <div
                      className="h-full bg-indigo-600 transition-all"
                      style={{
                        width: `${Math.round((rangeProgress.current / rangeProgress.total) * 100)}%`,
                      }}
                    />
                  </div>
                  <div className="text-[11px] text-indigo-800">
                    Progres penyimpanan rentang: {rangeProgress.current} / {rangeProgress.total} tanggal
                  </div>
                </div>
              )}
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
                disabled={importSaving || rangeSaving}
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
                          {formatTanggalID(it.Tanggal)}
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
                <span className="rounded bg-indigo-50 px-2.5 py-1 text-indigo-800">
                  Total ME: {calcMingguEfektif(analisis.totalHeb)}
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
                      <th className="p-2 text-center">Libur / Penanda</th>
                      <th className="p-2 text-center">HES</th>
                      <th className="p-2 text-center">HEB</th>
                      <th className="p-2 text-center">Minggu Efektif</th>
                      <th className="p-2 text-center">Estimasi JP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {analisis.bulanan.map((b, idx) => {
                      const isSem2 = String(b.semester).toLowerCase().includes('2');
                      const isNonHebMonth = b.heb === 0 && b.hes > 0;
                      const blnStat = kaldikBulanStats.get(b.bulan);
                      const statTooltip = blnStat
                        ? `${Object.entries(blnStat.byJenis)
                            .map(([k, v]) => `${k}: ${v}`)
                            .join(', ')} (klik untuk lihat daftar)`
                        : '';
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
                          <td className="p-2 text-center">
                            {blnStat && blnStat.total > 0 ? (
                              <button
                                type="button"
                                onClick={() => jumpToKaldikMonth(b.bulan, b.semester)}
                                title={statTooltip}
                                className="inline-flex flex-wrap items-center justify-center gap-1 rounded px-1 py-0.5 transition hover:opacity-85"
                              >
                                {blnStat.liburCount > 0 && (
                                  <span className="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-medium text-rose-800">
                                    {blnStat.liburCount} libur
                                  </span>
                                )}
                                {blnStat.otherCount > 0 && (
                                  <span className="rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-800">
                                    {blnStat.otherCount} penanda
                                  </span>
                                )}
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-400">—</span>
                            )}
                          </td>
                          <td className="p-2 text-center text-slate-800">{b.hes}</td>
                          <td className="p-2 text-center font-medium text-slate-800">{b.heb}</td>
                          <td className="p-2 text-center font-medium text-indigo-800 tabular-nums">
                            {calcMingguEfektif(b.heb)}
                          </td>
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

          <div
            ref={daftarKaldikRef}
            className="overflow-hidden rounded-lg border border-slate-200 bg-white"
          >
            <button
              type="button"
              onClick={() => setShowDaftarKaldik((v) => !v)}
              className="flex w-full flex-wrap items-center justify-between gap-2 bg-slate-50 px-3 py-2 text-left transition-colors hover:bg-slate-100"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-800">
                  Daftar Tanggal Kaldik &amp; Libur Tersimpan
                </span>
                <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                  {tahunAjaran} • {filterKaldikSemester === 'SEMUA' ? 'Semua Sem' : filterKaldikSemester} • {scope}
                </span>
                <span className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-800">
                  {filteredKaldikRows.length} / {scopedKaldikAllTA.length} tanggal
                </span>
              </div>
              <span className="text-[11px] font-medium text-indigo-700">
                {showDaftarKaldik ? 'Sembunyikan ▴' : 'Tampilkan ▾'}
              </span>
            </button>

            {showDaftarKaldik && (
              <div className="space-y-2.5 border-t border-slate-200 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={searchKaldik}
                    onChange={(e) => setSearchKaldik(e.target.value)}
                    placeholder="Cari tanggal / keterangan..."
                    className="min-w-[170px] flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800"
                  />
                  <select
                    value={filterKaldikSemester}
                    onChange={(e) =>
                      setFilterKaldikSemester(
                        e.target.value as 'SEMUA' | 'Semester 1' | 'Semester 2'
                      )
                    }
                    className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800"
                  >
                    <option value="Semester 1">Semester 1</option>
                    <option value="Semester 2">Semester 2</option>
                    <option value="SEMUA">Semua Semester</option>
                  </select>
                  <select
                    value={filterKaldikBulan}
                    onChange={(e) => setFilterKaldikBulan(e.target.value)}
                    className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800"
                  >
                    <option value="SEMUA">Semua Bulan</option>
                    {daftarBulan.map((b) => {
                      const cnt = kaldikBulanStats.get(b.ym)?.total || 0;
                      return (
                        <option key={b.ym} value={b.ym}>
                          {b.label} ({b.ym}){cnt > 0 ? ` — ${cnt}` : ''}
                        </option>
                      );
                    })}
                  </select>
                  <select
                    value={filterKaldikJenis}
                    onChange={(e) =>
                      setFilterKaldikJenis(e.target.value as 'SEMUA' | KaldikRow['Jenis_Hari'])
                    }
                    className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800"
                  >
                    <option value="SEMUA">Semua Jenis Hari</option>
                    {JENIS_HARI_OPTIONS.map((j) => (
                      <option key={j} value={j}>
                        {j}
                      </option>
                    ))}
                  </select>
                  {hasKaldikFilter && (
                    <button
                      type="button"
                      onClick={() => {
                        setFilterKaldikSemester(semester);
                        setFilterKaldikBulan('SEMUA');
                        setFilterKaldikJenis('SEMUA');
                        setSearchKaldik('');
                      }}
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Reset Filter
                    </button>
                  )}
                </div>

                {filteredKaldikRows.length === 0 ? (
                  <div className="rounded border border-dashed border-slate-200 bg-slate-50/70 px-3 py-4 text-center text-xs text-slate-600">
                    {scopedKaldikAllTA.length === 0 ? (
                      <span>
                        Belum ada penanda kaldik atau tanggal libur tersimpan untuk{' '}
                        <strong>{tahunAjaran}</strong> ({scope}).
                      </span>
                    ) : (
                      <span>
                        Tidak ada tanggal kaldik yang cocok dengan filter saat ini.
                        {filterKaldikSemester !== 'SEMUA' && (
                          <button
                            type="button"
                            onClick={() => setFilterKaldikSemester('SEMUA')}
                            className="ml-1.5 font-medium text-indigo-700 underline hover:text-indigo-800"
                          >
                            Lihat semua semester
                          </button>
                        )}
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="max-h-80 overflow-auto rounded border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 z-10 bg-slate-50 text-slate-700">
                        <tr>
                          <th className="p-2 whitespace-nowrap">Tanggal</th>
                          <th className="p-2 whitespace-nowrap">Hari</th>
                          <th className="p-2 whitespace-nowrap">Scope</th>
                          <th className="p-2 whitespace-nowrap">Jenis Hari</th>
                          <th className="p-2">Keterangan</th>
                          <th className="p-2 text-right whitespace-nowrap">Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredKaldikRows.map((row, idx) => {
                          const rowKey = `${row.Tanggal}|${row.Target_Scope}|${row.Jenis_Hari}|${idx}`;
                          const isConfirming = confirmDeleteKaldikKey === rowKey;
                          const isDeleting = deletingKaldikKey === rowKey;
                          return (
                            <tr
                              key={rowKey}
                              className={`border-t border-slate-200 transition-colors hover:bg-sky-100/50 ${
                                idx % 2 === 0 ? 'bg-white' : 'bg-sky-50/55'
                              }`}
                            >
                              <td className="p-2 font-mono text-[11px] font-medium whitespace-nowrap text-slate-800">
                                {formatTanggalID(row.Tanggal)}
                              </td>
                              <td className="p-2 whitespace-nowrap text-slate-700">
                                {getNamaHariIndo(row.Tanggal)}
                              </td>
                              <td className="p-2 whitespace-nowrap">
                                <span
                                  className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                                    row.Target_Scope === 'SEMUA'
                                      ? 'border-slate-200 bg-slate-100 text-slate-700'
                                      : 'border-indigo-200 bg-indigo-50 text-indigo-800'
                                  }`}
                                >
                                  {row.Target_Scope}
                                </span>
                              </td>
                              <td className="p-2 whitespace-nowrap">
                                <span
                                  className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                                    JENIS_HARI_BADGE_CLASS[row.Jenis_Hari] ||
                                    'border-slate-200 bg-slate-100 text-slate-700'
                                  }`}
                                >
                                  {row.Jenis_Hari}
                                </span>
                              </td>
                              <td className="p-2 text-slate-700">{row.Keterangan || '-'}</td>
                              <td className="p-2 text-right whitespace-nowrap">
                                {isConfirming ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={isDeleting}
                                      onClick={() => hapusKaldik(row, rowKey)}
                                      className="rounded bg-rose-600 px-2 py-0.5 text-[10px] font-medium text-white hover:bg-rose-700 disabled:opacity-60"
                                    >
                                      {isDeleting ? 'Menghapus...' : 'Ya'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isDeleting}
                                      onClick={() => setConfirmDeleteKaldikKey(null)}
                                      className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                                    >
                                      Batal
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={Boolean(deletingKaldikKey) || rangeSaving || importSaving}
                                    onClick={() => setConfirmDeleteKaldikKey(rowKey)}
                                    className="rounded border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                                  >
                                    Hapus
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
