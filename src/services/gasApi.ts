import { DEFAULT_MAPEL_LIST, GAS_WEBAPP_URL } from '../constants';
import {
  AdministrasiDocItem,
  DetailJawabanItem,
  GasingQuestionItem,
  GasingSoalItem,
  HasilGasingItem,
  LogEvaluasiItem,
  MateriItem,
  PengaturanData,
  PortalData,
  RaportRow,
  SoalItem,
} from '../types';

function pick(obj: Record<string, unknown>, keys: string[], fallback: unknown = ''): unknown {
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') {
      return obj[k];
    }
  }
  return fallback;
}

function asStr(val: unknown, fallback = ''): string {
  if (val === undefined || val === null) return fallback;
  return String(val);
}

function asNum(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && !Number.isNaN(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val);
    if (!Number.isNaN(n)) return n;
  }
  return fallback;
}

export function normalizeSemester(val: unknown): string {
  const raw = asStr(val).trim();
  if (!raw) return 'Semester 1';
  if (raw === '1' || raw.toLowerCase() === 'ganjil' || raw.toLowerCase().includes('1')) {
    return 'Semester 1';
  }
  if (raw === '2' || raw.toLowerCase() === 'genap' || raw.toLowerCase().includes('2')) {
    return 'Semester 2';
  }
  return raw;
}

export function normalizeMateri(raw: Record<string, unknown>, idx: number): MateriItem {
  return {
    ...raw,
    ID_Materi: asStr(pick(raw, ['ID_Materi', 'Kode_Materi', 'Kode', 'id', 'ID'], `MTR-${idx + 1}`)),
    Semester: normalizeSemester(pick(raw, ['Semester', 'semester'], 'Semester 1')),
    Mapel: asStr(pick(raw, ['Mapel', 'Mata_Pelajaran', 'mapel'], 'Bhs_Indonesia')),
    Topik: asStr(pick(raw, ['Topik', 'Bab', 'Topik_Materi', 'topik'], '')),
    Judul_Materi: asStr(pick(raw, ['Judul_Materi', 'Judul', 'judul', 'title'], 'Materi Tanpa Judul')),
    Ringkasan_Materi: asStr(pick(raw, ['Ringkasan_Materi', 'Ringkasan', 'ringkasan', 'Deskripsi'], '')),
    Isi_Materi: asStr(pick(raw, ['Isi_Materi', 'Isi', 'Konten', 'konten', 'Materi'], '')),
    Video_URL: asStr(pick(raw, ['Video_URL', 'Link_YouTube', 'Link_Video', 'YouTube', 'Video'], '')),
    Dokumen_URL: asStr(pick(raw, ['Dokumen_URL', 'Link_Drive', 'Link_Dokumen', 'Dokumen', 'Drive_URL'], '')),
    Status: asStr(pick(raw, ['Status', 'status'], 'Aktif')),
    Tanggal: asStr(pick(raw, ['Tanggal', 'Waktu', 'Updated_At'], '')),
  };
}

