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

export function normalizeMapelCode(val: unknown): string {
  const raw = asStr(val).trim();
  if (!raw) return 'Bhs_Indonesia';
  const cleaned = raw
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (
    cleaned === 'bhs indonesia' ||
    cleaned === 'bahasa indonesia' ||
    cleaned === 'b indonesia' ||
    cleaned === 'b. indonesia' ||
    cleaned === 'bindo'
  ) {
    return 'Bhs_Indonesia';
  }
  if (cleaned === 'matematika' || cleaned === 'mtk' || cleaned === 'mat') {
    return 'Matematika';
  }
  if (
    cleaned === 'ipas' ||
    cleaned === 'ilmu pengetahuan alam dan sosial' ||
    cleaned === 'ipa' ||
    cleaned === 'ips'
  ) {
    return 'IPAS';
  }
  if (
    cleaned === 'pkn' ||
    cleaned === 'ppkn' ||
    cleaned.includes('pendidikan pancasila') ||
    cleaned === 'pancasila'
  ) {
    return 'PKN';
  }
  if (cleaned === 'kka kls 5' || cleaned === 'kka kelas 5' || cleaned === 'kka 5') {
    return 'KKA_Kls_5';
  }
  if (cleaned === 'kka kls 6' || cleaned === 'kka kelas 6' || cleaned === 'kka 6') {
    return 'KKA_Kls_6';
  }
  if (cleaned === 'seni rupa' || cleaned === 'seni') {
    return 'Seni_Rupa';
  }
  if (
    cleaned === 'bahasa bali' ||
    cleaned === 'bhs bali' ||
    cleaned === 'b bali' ||
    cleaned === 'b. bali' ||
    cleaned === 'bali'
  ) {
    return 'Bahasa_Bali';
  }
  return raw;
}

export function isNonPgTipe(tipe?: string): boolean {
  const s = asStr(tipe).trim().toLowerCase();
  return s.includes('uraian') || s.includes('isian') || s.includes('essay');
}

export function extractGoogleDriveId(url?: string): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  const m1 = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (m1?.[1]) return m1[1];
  const m2 = trimmed.match(/\/d\/([a-zA-Z0-9_-]+)/);
  if (m2?.[1] && trimmed.includes('google.com')) return m2[1];
  const m3 = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (m3?.[1]) return m3[1];
  return null;
}

export function buildDriveImageCandidates(rawUrl?: string): string[] {
  if (!rawUrl) return [];
  const trimmed = rawUrl.trim();
  if (!trimmed) return [];
  const id = extractGoogleDriveId(trimmed);
  if (!id) return [trimmed];
  return [
    `https://lh3.googleusercontent.com/d/${id}=w1600`,
    `https://drive.google.com/uc?export=view&id=${id}`,
    `https://drive.google.com/thumbnail?id=${id}&sz=w1600`,
    trimmed,
  ];
}

export function toDrivePreviewUrl(rawUrl?: string): string {
  if (!rawUrl) return '';
  const trimmed = rawUrl.trim();
  const id = extractGoogleDriveId(trimmed);
  if (id) {
    return `https://drive.google.com/file/d/${id}/preview`;
  }
  return trimmed;
}

