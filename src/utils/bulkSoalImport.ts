import { DEFAULT_MAPEL_LIST } from '../constants';
import {
  isNonPgTipe,
  isSoalStatusAktif,
  normalizePaketSoal,
  resolveStrictJenisTes,
  resolveStrictMapelCode,
  resolveStrictSemester,
} from '../services/gasApi';
import { SoalItem } from '../types';
import {
  AtomicSoalType,
  decodeBsStatements,
  decodeMatchingData,
  decodePgkOptions,
  encodeBsStatements,
  encodeMatchingData,
  encodePgkOptions,
  normalizeBsKey,
  normalizeMatchingKey,
  normalizePgkKey,
  parseMatchingPairs,
} from './soalTypes';
import { isWacanaEmpty, sanitizeWacanaHtml } from './wacanaFormat';

export interface ParsedBulkSoalRow {
  rowIndex: number;
  rawId: string;
  idGenerated: boolean;
  item: SoalItem;
  errors: string[];
  warnings: string[];
  slotNumber?: number;
  duplicateOfId?: string;
  duplicateReason?: 'id' | 'slot' | 'pertanyaan';
}

export interface BulkImportParseResult {
  format: 'json' | 'csv' | 'empty';
  parseError: string | null;
  rows: ParsedBulkSoalRow[];
  validCount: number;
  errorCount: number;
  newCount: number;
  duplicateCount: number;
}

export interface BulkImportDefaultContext {
  useDefaultsForMissing: boolean;
  mapel?: string;
  semester?: string;
  jenisTes?: string;
  paket?: string;
  agamaKepercayaan?: string;
}

export function isGambarPlaceholderUrl(url?: string): boolean {
  const s = String(url || '').trim().toUpperCase();
  return s.startsWith('[UNGGAH_GAMBAR') || s.startsWith('[GAMBAR');
}

const KEY_ALIASES: Record<string, string> = {
  idsoal: 'idSoal',
  kodesoal: 'idSoal',
  kode: 'idSoal',
  id: 'idSoal',
  nomor: 'nomor',
  no: 'nomor',
  nosoal: 'nomor',
  nomorsoal: 'nomor',
  mapel: 'mapel',
  matapelajaran: 'mapel',
  semester: 'semester',
  sem: 'semester',
  jenistes: 'jenisTes',
  jenisevaluasi: 'jenisTes',
  kategorites: 'jenisTes',
  jenis: 'jenisTes',
  paket: 'paket',
  paketsoal: 'paket',
  babtopik: 'babTopik',
  bab: 'babTopik',
  topik: 'babTopik',
  tipesoal: 'tipeSoal',
  jenissoal: 'tipeSoal',
  tipe: 'tipeSoal',
  bobot: 'bobot',
  bobotskor: 'bobot',
  skormaks: 'bobot',
  poin: 'bobot',
  indikator: 'indikator',
  indikatorsoal: 'indikator',
  kisikisi: 'indikator',
  kisi: 'indikator',
  kompetensi: 'indikator',
  teksbacaan: 'teksBacaan',
  wacana: 'teksBacaan',
  tekswacana: 'teksBacaan',
  bacaan: 'teksBacaan',
  stimulus: 'teksBacaan',
  teksstimulus: 'teksBacaan',
  passage: 'teksBacaan',
  gambarurl: 'gambarUrl',
  linkgambar: 'gambarUrl',
  imageurl: 'gambarUrl',
  gambar: 'gambarUrl',
  pertanyaan: 'pertanyaan',
  tekssoal: 'pertanyaan',
  soal: 'pertanyaan',
  opsi: 'opsi',
  pilihan: 'opsi',
  opsia: 'opsiA',
  pilihana: 'opsiA',
  a: 'opsiA',
  opsib: 'opsiB',
  pilihanb: 'opsiB',
  b: 'opsiB',
  opsic: 'opsiC',
  pilihanc: 'opsiC',
  c: 'opsiC',
  opsid: 'opsiD',
  pilihand: 'opsiD',
  d: 'opsiD',
  opsie: 'opsiE',
  pilihane: 'opsiE',
  e: 'opsiE',
  opsif: 'opsiF',
  pilihanf: 'opsiF',
  f: 'opsiF',
  opsig: 'opsiG',
  pilihang: 'opsiG',
  g: 'opsiG',
  opsih: 'opsiH',
  pilihanh: 'opsiH',
  h: 'opsiH',
  pernyataan: 'pernyataan',
  statements: 'pernyataan',
  kolomkiri: 'kolomKiri',
  kiri: 'kolomKiri',
  premis: 'kolomKiri',
  left: 'kolomKiri',
  kolomkanan: 'kolomKanan',
  kanan: 'kolomKanan',
  pasangan: 'kolomKanan',
  right: 'kolomKanan',
  kuncijawaban: 'kunciJawaban',
  kunci: 'kunciJawaban',
  jawabanbenar: 'kunciJawaban',
  pedomanskor: 'kunciJawaban',
  agama: 'agamaKepercayaan',
  agamakepercayaan: 'agamaKepercayaan',
  kepercayaan: 'agamaKepercayaan',
  status: 'status',
  statussoal: 'status',
};

