export interface MateriSubSectionImage {
  id: string;
  url: string;
  caption?: string;
}

export interface MateriSubSection {
  id: string;
  title: string;
  content: string;
  images?: MateriSubSectionImage[];
}

export interface ParsedMateriSections {
  introText: string;
  sections: MateriSubSection[];
  source: 'explicit' | 'numbered' | 'none';
}

export interface FormatPasteResult {
  formatted: string;
  changed: boolean;
  stats: {
    headingsBolded: number;
    bulletsTidied: number;
    lettersTidied: number;
    paragraphsSpaced: number;
  };
}

const IMAGE_LINE_RE = /^(?:!\[[^\]]*\]\([^)\s]+\)|<img\b[^>]*>)$/i;
const IMAGE_TOKEN_RE = /!\[([^\]]*)\]\([^)]+\)|<img\b[^>]*>/gi;

// Matches explicit markdown headings created by Sub-Bagian mode: "## Judul" or "### Judul"
const EXPLICIT_HEADING_RE = /^#{2,3}\s+(.+?)\s*$/;

// Matches numbered/roman/alpha headings like "1. Pengertian", "**1. Pengertian**", "A. Tujuan", "I. Pendahuluan"
const BOLD_HEADING_WRAPPER_RE = /^\*\*(.+?)\*\*$/;
const NUMBERED_HEADING_BODY_RE = /^(?:(\d{1,2})|([IVX]{1,4})|([A-Z]))\.\s+(.+)$/;

// Matches bullet markers at start of line (avoid matching "**bold**"!)
const BULLET_LINE_RE = /^[ \t]*(?:[•·▪◦‣▸–—]|-(?=\s)|(?:\*(?!\*)(?=\s)))\s*(.+)$/;

// Matches lettered list items a. - h. or a) - h) (case-insensitive)
const LETTER_LIST_RE = /^[ \t]*([a-hA-H])[.)]\s+(.+)$/;

// Matches inline numbered list items inside content like "1) ..."
const NUMBERED_PAREN_LIST_RE = /^[ \t]*(\d{1,2})\)\s+(.+)$/;

let sectionSeq = 0;
export function createMateriSectionId(): string {
  sectionSeq += 1;
  return `sec-${Date.now().toString(36)}-${sectionSeq}`;
}

/**
 * Unwraps a standalone `**...**` bold heading line so detection logic stays uniform.
 */
function unwrapBoldLine(line: string): { inner: string; wasBold: boolean } {
  const trimmed = line.trim();
  const match = trimmed.match(BOLD_HEADING_WRAPPER_RE);
  if (match && !match[1].includes('**')) {
    return { inner: match[1].trim(), wasBold: true };
  }
  return { inner: trimmed, wasBold: false };
}

/**
 * Determines whether a standalone line looks like a numbered section heading
 * (e.g., "1. Pengertian Ekosistem", "2. Komponen Biotik", "**1. Pengertian**").
 * Guards against misclassifying long body sentences or lowercase option lines.
 */
