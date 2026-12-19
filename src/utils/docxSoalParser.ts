import mammoth from 'mammoth';
import { DEFAULT_MAPEL_LIST } from '../constants';
import {
  normalizeMapelCode,
  normalizePaketSoal,
  resolveStrictJenisTes,
  resolveStrictMapelCode,
  resolveStrictSemester,
} from '../services/gasApi';
import {
  AtomicSoalType,
  encodeBsStatements,
  encodeMatchingData,
  normalizeBsKey,
  normalizeMatchingKey,
  normalizePgkKey,
} from './soalTypes';
import { sanitizeWacanaHtml } from './wacanaFormat';

type DocxSection = 'PG' | 'PGK' | 'BS' | 'MENJODOHKAN' | 'ISIAN' | 'URAIAN';

export interface DocxParseMeta {
  mapel?: string;
  semester?: string;
  jenisTes?: string;
  paket?: string;
  durasiMenit?: number;
  agamaKepercayaan?: string;
}

export interface DocxParseOptions {
  defaultMapel?: string;
  defaultSemester?: string;
  defaultJenisTes?: string;
  defaultPaket?: string;
  agamaKepercayaan?: string;
  knownMapelList?: string[];
}

export interface DocxSoalReviewNote {
  nomor: number;
  idSoal?: string;
  reasons: string[];
}

export interface DocxParseOutput {
  records: Array<Record<string, unknown>>;
  meta: DocxParseMeta;
  formatDetected: 'template-blok' | 'naskah-guru' | 'tabel' | 'kosong';
  wacanaCount: number;
  kunciMappedCount: number;
  kunciTotalCount: number;
  reviewNotes: DocxSoalReviewNote[];
  warnings: string[];
}

interface MammothNodeLike {
  type?: string;
  alignment?: string | null;
  styleId?: string | null;
  styleName?: string | null;
  children?: MammothNodeLike[];
  [key: string]: unknown;
}

const SUPERSCRIPT_MAP: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
  '=': '⁼',
  '(': '⁽',
  ')': '⁾',
  n: 'ⁿ',
  i: 'ⁱ',
};

const SUBSCRIPT_MAP: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
  '+': '₊',
  '-': '₋',
  '=': '₌',
  '(': '₍',
  ')': '₎',
};

const IMAGE_REF_RE =
  /\b(?:perhatikan\s+(?:gambar|ilustrasi|diagram|grafik|bagan|denah|peta|logo|simbol|tanda|poster|infografis|foto|sketsa|jaring-?jaring|bangun|kartu|blok\s*kode|rangkaian|komik|strip)|gambar\s+(?:di\s+(?:atas|bawah|samping)|berikut)|ilustrasi\s+(?:di\s+(?:atas|bawah|samping)|berikut)|diagram\s+(?:di\s+(?:atas|bawah|samping)|berikut)|grafik\s+(?:di\s+(?:atas|bawah|samping)|berikut)|denah\s+(?:di\s+(?:atas|bawah|samping)|berikut)|bagan\s+(?:di\s+(?:atas|bawah|samping)|berikut)|peta\s+(?:di\s+(?:atas|bawah|samping)|berikut)|lihat\s+gambar|amati\s+(?:gambar|ilustrasi|diagram|grafik|denah|bagan|peta)|\[gambar\]|\(gambar\)|\[image\]|\(lihat\s+gambar\))/i;

const GENERIC_EXAM_INSTRUCTION_RE =
  /^(?:petunjuk(?:\s+(?:umum|pengerjaan|soal))?|berilah\s+tanda\s+(?:silang|x|lingkar)|pilihlah\s+(?:salah\s+)?satu\s+jawaban|jawablah\s+pertanyaan[- ]pertanyaan\s+(?:di\s+bawah\s+ini|berikut)|isilah\s+titik[- ]titik\s+(?:di\s+bawah\s+ini|berikut)|kerjakan\s+(?:soal[- ]soal|dengan\s+jujur|secara\s+mandiri))/i;

const FORMULA_SUSPECT_RE = /[√π∑∫∞≈≠≤≥±^]|(?:\d+\s*\/\s*\d+\s*[\+\-\×\÷\*]\s*\d+\s*\/\s*\d+)|\[(?:rumus|equation)\]/i;