export function normalizeSoal(raw: Record<string, unknown>, idx: number): SoalItem {
  const tipeRaw = asStr(pick(raw, ['Tipe_Soal', 'Tipe', 'Jenis_Soal', 'tipe'], 'PG')).toLowerCase();
  const tipe: 'PG' | 'Uraian' =
    tipeRaw.includes('uraian') || tipeRaw.includes('isian') || tipeRaw.includes('essay') ? 'Uraian' : 'PG';

  return {
    ...raw,
    ID_Soal: asStr(pick(raw, ['ID_Soal', 'Kode_Soal', 'id', 'ID'], `SL-${idx + 1}`)),
    Semester: normalizeSemester(pick(raw, ['Semester', 'semester'], 'Semester 1')),
    Jenis_Tes: asStr(pick(raw, ['Jenis_Tes', 'Jenis_Evaluasi', 'Kategori_Tes', 'Jenis'], 'UH')),
    Mapel: asStr(pick(raw, ['Mapel', 'Mata_Pelajaran', 'mapel'], 'Bhs_Indonesia')),
    Paket_Soal: asStr(pick(raw, ['Paket_Soal', 'Paket', 'paket'], 'Paket 1')),
    Status: asStr(pick(raw, ['Status', 'status'], 'Aktif')),
    Tipe_Soal: tipe,
    Pertanyaan: asStr(pick(raw, ['Pertanyaan', 'Soal', 'Teks_Soal', 'pertanyaan'], '')),
    Gambar_URL: asStr(pick(raw, ['Gambar_URL', 'Link_Gambar', 'Gambar', 'Image_URL'], '')),
    Opsi_A: asStr(pick(raw, ['Opsi_A', 'Pilihan_A', 'A', 'opsiA'], '')),
    Opsi_B: asStr(pick(raw, ['Opsi_B', 'Pilihan_B', 'B', 'opsiB'], '')),
    Opsi_C: asStr(pick(raw, ['Opsi_C', 'Pilihan_C', 'C', 'opsiC'], '')),
    Opsi_D: asStr(pick(raw, ['Opsi_D', 'Pilihan_D', 'D', 'opsiD'], '')),
    Kunci_Jawaban: asStr(pick(raw, ['Kunci_Jawaban', 'Kunci', 'Jawaban_Benar', 'kunci'], '')),
    Kisi_Kisi: asStr(pick(raw, ['Kisi_Kisi', 'Indikator', 'Kisi', 'Kompetensi'], '')),
    Bobot: asNum(pick(raw, ['Bobot', 'Skor_Maks', 'Poin'], 1), 1),
  };
}

export const GASING_SOAL_FIELD_KEYS = [
  'Daftar_Soal_10_Plus_1',
  'daftar_soal_10_plus_1',
  'Daftar_Soal',
  'daftarSoal',
  'daftar_soal',
  'butirSoal',
  'soalList',
  'soal',
  'Soal_List',
  'Isi_Soal',
  'Soal',
] as const;

export function getGasingPackageId(item: Partial<GasingSoalItem> & Record<string, unknown>): string {
  return asStr(
    item.ID_Soal || item.id || item.kode || item.ID_Paket || item.Kode_Paket || item.Kode || item.ID || '',
    ''
  ).trim();
}

export function extractGasingInstruksi(raw: unknown): string {
  if (!raw || typeof raw !== 'object') return '';
  const obj = raw as Record<string, unknown>;
  return asStr(
    pick(obj, ['Instruksi_Soal', 'instruksi_soal', 'Instruksi', 'instruksi', 'Petunjuk', 'Deskripsi'], ''),
    ''
  ).trim();
}

export function extractGasingRawSoal(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return '';
  const obj = raw as Record<string, unknown>;
  for (const key of GASING_SOAL_FIELD_KEYS) {
    const val = obj[key];
    if (Array.isArray(val) && val.length > 0) return val;
    if (typeof val === 'string' && val.trim() !== '') return val;
  }
  return '';
}

export function formatGasingSoalForEdit(rawVal: unknown): string {
  if (typeof rawVal === 'string') return rawVal;
  if (Array.isArray(rawVal)) {
    return rawVal
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (item && typeof item === 'object') {
          const obj = item as Record<string, unknown>;
          const text = asStr(
            obj.soal || obj.pertanyaan || obj.teks || obj.text || obj.question || obj.label || obj.isi,
            ''
          ).trim();
          if (!text) return '';
          const isStar = obj.tipe === 'tantangan' || Boolean(obj.tantangan);
          return isStar ? `★ ${text}` : text;
        }
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }
  return asStr(rawVal, '');
}