export function isNumberedHeadingLine(rawLine: string, allowAlphaPrefix = false): boolean {
  const trimmed = rawLine.trim();
  if (!trimmed || trimmed.length > 95) return false;
  if (IMAGE_LINE_RE.test(trimmed)) return false;

  const { inner, wasBold } = unwrapBoldLine(trimmed);
  if (!inner || inner.length > 92) return false;

  const m = inner.match(NUMBERED_HEADING_BODY_RE);
  if (!m) return false;

  const isAlpha = Boolean(m[3]);
  if (isAlpha && !allowAlphaPrefix && !wasBold) {
    // Only treat single capital letter A./B. as heading if bolded or caller explicitly allows
    return false;
  }

  const rest = m[4].trim();
  if (!rest) return false;

  // Reject lines ending with sentence continuation punctuation
  if (/[,;:]$/.test(rest)) return false;

  // If already bolded, accept confidently
  if (wasBold) return true;

  // Reject lowercase start (usually option/list text, not a heading)
  if (!/^[A-Z0-9"'(]/.test(rest)) return false;

  // Reject obvious full-sentence lines ending in a period if long (> 6 words)
  const wordCount = rest.split(/\s+/).filter(Boolean).length;
  if (/\.$/.test(rest) && wordCount > 6) return false;

  // Headings are concise (typically <= 12 words)
  return wordCount <= 12;
}

/**
 * Strips formatting markers (`## `, `**`) and inline image markup for crisp card previews.
 */
export function stripMateriFormattingForPreview(rawContent?: string): string {
  return String(rawContent || '')
    .replace(IMAGE_TOKEN_RE, (_m, alt?: string) => (alt ? ` ${alt} ` : ' '))
    .replace(/^#{1,4}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Auto-formats pasted text without changing the wording or removing embedded images:
 * - Bolds numbered section headings (e.g. "1. Pengertian" -> "**1. Pengertian**")
 * - Adds breathing room between paragraphs and around headings
 * - Tidies bullets ("•", "–", "*", "-") to consistent "- "
 * - Tidies lettered lists ("a)", "a.", "b)", ...) to consistent "a. "
 */
export function formatPastedMateri(rawInput: string): FormatPasteResult {
  const original = String(rawInput || '');
  const normalized = original.replace(/\r\n?/g, '\n');
  const rawLines = normalized.split('\n');

  let headingsBolded = 0;
  let bulletsTidied = 0;
  let lettersTidied = 0;

  type LineKind = 'blank' | 'explicitHeading' | 'heading' | 'bullet' | 'letter' | 'numParen' | 'image' | 'text';
  const classified: Array<{ kind: LineKind; text: string }> = [];

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      classified.push({ kind: 'blank', text: '' });
      continue;
    }

    if (IMAGE_LINE_RE.test(trimmed)) {
      classified.push({ kind: 'image', text: trimmed });
      continue;
    }

    // Explicit markdown heading (## or ###) — preserve as-is
    if (EXPLICIT_HEADING_RE.test(trimmed)) {
      const cleaned = trimmed.replace(/\s+/g, ' ');
      classified.push({ kind: 'explicitHeading', text: cleaned });
      continue;
    }

    // Numbered heading (already bold or plain)
    if (isNumberedHeadingLine(trimmed, true)) {
      const { inner, wasBold } = unwrapBoldLine(trimmed);
      const tidyInner = inner.replace(/\s+/g, ' ');
      if (!wasBold) {
        headingsBolded += 1;
      }
      classified.push({ kind: 'heading', text: `**${tidyInner}**` });
      continue;
    }

    // Lettered list item a-h (checked before bullet)
    const letterMatch = trimmed.match(LETTER_LIST_RE);
    if (letterMatch) {
      const letter = letterMatch[1];
      const body = letterMatch[2].trim();
      const target = `${letter}. ${body}`;
      if (trimmed !== target) {
        lettersTidied += 1;
      }
      classified.push({ kind: 'letter', text: target });
      continue;
    }

    // Bullet item
    const bulletMatch = trimmed.match(BULLET_LINE_RE);
    if (bulletMatch) {
      const body = bulletMatch[1].trim();
      const target = `- ${body}`;
      if (trimmed !== target) {
        bulletsTidied += 1;
      }
      classified.push({ kind: 'bullet', text: target });
      continue;
    }

    // Inline numbered list item like "1) ..."
    const numParenMatch = trimmed.match(NUMBERED_PAREN_LIST_RE);
    if (numParenMatch) {
      const target = `${numParenMatch[1]}. ${numParenMatch[2].trim()}`;
      classified.push({ kind: 'numParen', text: target });
      continue;
    }

    classified.push({ kind: 'text', text: trimmed });
  }

  const out: string[] = [];
  let paragraphsSpaced = 0;

  const isListKind = (k: LineKind) => k === 'bullet' || k === 'letter' || k === 'numParen';
  const isHeadingKind = (k: LineKind) => k === 'explicitHeading' || k === 'heading';

  for (let i = 0; i < classified.length; i += 1) {
    const cur = classified[i];
    if (cur.kind === 'blank') {
      if (out.length > 0 && out[out.length - 1] !== '') {
        out.push('');
      }
      continue;
    }

    const prevNonBlank = (() => {
      for (let j = i - 1; j >= 0; j -= 1) {
        if (classified[j].kind !== 'blank') return classified[j].kind;
      }
      return null;
    })();

    const hadBlankBefore = i > 0 && classified[i - 1].kind === 'blank';

    if (out.length > 0 && out[out.length - 1] !== '' && prevNonBlank) {
      const needBlank =
        isHeadingKind(cur.kind) ||
        isHeadingKind(prevNonBlank) ||
        cur.kind === 'image' ||
        prevNonBlank === 'image' ||
        (isListKind(cur.kind) && !isListKind(prevNonBlank)) ||
        (!isListKind(cur.kind) && isListKind(prevNonBlank)) ||
        (cur.kind === 'text' && prevNonBlank === 'text' && cur.text.length > 40);

      if (needBlank) {
        out.push('');
        if (!hadBlankBefore) {
          paragraphsSpaced += 1;
        }
      }
    }

    out.push(cur.text);
  }

  // Trim trailing blanks
  while (out.length > 0 && out[out.length - 1] === '') {
    out.pop();
  }

  const formatted = out.join('\n');
  return {
    formatted,
    changed: formatted !== original.replace(/\r\n?/g, '\n').trim(),
    stats: {
      headingsBolded,
      bulletsTidied,
      lettersTidied,
      paragraphsSpaced,
    },
  };
}

function sanitizeImageCaption(caption?: string): string {
  return String(caption || '')
    .replace(/[\[\]\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isSafeSubSectionImageUrl(raw?: string): boolean {
  const s = String(raw || '').trim();
  if (!s) return false;
  if (/^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(s)) return true;
  if (/^https?:\/\//i.test(s)) return true;
  return false;
}

/**
 * Separates standalone markdown image lines (`![caption](url)`) or `<img ...>` tags
 * out of a sub-section's text content so the Sub-Bagian editor can manage them as
 * structured image cards without exposing raw markdown tokens.
 */
export function extractSubSectionImagesFromContent(rawContent?: string): {
  textContent: string;
  images: MateriSubSectionImage[];
} {
  const lines = String(rawContent || '').replace(/\r\n?/g, '\n').split('\n');
  const textLines: string[] = [];
  const images: MateriSubSectionImage[] = [];
  const mdImgLineRe = /^!\[([^\]]*)\]\(([^)\s]+)\)$/;
  const htmlImgLineRe = /^<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>$/i;

  for (const line of lines) {
    const trimmed = line.trim();
    const mdMatch = trimmed.match(mdImgLineRe);
    if (mdMatch) {
      const url = mdMatch[2].trim();
      if (isSafeSubSectionImageUrl(url)) {
        images.push({
          id: createMateriSectionId(),
          url,
          caption: mdMatch[1].trim(),
        });
        continue;
      }
    }
    const htmlMatch = trimmed.match(htmlImgLineRe);
    if (htmlMatch) {
      const url = htmlMatch[1].trim();
      if (isSafeSubSectionImageUrl(url)) {
        const altMatch = trimmed.match(/\balt=["']([^"']*)["']/i);
        images.push({
          id: createMateriSectionId(),
          url,
          caption: (altMatch?.[1] || '').trim(),
        });
        continue;
      }
    }
    textLines.push(line);
  }

  return {
    textContent: textLines
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim(),
    images,
  };
}

/**
 * Serializes an array of editable Sub-Bagian blocks into a backward-compatible
 * string stored inside the existing `Isi_Materi` field.
 */
export function serializeMateriSubSections(sections: MateriSubSection[]): string {
  const cleaned = sections
    .map((s) => {
      const validImages = (s.images || [])
        .map((img) => ({
          url: String(img.url || '').trim(),
          caption: sanitizeImageCaption(img.caption),
        }))
        .filter((img) => isSafeSubSectionImageUrl(img.url));
      return {
        title: s.title.trim(),
        content: s.content.replace(/\r\n?/g, '\n').trim(),
        images: validImages,
      };
    })
    .filter((s) => s.title !== '' || s.content !== '' || s.images.length > 0);

  if (cleaned.length === 0) return '';

  return cleaned
    .map((s, idx) => {
      const heading = `## ${s.title || `Bagian ${idx + 1}`}`;
      const imageTokens = s.images.map((img) => `![${img.caption}](${img.url})`);
      const parts = [heading];
      if (s.content) parts.push(s.content);
      if (imageTokens.length > 0) parts.push(imageTokens.join('\n\n'));
      return parts.join('\n\n');
    })
    .join('\n\n');
}

/**
 * Splits a saved `Isi_Materi` string into navigable sub-sections:
 * 1) Explicit `## Judul` / `### Judul` headings (created by Sub-Bagian mode).
 * 2) Auto-detected numbered headings (`1. Judul`, `2. Judul`, or `**1. Judul**`)
 *    when at least 2 headings are present.
 */
export function parseMateriSubSections(rawContent?: string): ParsedMateriSections {
  const raw = String(rawContent || '').replace(/\r\n?/g, '\n').trim();
  if (!raw) {
    return { introText: '', sections: [], source: 'none' };
  }

  const lines = raw.split('\n');

  // Pass 1: Explicit markdown headings (## / ###)
  const explicitIndices: Array<{ idx: number; title: string }> = [];
  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    const m = trimmed.match(EXPLICIT_HEADING_RE);
    if (m && m[1].trim()) {
      explicitIndices.push({ idx, title: m[1].replace(/^\*\*(.+)\*\*$/, '$1').trim() });
    }
  });

  if (explicitIndices.length > 0) {
    const introText = lines.slice(0, explicitIndices[0].idx).join('\n').trim();
    const sections: MateriSubSection[] = explicitIndices.map((h, i) => {
      const endIdx = i + 1 < explicitIndices.length ? explicitIndices[i + 1].idx : lines.length;
      const body = lines.slice(h.idx + 1, endIdx).join('\n').trim();
      return {
        id: `sec-exp-${i + 1}`,
        title: h.title,
        content: body,
      };
    });
    return { introText, sections, source: 'explicit' };
  }

  // Pass 2: Auto-detect numbered headings (1., 2., 3., or **1. ...**)
  const numberedIndices: Array<{ idx: number; title: string }> = [];
  let inListBlock = false;
  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) {
      inListBlock = false;
      return;
    }
    const { inner, wasBold } = unwrapBoldLine(trimmed);
    const numMatch = inner.match(/^(\d{1,2})\.\s+(.+)$/);
    const isRomanMatch = inner.match(/^([IVX]{1,4})\.\s+(.+)$/);

    if (numMatch || isRomanMatch || (wasBold && NUMBERED_HEADING_BODY_RE.test(inner))) {
      // Avoid grabbing numbered items right inside a tight list if they are short lowercase entries
      const prevLine = idx > 0 ? lines[idx - 1].trim() : '';
      const nextLine = idx + 1 < lines.length ? lines[idx + 1].trim() : '';
      const looksLikeHeading =
        wasBold ||
        (isNumberedHeadingLine(trimmed, false) &&
          (!inListBlock || prevLine === '' || nextLine === '' || nextLine.length > 0));

      if (looksLikeHeading && isNumberedHeadingLine(trimmed, wasBold)) {
        // Ensure it's not part of a tight 1./2./3. plain bullet list with no body text between items
        numberedIndices.push({ idx, title: inner.replace(/\s+/g, ' ') });
        inListBlock = false;
        return;
      }
    }

    if (BULLET_LINE_RE.test(trimmed) || LETTER_LIST_RE.test(trimmed)) {
      inListBlock = true;
    } else {
      inListBlock = false;
    }
  });

  // Require at least 2 numbered headings AND check they actually have content separating them
  if (numberedIndices.length >= 2) {
    const hasSubstantialBodies = numberedIndices.some((h, i) => {
      const endIdx = i + 1 < numberedIndices.length ? numberedIndices[i + 1].idx : lines.length;
      const body = lines.slice(h.idx + 1, endIdx).join('\n').trim();
      return body.length > 0;
    });

    if (hasSubstantialBodies) {
      const introText = lines.slice(0, numberedIndices[0].idx).join('\n').trim();
      const sections: MateriSubSection[] = numberedIndices.map((h, i) => {
        const endIdx = i + 1 < numberedIndices.length ? numberedIndices[i + 1].idx : lines.length;
        const body = lines.slice(h.idx + 1, endIdx).join('\n').trim();
        return {
          id: `sec-num-${i + 1}`,
          title: h.title,
          content: body,
        };
      });
      return { introText, sections, source: 'numbered' };
    }
  }

  return { introText: raw, sections: [], source: 'none' };
}