const CODE_LINE_RE =
  /(?:^\s{2,}\S|\b(?:if|else|elif|for|while|print|printf|console\.log|function|def|return|var|let|const|repeat|forever|move|turn)\s*[\(\{:])|<\/?[a-z][a-z0-9]*\b[^>]*>/i;

const AGAMA_LIST = [
  'Hindu',
  'Islam',
  'Kristen',
  'Katolik',
  'Buddha',
  'Konghucu',
];

function isAgamaMapel(mapel?: string): boolean {
  if (!mapel) return false;
  return /agama|pai\b|pak\b|pah\b|pab\b|budi\s*pekerti/i.test(mapel);
}

function detectAgamaFromText(text?: string): string {
  if (!text) return '';
  for (const ag of AGAMA_LIST) {
    if (new RegExp(`\\b${ag}\\b`, 'i').test(text)) {
      return ag;
    }
  }
  return '';
}

function transformParagraphAlignment(element: MammothNodeLike): MammothNodeLike {
  if (!element || typeof element !== 'object') return element;
  const nextChildren = Array.isArray(element.children)
    ? element.children.map(transformParagraphAlignment)
    : element.children;

  if (element.type === 'paragraph') {
    const isHeading =
      typeof element.styleId === 'string' && /^heading/i.test(element.styleId);
    if (!isHeading && element.alignment === 'center') {
      return {
        ...element,
        styleId: 'WacanaAlignCenter',
        styleName: 'WacanaAlignCenter',
        children: nextChildren,
      };
    }
    if (!isHeading && element.alignment === 'right') {
      return {
        ...element,
        styleId: 'WacanaAlignRight',
        styleName: 'WacanaAlignRight',
        children: nextChildren,
      };
    }
  }

  return nextChildren !== element.children ? { ...element, children: nextChildren } : element;
}

function toSuperscriptOrCaret(text: string): string {
  const cleaned = text.trim();
  if (!cleaned) return '';
  const allMapped = cleaned.split('').every((ch) => Boolean(SUPERSCRIPT_MAP[ch]));
  if (allMapped) {
    return cleaned
      .split('')
      .map((ch) => SUPERSCRIPT_MAP[ch])
      .join('');
  }
  return `^${cleaned}`;
}

function toSubscriptOrUnderscore(text: string): string {
  const cleaned = text.trim();
  if (!cleaned) return '';
  const allMapped = cleaned.split('').every((ch) => Boolean(SUBSCRIPT_MAP[ch]));
  if (allMapped) {
    return cleaned
      .split('')
      .map((ch) => SUBSCRIPT_MAP[ch])
      .join('');
  }
  return `_${cleaned}`;
}

function serializeNodeTextWithMath(node: Node, preserveTabs = true): string {
  if (node.nodeType === Node.TEXT_NODE) {
    const raw = node.textContent || '';
    return raw.replace(/\u00a0/g, ' ');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return '';

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  if (tag === 'br') return '\n';
  if (tag === 'script' || tag === 'style') return '';

  const inner = Array.from(el.childNodes)
    .map((c) => serializeNodeTextWithMath(c, preserveTabs))
    .join('');

  if (tag === 'sup') return toSuperscriptOrCaret(inner);
  if (tag === 'sub') return toSubscriptOrUnderscore(inner);
  if (tag === 'tab') return '\t';
  if (tag === 'p' || tag === 'div') return `${inner}\n`;
  return inner;
}

function extractRawText(el: Element): string {
  return serializeNodeTextWithMath(el, true)
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n+$/g, '');
}

function cleanText(raw: string): string {
  return raw.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

function cleanQuestionLine(raw: string): string {
  const normalized = raw.replace(/\u00a0/g, ' ').replace(/\r\n/g, '\n');
  if (CODE_LINE_RE.test(normalized)) {
    return normalized
      .split('\n')
      .map((line) => line.replace(/[ \t]+$/g, ''))
      .join('\n')
      .trimEnd();
  }
  return normalized
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((l, idx, arr) => l !== '' || (idx > 0 && idx < arr.length - 1))
    .join('\n')
    .trim();
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function normalizeMammothHtmlForWacana(el: HTMLElement): string {
  const clone = el.cloneNode(true) as HTMLElement;
  // Convert sup/sub inside wacana clone so sanitizeWacanaHtml preserves math exponents/subscripts
  clone.querySelectorAll('sup').forEach((sup) => {
    const txt = toSuperscriptOrCaret(sup.textContent || '');
    sup.replaceWith(document.createTextNode(txt));
  });
  clone.querySelectorAll('sub').forEach((sub) => {
    const txt = toSubscriptOrUnderscore(sub.textContent || '');
    sub.replaceWith(document.createTextNode(txt));
  });
  if (clone.classList.contains('wacana-align-center')) {
    clone.removeAttribute('class');
    clone.setAttribute('style', 'text-align:center');
  } else if (clone.classList.contains('wacana-align-right')) {
    clone.removeAttribute('class');
    clone.setAttribute('style', 'text-align:right');
  }
  const tag = clone.tagName.toLowerCase();
  if (tag === 'table') {
    return tableToWacanaHtml(clone);
  }
  if (tag === 'p' || /^h[1-6]$/.test(tag)) {
    const style = clone.getAttribute('style') || '';
    return `<div${style ? ` style="${style}"` : ''}>${clone.innerHTML}</div>`;
  }
  if (tag === 'ul' || tag === 'ol') {
    const items = Array.from(clone.querySelectorAll(':scope > li'));
    return items
      .map((li, idx) => {
        const prefix = tag === 'ol' ? `${idx + 1}. ` : '• ';
        return `<div>${prefix}${li.innerHTML}</div>`;
      })
      .join('');
  }
  return clone.outerHTML;
}

function tableToWacanaHtml(table: HTMLElement): string {
  const rows = Array.from(table.querySelectorAll('tr'));
  if (rows.length === 0) return '';
  const htmlLines: string[] = [];
  rows.forEach((tr, rIdx) => {
    const cells = Array.from(tr.querySelectorAll('th,td')).map((c) => {
      const text = extractRawText(c).replace(/\n+/g, ' ').replace(/[ \t]+/g, ' ').trim();
      return escapeHtml(text);
    });
    if (cells.every((c) => c === '')) return;
    const isHeaderRow = rIdx === 0 || tr.querySelectorAll('th').length > 0;
    const rowStr = cells.filter((c) => c !== '' || cells.length <= 4).join(' | ');
    if (isHeaderRow && cells.length > 1) {
      htmlLines.push(`<div><strong>${rowStr}</strong></div>`);
    } else {
      htmlLines.push(`<div>${rowStr}</div>`);
    }
  });
  return htmlLines.join('');
}

function tableToPlainTextLines(table: HTMLElement): string {
  const rows = Array.from(table.querySelectorAll('tr'));
  const lines: string[] = [];
  rows.forEach((tr) => {
    const cells = Array.from(tr.querySelectorAll('th,td')).map((c) =>
      extractRawText(c).replace(/\n+/g, ' ').replace(/[ \t]+/g, ' ').trim()
    );
    if (cells.every((c) => c === '')) return;
    lines.push(cells.join(' | '));
  });
  return lines.join('\n');
}

function extractInlineOrFirstImgSrc(el: Element): string {
  const img = el.querySelector('img');
  return img?.getAttribute('src')?.trim() || '';
}

function normalizeMetaValue(raw: string): string {
  return raw.replace(/^[:=\s-]+/, '').trim();
}

function parseKelasSemesterValue(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  // E.g. "V / I (Ganjil)", "5 / 2", "V / Genap", "V / Semester II", "Semester 1"
  const afterSlash = trimmed.includes('/') ? trimmed.split('/').slice(1).join('/').trim() : trimmed;
  const candidates = [afterSlash, trimmed];
  for (const cand of candidates) {
    const strict = resolveStrictSemester(cand.replace(/[()]/g, ' '));
    if (strict) return strict;
    if (/\b(?:ganjil|gasal)\b/i.test(cand) || /\b(?:semester|sem)\s*(?:1|i)\b/i.test(cand)) {
      return 'Semester 1';
    }
    if (/\bgenap\b/i.test(cand) || /\b(?:semester|sem)\s*(?:2|ii)\b/i.test(cand)) {
      return 'Semester 2';
    }
    if (/^\s*(?:I|1)\b/.test(cand) && !/^II\b/i.test(cand)) {
      return 'Semester 1';
    }
    if (/^\s*(?:II|2)\b/i.test(cand)) {
      return 'Semester 2';
    }
  }
  return undefined;
}

function extractIdentitasFromLine(
  text: string,
  meta: DocxParseMeta,
  knownMapelList: string[]
): boolean {
  let matchedAny = false;
  const segments = text.includes('|') ? text.split('|') : [text];

  for (const seg of segments) {
    const s = seg.trim();
    if (!s) continue;

    let m = s.match(/^(?:mata\s*pelajaran|mapel|muatan(?:\s*pelajaran)?)\s*[:=]\s*(.+)$/i);
    if (m?.[1]) {
      const val = normalizeMetaValue(m[1]);
      if (val) {
        const strict = resolveStrictMapelCode(val, knownMapelList);
        meta.mapel = strict || val;
        const agamaFromMapel = detectAgamaFromText(val);
        if (isAgamaMapel(val) && agamaFromMapel && !meta.agamaKepercayaan) {
          meta.agamaKepercayaan = agamaFromMapel;
        }
        matchedAny = true;
      }
      continue;
    }

    m = s.match(/^(?:agama(?:\s*\/\s*kepercayaan)?|kepercayaan)\s*[:=]\s*(.+)$/i);
    if (m?.[1]) {
      const val = normalizeMetaValue(m[1]);
      if (val) {
        meta.agamaKepercayaan = detectAgamaFromText(val) || val;
        matchedAny = true;
      }
      continue;
    }

    m = s.match(/^(?:kelas\s*\/\s*semester|kelas\s*,\s*semester)\s*[:=]\s*(.+)$/i);
    if (m?.[1]) {
      const sem = parseKelasSemesterValue(normalizeMetaValue(m[1]));
      if (sem) {
        meta.semester = sem;
        matchedAny = true;
      }
      continue;
    }

    m = s.match(/^(?:semester|sem)\s*[:=]\s*(.+)$/i);
    if (m?.[1]) {
      const rawSem = normalizeMetaValue(m[1]);
      meta.semester = parseKelasSemesterValue(rawSem) || rawSem;
      matchedAny = true;
      continue;
    }

    m = s.match(
      /^(?:jenis\s*tes|jenis\s*evaluasi|kategori\s*tes|jenis\s*penilaian|penilaian|asesmen|jenis)\s*[:=]\s*(.+)$/i
    );
    if (m?.[1]) {
      const rawJenis = normalizeMetaValue(m[1]);
      meta.jenisTes = resolveStrictJenisTes(rawJenis) || rawJenis;
      matchedAny = true;
      continue;
    }

    m = s.match(/^(?:paket\s*soal|paket)\s*[:=]\s*(.+)$/i);
    if (m?.[1]) {
      meta.paket = normalizeMetaValue(m[1]);
      matchedAny = true;
      continue;
    }

    m = s.match(/^(?:alokasi\s*waktu|durasi(?:\s*pengerjaan)?|waktu(?:\s*pengerjaan)?)\s*[:=]\s*(\d+)/i);
    if (m?.[1]) {
      meta.durasiMenit = Math.max(0, Number(m[1]) || 0);
      matchedAny = true;
      continue;
    }
  }

  // Also detect standalone exam title lines like "SUMATIF AKHIR SEMESTER (SAS)" or "STS"
  if (!matchedAny && text.length <= 100 && !/[?]/.test(text)) {
    const titleJenis = resolveStrictJenisTes(text);
    if (
      titleJenis &&
      /\b(?:sumatif|ulangan\s+harian|penilaian\s+(?:tengah|akhir|harian)|asesmen\s+sumatif|uji\s+kompetensi)\b/i.test(
        text
      )
    ) {
      if (!meta.jenisTes) meta.jenisTes = titleJenis;
      if (!meta.semester) {
        if (/\b(?:ganjil|gasal|semester\s*(?:1|i)\b(?!i))/i.test(text)) meta.semester = 'Semester 1';
        else if (/\b(?:genap|semester\s*(?:2|ii)\b)/i.test(text)) meta.semester = 'Semester 2';
      }
      matchedAny = true;
    }
  }

  return matchedAny;
}

function parseSoalHeaderLine(text: string): {
  matched: boolean;
  idSoal?: string;
  tipeSoal?: string;
  bobot?: string;
  babTopik?: string;
  wacanaCode?: string;
  mapel?: string;
  semester?: string;
  jenisTes?: string;
  paket?: string;
  status?: string;
  agamaKepercayaan?: string;
} {
  const trimmed = text.trim();
  const isExplicitSoal =
    /^(?:\[?\s*SOAL\b|\bID[_\s]*SOAL\s*[:=])/i.test(trimmed) ||
    /^(?:SOAL\s+\d+|SOAL\s*[-_#]?\s*[A-Z0-9-]+)(?:\s*\||\s*:|\s*$)/i.test(trimmed);

  // Guard against normal teacher exam sentences like "Soal nomor 1 sampai 5..." or "Soal cerita:"
  if (
    /^soal\s+(?:nomor|no\.?|cerita|pilihan|isian|uraian|evaluasi|sumatif|ulangan|sas|sts|sat|uh|kelas|bahasa|matematika|ipas|pkn|seni|pjok|agama|kka)\b/i.test(
      trimmed
    ) &&
    !trimmed.includes('|')
  ) {
    return { matched: false };
  }

  if (!isExplicitSoal) {
    return { matched: false };
  }

  const out: ReturnType<typeof parseSoalHeaderLine> = { matched: true };
  const parts = trimmed.split('|').map((p) => p.trim()).filter(Boolean);

  parts.forEach((part, idx) => {
    if (idx === 0) {
      const idColon = part.match(/^id[_\s]*soal\s*[:=]\s*(.+)$/i);
      if (idColon?.[1]) {
        out.idSoal = idColon[1].trim();
        return;
      }
      const explicitCode = part.match(/^SOAL\s*[:=-]?\s*([A-Z0-9][A-Z0-9_-]{2,})$/i);
      if (explicitCode?.[1] && !/^\d+$/.test(explicitCode[1])) {
        out.idSoal = explicitCode[1].trim();
      }
      return;
    }

    const kv = part.match(/^([^:=]+)\s*[:=]\s*(.+)$/);
    if (!kv) return;
    const key = kv[1].trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    const val = kv[2].trim();
    if (!val) return;

    if (key === 'id' || key === 'idsoal' || key === 'kode') out.idSoal = val;
    else if (key === 'tipe' || key === 'tipesoal' || key === 'jenissoal') out.tipeSoal = val;
    else if (key === 'bobot' || key === 'skor' || key === 'poin') out.bobot = val;
    else if (key === 'bab' || key === 'topik' || key === 'babtopik') out.babTopik = val;
    else if (key === 'wacana' || key === 'kodewacana') out.wacanaCode = val.toUpperCase();
    else if (key === 'mapel' || key === 'matapelajaran') out.mapel = val;
    else if (key === 'semester' || key === 'sem') out.semester = val;
    else if (key === 'jenis' || key === 'jenistes') out.jenisTes = val;
    else if (key === 'paket' || key === 'paketsoal') out.paket = val;
    else if (key === 'status') out.status = val;
    else if (key === 'agama' || key === 'agamakepercayaan' || key === 'kepercayaan') {
      out.agamaKepercayaan = val;
    }
  });

  return out;
}

function detectWacanaHeaderCode(text: string): { code: string; inlineBody: string } | null {
  const trimmed = text.trim();
  let m = trimmed.match(/^(?:kode\s*wacana|wacana)?\s*[:=-]?\s*\[?(W-\d+)\]?(?:\s*[:|-]\s*([\s\S]*))?$/i);
  if (m?.[1]) {
    return { code: m[1].toUpperCase(), inlineBody: (m[2] || '').trim() };
  }
  m = trimmed.match(/^WACANA\s+(\d+)(?:\s*[:|-]\s*([\s\S]*))?$/i);
  if (m?.[1]) {
    const code = `W-${m[1].padStart(2, '0')}`;
    return { code, inlineBody: (m[2] || '').trim() };
  }
  return null;
}

/**
 * Splits a raw line (preserving tabs & multiple spaces) into PG/PGK options A–H.
 * Handles:
 * - single option: "a. Jakarta" or "e. Surabaya"
 * - 2-column / tab-separated: "a. Jakarta\t\tb. Bandung" or "a. 1/2    c. 3/4"
 * - all 4+ on one line: "a. 1   b. 2   c. 3   d. 4"
 * - inline monotonic options with single space: "a. Ya b. Tidak"
 */
function parseOptionsFromRawLine(
  rawLine: string
): Array<{ letter: string; text: string }> | null {
  const normalized = rawLine.replace(/\u00a0/g, ' ').replace(/\r?\n/g, ' ').trim();
  if (!normalized) return null;

  // Must start with an option marker: a. / A. / a) / (a) / (A) up to H
  if (!/^(?:\([A-Ha-h]\)|[A-Ha-h][.)])\s*\S/.test(normalized)) {
    return null;
  }

  // Guard against Indonesian/English abbreviations like "a.n.", "d.a.", "s.d.", "e.g."
  if (/^(?:a\.n\.|d\.a\.|s\.d\.|d\.l\.l\.|d\.s\.b\.|e\.g\.)/i.test(normalized)) {
    return null;
  }

  // Pass 1: split on tab or 2+ spaces right before an option marker
  const markerRe = /(?:\t+| {2,})(?=(?:\([A-Ha-h]\)|[A-Ha-h][.)])\s+)/g;
  const roughParts = normalized
    .split(markerRe)
    .map((p) => p.trim())
    .filter(Boolean);

  const parsed: Array<{ letter: string; text: string }> = [];
  for (const part of roughParts) {
    const m = part.match(/^(?:\(([A-Ha-h])\)|([A-Ha-h])[.)])\s+([\s\S]+)$/);
    if (!m) {
      // If a part after split doesn't start with option marker, append to previous option
      if (parsed.length > 0) {
        parsed[parsed.length - 1].text = `${parsed[parsed.length - 1].text} ${part}`.trim();
        continue;
      }
      return null;
    }
    const letter = (m[1] || m[2]).toUpperCase();
    const body = m[3].trim();
    parsed.push({ letter, text: body });
  }

  // Pass 2: if only 1 option found, check for single-space separated monotonic options
  // e.g. "a. Rp 10.000 b. Rp 20.000" or "a. 1/2 b. 1/3 c. 1/4 d. 1/5"
  if (parsed.length === 1) {
    const first = parsed[0];
    const order = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    const firstIdx = order.indexOf(first.letter);
    const body = first.text;
    const inlineMatches: Array<{ index: number; end: number; letter: string }> = [];
    const inlineRe = /(?<=\s)(?:\(([A-Ha-h])\)|([A-Ha-h])[.)])\s+/g;
    let mm: RegExpExecArray | null;
    let prevIdx = firstIdx;
    while ((mm = inlineRe.exec(body)) !== null) {
      const candidateLetter = (mm[1] || mm[2]).toUpperCase();
      const candIdx = order.indexOf(candidateLetter);
      const beforeChar = body.slice(Math.max(0, mm.index - 2), mm.index);
      const afterSlice = body.slice(mm.index, mm.index + 6);
      // Skip abbreviations like "s.d. ", "d.l.l."
      if (/s\.$/i.test(beforeChar) || /^[A-Ha-h]\.[A-Za-z]\./.test(afterSlice)) {
        continue;
      }
      if (candIdx > prevIdx) {
        inlineMatches.push({
          index: mm.index,
          end: mm.index + mm[0].length,
          letter: candidateLetter,
        });
        prevIdx = candIdx;
      }
    }
    if (inlineMatches.length > 0) {
      const rebuilt: Array<{ letter: string; text: string }> = [];
      let cursor = 0;
      let curLetter: string = first.letter;
      for (const hit of inlineMatches) {
        rebuilt.push({ letter: curLetter, text: body.slice(cursor, hit.index).trim() });
        curLetter = hit.letter;
        cursor = hit.end;
      }
      rebuilt.push({ letter: curLetter, text: body.slice(cursor).trim() });
      return rebuilt.filter((o) => o.text !== '');
    }
  }

  return parsed.length > 0 ? parsed : null;
}

function isOptionsTable(table: HTMLElement): boolean {
  if (isAnswerKeyTable(table)) return false;
  // Reject BS and Menjodohkan tables (e.g., right column starting with "A.", "B.", "C.")
  const firstRow = table.querySelector('tr');
  if (firstRow) {
    const headerTokens = Array.from(firstRow.querySelectorAll('th,td')).map((c) =>
      normalizeHeaderToken(c.textContent || '')
    );
    if (
      headerTokens.some(
        (h) =>
          h.includes('kolom kiri') ||
          h.includes('kolom kanan') ||
          h.includes('kolom a') ||
          h.includes('kolom b') ||
          h.includes('premis') ||
          h.includes('pernyataan') ||
          h.includes('pasangan')
      )
    ) {
      return false;
    }
  }
  const cells = Array.from(table.querySelectorAll('td,th'));
  if (cells.length < 2 || cells.length > 16) return false;
  let optionCells = 0;
  for (const cell of cells) {
    const t = cleanText(extractRawText(cell));
    if (!t) continue;
    if (/^(?:\([A-Ha-h]\)|[A-Ha-h][.)])\s*\S/.test(t)) {
      optionCells += 1;
    }
  }
  return optionCells >= 2;
}

function extractOptionsFromTable(table: HTMLElement): {
  options: Array<{ letter: string; text: string }>;
  imgSrc: string;
} {
  const options: Array<{ letter: string; text: string }> = [];
  let imgSrc = '';
  const cells = Array.from(table.querySelectorAll('td,th'));
  for (const cell of cells) {
    if (!imgSrc) {
      const s = extractInlineOrFirstImgSrc(cell);
      if (s) imgSrc = s;
    }
    const raw = extractRawText(cell);
    const parsed = parseOptionsFromRawLine(raw);
    if (parsed) {
      options.push(...parsed);
    }
  }
  return { options, imgSrc };
}

function assignOptionLetter(
  target: { opsiA?: string; opsiB?: string; opsiC?: string; opsiD?: string; extraOptions?: Record<string, string> },
  letter: string,
  text: string
) {
  const up = letter.toUpperCase();
  if (up === 'A') target.opsiA = text;
  else if (up === 'B') target.opsiB = text;
  else if (up === 'C') target.opsiC = text;
  else if (up === 'D') target.opsiD = text;
  else if (up === 'E' || up === 'F' || up === 'G' || up === 'H') {
    if (!target.extraOptions) target.extraOptions = {};
    target.extraOptions[up] = text;
  }
}

function getOrderedPgkOptions(
  target: { opsiA?: string; opsiB?: string; opsiC?: string; opsiD?: string; extraOptions?: Record<string, string> }
): string[] {
  const out: string[] = [];
  (['A', 'B', 'C', 'D'] as const).forEach((lt) => {
    const val = target[`opsi${lt}` as 'opsiA' | 'opsiB' | 'opsiC' | 'opsiD'];
    if (val) out.push(val);
  });
  (['E', 'F', 'G', 'H'] as const).forEach((lt) => {
    const val = target.extraOptions?.[lt];
    if (val) out.push(val);
  });
  return out;
}

function extractBsStatementsFromTable(table: HTMLElement): string[] | null {
  if (isAnswerKeyTable(table)) return null;
  const rows = Array.from(table.querySelectorAll('tr'));
  if (rows.length < 2) return null;
  const headerTokens = Array.from(rows[0].querySelectorAll('th,td')).map((c) =>
    normalizeHeaderToken(c.textContent || '')
  );
  const stmtIdx = headerTokens.findIndex(
    (h) => h.includes('pernyataan') || h.includes('kalimat') || h.includes('soal')
  );
  const hasBsCols = headerTokens.some(
    (h) =>
      h === 'b' ||
      h === 's' ||
      h === 'b s' ||
      h === 'b/s' ||
      h.includes('benar') ||
      h.includes('salah')
  );
  if (stmtIdx < 0 || !hasBsCols) return null;
  const statements: string[] = [];
  for (const tr of rows.slice(1)) {
    const cells = Array.from(tr.querySelectorAll('th,td'));
    const txt = cleanQuestionLine(extractRawText(cells[stmtIdx] || tr));
    if (txt) statements.push(txt);
  }
  return statements.length > 0 ? statements : null;
}

function extractMatchingPairsFromTable(
  table: HTMLElement,
  allowTwoColumnNoHeader = false
): { left: string[]; right: string[] } | null {
  if (isAnswerKeyTable(table)) return null;
  const rows = Array.from(table.querySelectorAll('tr'));
  if (rows.length < 2) return null;
  const headerTokens = Array.from(rows[0].querySelectorAll('th,td')).map((c) =>
    normalizeHeaderToken(c.textContent || '')
  );
  const leftIdx = headerTokens.findIndex(
    (h) =>
      h.includes('kiri') ||
      h.includes('premis') ||
      h.includes('pernyataan') ||
      h.includes('kolom a') ||
      h.includes('pertanyaan') ||
      h.includes('soal')
  );
  const rightIdx = headerTokens.findIndex(
    (h) =>
      h.includes('kanan') ||
      h.includes('pasangan') ||
      h.includes('jawaban') ||
      h.includes('kolom b') ||
      h.includes('pilihan') ||
      h.includes('respon')
  );

  let dataRows = rows.slice(1);
  let effLeft = leftIdx;
  let effRight = rightIdx;

  if (effLeft < 0 || effRight < 0 || effLeft === effRight) {
    // Allow headerless 2-column or 3-column [No | Left | Right] matching table ONLY inside Menjodohkan section
    if (!allowTwoColumnNoHeader) return null;
    const firstCells = Array.from(rows[0].querySelectorAll('th,td')).map((c) =>
      cleanText(c.textContent || '')
    );
    if (firstCells.length === 2) {
      effLeft = 0;
      effRight = 1;
      dataRows = rows;
    } else if (firstCells.length === 3 && /^\d{1,2}[.)]?$/.test(firstCells[0])) {
      effLeft = 1;
      effRight = 2;
      dataRows = rows;
    } else {
      return null;
    }
  }

  const left: string[] = [];
  const right: string[] = [];
  for (const tr of dataRows) {
    const cells = Array.from(tr.querySelectorAll('th,td'));
    if (effLeft >= cells.length && effRight >= cells.length) continue;
    const rawL = cells[effLeft] ? cleanText(extractRawText(cells[effLeft])) : '';
    const rawR = cells[effRight] ? cleanText(extractRawText(cells[effRight])) : '';
    const lTxt = rawL.replace(/^\d{1,2}\s*[.)]\s*/, '').trim();
    const rTxt = rawR.replace(/^[A-Za-z]\s*[.)]\s*/, '').trim();
    if (lTxt) left.push(lTxt);
    if (rTxt) right.push(rTxt);
  }
  return left.length > 0 && right.length > 0 ? { left, right } : null;
}