export function normalizeMateri(raw: Record<string, unknown>, idx: number): MateriItem {
  const topik = asStr(pick(raw, ['Bab_Topik', 'bab_topik', 'Topik', 'Bab', 'Topik_Materi', 'topik'], ''));
  const videoUrl = asStr(
    pick(raw, ['Link_Video_Youtube', 'link_video_youtube', 'Video_URL', 'Link_YouTube', 'Link_Video', 'YouTube', 'Video'], '')
  );
  const dokumenUrl = asStr(
    pick(raw, ['Link_Dokumen_Drive', 'link_dokumen_drive', 'Dokumen_URL', 'Link_Drive', 'Link_Dokumen', 'Dokumen', 'Drive_URL'], '')
  );
  return {
    ...raw,
    ID_Materi: asStr(pick(raw, ['ID_Materi', 'id_materi', 'Kode_Materi', 'Kode', 'id', 'ID'], `MTR-${idx + 1}`)),
    Semester: normalizeSemester(pick(raw, ['Semester', 'semester'], 'Semester 1')),
    Mapel: normalizeMapelCode(pick(raw, ['Mapel', 'Mata_Pelajaran', 'mapel'], 'Bhs_Indonesia')),
    Bab_Topik: topik,
    Topik: topik,
    Judul_Materi: asStr(pick(raw, ['Judul_Materi', 'judul_materi', 'Judul', 'judul', 'title'], 'Materi Tanpa Judul')),
    Ringkasan_Materi: asStr(pick(raw, ['Ringkasan_Materi', 'ringkasan_materi', 'Ringkasan', 'ringkasan', 'Deskripsi'], '')),
    Isi_Materi: asStr(pick(raw, ['Isi_Materi', 'isi_materi', 'Isi', 'Konten', 'konten', 'Materi', 'Uraian'], '')),
    Link_Video_Youtube: videoUrl,
    Video_URL: videoUrl,
    Link_Dokumen_Drive: dokumenUrl,
    Dokumen_URL: dokumenUrl,
    Status: asStr(pick(raw, ['Status', 'status'], 'Aktif')),
    Tanggal: asStr(pick(raw, ['Tanggal', 'Waktu', 'Updated_At'], '')),
  };
}