export type RichTextGroup =
  | { type: 'heading'; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'bullets'; items: string[] }
  | { type: 'letters'; items: Array<{ label: string; text: string }> }
  | { type: 'numbered'; items: Array<{ label: string; text: string }> };

/**
 * Splits a plain text chunk (without images) into typed display groups so
 * headings, bullets (`- `), lettered lists (`a–e`), and paragraphs render with
 * crisp hierarchy and clean mobile indentation.
 */
export function groupMateriTextLines(text: string): RichTextGroup[] {
  const NUMBERED_ANY_RE = /^(\d{1,2})[.)]\s+(.+)$/;
  const rawLines = String(text || '').replace(/\r\n?/g, '\n').split('\n');

  interface LineMeta {
    trimmed: string;
    isBlank: boolean;
    isExplicitHeading: boolean;
    explicitHeadingText: string;
    wasBold: boolean;
    inner: string;
    letterMatch: RegExpMatchArray | null;
    letterIsBold: boolean;
    bulletMatch: RegExpMatchArray | null;
    numMatch: RegExpMatchArray | null;
    isParenNumbered: boolean;
    endsWithColon: boolean;
    resolvedAsNumbered: boolean;
  }

  const metas: LineMeta[] = rawLines.map((rawLine) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      return {
        trimmed: '',
        isBlank: true,
        isExplicitHeading: false,
        explicitHeadingText: '',
        wasBold: false,
        inner: '',
        letterMatch: null,
        letterIsBold: false,
        bulletMatch: null,
        numMatch: null,
        isParenNumbered: false,
        endsWithColon: false,
        resolvedAsNumbered: false,
      };
    }

    const explicitM = trimmed.match(EXPLICIT_HEADING_RE);
    const explicitHeadingText =
      explicitM && explicitM[1].trim()
        ? explicitM[1].replace(/^\*\*(.+)\*\*$/, '$1').trim()
        : '';

    const { inner, wasBold } = unwrapBoldLine(trimmed);
    const plainLetterM = trimmed.match(LETTER_LIST_RE);
    const boldLetterM = wasBold ? inner.match(LETTER_LIST_RE) : null;
    const letterMatch = plainLetterM || boldLetterM;
    const letterIsBold = Boolean(!plainLetterM && boldLetterM);

    const bulletMatch = !explicitM ? trimmed.match(BULLET_LINE_RE) : null;
    const numMatch =
      !explicitM && !letterMatch && !bulletMatch
        ? inner.match(NUMBERED_ANY_RE)
        : null;
    const isParenNumbered = Boolean(inner.match(NUMBERED_PAREN_LIST_RE));
    const endsWithColon = /:\s*$/.test(inner.replace(/\*\*/g, ''));

    return {
      trimmed,
      isBlank: false,
      isExplicitHeading: Boolean(explicitHeadingText),
      explicitHeadingText,
      wasBold,
      inner,
      letterMatch,
      letterIsBold,
      bulletMatch,
      numMatch,
      isParenNumbered,
      endsWithColon,
      resolvedAsNumbered: false,
    };
  });

  const findPrevNonBlank = (idx: number): LineMeta | null => {
    for (let j = idx - 1; j >= 0; j -= 1) {
      if (!metas[j].isBlank) return metas[j];
    }
    return null;
  };

  const findNextNonBlank = (idx: number): LineMeta | null => {
    for (let j = idx + 1; j < metas.length; j += 1) {
      if (!metas[j].isBlank) return metas[j];
    }
    return null;
  };

  // Resolve numbered lines: treat plain 1./2./3., 1)/2), or consecutive / list-nested bolded 1./2./3.
  // as normal-weight indented list items instead of headings.
  for (let i = 0; i < metas.length; i += 1) {
    const m = metas[i];
    if (m.isBlank || !m.numMatch) continue;

    const prev = findPrevNonBlank(i);
    const next = findNextNonBlank(i);
    const afterListLead = Boolean(
      prev &&
        (prev.bulletMatch ||
          prev.letterMatch ||
          prev.resolvedAsNumbered ||
          prev.endsWithColon)
    );
    const inConsecutiveNumberSequence = Boolean(
      (prev && prev.resolvedAsNumbered) || (next && next.numMatch)
    );

    if (
      !m.wasBold ||
      m.isParenNumbered ||
      afterListLead ||
      inConsecutiveNumberSequence
    ) {
      m.resolvedAsNumbered = true;
    }
  }

  const groups: RichTextGroup[] = [];

  let currentBullets: string[] = [];
  let currentLetters: Array<{ label: string; text: string }> = [];
  let currentNumbered: Array<{ label: string; text: string }> = [];
  let currentPara: string[] = [];

  const flushAll = () => {
    if (currentPara.length > 0) {
      groups.push({ type: 'paragraph', text: currentPara.join('\n') });
      currentPara = [];
    }
    if (currentBullets.length > 0) {
      groups.push({ type: 'bullets', items: currentBullets });
      currentBullets = [];
    }
    if (currentLetters.length > 0) {
      groups.push({ type: 'letters', items: currentLetters });
      currentLetters = [];
    }
    if (currentNumbered.length > 0) {
      groups.push({ type: 'numbered', items: currentNumbered });
      currentNumbered = [];
    }
  };

  for (let i = 0; i < metas.length; i += 1) {
    const m = metas[i];
    if (m.isBlank) {
      // Keep contiguous numbered list items together even if saved text had blank lines between them
      if (currentNumbered.length > 0) {
        const next = findNextNonBlank(i);
        if (next && next.resolvedAsNumbered) {
          continue;
        }
      }
      flushAll();
      continue;
    }

    if (m.isExplicitHeading) {
      flushAll();
      groups.push({ type: 'heading', text: m.explicitHeadingText });
      continue;
    }

    if (m.resolvedAsNumbered && m.numMatch) {
      if (currentLetters.length || currentBullets.length || currentPara.length) flushAll();
      currentNumbered.push({ label: `${m.numMatch[1]}.`, text: m.numMatch[2].trim() });
      continue;
    }

    if (m.letterMatch) {
      if (currentBullets.length || currentNumbered.length || currentPara.length) flushAll();
      const itemBody = m.letterMatch[2].trim();
      currentLetters.push({
        label: `${m.letterMatch[1]}.`,
        text: m.letterIsBold ? `**${itemBody}**` : itemBody,
      });
      continue;
    }

    if (m.wasBold && m.inner.length <= 100) {
      flushAll();
      groups.push({ type: 'heading', text: m.inner });
      continue;
    }

    if (m.bulletMatch) {
      if (currentLetters.length || currentNumbered.length || currentPara.length) flushAll();
      currentBullets.push(m.bulletMatch[1].trim());
      continue;
    }

    if (currentLetters.length || currentBullets.length || currentNumbered.length) {
      flushAll();
    }
    currentPara.push(m.trimmed);
  }

  flushAll();
  return groups;
}