function sectionToLookupPrefix(tipe: AtomicSoalType): DocxSection {
  if (tipe === 'PGK') return 'PGK';
  if (tipe === 'BS') return 'BS';
  if (tipe === 'Menjodohkan') return 'MENJODOHKAN';
  if (tipe === 'Jawaban Singkat') return 'ISIAN';
  if (tipe === 'Uraian') return 'URAIAN';
  return 'PG';
}

function detectSectionHeading(text: string): DocxSection | null {
  const trimmed = cleanText(text);
  if (!trimmed || trimmed.length > 95 || trimmed.includes('?')) return null;
  if (
    /^\d+[.)]\s+/.test(trimmed) &&
    !/^\d+[.)]\s*(?:pilihan\s*ganda|pgk|benar\s*\/?\s*salah|menjodohkan|isian|jawaban\s*singkat|uraian|essay|esai)\b/i.test(
      trimmed
    )
  ) {
    return null;
  }
  // Ignore lines that are generic instructions mentioning "pilihan ganda"
  if (/^(?:berilah|pilihlah|jawablah|isilah|bacalah|perhatikan|cermati|amati)\b/i.test(trimmed)) {
    return null;
  }

  const prefix = /^(?:(?:bagian|romawi)\s+)?(?:[A-Z]|[IVX]+|\d+)?\s*[.):-]?\s*/i;
  // Check PGK BEFORE PG
  if (
    new RegExp(
      `${prefix.source}(?:pilihan\\s*ganda\\s*kompleks|pgk|pg\\s*kompleks|lebih\\s*dari\\s*satu\\s*jawaban)\\b`,
      'i'
    ).test(trimmed)
  ) {
    return 'PGK';
  }
  if (
    new RegExp(`${prefix.source}(?:benar\\s*[\\/\\-]?\\s*salah|b\\s*\\/\\s*s)\\b`, 'i').test(trimmed)
  ) {
    return 'BS';
  }
  if (new RegExp(`${prefix.source}(?:menjodohkan|pasangkan|jodohkan)\\b`, 'i').test(trimmed)) {
    return 'MENJODOHKAN';
  }
  if (new RegExp(`${prefix.source}pilihan\\s*ganda\\b`, 'i').test(trimmed)) {
    return 'PG';
  }
  if (
    new RegExp(
      `${prefix.source}(?:isian(?:\\s*singkat)?|jawaban\\s*singkat|melengkapi\\s*(?:kalimat|pernyataan)?)\\b`,
      'i'
    ).test(trimmed)
  ) {
    return 'ISIAN';
  }
  if (
    new RegExp(`${prefix.source}(?:uraian|essay|esai|soal\\s*uraian|jawaban\\s*panjang)\\b`, 'i').test(
      trimmed
    )
  ) {
    return 'URAIAN';
  }
  return null;
}

function isAnswerKeyHeading(text: string): boolean {
  const trimmed = cleanText(text);
  if (!trimmed || trimmed.length > 100 || trimmed.includes('?')) return false;
  return /^(?:[IVX\dA-Z]+[.)]\s*)?(?:kunci\s*jawaban|kunci\s*(?:dan|&)\s*pedoman\s*(?:skor|penskoran)|pedoman\s*penskoran|kunci\s*soal|kunci\s*evaluasi|kunci\s*pg)\b/i.test(
    trimmed
  );
}

function normalizeHeaderToken(raw: string): string {
  return cleanText(raw)
    .toLowerCase()
    .replace(/[.:()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isNoHeaderToken(token: string): boolean {
  return /^(?:no|nomor|nomer|no soal|nomor soal|nomer soal|nosoal|no butir|no urut)$/.test(token);
}

function isKeyHeaderToken(token: string): boolean {
  return (
    token === 'kunci' ||
    token === 'kunci jawaban' ||
    token === 'jawaban' ||
    token === 'jwb' ||
    token === 'kj' ||
    token === 'kunci jwb' ||
    token === 'kunci pg' ||
    token === 'kunci soal' ||
    token.includes('kunci') ||
    token.includes('pedoman skor') ||
    token.includes('pedoman penskoran') ||
    token.includes('pedoman jawaban')
  );
}

function isKeyOnlyMetaToken(token: string): boolean {
  return (
    !token ||
    isNoHeaderToken(token) ||
    isKeyHeaderToken(token) ||
    token === 'skor' ||
    token === 'bobot' ||
    token === 'poin' ||
    token === 'nilai' ||
    token === 'ket' ||
    token === 'keterangan' ||
    token === 'rubrik' ||
    token === 'pedoman' ||
    token === 'bagian' ||
    token === 'jenis' ||
    token === 'tipe'
  );
}

function isQuestionOrOptionHeaderToken(token: string): boolean {
  return (
    token.includes('pertanyaan') ||
    token.includes('teks soal') ||
    token.includes('butir soal') ||
    token.includes('opsi a') ||
    token.includes('opsi b') ||
    token.includes('opsi c') ||
    token.includes('opsi d') ||
    token.includes('pilihan a') ||
    token.includes('pilihan b') ||
    token.includes('pilihan c') ||
    token.includes('pilihan d') ||
    token.includes('wacana') ||
    token.includes('bacaan') ||
    token.includes('indikator') ||
    token.includes('kisi') ||
    token.includes('gambar')
  );
}

function isAnswerKeyTable(table: HTMLElement): boolean {
  const rows = Array.from(table.querySelectorAll('tr'));
  if (rows.length < 2) return false;

  // Check if any top header row explicitly defines question/option columns (legitimate question table with a Kunci column)
  for (let r = 0; r < Math.min(3, rows.length); r++) {
    const tokens = Array.from(rows[r].querySelectorAll('th,td')).map((c) =>
      normalizeHeaderToken(c.textContent || '')
    );
    if (tokens.some(isQuestionOrOptionHeaderToken)) {
      return false;
    }
  }

  // Check merged title row like "KUNCI JAWABAN"
  const firstRowNonEmpty = Array.from(rows[0].querySelectorAll('th,td'))
    .map((c) => cleanText(c.textContent || ''))
    .filter(Boolean);
  if (firstRowNonEmpty.length === 1 && isAnswerKeyHeading(firstRowNonEmpty[0])) {
    return true;
  }

  // Check header rows (up to row 4 in case of merged banners above headers)
  for (let r = 0; r < Math.min(5, rows.length); r++) {
    const tokens = Array.from(rows[r].querySelectorAll('th,td')).map((c) =>
      normalizeHeaderToken(c.textContent || '')
    );
    const hasNo = tokens.some(isNoHeaderToken);
    const hasKey = tokens.some(isKeyHeaderToken);
    if (hasNo && hasKey) return true;
  }

  // Heuristic for headerless multi-column answer key tables: e.g. [1 | A | 6 | B | 11 | C | ...]
  let validPairs = 0;
  let pgLetterPairs = 0;
  let totalNonEmptyPairs = 0;
  let hasLongQuestionText = false;
  for (const tr of rows) {
    const cells = Array.from(tr.querySelectorAll('th,td')).map((c) =>
      cleanText(c.textContent || '')
    );
    if (cells.every((c) => !c)) continue;
    if (cells.length < 2 || cells.length % 2 !== 0) {
      return false;
    }
    for (let i = 0; i < cells.length; i += 2) {
      const left = cells[i].replace(/[.)]/g, '').trim();
      const right = cells[i + 1].trim();
      if (!left && !right) continue;
      totalNonEmptyPairs += 1;
      if (right.includes('?') || right.length > 48) {
        hasLongQuestionText = true;
      }
      if (/^\d{1,3}$/.test(left)) {
        const num = Number(left);
        if (num >= 1 && num <= 200 && right.length > 0 && right.length <= 32) {
          validPairs += 1;
          if (/^\(?[A-Da-d]\)?\.?$/.test(right)) {
            pgLetterPairs += 1;
          }
        }
      }
    }
  }
  if (
    !hasLongQuestionText &&
    totalNonEmptyPairs >= 2 &&
    validPairs / totalNonEmptyPairs >= 0.75 &&
    pgLetterPairs >= Math.max(2, Math.ceil(totalNonEmptyPairs * 0.6))
  ) {
    return true;
  }

  return false;
}

function isMetadataTable(table: HTMLElement): boolean {
  const rows = Array.from(table.querySelectorAll('tr'));
  if (rows.length < 1 || rows.length > 12) return false;
  let metaRows = 0;
  for (const tr of rows) {
    const cells = Array.from(tr.querySelectorAll('th,td')).map((c) =>
      cleanText(c.textContent || '')
    );
    if (cells.length >= 2 && cells.length <= 4) {
      if (
        /^(?:mata\s*pelajaran|mapel|muatan|kelas\s*\/?\s*semester|semester|hari\s*\/?\s*tanggal|tanggal|alokasi\s*waktu|waktu|durasi|nama(?:\s*siswa)?|no\.?\s*absen|nomor\s*absen|jenis\s*tes|penilaian|asesmen|paket(?:\s*soal)?|agama|tahun\s*(?:pelajaran|ajaran)|kurikulum|satuan\s*pendidikan|sekolah)\b/i.test(
          cells[0]
        )
      ) {
        metaRows += 1;
      }
    }
  }
  return metaRows >= 1 && (metaRows >= Math.ceil(rows.length / 2) || rows.length <= 4);
}

function isInstructionGuideTable(table: HTMLElement): boolean {
  const firstRowText = cleanText(
    Array.from(table.querySelectorAll('tr')[0]?.querySelectorAll('th,td') || [])
      .map((c) => c.textContent || '')
      .join(' ')
  );
  return /^(?:petunjuk\s+(?:singkat|penggunaan|penulisan|master)|panduan\s+(?:penulisan|impor)|catatan\s+guru)\b/i.test(
    firstRowText
  );
}

function extractInlineMarkers(rawText: string): {
  tipeRaw?: string;
  bobot?: number;
  cleanedText: string;
} {
  let tipeRaw: string | undefined;
  let bobot: number | undefined;
  let cleaned = rawText;

  // Match [TIPE: PGK] or [TIPE SOAL: Benar/Salah]
  cleaned = cleaned.replace(/\[\s*tipe(?:\s*soal)?\s*[:=]\s*([^\]]+?)\s*\]/gi, (_m, val: string) => {
    const v = val.trim();
    if (v && !tipeRaw) tipeRaw = v;
    return ' ';
  });

  // Match [BOBOT: 2] or [SKOR: 3] or [POIN: 4]
  cleaned = cleaned.replace(
    /\[\s*(?:bobot|skor|poin)\s*[:=]\s*(\d+(?:\.\d+)?)\s*\]/gi,
    (_m, numStr: string) => {
      const n = Number(numStr);
      if (Number.isFinite(n) && n > 0 && bobot === undefined) bobot = n;
      return ' ';
    }
  );

  // Normalize horizontal spaces created by tag removal without collapsing newlines
  cleaned = cleaned
    .split('\n')
    .map((line) => line.replace(/[ \t]{2,}/g, ' ').trim())
    .join('\n')
    .trim();

  return { tipeRaw, bobot, cleanedText: cleaned };
}

function tipeTokenToDocxSection(raw?: string): DocxSection | null {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return null;
  if (s === 'pgk' || s.includes('kompleks') || s.includes('lebih dari satu')) return 'PGK';
  if (
    s === 'bs' ||
    s === 'b/s' ||
    s.includes('benar/salah') ||
    s.includes('benar / salah') ||
    s.includes('benar salah')
  ) {
    return 'BS';
  }
  if (s.includes('menjodohkan') || s.includes('jodoh') || s.includes('pasangkan')) {
    return 'MENJODOHKAN';
  }
  if (s.includes('isian') || s.includes('singkat')) return 'ISIAN';
  if (s.includes('uraian') || s.includes('essay') || s.includes('esai')) return 'URAIAN';
  if (s === 'pg' || s.includes('pilihan ganda') || s.includes('pilihan')) return 'PG';
  return null;
}

function isLegacyQuestionTable(table: HTMLElement): boolean {
  const rows = Array.from(table.querySelectorAll('tr'));
  if (rows.length < 2) return false;
  // Never treat an answer key table as a question table
  if (isAnswerKeyTable(table)) return false;

  const headerTokens = Array.from(rows[0].querySelectorAll('th,td')).map((c) =>
    normalizeHeaderToken(c.textContent || '')
  );
  const nonEmptyHeaders = headerTokens.filter(Boolean);
  if (nonEmptyHeaders.length === 0) return false;

  // Reject tables whose columns are exclusively key/number/score columns
  if (nonEmptyHeaders.every(isKeyOnlyMetaToken)) return false;

  const hasExplicitPertanyaan = headerTokens.some(
    (h) => h.includes('pertanyaan') || h.includes('teks soal') || h.includes('butir soal')
  );
  const soalColIdx = headerTokens.findIndex((h) => h === 'soal');
  if (hasExplicitPertanyaan) return true;

  if (soalColIdx >= 0) {
    // Verify data rows in the "Soal" column contain real question text (not just numbers or single letters)
    let meaningfulRows = 0;
    for (const tr of rows.slice(1)) {
      const cells = Array.from(tr.querySelectorAll('th,td'));
      const val = cleanText(cells[soalColIdx]?.textContent || '');
      if (val && !/^\d{1,3}[.)]?$/.test(val) && !/^[A-Da-d][.)]?$/.test(val) && val.length >= 6) {
        meaningfulRows += 1;
      }
    }
    return meaningfulRows > 0;
  }

  return false;
}

function expandNumbersExpression(expr: string): number[] {
  const result = new Set<number>();
  const normalized = expr
    .replace(/[–—−]/g, '-')
    .replace(/\b(?:s\.?\s*d\.?|s\/d|sampai(?:\s+dengan)?|hingga)\b/gi, '-')
    .replace(/\b(?:dan|&)\b/gi, ',');

  // Extract ranges like "1-5" or "1 - 5"
  const rangeRe = /(\d{1,3})\s*-\s*(\d{1,3})/g;
  let m: RegExpExecArray | null;
  const remaining = normalized.replace(rangeRe, (_all, aStr: string, bStr: string) => {
    const a = Number(aStr);
    const b = Number(bStr);
    if (a >= 1 && b >= a && b - a <= 60) {
      for (let i = a; i <= b; i++) result.add(i);
    }
    return ',';
  });

  // Extract standalone numbers
  const numRe = /\b(\d{1,3})\b/g;
  while ((m = numRe.exec(remaining)) !== null) {
    const n = Number(m[1]);
    if (n >= 1 && n <= 200) result.add(n);
  }

  return Array.from(result).sort((a, b) => a - b);
}