function normFieldName(key: string): string {
  const cleaned = key.toLowerCase().replace(/[^a-z0-9]/g, '');
  return KEY_ALIASES[cleaned] || key;
}

function normalizeRecordKeys(rawObj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  Object.entries(rawObj).forEach(([k, v]) => {
    const mapped = normFieldName(k);
    if (out[mapped] === undefined || out[mapped] === '') {
      out[mapped] = v;
    }
  });
  return out;
}

function detectCsvDelimiter(headerLine: string): ',' | ';' | '\t' {
  let inQuotes = false;
  let commaCount = 0;
  let semiCount = 0;
  let tabCount = 0;
  for (let i = 0; i < headerLine.length; i++) {
    const ch = headerLine[i];
    if (ch === '"') {
      if (headerLine[i + 1] === '"') {
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes) {
      if (ch === '\t') tabCount += 1;
      else if (ch === ';') semiCount += 1;
      else if (ch === ',') commaCount += 1;
    }
  }
  if (tabCount >= semiCount && tabCount >= commaCount && tabCount > 0) return '\t';
  if (semiCount > commaCount) return ';';
  return ',';
}

function parseCsvRows(text: string): string[][] {
  const trimmed = text.replace(/^\uFEFF/, '').trim();
  if (!trimmed) return [];
  const firstBreak = trimmed.search(/\r?\n/);
  const firstLine = firstBreak === -1 ? trimmed : trimmed.slice(0, firstBreak);
  const delimiter = detectCsvDelimiter(firstLine);

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (inQuotes) {
      if (ch === '"') {
        if (trimmed[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (trimmed[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== '')) {
    rows.push(row);
  }
  return rows;
}

function extractPgOptions(
  rec: Record<string, unknown>
): {
  opsiA: string;
  opsiB: string;
  opsiC: string;
  opsiD: string;
  customIdToLetter: Map<string, 'A' | 'B' | 'C' | 'D'>;
} {
  const customIdToLetter = new Map<string, 'A' | 'B' | 'C' | 'D'>();
  const letters: Array<'A' | 'B' | 'C' | 'D'> = ['A', 'B', 'C', 'D'];
  const slots: Record<'A' | 'B' | 'C' | 'D', string> = {
    A: String(rec.opsiA ?? '').trim(),
    B: String(rec.opsiB ?? '').trim(),
    C: String(rec.opsiC ?? '').trim(),
    D: String(rec.opsiD ?? '').trim(),
  };

  let rawOpsi = rec.opsi;
  if (typeof rawOpsi === 'string' && rawOpsi.trim()) {
    const s = rawOpsi.trim();
    if (s.startsWith('{') || s.startsWith('[')) {
      try {
        rawOpsi = JSON.parse(s);
      } catch {
        // Ignore unparseable string opsi
      }
    }
  }

  if (Array.isArray(rawOpsi)) {
    rawOpsi.slice(0, 4).forEach((entry, idx) => {
      const targetLetter = letters[idx];
      if (!targetLetter) return;
      if (typeof entry === 'string') {
        if (!slots[targetLetter]) slots[targetLetter] = entry.trim();
        customIdToLetter.set(targetLetter.toLowerCase(), targetLetter);
      } else if (entry && typeof entry === 'object') {
        const obj = entry as Record<string, unknown>;
        const optId = String(obj.id ?? obj.key ?? obj.kode ?? obj.huruf ?? obj.label ?? '').trim();
        const optText = String(obj.text ?? obj.teks ?? obj.isi ?? obj.value ?? obj.jawaban ?? '').trim();
        const upperOptId = optId.toUpperCase();
        const resolvedLetter =
          upperOptId === 'A' || upperOptId === 'B' || upperOptId === 'C' || upperOptId === 'D'
            ? (upperOptId as 'A' | 'B' | 'C' | 'D')
            : targetLetter;
        if (!slots[resolvedLetter]) slots[resolvedLetter] = optText;
        if (optId) {
          customIdToLetter.set(optId.toLowerCase(), resolvedLetter);
        }
      }
    });
  } else if (rawOpsi && typeof rawOpsi === 'object') {
    const obj = rawOpsi as Record<string, unknown>;
    letters.forEach((lt) => {
      const val =
        obj[lt] ??
        obj[lt.toLowerCase()] ??
        obj[`opsi_${lt}`] ??
        obj[`opsi_${lt.toLowerCase()}`] ??
        obj[`opsi${lt}`];
      if (val !== undefined && val !== null && !slots[lt]) {
        slots[lt] = String(val).trim();
      }
    });
  }

  return {
    opsiA: slots.A,
    opsiB: slots.B,
    opsiC: slots.C,
    opsiD: slots.D,
    customIdToLetter,
  };
}

function normalizeTipeSoalStrict(raw: unknown): {
  value: AtomicSoalType;
  valid: boolean;
} {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s || s === 'pg' || s === 'pilihan ganda' || s === 'multiple choice') {
    return { value: 'PG', valid: true };
  }
  if (
    s === 'pgk' ||
    s.includes('kompleks') ||
    s.includes('lebih dari satu') ||
    s.includes('multiple answer')
  ) {
    return { value: 'PGK', valid: true };
  }
  if (
    s === 'bs' ||
    s === 'b/s' ||
    s.includes('benar/salah') ||
    s.includes('benar / salah') ||
    s.includes('benar salah') ||
    s.includes('true/false') ||
    s.includes('true false')
  ) {
    return { value: 'BS', valid: true };
  }
  if (
    s.includes('menjodohkan') ||
    s.includes('jodoh') ||
    s.includes('matching') ||
    s.includes('pasangkan')
  ) {
    return { value: 'Menjodohkan', valid: true };
  }
  if (s.includes('isian') || s.includes('singkat') || s.includes('short answer')) {
    return { value: 'Jawaban Singkat', valid: true };
  }
  if (s.includes('uraian') || s.includes('essay') || s.includes('esai')) {
    return { value: 'Uraian', valid: true };
  }
  return { value: 'PG', valid: false };
}

function parseFlexibleStringList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((v) => String(v ?? '').trim()).filter(Boolean);
  }
  const s = String(raw ?? '').trim();
  if (!s) return [];
  if (s.startsWith('[')) {
    try {
      const parsed = JSON.parse(s) as unknown;
      if (Array.isArray(parsed)) {
        return parsed.map((v) => String(v ?? '').trim()).filter(Boolean);
      }
    } catch {
      // Fallback to delimiter split
    }
  }
  return s
    .split(/\s*\|\s*|\n+/)
    .map((v) => v.trim())
    .filter(Boolean);
}

function extractExtendedPgkOptions(
  rec: Record<string, unknown>,
  fallbackSlots: { opsiA: string; opsiB: string; opsiC: string; opsiD: string }
): string[] {
  const rawA = String(rec.opsiA ?? fallbackSlots.opsiA ?? '').trim();
  if (rawA.startsWith('{')) {
    const decoded = decodePgkOptions({ Opsi_A: rawA });
    if (decoded.length > 0) return decoded.map((d) => d.text);
  }
  let rawOpsi = rec.opsi;
  if (typeof rawOpsi === 'string' && (rawOpsi.trim().startsWith('[') || rawOpsi.trim().startsWith('{'))) {
    try {
      rawOpsi = JSON.parse(rawOpsi.trim());
    } catch {
      // Ignore
    }
  }
  if (Array.isArray(rawOpsi) && rawOpsi.length > 4) {
    return rawOpsi
      .map((entry) => {
        if (typeof entry === 'string') return entry.trim();
        if (entry && typeof entry === 'object') {
          const obj = entry as Record<string, unknown>;
          return String(obj.text ?? obj.teks ?? obj.isi ?? obj.value ?? obj.jawaban ?? '').trim();
        }
        return '';
      })
      .filter(Boolean);
  }
  if (rawOpsi && typeof rawOpsi === 'object' && !Array.isArray(rawOpsi)) {
    const obj = rawOpsi as Record<string, unknown>;
    const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    const found: string[] = [];
    letters.forEach((lt) => {
      const val =
        obj[lt] ??
        obj[lt.toLowerCase()] ??
        obj[`opsi_${lt}`] ??
        obj[`opsi_${lt.toLowerCase()}`] ??
        obj[`opsi${lt}`];
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        found.push(String(val).trim());
      }
    });
    if (found.length > 4) return found;
  }
  const extra = [rec.opsiE, rec.opsiF, rec.opsiG, rec.opsiH]
    .map((v) => String(v ?? '').trim())
    .filter(Boolean);
  if (extra.length > 0) {
    return [fallbackSlots.opsiA, fallbackSlots.opsiB, fallbackSlots.opsiC, fallbackSlots.opsiD, ...extra].filter(
      Boolean
    );
  }
  return [fallbackSlots.opsiA, fallbackSlots.opsiB, fallbackSlots.opsiC, fallbackSlots.opsiD];
}

function resolvePgAnswerLetterStrict(
  rawKunci: string,
  slots: { opsiA: string; opsiB: string; opsiC: string; opsiD: string },
  customIdToLetter: Map<string, 'A' | 'B' | 'C' | 'D'>
): 'A' | 'B' | 'C' | 'D' | '' {
  const trimmed = rawKunci.trim();
  if (!trimmed) return '';

  const mappedCustom = customIdToLetter.get(trimmed.toLowerCase());
  if (mappedCustom) return mappedCustom;

  const stripped = trimmed
    .replace(/^(?:opsi|pilihan|jawaban|option)[_\s:-]*/i, '')
    .trim()
    .toUpperCase();

  if (stripped === 'A' || stripped === 'B' || stripped === 'C' || stripped === 'D') {
    return stripped;
  }
  if (/^[A-D](?:\s|\.|\)|:|,|-)/.test(stripped)) {
    return stripped.charAt(0) as 'A' | 'B' | 'C' | 'D';
  }

  const normalizedText = trimmed.replace(/\s+/g, ' ').trim().toLowerCase();
  const entries: Array<{ key: 'A' | 'B' | 'C' | 'D'; val: string }> = [
    { key: 'A', val: slots.opsiA.replace(/\s+/g, ' ').trim().toLowerCase() },
    { key: 'B', val: slots.opsiB.replace(/\s+/g, ' ').trim().toLowerCase() },
    { key: 'C', val: slots.opsiC.replace(/\s+/g, ' ').trim().toLowerCase() },
    { key: 'D', val: slots.opsiD.replace(/\s+/g, ' ').trim().toLowerCase() },
  ];
  const textMatch = entries.find((e) => e.val !== '' && e.val === normalizedText);
  return textMatch ? textMatch.key : '';
}

