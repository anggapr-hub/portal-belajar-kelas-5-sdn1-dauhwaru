import { DEFAULT_MAPEL_LIST, GAS_WEBAPP_URL, GURU_MAPEL_ALLOWED_CODES } from '../constants';
import {
  AdministrasiDocItem,
  DetailJawabanItem,
  GasingQuestionItem,
  GasingSoalItem,
  GuruRole,
  GuruSession,
  HasilGasingItem,
  LogEvaluasiItem,
  MateriItem,
  PengaturanData,
  PortalData,
  RaportRow,
  SoalItem,
} from '../types';
import {
  extractReferensiFromIsiMateri,
  normalizeReferensiLinks,
} from '../utils/materiReferensi';
import { sortMateriList } from '../utils/materiFormat';

function pick(obj: Record<string, unknown>, keys: string[], fallback: unknown = ''): unknown {
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') {
      return obj[k];
    }
  }
  return fallback;
}

function normalizeLookupKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function collectCandidateObjects(root: Record<string, unknown>): Array<Record<string, unknown>> {
  const result: Array<Record<string, unknown>> = [root];
  const nestedKeys = ['data', 'submission', 'item', 'raw', 'payload', 'row'];
  for (const nk of nestedKeys) {
    const val = root[nk];
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      result.push(val as Record<string, unknown>);
    }
  }
  return result;
}

export function deepPick(
  obj: unknown,
  keys: string[],
  fallback: unknown = ''
): unknown {
  if (!obj || typeof obj !== 'object') return fallback;
  const containers = collectCandidateObjects(obj as Record<string, unknown>);

  // Pass 1: exact or case-insensitive key match across root & nested containers
  for (const container of containers) {
    const lowerMap = new Map<string, string>();
    Object.keys(container).forEach((actualKey) => {
      lowerMap.set(actualKey.toLowerCase(), actualKey);
    });
    for (const k of keys) {
      const matchedKey =
        container[k] !== undefined ? k : lowerMap.get(k.toLowerCase());
      if (matchedKey !== undefined) {
        const val = container[matchedKey];
        if (val !== undefined && val !== null && String(val).trim() !== '') {
          return val;
        }
      }
    }
  }

  // Pass 2: normalized alphanumeric match (handles No. Absen vs no_absen vs noAbsen)
  for (const container of containers) {
    const normMap = new Map<string, string>();
    Object.keys(container).forEach((actualKey) => {
      const norm = normalizeLookupKey(actualKey);
      if (norm && !normMap.has(norm)) {
        normMap.set(norm, actualKey);
      }
    });
    for (const k of keys) {
      const matchedKey = normMap.get(normalizeLookupKey(k));
      if (matchedKey !== undefined) {
        const val = container[matchedKey];
        if (val !== undefined && val !== null && String(val).trim() !== '') {
          return val;
        }
      }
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
  const lower = raw.toLowerCase().replace(/\s+/g, ' ');
  if (
    lower === '2' ||
    lower === 'genap' ||
    lower === 'ii' ||
    /\bii$/.test(lower) ||
    lower.includes('2')
  ) {
    return 'Semester 2';
  }
  if (
    lower === '1' ||
    lower === 'ganjil' ||
    lower === 'gasal' ||
    lower === 'i' ||
    /\bi$/.test(lower) ||
    lower.includes('1')
  ) {
    return 'Semester 1';
  }
  return raw;
}

export function resolveStrictSemester(val: unknown): 'Semester 1' | 'Semester 2' | '' {
  const raw = asStr(val).trim();
  if (!raw) return '';
  const lower = raw.toLowerCase().replace(/\s+/g, ' ');
  if (
    lower === '1' ||
    lower === 's1' ||
    lower === 'sem 1' ||
    lower === 'semester 1' ||
    lower === 'ganjil' ||
    lower === 'gasal' ||
    lower === 'i' ||
    lower === 'sem i' ||
    lower === 'semester i'
  ) {
    return 'Semester 1';
  }
  if (
    lower === '2' ||
    lower === 's2' ||
    lower === 'sem 2' ||
    lower === 'semester 2' ||
    lower === 'genap' ||
    lower === 'ii' ||
    lower === 'sem ii' ||
    lower === 'semester ii'
  ) {
    return 'Semester 2';
  }
  return '';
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
  if (
    cleaned === 'kka kls 5' ||
    cleaned === 'kka kelas 5' ||
    cleaned === 'kka 5' ||
    cleaned === 'koding kelas 5'
  ) {
    return 'KKA_Kls_5';
  }
  if (
    cleaned === 'kka kls 6' ||
    cleaned === 'kka kelas 6' ||
    cleaned === 'kka 6' ||
    cleaned === 'koding kelas 6'
  ) {
    return 'KKA_Kls_6';
  }
  if (cleaned === 'seni rupa' || cleaned === 'seni' || cleaned === 'sbdp') {
    return 'Seni_Rupa';
  }
  if (
    cleaned === 'bahasa bali' ||
    cleaned === 'bhs bali' ||
    cleaned === 'b bali' ||
    cleaned === 'b. bali' ||
    cleaned === 'basa bali' ||
    cleaned === 'bali'
  ) {
    return 'Bahasa_Bali';
  }
  if (
    cleaned === 'agama' ||
    cleaned === 'pendidikan agama' ||
    cleaned === 'pendidikan agama dan budi pekerti' ||
    cleaned === 'agama dan budi pekerti' ||
    cleaned === 'agama budi pekerti' ||
    cleaned === 'pai' ||
    cleaned === 'pah' ||
    cleaned === 'pak' ||
    cleaned === 'pab' ||
    cleaned === 'pabp' ||
    cleaned.startsWith('pendidikan agama') ||
    cleaned.startsWith('agama ')
  ) {
    return 'Agama';
  }
  return raw;
}

export function resolveStrictMapelCode(
  val: unknown,
  knownMapelList: string[] = DEFAULT_MAPEL_LIST
): string {
  const raw = asStr(val).trim();
  if (!raw) return '';
  const normalized = normalizeMapelCode(raw);
  const pool = knownMapelList.length > 0 ? knownMapelList : DEFAULT_MAPEL_LIST;
  const matched = pool.find(
    (code) =>
      code.toLowerCase() === normalized.toLowerCase() ||
      code.replace(/_/g, ' ').toLowerCase() === normalized.replace(/_/g, ' ').toLowerCase()
  );
  if (matched) return matched;
  if ((DEFAULT_MAPEL_LIST as readonly string[]).includes(normalized)) return normalized;
  return '';
}

export function resolveStrictJenisTes(val: unknown): 'UH' | 'STS' | 'SAS' | 'SAT' | '' {
  const raw = asStr(val).trim();
  if (!raw) return '';
  const upper = raw.toUpperCase().replace(/\s+/g, ' ');
  if (upper === 'UH' || upper.includes('ULANGAN HARIAN') || upper.includes('(UH)')) return 'UH';
  if (upper === 'STS' || upper.includes('TENGAH SEMESTER') || upper.includes('(STS)')) return 'STS';
  if (upper === 'SAS' || upper.includes('AKHIR SEMESTER') || upper.includes('(SAS)')) return 'SAS';
  if (upper === 'SAT' || upper.includes('AKHIR TAHUN') || upper.includes('(SAT)')) return 'SAT';
  return '';
}

export function isNonPgTipe(tipe?: string): boolean {
  const s = asStr(tipe).trim().toLowerCase();
  return (
    s.includes('uraian') ||
    s.includes('isian') ||
    s.includes('singkat') ||
    s.includes('essay')
  );
}

export function isSoalStatusAktif(status: unknown): boolean {
  const st = asStr(status, 'Aktif').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!st) return true;
  if (
    st.includes('nonaktif') ||
    st.includes('non-aktif') ||
    st.includes('non aktif') ||
    st.includes('tidak aktif') ||
    st.includes('belum aktif') ||
    st.includes('tidak diujikan') ||
    st === 'draft' ||
    st === 'arsip' ||
    st === 'archived' ||
    st === 'false' ||
    st === '0' ||
    st === 'tidak' ||
    st === 'off' ||
    st === 'inactive' ||
    st === 'disabled' ||
    st === 'ditutup' ||
    st === 'tutup' ||
    st === 'sembunyi' ||
    st === 'sembunyikan' ||
    st === 'hidden'
  ) {
    return false;
  }
  return true;
}

export function normalizeJenisTes(val: unknown): string {
  const raw = asStr(val, 'UH').trim();
  if (!raw) return 'UH';
  const upper = raw.toUpperCase();
  if (upper === 'SEMUA' || upper === 'ALL') return 'Semua';
  if (upper === 'UH' || upper.includes('ULANGAN HARIAN') || upper.includes('(UH)')) return 'UH';
  if (upper === 'STS' || upper.includes('TENGAH SEMESTER') || upper.includes('(STS)')) return 'STS';
  if (upper === 'SAS' || upper.includes('AKHIR SEMESTER') || upper.includes('(SAS)')) return 'SAS';
  if (upper === 'SAT' || upper.includes('AKHIR TAHUN') || upper.includes('(SAT)')) return 'SAT';
  return upper;
}

export function normalizePaketSoal(val: unknown): string {
  const raw = asStr(val).trim().replace(/\s+/g, ' ');
  if (!raw) return 'Paket 1';
  if (/^\d+$/.test(raw)) return `Paket ${raw}`;
  const m = raw.match(/^paket\s+(.+)$/i);
  if (m?.[1]) return `Paket ${m[1].trim()}`;
  return raw;
}

export function normalizeImageSource(rawUrl?: string): string {
  if (!rawUrl) return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return trimmed;
  }
  if (/^\/9j\//.test(trimmed)) {
    return `data:image/jpeg;base64,${trimmed}`;
  }
  if (/^iVBORw0KGgo/.test(trimmed)) {
    return `data:image/png;base64,${trimmed}`;
  }
  if (/^R0lGOD/.test(trimmed)) {
    return `data:image/gif;base64,${trimmed}`;
  }
  if (/^UklGR/.test(trimmed)) {
    return `data:image/webp;base64,${trimmed}`;
  }
  if (!trimmed.startsWith('http') && trimmed.length > 80 && /[+/=]/.test(trimmed)) {
    return `data:image/jpeg;base64,${trimmed}`;
  }
  return trimmed;
}