/**
 * Detects context/reading/table instruction lines targeting a single question or range,
 * e.g.:
 * - "Bacalah teks berikut untuk menjawab soal nomor 1–5!"
 * - "Perhatikan tabel berikut untuk soal no. 6 dan 7:"
 * - "Cermati kutipan berikut untuk nomor 12!"
 * - "Bacalah paragraf di bawah ini!" (returns empty array [] => attach to next question)
 */
function parseContextInstructionTargets(text: string): number[] | null {
  const trimmed = cleanText(text);
  if (!trimmed || trimmed.length > 260) return null;
  // Don't match actual numbered question items starting with "1. "
  if (/^\d{1,3}\s*[.)]\s+/.test(trimmed)) return null;

  // Pattern 1: explicit range/number reference after "nomor" / "no." / "soal"
  const hasExplicitRef =
    /(?:untuk\s+(?:menjawab\s+)?(?:soal\s+)?|menjawab\s+(?:soal\s+)?|berlaku\s+untuk\s+(?:soal\s+)?|soal\s+)(?:nomor|no\.?)\s*\d+/i.test(
      trimmed
    ) ||
    /(?:bacalah|perhatikan|cermati|simaklah|amatilah|baca|lihat|teks|bacaan|tabel|kutipan|pantun|puisi|dialog|percakapan|paragraf|cerita|data|jadwal|diagram|kode|skrip)[\s\S]*?(?:nomor|no\.?)\s*(\d+(?:\s*(?:[-–—−]|s\.?\s*d\.?|s\/d|sampai(?:\s+dengan)?|hingga|dan|&|,)\s*\d+)*)/i.test(
      trimmed
    );

  if (hasExplicitRef) {
    const tailMatch = trimmed.match(
      /(?:nomor|no\.?)\s*(\d+(?:\s*(?:[-–—−]|s\.?\s*d\.?|s\/d|sampai(?:\s+dengan)?|hingga|dan|&|,)\s*\d+)*)/i
    );
    if (tailMatch?.[1]) {
      const nums = expandNumbersExpression(tailMatch[1]);
      if (nums.length > 0) return nums;
    }
  }

  // Pattern 2: generic reading/context intro without explicit numbers
  if (
    /^(?:bacalah|cermati|simaklah|perhatikan|amatilah)\s+(?:teks|bacaan|kutipan|paragraf|cerita|dongeng|fabel|puisi|pantun|syair|dialog|percakapan|tabel|jadwal|data|pengumuman|surat|iklan|poster|infografis|potongan\s+kode|kode\s+berikut|skrip|kasus|wacana)\b/i.test(
      trimmed
    ) &&
    !trimmed.includes('?') &&
    /(?:berikut|di\s+bawah\s+ini|ini)\s*[:!.]?$/i.test(trimmed)
  ) {
    return [];
  }

  // Pattern 3: explicit title like "Teks Bacaan (No. 1-5)" or "Bacaan untuk nomor 3-4"
  const titleMatch = trimmed.match(
    /^(?:teks\s*bacaan|bacaan|wacana|kutipan|stimulus)\b[\s\S]*?(?:nomor|no\.?)\s*(\d+(?:\s*(?:[-–—−]|s\.?\s*d\.?|s\/d|sampai(?:\s+dengan)?|hingga|dan|&|,)\s*\d+)*)/i
  );
  if (titleMatch?.[1]) {
    const nums = expandNumbersExpression(titleMatch[1]);
    if (nums.length > 0) return nums;
  }

  return null;
}

interface ParsedAnswerKeyMap {
  bySectionAndNo: Map<string, { kunci: string; bobot?: number }>;
  byNo: Map<number, { kunci: string; bobot?: number }>;
  totalFound: number;
}

function parseAnswerKeyNodes(nodes: HTMLElement[]): ParsedAnswerKeyMap {
  const bySectionAndNo = new Map<string, { kunci: string; bobot?: number }>();
  const byNo = new Map<number, { kunci: string; bobot?: number }>();
  let totalFound = 0;

  let currentSection: 'ALL' | DocxSection = 'ALL';
  let lastKeyNo: number | null = null;
  let lastKeySection: 'ALL' | DocxSection = 'ALL';

  const saveKey = (
    sec: 'ALL' | DocxSection,
    no: number,
    rawKunci: string,
    bobot?: number
  ) => {
    const cleaned = rawKunci.trim();
    if (!Number.isFinite(no) || no < 1 || !cleaned) return;
    // Detect inline bobot like "A (bobot 1)" or "(skor 3)"
    let finalKunci = cleaned;
    let finalBobot = bobot;
    const skorMatch = cleaned.match(/\((?:skor|bobot|poin)(?:\s*maks)?\s*[:=]?\s*(\d+(?:\.\d+)?)\)\s*$/i);
    if (skorMatch && finalBobot === undefined) {
      finalBobot = Number(skorMatch[1]);
      if (/^[A-Da-d]\s*\(/.test(cleaned)) {
        finalKunci = cleaned.replace(skorMatch[0], '').trim();
      }
    }

    const entry = { kunci: finalKunci, ...(finalBobot && finalBobot > 0 ? { bobot: finalBobot } : {}) };
    if (sec !== 'ALL') {
      bySectionAndNo.set(`${sec}:${no}`, entry);
    }
    if (!byNo.has(no) || sec === 'PG' || sec === 'ALL') {
      byNo.set(no, entry);
    }
    totalFound += 1;
    lastKeyNo = no;
    lastKeySection = sec;
  };

  for (const node of nodes) {
    const tag = node.tagName.toLowerCase();

    if (tag === 'table') {
      const rows = Array.from(node.querySelectorAll('tr'));
      let columnPairs: Array<{
        noIdx: number;
        keyIdx: number;
        bobotIdx?: number;
        tipeIdx?: number;
      }> = [];

      for (const tr of rows) {
        const cellEls = Array.from(tr.querySelectorAll('th,td'));
        const cells = cellEls.map((c) => extractRawText(c).replace(/\n+/g, ' ').trim());
        if (cells.every((c) => c === '')) continue;

        // Check if merged row is a section heading inside key table
        const nonEmpty = cells.filter(Boolean);
        if (nonEmpty.length === 1) {
          const sec = detectSectionHeading(nonEmpty[0]);
          if (sec) {
            currentSection = sec;
            columnPairs = [];
            continue;
          }
        }

        // Check if this row is a header row defining multi-column pairs (No | [Tipe] | Kunci | [Bobot] | ...)
        const lowerCells = cells.map((c) => normalizeHeaderToken(c));
        const detectedPairs: Array<{
          noIdx: number;
          keyIdx: number;
          bobotIdx?: number;
          tipeIdx?: number;
        }> = [];
        for (let i = 0; i < lowerCells.length; i++) {
          const h = lowerCells[i];
          if (isNoHeaderToken(h)) {
            let tipeIdx: number | undefined;
            // Look ahead for matching optional Tipe & Kunci column
            for (let j = i + 1; j < Math.min(lowerCells.length, i + 4); j++) {
              const hj = lowerCells[j];
              if (isNoHeaderToken(hj)) break;
              if (hj === 'tipe' || hj === 'tipe soal' || hj === 'jenis' || hj === 'jenis soal') {
                tipeIdx = j;
                continue;
              }
              if (isKeyHeaderToken(hj)) {
                let bobotIdx: number | undefined;
                if (
                  j + 1 < lowerCells.length &&
                  (lowerCells[j + 1].includes('bobot') ||
                    lowerCells[j + 1].includes('skor') ||
                    lowerCells[j + 1].includes('poin'))
                ) {
                  bobotIdx = j + 1;
                }
                detectedPairs.push({ noIdx: i, keyIdx: j, bobotIdx, tipeIdx });
                break;
              }
            }
          }
        }

        if (detectedPairs.length > 0) {
          columnPairs = detectedPairs;
          continue;
        }

        // Skip merged title banner row like "KUNCI JAWABAN"
        if (nonEmpty.length === 1 && isAnswerKeyHeading(nonEmpty[0])) {
          continue;
        }

        // Parse data row using detected header pairs
        if (columnPairs.length > 0) {
          for (const pair of columnPairs) {
            const noStr = (cells[pair.noIdx] || '').replace(/[.)]/g, '').trim();
            const keyStr = (cells[pair.keyIdx] || '').trim();
            const bobotStr =
              pair.bobotIdx !== undefined ? (cells[pair.bobotIdx] || '').trim() : '';
            const rowTipeStr =
              pair.tipeIdx !== undefined ? (cells[pair.tipeIdx] || '').trim() : '';
            const rowSection = tipeTokenToDocxSection(rowTipeStr) || currentSection;
            if (/^\d{1,3}$/.test(noStr) && keyStr) {
              const b = /^\d+(?:\.\d+)?$/.test(bobotStr) ? Number(bobotStr) : undefined;
              saveKey(rowSection, Number(noStr), keyStr, b);
            }
          }
          continue;
        }

        // Fallback A: table without header row containing alternating [No, Kunci, No, Kunci, ...]
        let pairedAny = false;
        if (cells.length >= 2 && cells.length % 2 === 0) {
          const allPairsValid = Array.from({ length: cells.length / 2 }).every((_, pIdx) => {
            const n = cells[pIdx * 2].replace(/[.)]/g, '').trim();
            return n === '' || /^\d{1,3}$/.test(n);
          });
          if (allPairsValid) {
            for (let i = 0; i < cells.length; i += 2) {
              const noStr = cells[i].replace(/[.)]/g, '').trim();
              const keyStr = cells[i + 1].trim();
              if (/^\d{1,3}$/.test(noStr) && keyStr) {
                saveKey(currentSection, Number(noStr), keyStr);
                pairedAny = true;
              }
            }
          }
        }
        if (pairedAny) continue;

        // Fallback B: each cell holds "1. A", "2. C", etc.
        for (const c of cells) {
          const m = c.match(/^(\d{1,3})\s*[.)]\s+([\s\S]+)$/);
          if (m) {
            saveKey(currentSection, Number(m[1]), m[2].trim());
          }
        }
      }
      continue;
    }

    if (tag === 'ol' || tag === 'ul') {
      const startAttr = Number(node.getAttribute('start') || 1);
      const lis = Array.from(node.querySelectorAll(':scope > li'));
      lis.forEach((li, idx) => {
        const t = extractRawText(li).trim();
        if (!t) return;
        const explicit = t.match(/^(\d{1,3})\s*[.)]\s+([\s\S]+)$/);
        if (explicit) {
          saveKey(currentSection, Number(explicit[1]), explicit[2]);
        } else if (tag === 'ol') {
          saveKey(currentSection, startAttr + idx, t);
        }
      });
      continue;
    }

    const rawText = extractRawText(node).trim();
    if (!rawText) continue;

    // Check section heading inside answer key area
    const sec = detectSectionHeading(rawText);
    if (sec) {
      currentSection = sec;
      lastKeyNo = null;
      continue;
    }
    if (isAnswerKeyHeading(rawText)) {
      continue;
    }

    // Handle multi-column answer keys on one line: "1. A    6. C    11. B    16. D"
    const parts = rawText
      .split(/(?:\t+| {2,})(?=\d{1,3}\s*[.)]\s+)/g)
      .map((p) => p.trim())
      .filter(Boolean);

    let matchedKeyLine = false;
    for (const part of parts) {
      const m = part.match(/^(\d{1,3})\s*[.)]\s+([\s\S]+)$/);
      if (m) {
        saveKey(currentSection, Number(m[1]), m[2].trim());
        matchedKeyLine = true;
      }
    }

    // Append continuation line for multi-line Uraian rubric
    if (!matchedKeyLine && lastKeyNo !== null && currentSection === 'URAIAN') {
      const prevSec = bySectionAndNo.get(`${lastKeySection}:${lastKeyNo}`);
      if (prevSec) {
        prevSec.kunci = `${prevSec.kunci}\n${rawText}`;
      }
      const prevGlobal = byNo.get(lastKeyNo);
      if (prevGlobal) {
        prevGlobal.kunci = `${prevGlobal.kunci}\n${rawText}`;
      }
    }
  }

  return { bySectionAndNo, byNo, totalFound };
}

function buildGeneratedId(
  mapelCode: string,
  semester: string,
  jenisTes: string,
  paket: string,
  num: number
): string {
  const mPrefix = (mapelCode || 'SL').replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase() || 'SL';
  const semTag = semester.endsWith('2') ? 'S2' : 'S1';
  const pktTag = paket.replace(/^paket\s*/i, '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase() || '1';
  return `${mPrefix}-${semTag}-${jenisTes}-P${pktTag}-${String(num).padStart(2, '0')}`;
}

function formatJsonRecord(params: {
  idSoal?: string;
  mapel: string;
  semester: string;
  jenisTes: string;
  paket: string;
  babTopik?: string;
  tipeSoal: AtomicSoalType;
  bobot: number;
  indikator?: string;
  teksBacaan?: string;
  gambarUrl?: string;
  pertanyaan: string;
  opsiA?: string;
  opsiB?: string;
  opsiC?: string;
  opsiD?: string;
  extraOptions?: Record<string, string>;
  kunciJawaban: string;
  agamaKepercayaan?: string;
  status?: string;
}): Record<string, unknown> {
  const isChoiceObj = params.tipeSoal === 'PG' || params.tipeSoal === 'PGK';
  const isStructuredJsonObj = params.tipeSoal === 'BS' || params.tipeSoal === 'Menjodohkan';
  const opsiObj: Record<string, string> = {
    a: params.opsiA || '',
    b: params.opsiB || '',
    c: params.opsiC || '',
    d: params.opsiD || '',
  };
  if (params.tipeSoal === 'PGK' && params.extraOptions) {
    (['E', 'F', 'G', 'H'] as const).forEach((lt) => {
      const val = params.extraOptions?.[lt];
      if (val) opsiObj[lt.toLowerCase()] = val;
    });
  }
  const record: Record<string, unknown> = {
    ...(params.idSoal ? { idSoal: params.idSoal } : {}),
    mapel: params.mapel,
    semester: params.semester,
    jenisTes: params.jenisTes,
    paket: params.paket,
    babTopik: params.babTopik || '',
    tipeSoal: params.tipeSoal,
    bobot: params.bobot,
    indikator: params.indikator || '',
    teksBacaan: params.teksBacaan || '',
    gambarUrl: params.gambarUrl || '',
    pertanyaan: params.pertanyaan,
    ...(isChoiceObj
      ? { opsi: opsiObj }
      : isStructuredJsonObj
      ? {
          opsiA: params.opsiA || '',
          opsiB: params.opsiB || '',
          opsiC: params.opsiC || '',
          opsiD: params.opsiD || '',
        }
      : {}),
    kunciJawaban: params.kunciJawaban,
    ...(params.agamaKepercayaan ? { agamaKepercayaan: params.agamaKepercayaan } : {}),
    status: params.status || 'Aktif',
  };
  return record;
}

function resolveDocContext(
  meta: DocxParseMeta,
  options?: DocxParseOptions
): {
  mapel: string;
  semester: string;
  jenisTes: string;
  paket: string;
  agamaKepercayaan: string;
} {
  const knownList = options?.knownMapelList?.length ? options.knownMapelList : DEFAULT_MAPEL_LIST;
  const rawMapel = meta.mapel || options?.defaultMapel || '';
  const strictMapel = resolveStrictMapelCode(rawMapel, knownList);
  const mapel = strictMapel || (rawMapel ? normalizeMapelCode(rawMapel) : '');

  const rawSem = meta.semester || options?.defaultSemester || 'Semester 1';
  const semester = resolveStrictSemester(rawSem) || rawSem;

  const rawJenis = meta.jenisTes || options?.defaultJenisTes || 'UH';
  const jenisTes = resolveStrictJenisTes(rawJenis) || rawJenis;

  const paket = normalizePaketSoal(meta.paket || options?.defaultPaket || 'Paket 1');

  const agamaKepercayaan =
    (isAgamaMapel(mapel) || meta.agamaKepercayaan || options?.agamaKepercayaan)
      ? options?.agamaKepercayaan || meta.agamaKepercayaan || detectAgamaFromText(mapel)
      : '';

  return { mapel, semester, jenisTes, paket, agamaKepercayaan };
}

function getRecordPertanyaanText(rec: Record<string, unknown>): string {
  for (const [k, v] of Object.entries(rec)) {
    const norm = normalizeHeaderToken(k);
    if (norm.includes('pertanyaan') || norm.includes('teks soal') || norm.includes('butir soal') || norm === 'soal') {
      const s = String(v ?? '').trim();
      if (s) return s;
    }
  }
  return '';
}

function getRecordNomorValue(rec: Record<string, unknown>): number | null {
  for (const [k, v] of Object.entries(rec)) {
    const norm = normalizeHeaderToken(k);
    if (isNoHeaderToken(norm)) {
      const cleaned = String(v ?? '').replace(/[.)]/g, '').trim();
      if (/^\d{1,3}$/.test(cleaned)) return Number(cleaned);
    }
  }
  return null;
}