export function normalizeSoal(raw: Record<string, unknown>, idx: number): SoalItem {
  const tipeRaw = asStr(pick(raw, ['Tipe_Soal', 'tipe_soal', 'Tipe', 'Jenis_Soal', 'tipe'], 'PG')).toLowerCase();
  const tipe: 'PG' | 'Uraian' | 'Isian Singkat' = tipeRaw.includes('isian')
    ? 'Isian Singkat'
    : tipeRaw.includes('uraian') || tipeRaw.includes('essay')
    ? 'Uraian'
    : 'PG';

  return {
    ...raw,
    ID_Soal: asStr(pick(raw, ['ID_Soal', 'id_soal', 'Kode_Soal', 'id', 'ID'], `SL-${idx + 1}`)),
    Semester: normalizeSemester(pick(raw, ['Semester', 'semester'], 'Semester 1')),
    Jenis_Tes: asStr(pick(raw, ['Jenis_Tes', 'jenis_tes', 'Jenis_Evaluasi', 'Kategori_Tes', 'Jenis'], 'UH')),
    Mapel: normalizeMapelCode(pick(raw, ['Mapel', 'Mata_Pelajaran', 'mapel'], 'Bhs_Indonesia')),
    Paket_Soal: asStr(pick(raw, ['Paket_Soal', 'paket_soal', 'Paket', 'paket'], 'Paket 1')),
    Bab_Topik: asStr(pick(raw, ['Bab_Topik', 'bab_topik', 'Topik', 'Bab'], '')),
    Status: asStr(pick(raw, ['Status', 'status'], 'Aktif')),
    Tipe_Soal: tipe,
    Pertanyaan: asStr(pick(raw, ['Pertanyaan', 'pertanyaan', 'Soal', 'Teks_Soal'], '')),
    Gambar_URL: asStr(pick(raw, ['Gambar_URL', 'gambar_url', 'Link_Gambar', 'Gambar', 'Image_URL'], '')),
    Opsi_A: asStr(pick(raw, ['Opsi_A', 'opsi_a', 'Pilihan_A', 'A', 'opsiA'], '')),
    Opsi_B: asStr(pick(raw, ['Opsi_B', 'opsi_b', 'Pilihan_B', 'B', 'opsiB'], '')),
    Opsi_C: asStr(pick(raw, ['Opsi_C', 'opsi_c', 'Pilihan_C', 'C', 'opsiC'], '')),
    Opsi_D: asStr(pick(raw, ['Opsi_D', 'opsi_d', 'Pilihan_D', 'D', 'opsiD'], '')),
    Kunci_Jawaban: asStr(pick(raw, ['Kunci_Jawaban', 'kunci_jawaban', 'Kunci', 'Jawaban_Benar', 'kunci'], '')),
    Kisi_Kisi: asStr(pick(raw, ['Kisi_Kisi', 'kisi_kisi', 'Indikator', 'Kisi', 'Kompetensi'], '')),
    Bobot: asNum(pick(raw, ['Bobot', 'bobot', 'Skor_Maks', 'Poin'], 1), 1),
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
  const rawNilai = pick(raw, ['Nilai_Guru', 'nilai_guru', 'Nilai', 'Skor'], '');
  const fotoSiswa = asStr(
    pick(
      raw,
      [
        'Link_Foto_Drive',
        'link_foto_drive',
        'Foto_Siswa_URL',
        'Link_Foto',
        'File_URL',
        'Foto_URL',
        'URL_Foto',
        'Drive_URL',
      ],
      ''
    )
  );
  const fotoKoreksi = asStr(
    pick(
      raw,
      [
        'Link_Foto_Koreksi',
        'link_foto_koreksi',
        'Foto_Koreksi_URL',
        'Koreksi_URL',
        'Link_Koreksi',
        'File_Koreksi_URL',
      ],
      ''
    )
  );
  return {
    ...raw,
    ID_Gasing: asStr(pick(raw, ['ID_Gasing', 'id_gasing', 'ID', 'id'], `HG-${idx + 1}`)),
    Waktu: asStr(pick(raw, ['Waktu', 'Tanggal', 'Timestamp'], '')),
    Semester: normalizeSemester(pick(raw, ['Semester', 'semester'], 'Semester 1')),
    ID_Paket: asStr(pick(raw, ['ID_Paket', 'id_paket', 'Paket', 'ID_Soal'], '')),
    Nama_Siswa: asStr(pick(raw, ['Nama_Siswa', 'nama_siswa', 'Nama', 'Siswa'], '')),
    No_Absen: asStr(pick(raw, ['No_Absen', 'no_absen', 'Absen', 'No'], '')),
    Link_Foto_Drive: fotoSiswa,
    Foto_Siswa_URL: fotoSiswa,
    File_URL: fotoSiswa,
    Nilai_Guru: typeof rawNilai === 'number' ? rawNilai : asStr(rawNilai, ''),
    Catatan_Guru: asStr(pick(raw, ['Catatan_Guru', 'catatan_guru', 'Catatan', 'Feedback'], '')),
    Link_Foto_Koreksi: fotoKoreksi,
    Foto_Koreksi_URL: fotoKoreksi,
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
    Mapel: normalizeMapelCode(pick(raw, ['Mapel', 'Mata_Pelajaran', 'mapel'], '')),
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
  const judul = asStr(
    pick(raw, ['Judul_Dokumen', 'judul_dokumen', 'Judul', 'Nama_Dokumen', 'Nama_File'], 'Dokumen Administrasi')
  );
  const fileUrl = asStr(pick(raw, ['Link_Drive', 'link_drive', 'File_URL', 'URL', 'Drive_URL', 'Link'], ''));
  const catatan = asStr(pick(raw, ['Catatan', 'catatan', 'Keterangan', 'Deskripsi'], ''));
  return {
    ...raw,
    ID_Admin: asStr(pick(raw, ['ID_Admin', 'id_admin', 'ID_Doc', 'ID', 'id'], `ADM-${idx + 1}`)),
    Waktu: asStr(pick(raw, ['Waktu', 'Tanggal', 'Timestamp'], '')),
    Tahun_Pelajaran: asStr(pick(raw, ['Tahun_Pelajaran', 'tahun_pelajaran', 'Tahun_Ajaran', 'Tahun'], '2025 - 2026')),
    Semester: normalizeSemester(pick(raw, ['Semester', 'semester'], 'Semester 1')),
    Kategori: asStr(pick(raw, ['Kategori', 'kategori', 'Jenis_Dokumen', 'Kategori_Dokumen'], 'Lainnya')),
    Judul_Dokumen: judul,
    Judul: judul,
    Link_Drive: fileUrl,
    File_URL: fileUrl,
    Catatan: catatan,
    Keterangan: catatan,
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
const PENGATURAN_STORAGE_KEY = 'portal_k5_pengaturan_v1';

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

export function readLocalPengaturan(): Partial<PengaturanData> {
  try {
    const raw = localStorage.getItem(PENGATURAN_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<PengaturanData>;
  } catch {
    return {};
  }
}

export function writeLocalPengaturan(patch: Partial<PengaturanData>): void {
  try {
    const current = readLocalPengaturan();
    localStorage.setItem(PENGATURAN_STORAGE_KEY, JSON.stringify({ ...current, ...patch }));
  } catch {
    // Ignore storage errors
  }
}

function parsePengaturanObject(rawVal: unknown): Record<string, unknown> {
  if (!rawVal) return {};
  if (Array.isArray(rawVal)) {
    const out: Record<string, unknown> = {};
    (rawVal as Array<Record<string, unknown>>).forEach((row) => {
      if (row && typeof row === 'object') {
        const k = asStr(pick(row, ['Key', 'key', 'Nama', 'Parameter', 'Setting', 'Kode'], ''), '').trim();
        const v = row.Value ?? row.value ?? row.Nilai ?? row.nilai ?? row.Isi ?? '';
        if (k) {
          out[k] = v;
        } else {
          Object.assign(out, row);
        }
      }
    });
    return out;
  }
  if (typeof rawVal === 'object') {
    return rawVal as Record<string, unknown>;
  }
  return {};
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

  const rawPengaturan = parsePengaturanObject(raw.pengaturan);
  const localFlags = readLocalEvalFlags();
  const localPengaturan = readLocalPengaturan();

  const strictFromServer = parseOptionalBool(
    rawPengaturan.KEAMANAN_KETAT ?? rawPengaturan.STRICT_MODE ?? rawPengaturan.Mode_Keamanan_Ketat
  );
  const strictBool = strictFromServer ?? localFlags.keamananKetat ?? true;

  const kunciFromServer = parseOptionalBool(
    rawPengaturan.TAMPILKAN_KUNCI ?? rawPengaturan.KUNCI_JAWABAN_AKTIF ?? rawPengaturan.SHOW_ANSWER_KEY
  );
  const tampilkanKunciBool = kunciFromServer ?? localFlags.tampilkanKunci ?? false;

  const serverPin = asStr(pick(rawPengaturan, ['PIN_GURU', 'pin_guru', 'PIN'], ''), '').trim();
  const localPin = asStr(localPengaturan.PIN_GURU, '').trim();
  const resolvedPin = serverPin || localPin || '123456';

  const resolvedKepsek = asStr(
    pick(rawPengaturan, ['NAMA_KEPSEK', 'nama_kepsek', 'Kepala_Sekolah'], ''),
    ''
  ).trim() || asStr(localPengaturan.NAMA_KEPSEK, '');
  const resolvedNipKepsek = asStr(
    pick(rawPengaturan, ['NIP_KEPSEK', 'nip_kepsek'], ''),
    ''
  ).trim() || asStr(localPengaturan.NIP_KEPSEK, '');
  const resolvedGuru = asStr(
    pick(rawPengaturan, ['NAMA_GURU', 'nama_guru', 'Wali_Kelas'], ''),
    ''
  ).trim() || asStr(localPengaturan.NAMA_GURU, '');
  const resolvedNipGuru = asStr(
    pick(rawPengaturan, ['NIP_GURU', 'nip_guru'], ''),
    ''
  ).trim() || asStr(localPengaturan.NIP_GURU, '');

  const pengaturan: PengaturanData = {
    ...localPengaturan,
    ...rawPengaturan,
    PIN_GURU: resolvedPin,
    KKTP: asNum(rawPengaturan.KKTP ?? localPengaturan.KKTP, 75),
    TOKEN_GLOBAL: asStr(rawPengaturan.TOKEN_GLOBAL, ''),
    NAMA_KEPSEK: resolvedKepsek,
    NIP_KEPSEK: resolvedNipKepsek,
    NAMA_GURU: resolvedGuru,
    NIP_GURU: resolvedNipGuru,
    KEAMANAN_KETAT: strictBool,
    TAMPILKAN_KUNCI: tampilkanKunciBool,
  };

  if (serverPin || resolvedKepsek || resolvedGuru) {
    writeLocalPengaturan({
      ...(serverPin ? { PIN_GURU: serverPin } : {}),
      ...(resolvedKepsek ? { NAMA_KEPSEK: resolvedKepsek } : {}),
      ...(resolvedNipKepsek ? { NIP_KEPSEK: resolvedNipKepsek } : {}),
      ...(resolvedGuru ? { NAMA_GURU: resolvedGuru } : {}),
      ...(resolvedNipGuru ? { NIP_GURU: resolvedNipGuru } : {}),
    });
  }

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
      ? Array.from(new Set((raw.daftarMapel as string[]).map((m) => normalizeMapelCode(m))))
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