export function parseAndValidateBulkSoal(
  rawText: string,
  existingSoal: SoalItem[],
  daftarMapel: string[] = DEFAULT_MAPEL_LIST,
  defaults?: BulkImportDefaultContext
): BulkImportParseResult {
  const trimmed = rawText.replace(/^\uFEFF/, '').trim();
  if (!trimmed) {
    return {
      format: 'empty',
      parseError: null,
      rows: [],
      validCount: 0,
      errorCount: 0,
      newCount: 0,
      duplicateCount: 0,
    };
  }

  let format: 'json' | 'csv' = 'csv';
  let rawRecords: Array<Record<string, unknown>> = [];

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    format = 'json';
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      let list: unknown[] = [];
      if (Array.isArray(parsed)) {
        list = parsed;
      } else if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        const arr = obj.soal ?? obj.items ?? obj.data ?? obj.rows;
        list = Array.isArray(arr) ? arr : [obj];
      }
      if (list.length === 0) {
        return {
          format: 'json',
          parseError: 'Data JSON kosong. Masukkan minimal 1 objek soal.',
          rows: [],
          validCount: 0,
          errorCount: 0,
          newCount: 0,
          duplicateCount: 0,
        };
      }
      rawRecords = list.map((entry) =>
        entry && typeof entry === 'object' && !Array.isArray(entry)
          ? normalizeRecordKeys(entry as Record<string, unknown>)
          : {}
      );
    } catch (err) {
      return {
        format: 'json',
        parseError: `Format JSON tidak valid: ${err instanceof Error ? err.message : 'kesalahan sintaks'}`,
        rows: [],
        validCount: 0,
        errorCount: 0,
        newCount: 0,
        duplicateCount: 0,
      };
    }
  } else {
    format = 'csv';
    const matrix = parseCsvRows(trimmed);
    if (matrix.length < 2) {
      return {
        format: 'csv',
        parseError:
          'Format CSV/tabel membutuhkan baris header di baris pertama dan minimal 1 baris data soal di bawahnya.',
        rows: [],
        validCount: 0,
        errorCount: 0,
        newCount: 0,
        duplicateCount: 0,
      };
    }
    const headers = matrix[0].map((h) => normFieldName(h.trim()));
    rawRecords = matrix
      .slice(1)
      .filter((cells) => cells.some((c) => c.trim() !== ''))
      .map((cells) => {
        const rec: Record<string, unknown> = {};
        headers.forEach((h, idx) => {
          if (!h) return;
          rec[h] = cells[idx] ?? '';
        });
        return rec;
      });
  }

  const extractSlotNumberFromId = (id?: string): number | null => {
    const clean = String(id || '').trim();
    if (!clean) return null;
    // Standard structured ID from docx/bulk generator: MAPEL-S1-UH-P1-01
    const structured = clean.match(/^[A-Za-z0-9_]+-S[12]-(?:UH|STS|SAS|SAT)-P\d+-0*(\d{1,3})$/i);
    if (structured?.[1]) {
      const n = Number(structured[1]);
      return n >= 1 && n <= 200 ? n : null;
    }
    // Generic trailing 1-3 digit slot (exclude random 4+ digit timestamp suffixes)
    const generic = clean.match(/[-_](?:NO)?0*(\d{1,3})$/i);
    if (generic?.[1] && !/-\d{4,}-\d{1,3}$/.test(clean)) {
      const n = Number(generic[1]);
      return n >= 1 && n <= 200 ? n : null;
    }
    return null;
  };

  const makeSlotKey = (
    mapelVal: string,
    semesterVal: string,
    jenisVal: string,
    paketVal: string,
    nomorVal: number
  ): string => {
    const m = (resolveStrictMapelCode(mapelVal, daftarMapel) || mapelVal).trim().toLowerCase();
    const s = (resolveStrictSemester(semesterVal) || semesterVal).trim().toLowerCase();
    const j = (resolveStrictJenisTes(jenisVal) || jenisVal).trim().toLowerCase();
    const p = normalizePaketSoal(paketVal).trim().toLowerCase();
    return `${m}|${s}|${j}|${p}|NO:${nomorVal}`;
  };

  const makePertanyaanKey = (
    mapelVal: string,
    semesterVal: string,
    jenisVal: string,
    paketVal: string,
    pertanyaanVal: string
  ): string => {
    const m = (resolveStrictMapelCode(mapelVal, daftarMapel) || mapelVal).trim().toLowerCase();
    const s = (resolveStrictSemester(semesterVal) || semesterVal).trim().toLowerCase();
    const j = (resolveStrictJenisTes(jenisVal) || jenisVal).trim().toLowerCase();
    const p = normalizePaketSoal(paketVal).trim().toLowerCase();
    const q = pertanyaanVal.toLowerCase().replace(/\s+/g, ' ').trim();
    return `${m}|${s}|${j}|${p}|Q:${q}`;
  };

  const existingByIdLower = new Map<string, SoalItem>();
  const existingBySlot = new Map<string, SoalItem>();
  const existingByPertanyaan = new Map<string, SoalItem>();
  existingSoal.forEach((s) => {
    const idClean = String(s.ID_Soal || '').trim();
    if (idClean) existingByIdLower.set(idClean.toLowerCase(), s);
    const slotNum = extractSlotNumberFromId(idClean);
    if (slotNum !== null) {
      const sKey = makeSlotKey(s.Mapel || '', s.Semester || '', s.Jenis_Tes || '', s.Paket_Soal || '', slotNum);
      if (!existingBySlot.has(sKey)) existingBySlot.set(sKey, s);
    }
    const qClean = String(s.Pertanyaan || '').trim();
    if (qClean) {
      const qKey = makePertanyaanKey(s.Mapel || '', s.Semester || '', s.Jenis_Tes || '', s.Paket_Soal || '', qClean);
      if (!existingByPertanyaan.has(qKey)) existingByPertanyaan.set(qKey, s);
    }
  });

  const existingIdsLower = new Set(existingByIdLower.keys());
  const seenBatchIdsLower = new Set<string>();
  const tsBase = Date.now();

  const makeAutoId = (idx: number, mapelCode: string): string => {
    const prefix = (mapelCode || 'SL').replace(/[^a-zA-Z0-9]/g, '').slice(0, 3).toUpperCase() || 'SL';
    let attempt = 0;
    let candidate = `SOAL-${prefix}-${tsBase.toString().slice(-5)}-${String(idx + 1).padStart(2, '0')}`;
    while (
      existingIdsLower.has(candidate.toLowerCase()) ||
      seenBatchIdsLower.has(candidate.toLowerCase())
    ) {
      attempt += 1;
      candidate = `SOAL-${prefix}-${tsBase.toString().slice(-5)}-${String(idx + 1).padStart(2, '0')}-${attempt}`;
    }
    return candidate;
  };

  const rows: ParsedBulkSoalRow[] = rawRecords.map((rec, idx) => {
    const errors: string[] = [];
    const warnings: string[] = [];

    const useDef = Boolean(defaults?.useDefaultsForMissing);
    const rawMapel = String(rec.mapel ?? '').trim() || (useDef ? String(defaults?.mapel ?? '') : '');
    const mapel = resolveStrictMapelCode(rawMapel, daftarMapel);
    if (!rawMapel) {
      errors.push('Mapel wajib diisi');
    } else if (!mapel) {
      errors.push(`Mapel "${rawMapel}" tidak dikenali`);
    }

    const rawSemester =
      String(rec.semester ?? '').trim() || (useDef ? String(defaults?.semester ?? '') : '');
    const semester = resolveStrictSemester(rawSemester);
    if (!rawSemester) {
      errors.push('Semester wajib diisi (Semester 1 / Semester 2)');
    } else if (!semester) {
      errors.push(`Semester "${rawSemester}" tidak valid`);
    }

    const rawJenis =
      String(rec.jenisTes ?? '').trim() || (useDef ? String(defaults?.jenisTes ?? '') : '');
    const jenisTes = resolveStrictJenisTes(rawJenis);
    if (!rawJenis) {
      errors.push('Jenis Tes wajib diisi (UH / STS / SAS / SAT)');
    } else if (!jenisTes) {
      errors.push(`Jenis Tes "${rawJenis}" tidak valid (gunakan UH/STS/SAS/SAT)`);
    }

    const rawPaket = String(rec.paket ?? '').trim() || (useDef ? String(defaults?.paket ?? '') : '');
    const paket = normalizePaketSoal(rawPaket || 'Paket 1');

    const tipeParsed = normalizeTipeSoalStrict(rec.tipeSoal);
    if (!tipeParsed.valid) {
      errors.push(`Tipe soal "${String(rec.tipeSoal)}" tidak dikenali`);
    }
    const tipeSoal = tipeParsed.value;
    const nonPg = isNonPgTipe(tipeSoal);

    const rawBobot = String(rec.bobot ?? '').trim();
    const numBobot = rawBobot === '' ? 1 : Number(rawBobot);
    if (rawBobot !== '' && (Number.isNaN(numBobot) || numBobot <= 0)) {
      errors.push('Bobot harus berupa angka lebih dari 0');
    }
    const bobot = numBobot > 0 && !Number.isNaN(numBobot) ? numBobot : 1;

    const rawWacana = String(rec.teksBacaan ?? '').trim();
    const teksBacaan = isWacanaEmpty(rawWacana) ? '' : sanitizeWacanaHtml(rawWacana);

    const pertanyaan = String(rec.pertanyaan ?? '').trim();
    if (!pertanyaan) {
      errors.push('Pertanyaan wajib diisi');
    }

    const gambarUrl = String(rec.gambarUrl ?? '').trim();
    if (isGambarPlaceholderUrl(gambarUrl)) {
      warnings.push('Gambar perlu diunggah manual');
    }
    const babTopik = String(rec.babTopik ?? '').trim();
    const kisiKisi = String(rec.indikator ?? '').trim();
    const agamaKepercayaan =
      String(rec.agamaKepercayaan ?? '').trim() ||
      (useDef && /agama|pai\b|pak\b|pah\b|pab\b|budi\s*pekerti/i.test(mapel || rawMapel)
        ? String(defaults?.agamaKepercayaan ?? '').trim()
        : '');
    const status = isSoalStatusAktif(rec.status ?? 'Aktif') ? 'Aktif' : 'Nonaktif';

    const extractedOpts = extractPgOptions(rec);
    const rawKunci = String(rec.kunciJawaban ?? '').trim();
    let kunciJawaban = rawKunci;
    let finalOpsiA = nonPg ? '' : extractedOpts.opsiA;
    let finalOpsiB = nonPg ? '' : extractedOpts.opsiB;
    let finalOpsiC = nonPg ? '' : extractedOpts.opsiC;
    let finalOpsiD = nonPg ? '' : extractedOpts.opsiD;

    if (tipeSoal === 'PG') {
      if (!rawKunci) {
        errors.push('Kunci jawaban wajib diisi');
      } else {
        const filledOpts = [
          extractedOpts.opsiA,
          extractedOpts.opsiB,
          extractedOpts.opsiC,
          extractedOpts.opsiD,
        ].filter((o) => o !== '');
        if (filledOpts.length < 2) {
          errors.push('Soal PG minimal memiliki 2 pilihan jawaban (A–D)');
        }
        const resolvedLetter = resolvePgAnswerLetterStrict(
          rawKunci,
          extractedOpts,
          extractedOpts.customIdToLetter
        );
        if (!resolvedLetter) {
          errors.push(`Kunci PG "${rawKunci}" tidak cocok dengan opsi A/B/C/D`);
        } else {
          const slotVal =
            resolvedLetter === 'A'
              ? extractedOpts.opsiA
              : resolvedLetter === 'B'
              ? extractedOpts.opsiB
              : resolvedLetter === 'C'
              ? extractedOpts.opsiC
              : extractedOpts.opsiD;
          if (!slotVal) {
            errors.push(`Opsi ${resolvedLetter} yang dipilih sebagai kunci masih kosong`);
          }
          kunciJawaban = resolvedLetter;
        }
      }
    } else if (tipeSoal === 'PGK') {
      const pgkList = extractExtendedPgkOptions(rec, extractedOpts);
      const nonEmptyPgk = pgkList.filter((o) => o.trim() !== '');
      const encoded = encodePgkOptions(pgkList);
      finalOpsiA = encoded.Opsi_A;
      finalOpsiB = encoded.Opsi_B;
      finalOpsiC = encoded.Opsi_C;
      finalOpsiD = encoded.Opsi_D;
      if (nonEmptyPgk.length < 2) {
        errors.push('Soal PGK minimal memiliki 2 pilihan jawaban');
      }
      const normPgk = normalizePgkKey(rawKunci);
      if (!rawKunci) {
        errors.push('Kunci jawaban PGK wajib diisi (mis. A,C)');
      } else if (!normPgk) {
        errors.push(`Kunci PGK "${rawKunci}" tidak valid (gunakan huruf A,C dst.)`);
      } else {
        kunciJawaban = normPgk;
      }
    } else if (tipeSoal === 'BS') {
      const fromField = parseFlexibleStringList(rec.pernyataan);
      const fromOpsi = decodeBsStatements({
        Opsi_A: extractedOpts.opsiA,
        Opsi_B: extractedOpts.opsiB,
        Opsi_C: extractedOpts.opsiC,
        Opsi_D: extractedOpts.opsiD,
      });
      const stmts = fromField.length > 0 ? fromField : fromOpsi;
      if (stmts.length > 0) {
        const encoded = encodeBsStatements(stmts);
        finalOpsiA = encoded.Opsi_A;
        finalOpsiB = encoded.Opsi_B;
        finalOpsiC = encoded.Opsi_C;
        finalOpsiD = encoded.Opsi_D;
      } else {
        errors.push('Soal Benar/Salah minimal memiliki 1 pernyataan');
      }
      if (!rawKunci) {
        errors.push('Kunci Benar/Salah wajib diisi (mis. B,S,B)');
      } else {
        const normBs = normalizeBsKey(rawKunci, stmts.length || undefined);
        if (!normBs || !normBs.split(',').some((t) => t === 'B' || t === 'S')) {
          errors.push(`Kunci Benar/Salah "${rawKunci}" tidak valid (gunakan B,S,...)`);
        } else {
          kunciJawaban = normBs;
        }
      }
    } else if (tipeSoal === 'Menjodohkan') {
      const fieldLeft = parseFlexibleStringList(rec.kolomKiri);
      const fieldRight = parseFlexibleStringList(rec.kolomKanan);
      const fromOpsi = decodeMatchingData({
        Opsi_A: extractedOpts.opsiA,
        Opsi_B: extractedOpts.opsiB,
      });
      const leftArr = fieldLeft.length > 0 ? fieldLeft : fromOpsi.left;
      const rightArr = fieldRight.length > 0 ? fieldRight : fromOpsi.right.map((r) => r.text);
      if (leftArr.length > 0 && rightArr.length > 0) {
        const encoded = encodeMatchingData(leftArr, rightArr);
        finalOpsiA = encoded.Opsi_A;
        finalOpsiB = encoded.Opsi_B;
        finalOpsiC = encoded.Opsi_C;
        finalOpsiD = encoded.Opsi_D;
      } else {
        errors.push('Soal Menjodohkan membutuhkan Kolom Kiri dan Kolom Kanan');
      }
      if (!rawKunci) {
        errors.push('Kunci pasangan Menjodohkan wajib diisi (mis. 1-B,2-A)');
      } else {
        const pairs = parseMatchingPairs(rawKunci);
        if (pairs.size === 0) {
          errors.push(`Kunci Menjodohkan "${rawKunci}" tidak valid (gunakan format 1-B,2-A)`);
        } else {
          kunciJawaban = normalizeMatchingKey(rawKunci);
        }
      }
    } else if (tipeSoal === 'Jawaban Singkat') {
      if (!rawKunci) {
        warnings.push('Kunci kosong — akan dinilai manual oleh guru');
      }
    } else {
      // Uraian
      if (!rawKunci) {
        warnings.push('Pedoman skor uraian kosong — disarankan dilengkapi untuk koreksi');
      }
    }

    const rawId = String(rec.idSoal ?? '').trim();
    const explicitNomorRaw = String(rec.nomor ?? '').replace(/[.)]/g, '').trim();
    const explicitNomor = /^\d{1,3}$/.test(explicitNomorRaw) ? Number(explicitNomorRaw) : null;
    const slotNumber =
      (explicitNomor && explicitNomor >= 1 && explicitNomor <= 200 ? explicitNomor : null) ??
      extractSlotNumberFromId(rawId) ??
      undefined;

    let finalId = rawId;
    let idGenerated = false;
    let duplicateOfId: string | undefined;
    let duplicateReason: 'id' | 'slot' | 'pertanyaan' | undefined;

    if (rawId) {
      const idLower = rawId.toLowerCase();
      if (seenBatchIdsLower.has(idLower)) {
        errors.push(`ID Soal "${rawId}" duplikat di dalam data impor`);
      } else if (existingByIdLower.has(idLower)) {
        const matched = existingByIdLower.get(idLower)!;
        duplicateOfId = String(matched.ID_Soal || rawId).trim();
        duplicateReason = 'id';
        warnings.push(`Duplikat ID dengan ${duplicateOfId} (akan dilewati/ditimpa)`);
      }
      seenBatchIdsLower.add(idLower);
    } else {
      finalId = makeAutoId(idx, mapel || 'SL');
      idGenerated = true;
      seenBatchIdsLower.add(finalId.toLowerCase());
      warnings.push('ID Soal dibuat otomatis');
    }

    // Secondary duplicate check: mapel + semester + jenisTes + paket + nomor
    if (!duplicateOfId && slotNumber !== undefined && mapel && semester && jenisTes) {
      const slotKey = makeSlotKey(mapel, semester, jenisTes, paket, slotNumber);
      const matched = existingBySlot.get(slotKey);
      if (matched) {
        duplicateOfId = String(matched.ID_Soal || '').trim();
        duplicateReason = 'slot';
        warnings.push(
          `Duplikat slot No. ${slotNumber} (${mapel} · ${semester} · ${jenisTes} · ${paket}) dengan ${duplicateOfId}`
        );
      }
    }

    // Tertiary duplicate check: identical normalized pertanyaan in same package
    if (!duplicateOfId && pertanyaan && mapel && semester && jenisTes) {
      const qKey = makePertanyaanKey(mapel, semester, jenisTes, paket, pertanyaan);
      const matched = existingByPertanyaan.get(qKey);
      if (matched) {
        duplicateOfId = String(matched.ID_Soal || '').trim();
        duplicateReason = 'pertanyaan';
        warnings.push(`Pertanyaan sama persis dengan ${duplicateOfId}`);
      }
    }

    const item: SoalItem = {
      ID_Soal: finalId,
      Semester: semester || 'Semester 1',
      Jenis_Tes: jenisTes || 'UH',
      Mapel: mapel || rawMapel || 'Bhs_Indonesia',
      Paket_Soal: paket,
      Bab_Topik: babTopik,
      Status: status,
      Tipe_Soal: tipeSoal,
      Teks_Bacaan: teksBacaan,
      Pertanyaan: pertanyaan,
      Gambar_URL: gambarUrl,
      Opsi_A: finalOpsiA,
      Opsi_B: finalOpsiB,
      Opsi_C: finalOpsiC,
      Opsi_D: finalOpsiD,
      Kunci_Jawaban: kunciJawaban,
      Kisi_Kisi: kisiKisi,
      Bobot: bobot,
      ...(agamaKepercayaan ? { Agama_Kepercayaan: agamaKepercayaan } : {}),
    };

    return {
      rowIndex: idx + 1,
      rawId,
      idGenerated,
      item,
      errors,
      warnings,
      ...(slotNumber !== undefined ? { slotNumber } : {}),
      ...(duplicateOfId ? { duplicateOfId, duplicateReason } : {}),
    };
  });

  const validRows = rows.filter((r) => r.errors.length === 0);
  const validCount = validRows.length;
  const errorCount = rows.length - validCount;
  const duplicateCount = validRows.filter((r) => Boolean(r.duplicateOfId)).length;
  const newCount = validCount - duplicateCount;

  return {
    format,
    parseError: null,
    rows,
    validCount,
    errorCount,
    newCount,
    duplicateCount,
  };
}

