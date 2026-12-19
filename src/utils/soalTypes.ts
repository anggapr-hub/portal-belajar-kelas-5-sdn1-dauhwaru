import { SoalItem } from '../types';

export type AtomicSoalType =
  | 'PG'
  | 'PGK'
  | 'BS'
  | 'Menjodohkan'
  | 'Jawaban Singkat'
  | 'Uraian';

export type SoalPackageMode = 'Gabungan' | 'Gabungan Objektif';
export type SoalTipeDropdownValue = AtomicSoalType | SoalPackageMode;

export const ATOMIC_SOAL_TYPES: AtomicSoalType[] = [
  'PG',
  'PGK',
  'BS',
  'Menjodohkan',
  'Jawaban Singkat',
  'Uraian',
];

export const SOAL_TIPE_DROPDOWN_OPTIONS: Array<{
  value: SoalTipeDropdownValue;
  label: string;
  shortLabel: string;
  isPackageMode?: boolean;
}> = [
  { value: 'PG', label: 'Pilihan Ganda (PG)', shortLabel: 'PG' },
  { value: 'PGK', label: 'Pilihan Ganda Kompleks (PGK)', shortLabel: 'PGK' },
  { value: 'BS', label: 'Benar / Salah (B/S)', shortLabel: 'B/S' },
  { value: 'Menjodohkan', label: 'Menjodohkan', shortLabel: 'Menjodohkan' },
  { value: 'Jawaban Singkat', label: 'Jawaban Singkat', shortLabel: 'Jwb Singkat' },
  { value: 'Uraian', label: 'Uraian', shortLabel: 'Uraian' },
  {
    value: 'Gabungan',
    label: 'Gabungan (PG + Isian + Uraian)',
    shortLabel: 'Gabungan',
    isPackageMode: true,
  },
  {
    value: 'Gabungan Objektif',
    label: 'Gabungan Objektif (PG + PGK + B/S + Menjodohkan)',
    shortLabel: 'Gab. Objektif',
    isPackageMode: true,
  },
];

export const GABUNGAN_TYPES: AtomicSoalType[] = ['PG', 'Jawaban Singkat', 'Uraian'];
export const GABUNGAN_OBJEKTIF_TYPES: AtomicSoalType[] = ['PG', 'PGK', 'BS', 'Menjodohkan'];

export const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const;

export function normalizeAtomicSoalTipe(raw?: string): AtomicSoalType {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return 'PG';
  if (s === 'pgk' || s.includes('kompleks') || s.includes('lebih dari satu')) return 'PGK';
  if (
    s === 'bs' ||
    s === 'b/s' ||
    s.includes('benar/salah') ||
    s.includes('benar / salah') ||
    s.includes('benar salah') ||
    s.includes('true/false') ||
    s.includes('true false')
  ) {
    return 'BS';
  }
  if (
    s.includes('menjodohkan') ||
    s.includes('jodoh') ||
    s.includes('matching') ||
    s.includes('pasangkan')
  ) {
    return 'Menjodohkan';
  }
  if (s.includes('uraian') || s.includes('essay') || s.includes('esai')) return 'Uraian';
  if (s.includes('isian') || s.includes('singkat')) return 'Jawaban Singkat';
  return 'PG';
}

export function getSoalTipeLabel(raw?: string): string {
  const norm = normalizeAtomicSoalTipe(raw);
  const found = SOAL_TIPE_DROPDOWN_OPTIONS.find((o) => o.value === norm);
  return found ? found.label : norm;
}

export function getSoalTipeShortLabel(raw?: string): string {
  const norm = normalizeAtomicSoalTipe(raw);
  const found = SOAL_TIPE_DROPDOWN_OPTIONS.find((o) => o.value === norm);
  return found ? found.shortLabel : norm;
}

export function isManualReviewSoalTipe(raw?: string): boolean {
  return normalizeAtomicSoalTipe(raw) === 'Uraian';
}