/**
 * Splits a string on `**bold**` spans into safe plain segments (no raw HTML injection).
 */
export function splitInlineBold(text: string): Array<{ bold: boolean; text: string }> {
  const result: Array<{ bold: boolean; text: string }> = [];
  const re = /\*\*([^*]+)\*\*/g;
  let lastIndex = 0;
  let m: RegExpExecArray | null;

  while ((m = re.exec(text)) !== null) {
    if (m.index > lastIndex) {
      result.push({ bold: false, text: text.slice(lastIndex, m.index) });
    }
    result.push({ bold: true, text: m[1] });
    lastIndex = m.index + m[0].length;
  }

  if (lastIndex < text.length) {
    result.push({ bold: false, text: text.slice(lastIndex) });
  }

  return result;
}

export interface MateriSortable {
  ID_Materi?: string;
  id?: string;
  kode?: string;
  Semester?: string;
  Bab_Topik?: string;
  Topik?: string;
  Judul_Materi?: string;
}

function getSemesterSortRank(semester?: string): number {
  const s = String(semester || '').trim().toLowerCase();
  if (!s) return 99;
  if (/(?:^|\b)(?:semester\s*1|sem\.?\s*1|s\s*1|ganjil|1)(?:\b|$)/i.test(s)) return 1;
  if (/(?:^|\b)(?:semester\s*2|sem\.?\s*2|s\s*2|genap|2)(?:\b|$)/i.test(s)) return 2;
  return 99;
}