export function buildSampleBulkJson(mapel: string, semester: 'Semester 1' | 'Semester 2'): string {
  const sample = [
    {
      idSoal: `${mapel.slice(0, 3).toUpperCase()}-${semester.endsWith('2') ? 'S2' : 'S1'}-001`,
      mapel,
      semester,
      jenisTes: 'UH',
      paket: 'Paket 1',
      babTopik: 'Bab 1',
      tipeSoal: 'PG',
      bobot: 1,
      indikator: 'Siswa dapat menentukan gagasan utama teks bacaan',
      teksBacaan:
        '<div style="text-align:center"><strong>Pagi di Desa Dauh Waru</strong></div><div><em>Matahari terbit</em> perlahan menyinari sawah yang hijau dan asri.</div>',
      gambarUrl: '',
      pertanyaan: 'Berdasarkan wacana di atas, suasana pada pagi hari di desa adalah...',
      opsi: {
        a: 'Hijau dan asri',
        b: 'Gelap dan sunyi',
        c: 'Panas dan berdebu',
        d: 'Ramai kendaraan',
      },
      kunciJawaban: 'a',
      status: 'Aktif',
    },
    {
      idSoal: `${mapel.slice(0, 3).toUpperCase()}-${semester.endsWith('2') ? 'S2' : 'S1'}-002`,
      mapel,
      semester,
      jenisTes: 'UH',
      paket: 'Paket 1',
      babTopik: 'Bab 1',
      tipeSoal: 'Isian Singkat',
      bobot: 2,
      indikator: 'Siswa dapat menyebutkan kata kunci utama dari soal',
      teksBacaan: '',
      gambarUrl: '',
      pertanyaan: 'Sebutkan ibu kota Provinsi Bali!',
      kunciJawaban: 'Denpasar (Skor penuh jika menjawab Denpasar dengan tepat)',
      status: 'Aktif',
    },
    {
      idSoal: `${mapel.slice(0, 3).toUpperCase()}-${semester.endsWith('2') ? 'S2' : 'S1'}-003`,
      mapel,
      semester,
      jenisTes: 'STS',
      paket: 'Paket 1',
      babTopik: 'Bab 2',
      tipeSoal: 'Uraian',
      bobot: 4,
      indikator: 'Siswa dapat menjelaskan langkah penyelesaian secara runtut',
      teksBacaan: '',
      gambarUrl: '',
      pertanyaan: 'Jelaskan 2 manfaat menjaga kebersihan lingkungan sekolah!',
      kunciJawaban: '1) Lingkungan sehat bebas penyakit (2 poin), 2) Belajar lebih nyaman (2 poin)',
      status: 'Aktif',
    },
  ];
  return JSON.stringify(sample, null, 2);
}