export function parseGasingQuestions(rawVal: unknown): GasingQuestionItem[] {
  if (Array.isArray(rawVal)) {
    return rawVal
      .map((item, i): GasingQuestionItem | null => {
        if (typeof item === 'string') {
          const trimmed = item.trim();
          if (!trimmed) return null;
          const isStar =
            trimmed.startsWith('★') ||
            trimmed.startsWith('*') ||
            trimmed.toLowerCase().includes('[tantangan]');
          const clean = trimmed
            .replace(/^[★*]+\s*/, '')
            .replace(/\[tantangan\]/gi, '')
            .replace(/^\d+[.)]\s*/, '')
            .trim();
          if (!clean) return null;
          return {
            nomor: i + 1,
            soal: clean,
            tipe: isStar ? 'tantangan' : 'reguler',
          };
        }
        if (item && typeof item === 'object') {
          const obj = item as Record<string, unknown>;
          const text = asStr(
            obj.soal || obj.pertanyaan || obj.teks || obj.text || obj.question || obj.label || obj.isi,
            ''
          ).trim();
          if (!text) return null;
          return {
            nomor: asNum(obj.nomor, i + 1),
            soal: text,
            tipe: obj.tipe === 'tantangan' || Boolean(obj.tantangan) ? 'tantangan' : 'reguler',
            petunjuk: asStr(obj.petunjuk, ''),
          };
        }
        return null;
      })
      .filter((q): q is GasingQuestionItem => q !== null)
      .map((q, idx) => ({ ...q, nomor: idx + 1 }));
  }

  const text = asStr(rawVal).trim();
  if (!text) return [];
  if (text.startsWith('[') || text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) return parseGasingQuestions(parsed);
    } catch {
      // Fall through to line-based parser
    }
  }

  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, i): GasingQuestionItem => {
      const isStar = line.startsWith('★') || line.startsWith('*') || line.toLowerCase().includes('[tantangan]');
      const clean = line
        .replace(/^[★*]+\s*/, '')
        .replace(/\[tantangan\]/gi, '')
        .replace(/^\d+[.)]\s*/, '')
        .trim();
      return {
        nomor: i + 1,
        soal: clean,
        tipe: isStar ? 'tantangan' : 'reguler',
      };
    })
    .filter((q) => q.soal.length > 0)
    .map((q, idx) => ({ ...q, nomor: idx + 1 }));
}

export function normalizeGasingSoal(raw: Record<string, unknown>, idx: number): GasingSoalItem {
  const resolvedId = asStr(
    pick(raw, ['ID_Soal', 'id', 'kode', 'ID_Paket', 'Kode_Paket', 'Kode', 'ID'], ''),
    ''
  ).trim();
  const resolvedSoal = extractGasingRawSoal(raw);
  return {
    ...raw,
    ID_Paket: resolvedId,
    ID_Soal: asStr(raw.ID_Soal ?? resolvedId, ''),
    Semester: normalizeSemester(pick(raw, ['Semester', 'semester'], 'Semester 1')),
    Judul: asStr(
      pick(raw, ['Judul', 'Judul_Latihan', 'Topik', 'Nama_Paket', 'judul'], `Latihan GASING ${idx + 1}`)
    ),
    Tahap: asStr(pick(raw, ['Tahap', 'Level', 'Tingkat', 'Materi', 'tahap'], 'Tahap 1')),
    Status: asStr(pick(raw, ['Status', 'status'], 'Aktif')),
    Instruksi: extractGasingInstruksi(raw),
    Daftar_Soal: Array.isArray(resolvedSoal)
      ? (resolvedSoal as GasingQuestionItem[])
      : asStr(resolvedSoal, ''),
  };
}