function romanToNumber(roman: string): number {
  const values: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100 };
  const up = roman.toUpperCase();
  let total = 0;
  for (let i = 0; i < up.length; i += 1) {
    const cur = values[up[i]] || 0;
    const next = values[up[i + 1]] || 0;
    if (cur < next) total -= cur;
    else total += cur;
  }
  return total;
}

function extractBabSortKey(item: MateriSortable): { num: number; rawBab: string } {
  const rawBab = String(item.Bab_Topik || item.Topik || '').trim();
  const title = String(item.Judul_Materi || '').trim();
  const candidate = rawBab || title;

  const labeledNum = candidate.match(
    /(?:^|\b)(?:bab|unit|tema|modul|pertemuan)\s*(\d{1,3}|[IVXL]+)\b/i
  );
  if (labeledNum) {
    const token = labeledNum[1];
    if (/^\d+$/.test(token)) {
      return { num: parseInt(token, 10), rawBab };
    }
    const r = romanToNumber(token);
    if (r > 0) return { num: r, rawBab };
  }

  if (rawBab) {
    const leadingNum = rawBab.match(/^(\d{1,3})(?:\s*[.):\-–—]|\s+)/);
    if (leadingNum) {
      return { num: parseInt(leadingNum[1], 10), rawBab };
    }
  }

  return { num: Number.MAX_SAFE_INTEGER, rawBab };
}