export function extractGoogleDriveId(url?: string): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:') ||
    /^(?:\/9j\/|iVBORw0KGgo|R0lGOD|UklGR)/.test(trimmed)
  ) {
    return null;
  }
  const m1 = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
  if (m1?.[1]) return m1[1];
  const m2 = trimmed.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
  if (m2?.[1] && (trimmed.includes('google.com') || trimmed.includes('googleusercontent.com'))) {
    return m2[1];
  }
  const m3 = trimmed.match(/(?:^|[?&])id=([a-zA-Z0-9_-]{10,})/);
  if (m3?.[1]) return m3[1];
  if (/^[a-zA-Z0-9_-]{15,80}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export function buildDriveImageCandidates(rawUrl?: string): string[] {
  const normalized = normalizeImageSource(rawUrl);
  if (!normalized) return [];
  if (normalized.startsWith('data:') || normalized.startsWith('blob:')) {
    return [normalized];
  }
  const id = extractGoogleDriveId(normalized);
  if (!id) return [normalized];
  const list = [
    `https://drive.google.com/thumbnail?id=${id}&sz=w1600`,
    `https://lh3.googleusercontent.com/d/${id}=w1600`,
    `https://drive.google.com/uc?export=view&id=${id}`,
    `https://drive.google.com/uc?id=${id}`,
  ];
  if (normalized.startsWith('http') && !/drive\.google\.com\/file\/d\/[^/]+\/view/i.test(normalized)) {
    list.push(normalized);
  }
  return Array.from(new Set(list));
}

export function isExternalHttpUrl(rawUrl?: string): boolean {
  const normalized = normalizeImageSource(rawUrl);
  return /^https?:\/\//i.test(normalized);
}

export function toDriveFileOpenUrl(rawUrl?: string): string {
  const normalized = normalizeImageSource(rawUrl);
  if (!normalized) return '';
  if (normalized.startsWith('data:') || normalized.startsWith('blob:')) {
    return normalized;
  }
  const id = extractGoogleDriveId(normalized);
  if (id && (normalized.includes('google.com') || normalized.includes('googleusercontent.com') || /^[a-zA-Z0-9_-]{15,80}$/.test(normalized))) {
    return `https://drive.google.com/file/d/${id}/view`;
  }
  return normalized;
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
  const rawIsi = asStr(pick(raw, ['Isi_Materi', 'isi_materi', 'Isi', 'isi', 'Konten', 'konten', 'Materi', 'Uraian'], ''));
  const { cleanIsi, links: embeddedRefLinks } = extractReferensiFromIsiMateri(rawIsi);
  const directRefLinks = normalizeReferensiLinks(
    pick(raw, ['Referensi_Links', 'referensi_links', 'referensiLinks', 'Link_Referensi', 'link_referensi'], [])
  );
  const mergedRefLinks = normalizeReferensiLinks([...directRefLinks, ...embeddedRefLinks]);
  return {
    ...raw,
    ID_Materi: asStr(pick(raw, ['ID_Materi', 'id_materi', 'Kode_Materi', 'kode', 'Kode', 'id', 'ID'], `MTR-${idx + 1}`)),
    Semester: normalizeSemester(pick(raw, ['Semester', 'semester'], 'Semester 1')),
    Mapel: normalizeMapelCode(
      pick(raw, ['Mapel', 'Mata_Pelajaran', 'mata_pelajaran', 'mapel', 'Sheet', 'Tab', 'sheetName', 'tab'], 'Bhs_Indonesia')
    ),
    Bab_Topik: topik,
    Topik: topik,
    Judul_Materi: asStr(pick(raw, ['Judul_Materi', 'judul_materi', 'Judul', 'judul', 'title', 'Nama_Materi'], 'Materi Tanpa Judul')),
    Ringkasan_Materi: asStr(pick(raw, ['Ringkasan_Materi', 'ringkasan_materi', 'Ringkasan', 'ringkasan', 'Deskripsi'], '')),
    Isi_Materi: cleanIsi,
    Link_Video_Youtube: videoUrl,
    Video_URL: videoUrl,
    Link_Dokumen_Drive: dokumenUrl,
    Dokumen_URL: dokumenUrl,
    Referensi_Links: mergedRefLinks,
    referensiLinks: mergedRefLinks,
    Status: asStr(pick(raw, ['Status', 'status'], 'Aktif')),
    Tanggal: asStr(pick(raw, ['Tanggal', 'Waktu', 'Updated_At'], '')),
  };
}

export const WACANA_FIELD_KEYS = [
  'Teks_Bacaan',
  'teks_bacaan',
  'teksBacaan',
  'TeksBacaan',
  'Wacana',
  'wacana',
  'Bacaan',
  'bacaan',
  'Teks_Wacana',
  'teks_wacana',
  'Wacana_Teks',
  'wacana_teks',
  'Teks_Stimulus',
  'teks_stimulus',
  'Stimulus',
  'stimulus',
  'Passage',
  'passage',
  'Teks_Cerita',
  'teks_cerita',
  'Cerita',
  'cerita',
  'Narasi',
  'narasi',
  'Isi_Bacaan',
  'isi_bacaan',
];

export function stripEmbeddedWacana(rawPertanyaan: string): { wacana: string; pertanyaan: string } {
  const text = String(rawPertanyaan || '').trim();
  if (!text) return { wacana: '', pertanyaan: '' };
  const match = text.match(/^\s*\[{1,2}WACANA\]{1,2}\s*([\s\S]*?)\s*\[{1,2}\/WACANA\]{1,2}\s*([\s\S]*)$/i);
  if (match) {
    return {
      wacana: (match[1] || '').trim(),
      pertanyaan: (match[2] || '').trim(),
    };
  }
  return { wacana: '', pertanyaan: text };
}

export function resolveSoalTeksBacaan(item: unknown): string {
  if (!item || typeof item !== 'object') return '';
  const direct = asStr(deepPick(item, WACANA_FIELD_KEYS, ''), '').trim();
  if (direct) return direct;
  const rawPertanyaan = asStr(deepPick(item, ['Pertanyaan', 'pertanyaan', 'Soal', 'Teks_Soal'], ''), '');
  return stripEmbeddedWacana(rawPertanyaan).wacana;
}

export function normalizeSoal(raw: Record<string, unknown>, idx: number): SoalItem {
  const tipeRaw = asStr(
    deepPick(raw, ['Tipe_Soal', 'tipe_soal', 'Tipe', 'Jenis_Soal', 'tipe'], 'PG')
  ).toLowerCase();
  const tipe: 'PG' | 'Uraian' | 'Jawaban Singkat' =
    tipeRaw.includes('isian') || tipeRaw.includes('singkat')
      ? 'Jawaban Singkat'
      : tipeRaw.includes('uraian') || tipeRaw.includes('essay')
      ? 'Uraian'
      : 'PG';

  const rawPertanyaan = asStr(deepPick(raw, ['Pertanyaan', 'pertanyaan', 'Soal', 'Teks_Soal'], ''));
  const parsedEmbedded = stripEmbeddedWacana(rawPertanyaan);
  const directWacana = asStr(deepPick(raw, WACANA_FIELD_KEYS, ''), '').trim();

  return {
    ...raw,
    ID_Soal: asStr(
      deepPick(raw, ['ID_Soal', 'id_soal', 'Kode_Soal', 'kode', 'id', 'ID'], `SL-${idx + 1}`)
    ).trim(),
    Semester: normalizeSemester(deepPick(raw, ['Semester', 'semester'], 'Semester 1')),
    Jenis_Tes: normalizeJenisTes(
      deepPick(raw, ['Jenis_Tes', 'jenis_tes', 'Jenis_Evaluasi', 'Kategori_Tes', 'Jenis'], 'UH')
    ),
    Mapel: normalizeMapelCode(
      deepPick(raw, ['Mapel', 'Mata_Pelajaran', 'mata_pelajaran', 'mapel', 'Sheet', 'Tab', 'sheetName', 'tab'], 'Bhs_Indonesia')
    ),
    Paket_Soal: normalizePaketSoal(
      deepPick(raw, ['Paket_Soal', 'paket_soal', 'Paket', 'paket'], 'Paket 1')
    ),
    Bab_Topik: asStr(deepPick(raw, ['Bab_Topik', 'bab_topik', 'Topik', 'Bab'], '')),
    Status: isSoalStatusAktif(
      deepPick(
        raw,
        ['Status', 'status', 'Status_Soal', 'status_soal', 'Status_Aktif', 'status_aktif', 'Aktif', 'aktif', 'Diujikan', 'diujikan'],
        'Aktif'
      )
    )
      ? 'Aktif'
      : 'Nonaktif',
    Tipe_Soal: tipe,
    Teks_Bacaan: directWacana || parsedEmbedded.wacana,
    Pertanyaan: parsedEmbedded.pertanyaan,
    Gambar_URL: asStr(deepPick(raw, ['Gambar_URL', 'gambar_url', 'Link_Gambar', 'Gambar', 'Image_URL'], '')),
    Opsi_A: asStr(deepPick(raw, ['Opsi_A', 'opsi_a', 'Pilihan_A', 'A', 'opsiA'], '')),
    Opsi_B: asStr(deepPick(raw, ['Opsi_B', 'opsi_b', 'Pilihan_B', 'B', 'opsiB'], '')),
    Opsi_C: asStr(deepPick(raw, ['Opsi_C', 'opsi_c', 'Pilihan_C', 'C', 'opsiC'], '')),
    Opsi_D: asStr(deepPick(raw, ['Opsi_D', 'opsi_d', 'Pilihan_D', 'D', 'opsiD'], '')),
    Kunci_Jawaban: asStr(deepPick(raw, ['Kunci_Jawaban', 'kunci_jawaban', 'Kunci', 'Jawaban_Benar', 'kunci'], '')),
    Kisi_Kisi: asStr(deepPick(raw, ['Kisi_Kisi', 'kisi_kisi', 'Indikator', 'Kisi', 'Kompetensi'], '')),
    Bobot: asNum(deepPick(raw, ['Bobot', 'bobot', 'Skor_Maks', 'Poin'], 1), 1),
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

export const LEGACY_GASING_EXAMPLE_IDS = new Set([
  'GSG-6790',
  'GSG-4055',
  'GSG-6623',
  'GSG-4943',
]);

export function isLegacyGasingExampleId(id: string): boolean {
  const clean = asStr(id).trim().toUpperCase();
  if (!clean) return false;
  return LEGACY_GASING_EXAMPLE_IDS.has(clean);
}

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
          if (/\[(?:nonaktif|tidak\s*aktif|inactive|hidden|hapus)\]/i.test(trimmed)) return null;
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
          if (obj.aktif === false || obj.active === false) return null;
          const itemStatus = obj.Status ?? obj.status;
          if (itemStatus !== undefined && !isSoalStatusAktif(itemStatus)) return null;
          const text = asStr(
            obj.soal || obj.pertanyaan || obj.teks || obj.text || obj.question || obj.label || obj.isi,
            ''
          ).trim();
          if (!text || /\[(?:nonaktif|tidak\s*aktif|inactive|hidden|hapus)\]/i.test(text)) return null;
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
    .filter((line) => Boolean(line) && !/\[(?:nonaktif|tidak\s*aktif|inactive|hidden|hapus)\]/i.test(line))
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
    deepPick(raw, ['ID_Soal', 'ID_Paket', 'Kode_Paket', 'kode', 'Kode', 'id', 'ID'], ''),
    ''
  ).trim();
  const resolvedSoal = extractGasingRawSoal(raw);
  const rawStatus = deepPick(raw, ['Status', 'status', 'Status_Paket', 'Status_Aktif', 'aktif'], 'Aktif');
  const normalizedStatus = isSoalStatusAktif(rawStatus) ? 'Aktif' : 'Tidak Aktif';
  const judul = asStr(
    deepPick(raw, ['Judul', 'Judul_Latihan', 'Topik', 'Nama_Paket', 'judul'], ''),
    ''
  ).trim();
  return {
    ...raw,
    ID_Paket: resolvedId,
    ID_Soal: asStr(raw.ID_Soal ?? resolvedId, ''),
    Semester: normalizeSemester(deepPick(raw, ['Semester', 'semester'], 'Semester 1')),
    Judul: judul || (resolvedId ? `Paket ${resolvedId}` : `Latihan GASING ${idx + 1}`),
    Tahap: asStr(deepPick(raw, ['Tahap', 'Level', 'Tingkat', 'Materi', 'tahap'], 'Tahap 1')),
    Status: normalizedStatus,
    Instruksi: extractGasingInstruksi(raw),
    Daftar_Soal: Array.isArray(resolvedSoal)
      ? (resolvedSoal as GasingQuestionItem[])
      : asStr(resolvedSoal, ''),
  };
}

export const GASING_ABSEN_KEYS = [
  'No_Absen',
  'no_absen',
  'absen',
  'noAbsen',
  'nomor_absen',
  'No',
];

export const GASING_NAMA_KEYS = [
  'Nama_Siswa',
  'nama_siswa',
  'nama',
  'namaSiswa',
  'student_name',
  'Siswa',
];

export const GASING_FOTO_SISWA_KEYS = [
  'Link_Foto_Drive',
  'link_foto_drive',
  'Foto_Siswa_URL',
  'foto_url',
  'url_foto',
  'foto',
  'gambar',
  'file_url',
  'base64',
  'dataUrl',
  'Link_Foto',
  'Foto_URL',
  'Drive_URL',
  'Photo_URL',
  'Link',
  'URL',
];

export const GASING_FOTO_KOREKSI_KEYS = [
  'Link_Foto_Koreksi',
  'link_foto_koreksi',
  'Foto_Koreksi_URL',
  'foto_koreksi',
  'hasil_koreksi',
  'url_koreksi',
  'koreksi_url',
  'Link_Koreksi',
  'File_Koreksi_URL',
  'koreksi_base64',
  'koreksiDataUrl',
];

export function resolveGasingNoAbsen(item: unknown): string {
  return asStr(deepPick(item, GASING_ABSEN_KEYS, '')).trim();
}

export function resolveGasingNamaSiswa(item: unknown): string {
  return asStr(deepPick(item, GASING_NAMA_KEYS, '')).trim();
}

export function parseMultiImageUrls(rawVal: unknown): string[] {
  if (Array.isArray(rawVal)) {
    return rawVal
      .map((v) => normalizeImageSource(asStr(v, '')))
      .filter(Boolean);
  }
  const str = asStr(rawVal, '').trim();
  if (!str) return [];

  if (str.startsWith('[')) {
    try {
      const parsed = JSON.parse(str);
      if (Array.isArray(parsed)) {
        return parsed
          .map((v) => normalizeImageSource(asStr(v, '')))
          .filter(Boolean);
      }
    } catch {
      // Fall through to delimiter split
    }
  }

  // Split by pipe, newline, or comma only when followed by another URL/data-URI
  const parts = str.split(/\s*\|\s*|\r?\n+|,\s*(?=(?:https?:|data:|blob:))/i);
  const normalized = parts.map((p) => normalizeImageSource(p)).filter(Boolean);
  return Array.from(new Set(normalized));
}

export function resolveGasingFotoSiswaList(item: unknown): string[] {
  const fromPrimary = parseMultiImageUrls(deepPick(item, GASING_FOTO_SISWA_KEYS, ''));
  if (fromPrimary.length > 0) return fromPrimary;
  if (item && typeof item === 'object') {
    const rawList = (item as Record<string, unknown>).Foto_Siswa_List;
    if (rawList) return parseMultiImageUrls(rawList);
  }
  return [];
}

export function resolveGasingFotoSiswa(item: unknown): string {
  const list = resolveGasingFotoSiswaList(item);
  return list[0] || '';
}

export function resolveGasingFotoKoreksiList(item: unknown): string[] {
  const fromPrimary = parseMultiImageUrls(deepPick(item, GASING_FOTO_KOREKSI_KEYS, ''));
  return fromPrimary;
}

export function resolveGasingFotoKoreksi(item: unknown): string {
  const list = resolveGasingFotoKoreksiList(item);
  return list[0] || '';
}

export function hasGasingStar100(item?: Partial<HasilGasingItem> | null): boolean {
  if (!item) return false;
  const rawNilai = String(item.Nilai_Guru ?? '').trim();
  if (rawNilai === '') return false;
  const nilaiNum = Number(rawNilai);
  if (Number.isNaN(nilaiNum) || nilaiNum !== 100) return false;
  if (typeof item.Bintang_100 === 'boolean') return item.Bintang_100;
  const statusStr = String(item.Status ?? '');
  return statusStr.includes('⭐') || statusStr.toLowerCase().includes('bintang');
}

export function normalizeHasilGasing(raw: Record<string, unknown>, idx: number): HasilGasingItem {
  const rawNilai = deepPick(raw, ['Nilai_Guru', 'nilai_guru', 'Nilai', 'Skor'], '');
  const rawFotoField = asStr(deepPick(raw, GASING_FOTO_SISWA_KEYS, ''), '').trim();
  const fotoList = parseMultiImageUrls(rawFotoField);
  const fotoSiswa = fotoList[0] || '';
  const storedLinkFoto = fotoList.length > 1 ? fotoList.join(' | ') : fotoSiswa;
  const koreksiList = resolveGasingFotoKoreksiList(raw);
  const fotoKoreksi = koreksiList[0] || '';
  const storedLinkKoreksi = koreksiList.length > 1 ? koreksiList.join(' | ') : fotoKoreksi;
  const noAbsen = resolveGasingNoAbsen(raw);
  const namaSiswa = resolveGasingNamaSiswa(raw);
  const normalizedNilai = typeof rawNilai === 'number' ? rawNilai : asStr(rawNilai, '');
  const normalizedStatus = asStr(deepPick(raw, ['Status', 'status'], ''));
  const rawBintang = raw.Bintang_100 ?? raw.bintang_100 ?? raw.bintang100;
  const bintang100 =
    Number(String(normalizedNilai).trim()) === 100 &&
    (rawBintang === true ||
      String(rawBintang || '').toLowerCase() === 'true' ||
      normalizedStatus.includes('⭐') ||
      normalizedStatus.toLowerCase().includes('bintang'));
  return {
    ...raw,
    ID_Gasing: asStr(
      deepPick(raw, ['ID_Gasing', 'id_gasing', 'kode', 'ID', 'id'], `HG-${idx + 1}`)
    ).trim(),
    Waktu: asStr(deepPick(raw, ['Waktu', 'Tanggal', 'Timestamp', 'createdAt'], '')),
    Semester: normalizeSemester(deepPick(raw, ['Semester', 'semester'], 'Semester 1')),
    ID_Paket: asStr(deepPick(raw, ['ID_Paket', 'id_paket', 'Paket', 'ID_Soal'], '')).trim(),
    Nama_Siswa: namaSiswa,
    No_Absen: noAbsen,
    Link_Foto_Drive: storedLinkFoto,
    Foto_Siswa_URL: fotoSiswa,
    File_URL: fotoSiswa,
    Nilai_Guru: normalizedNilai,
    Bintang_100: bintang100,
    Catatan_Guru: asStr(
      deepPick(raw, ['Catatan_Guru', 'catatan_guru', 'Catatan', 'Feedback', 'catatan'], '')
    ),
    Link_Foto_Koreksi: storedLinkKoreksi,
    Foto_Koreksi_URL: fotoKoreksi,
    Status: normalizedStatus,
  };
}

export function normalizeLogEvaluasi(raw: Record<string, unknown>, idx: number): LogEvaluasiItem {
  return {
    ...raw,
    ID_Hasil: asStr(pick(raw, ['ID_Hasil', 'id_hasil', 'Kode_Hasil', 'kode', 'ID', 'id'], `EV-${idx + 1}`)),
    Waktu: asStr(pick(raw, ['Waktu', 'Tanggal', 'Timestamp'], '')),
    Semester: normalizeSemester(pick(raw, ['Semester', 'semester'], 'Semester 1')),
    Jenis_Tes: asStr(pick(raw, ['Jenis_Tes', 'jenis_tes', 'Jenis', 'Kategori'], 'UH')).trim(),
    Mapel: normalizeMapelCode(pick(raw, ['Mapel', 'Mata_Pelajaran', 'mata_pelajaran', 'mapel'], '')),
    Paket_Soal: normalizePaketSoal(pick(raw, ['Paket_Soal', 'paket_soal', 'Paket'], '')),
    Nama_Siswa: asStr(pick(raw, ['Nama_Siswa', 'nama_siswa', 'Nama', 'Siswa'], '')),
    No_Absen: asStr(pick(raw, ['No_Absen', 'no_absen', 'Absen'], '')),
    NISN: asStr(pick(raw, ['NISN', 'nisn'], '')),
    Tanggal_Lahir: asStr(pick(raw, ['Tanggal_Lahir', 'Tgl_Lahir'], '')),
    Skor: asNum(pick(raw, ['Skor', 'Nilai', 'Score'], 0), 0),
    Pelanggaran_Tab: asNum(pick(raw, ['Pelanggaran_Tab', 'Pelanggaran', 'Tab_Violations'], 0), 0),
    Detail_Jawaban: (raw.Detail_Jawaban ?? raw.detailJawaban ?? '[]') as string | DetailJawabanItem[],
    Status_Koreksi: asStr(pick(raw, ['Status_Koreksi', 'Status'], '')),
    Catatan_Guru: asStr(pick(raw, ['Catatan_Guru', 'catatan_guru', 'Catatan', 'Umpan_Balik'], '')),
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

let activeGuruPinInMemory = '';

export function setActiveGuruPin(pin: string): void {
  activeGuruPinInMemory = String(pin || '').trim();
}

export function getActiveGuruPin(): string {
  return activeGuruPinInMemory;
}

const GURU_AUTH_ACTIONS = new Set([
  'savePengaturan',
  'updateGuruPins',
  'upsertMateri',
  'deleteMateri',
  'upsertSoal',
  'batchUpdateSoalStatus',
  'deleteSoal',
  'gradeEvaluasi',
  'deleteEvaluasi',
  'rekapRaport',
  'deleteRaport',
  'uploadAdminDoc',
  'deleteAdminDoc',
  'upsertGasingSoal',
  'deleteGasingSoal',
  'gradeGasingGuru',
  'deleteGasingHasil',
]);

async function parseGasResponse<T = Record<string, unknown>>(
  res: Response
): Promise<{
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
  raw: Record<string, unknown>;
}> {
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

  return {
    success: Boolean(parsed.success ?? true),
    data: parsed.data as T | undefined,
    message: typeof parsed.message === 'string' ? parsed.message : undefined,
    error: typeof parsed.error === 'string' ? parsed.error : undefined,
    raw: parsed,
  };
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
  return (parsed.data ?? parsed.raw) as T;
}

export async function gasPost<T = Record<string, unknown>>(
  action: string,
  payload: Record<string, unknown> = {}
): Promise<{ data?: T; message?: string; raw?: Record<string, unknown> }> {
  const shouldAttachPin =
    GURU_AUTH_ACTIONS.has(action) &&
    activeGuruPinInMemory !== '' &&
    payload.pin === undefined;

  const bodyPayload = {
    action,
    ...(shouldAttachPin ? { pin: activeGuruPinInMemory } : {}),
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
    raw: parsed.raw,
  };
}

export async function verifyGuruPin(pinInput: string): Promise<GuruSession> {
  const cleanPin = String(pinInput || '').trim();
  if (!cleanPin) {
    throw new Error('Masukkan PIN terlebih dahulu.');
  }

  const res = await gasPost<Record<string, unknown>>('verifyPin', { pin: cleanPin });
  const dataObj =
    res.data && typeof res.data === 'object' ? (res.data as Record<string, unknown>) : {};
  const rawObj = res.raw && typeof res.raw === 'object' ? res.raw : {};
  const combined: Record<string, unknown> = { ...rawObj, ...dataObj };

  if (combined.valid === false || combined.authorized === false) {
    throw new Error(
      asStr(combined.error || combined.message || res.message, 'PIN tidak sesuai.')
    );
  }

  const rawRole = asStr(combined.role ?? combined.Role ?? '', '')
    .trim()
    .toUpperCase();
  const role: GuruRole =
    rawRole === 'GURU_MAPEL' || rawRole === 'MAPEL' || rawRole === 'GURU_AGAMA_BALI'
      ? 'GURU_MAPEL'
      : 'GURU_KELAS';

  const rawAllowed = combined.allowedMapel ?? combined.allowed_mapel ?? combined.mapelDiizinkan;
  let allowedMapel: string[] = [];
  if (Array.isArray(rawAllowed)) {
    allowedMapel = rawAllowed
      .map((item) => asStr(item).trim())
      .filter(Boolean)
      .map((item) => (item.toUpperCase() === 'ALL' ? 'ALL' : normalizeMapelCode(item)));
  } else if (typeof rawAllowed === 'string' && rawAllowed.trim() !== '') {
    allowedMapel = rawAllowed
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
      .map((item) => (item.toUpperCase() === 'ALL' ? 'ALL' : normalizeMapelCode(item)));
  }

  if (role === 'GURU_MAPEL') {
    const filtered = allowedMapel.filter((m) => m !== 'ALL');
    allowedMapel = Array.from(
      new Set(filtered.length > 0 ? filtered : GURU_MAPEL_ALLOWED_CODES)
    );
  } else if (allowedMapel.length === 0) {
    allowedMapel = ['ALL'];
  }

  return {
    role,
    allowedMapel,
    pin: cleanPin,
  };
}

const EVAL_FLAGS_STORAGE_KEY = 'portal_k5_eval_flags_v1';
const PENGATURAN_STORAGE_KEY = 'portal_k5_pengaturan_v1';
const DELETED_REGISTRY_STORAGE_KEY = 'portal_k5_deleted_registry_v1';
const PENDING_SOAL_STORAGE_KEY = 'portal_k5_pending_soal_v1';
const PENDING_SOAL_TTL_MS = 180_000;

interface PendingSoalEntry {
  savedAt: number;
  isNew: boolean;
  item: SoalItem;
}

function readPendingSavedSoal(): PendingSoalEntry[] {
  try {
    const raw = localStorage.getItem(PENDING_SOAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    return parsed.filter(
      (entry): entry is PendingSoalEntry =>
        Boolean(entry) &&
        typeof entry.savedAt === 'number' &&
        now - entry.savedAt < PENDING_SOAL_TTL_MS &&
        Boolean(entry.item?.ID_Soal)
    );
  } catch {
    return [];
  }
}

function writePendingSavedSoal(entries: PendingSoalEntry[]): void {
  try {
    if (entries.length === 0) {
      localStorage.removeItem(PENDING_SOAL_STORAGE_KEY);
      return;
    }
    localStorage.setItem(PENDING_SOAL_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage errors
  }
}

export function recordPendingSavedSoal(item: SoalItem, isNew = true): void {
  const id = String(item.ID_Soal || '').trim();
  if (!id) return;
  const entries = readPendingSavedSoal().filter((e) => e.item.ID_Soal !== id);
  entries.push({ savedAt: Date.now(), isNew, item });
  writePendingSavedSoal(entries);
}

export function removePendingSavedSoalByIds(ids: string[]): void {
  if (ids.length === 0) return;
  const idSet = new Set(ids.map((id) => id.trim()).filter(Boolean));
  if (idSet.size === 0) return;
  const remaining = readPendingSavedSoal().filter((e) => !idSet.has(e.item.ID_Soal));
  writePendingSavedSoal(remaining);
}

const SOAL_WACANA_STORAGE_KEY = 'portal_k5_soal_wacana_v1';

interface SoalWacanaEntry {
  text: string;
  updatedAt: number;
}

function readSoalWacanaMap(): Record<string, SoalWacanaEntry> {
  try {
    const raw = localStorage.getItem(SOAL_WACANA_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, SoalWacanaEntry>) : {};
  } catch {
    return {};
  }
}

export function saveSoalWacana(idSoal: string, teksBacaan: string): void {
  const cleanId = String(idSoal || '').trim();
  if (!cleanId) return;
  try {
    const current = readSoalWacanaMap();
    const trimmed = String(teksBacaan || '').trim();
    if (trimmed) {
      current[cleanId] = {
        text: trimmed,
        updatedAt: Date.now(),
      };
    } else {
      delete current[cleanId];
    }
    localStorage.setItem(SOAL_WACANA_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage errors
  }
}

function extractServerWacanaMap(rawPengaturan: Record<string, unknown>): Record<string, string> {
  const map: Record<string, string> = {};
  Object.entries(rawPengaturan).forEach(([k, v]) => {
    if (!k.startsWith('SOAL_WACANA_')) return;
    const rawStr = asStr(v, '').trim();
    if (!rawStr) return;
    try {
      const parsed = JSON.parse(rawStr);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        Object.entries(parsed as Record<string, unknown>).forEach(([id, txt]) => {
          const cleanId = String(id || '').trim();
          const cleanTxt = asStr(txt, '').trim();
          if (cleanId && cleanTxt) {
            map[cleanId] = cleanTxt;
          }
        });
      }
    } catch {
      // Ignore malformed JSON
    }
  });
  return map;
}

export async function syncSoalWacanaToServer(
  mapel: string,
  idSoal: string,
  teksBacaan: string,
  existingSoalForMapel: SoalItem[]
): Promise<void> {
  const cleanMapel = normalizeMapelCode(mapel);
  const cleanId = String(idSoal || '').trim();
  if (!cleanId) return;
  const key = `SOAL_WACANA_${cleanMapel}`;

  const nextMap: Record<string, string> = {};
  existingSoalForMapel.forEach((s) => {
    if (normalizeMapelCode(s.Mapel) !== cleanMapel) return;
    const sid = String(s.ID_Soal || '').trim();
    const w = resolveSoalTeksBacaan(s);
    if (sid && w) nextMap[sid] = w;
  });

  const cleanText = String(teksBacaan || '').trim();
  if (cleanText) {
    nextMap[cleanId] = cleanText;
  } else {
    delete nextMap[cleanId];
  }

  let serialized = JSON.stringify(nextMap);
  // Keep safely inside Google Sheets 50,000 char cell limit
  if (serialized.length > 45000) {
    const trimmedMap: Record<string, string> = cleanText ? { [cleanId]: cleanText } : {};
    for (const [k, v] of Object.entries(nextMap)) {
      if (k === cleanId) continue;
      trimmedMap[k] = v;
      if (JSON.stringify(trimmedMap).length > 45000) {
        delete trimmedMap[k];
        break;
      }
    }
    serialized = JSON.stringify(trimmedMap);
  }

  await gasPost('savePengaturan', {
    pengaturan: { [key]: serialized },
    [key]: serialized,
  });
}

const PENDING_EVAL_STORAGE_KEY = 'portal_k5_pending_eval_v1';
const PENDING_EVAL_TTL_MS = 180_000;

interface PendingEvalEntry {
  savedAt: number;
  item: LogEvaluasiItem;
}

function readPendingSavedEvaluasi(): PendingEvalEntry[] {
  try {
    const raw = localStorage.getItem(PENDING_EVAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    return parsed.filter(
      (entry): entry is PendingEvalEntry =>
        Boolean(entry) &&
        typeof entry.savedAt === 'number' &&
        now - entry.savedAt < PENDING_EVAL_TTL_MS &&
        Boolean(entry.item?.ID_Hasil)
    );
  } catch {
    return [];
  }
}

function writePendingSavedEvaluasi(entries: PendingEvalEntry[]): void {
  try {
    if (entries.length === 0) {
      localStorage.removeItem(PENDING_EVAL_STORAGE_KEY);
      return;
    }
    localStorage.setItem(PENDING_EVAL_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage errors
  }
}

export function getEvaluasiCompositeKey(item: LogEvaluasiItem): string {
  const rawWaktu = asStr(item.Waktu).trim();
  let waktuKey = rawWaktu;
  if (rawWaktu) {
    const d = new Date(rawWaktu);
    if (!Number.isNaN(d.getTime())) {
      waktuKey = d.toISOString().slice(0, 19);
    }
  }
  const rawAbsen = asStr(item.No_Absen).trim();
  const absen = /^\d+$/.test(rawAbsen) ? String(Number(rawAbsen)) : rawAbsen.toLowerCase();
  const nama = asStr(item.Nama_Siswa).trim().toLowerCase().replace(/\s+/g, ' ');
  const jenis = normalizeJenisTes(item.Jenis_Tes).toUpperCase();
  const mapel = normalizeMapelCode(item.Mapel);
  const paket = normalizePaketSoal(item.Paket_Soal).toLowerCase();
  if (!waktuKey && !nama) return '';
  return `${waktuKey}::${absen}::${nama}::${jenis}::${mapel}::${paket}`;
}

function scoreEvalCompleteness(ev: LogEvaluasiItem): number {
  let score = 0;
  const status = asStr(ev.Status_Koreksi).trim().toLowerCase();
  if (status.includes('sudah dikoreksi')) score += 4;
  else if (status.includes('selesai')) score += 2;
  if (asStr(ev.Catatan_Guru).trim() !== '') score += 2;
  const details = parseDetailJawaban(ev.Detail_Jawaban);
  if (details.some((d) => (d.skorItem ?? 0) > 0 || (isNonPgTipe(d.tipe) && d.benar !== null && d.benar !== undefined))) {
    score += 1;
  }
  return score;
}

export function deduplicateLogEvaluasi(rows: LogEvaluasiItem[]): LogEvaluasiItem[] {
  const result: LogEvaluasiItem[] = [];
  const idxById = new Map<string, number>();
  const idxByComp = new Map<string, number>();

  rows.forEach((row) => {
    const id = asStr(row.ID_Hasil).trim();
    const comp = getEvaluasiCompositeKey(row);

    let existingIdx = id && idxById.has(id) ? idxById.get(id)! : -1;
    if (existingIdx === -1 && comp && idxByComp.has(comp)) {
      existingIdx = idxByComp.get(comp)!;
    }

    if (existingIdx === -1) {
      const nextIdx = result.length;
      result.push(row);
      if (id) idxById.set(id, nextIdx);
      if (comp) idxByComp.set(comp, nextIdx);
    } else {
      const prev = result[existingIdx];
      const prevRank = scoreEvalCompleteness(prev);
      const nextRank = scoreEvalCompleteness(row);
      const prevMs = parseTimestampMs(prev.Waktu) ?? 0;
      const nextMs = parseTimestampMs(row.Waktu) ?? 0;
      // Pick the richer row; on tie, prefer the newer timestamp (or later write)
      if (nextRank > prevRank || (nextRank === prevRank && nextMs >= prevMs)) {
        const merged: LogEvaluasiItem = {
          ...prev,
          ...row,
          ID_Hasil: asStr(row.ID_Hasil || prev.ID_Hasil).trim(),
          Catatan_Guru:
            row.Catatan_Guru !== undefined && String(row.Catatan_Guru).trim() !== ''
              ? row.Catatan_Guru
              : prev.Catatan_Guru || '',
        };
        result[existingIdx] = merged;
        const mergedId = asStr(merged.ID_Hasil).trim();
        const mergedComp = getEvaluasiCompositeKey(merged);
        if (mergedId) idxById.set(mergedId, existingIdx);
        if (mergedComp) idxByComp.set(mergedComp, existingIdx);
      }
    }
  });

  return result;
}

export function recordPendingSavedEvaluasi(item: LogEvaluasiItem): void {
  const id = String(item.ID_Hasil || '').trim();
  if (!id) return;
  const comp = getEvaluasiCompositeKey(item);
  const entries = readPendingSavedEvaluasi().filter(
    (e) => e.item.ID_Hasil !== id && (!comp || getEvaluasiCompositeKey(e.item) !== comp)
  );
  entries.push({ savedAt: Date.now(), item });
  writePendingSavedEvaluasi(entries);
}

export function removePendingSavedEvaluasiByIds(ids: string[]): void {
  if (ids.length === 0) return;
  const idSet = new Set(ids.map((id) => id.trim()).filter(Boolean));
  if (idSet.size === 0) return;
  const remaining = readPendingSavedEvaluasi().filter((e) => !idSet.has(asStr(e.item.ID_Hasil).trim()));
  writePendingSavedEvaluasi(remaining);
}

export function removePendingSavedEvaluasiByKeys(keys: string[]): void {
  if (keys.length === 0) return;
  const keySet = new Set(keys.map((k) => k.trim()).filter(Boolean));
  if (keySet.size === 0) return;
  const remaining = readPendingSavedEvaluasi().filter((e) => {
    const itemKeys = getEvaluasiSyncKeys(e.item);
    return !itemKeys.some((k) => keySet.has(k));
  });
  writePendingSavedEvaluasi(remaining);
}

const PENDING_GASING_SOAL_STORAGE_KEY = 'portal_k5_pending_gasing_soal_v1';
const PENDING_GASING_HASIL_STORAGE_KEY = 'portal_k5_pending_gasing_hasil_v1';

interface PendingGasingSoalEntry {
  savedAt: number;
  item: GasingSoalItem;
}

interface PendingGasingHasilEntry {
  savedAt: number;
  item: HasilGasingItem;
}

function readPendingSavedGasingSoal(): PendingGasingSoalEntry[] {
  try {
    const raw = localStorage.getItem(PENDING_GASING_SOAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    return parsed.filter(
      (entry): entry is PendingGasingSoalEntry =>
        Boolean(entry) &&
        typeof entry.savedAt === 'number' &&
        now - entry.savedAt < PENDING_EVAL_TTL_MS &&
        Boolean(getGasingPackageId(entry.item || {}))
    );
  } catch {
    return [];
  }
}

function writePendingSavedGasingSoal(entries: PendingGasingSoalEntry[]): void {
  try {
    if (entries.length === 0) {
      localStorage.removeItem(PENDING_GASING_SOAL_STORAGE_KEY);
      return;
    }
    localStorage.setItem(PENDING_GASING_SOAL_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage errors
  }
}

export function recordPendingSavedGasingSoal(item: GasingSoalItem): void {
  const id = getGasingPackageId(item);
  if (!id) return;
  const entries = readPendingSavedGasingSoal().filter((e) => getGasingPackageId(e.item) !== id);
  entries.push({ savedAt: Date.now(), item });
  writePendingSavedGasingSoal(entries);
}

export function removePendingSavedGasingSoalByIds(ids: string[]): void {
  if (ids.length === 0) return;
  const set = new Set(ids.map((id) => id.trim()).filter(Boolean));
  writePendingSavedGasingSoal(
    readPendingSavedGasingSoal().filter((e) => !set.has(getGasingPackageId(e.item)))
  );
}

function readPendingSavedGasingHasil(): PendingGasingHasilEntry[] {
  try {
    const raw = localStorage.getItem(PENDING_GASING_HASIL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    return parsed.filter(
      (entry): entry is PendingGasingHasilEntry =>
        Boolean(entry) &&
        typeof entry.savedAt === 'number' &&
        now - entry.savedAt < PENDING_EVAL_TTL_MS &&
        Boolean(entry.item?.ID_Gasing)
    );
  } catch {
    return [];
  }
}

function writePendingSavedGasingHasil(entries: PendingGasingHasilEntry[]): void {
  try {
    if (entries.length === 0) {
      localStorage.removeItem(PENDING_GASING_HASIL_STORAGE_KEY);
      return;
    }
    localStorage.setItem(PENDING_GASING_HASIL_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage errors
  }
}

export function recordPendingSavedGasingHasil(item: HasilGasingItem): void {
  const id = String(item.ID_Gasing || '').trim();
  if (!id) return;
  const entries = readPendingSavedGasingHasil().filter((e) => e.item.ID_Gasing !== id);
  entries.push({ savedAt: Date.now(), item });
  writePendingSavedGasingHasil(entries);
}

export function getGasingBaseSubmissionId(id: string): string {
  return asStr(id).trim().replace(/-P\d+$/i, '');
}

function isSplitHelperGasingId(id: string): boolean {
  return /-P\d+$/i.test(asStr(id).trim());
}

function parseTimestampMs(raw: unknown): number | null {
  const s = asStr(raw).trim();
  if (!s) return null;
  const ms = Date.parse(s);
  return Number.isNaN(ms) ? null : ms;
}

function getGasingStudentPaketKey(item: HasilGasingItem): string {
  const absen = resolveGasingNoAbsen(item).toLowerCase();
  const nama = resolveGasingNamaSiswa(item).toLowerCase().replace(/\s+/g, ' ');
  const paket = asStr(item.ID_Paket).trim().toLowerCase().replace(/\s+/g, ' ');
  if (!nama || !paket) return '';
  return `${absen}::${nama}::${paket}`;
}

function mergeTwoHasilGasing(prev: HasilGasingItem, row: HasilGasingItem): HasilGasingItem {
  const prevId = asStr(prev.ID_Gasing).trim();
  const rowId = asStr(row.ID_Gasing).trim();
  const prevIsHelper = isSplitHelperGasingId(prevId);
  const rowIsHelper = isSplitHelperGasingId(rowId);

  // Prefer the non-helper (primary) record as anchor
  const primary = prevIsHelper && !rowIsHelper ? row : prev;
  const secondary = primary === prev ? row : prev;

  const primaryFotos = resolveGasingFotoSiswaList(primary);
  const secondaryFotos = resolveGasingFotoSiswaList(secondary);
  const mergedFotos = Array.from(new Set([...primaryFotos, ...secondaryFotos])).filter(Boolean);
  const mergedLinkFoto =
    mergedFotos.length > 1
      ? mergedFotos.join(' | ')
      : mergedFotos[0] || primary.Link_Foto_Drive || secondary.Link_Foto_Drive || '';

  const primaryKoreksi = resolveGasingFotoKoreksiList(primary);
  const secondaryKoreksi = resolveGasingFotoKoreksiList(secondary);
  const mergedKoreksiList = Array.from(new Set([...primaryKoreksi, ...secondaryKoreksi])).filter(Boolean);
  const mergedLinkKoreksi =
    mergedKoreksiList.length > 1
      ? mergedKoreksiList.join(' | ')
      : mergedKoreksiList[0] || '';

  const primaryNilai = asStr(primary.Nilai_Guru).trim();
  const secondaryNilai = asStr(secondary.Nilai_Guru).trim();
  const resolvedNilai =
    primaryNilai !== '' ? primary.Nilai_Guru : secondaryNilai !== '' ? secondary.Nilai_Guru : '';

  const resolvedCatatan =
    asStr(primary.Catatan_Guru).trim() || asStr(secondary.Catatan_Guru).trim() || '';

  const mergedIdSet = new Set<string>([
    ...(Array.isArray(prev._mergedIds) ? prev._mergedIds : []),
    ...(Array.isArray(row._mergedIds) ? row._mergedIds : []),
    prevId,
    rowId,
  ].filter(Boolean));

  const canonicalId = getGasingBaseSubmissionId(asStr(primary.ID_Gasing).trim()) || asStr(primary.ID_Gasing).trim();
  const hasNilai = asStr(resolvedNilai).trim() !== '';
  const resolvedBintang =
    primaryNilai !== ''
      ? hasGasingStar100(primary)
      : secondaryNilai !== ''
      ? hasGasingStar100(secondary)
      : false;

  return {
    ...secondary,
    ...primary,
    ID_Gasing: canonicalId,
    Link_Foto_Drive: mergedLinkFoto,
    Foto_Siswa_URL: mergedFotos[0] || '',
    File_URL: mergedFotos[0] || '',
    Nilai_Guru: resolvedNilai,
    Bintang_100: resolvedBintang,
    Catatan_Guru: resolvedCatatan,
    Link_Foto_Koreksi: mergedLinkKoreksi,
    Foto_Koreksi_URL: mergedKoreksiList[0] || '',
    Status: hasNilai
      ? resolvedBintang
        ? 'Sudah Dikoreksi ⭐'
        : 'Sudah Dikoreksi'
      : asStr(primary.Status || secondary.Status || 'Belum Dikoreksi'),
    _mergedIds: Array.from(mergedIdSet),
  };
}

export function deduplicateHasilGasing(rows: HasilGasingItem[]): HasilGasingItem[] {
  const result: HasilGasingItem[] = [];
  const idxByBaseId = new Map<string, number>();

  rows.forEach((row) => {
    const rawId = asStr(row.ID_Gasing).trim();
    const baseId = getGasingBaseSubmissionId(rawId);

    let existingIdx = baseId ? idxByBaseId.get(baseId) : undefined;

    // Fallback: merge rows from the exact same student + absen + paket submitted within 90s
    // (catches legacy split multi-photo uploads even if their IDs lacked -P2 suffix)
    if (existingIdx === undefined) {
      const spKey = getGasingStudentPaketKey(row);
      const rowMs = parseTimestampMs(row.Waktu);
      if (spKey && rowMs !== null) {
        const matchIdx = result.findIndex((cand) => {
          if (getGasingStudentPaketKey(cand) !== spKey) return false;
          const candMs = parseTimestampMs(cand.Waktu);
          if (candMs === null) return false;
          return Math.abs(candMs - rowMs) <= 90_000;
        });
        if (matchIdx !== -1) {
          existingIdx = matchIdx;
        }
      }
    }

    if (existingIdx === undefined) {
      const normalizedItem: HasilGasingItem = rawId
        ? {
            ...row,
            ID_Gasing: baseId || rawId,
            _mergedIds: Array.from(
              new Set([...(Array.isArray(row._mergedIds) ? row._mergedIds : []), rawId].filter(Boolean))
            ),
          }
        : row;
      const nextIdx = result.length;
      result.push(normalizedItem);
      if (baseId) idxByBaseId.set(baseId, nextIdx);
    } else {
      const merged = mergeTwoHasilGasing(result[existingIdx], row);
      result[existingIdx] = merged;
      if (baseId) idxByBaseId.set(baseId, existingIdx);
    }
  });

  return result;
}

export type DeletedCategoryKey =
  | 'materi'
  | 'soal'
  | 'evaluasi'
  | 'gasingSoal'
  | 'gasingHasil'
  | 'administrasi'
  | 'raportSem1'
  | 'raportSem2';

type DeletedRegistry = Record<DeletedCategoryKey, string[]>;

const EMPTY_DELETED_REGISTRY: DeletedRegistry = {
  materi: [],
  soal: [],
  evaluasi: [],
  gasingSoal: [],
  gasingHasil: [],
  administrasi: [],
  raportSem1: [],
  raportSem2: [],
};

export function readDeletedRegistry(): DeletedRegistry {
  try {
    const raw = localStorage.getItem(DELETED_REGISTRY_STORAGE_KEY);
    if (!raw) return { ...EMPTY_DELETED_REGISTRY };
    const parsed = JSON.parse(raw) as Partial<DeletedRegistry>;
    return {
      materi: Array.isArray(parsed.materi) ? parsed.materi : [],
      soal: Array.isArray(parsed.soal) ? parsed.soal : [],
      evaluasi: Array.isArray(parsed.evaluasi) ? parsed.evaluasi : [],
      gasingSoal: Array.isArray(parsed.gasingSoal) ? parsed.gasingSoal : [],
      gasingHasil: Array.isArray(parsed.gasingHasil) ? parsed.gasingHasil : [],
      administrasi: Array.isArray(parsed.administrasi) ? parsed.administrasi : [],
      raportSem1: Array.isArray(parsed.raportSem1) ? parsed.raportSem1 : [],
      raportSem2: Array.isArray(parsed.raportSem2) ? parsed.raportSem2 : [],
    };
  } catch {
    return { ...EMPTY_DELETED_REGISTRY };
  }
}

function writeDeletedRegistry(registry: DeletedRegistry): void {
  try {
    localStorage.setItem(DELETED_REGISTRY_STORAGE_KEY, JSON.stringify(registry));
  } catch {
    // Ignore storage errors
  }
}

export function getMateriSyncKeys(item: MateriItem): string[] {
  const id = asStr(item.ID_Materi).trim();
  const keys: string[] = [];
  if (id) keys.push(`id:${id}`);
  if (!id || /^MTR-\d+$/.test(id)) {
    keys.push(`sig:${normalizeMapelCode(item.Mapel)}::${item.Semester}::${item.Judul_Materi}`);
  }
  return keys;
}

export function getSoalSyncKeys(item: SoalItem): string[] {
  const id = asStr(item.ID_Soal).trim();
  const keys: string[] = [];
  if (id) keys.push(`id:${id}`);
  if (!id || /^SL-\d+$/.test(id)) {
    keys.push(
      `sig:${normalizeMapelCode(item.Mapel)}::${item.Semester}::${item.Jenis_Tes}::${item.Pertanyaan.slice(0, 80)}`
    );
  }
  return keys;
}

export function getEvaluasiSyncKeys(item: LogEvaluasiItem): string[] {
  const id = asStr(item.ID_Hasil).trim();
  const keys: string[] = [];
  if (id && !/^EV-\d{1,5}$/.test(id)) {
    keys.push(`id:${id}`);
  }
  const comp = getEvaluasiCompositeKey(item);
  if (comp) {
    keys.push(`comp:${comp}`);
  }
  const rawWaktu = asStr(item.Waktu).trim();
  let waktuIso = rawWaktu;
  if (rawWaktu) {
    const d = new Date(rawWaktu);
    if (!Number.isNaN(d.getTime())) {
      waktuIso = d.toISOString().slice(0, 19);
    }
  }
  const rawAbsen = asStr(item.No_Absen).trim();
  const absenNorm = /^\d+$/.test(rawAbsen) ? String(Number(rawAbsen)) : rawAbsen.toLowerCase();
  const namaNorm = asStr(item.Nama_Siswa).trim().toLowerCase().replace(/\s+/g, ' ');
  const mapel = normalizeMapelCode(item.Mapel);
  const jenisNorm = normalizeJenisTes(item.Jenis_Tes).toUpperCase();
  if (waktuIso || namaNorm) {
    keys.push(`sig:${waktuIso}::${absenNorm}::${namaNorm}::${mapel}::${jenisNorm}`);
    keys.push(
      `sig:${rawWaktu}::${rawAbsen}::${asStr(item.Nama_Siswa).trim().toLowerCase()}::${mapel}::${asStr(item.Jenis_Tes).trim().toUpperCase()}`
    );
  }
  return Array.from(new Set(keys));
}

export function getGasingSoalSyncKeys(item: GasingSoalItem): string[] {
  const id = getGasingPackageId(item);
  const keys: string[] = [];
  if (id) keys.push(`id:${id}`);
  keys.push(`sig:${item.Semester}::${item.Judul}`);
  return keys;
}

export function getGasingHasilSyncKeys(item: HasilGasingItem): string[] {
  const id = asStr(item.ID_Gasing).trim();
  const keys: string[] = [];
  if (id) keys.push(`id:${id}`);
  if (Array.isArray(item._mergedIds)) {
    item._mergedIds.forEach((mid) => {
      const cleanMid = asStr(mid).trim();
      if (cleanMid) keys.push(`id:${cleanMid}`);
    });
  }
  keys.push(
    `sig:${asStr(item.Waktu).trim()}::${asStr(item.No_Absen).trim()}::${asStr(item.Nama_Siswa)
      .trim()
      .toLowerCase()}::${asStr(item.ID_Paket).trim()}`
  );
  return Array.from(new Set(keys));
}

export function getAdminDocSyncKeys(item: AdministrasiDocItem): string[] {
  const id = asStr(item.ID_Admin).trim();
  const keys: string[] = [];
  if (id) keys.push(`id:${id}`);
  keys.push(
    `sig:${asStr(item.Waktu).trim()}::${asStr(item.Kategori).trim()}::${asStr(
      item.Judul_Dokumen || item.Judul
    ).trim()}`
  );
  return keys;
}

export function getRaportRowSyncKeys(row: RaportRow): string[] {
  return [
    `row:${asStr(row.No_Absen).trim()}::${asStr(row.Nama_Siswa).trim().toLowerCase()}::${asStr(
      row.Rata_Rata ?? ''
    ).trim()}`,
  ];
}

const OFFICIAL_RAPORT_EVAL_TYPES = new Set(['UH', 'STS', 'SAS', 'SAT']);

export function isOfficialEvaluasiForRaport(item: LogEvaluasiItem): boolean {
  const rawJenis = asStr(item.Jenis_Tes).trim().toUpperCase();
  const rawId = asStr(item.ID_Hasil).trim().toUpperCase();
  const rawPaket = asStr(item.Paket_Soal).trim().toUpperCase();
  const rawMapel = asStr(item.Mapel).trim().toUpperCase();

  if (
    rawJenis.includes('GASING') ||
    rawId.startsWith('HG-') ||
    rawId.startsWith('GSG-') ||
    rawPaket.includes('GASING') ||
    rawPaket.startsWith('GSG-') ||
    rawMapel.includes('GASING')
  ) {
    return false;
  }

  const normJenis = normalizeJenisTes(rawJenis).toUpperCase();
  if (OFFICIAL_RAPORT_EVAL_TYPES.has(normJenis)) {
    return true;
  }
  return rawJenis === 'ULANGAN' || rawJenis === 'ULANGAN HARIAN';
}

export function buildRaportRowsFromEvaluasi(
  logEvaluasi: LogEvaluasiItem[],
  targetSemester: 'Semester 1' | 'Semester 2',
  daftarMapel: string[] = DEFAULT_MAPEL_LIST,
  siswaList: Array<Record<string, unknown>> = []
): RaportRow[] {
  const mapelList = daftarMapel.length > 0 ? daftarMapel : DEFAULT_MAPEL_LIST;
  const validMapelSet = new Set(mapelList);
  const dedupedLogs = deduplicateLogEvaluasi(logEvaluasi);

  const nisnLookup = new Map<string, string>();
  siswaList.forEach((s) => {
    const absen = asStr(s.No_Absen ?? s.no_absen ?? s.Absen, '').trim();
    const nama = asStr(s.Nama_Siswa ?? s.nama_siswa ?? s.Nama, '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');
    const nisn = asStr(s.NISN ?? s.nisn, '').trim();
    if (nama && nisn) {
      nisnLookup.set(`${absen}::${nama}`, nisn);
      nisnLookup.set(nama, nisn);
    }
  });

  interface TestEntry {
    mapel: string;
    skor: number;
    rank: number;
    timeMs: number;
  }

  interface StudentBucket {
    No_Absen: string;
    Nama_Siswa: string;
    NISN: string;
    tests: Map<string, TestEntry>;
  }

  const studentMap = new Map<string, StudentBucket>();

  dedupedLogs.forEach((row) => {
    if (normalizeSemester(row.Semester) !== targetSemester) return;
    if (!isOfficialEvaluasiForRaport(row)) return;

    const statusStr = asStr(row.Status_Koreksi).trim().toLowerCase();
    const details = parseDetailJawaban(row.Detail_Jawaban);
    const hasPg = details.some((d) => !isNonPgTipe(d.tipe));
    if (statusStr.includes('menunggu') && details.length > 0 && !hasPg) {
      return;
    }

    const rawSkor = row.Skor;
    if (rawSkor === undefined || rawSkor === null || String(rawSkor).trim() === '') return;
    const skor = Number(rawSkor);
    if (Number.isNaN(skor)) return;

    const absen = asStr(row.No_Absen).trim();
    const nama = asStr(row.Nama_Siswa).trim().replace(/\s+/g, ' ');
    if (!nama && !absen) return;

    const mapel = normalizeMapelCode(row.Mapel);
    if (!validMapelSet.has(mapel)) return;

    const namaNorm = nama.toLowerCase();
    const studentKey = `${absen}::${namaNorm}`;

    let bucket = studentMap.get(studentKey);
    if (!bucket) {
      const nisn =
        asStr(row.NISN).trim() ||
        nisnLookup.get(studentKey) ||
        nisnLookup.get(namaNorm) ||
        '';
      bucket = {
        No_Absen: absen,
        Nama_Siswa: nama,
        NISN: nisn,
        tests: new Map<string, TestEntry>(),
      };
      studentMap.set(studentKey, bucket);
    } else if (!bucket.NISN && asStr(row.NISN).trim()) {
      bucket.NISN = asStr(row.NISN).trim();
    }

    const normJenis = normalizeJenisTes(row.Jenis_Tes).toUpperCase();
    const normPaket = normalizePaketSoal(row.Paket_Soal);
    const testKey = `${mapel}::${normJenis}::${normPaket}`;
    const rank = scoreEvalCompleteness(row);
    const timeMs = parseTimestampMs(row.Waktu) ?? 0;
    const prevTest = bucket.tests.get(testKey);

    if (
      !prevTest ||
      rank > prevTest.rank ||
      (rank === prevTest.rank && timeMs >= prevTest.timeMs)
    ) {
      bucket.tests.set(testKey, { mapel, skor, rank, timeMs });
    }
  });

  const rows: RaportRow[] = [];

  studentMap.forEach((bucket) => {
    const scoresByMapel: Record<string, number[]> = {};
    bucket.tests.forEach((t) => {
      if (!scoresByMapel[t.mapel]) scoresByMapel[t.mapel] = [];
      scoresByMapel[t.mapel].push(t.skor);
    });

    const row: RaportRow = {
      No_Absen: bucket.No_Absen,
      NISN: bucket.NISN,
      Nama_Siswa: bucket.Nama_Siswa,
    };

    let total = 0;
    let count = 0;
    mapelList.forEach((m) => {
      const list = scoresByMapel[m];
      if (list && list.length > 0) {
        const avg = Math.round(list.reduce((acc, n) => acc + n, 0) / list.length);
        row[m] = avg;
        total += avg;
        count += 1;
      } else {
        row[m] = '';
      }
    });

    if (count === 0) return;

    const rata = Number((total / count).toFixed(1));
    row.Rata_Rata = rata;
    if (targetSemester === 'Semester 1') {
      row.Rata_Rata_Sem_1 = rata;
    } else {
      row.Rata_Rata_Sem_2 = rata;
    }
    rows.push(row);
  });

  return rows.sort((a, b) => {
    const numA = Number(a.No_Absen || 9999);
    const numB = Number(b.No_Absen || 9999);
    if (numA !== numB) return numA - numB;
    return String(a.Nama_Siswa || '').localeCompare(String(b.Nama_Siswa || ''), 'id');
  });
}

export function filterRaportRowsByDeleted(
  category: 'raportSem1' | 'raportSem2',
  rows: RaportRow[],
  registry?: DeletedRegistry
): RaportRow[] {
  const reg = registry || readDeletedRegistry();
  const deletedSet = new Set(reg[category]);
  if (deletedSet.size === 0) return rows;
  return rows.filter((row) => !getRaportRowSyncKeys(row).some((k) => deletedSet.has(k)));
}

export function markItemsDeleted(category: DeletedCategoryKey, keys: string[]): void {
  if (keys.length === 0) return;
  const reg = readDeletedRegistry();
  const merged = new Set([...reg[category], ...keys]);
  reg[category] = Array.from(merged);
  writeDeletedRegistry(reg);

  if (category === 'soal') {
    const deletedIds = keys
      .filter((k) => k.startsWith('id:'))
      .map((k) => k.slice(3).trim())
      .filter(Boolean);
    if (deletedIds.length > 0) {
      removePendingSavedSoalByIds(deletedIds);
    }
  } else if (category === 'evaluasi') {
    removePendingSavedEvaluasiByKeys(keys);
  }
}

export function clearDeletedCategory(category: DeletedCategoryKey): void {
  const reg = readDeletedRegistry();
  if (reg[category].length === 0) return;
  reg[category] = [];
  writeDeletedRegistry(reg);
}

export function isItemMarkedDeleted(category: DeletedCategoryKey, keys: string[]): boolean {
  const reg = readDeletedRegistry();
  if (reg[category].length === 0) return false;
  const set = new Set(reg[category]);
  return keys.some((k) => set.has(k));
}

function filterAndPruneDeleted<T>(
  category: DeletedCategoryKey,
  items: T[],
  getKeys: (item: T) => string[],
  reg: DeletedRegistry
): T[] {
  const deletedSet = new Set(reg[category]);
  if (deletedSet.size === 0) return items;

  const stillMatchedOnServer = new Set<string>();
  const kept = items.filter((item) => {
    const keys = getKeys(item);
    const matched = keys.filter((k) => deletedSet.has(k));
    if (matched.length > 0) {
      matched.forEach((k) => stillMatchedOnServer.add(k));
      return false;
    }
    return true;
  });

  // Prune keys no longer present in server data so localStorage stays clean
  reg[category] = reg[category].filter((k) => stillMatchedOnServer.has(k));
  return kept;
}

export function readLocalEvalFlags(): {
  keamananKetat?: boolean;
  tampilkanKunci?: boolean;
  sembunyikanHasilGasing?: boolean;
} {
  try {
    const raw = localStorage.getItem(EVAL_FLAGS_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as {
      keamananKetat?: boolean;
      tampilkanKunci?: boolean;
      sembunyikanHasilGasing?: boolean;
    };
  } catch {
    return {};
  }
}

export function writeLocalEvalFlags(flags: {
  keamananKetat?: boolean;
  tampilkanKunci?: boolean;
  sembunyikanHasilGasing?: boolean;
}): void {
  try {
    const current = readLocalEvalFlags();
    localStorage.setItem(EVAL_FLAGS_STORAGE_KEY, JSON.stringify({ ...current, ...flags }));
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

const DURASI_PAKET_STORAGE_KEY = 'sdn1_durasi_paket_v1';

interface PendingDurasiEntry {
  minutes: number;
  savedAt: number;
}

export function makePaketDurationKey(
  mapel: string,
  semester: string,
  jenisTes: string,
  paketSoal: string
): string {
  const m = normalizeMapelCode(mapel);
  const s = normalizeSemester(semester);
  const j = normalizeJenisTes(jenisTes || 'UH').toUpperCase();
  const p = normalizePaketSoal(paketSoal || 'Paket 1');
  return `${m}::${s}::${j}::${p}`;
}

function readPendingDurasiMap(): Record<string, PendingDurasiEntry> {
  try {
    const raw = localStorage.getItem(DURASI_PAKET_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, PendingDurasiEntry>;
    const now = Date.now();
    const out: Record<string, PendingDurasiEntry> = {};
    Object.entries(parsed || {}).forEach(([k, v]) => {
      if (v && typeof v.minutes === 'number' && now - Number(v.savedAt || 0) <= 60_000) {
        out[k] = v;
      }
    });
    return out;
  } catch {
    return {};
  }
}

function writePendingDurasiEntry(key: string, minutes: number): void {
  try {
    const current = readPendingDurasiMap();
    current[key] = { minutes, savedAt: Date.now() };
    localStorage.setItem(DURASI_PAKET_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage errors
  }
}

export function parseDurasiPaketMap(
  pengaturan?: PengaturanData | Record<string, unknown>
): Record<string, number> {
  const out: Record<string, number> = {};
  const raw = pengaturan ? (pengaturan as Record<string, unknown>).DURASI_PAKET_JSON : undefined;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      Object.entries(parsed || {}).forEach(([k, v]) => {
        const n = Number(v);
        if (!Number.isNaN(n) && n >= 0) {
          out[k] = Math.round(n);
        }
      });
    } catch {
      // Ignore invalid JSON
    }
  } else if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    Object.entries(raw as Record<string, unknown>).forEach(([k, v]) => {
      const n = Number(v);
      if (!Number.isNaN(n) && n >= 0) {
        out[k] = Math.round(n);
      }
    });
  }

  const pending = readPendingDurasiMap();
  Object.entries(pending).forEach(([k, entry]) => {
    out[k] = Math.max(0, Math.round(entry.minutes));
  });
  return out;
}

export function getDurasiPaketMenit(
  pengaturan: PengaturanData | undefined,
  mapel: string,
  semester: string,
  jenisTes: string,
  paketSoal: string,
  paketItems?: SoalItem[]
): number {
  const key = makePaketDurationKey(mapel, semester, jenisTes, paketSoal);
  const map = parseDurasiPaketMap(pengaturan);
  if (map[key] !== undefined) {
    return Math.max(0, Number(map[key]) || 0);
  }
  if (paketItems && paketItems.length > 0) {
    for (const s of paketItems) {
      const rawDur = Number(
        (s as Record<string, unknown>).Durasi_Menit ??
          (s as Record<string, unknown>).durasi_menit ??
          (s as Record<string, unknown>).durasi ??
          0
      );
      if (!Number.isNaN(rawDur) && rawDur > 0) {
        return Math.round(rawDur);
      }
    }
  }
  return 0;
}

export async function saveDurasiPaketToServer(
  pengaturan: PengaturanData | undefined,
  key: string,
  minutes: number
): Promise<string> {
  const cleanMinutes = Math.max(0, Math.round(Number(minutes) || 0));
  const currentMap = parseDurasiPaketMap(pengaturan);
  if (cleanMinutes > 0) {
    currentMap[key] = cleanMinutes;
  } else {
    delete currentMap[key];
  }
  const jsonStr = JSON.stringify(currentMap);
  writePendingDurasiEntry(key, cleanMinutes);
  writeLocalPengaturan({ DURASI_PAKET_JSON: jsonStr });

  await gasPost('savePengaturan', {
    pengaturan: {
      ...(pengaturan || {}),
      DURASI_PAKET_JSON: jsonStr,
    },
    DURASI_PAKET_JSON: jsonStr,
  });

  return jsonStr;
}

const KKTP_MAPEL_STORAGE_KEY = 'sdn1_kktp_per_mapel_v1';

interface PendingKktpMapelEntry {
  value: number | null;
  savedAt: number;
}

function readPendingKktpMapel(): Record<string, PendingKktpMapelEntry> {
  try {
    const raw = localStorage.getItem(KKTP_MAPEL_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, PendingKktpMapelEntry>;
    const now = Date.now();
    const out: Record<string, PendingKktpMapelEntry> = {};
    Object.entries(parsed || {}).forEach(([k, v]) => {
      if (v && now - Number(v.savedAt || 0) <= 60_000) {
        out[normalizeMapelCode(k)] = v;
      }
    });
    return out;
  } catch {
    return {};
  }
}

function writePendingKktpMapel(updates: Record<string, number | null>): void {
  try {
    const current = readPendingKktpMapel();
    const now = Date.now();
    Object.entries(updates).forEach(([k, v]) => {
      current[normalizeMapelCode(k)] = { value: v, savedAt: now };
    });
    localStorage.setItem(KKTP_MAPEL_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage errors
  }
}

export function parseKktpPerMapelMap(
  pengaturan?: PengaturanData | Record<string, unknown>
): Record<string, number> {
  const out: Record<string, number> = {};
  const applyObj = (obj: unknown) => {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return;
    Object.entries(obj as Record<string, unknown>).forEach(([k, v]) => {
      if (v === null || v === undefined || String(v).trim() === '') return;
      const n = Number(v);
      if (!Number.isNaN(n) && Number.isFinite(n)) {
        out[normalizeMapelCode(k)] = Math.min(100, Math.max(0, Math.round(n)));
      }
    });
  };

  const localRaw = readLocalPengaturan().KKTP_PER_MAPEL_JSON;
  if (typeof localRaw === 'string' && localRaw.trim()) {
    try {
      applyObj(JSON.parse(localRaw));
    } catch {
      // Ignore invalid local JSON
    }
  } else if (localRaw && typeof localRaw === 'object') {
    applyObj(localRaw);
  }

  const raw = pengaturan ? (pengaturan as Record<string, unknown>).KKTP_PER_MAPEL_JSON : undefined;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      applyObj(JSON.parse(raw));
    } catch {
      // Ignore invalid server JSON
    }
  } else if (raw && typeof raw === 'object') {
    applyObj(raw);
  }

  const pending = readPendingKktpMapel();
  Object.entries(pending).forEach(([k, entry]) => {
    if (entry.value === null) {
      delete out[k];
    } else if (typeof entry.value === 'number' && !Number.isNaN(entry.value)) {
      out[k] = Math.min(100, Math.max(0, Math.round(entry.value)));
    }
  });

  return out;
}

export function getKktpForMapel(
  pengaturan: PengaturanData | undefined,
  mapel?: string
): number {
  const fallback = Number(pengaturan?.KKTP || 75);
  const safeFallback = !Number.isNaN(fallback) && fallback >= 0 && fallback <= 100 ? fallback : 75;
  const rawMapel = String(mapel || '').trim();
  if (!rawMapel || rawMapel.toLowerCase() === 'semua' || rawMapel.toLowerCase() === 'all') {
    return safeFallback;
  }
  const map = parseKktpPerMapelMap(pengaturan);
  const code = normalizeMapelCode(rawMapel);
  if (map[code] !== undefined) {
    return map[code];
  }
  return safeFallback;
}

export async function saveKktpPerMapelToServer(
  pengaturan: PengaturanData | undefined,
  updates: Record<string, number | null>,
  defaultKktp?: number
): Promise<string> {
  const currentMap = parseKktpPerMapelMap(pengaturan);
  Object.entries(updates).forEach(([k, v]) => {
    const code = normalizeMapelCode(k);
    if (v === null || v === undefined || Number.isNaN(Number(v))) {
      delete currentMap[code];
    } else {
      currentMap[code] = Math.min(100, Math.max(0, Math.round(Number(v))));
    }
  });
  const jsonStr = JSON.stringify(currentMap);
  writePendingKktpMapel(updates);
  writeLocalPengaturan({
    KKTP_PER_MAPEL_JSON: jsonStr,
    ...(defaultKktp !== undefined ? { KKTP: defaultKktp } : {}),
  });

  const pengPayload: Record<string, unknown> = {
    ...(pengaturan || {}),
    KKTP_PER_MAPEL_JSON: jsonStr,
    ...(defaultKktp !== undefined ? { KKTP: defaultKktp } : {}),
  };

  await gasPost('savePengaturan', {
    pengaturan: pengPayload,
    ...pengPayload,
  });

  return jsonStr;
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

  const hideGasingFromServer = parseOptionalBool(
    rawPengaturan.SEMBUNYIKAN_HASIL_GASING ??
      rawPengaturan.SEMBUNYIKAN_KOREKSI_GASING ??
      rawPengaturan.HIDE_GASING_RESULT
  );
  const sembunyikanHasilGasingBool =
    hideGasingFromServer ??
    localFlags.sembunyikanHasilGasing ??
    parseOptionalBool(localPengaturan.SEMBUNYIKAN_HASIL_GASING) ??
    true;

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

  const resolvedKktpPerMapelJson =
    asStr(rawPengaturan.KKTP_PER_MAPEL_JSON, '').trim() ||
    asStr(localPengaturan.KKTP_PER_MAPEL_JSON, '').trim();

  const pengaturan: PengaturanData = {
    ...localPengaturan,
    ...rawPengaturan,
    PIN_GURU: resolvedPin,
    KKTP: asNum(rawPengaturan.KKTP ?? localPengaturan.KKTP, 75),
    ...(resolvedKktpPerMapelJson ? { KKTP_PER_MAPEL_JSON: resolvedKktpPerMapelJson } : {}),
    TOKEN_GLOBAL: asStr(rawPengaturan.TOKEN_GLOBAL, ''),
    NAMA_KEPSEK: resolvedKepsek,
    NIP_KEPSEK: resolvedNipKepsek,
    NAMA_GURU: resolvedGuru,
    NIP_GURU: resolvedNipGuru,
    KEAMANAN_KETAT: strictBool,
    TAMPILKAN_KUNCI: tampilkanKunciBool,
    SEMBUNYIKAN_HASIL_GASING: sembunyikanHasilGasingBool,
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

  const reg = readDeletedRegistry();

  const materiRawArr = Array.isArray(raw.materi)
    ? (raw.materi as Array<Record<string, unknown>>)
        .map(normalizeMateri)
        .filter(
          (m) =>
            m.Judul_Materi !== 'Materi Tanpa Judul' ||
            m.Ringkasan_Materi.trim() !== '' ||
            m.Isi_Materi.trim() !== '' ||
            (m.Bab_Topik || '').trim() !== ''
        )
    : [];
  const materiArr = sortMateriList(
    filterAndPruneDeleted('materi', materiRawArr, getMateriSyncKeys, reg)
  );

  const wacanaMap = readSoalWacanaMap();
  const serverWacanaMap = extractServerWacanaMap(rawPengaturan);
  const soalRawArr = Array.isArray(raw.soal)
    ? (raw.soal as Array<Record<string, unknown>>)
        .map(normalizeSoal)
        .filter((s) => s.Pertanyaan.trim() !== '')
        .map((s) => {
          const direct = resolveSoalTeksBacaan(s);
          if (direct) {
            return direct === s.Teks_Bacaan ? s : { ...s, Teks_Bacaan: direct };
          }
          const serverFallback = serverWacanaMap[s.ID_Soal];
          if (serverFallback) {
            return { ...s, Teks_Bacaan: serverFallback };
          }
          const cachedWacana = wacanaMap[s.ID_Soal];
          if (cachedWacana && cachedWacana.text) {
            return { ...s, Teks_Bacaan: cachedWacana.text };
          }
          return s;
        })
    : [];
  const soalAfterDelete = filterAndPruneDeleted('soal', soalRawArr, getSoalSyncKeys, reg);

  // Merge recently saved soal items that might not yet appear in a lagged GAS read
  const pendingEntries = readPendingSavedSoal();
  let soalArr = soalAfterDelete;
  if (pendingEntries.length > 0) {
    const serverById = new Map<string, SoalItem>();
    soalAfterDelete.forEach((s) => {
      if (s.ID_Soal) serverById.set(s.ID_Soal, s);
    });
    const survivingPending: PendingSoalEntry[] = [];
    const deletedSet = new Set(reg.soal);
    const now = Date.now();

    pendingEntries.forEach((entry) => {
      const pendingId = entry.item.ID_Soal;
      const keys = getSoalSyncKeys(entry.item);
      if (keys.some((k) => deletedSet.has(k))) {
        return;
      }
      const serverMatch = serverById.get(pendingId);
      if (serverMatch) {
        const missingWacanaOnServer =
          Boolean(String(entry.item.Teks_Bacaan || '').trim()) &&
          !String(serverMatch.Teks_Bacaan || '').trim();
        if ((entry.isNew && !missingWacanaOnServer) || now - entry.savedAt > 30_000) {
          // Confirmed in spreadsheet; prune pending cache
          return;
        }
        // Recent update (e.g. status toggle, edit, or wacana cache) — keep latest values if GAS lagged
        if (
          serverMatch.Status === entry.item.Status &&
          serverMatch.Pertanyaan === entry.item.Pertanyaan &&
          serverMatch.Paket_Soal === entry.item.Paket_Soal &&
          !missingWacanaOnServer
        ) {
          return;
        }
        serverById.set(pendingId, {
          ...serverMatch,
          ...entry.item,
          Teks_Bacaan: entry.item.Teks_Bacaan || serverMatch.Teks_Bacaan || '',
        });
        survivingPending.push(entry);
      } else {
        serverById.set(pendingId, entry.item);
        survivingPending.push(entry);
      }
    });

    soalArr = Array.from(serverById.values());
    writePendingSavedSoal(survivingPending);
  }

  const rawGasingSoal = raw.gasingSoal ?? raw.soalGasing ?? raw.Soal_GASING;
  const gasingSoalRawArr = Array.isArray(rawGasingSoal)
    ? (rawGasingSoal as Array<Record<string, unknown>>)
        .map(normalizeGasingSoal)
        .filter((pkg) => {
          const pkgId = getGasingPackageId(pkg);
          return String(pkg.Judul || '').trim() !== '' && !isLegacyGasingExampleId(pkgId);
        })
    : [];
  const gasingSoalAfterDelete = filterAndPruneDeleted(
    'gasingSoal',
    gasingSoalRawArr,
    getGasingSoalSyncKeys,
    reg
  );

  // Deduplicate & merge pending GASING package edits/status toggles
  const gasingMap = new Map<string, GasingSoalItem>();
  gasingSoalAfterDelete.forEach((pkg, idx) => {
    const k = getGasingPackageId(pkg) || `ROW-${idx}`;
    gasingMap.set(k, pkg);
  });
  const pendingGasing = readPendingSavedGasingSoal();
  if (pendingGasing.length > 0) {
    const survivingGasing: PendingGasingSoalEntry[] = [];
    const deletedGasingSet = new Set(reg.gasingSoal);
    const now = Date.now();
    pendingGasing.forEach((entry) => {
      const pid = getGasingPackageId(entry.item);
      if (!pid || isLegacyGasingExampleId(pid)) return;
      if (getGasingSoalSyncKeys(entry.item).some((k) => deletedGasingSet.has(k))) return;
      const serverPkg = gasingMap.get(pid);
      if (serverPkg) {
        const sameStatus = isSoalStatusAktif(serverPkg.Status) === isSoalStatusAktif(entry.item.Status);
        const sameJudul = String(serverPkg.Judul || '').trim() === String(entry.item.Judul || '').trim();
        const sameSoal =
          formatGasingSoalForEdit(extractGasingRawSoal(serverPkg)).trim() ===
          formatGasingSoalForEdit(extractGasingRawSoal(entry.item)).trim();
        const sameInstruksi =
          extractGasingInstruksi(serverPkg) === extractGasingInstruksi(entry.item);
        if ((sameStatus && sameJudul && sameSoal && sameInstruksi) || now - entry.savedAt > 60_000) {
          return;
        }
      }
      gasingMap.set(pid, entry.item);
      survivingGasing.push(entry);
    });
    writePendingSavedGasingSoal(survivingGasing);
  }
  const gasingSoalArr = Array.from(gasingMap.values());

  const logEvaluasiRawArr = Array.isArray(raw.logEvaluasi)
    ? (raw.logEvaluasi as Array<Record<string, unknown>>).map(normalizeLogEvaluasi)
    : [];
  const logEvaluasiAfterDelete = deduplicateLogEvaluasi(
    filterAndPruneDeleted('evaluasi', logEvaluasiRawArr, getEvaluasiSyncKeys, reg)
  );

  const pendingEvalEntries = readPendingSavedEvaluasi();
  let logEvaluasiArr = logEvaluasiAfterDelete;
  if (pendingEvalEntries.length > 0) {
    const evalList = [...logEvaluasiAfterDelete];
    const survivingEval: PendingEvalEntry[] = [];
    const deletedEvalSet = new Set(reg.evaluasi);
    const now = Date.now();

    pendingEvalEntries.forEach((entry) => {
      const keys = getEvaluasiSyncKeys(entry.item);
      if (keys.some((k) => deletedEvalSet.has(k))) return;
      const entryComp = getEvaluasiCompositeKey(entry.item);
      const matchIdx = evalList.findIndex(
        (ev) =>
          ev.ID_Hasil === entry.item.ID_Hasil ||
          (entryComp !== '' && getEvaluasiCompositeKey(ev) === entryComp)
      );

      if (matchIdx !== -1) {
        const serverEv = evalList[matchIdx];
        const sameGrade =
          Number(serverEv.Skor) === Number(entry.item.Skor) &&
          String(serverEv.Catatan_Guru || '').trim() === String(entry.item.Catatan_Guru || '').trim() &&
          String(serverEv.Status_Koreksi || '').trim() === String(entry.item.Status_Koreksi || '').trim();
        if (sameGrade || now - entry.savedAt > PENDING_EVAL_TTL_MS) {
          return;
        }
        evalList[matchIdx] = {
          ...serverEv,
          ...entry.item,
        };
        survivingEval.push(entry);
        return;
      }

      evalList.unshift(entry.item);
      survivingEval.push(entry);
    });

    logEvaluasiArr = deduplicateLogEvaluasi(evalList);
    writePendingSavedEvaluasi(survivingEval);
  }

  const hasilGasingRawArr = Array.isArray(raw.hasilGasing)
    ? (raw.hasilGasing as Array<Record<string, unknown>>).map(normalizeHasilGasing)
    : [];
  const hasilGasingAfterDelete = deduplicateHasilGasing(
    filterAndPruneDeleted('gasingHasil', hasilGasingRawArr, getGasingHasilSyncKeys, reg)
  );
  const pendingGasingHasil = readPendingSavedGasingHasil();
  let hasilGasingArr = hasilGasingAfterDelete;
  if (pendingGasingHasil.length > 0) {
    const hgMap = new Map<string, HasilGasingItem>();
    hasilGasingAfterDelete.forEach((h) => hgMap.set(h.ID_Gasing, h));
    const survivingHg: PendingGasingHasilEntry[] = [];
    const deletedHgSet = new Set(reg.gasingHasil);
    const now = Date.now();
    pendingGasingHasil.forEach((entry) => {
      if (getGasingHasilSyncKeys(entry.item).some((k) => deletedHgSet.has(k))) return;
      const baseId = getGasingBaseSubmissionId(entry.item.ID_Gasing);
      const serverHg = hgMap.get(baseId) || hgMap.get(entry.item.ID_Gasing);
      if (serverHg) {
        const samePhotos =
          resolveGasingFotoSiswaList(serverHg).length >=
          resolveGasingFotoSiswaList(entry.item).length;
        const entryKoreksi = resolveGasingFotoKoreksiList(entry.item);
        const serverKoreksi = resolveGasingFotoKoreksiList(serverHg);
        const sameKoreksi =
          entryKoreksi.length === 0 ||
          (serverKoreksi.length > 0 && serverKoreksi[0] === entryKoreksi[0]);
        const sameGrade =
          String(serverHg.Nilai_Guru ?? '').trim() === String(entry.item.Nilai_Guru ?? '').trim() &&
          String(serverHg.Catatan_Guru ?? '').trim() === String(entry.item.Catatan_Guru ?? '').trim() &&
          hasGasingStar100(serverHg) === hasGasingStar100(entry.item);
        if ((samePhotos && sameGrade && sameKoreksi) || now - entry.savedAt > PENDING_EVAL_TTL_MS) {
          return;
        }
        const mergedFotos = Array.from(
          new Set([...resolveGasingFotoSiswaList(serverHg), ...resolveGasingFotoSiswaList(entry.item)])
        ).filter(Boolean);
        hgMap.set(serverHg.ID_Gasing, {
          ...serverHg,
          ...entry.item,
          ID_Gasing: serverHg.ID_Gasing,
          Link_Foto_Drive:
            mergedFotos.length > 1
              ? mergedFotos.join(' | ')
              : mergedFotos[0] || serverHg.Link_Foto_Drive || entry.item.Link_Foto_Drive || '',
          Foto_Siswa_URL: mergedFotos[0] || '',
          File_URL: mergedFotos[0] || '',
          _mergedIds: Array.from(
            new Set([
              ...(Array.isArray(serverHg._mergedIds) ? serverHg._mergedIds : []),
              ...(Array.isArray(entry.item._mergedIds) ? entry.item._mergedIds : []),
            ])
          ),
        });
        survivingHg.push(entry);
      } else {
        hgMap.set(baseId || entry.item.ID_Gasing, entry.item);
        survivingHg.push(entry);
      }
    });
    hasilGasingArr = deduplicateHasilGasing(Array.from(hgMap.values()));
    writePendingSavedGasingHasil(survivingHg);
  }

  const administrasiRawArr = Array.isArray(raw.administrasi)
    ? (raw.administrasi as Array<Record<string, unknown>>).map(normalizeAdminDoc)
    : [];
  const administrasiArr = filterAndPruneDeleted(
    'administrasi',
    administrasiRawArr,
    getAdminDocSyncKeys,
    reg
  );

  const siswaArr = Array.isArray(raw.siswa) ? (raw.siswa as Array<Record<string, unknown>>) : [];

  const daftarMapel =
    Array.isArray(raw.daftarMapel) && raw.daftarMapel.length > 0
      ? Array.from(
          new Set([
            ...DEFAULT_MAPEL_LIST,
            ...(raw.daftarMapel as string[]).map((m) => normalizeMapelCode(m)),
          ])
        )
      : DEFAULT_MAPEL_LIST;

  const raportSem1Computed = buildRaportRowsFromEvaluasi(
    logEvaluasiArr,
    'Semester 1',
    daftarMapel,
    siswaArr
  );
  const raportSem1Arr = filterAndPruneDeleted(
    'raportSem1',
    raportSem1Computed,
    getRaportRowSyncKeys,
    reg
  );

  const raportSem2Computed = buildRaportRowsFromEvaluasi(
    logEvaluasiArr,
    'Semester 2',
    daftarMapel,
    siswaArr
  );
  const raportSem2Arr = filterAndPruneDeleted(
    'raportSem2',
    raportSem2Computed,
    getRaportRowSyncKeys,
    reg
  );

  writeDeletedRegistry(reg);

  return {
    pengaturan,
    siswa: siswaArr,
    logEvaluasi: logEvaluasiArr,
    hasilGasing: hasilGasingArr,
    administrasi: administrasiArr,
    raportSem1: raportSem1Arr,
    raportSem2: raportSem2Arr,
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

export async function compressImageToBase64(
  file: File,
  maxDimension = 1600,
  quality = 0.82
): Promise<{ base64: string; fileName: string; mimeType: string }> {
  if (!file.type.startsWith('image/') || file.size <= 550 * 1024) {
    return fileToBase64(file);
  }

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          void fileToBase64(file).then(resolve);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const outMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        const dataUrl = canvas.toDataURL(outMime, quality);
        const commaIdx = dataUrl.indexOf(',');
        const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
        URL.revokeObjectURL(objectUrl);
        resolve({
          base64,
          fileName:
            outMime === 'image/jpeg' && !/\.jpe?g$/i.test(file.name)
              ? `${file.name.replace(/\.[^/.]+$/, '')}.jpg`
              : file.name,
          mimeType: outMime,
        });
      } catch {
        URL.revokeObjectURL(objectUrl);
        void fileToBase64(file).then(resolve);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      void fileToBase64(file).then(resolve);
    };
    img.src = objectUrl;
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