function extractMetadataFromTables(
  tables: HTMLElement[],
  knownMapelList: string[]
): DocxParseMeta {
  const meta: DocxParseMeta = {};
  for (const table of tables) {
    const rows = Array.from(table.querySelectorAll('tr'));
    if (rows.length < 1 || !isMetadataTable(table)) continue;
    rows.forEach((tr) => {
      const cells = Array.from(tr.querySelectorAll('th,td')).map((c) =>
        cleanText(c.textContent || '')
      );
      const hasInlineKv = cells.some((c) => /^[^:=]{2,40}[:=]\s*\S/.test(c));
      if (hasInlineKv) {
        cells.forEach((cell) => {
          if (cell) extractIdentitasFromLine(cell, meta, knownMapelList);
        });
      } else if (cells.length >= 2) {
        // Support pairs: [Label1, Val1, Label2, Val2]
        for (let i = 0; i + 1 < cells.length; i += 2) {
          if (cells[i] && cells[i + 1]) {
            extractIdentitasFromLine(`${cells[i]}: ${cells[i + 1]}`, meta, knownMapelList);
          }
        }
      }
    });
  }
  return meta;
}

function parseLegacyTableRecordsFromTables(
  tables: HTMLElement[]
): Array<Record<string, unknown>> {
  const records: Array<Record<string, unknown>> = [];

  for (const table of tables) {
    const rows = Array.from(table.querySelectorAll('tr'));
    if (rows.length < 2) continue;
    if (isMetadataTable(table)) continue;
    if (!isLegacyQuestionTable(table)) continue;

    const firstRowCells = Array.from(rows[0].querySelectorAll('th,td')).map((c) =>
      cleanText(c.textContent || '')
    );

    rows.slice(1).forEach((tr) => {
      const cells = Array.from(tr.querySelectorAll('th,td'));
      if (cells.every((c) => cleanText(c.textContent || '') === '')) return;
      const rec: Record<string, unknown> = {};
      firstRowCells.forEach((hdr, idx) => {
        const cellEl = cells[idx];
        if (!hdr || !cellEl) return;
        const norm = hdr.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (norm.includes('wacana') || norm.includes('bacaan')) {
          const htmlParts = Array.from(cellEl.children).length
            ? Array.from(cellEl.children)
                .map((ch) => normalizeMammothHtmlForWacana(ch as HTMLElement))
                .join('')
            : cellEl.innerHTML;
          rec[hdr] = sanitizeWacanaHtml(htmlParts);
        } else if (norm.includes('gambar')) {
          rec[hdr] = extractInlineOrFirstImgSrc(cellEl) || cleanText(cellEl.textContent || '');
        } else {
          rec[hdr] = cleanQuestionLine(extractRawText(cellEl));
        }
      });
      // Never emit empty or key-only rows as question items
      if (getRecordPertanyaanText(rec)) {
        records.push(rec);
      }
    });
  }

  return records;
}

function normalizeTipeSoalValue(
  rawTipe: string | undefined,
  hasOptions: boolean,
  sectionFallback: DocxSection | 'AUTO',
  questionText?: string,
  rawKunci?: string
): AtomicSoalType {
  if (rawTipe) {
    const s = rawTipe.toLowerCase();
    if (s === 'pgk' || s.includes('kompleks') || s.includes('lebih dari satu')) return 'PGK';
    if (
      s === 'bs' ||
      s === 'b/s' ||
      s.includes('benar/salah') ||
      s.includes('benar / salah') ||
      s.includes('benar salah') ||
      s.includes('true/false')
    ) {
      return 'BS';
    }
    if (s.includes('menjodohkan') || s.includes('jodoh') || s.includes('pasangkan')) {
      return 'Menjodohkan';
    }
    if (s.includes('pg') || s.includes('pilihan')) return 'PG';
    if (s.includes('isian') || s.includes('singkat')) return 'Jawaban Singkat';
    if (s.includes('uraian') || s.includes('essay') || s.includes('esai')) return 'Uraian';
  }

  const qLower = String(questionText || '').toLowerCase();
  const kTrim = String(rawKunci || '').trim();
  const isMultiLetterKey =
    /^[A-H]\s*(?:,|;|\/|\bdan\b)\s*[A-H](?:\s*(?:,|;|\/|\bdan\b)\s*[A-H])*$/i.test(kTrim);

  if (sectionFallback === 'PGK') return 'PGK';
  if (sectionFallback === 'BS') return 'BS';
  if (sectionFallback === 'MENJODOHKAN') return 'Menjodohkan';
  if (sectionFallback === 'ISIAN') return 'Jawaban Singkat';
  if (sectionFallback === 'URAIAN') return 'Uraian';

  if (
    hasOptions &&
    (isMultiLetterKey ||
      /\b(?:lebih\s+dari\s+satu\s+jawaban|pilih\s+lebih\s+dari\s+satu|jawaban\s+lebih\s+dari\s+satu|pilihan\s+ganda\s+kompleks|pg\s+kompleks|\(pgk\)|\[pgk\])\b/i.test(
        qLower
      ))
  ) {
    return 'PGK';
  }
  if (
    !hasOptions &&
    /\b(?:benar\s*\/\s*salah|benar\s+atau\s+salah|\(b\/s\)|\[b\/s\]|\[bs\])\b/i.test(qLower)
  ) {
    return 'BS';
  }
  if (
    !hasOptions &&
    /\b(?:menjodohkan|jodohkanlah?|pasangkanlah?|\(menjodohkan\)|\[menjodohkan\])\b/i.test(qLower)
  ) {
    return 'Menjodohkan';
  }
  if (!hasOptions && /\b(?:\(isian\)|\[isian\]|\(jawaban\s+singkat\)|\[jawaban\s+singkat\])\b/i.test(qLower)) {
    return 'Jawaban Singkat';
  }
  if (!hasOptions && /\b(?:\(uraian\)|\[uraian\]|\(essay\)|\[essay\])\b/i.test(qLower)) {
    return 'Uraian';
  }
  if (hasOptions) return 'PG';
  return 'Uraian';
}

function normalizeMappedKunci(
  tipeSoal: AtomicSoalType,
  rawKunci: string,
  bsLen?: number
): string {
  const cleaned = rawKunci.trim();
  if (!cleaned) return '';
  if (tipeSoal === 'PG') return normalizeKunciForPg(cleaned);
  if (tipeSoal === 'PGK') return normalizePgkKey(cleaned) || cleaned;
  if (tipeSoal === 'BS') return normalizeBsKey(cleaned, bsLen) || cleaned;
  if (tipeSoal === 'Menjodohkan') return normalizeMatchingKey(cleaned) || cleaned;
  return cleaned;
}

function getDefaultBobotForTipe(tipeSoal: AtomicSoalType): number {
  if (tipeSoal === 'PG') return 1;
  if (tipeSoal === 'Uraian') return 3;
  return 2;
}

function normalizeKunciForPg(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const stripped = trimmed
    .replace(/^(?:opsi|pilihan|jawaban|kunci|option)[_\s:-]*/i, '')
    .trim();
  const single = stripped.match(/^\(?([A-Da-d])\)?(?:[.)\s]|$)/);
  if (single?.[1]) return single[1].toUpperCase();
  return trimmed;
}