function extractJudulSectionSortKey(title?: string): {
  kind: number;
  order: number;
  rawTitle: string;
} {
  const rawTitle = String(title || '').trim();
  if (!rawTitle) return { kind: 2, order: 0, rawTitle };

  // "Bagian A", "Bagian 2", "Sub-Bab B", etc.
  const labeledPart = rawTitle.match(
    /^(?:bagian|sub[\s-]*bab)\s+([a-zA-Z]|\d{1,3})(?:\b|[.):\-–—])/i
  );
  if (labeledPart) {
    const tok = labeledPart[1];
    if (/^[a-zA-Z]$/.test(tok)) {
      return { kind: 0, order: tok.toUpperCase().charCodeAt(0) - 64, rawTitle };
    }
    return { kind: 1, order: parseInt(tok, 10), rawTitle };
  }

  // Leading single letter prefix: "A. ...", "B) ...", "C - ...", "D: ..."
  const letterPrefix = rawTitle.match(/^([a-zA-Z])(?:[.):]\s+|\s+[–—-]\s+|-(?=\s))/);
  if (letterPrefix) {
    return { kind: 0, order: letterPrefix[1].toUpperCase().charCodeAt(0) - 64, rawTitle };
  }

  // Leading uppercase letter immediately followed by dot/paren and text: "A.Ciri-Ciri"
  const tightUpperLetter = rawTitle.match(/^([A-Z])[.)]\S/);
  if (tightUpperLetter) {
    return { kind: 0, order: tightUpperLetter[1].charCodeAt(0) - 64, rawTitle };
  }

  // Leading number prefix: "1. ...", "2) ...", "3 - ..."
  const numPrefix = rawTitle.match(/^(\d{1,3})(?:[.):]\s+|\s+[–—-]\s+|-(?=\s))/);
  if (numPrefix) {
    return { kind: 1, order: parseInt(numPrefix[1], 10), rawTitle };
  }

  return { kind: 2, order: 0, rawTitle };
}