export function isObjectiveSoalTipe(raw?: string): boolean {
  const t = normalizeAtomicSoalTipe(raw);
  return t === 'PG' || t === 'PGK' || t === 'BS' || t === 'Menjodohkan';
}

export function isPackageFilterMatch(itemTipe: string | undefined, filterValue: string): boolean {
  if (!filterValue || filterValue === 'ALL') return true;
  const normItem = normalizeAtomicSoalTipe(itemTipe);
  if (filterValue === 'Gabungan') return GABUNGAN_TYPES.includes(normItem);
  if (filterValue === 'Gabungan Objektif') return GABUNGAN_OBJEKTIF_TYPES.includes(normItem);
  return normItem === normalizeAtomicSoalTipe(filterValue);
}

export function detectPackageModeLabel(items: SoalItem[]): string {
  if (items.length === 0) return '';
  const set = new Set<AtomicSoalType>(items.map((it) => normalizeAtomicSoalTipe(it.Tipe_Soal)));
  if (set.size === 1) return getSoalTipeShortLabel(Array.from(set)[0]);
  const allObjektif = Array.from(set).every((t) => GABUNGAN_OBJEKTIF_TYPES.includes(t));
  if (allObjektif) return 'Gab. Objektif';
  return 'Gabungan';
}

function tryParseJsonArray(raw?: string): string[] | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed.startsWith('[')) return null;
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.map((v) => String(v ?? '').trim());
    }
  } catch {
    // Ignore invalid JSON
  }
  return null;
}

export function encodePgkOptions(options: string[]): {
  Opsi_A: string;
  Opsi_B: string;
  Opsi_C: string;
  Opsi_D: string;
} {
  const cleaned = options.map((o) => String(o ?? '').trim());
  if (cleaned.length <= 4) {
    return {
      Opsi_A: cleaned[0] || '',
      Opsi_B: cleaned[1] || '',
      Opsi_C: cleaned[2] || '',
      Opsi_D: cleaned[3] || '',
    };
  }
  return {
    Opsi_A: JSON.stringify({ __pgkOptions: cleaned.filter((o) => o !== '') }),
    Opsi_B: '',
    Opsi_C: '',
    Opsi_D: '',
  };
}

export function decodePgkOptions(q: Partial<SoalItem>): Array<{ key: string; text: string }> {
  const rawA = String(q.Opsi_A ?? '').trim();
  if (rawA.startsWith('{')) {
    try {
      const parsed = JSON.parse(rawA) as { __pgkOptions?: unknown[] };
      if (Array.isArray(parsed.__pgkOptions)) {
        return parsed.__pgkOptions
          .map((v, idx) => ({
            key: OPTION_LETTERS[idx] || String.fromCharCode(65 + idx),
            text: String(v ?? '').trim(),
          }))
          .filter((o) => o.text !== '');
      }
    } catch {
      // Fallback to plain A-D
    }
  }
  return (['A', 'B', 'C', 'D'] as const)
    .map((key) => ({
      key,
      text: String(q[`Opsi_${key}` as keyof SoalItem] ?? '').trim(),
    }))
    .filter((o) => o.text !== '');
}

export function encodeBsStatements(statements: string[]): {
  Opsi_A: string;
  Opsi_B: string;
  Opsi_C: string;
  Opsi_D: string;
} {
  const cleaned = statements.map((s) => String(s ?? '').trim()).filter(Boolean);
  return {
    Opsi_A: JSON.stringify(cleaned),
    Opsi_B: '',
    Opsi_C: '',
    Opsi_D: '',
  };
}

export function decodeBsStatements(q: Partial<SoalItem>): string[] {
  const arr = tryParseJsonArray(String(q.Opsi_A ?? ''));
  if (arr) return arr.filter(Boolean);
  return (['A', 'B', 'C', 'D'] as const)
    .map((k) => String(q[`Opsi_${k}` as keyof SoalItem] ?? '').trim())
    .filter(Boolean);
}