export function normalizeHasilGasing(raw: Record<string, unknown>, idx: number): HasilGasingItem {
  const rawNilai = pick(raw, ['Nilai_Guru', 'Nilai', 'Skor'], '');
  return {
    ...raw,
    ID_Gasing: asStr(pick(raw, ['ID_Gasing', 'ID', 'id'], `HG-${idx + 1}`)),
    Waktu: asStr(pick(raw, ['Waktu', 'Tanggal', 'Timestamp'], '')),
    Semester: normalizeSemester(pick(raw, ['Semester', 'semester'], 'Semester 1')),
    ID_Paket: asStr(pick(raw, ['ID_Paket', 'Paket', 'ID_Soal'], '')),
    Nama_Siswa: asStr(pick(raw, ['Nama_Siswa', 'Nama', 'Siswa'], '')),
    No_Absen: asStr(pick(raw, ['No_Absen', 'Absen', 'No'], '')),
    Foto_Siswa_URL: asStr(
      pick(raw, ['Foto_Siswa_URL', 'Link_Foto', 'File_URL', 'Foto_URL', 'URL_Foto', 'Drive_URL'], '')
    ),
    File_URL: asStr(pick(raw, ['File_URL', 'Foto_Siswa_URL', 'Link_Foto', 'URL'], '')),
    Nilai_Guru: typeof rawNilai === 'number' ? rawNilai : asStr(rawNilai, ''),
    Catatan_Guru: asStr(pick(raw, ['Catatan_Guru', 'Catatan', 'Feedback'], '')),
    Foto_Koreksi_URL: asStr(
      pick(raw, ['Foto_Koreksi_URL', 'Koreksi_URL', 'Link_Koreksi', 'File_Koreksi_URL'], '')
    ),
    Status: asStr(pick(raw, ['Status', 'status'], '')),
  };
}

export function normalizeLogEvaluasi(raw: Record<string, unknown>, idx: number): LogEvaluasiItem {
  return {
    ...raw,
    ID_Hasil: asStr(pick(raw, ['ID_Hasil', 'ID', 'id'], `EV-${idx + 1}`)),
    Waktu: asStr(pick(raw, ['Waktu', 'Tanggal', 'Timestamp'], '')),
    Semester: normalizeSemester(pick(raw, ['Semester', 'semester'], 'Semester 1')),
    Jenis_Tes: asStr(pick(raw, ['Jenis_Tes', 'Jenis', 'Kategori'], 'UH')),
    Mapel: asStr(pick(raw, ['Mapel', 'Mata_Pelajaran'], '')),
    Paket_Soal: asStr(pick(raw, ['Paket_Soal', 'Paket'], '')),
    Nama_Siswa: asStr(pick(raw, ['Nama_Siswa', 'Nama', 'Siswa'], '')),
    No_Absen: asStr(pick(raw, ['No_Absen', 'Absen'], '')),
    NISN: asStr(pick(raw, ['NISN', 'nisn'], '')),
    Tanggal_Lahir: asStr(pick(raw, ['Tanggal_Lahir', 'Tgl_Lahir'], '')),
    Skor: asNum(pick(raw, ['Skor', 'Nilai', 'Score'], 0), 0),
    Pelanggaran_Tab: asNum(pick(raw, ['Pelanggaran_Tab', 'Pelanggaran', 'Tab_Violations'], 0), 0),
    Detail_Jawaban: (raw.Detail_Jawaban ?? raw.detailJawaban ?? '[]') as string | DetailJawabanItem[],
    Status_Koreksi: asStr(pick(raw, ['Status_Koreksi', 'Status'], '')),
  };
}

export function normalizeAdminDoc(raw: Record<string, unknown>, idx: number): AdministrasiDocItem {
  return {
    ...raw,
    ID_Admin: asStr(pick(raw, ['ID_Admin', 'ID_Doc', 'ID', 'id'], `ADM-${idx + 1}`)),
    Waktu: asStr(pick(raw, ['Waktu', 'Tanggal', 'Timestamp'], '')),
    Tahun_Pelajaran: asStr(pick(raw, ['Tahun_Pelajaran', 'Tahun_Ajaran', 'Tahun'], '2025 - 2026')),
    Semester: normalizeSemester(pick(raw, ['Semester', 'semester'], 'Semester 1')),
    Kategori: asStr(pick(raw, ['Kategori', 'Jenis_Dokumen', 'Kategori_Dokumen'], 'Lainnya')),
    Judul: asStr(pick(raw, ['Judul', 'Nama_Dokumen', 'Nama_File', 'Judul_Dokumen'], 'Dokumen Administrasi')),
    File_URL: asStr(pick(raw, ['File_URL', 'Link_Drive', 'URL', 'Drive_URL', 'Link'], '')),
    Keterangan: asStr(pick(raw, ['Keterangan', 'Catatan', 'Deskripsi'], '')),
  };
}