export function buildSampleBulkCsv(mapel: string, semester: 'Semester 1' | 'Semester 2'): string {
  const prefix = `${mapel.slice(0, 3).toUpperCase()}-${semester.endsWith('2') ? 'S2' : 'S1'}`;
  const header = [
    'idSoal',
    'mapel',
    'semester',
    'jenisTes',
    'paket',
    'babTopik',
    'tipeSoal',
    'bobot',
    'indikator',
    'teksBacaan',
    'gambarUrl',
    'pertanyaan',
    'opsiA',
    'opsiB',
    'opsiC',
    'opsiD',
    'kunciJawaban',
    'status',
  ].join(',');

  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const row1 = [
    `${prefix}-101`,
    mapel,
    semester,
    'UH',
    'Paket 1',
    'Bab 1',
    'PG',
    '1',
    'Menentukan informasi tersurat dari bacaan',
    '<div><strong>Informasi Penting</strong></div><div>Air bersih sangat dibutuhkan oleh makhluk hidup setiap hari.</div>',
    '',
    'Mengapa air bersih sangat penting bagi makhluk hidup?',
    'Dibutuhkan untuk minum dan kesehatan',
    'Hanya dipakai saat musim hujan',
    'Tidak berpengaruh pada tubuh',
    'Mengganggu pertumbuhan tanaman',
    'A',
    'Aktif',
  ]
    .map(esc)
    .join(',');

  const row2 = [
    `${prefix}-102`,
    mapel,
    semester,
    'UH',
    'Paket 1',
    'Bab 1',
    'Uraian',
    '3',
    'Menjelaskan cara menghemat air',
    '',
    '',
    'Tuliskan 2 cara menghemat penggunaan air di rumah!',
    '',
    '',
    '',
    '',
    'Menutup keran setelah dipakai dan memakai air secukupnya (maks 3 poin)',
    'Aktif',
  ]
    .map(esc)
    .join(',');

  return [header, row1, row2].join('\n');
}