function getMateriIdForSort(item: MateriSortable): string {
  return String(item.ID_Materi || item.id || item.kode || '').trim();
}

const idCollator = new Intl.Collator('id', { numeric: true, sensitivity: 'base' });

/**
 * Deterministic comparator for Materi Ajar across Ruang Belajar and Panel Guru:
 * 1. Semester (Semester 1 -> Semester 2)
 * 2. Nomor Bab (BAB 1, BAB 2, BAB 3, ...)
 * 3. Urutan bagian/abjad pada judul (A, B, C, D, ...)
 * 4. Kode/ID materi (natural numeric order, e.g., MTR-BHS-01..MTR-BHS-07)
 * 5. Judul lengkap (fallback bila tanpa awalan & ID sama/kosong)
 */
export function compareMateriItems(a: MateriSortable, b: MateriSortable): number {
  const semDiff = getSemesterSortRank(a.Semester) - getSemesterSortRank(b.Semester);
  if (semDiff !== 0) return semDiff;

  const babA = extractBabSortKey(a);
  const babB = extractBabSortKey(b);
  if (babA.num !== babB.num) return babA.num - babB.num;

  if (babA.num === Number.MAX_SAFE_INTEGER && babA.rawBab !== babB.rawBab) {
    if (babA.rawBab && !babB.rawBab) return -1;
    if (!babA.rawBab && babB.rawBab) return 1;
    const rawBabDiff = idCollator.compare(babA.rawBab, babB.rawBab);
    if (rawBabDiff !== 0) return rawBabDiff;
  }

  const judulA = extractJudulSectionSortKey(a.Judul_Materi);
  const judulB = extractJudulSectionSortKey(b.Judul_Materi);
  if (judulA.kind !== judulB.kind) return judulA.kind - judulB.kind;
  if (judulA.order !== judulB.order) return judulA.order - judulB.order;

  const idA = getMateriIdForSort(a);
  const idB = getMateriIdForSort(b);
  if (idA || idB) {
    const idDiff = idCollator.compare(idA, idB);
    if (idDiff !== 0) return idDiff;
  }

  return idCollator.compare(judulA.rawTitle, judulB.rawTitle);
}

/**
 * Returns a new deterministically sorted array of Materi items (stable fallback to original index).
 */
export function sortMateriList<T extends MateriSortable>(items: readonly T[]): T[] {
  return items
    .map((item, idx) => ({ item, idx }))
    .sort((x, y) => {
      const diff = compareMateriItems(x.item, y.item);
      return diff !== 0 ? diff : x.idx - y.idx;
    })
    .map((entry) => entry.item);
}