export function parseDetailJawaban(raw: string | DetailJawabanItem[] | undefined): DetailJawabanItem[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function parseGasResponse<T = Record<string, unknown>>(res: Response): Promise<{ success: boolean; data?: T; message?: string; error?: string }> {
  const text = await res.text();
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(text);
  } catch {
    const trimmed = text.trim().slice(0, 180);
    throw new Error(
      trimmed.startsWith('<')
        ? 'Server Google Apps Script mengembalikan halaman HTML, bukan JSON. Periksa izin deployment atau parameter request.'
        : `Respons server bukan JSON yang valid: ${trimmed}`
    );
  }

  if (parsed.success === false || parsed.status === 'error') {
    throw new Error(asStr(parsed.error || parsed.message, 'Permintaan gagal diproses oleh backend.'));
  }

  return parsed as { success: boolean; data?: T; message?: string; error?: string };
}

export async function gasGet<T = Record<string, unknown>>(
  action: string,
  params: Record<string, string> = {}
): Promise<T> {
  const url = new URL(GAS_WEBAPP_URL);
  url.searchParams.set('action', action);
  url.searchParams.set('_t', String(Date.now()));
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));

  const res = await fetch(url.toString(), {
    method: 'GET',
    redirect: 'follow',
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} saat menghubungi Google Apps Script.`);
  }

  const parsed = await parseGasResponse<T>(res);
  return (parsed.data ?? parsed) as T;
}

export async function gasPost<T = Record<string, unknown>>(
  action: string,
  payload: Record<string, unknown> = {}
): Promise<{ data?: T; message?: string }> {
  const bodyPayload = {
    action,
    ...payload,
  };

  const res = await fetch(GAS_WEBAPP_URL, {
    method: 'POST',
    redirect: 'follow',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify(bodyPayload),
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} saat mengirim data (${action}).`);
  }

  const parsed = await parseGasResponse<T>(res);
  return {
    data: parsed.data,
    message: parsed.message,
  };
}

const EVAL_FLAGS_STORAGE_KEY = 'portal_k5_eval_flags_v1';