export function encodeMatchingData(
  left: string[],
  right: string[]
): {
  Opsi_A: string;
  Opsi_B: string;
  Opsi_C: string;
  Opsi_D: string;
} {
  return {
    Opsi_A: JSON.stringify(left.map((s) => String(s ?? '').trim())),
    Opsi_B: JSON.stringify(right.map((s) => String(s ?? '').trim())),
    Opsi_C: '',
    Opsi_D: '',
  };
}

export function decodeMatchingData(q: Partial<SoalItem>): {
  left: string[];
  right: Array<{ letter: string; text: string }>;
} {
  const leftArr = tryParseJsonArray(String(q.Opsi_A ?? '')) || [];
  const rightArr = tryParseJsonArray(String(q.Opsi_B ?? '')) || [];
  return {
    left: leftArr,
    right: rightArr.map((text, idx) => ({
      letter: OPTION_LETTERS[idx] || String.fromCharCode(65 + idx),
      text,
    })),
  };
}

export function normalizePgkKey(raw?: string): string {
  const text = String(raw || '').toUpperCase().trim();
  if (!text) return '';
  const letters = new Set<string>();
  text
    .split(/[,;/|\s]+|\bDAN\b/i)
    .map((p) => p.replace(/[^A-H]/g, '').trim())
    .filter(Boolean)
    .forEach((p) => {
      if (p.length === 1) {
        letters.add(p);
      } else {
        // e.g. "AC" or "ABD"
        for (const ch of p) {
          if (/[A-H]/.test(ch)) letters.add(ch);
        }
      }
    });
  return Array.from(letters).sort().join(',');
}

export function normalizeBsToken(raw?: string): 'B' | 'S' | '' {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return '';
  if (s === 'b' || s === 'benar' || s === 't' || s === 'true' || s === 'ya' || s === '1') return 'B';
  if (s === 's' || s === 'salah' || s === 'f' || s === 'false' || s === 'tidak' || s === '0') return 'S';
  return '';
}

export function normalizeBsKey(raw?: string, expectedLen?: number): string {
  const text = String(raw || '').trim();
  if (!text) return '';
  const parts = text
    .split(/[,;|\n]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  // Check indexed format like "1:B, 2:S" or "1-Benar"
  const indexed = new Map<number, 'B' | 'S'>();
  let isIndexed = false;
  parts.forEach((part) => {
    const m = part.match(/^(\d{1,2})\s*[:=\-.)]\s*(.+)$/);
    if (m) {
      const tok = normalizeBsToken(m[2]);
      if (tok) {
        indexed.set(Number(m[1]), tok);
        isIndexed = true;
      }
    }
  });

  if (isIndexed && indexed.size > 0) {
    const maxIdx = Math.max(expectedLen || 0, ...Array.from(indexed.keys()));
    return Array.from({ length: maxIdx }, (_, i) => indexed.get(i + 1) || '-').join(',');
  }

  const tokens = parts.map((p) => normalizeBsToken(p));
  if (tokens.some((t) => t !== '')) {
    const mapped = tokens.map((t) => t || '-');
    return mapped.join(',');
  }

  // Fallback compact like "BSB"
  const compact = text.toUpperCase().replace(/[^BS]/g, '');
  if (compact.length > 0 && compact.length === text.replace(/\s+/g, '').length) {
    return compact.split('').join(',');
  }
  return '';
}