export async function parseDocxToSoalRecords(
  file: File,
  options?: DocxParseOptions
): Promise<DocxParseOutput> {
  const arrayBuffer = await file.arrayBuffer();
  const warnings: string[] = [];
  const knownMapelList = options?.knownMapelList?.length
    ? options.knownMapelList
    : DEFAULT_MAPEL_LIST;

  const result = await mammoth.convertToHtml(
    { arrayBuffer },
    {
      transformDocument: transformParagraphAlignment as (el: unknown) => unknown,
      styleMap: [
        "p[style-name='WacanaAlignCenter'] => div.wacana-align-center:fresh",
        "p[style-name='WacanaAlignRight'] => div.wacana-align-right:fresh",
      ],
    }
  );

  result.messages.forEach((msg) => {
    if (msg.type === 'warning' && msg.message) {
      warnings.push(msg.message);
    }
  });

  const parser = new DOMParser();
  const doc = parser.parseFromString(result.value || '', 'text/html');
  const bodyNodes = Array.from(doc.body.children) as HTMLElement[];

  const meta: DocxParseMeta = {};
  const wacanaHtmlMap = new Map<string, string[]>();

  // =========================================================================
  // STAGE 0: PARTITION DOCUMENT INTO QUESTION NODES vs ANSWER KEY NODES
  // Answer-key headings and multi-column KUNCI JAWABAN tables are strictly
  // isolated so they can NEVER be parsed as question rows.
  // =========================================================================
  const mainNodes: HTMLElement[] = [];
  const answerKeyNodes: HTMLElement[] = [];
  let inAnswerKeySection = false;

  for (const node of bodyNodes) {
    const tag = node.tagName.toLowerCase();
    if (!inAnswerKeySection) {
      if (tag === 'table') {
        if (isAnswerKeyTable(node)) {
          inAnswerKeySection = true;
          answerKeyNodes.push(node);
          continue;
        }
      } else if (tag !== 'ol' && tag !== 'ul') {
        const text = cleanText(node.textContent || '');
        if (isAnswerKeyHeading(text)) {
          inAnswerKeySection = true;
          answerKeyNodes.push(node);
          continue;
        }
      }
      mainNodes.push(node);
    } else {
      answerKeyNodes.push(node);
    }
  }

  // Extract metadata ONLY from tables in the question section
  const questionTables = mainNodes.filter((n) => n.tagName.toLowerCase() === 'table');
  Object.assign(meta, extractMetadataFromTables(questionTables, knownMapelList));

  // STAGE B (prepared early, ONLY used as dictionary to populate kunciJawaban)
  const keyMap = parseAnswerKeyNodes(answerKeyNodes);

  // =========================================================================
  // CHECK 1: LEGACY TEMPLATE BLOK ("SOAL ... | TIPE: ... | BOBOT: ...")
  // =========================================================================
  const hasLegacyBlockHeaders = mainNodes.some((node) => {
    const tag = node.tagName.toLowerCase();
    if (tag === 'table' || tag === 'ol' || tag === 'ul') return false;
    return parseSoalHeaderLine(cleanText(node.textContent || '')).matched;
  });

  if (hasLegacyBlockHeaders) {
    interface LegacyDraft {
      idSoal?: string;
      mapel?: string;
      semester?: string;
      jenisTes?: string;
      paket?: string;
      babTopik?: string;
      tipeSoal?: string;
      bobot?: string;
      indikator?: string;
      wacanaRef?: string;
      inlineWacanaHtml: string[];
      gambarUrl?: string;
      pertanyaanLines: string[];
      opsiA?: string;
      opsiB?: string;
      opsiC?: string;
      opsiD?: string;
      extraOptions?: Record<string, string>;
      bsStatements?: string[];
      matchingData?: { left: string[]; right: string[] };
      kunciJawaban?: string;
      status?: string;
      agamaKepercayaan?: string;
      activeField: 'none' | 'wacana' | 'pertanyaan' | 'kunci' | 'indikator';
    }

    const drafts: LegacyDraft[] = [];
    let activeWacanaCode: string | null = null;
    let currentDraft: LegacyDraft | null = null;

    const flushDraft = () => {
      if (currentDraft) {
        drafts.push(currentDraft);
        currentDraft = null;
      }
    };

    const pushLegacyLine = (draft: LegacyDraft, el: HTMLElement, rawText: string, text: string) => {
      const imgSrc = extractInlineOrFirstImgSrc(el);
      if (imgSrc && !draft.gambarUrl) {
        draft.gambarUrl = imgSrc;
      }
      if (!text) return;

      // Support single and 2-col/tab-separated options A-H inside legacy format too
      if (draft.activeField !== 'wacana' && draft.activeField !== 'kunci') {
        const optPairs = parseOptionsFromRawLine(rawText);
        if (optPairs && optPairs.length > 0) {
          optPairs.forEach((op) => {
            assignOptionLetter(draft, op.letter, op.text);
          });
          draft.activeField = 'none';
          return;
        }
      }

      let m = text.match(/^(?:indikator(?:\s*\/\s*kisi-?kisi)?|kisi-?kisi)\s*[:=]\s*(.*)$/i);
      if (m) {
        draft.indikator = m[1].trim();
        draft.activeField = 'indikator';
        return;
      }

      m = text.match(/^(?:kode\s*wacana|wacana|teks\s*bacaan)\s*[:=]\s*(.*)$/i);
      if (m) {
        const val = m[1].trim();
        const codeMatch = val.match(/^\[?(W-\d+)\]?$/i);
        if (codeMatch?.[1]) {
          draft.wacanaRef = codeMatch[1].toUpperCase();
          draft.activeField = 'none';
        } else {
          if (val) {
            draft.inlineWacanaHtml.push(
              sanitizeWacanaHtml(
                normalizeMammothHtmlForWacana(el).replace(
                  /^(?:kode\s*wacana|wacana|teks\s*bacaan)\s*[:=]\s*/i,
                  ''
                )
              )
            );
          }
          draft.activeField = 'wacana';
        }
        return;
      }

      m = text.match(/^(?:gambar(?:\s*pendukung)?(?:\s*url)?|link\s*gambar|image\s*url)\s*[:=]\s*(.*)$/i);
      if (m) {
        if (m[1].trim()) draft.gambarUrl = m[1].trim();
        draft.activeField = 'none';
        return;
      }

      m = text.match(/^(?:pertanyaan|teks\s*soal)\s*[:=]\s*(.*)$/i);
      if (m) {
        if (m[1].trim()) draft.pertanyaanLines.push(cleanQuestionLine(rawText.replace(/^(?:pertanyaan|teks\s*soal)\s*[:=]\s*/i, '')));
        draft.activeField = 'pertanyaan';
        return;
      }

      m = text.match(
        /^(?:kunci\s*jawaban|pedoman\s*skor|pedoman\s*penskoran|kunci|jawaban\s*benar)\s*[:=]\s*(.*)$/i
      );
      if (m) {
        draft.kunciJawaban = m[1].trim();
        draft.activeField = 'kunci';
        return;
      }

      m = text.match(/^(?:bab\s*\/?\s*topik|bab|topik)\s*[:=]\s*(.+)$/i);
      if (m) {
        draft.babTopik = m[1].trim();
        return;
      }

      m = text.match(/^(?:tipe(?:\s*soal)?)\s*[:=]\s*(.+)$/i);
      if (m) {
        draft.tipeSoal = m[1].trim();
        return;
      }

      m = text.match(/^(?:bobot(?:\s*skor)?)\s*[:=]\s*(\d+(?:\.\d+)?)/i);
      if (m) {
        draft.bobot = m[1].trim();
        return;
      }

      m = text.match(/^(?:status)\s*[:=]\s*(.+)$/i);
      if (m) {
        draft.status = m[1].trim();
        return;
      }

      if (draft.activeField === 'wacana') {
        draft.inlineWacanaHtml.push(normalizeMammothHtmlForWacana(el));
      } else if (draft.activeField === 'kunci') {
        draft.kunciJawaban = [draft.kunciJawaban, text].filter(Boolean).join('\n');
      } else if (draft.activeField === 'indikator' && !draft.indikator) {
        draft.indikator = text;
      } else {
        const markerInfo = extractInlineMarkers(rawText);
        if (markerInfo.tipeRaw && !draft.tipeSoal) draft.tipeSoal = markerInfo.tipeRaw;
        if (markerInfo.bobot && !draft.bobot) draft.bobot = String(markerInfo.bobot);
        if (markerInfo.cleanedText) {
          draft.pertanyaanLines.push(cleanQuestionLine(markerInfo.cleanedText));
          draft.activeField = 'pertanyaan';
        }
      }
    };

    for (const node of mainNodes) {
      const tag = node.tagName.toLowerCase();

      if (tag === 'table') {
        if (currentDraft) {
          const bsRows = extractBsStatementsFromTable(node);
          const matchData = extractMatchingPairsFromTable(
            node,
            /jodoh|pasangkan/i.test(currentDraft.tipeSoal || '')
          );
          if (bsRows) {
            currentDraft.bsStatements = bsRows;
            if (!currentDraft.tipeSoal) currentDraft.tipeSoal = 'BS';
          } else if (matchData) {
            currentDraft.matchingData = matchData;
            if (!currentDraft.tipeSoal) currentDraft.tipeSoal = 'Menjodohkan';
          } else if (isOptionsTable(node)) {
            const tblOpts = extractOptionsFromTable(node);
            tblOpts.options.forEach((op) => {
              assignOptionLetter(currentDraft!, op.letter, op.text);
            });
            if (tblOpts.imgSrc && !currentDraft.gambarUrl) currentDraft.gambarUrl = tblOpts.imgSrc;
          } else if (currentDraft.activeField === 'wacana') {
            currentDraft.inlineWacanaHtml.push(tableToWacanaHtml(node));
          }
        } else if (activeWacanaCode) {
          const list = wacanaHtmlMap.get(activeWacanaCode) || [];
          list.push(tableToWacanaHtml(node));
          wacanaHtmlMap.set(activeWacanaCode, list);
        }
        continue;
      }

      if (tag === 'ol' || tag === 'ul') {
        const liItems = Array.from(node.querySelectorAll(':scope > li'));
        if (currentDraft) {
          if (currentDraft.activeField === 'wacana') {
            currentDraft.inlineWacanaHtml.push(normalizeMammothHtmlForWacana(node));
          } else if (
            /benar\s*\/?\s*salah|b\/s|\bbs\b/i.test(currentDraft.tipeSoal || '') &&
            liItems.length >= 1
          ) {
            currentDraft.bsStatements = liItems
              .map((li) => cleanQuestionLine(extractRawText(li)))
              .filter(Boolean);
          } else if (
            liItems.length >= 2 &&
            liItems.length <= 8 &&
            !currentDraft.opsiA &&
            !currentDraft.opsiB
          ) {
            const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
            liItems.forEach((li, i) => {
              const val = cleanQuestionLine(extractRawText(li));
              if (letters[i] && val) assignOptionLetter(currentDraft!, letters[i], val);
            });
          } else {
            liItems.forEach((li) => {
              const t = cleanQuestionLine(extractRawText(li));
              if (t) currentDraft!.pertanyaanLines.push(t);
            });
          }
        } else if (activeWacanaCode) {
          const list = wacanaHtmlMap.get(activeWacanaCode) || [];
          list.push(normalizeMammothHtmlForWacana(node));
          wacanaHtmlMap.set(activeWacanaCode, list);
        }
        continue;
      }

      const rawText = extractRawText(node);
      const text = cleanText(rawText);
      const imgSrc = extractInlineOrFirstImgSrc(node);

      const soalHdr = parseSoalHeaderLine(text);
      if (soalHdr.matched) {
        activeWacanaCode = null;
        flushDraft();
        currentDraft = {
          idSoal: soalHdr.idSoal,
          mapel: soalHdr.mapel,
          semester: soalHdr.semester,
          jenisTes: soalHdr.jenisTes,
          paket: soalHdr.paket,
          babTopik: soalHdr.babTopik,
          tipeSoal: soalHdr.tipeSoal,
          bobot: soalHdr.bobot,
          wacanaRef: soalHdr.wacanaCode,
          status: soalHdr.status,
          agamaKepercayaan: soalHdr.agamaKepercayaan,
          inlineWacanaHtml: [],
          pertanyaanLines: [],
          activeField: 'none',
        };
        if (imgSrc) currentDraft.gambarUrl = imgSrc;
        continue;
      }

      if (currentDraft) {
        if (!text && imgSrc && !currentDraft.gambarUrl) {
          currentDraft.gambarUrl = imgSrc;
          continue;
        }
        if (text) {
          pushLegacyLine(currentDraft, node, rawText, text);
        }
        continue;
      }

      if (text && !activeWacanaCode && extractIdentitasFromLine(text, meta, knownMapelList)) {
        continue;
      }

      if (text) {
        const wHdr = detectWacanaHeaderCode(text);
        if (wHdr) {
          activeWacanaCode = wHdr.code;
          if (!wacanaHtmlMap.has(wHdr.code)) {
            wacanaHtmlMap.set(wHdr.code, []);
          }
          if (wHdr.inlineBody) {
            wacanaHtmlMap.get(wHdr.code)!.push(`<div>${escapeHtml(wHdr.inlineBody)}</div>`);
          }
          continue;
        }
      }

      if (activeWacanaCode && (text || imgSrc)) {
        const list = wacanaHtmlMap.get(activeWacanaCode) || [];
        list.push(normalizeMammothHtmlForWacana(node));
        wacanaHtmlMap.set(activeWacanaCode, list);
      }
    }

    flushDraft();

    const docCtx = resolveDocContext(meta, options);
    const reviewNotes: DocxSoalReviewNote[] = [];
    let kunciMappedCount = 0;

    const validLegacyDrafts = drafts.filter((d) => d.pertanyaanLines.join('\n').trim() !== '');
    const records = validLegacyDrafts.map((d, idx) => {
      const qNo = idx + 1;
      const reasons: string[] = [];

      let teksBacaan = '';
      if (d.wacanaRef && wacanaHtmlMap.has(d.wacanaRef)) {
        teksBacaan = sanitizeWacanaHtml((wacanaHtmlMap.get(d.wacanaRef) || []).join(''));
      } else if (d.inlineWacanaHtml.length > 0) {
        teksBacaan = sanitizeWacanaHtml(d.inlineWacanaHtml.join(''));
      }

      const hasOpts = Boolean(
        d.opsiA || d.opsiB || d.opsiC || d.opsiD || (d.extraOptions && Object.keys(d.extraOptions).length > 0)
      );
      const pertanyaan = d.pertanyaanLines.join('\n').trim();
      const roughTipe = d.bsStatements
        ? 'BS'
        : d.matchingData
        ? 'Menjodohkan'
        : normalizeTipeSoalValue(d.tipeSoal, hasOpts, 'AUTO', pertanyaan, d.kunciJawaban);
      const fallbackKey =
        keyMap.bySectionAndNo.get(`${sectionToLookupPrefix(roughTipe)}:${qNo}`) ||
        keyMap.byNo.get(qNo);
      const kunciRaw = (d.kunciJawaban || fallbackKey?.kunci || '').trim();
      const tipeSoal = d.bsStatements
        ? 'BS'
        : d.matchingData
        ? 'Menjodohkan'
        : normalizeTipeSoalValue(d.tipeSoal, hasOpts, 'AUTO', pertanyaan, kunciRaw);
      const rowMapel = d.mapel ? resolveStrictMapelCode(d.mapel, knownMapelList) || d.mapel : docCtx.mapel;
      const rowSem = d.semester ? resolveStrictSemester(d.semester) || d.semester : docCtx.semester;
      const rowJenis = d.jenisTes ? resolveStrictJenisTes(d.jenisTes) || d.jenisTes : docCtx.jenisTes;
      const rowPaket = normalizePaketSoal(d.paket || docCtx.paket);
      const rowAgama = d.agamaKepercayaan || docCtx.agamaKepercayaan;

      let gambarUrl = d.gambarUrl || '';
      if (gambarUrl.startsWith('data:image')) {
        reasons.push('Gambar tertanam terdeteksi — pastikan tampil jelas di pratinjau');
      } else if (!gambarUrl && (IMAGE_REF_RE.test(pertanyaan) || IMAGE_REF_RE.test(teksBacaan))) {
        gambarUrl = `[UNGGAH_GAMBAR_SOAL_NO_${qNo}]`;
        reasons.push('Merujuk gambar — silakan unggah gambar pendukung');
      }

      let outOpsiA = d.opsiA;
      let outOpsiB = d.opsiB;
      let outOpsiC = d.opsiC;
      let outOpsiD = d.opsiD;
      if (tipeSoal === 'BS' && d.bsStatements?.length) {
        const enc = encodeBsStatements(d.bsStatements);
        outOpsiA = enc.Opsi_A;
        outOpsiB = enc.Opsi_B;
        outOpsiC = enc.Opsi_C;
        outOpsiD = enc.Opsi_D;
      } else if (tipeSoal === 'Menjodohkan' && d.matchingData) {
        const enc = encodeMatchingData(d.matchingData.left, d.matchingData.right);
        outOpsiA = enc.Opsi_A;
        outOpsiB = enc.Opsi_B;
        outOpsiC = enc.Opsi_C;
        outOpsiD = enc.Opsi_D;
      }

      const kunciJawaban = normalizeMappedKunci(tipeSoal, kunciRaw, d.bsStatements?.length);
      if (kunciJawaban) kunciMappedCount += 1;
      else reasons.push('Kunci jawaban belum terpetakan');

      if (tipeSoal === 'PG' || tipeSoal === 'PGK') {
        const filled = getOrderedPgkOptions(d).length;
        if (filled < 4) reasons.push(`Opsi ${tipeSoal} terisi ${filled}/4`);
      }

      if (FORMULA_SUSPECT_RE.test(`${pertanyaan} ${d.opsiA || ''} ${d.opsiB || ''} ${d.opsiC || ''} ${d.opsiD || ''}`)) {
        reasons.push('Memuat rumus/simbol khusus — cek ketepatan karakter');
      }

      const idSoal =
        d.idSoal || buildGeneratedId(rowMapel, rowSem, rowJenis, rowPaket, qNo);

      if (reasons.length > 0) {
        reviewNotes.push({ nomor: qNo, idSoal, reasons });
      }

      const defaultBobot = getDefaultBobotForTipe(tipeSoal);
      const bobotNum = Number(d.bobot || 0);

      return formatJsonRecord({
        idSoal,
        mapel: rowMapel,
        semester: rowSem,
        jenisTes: rowJenis,
        paket: rowPaket,
        babTopik: d.babTopik || '',
        tipeSoal,
        bobot: bobotNum > 0 ? bobotNum : defaultBobot,
        indikator: d.indikator || '',
        teksBacaan,
        gambarUrl,
        pertanyaan,
        opsiA: outOpsiA,
        opsiB: outOpsiB,
        opsiC: outOpsiC,
        opsiD: outOpsiD,
        extraOptions: d.extraOptions,
        kunciJawaban,
        agamaKepercayaan: rowAgama || undefined,
        status: d.status || 'Aktif',
      });
    });

    if (records.length > 0) {
      return {
        records,
        meta,
        formatDetected: 'template-blok',
        wacanaCount: wacanaHtmlMap.size,
        kunciMappedCount,
        kunciTotalCount: Math.max(records.length, keyMap.totalFound),
        reviewNotes,
        warnings,
      };
    }
  }

  // =========================================================================
  // CHECK 2: FORMAT NASKAH UJIAN STANDAR GURU (tanpa header SOAL | TIPE)
  // Uses mainNodes partitioned in Stage 0 (answerKeyNodes strictly excluded).
  // =========================================================================

  interface ContextBlock {
    targetNumbers: number[]; // empty array means "attach to next question"
    htmlParts: string[];
    plainTextParts: string[];
    imgSrc: string;
    hasTable: boolean;
  }

  interface TeacherDraft {
    nomor: number; // local section number (or continuous exam number)
    globalOrder: number;
    section: DocxSection | 'AUTO';
    explicitTipe?: string;
    explicitBobot?: number;
    pertanyaanLines: string[];
    inlineWacanaHtml: string[];
    gambarUrl?: string;
    opsiA?: string;
    opsiB?: string;
    opsiC?: string;
    opsiD?: string;
    extraOptions?: Record<string, string>;
    bsStatements?: string[];
    matchingData?: { left: string[]; right: string[] };
    hasEmbeddedImg: boolean;
    attachedContexts: ContextBlock[];
  }

  const drafts: TeacherDraft[] = [];
  const contextBlocks: ContextBlock[] = [];
  let activeContext: ContextBlock | null = null;
  let currentSection: DocxSection | 'AUTO' = 'AUTO';
  let currentDraft: TeacherDraft | null = null;
  let expectedNextNo = 1;
  let hasEnteredQuestions = false;
  let pendingGenericContext: ContextBlock | null = null;
  let pendingTipeRaw: string | undefined;
  let pendingBobot: number | undefined;

  const commitActiveContext = () => {
    if (!activeContext) return;
    if (activeContext.htmlParts.length > 0 || activeContext.imgSrc) {
      if (activeContext.targetNumbers.length > 0) {
        contextBlocks.push(activeContext);
      } else {
        pendingGenericContext = activeContext;
      }
    }
    activeContext = null;
  };

  const flushTeacherDraft = () => {
    if (currentDraft) {
      drafts.push(currentDraft);
      currentDraft = null;
    }
  };

  const startNewTeacherDraft = (num: number, firstLine: string, nodeImg?: string) => {
    commitActiveContext();
    flushTeacherDraft();
    hasEnteredQuestions = true;
    const inlineMeta = extractInlineMarkers(firstLine);
    const resolvedExplicitTipe = inlineMeta.tipeRaw || pendingTipeRaw;
    const resolvedExplicitBobot = inlineMeta.bobot ?? pendingBobot;
    pendingTipeRaw = undefined;
    pendingBobot = undefined;

    const newDraft: TeacherDraft = {
      nomor: num,
      globalOrder: drafts.length + 1,
      section: currentSection,
      ...(resolvedExplicitTipe ? { explicitTipe: resolvedExplicitTipe } : {}),
      ...(resolvedExplicitBobot ? { explicitBobot: resolvedExplicitBobot } : {}),
      pertanyaanLines: [],
      inlineWacanaHtml: [],
      gambarUrl: nodeImg || undefined,
      hasEmbeddedImg: Boolean(nodeImg),
      attachedContexts: [],
    };
    if (pendingGenericContext) {
      newDraft.attachedContexts.push(pendingGenericContext);
      if (pendingGenericContext.imgSrc && !newDraft.gambarUrl) {
        newDraft.gambarUrl = pendingGenericContext.imgSrc;
        newDraft.hasEmbeddedImg = true;
      }
      pendingGenericContext = null;
    }
    if (inlineMeta.cleanedText) {
      newDraft.pertanyaanLines.push(cleanQuestionLine(inlineMeta.cleanedText));
    }
    currentDraft = newDraft;
    expectedNextNo = num + 1;
  };

  const appendToDraft = (draft: TeacherDraft, node: HTMLElement, rawText: string) => {
    const imgSrc = extractInlineOrFirstImgSrc(node);
    if (imgSrc && !draft.gambarUrl) {
      draft.gambarUrl = imgSrc;
      draft.hasEmbeddedImg = true;
    }

    const optPairs = parseOptionsFromRawLine(rawText);
    if (optPairs && optPairs.length > 0) {
      optPairs.forEach((op) => {
        assignOptionLetter(draft, op.letter, op.text);
      });
      return;
    }

    const inlineMeta = extractInlineMarkers(rawText);
    if (inlineMeta.tipeRaw && !draft.explicitTipe) draft.explicitTipe = inlineMeta.tipeRaw;
    if (inlineMeta.bobot && draft.explicitBobot === undefined) draft.explicitBobot = inlineMeta.bobot;

    // If options have started and text is a short orphan continuation (no new question marker),
    // append it to the last filled option if it looks like a wrapped line; otherwise keep in question
    const cleanedLine = cleanQuestionLine(inlineMeta.cleanedText);
    if (!cleanedLine) return;

    const hasAnyOpt = Boolean(
      draft.opsiA || draft.opsiB || draft.opsiC || draft.opsiD || (draft.extraOptions && Object.keys(draft.extraOptions).length > 0)
    );
    if (hasAnyOpt) {
      if (draft.extraOptions?.H) draft.extraOptions.H = `${draft.extraOptions.H} ${cleanedLine}`.trim();
      else if (draft.extraOptions?.G) draft.extraOptions.G = `${draft.extraOptions.G} ${cleanedLine}`.trim();
      else if (draft.extraOptions?.F) draft.extraOptions.F = `${draft.extraOptions.F} ${cleanedLine}`.trim();
      else if (draft.extraOptions?.E) draft.extraOptions.E = `${draft.extraOptions.E} ${cleanedLine}`.trim();
      else if (draft.opsiD) draft.opsiD = `${draft.opsiD} ${cleanedLine}`.trim();
      else if (draft.opsiC) draft.opsiC = `${draft.opsiC} ${cleanedLine}`.trim();
      else if (draft.opsiB) draft.opsiB = `${draft.opsiB} ${cleanedLine}`.trim();
      else if (draft.opsiA) draft.opsiA = `${draft.opsiA} ${cleanedLine}`.trim();
      return;
    }

    draft.pertanyaanLines.push(cleanedLine);
  };

  const isLikelyStatementSubItem = (num: number, draft: TeacherDraft | null): boolean => {
    if (!draft) return false;
    const hasAnyOpt = Boolean(draft.opsiA || draft.opsiB || draft.opsiC || draft.opsiD);
    if (hasAnyOpt) return false;
    const qText = draft.pertanyaanLines.join('\n').trim();
    const endsWithColon = qText.endsWith(':');
    const mentionsStatements =
      /\b(?:pernyataan|contoh|ciri-?ciri|faktor|langkah|hal-?hal|kalimat|perilaku|sikap|benda|hewan|tumbuhan|pasangan)\s+(?:berikut|di\s+bawah)\b/i.test(
        qText
      );
    // If previous line introduced a list of statements (1., 2., 3., 4.) AND this number doesn't match expected next question number
    if ((endsWithColon || mentionsStatements) && num !== expectedNextNo) {
      return true;
    }
    // If we are inside question 7 (expectedNextNo = 8) and see "1.", "2.", "3." before any option
    if (num < expectedNextNo && num <= 6 && (endsWithColon || mentionsStatements)) {
      return true;
    }
    // Even if question didn't end with colon, seeing "1." when already past Q2 without options is likely a sub-list
    if (draft.nomor >= 2 && num === 1 && expectedNextNo >= 3 && !hasAnyOpt && !qText.includes('?')) {
      return true;
    }
    return false;
  };

  const processListNode = (listEl: HTMLElement) => {
    const listTag = listEl.tagName.toLowerCase();
    const listType = (listEl.getAttribute('type') || '').toLowerCase();
    const lis = Array.from(listEl.querySelectorAll(':scope > li'));
    if (lis.length === 0) return;

    // Case 1: Active context block is open before questions -> keep list inside context
    if (activeContext) {
      activeContext.htmlParts.push(normalizeMammothHtmlForWacana(listEl));
      activeContext.plainTextParts.push(extractRawText(listEl));
      return;
    }

    // Case 2: Statement list inside an active Benar/Salah question
    const draftExplicitSec = tipeTokenToDocxSection(currentDraft?.explicitTipe);
    if (
      currentDraft &&
      (draftExplicitSec === 'BS' || (!draftExplicitSec && currentDraft.section === 'BS')) &&
      !currentDraft.bsStatements
    ) {
      currentDraft.bsStatements = lis
        .map((li) => cleanQuestionLine(extractRawText(li)))
        .filter(Boolean);
      return;
    }

    // Case 2b: Nested/lettered option list inside an active question (A–H)
    if (
      currentDraft &&
      (listType === 'a' ||
        (!currentDraft.opsiA &&
          !currentDraft.opsiB &&
          lis.length >= 2 &&
          lis.length <=
            ((draftExplicitSec || currentDraft.section) === 'PGK' ? 8 : 4) &&
          listTag === 'ol' &&
          !isLikelyStatementSubItem(1, currentDraft) &&
          currentDraft.pertanyaanLines.join(' ').includes('?')))
    ) {
      const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
      lis.forEach((li, i) => {
        const val = cleanQuestionLine(extractRawText(li));
        const img = extractInlineOrFirstImgSrc(li);
        if (img && !currentDraft!.gambarUrl) {
          currentDraft!.gambarUrl = img;
          currentDraft!.hasEmbeddedImg = true;
        }
        if (letters[i] && val) assignOptionLetter(currentDraft!, letters[i], val);
      });
      return;
    }

    // Case 3: Inside an active question introducing a numbered statement list (e.g. "Perhatikan pernyataan berikut:")
    if (currentDraft && !currentDraft.opsiA && isLikelyStatementSubItem(1, currentDraft)) {
      lis.forEach((li, idx) => {
        const val = cleanQuestionLine(extractRawText(li));
        if (val) {
          currentDraft!.pertanyaanLines.push(listTag === 'ol' ? `${idx + 1}. ${val}` : `• ${val}`);
        }
      });
      return;
    }

    // Case 4: Top-level Word auto-numbered question list (<ol><li>Pertanyaan...<ol type="a">...</ol></li></ol>)
    if (listTag === 'ol') {
      const startAttr = Number(listEl.getAttribute('start') || expectedNextNo || 1);
      lis.forEach((li, idx) => {
        const qNo = startAttr + idx;
        const imgSrc = extractInlineOrFirstImgSrc(li);
        // Check if <li> contains nested <ol>/<ul> options
        const nestedList = li.querySelector(':scope > ol, :scope > ul') as HTMLElement | null;
        const liClone = li.cloneNode(true) as HTMLElement;
        if (nestedList) {
          const cloneNested = liClone.querySelector(':scope > ol, :scope > ul');
          cloneNested?.remove();
        }
        const rawMain = extractRawText(liClone);
        const lines = rawMain
          .split('\n')
          .map((l) => l.trimEnd())
          .filter((l) => l.trim() !== '');

        const firstLine = lines[0] || '';
        // Strip leading manual number if both Word auto-number and text number exist
        const strippedFirst = firstLine.replace(/^\d{1,3}\s*[.)]\s+/, '').trim();
        startNewTeacherDraft(qNo, strippedFirst, imgSrc);

        lines.slice(1).forEach((extraLine) => {
          appendToDraft(currentDraft!, liClone, extraLine);
        });

        if (nestedList) {
          const optLis = Array.from(nestedList.querySelectorAll(':scope > li'));
          const optLetters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
          optLis.slice(0, 8).forEach((optLi, oi) => {
            const ov = cleanQuestionLine(extractRawText(optLi));
            if (ov && optLetters[oi]) assignOptionLetter(currentDraft!, optLetters[oi], ov);
          });
        }
      });
      return;
    }

    // Bullet list inside active question
    if (currentDraft) {
      lis.forEach((li) => {
        const val = cleanQuestionLine(extractRawText(li));
        if (val) currentDraft!.pertanyaanLines.push(`• ${val}`);
      });
    }
  };

  for (const node of mainNodes) {
    const tag = node.tagName.toLowerCase();
    const activeDraft = currentDraft as TeacherDraft | null;

    if (tag === 'table') {
      if (!hasEnteredQuestions && (isMetadataTable(node) || isInstructionGuideTable(node))) {
        // Metadata or Petunjuk Singkat guide table, skip
        continue;
      }
      const activeExplicitSec = tipeTokenToDocxSection(activeDraft?.explicitTipe);
      const pendingExplicitSec = tipeTokenToDocxSection(pendingTipeRaw);
      const isBsContext =
        currentSection === 'BS' ||
        activeExplicitSec === 'BS' ||
        pendingExplicitSec === 'BS' ||
        activeDraft?.section === 'BS';
      const isMatchingContext =
        currentSection === 'MENJODOHKAN' ||
        activeExplicitSec === 'MENJODOHKAN' ||
        pendingExplicitSec === 'MENJODOHKAN' ||
        activeDraft?.section === 'MENJODOHKAN';

      // Check BS & Menjodohkan tables BEFORE isOptionsTable (because Menjodohkan right column often starts with A./B./C.)
      const bsRows = extractBsStatementsFromTable(node);
      if (bsRows && (isBsContext || bsRows.length >= 2)) {
        if (activeDraft) {
          activeDraft.bsStatements = bsRows;
          if (activeDraft.section === 'AUTO') activeDraft.section = 'BS';
        } else {
          startNewTeacherDraft(
            expectedNextNo,
            'Tentukan Benar (B) atau Salah (S) untuk setiap pernyataan berikut!',
            extractInlineOrFirstImgSrc(node) || undefined
          );
          if (currentDraft) {
            (currentDraft as TeacherDraft).section = 'BS';
            (currentDraft as TeacherDraft).bsStatements = bsRows;
          }
          flushTeacherDraft();
        }
        continue;
      }
      const matchData = extractMatchingPairsFromTable(node, isMatchingContext);
      if (matchData && isMatchingContext) {
        if (activeDraft) {
          activeDraft.matchingData = matchData;
          if (activeDraft.section === 'AUTO') activeDraft.section = 'MENJODOHKAN';
        } else {
          startNewTeacherDraft(
            expectedNextNo,
            'Jodohkan pernyataan di Kolom Kiri dengan pasangan yang tepat di Kolom Kanan!',
            extractInlineOrFirstImgSrc(node) || undefined
          );
          if (currentDraft) {
            (currentDraft as TeacherDraft).section = 'MENJODOHKAN';
            (currentDraft as TeacherDraft).matchingData = matchData;
          }
          flushTeacherDraft();
        }
        continue;
      }
      if (activeDraft && isOptionsTable(node)) {
        const tblOpts = extractOptionsFromTable(node);
        tblOpts.options.forEach((op) => {
          assignOptionLetter(activeDraft, op.letter, op.text);
        });
        if (tblOpts.imgSrc && !activeDraft.gambarUrl) {
          activeDraft.gambarUrl = tblOpts.imgSrc;
          activeDraft.hasEmbeddedImg = true;
        }
        continue;
      }
      const tblHtml = tableToWacanaHtml(node);
      const tblImg = extractInlineOrFirstImgSrc(node);
      if (activeContext) {
        activeContext.htmlParts.push(tblHtml);
        activeContext.plainTextParts.push(tableToPlainTextLines(node));
        activeContext.hasTable = true;
        if (tblImg && !activeContext.imgSrc) activeContext.imgSrc = tblImg;
      } else if (activeDraft && !activeDraft.opsiA && !activeDraft.opsiB) {
        activeDraft.inlineWacanaHtml.push(tblHtml);
        if (tblImg && !activeDraft.gambarUrl) {
          activeDraft.gambarUrl = tblImg;
          activeDraft.hasEmbeddedImg = true;
        }
      } else {
        // Table appearing right before a question without explicit context header
        pendingGenericContext = {
          targetNumbers: [],
          htmlParts: [tblHtml],
          plainTextParts: [tableToPlainTextLines(node)],
          imgSrc: tblImg,
          hasTable: true,
        };
      }
      continue;
    }

    if (tag === 'ol' || tag === 'ul') {
      processListNode(node);
      continue;
    }

    const rawText = extractRawText(node);
    const text = cleanText(rawText);
    const imgSrc = extractInlineOrFirstImgSrc(node);

    // Embedded standalone image paragraph (no text)
    if (!text && imgSrc) {
      if (activeContext) {
        if (!activeContext.imgSrc) activeContext.imgSrc = imgSrc;
      } else if (activeDraft && !activeDraft.gambarUrl) {
        activeDraft.gambarUrl = imgSrc;
        activeDraft.hasEmbeddedImg = true;
      } else if (activeDraft && activeDraft.gambarUrl) {
        // Secondary image before next question
        pendingGenericContext = {
          targetNumbers: [],
          htmlParts: [],
          plainTextParts: [],
          imgSrc,
          hasTable: false,
        };
      } else {
        pendingGenericContext = {
          targetNumbers: [],
          htmlParts: [],
          plainTextParts: [],
          imgSrc,
          hasTable: false,
        };
      }
      continue;
    }

    if (!text) continue;

    // 1. Check section heading (A. PILIHAN GANDA, B. ISIAN SINGKAT, C. URAIAN)
    const secHeading = detectSectionHeading(text);
    if (secHeading) {
      commitActiveContext();
      flushTeacherDraft();
      currentSection = secHeading;
      pendingGenericContext = null;
      pendingTipeRaw = undefined;
      pendingBobot = undefined;
      continue;
    }

    // 1b. Check standalone inline marker line like "[TIPE: PGK]" or "[TIPE: B/S] [BOBOT: 3]"
    const standaloneMarker = extractInlineMarkers(text);
    if ((standaloneMarker.tipeRaw || standaloneMarker.bobot !== undefined) && !standaloneMarker.cleanedText) {
      commitActiveContext();
      flushTeacherDraft();
      if (standaloneMarker.tipeRaw) pendingTipeRaw = standaloneMarker.tipeRaw;
      if (standaloneMarker.bobot !== undefined) pendingBobot = standaloneMarker.bobot;
      continue;
    }

    // 2. Check package identity metadata before first question
    if (!hasEnteredQuestions && !activeContext && extractIdentitasFromLine(text, meta, knownMapelList)) {
      continue;
    }

    // 3. Check generic exam instruction boilerplate (skip so it doesn't leak into questions/wacana)
    if (!activeContext && !activeDraft && GENERIC_EXAM_INSTRUCTION_RE.test(text)) {
      continue;
    }
    if (
      activeDraft &&
      (activeDraft.opsiA || activeDraft.opsiB) &&
      GENERIC_EXAM_INSTRUCTION_RE.test(text)
    ) {
      continue;
    }

    // 4. Check reading/context/table/quote instruction (e.g. "Bacalah teks berikut untuk menjawab soal nomor 1–5!")
    const ctxTargets = parseContextInstructionTargets(text);
    if (ctxTargets !== null) {
      commitActiveContext();
      flushTeacherDraft();
      activeContext = {
        targetNumbers: ctxTargets,
        htmlParts: [normalizeMammothHtmlForWacana(node)],
        plainTextParts: [text],
        imgSrc: imgSrc || '',
        hasTable: false,
      };
      continue;
    }

    // 5. Check numbered question start: e.g., "1. ...", "2) ...", "12. ..."
    const qMatch = rawText.trim().match(/^(\d{1,3})\s*[.)]\s+([\s\S]+)$/);
    if (qMatch) {
      const qNo = Number(qMatch[1]);
      const body = qMatch[2];
      // Check if it's actually a sub-statement inside the current question
      if (currentDraft && isLikelyStatementSubItem(qNo, currentDraft)) {
        appendToDraft(currentDraft, node, rawText);
        continue;
      }
      // Make sure a lone number like "2026. ..." isn't mistaken for a question
      if (qNo >= 1 && qNo <= 200) {
        // Also support inline option starting on the same line after question text rarely? Keep body intact
        startNewTeacherDraft(qNo, body, imgSrc);
        continue;
      }
    }

    // 6. If inside an active context block (between instruction and question), append rich HTML
    if (activeContext) {
      activeContext.htmlParts.push(normalizeMammothHtmlForWacana(node));
      activeContext.plainTextParts.push(text);
      if (imgSrc && !activeContext.imgSrc) activeContext.imgSrc = imgSrc;
      continue;
    }

    // 7. If inside an active question draft, handle options or continuation lines
    if (currentDraft) {
      appendToDraft(currentDraft, node, rawText);
      continue;
    }

    // 8. Standalone paragraph right before first question that wasn't metadata or boilerplate
    //    Could be a title (skip) or a reading passage before Q1
    if (hasEnteredQuestions && text.length > 40) {
      pendingGenericContext = {
        targetNumbers: [],
        htmlParts: [normalizeMammothHtmlForWacana(node)],
        plainTextParts: [text],
        imgSrc: imgSrc || '',
        hasTable: false,
      };
    }
  }

  commitActiveContext();
  flushTeacherDraft();

  // Stage A filter: keep only drafts with non-empty pertanyaan
  const validDrafts = drafts.filter((d) => d.pertanyaanLines.join('\n').trim() !== '');

  // If teacher exam script parser found real questions, map answer keys & contexts!
  if (validDrafts.length > 0) {
    const docCtx = resolveDocContext(meta, options);
    const reviewNotes: DocxSoalReviewNote[] = [];
    let kunciMappedCount = 0;

    // Group contexts by target number
    const contextByTargetNo = new Map<number, ContextBlock[]>();
    contextBlocks.forEach((cb) => {
      cb.targetNumbers.forEach((num) => {
        if (!contextByTargetNo.has(num)) contextByTargetNo.set(num, []);
        contextByTargetNo.get(num)!.push(cb);
      });
    });

    const records = validDrafts.map((d, idx) => {
      const displayNo = d.nomor > 0 ? d.nomor : idx + 1;
      const globalNo = idx + 1;
      const reasons: string[] = [];

      // Collect matching context HTML (range-targeted + generic next-question + inline tables)
      const htmlParts: string[] = [];
      let contextImg = '';
      const targeted =
        contextByTargetNo.get(d.nomor) ||
        (d.nomor !== globalNo ? contextByTargetNo.get(globalNo) : undefined) ||
        [];
      targeted.forEach((cb) => {
        htmlParts.push(...cb.htmlParts);
        if (cb.imgSrc && !contextImg) contextImg = cb.imgSrc;
      });
      d.attachedContexts.forEach((cb) => {
        htmlParts.push(...cb.htmlParts);
        if (cb.imgSrc && !contextImg) contextImg = cb.imgSrc;
      });
      if (d.inlineWacanaHtml.length > 0) {
        htmlParts.push(...d.inlineWacanaHtml);
      }

      const teksBacaan = htmlParts.length > 0 ? sanitizeWacanaHtml(htmlParts.join('')) : '';
      const hasOptions = Boolean(
        d.opsiA || d.opsiB || d.opsiC || d.opsiD || (d.extraOptions && Object.keys(d.extraOptions).length > 0)
      );
      const pertanyaan = d.pertanyaanLines.join('\n').trim();

      const roughTipe = d.explicitTipe
        ? normalizeTipeSoalValue(d.explicitTipe, hasOptions, d.section, pertanyaan)
        : d.bsStatements
        ? 'BS'
        : d.matchingData
        ? 'Menjodohkan'
        : normalizeTipeSoalValue(undefined, hasOptions, d.section, pertanyaan);
      // Answer key lookup: prioritize section-specific key, then global number match
      const matchedKey =
        keyMap.bySectionAndNo.get(`${sectionToLookupPrefix(roughTipe)}:${d.nomor}`) ||
        keyMap.byNo.get(d.nomor) ||
        (d.nomor !== globalNo ? keyMap.byNo.get(globalNo) : undefined);

      const rawKunci = matchedKey?.kunci || '';
      const tipeSoal = d.explicitTipe
        ? normalizeTipeSoalValue(d.explicitTipe, hasOptions, d.section, pertanyaan, rawKunci)
        : d.bsStatements
        ? 'BS'
        : d.matchingData
        ? 'Menjodohkan'
        : normalizeTipeSoalValue(undefined, hasOptions, d.section, pertanyaan, rawKunci);

      let outOpsiA = d.opsiA;
      let outOpsiB = d.opsiB;
      let outOpsiC = d.opsiC;
      let outOpsiD = d.opsiD;
      if (tipeSoal === 'BS' && d.bsStatements?.length) {
        const enc = encodeBsStatements(d.bsStatements);
        outOpsiA = enc.Opsi_A;
        outOpsiB = enc.Opsi_B;
        outOpsiC = enc.Opsi_C;
        outOpsiD = enc.Opsi_D;
      } else if (tipeSoal === 'Menjodohkan' && d.matchingData) {
        const enc = encodeMatchingData(d.matchingData.left, d.matchingData.right);
        outOpsiA = enc.Opsi_A;
        outOpsiB = enc.Opsi_B;
        outOpsiC = enc.Opsi_C;
        outOpsiD = enc.Opsi_D;
      }

      const kunciJawaban = normalizeMappedKunci(tipeSoal, rawKunci, d.bsStatements?.length);

      if (kunciJawaban) kunciMappedCount += 1;
      else reasons.push('Kunci jawaban belum terpetakan');

      // Image handling: embedded image vs reference placeholder
      let gambarUrl = d.gambarUrl || contextImg || '';
      if (gambarUrl.startsWith('data:image')) {
        reasons.push('Memiliki gambar tertanam — cek keterbacaan di pratinjau');
      } else if (!gambarUrl && (IMAGE_REF_RE.test(pertanyaan) || IMAGE_REF_RE.test(teksBacaan))) {
        gambarUrl = `[UNGGAH_GAMBAR_SOAL_NO_${displayNo}]`;
        reasons.push('Merujuk gambar — silakan unggah gambar pendukung');
      }

      if (tipeSoal === 'PG' || tipeSoal === 'PGK') {
        const filledCount = getOrderedPgkOptions(d).length;
        if (filledCount < 4) {
          reasons.push(`Opsi ${tipeSoal} belum lengkap (${filledCount}/4)`);
        }
      }

      if (
        FORMULA_SUSPECT_RE.test(
          `${pertanyaan} ${d.opsiA || ''} ${d.opsiB || ''} ${d.opsiC || ''} ${d.opsiD || ''}`
        )
      ) {
        reasons.push('Memuat rumus/simbol khusus — cek ketepatan karakter');
      }

      const idSoal = buildGeneratedId(
        docCtx.mapel,
        docCtx.semester,
        docCtx.jenisTes,
        docCtx.paket,
        globalNo
      );

      if (reasons.length > 0) {
        reviewNotes.push({ nomor: displayNo, idSoal, reasons });
      }

      const defaultBobot = getDefaultBobotForTipe(tipeSoal);
      const bobot =
        d.explicitBobot && d.explicitBobot > 0
          ? d.explicitBobot
          : matchedKey?.bobot && matchedKey.bobot > 0
          ? matchedKey.bobot
          : defaultBobot;

      return formatJsonRecord({
        idSoal,
        mapel: docCtx.mapel,
        semester: docCtx.semester,
        jenisTes: docCtx.jenisTes,
        paket: docCtx.paket,
        babTopik: '',
        tipeSoal,
        bobot,
        indikator: '',
        teksBacaan,
        gambarUrl,
        pertanyaan,
        opsiA: outOpsiA,
        opsiB: outOpsiB,
        opsiC: outOpsiC,
        opsiD: outOpsiD,
        extraOptions: d.extraOptions,
        kunciJawaban,
        agamaKepercayaan: docCtx.agamaKepercayaan || undefined,
        status: 'Aktif',
      });
    });

    if (answerKeyNodes.length === 0) {
      warnings.push('Tabel/bagian KUNCI JAWABAN tidak ditemukan di dokumen Word.');
    }

    const totalContexts = contextBlocks.length;
    return {
      records,
      meta,
      formatDetected: 'naskah-guru',
      wacanaCount: totalContexts,
      kunciMappedCount,
      kunciTotalCount: keyMap.totalFound,
      reviewNotes,
      warnings,
    };
  }

  // =========================================================================
  // CHECK 3: FALLBACK LEGACY WORD TABLE FORMAT
  // Strictly scans tables inside mainNodes ONLY (answerKeyNodes excluded) and
  // never emits rows without a non-empty pertanyaan.
  // =========================================================================
  const legacyTableRecords = parseLegacyTableRecordsFromTables(questionTables);
  if (legacyTableRecords.length > 0) {
    const docCtx = resolveDocContext(meta, options);
    const reviewNotes: DocxSoalReviewNote[] = [];
    let kunciMappedCount = 0;

    const records = legacyTableRecords.map((rec, idx) => {
      const enriched: Record<string, unknown> = { ...rec };
      if (!enriched.mapel && !enriched.Mapel && docCtx.mapel) enriched.mapel = docCtx.mapel;
      if (!enriched.semester && !enriched.Semester && docCtx.semester) {
        enriched.semester = docCtx.semester;
      }
      if (!enriched.jenisTes && !enriched.Jenis_Tes && docCtx.jenisTes) {
        enriched.jenisTes = docCtx.jenisTes;
      }
      if (!enriched.paket && !enriched.Paket_Soal && docCtx.paket) enriched.paket = docCtx.paket;
      if (docCtx.agamaKepercayaan && !enriched.agamaKepercayaan && !enriched.Agama_Kepercayaan) {
        enriched.agamaKepercayaan = docCtx.agamaKepercayaan;
      }
      const wRef = String(enriched.wacana || enriched.teksBacaan || enriched.Wacana || '')
        .trim()
        .toUpperCase();
      if (/^W-\d+$/.test(wRef) && wacanaHtmlMap.has(wRef)) {
        enriched.teksBacaan = sanitizeWacanaHtml((wacanaHtmlMap.get(wRef) || []).join(''));
      }

      const rowNo = getRecordNomorValue(enriched) ?? idx + 1;
      let rawKunci = String(
        enriched.kunciJawaban ?? enriched.kunci ?? enriched.Kunci_Jawaban ?? enriched.Kunci ?? ''
      ).trim();

      if (!rawKunci && keyMap.totalFound > 0) {
        const mapped = keyMap.byNo.get(rowNo);
        if (mapped?.kunci) {
          rawKunci = mapped.kunci;
          enriched.kunciJawaban = rawKunci;
        }
      }

      if (rawKunci) kunciMappedCount += 1;
      else {
        reviewNotes.push({
          nomor: rowNo,
          idSoal: String(enriched.idSoal || enriched.ID_Soal || ''),
          reasons: ['Kunci jawaban belum terpetakan'],
        });
      }
      return enriched;
    });

    return {
      records,
      meta,
      formatDetected: 'tabel',
      wacanaCount: wacanaHtmlMap.size,
      kunciMappedCount,
      kunciTotalCount: Math.max(records.length, keyMap.totalFound),
      reviewNotes,
      warnings,
    };
  }

  // Empty question guard: if 0 questions with pertanyaan exist while answer keys were detected,
  // report an explicit parse failure instead of returning answer-key rows as questions.
  if (keyMap.totalFound > 0 || answerKeyNodes.length > 0) {
    warnings.unshift(
      `Gagal membaca naskah soal (0 pertanyaan terdeteksi), tetapi ditemukan ${keyMap.totalFound} kunci jawaban. Tabel KUNCI JAWABAN tidak dimasukkan sebagai soal — periksa format penomoran dan teks pertanyaan pada file Word.`
    );
  } else if (warnings.length === 0) {
    warnings.push(
      'Tidak ada butir soal dengan teks pertanyaan yang terdeteksi di file Word. Pastikan format penomoran soal (1. ..., A–D) atau tabel soal sesuai.'
    );
  }

  return {
    records: [],
    meta,
    formatDetected: 'kosong',
    wacanaCount: wacanaHtmlMap.size,
    kunciMappedCount: 0,
    kunciTotalCount: keyMap.totalFound,
    reviewNotes: [],
    warnings,
  };
}