export function readLocalEvalFlags(): { keamananKetat?: boolean; tampilkanKunci?: boolean } {
  try {
    const raw = localStorage.getItem(EVAL_FLAGS_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as { keamananKetat?: boolean; tampilkanKunci?: boolean };
  } catch {
    return {};
  }
}

export function writeLocalEvalFlags(flags: { keamananKetat: boolean; tampilkanKunci: boolean }): void {
  try {
    localStorage.setItem(EVAL_FLAGS_STORAGE_KEY, JSON.stringify(flags));
  } catch {
    // Ignore storage errors
  }
}

function parseOptionalBool(val: unknown): boolean | undefined {
  if (val === undefined || val === null || val === '') return undefined;
  if (typeof val === 'boolean') return val;
  const s = String(val).trim().toLowerCase();
  if (s === 'true' || s === '1' || s === 'aktif' || s === 'ya') return true;
  if (s === 'false' || s === '0' || s === 'nonaktif' || s === 'tidak') return false;
  return undefined;
}

export async function fetchAllPortalData(): Promise<PortalData> {
  const raw = await gasGet<Record<string, unknown>>('getAllData');

  const rawPengaturan = (raw.pengaturan ?? {}) as Record<string, unknown>;
  const localFlags = readLocalEvalFlags();

  const strictFromServer = parseOptionalBool(
    rawPengaturan.KEAMANAN_KETAT ?? rawPengaturan.STRICT_MODE ?? rawPengaturan.Mode_Keamanan_Ketat
  );
  const strictBool = strictFromServer ?? localFlags.keamananKetat ?? true;

  const kunciFromServer = parseOptionalBool(
    rawPengaturan.TAMPILKAN_KUNCI ?? rawPengaturan.KUNCI_JAWABAN_AKTIF ?? rawPengaturan.SHOW_ANSWER_KEY
  );
  const tampilkanKunciBool = kunciFromServer ?? localFlags.tampilkanKunci ?? false;

  const pengaturan: PengaturanData = {
    ...rawPengaturan,
    PIN_GURU: asStr(rawPengaturan.PIN_GURU, '123456'),
    KKTP: asNum(rawPengaturan.KKTP, 75),
    TOKEN_GLOBAL: asStr(rawPengaturan.TOKEN_GLOBAL, ''),
    NAMA_KEPSEK: asStr(rawPengaturan.NAMA_KEPSEK, ''),
    NIP_KEPSEK: asStr(rawPengaturan.NIP_KEPSEK, ''),
    NAMA_GURU: asStr(rawPengaturan.NAMA_GURU, ''),
    NIP_GURU: asStr(rawPengaturan.NIP_GURU, ''),
    KEAMANAN_KETAT: strictBool,
    TAMPILKAN_KUNCI: tampilkanKunciBool,
  };

  const materiArr = Array.isArray(raw.materi)
    ? (raw.materi as Array<Record<string, unknown>>).map(normalizeMateri)
    : [];

  const soalArr = Array.isArray(raw.soal)
    ? (raw.soal as Array<Record<string, unknown>>).map(normalizeSoal)
    : [];

  const rawGasingSoal = raw.gasingSoal ?? raw.soalGasing ?? raw.Soal_GASING;
  const gasingSoalArr = Array.isArray(rawGasingSoal)
    ? (rawGasingSoal as Array<Record<string, unknown>>).map(normalizeGasingSoal)
    : [];

  const logEvaluasiArr = Array.isArray(raw.logEvaluasi)
    ? (raw.logEvaluasi as Array<Record<string, unknown>>).map(normalizeLogEvaluasi)
    : [];

  const hasilGasingArr = Array.isArray(raw.hasilGasing)
    ? (raw.hasilGasing as Array<Record<string, unknown>>).map(normalizeHasilGasing)
    : [];

  const administrasiArr = Array.isArray(raw.administrasi)
    ? (raw.administrasi as Array<Record<string, unknown>>).map(normalizeAdminDoc)
    : [];

  const daftarMapel =
    Array.isArray(raw.daftarMapel) && raw.daftarMapel.length > 0
      ? (raw.daftarMapel as string[])
      : DEFAULT_MAPEL_LIST;

  return {
    pengaturan,
    siswa: Array.isArray(raw.siswa) ? (raw.siswa as Array<Record<string, unknown>>) : [],
    logEvaluasi: logEvaluasiArr,
    hasilGasing: hasilGasingArr,
    administrasi: administrasiArr,
    raportSem1: Array.isArray(raw.raportSem1) ? (raw.raportSem1 as RaportRow[]) : [],
    raportSem2: Array.isArray(raw.raportSem2) ? (raw.raportSem2 as RaportRow[]) : [],
    materi: materiArr,
    soal: soalArr,
    gasingSoal: gasingSoalArr,
    daftarMapel,
  };
}

export function fileToBase64(file: File): Promise<{ base64: string; fileName: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      resolve({
        base64,
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
      });
    };
    reader.onerror = () => reject(new Error('Gagal membaca berkas dari perangkat.'));
    reader.readAsDataURL(file);
  });
}

export function extractYouTubeEmbedUrl(url?: string): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([A-Za-z0-9_-]{11})/,
  ];
  for (const re of patterns) {
    const match = trimmed.match(re);
    if (match?.[1]) {
      return `https://www.youtube.com/embed/${match[1]}`;
    }
  }
  return null;
}