export function parseMatchingPairs(raw?: string): Map<number, string> {
  const result = new Map<number, string>();
  const text = String(raw || '').trim();
  if (!text) return result;
  text
    .split(/[,;|\n]+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .forEach((part) => {
      const m = part.match(/^(\d{1,2})\s*(?:->|=>|:|-|=|\.)\s*([A-Za-z])/);
      if (m) {
        result.set(Number(m[1]), m[2].toUpperCase());
      }
    });
  return result;
}

export function serializeMatchingPairs(pairs: Map<number, string> | Record<number, string>): string {
  const entries: Array<[number, string]> = [];
  if (pairs instanceof Map) {
    pairs.forEach((val, key) => {
      const cleanVal = String(val || '').trim().toUpperCase();
      if (cleanVal) entries.push([key, cleanVal]);
    });
  } else {
    Object.entries(pairs).forEach(([k, val]) => {
      const num = Number(k);
      const cleanVal = String(val || '').trim().toUpperCase();
      if (Number.isFinite(num) && cleanVal) entries.push([num, cleanVal]);
    });
  }
  entries.sort((a, b) => a[0] - b[0]);
  return entries.map(([k, v]) => `${k}-${v}`).join(',');
}

export function normalizeMatchingKey(raw?: string): string {
  return serializeMatchingPairs(parseMatchingPairs(raw));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function normalizeShortAnswerText(raw?: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export interface GradeSoalResult {
  tipe: AtomicSoalType;
  benar: boolean | null;
  skorItem: number;
  bobot: number;
  normalizedAnswer: string;
  normalizedKey: string;
  pendingManual: boolean;
  summaryText: string;
}

export function gradeSoalItem(
  q: SoalItem,
  rawAnswer: string,
  resolvedPgKunciLetter?: string
): GradeSoalResult {
  const tipe = normalizeAtomicSoalTipe(q.Tipe_Soal);
  const bobot = Math.max(0.5, Number(q.Bobot || 1) || 1);
  const ansTrim = String(rawAnswer || '').trim();

  if (tipe === 'Uraian') {
    return {
      tipe,
      benar: null,
      skorItem: 0,
      bobot,
      normalizedAnswer: ansTrim,
      normalizedKey: String(q.Kunci_Jawaban || '').trim(),
      pendingManual: true,
      summaryText: 'Menunggu Koreksi Guru',
    };
  }

  if (tipe === 'Jawaban Singkat') {
    const rawKey = String(q.Kunci_Jawaban || '').trim();
    if (!rawKey) {
      return {
        tipe,
        benar: null,
        skorItem: 0,
        bobot,
        normalizedAnswer: ansTrim,
        normalizedKey: '',
        pendingManual: true,
        summaryText: 'Menunggu Koreksi Guru',
      };
    }
    const alternatives = rawKey
      .split('|')
      .map(normalizeShortAnswerText)
      .filter(Boolean);
    const normAns = normalizeShortAnswerText(ansTrim);
    const isCorrect = normAns !== '' && alternatives.includes(normAns);
    return {
      tipe,
      benar: isCorrect,
      skorItem: isCorrect ? bobot : 0,
      bobot,
      normalizedAnswer: ansTrim,
      normalizedKey: rawKey,
      pendingManual: false,
      summaryText: isCorrect ? 'Benar' : 'Kurang Tepat',
    };
  }

  if (tipe === 'PGK') {
    const keyNorm = normalizePgkKey(q.Kunci_Jawaban);
    const ansNorm = normalizePgkKey(ansTrim);
    const keySet = new Set(keyNorm ? keyNorm.split(',') : []);
    const ansSet = new Set(ansNorm ? ansNorm.split(',') : []);
    if (keySet.size === 0) {
      return {
        tipe,
        benar: null,
        skorItem: 0,
        bobot,
        normalizedAnswer: ansNorm,
        normalizedKey: '',
        pendingManual: true,
        summaryText: 'Menunggu Koreksi Guru',
      };
    }
    let hits = 0;
    let wrong = 0;
    ansSet.forEach((k) => {
      if (keySet.has(k)) hits += 1;
      else wrong += 1;
    });
    const ratio = Math.max(0, (hits - wrong) / keySet.size);
    const exactMatch = hits === keySet.size && wrong === 0;
    const skorItem = exactMatch ? bobot : round2(ratio * bobot);
    return {
      tipe,
      benar: exactMatch,
      skorItem,
      bobot,
      normalizedAnswer: ansNorm,
      normalizedKey: keyNorm,
      pendingManual: false,
      summaryText: exactMatch
        ? 'Benar'
        : skorItem > 0
        ? `Sebagian (${skorItem}/${bobot})`
        : 'Kurang Tepat',
    };
  }

  if (tipe === 'BS') {
    const stmts = decodeBsStatements(q);
    const keyNorm = normalizeBsKey(q.Kunci_Jawaban, stmts.length || undefined);
    const keyList = keyNorm ? keyNorm.split(',') : [];
    const ansNorm = normalizeBsKey(ansTrim, keyList.length || stmts.length || undefined);
    const ansList = ansNorm ? ansNorm.split(',') : [];
    const total = Math.max(keyList.length, stmts.length);
    if (keyList.length === 0 || total === 0) {
      return {
        tipe,
        benar: null,
        skorItem: 0,
        bobot,
        normalizedAnswer: ansNorm,
        normalizedKey: '',
        pendingManual: true,
        summaryText: 'Menunggu Koreksi Guru',
      };
    }
    let correct = 0;
    for (let i = 0; i < total; i++) {
      const k = keyList[i];
      const a = ansList[i];
      if ((k === 'B' || k === 'S') && a === k) correct += 1;
    }
    const skorItem = round2((correct / total) * bobot);
    return {
      tipe,
      benar: correct === total,
      skorItem,
      bobot,
      normalizedAnswer: ansNorm,
      normalizedKey: keyNorm,
      pendingManual: false,
      summaryText:
        correct === total
          ? `Benar (${correct}/${total})`
          : `${correct}/${total} pernyataan benar`,
    };
  }

  if (tipe === 'Menjodohkan') {
    const data = decodeMatchingData(q);
    const keyMap = parseMatchingPairs(q.Kunci_Jawaban);
    const ansMap = parseMatchingPairs(ansTrim);
    const total = Math.max(keyMap.size, data.left.length);
    if (keyMap.size === 0 || total === 0) {
      return {
        tipe,
        benar: null,
        skorItem: 0,
        bobot,
        normalizedAnswer: serializeMatchingPairs(ansMap),
        normalizedKey: '',
        pendingManual: true,
        summaryText: 'Menunggu Koreksi Guru',
      };
    }
    let correct = 0;
    keyMap.forEach((expectedLetter, leftIdx) => {
      if (ansMap.get(leftIdx) === expectedLetter) correct += 1;
    });
    const skorItem = round2((correct / keyMap.size) * bobot);
    return {
      tipe,
      benar: correct === keyMap.size,
      skorItem,
      bobot,
      normalizedAnswer: serializeMatchingPairs(ansMap),
      normalizedKey: serializeMatchingPairs(keyMap),
      pendingManual: false,
      summaryText:
        correct === keyMap.size
          ? `Benar (${correct}/${keyMap.size})`
          : `${correct}/${keyMap.size} pasangan benar`,
    };
  }

  // Default: PG
  const kunci = (resolvedPgKunciLetter ?? String(q.Kunci_Jawaban || '')).trim().toUpperCase();
  const isCorrect = kunci !== '' && ansTrim.toUpperCase() === kunci;
  return {
    tipe: 'PG',
    benar: isCorrect,
    skorItem: isCorrect ? bobot : 0,
    bobot,
    normalizedAnswer: ansTrim.toUpperCase(),
    normalizedKey: kunci,
    pendingManual: false,
    summaryText: isCorrect ? 'Benar' : 'Kurang Tepat',
  };
}

export function formatReadableStudentAnswer(tipeRaw: string | undefined, value: string | undefined): string {
  const tipe = normalizeAtomicSoalTipe(tipeRaw);
  const val = String(value || '').trim();
  if (!val) return '(Kosong)';
  if (tipe === 'BS') {
    return val
      .split(',')
      .map((t, i) => `${i + 1}. ${t === 'B' ? 'Benar' : t === 'S' ? 'Salah' : '-'}`)
      .join(' · ');
  }
  if (tipe === 'Menjodohkan') {
    const pairs = parseMatchingPairs(val);
    if (pairs.size === 0) return val;
    return Array.from(pairs.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([l, r]) => `${l}→${r}`)
      .join(' · ');
  }
  if (tipe === 'PGK') {
    return normalizePgkKey(val) || val;
  }
  return val;
}