export function formatWaktuIndo(val?: string): string {
  if (!val) return '-';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return val;
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export interface ParsedTokenConfig {
  active: boolean;
  mode: 'bersama' | 'per_jenis';
  sharedToken: string;
  perJenis: Record<'UH' | 'STS' | 'SAS' | 'SAT', string>;
}

const JENIS_KEYS: Array<'UH' | 'STS' | 'SAS' | 'SAT'> = ['UH', 'STS', 'SAS', 'SAT'];

export function parseTokenConfig(pengaturan: PengaturanData): ParsedTokenConfig {
  const rawGlobal = asStr(pengaturan.TOKEN_GLOBAL, '').trim();
  const perJenis: Record<'UH' | 'STS' | 'SAS' | 'SAT', string> = {
    UH: asStr(pengaturan.TOKEN_UH, '').trim(),
    STS: asStr(pengaturan.TOKEN_STS, '').trim(),
    SAS: asStr(pengaturan.TOKEN_SAS, '').trim(),
    SAT: asStr(pengaturan.TOKEN_SAT, '').trim(),
  };

  if (!rawGlobal && !perJenis.UH && !perJenis.STS && !perJenis.SAS && !perJenis.SAT) {
    return {
      active: false,
      mode: 'bersama',
      sharedToken: '',
      perJenis,
    };
  }

  // Check if TOKEN_GLOBAL encodes per-jenis map: e.g. "UH:ABC|STS:DEF|SAS:-|SAT:-"
  if (/(?:^|\|)\s*(UH|STS|SAS|SAT)\s*:/i.test(rawGlobal)) {
    rawGlobal.split('|').forEach((part) => {
      const idx = part.indexOf(':');
      if (idx > 0) {
        const key = part.slice(0, idx).trim().toUpperCase() as 'UH' | 'STS' | 'SAS' | 'SAT';
        const val = part.slice(idx + 1).trim();
        if (JENIS_KEYS.includes(key)) {
          perJenis[key] = val === '-' ? '' : val;
        }
      }
    });
    const anyToken = JENIS_KEYS.some((k) => perJenis[k] !== '');
    return {
      active: anyToken,
      mode: 'per_jenis',
      sharedToken: perJenis.UH || perJenis.STS || perJenis.SAS || perJenis.SAT || '',
      perJenis,
    };
  }

  // Plain shared token across UH, STS, SAS, SAT
  return {
    active: rawGlobal !== '',
    mode: 'bersama',
    sharedToken: rawGlobal,
    perJenis: {
      UH: perJenis.UH || rawGlobal,
      STS: perJenis.STS || rawGlobal,
      SAS: perJenis.SAS || rawGlobal,
      SAT: perJenis.SAT || rawGlobal,
    },
  };
}

export function serializeTokenConfig(cfg: ParsedTokenConfig): string {
  if (!cfg.active) return '';
  if (cfg.mode === 'bersama') {
    return cfg.sharedToken.trim().toUpperCase();
  }
  const parts = JENIS_KEYS.map((k) => {
    const val = (cfg.perJenis[k] || '').trim().toUpperCase();
    return `${k}:${val || '-'}`;
  });
  const hasAny = JENIS_KEYS.some((k) => (cfg.perJenis[k] || '').trim() !== '');
  return hasAny ? parts.join('|') : '';
}

export function resolveActiveToken(
  pengaturan: PengaturanData,
  jenisTes: 'UH' | 'STS' | 'SAS' | 'SAT'
): string {
  const parsed = parseTokenConfig(pengaturan);
  if (!parsed.active) return '';
  if (parsed.mode === 'bersama') {
    return parsed.sharedToken.trim();
  }
  return (parsed.perJenis[jenisTes] || '').trim();
}

export function generateRandomToken(length = 6): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return out;
}

