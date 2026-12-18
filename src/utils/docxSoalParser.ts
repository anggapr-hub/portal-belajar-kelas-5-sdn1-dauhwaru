import mammoth from 'mammoth';
import { sanitizeWacanaHtml } from './wacanaFormat';

export interface DocxParseMeta {
  mapel?: string;
  semester?: string;
  jenisTes?: string;
  paket?: string;
  durasiMenit?: number;
}

export interface DocxParseOutput {
  records: Array<Record<string, unknown>>;
  meta: DocxParseMeta;
  wacanaCount: number;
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

function normalizeMammothHtmlForWacana(el: HTMLElement): string {
  const clone = el.cloneNode(true) as HTMLElement;
  if (clone.classList.contains('wacana-align-center')) {
    clone.removeAttribute('class');
    clone.setAttribute('style', 'text-align:center');
  } else if (clone.classList.contains('wacana-align-right')) {
    clone.removeAttribute('class');
    clone.setAttribute('style', 'text-align:right');
  }
  const tag = clone.tagName.toLowerCase();
  if (tag === 'p' || /^h[1-6]$/.test(tag)) {
    const style = clone.getAttribute('style') || '';
    return `<div${style ? ` style="${style}"` : ''}>${clone.innerHTML}</div>`;
  }
  return clone.outerHTML;
}

function extractInlineOrFirstImgSrc(el: Element): string {
  const img = el.querySelector('img');
  return img?.getAttribute('src')?.trim() || '';
}

function cleanText(raw: string): string {
  return raw.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

function normalizeMetaValue(raw: string): string {
  return raw.replace(/^[:=\s-]+/, '').trim();
}

function extractIdentitasFromLine(text: string, meta: DocxParseMeta): boolean {
  let matchedAny = false;

  // Support single-line packed format: "Mapel: Bhs Indonesia | Semester: Semester 1 | Jenis Tes: UH | Paket: Paket 1"
  const segments = text.includes('|') ? text.split('|') : [text];
  for (const seg of segments) {
    const s = seg.trim();
    if (!s) continue;

    let m = s.match(/^(?:mata\s*pelajaran|mapel)\s*[:=]\s*(.+)$/i);
    if (m?.[1]) {
      meta.mapel = normalizeMetaValue(m[1]);
      matchedAny = true;
      continue;
    }

    m = s.match(/^(?:semester|sem)\s*[:=]\s*(.+)$/i);
    if (m?.[1]) {
      meta.semester = normalizeMetaValue(m[1]);
      matchedAny = true;
      continue;
    }

    m = s.match(/^(?:jenis\s*tes|jenis\s*evaluasi|kategori\s*tes|jenis)\s*[:=]\s*(.+)$/i);
    if (m?.[1]) {
      meta.jenisTes = normalizeMetaValue(m[1]);
      matchedAny = true;
      continue;
    }

    m = s.match(/^(?:paket\s*soal|paket)\s*[:=]\s*(.+)$/i);
    if (m?.[1]) {
      meta.paket = normalizeMetaValue(m[1]);
      matchedAny = true;
      continue;
    }

    m = s.match(/^(?:durasi(?:\s*pengerjaan)?|waktu(?:\s*pengerjaan)?)\s*[:=]\s*(\d+)/i);
    if (m?.[1]) {
      meta.durasiMenit = Math.max(0, Number(m[1]) || 0);
      matchedAny = true;
      continue;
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
} {
  const trimmed = text.trim();
  const isExplicitSoal =
    /^(?:\[?\s*SOAL\b|\bID[_\s]*SOAL\s*[:=])/i.test(trimmed) ||
    /^(?:SOAL\s+\d+|SOAL\s*[-_#]?\s*[A-Z0-9-]+)(?:\s*\||\s*:|\s*$)/i.test(trimmed);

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
  });

  return out;
}

function detectWacanaHeaderCode(text: string): { code: string; inlineBody: string } | null {
  const trimmed = text.trim();
  // Match: "W-01", "W-01:", "[W-01]", "Kode Wacana: W-01", "Wacana W-01:"
  let m = trimmed.match(/^(?:kode\s*wacana|wacana)?\s*[:=-]?\s*\[?(W-\d+)\]?(?:\s*[:|-]\s*([\s\S]*))?$/i);
  if (m?.[1]) {
    // Avoid matching a reference line inside a question like "Kode Wacana: W-01" if it has no body and we're already inside SOAL
    return { code: m[1].toUpperCase(), inlineBody: (m[2] || '').trim() };
  }
  m = trimmed.match(/^WACANA\s+(\d+)(?:\s*[:|-]\s*([\s\S]*))?$/i);
  if (m?.[1]) {
    const code = `W-${m[1].padStart(2, '0')}`;
    return { code, inlineBody: (m[2] || '').trim() };
  }
  return null;
}

function parseTableRecordsFromHtml(doc: Document): {
  records: Array<Record<string, unknown>>;
  meta: DocxParseMeta;
} {
  const tables = Array.from(doc.querySelectorAll('table'));
  const records: Array<Record<string, unknown>> = [];
  const meta: DocxParseMeta = {};

  for (const table of tables) {
    const rows = Array.from(table.querySelectorAll('tr'));
    if (rows.length < 2) continue;

    // Check if it is a 2-col metadata key-value table (e.g. Mapel | Bahasa Indonesia)
    const firstRowCells = Array.from(rows[0].querySelectorAll('th,td')).map((c) =>
      cleanText(c.textContent || '')
    );
    if (firstRowCells.length === 2 && /^(mapel|mata\s*pelajaran|identitas)/i.test(firstRowCells[0])) {
      rows.forEach((tr) => {
        const cells = Array.from(tr.querySelectorAll('th,td')).map((c) =>
          cleanText(c.textContent || '')
        );
        if (cells.length >= 2) {
          extractIdentitasFromLine(`${cells[0]}: ${cells[1]}`, meta);
        }
      });
      continue;
    }

    // Check if row 0 is a question header table
    const headerRow = firstRowCells.map((h) => h.toLowerCase());
    const hasQuestionHeader = headerRow.some(
      (h) => h.includes('pertanyaan') || h === 'soal' || h.includes('kunci')
    );
    if (!hasQuestionHeader) continue;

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
            ? Array.from(cellEl.children).map((ch) => normalizeMammothHtmlForWacana(ch as HTMLElement)).join('')
            : cellEl.innerHTML;
          rec[hdr] = sanitizeWacanaHtml(htmlParts);
        } else if (norm.includes('gambar')) {
          rec[hdr] = extractInlineOrFirstImgSrc(cellEl) || cleanText(cellEl.textContent || '');
        } else {
          rec[hdr] = cleanText(cellEl.textContent || '');
        }
      });
      records.push(rec);
    });
  }

  return { records, meta };
}

export async function parseDocxToSoalRecords(file: File): Promise<DocxParseOutput> {
  const arrayBuffer = await file.arrayBuffer();
  const warnings: string[] = [];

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

  const meta: DocxParseMeta = {};
  const wacanaHtmlMap = new Map<string, string[]>();

  // Pre-extract any metadata from 2-col metadata tables at top of document
  const tableResult = parseTableRecordsFromHtml(doc);
  Object.assign(meta, tableResult.meta);

  interface DraftSoal {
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
    kunciJawaban?: string;
    status?: string;
    activeField: 'none' | 'wacana' | 'pertanyaan' | 'kunci' | 'indikator';
  }

  const drafts: DraftSoal[] = [];
  let activeWacanaCode: string | null = null;
  let currentDraft: DraftSoal | null = null;

  const flushDraft = () => {
    if (currentDraft) {
      drafts.push(currentDraft);
      currentDraft = null;
    }
  };

  const pushInlineOrTextLine = (draft: DraftSoal, el: HTMLElement, text: string) => {
    const imgSrc = extractInlineOrFirstImgSrc(el);
    if (imgSrc && !draft.gambarUrl) {
      draft.gambarUrl = imgSrc;
    }

    if (!text) return;

    // Check option lines: a. / A. / a) / (a)
    const optMatch = text.match(/^\(?([A-Da-d])\)?[.)]\s+(.+)$/);
    if (optMatch) {
      const letter = optMatch[1].toUpperCase();
      const body = optMatch[2].trim();
      if (letter === 'A') draft.opsiA = body;
      else if (letter === 'B') draft.opsiB = body;
      else if (letter === 'C') draft.opsiC = body;
      else if (letter === 'D') draft.opsiD = body;
      draft.activeField = 'none';
      return;
    }

    // Check labeled fields inside question block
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
          draft.inlineWacanaHtml.push(sanitizeWacanaHtml(normalizeMammothHtmlForWacana(el).replace(/^(?:kode\s*wacana|wacana|teks\s*bacaan)\s*[:=]\s*/i, '')));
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
      if (m[1].trim()) draft.pertanyaanLines.push(m[1].trim());
      draft.activeField = 'pertanyaan';
      return;
    }

    m = text.match(/^(?:kunci\s*jawaban|pedoman\s*skor|pedoman\s*penskoran|kunci|jawaban\s*benar)\s*[:=]\s*(.*)$/i);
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

    // Continuation based on activeField
    if (draft.activeField === 'wacana') {
      draft.inlineWacanaHtml.push(normalizeMammothHtmlForWacana(el));
    } else if (draft.activeField === 'kunci') {
      draft.kunciJawaban = [draft.kunciJawaban, text].filter(Boolean).join('\n');
    } else if (draft.activeField === 'indikator' && !draft.indikator) {
      draft.indikator = text;
    } else {
      draft.pertanyaanLines.push(text);
      draft.activeField = 'pertanyaan';
    }
  };

  const bodyNodes = Array.from(doc.body.children) as HTMLElement[];

  for (const node of bodyNodes) {
    const tag = node.tagName.toLowerCase();

    if (tag === 'table') {
      continue;
    }

    if (tag === 'ol' || tag === 'ul') {
      const liItems = Array.from(node.querySelectorAll('li'));
      if (currentDraft) {
        if (currentDraft.activeField === 'wacana') {
          currentDraft.inlineWacanaHtml.push(node.outerHTML);
        } else if (
          liItems.length >= 2 &&
          liItems.length <= 4 &&
          !currentDraft.opsiA &&
          !currentDraft.opsiB
        ) {
          const letters: Array<'opsiA' | 'opsiB' | 'opsiC' | 'opsiD'> = [
            'opsiA',
            'opsiB',
            'opsiC',
            'opsiD',
          ];
          liItems.forEach((li, i) => {
            const val = cleanText(li.textContent || '');
            if (letters[i] && val) {
              currentDraft![letters[i]] = val;
            }
          });
        } else {
          liItems.forEach((li) => {
            const t = cleanText(li.textContent || '');
            if (t) currentDraft!.pertanyaanLines.push(t);
          });
        }
      } else if (activeWacanaCode) {
        const list = wacanaHtmlMap.get(activeWacanaCode) || [];
        list.push(node.outerHTML);
        wacanaHtmlMap.set(activeWacanaCode, list);
      }
      continue;
    }

    const text = cleanText(node.textContent || '');
    const imgSrc = extractInlineOrFirstImgSrc(node);

    // 1. Check if this starts a SOAL block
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
        inlineWacanaHtml: [],
        pertanyaanLines: [],
        activeField: 'none',
      };
      if (imgSrc) currentDraft.gambarUrl = imgSrc;
      continue;
    }

    // 2. If inside a SOAL block, handle content (even if a line says "Kode Wacana: W-01")
    if (currentDraft) {
      if (!text && imgSrc && !currentDraft.gambarUrl) {
        currentDraft.gambarUrl = imgSrc;
        continue;
      }
      if (text) {
        pushInlineOrTextLine(currentDraft, node, text);
      }
      continue;
    }

    // 3. Before any SOAL block (or between wacana sections): check package identity metadata
    if (text && !activeWacanaCode && extractIdentitasFromLine(text, meta)) {
      continue;
    }

    // 4. Check Wacana section header (e.g. "W-01", "W-01: Judul...", "Kode Wacana: W-01")
    if (text) {
      const wHdr = detectWacanaHeaderCode(text);
      if (wHdr) {
        activeWacanaCode = wHdr.code;
        if (!wacanaHtmlMap.has(wHdr.code)) {
          wacanaHtmlMap.set(wHdr.code, []);
        }
        if (wHdr.inlineBody) {
          wacanaHtmlMap.get(wHdr.code)!.push(`<div>${wHdr.inlineBody}</div>`);
        }
        continue;
      }
    }

    // 5. Append rich HTML to active wacana section
    if (activeWacanaCode) {
      if (text || imgSrc) {
        const list = wacanaHtmlMap.get(activeWacanaCode) || [];
        list.push(normalizeMammothHtmlForWacana(node));
        wacanaHtmlMap.set(activeWacanaCode, list);
      }
    }
  }

  flushDraft();

  // If paragraph parser found question blocks, convert them to normalized records
  if (drafts.length > 0) {
    const records = drafts.map((d) => {
      let teksBacaan = '';
      if (d.wacanaRef && wacanaHtmlMap.has(d.wacanaRef)) {
        teksBacaan = sanitizeWacanaHtml((wacanaHtmlMap.get(d.wacanaRef) || []).join(''));
      } else if (d.inlineWacanaHtml.length > 0) {
        teksBacaan = sanitizeWacanaHtml(d.inlineWacanaHtml.join(''));
      }

      return {
        ...(d.idSoal ? { idSoal: d.idSoal } : {}),
        mapel: d.mapel || meta.mapel || '',
        semester: d.semester || meta.semester || '',
        jenisTes: d.jenisTes || meta.jenisTes || '',
        paket: d.paket || meta.paket || 'Paket 1',
        babTopik: d.babTopik || '',
        tipeSoal: d.tipeSoal || (d.opsiA || d.opsiB ? 'PG' : 'Uraian'),
        bobot: d.bobot || 1,
        indikator: d.indikator || '',
        teksBacaan,
        gambarUrl: d.gambarUrl || '',
        pertanyaan: d.pertanyaanLines.join('\n').trim(),
        opsiA: d.opsiA || '',
        opsiB: d.opsiB || '',
        opsiC: d.opsiC || '',
        opsiD: d.opsiD || '',
        kunciJawaban: d.kunciJawaban || '',
        status: d.status || 'Aktif',
      };
    });

    return {
      records,
      meta,
      wacanaCount: wacanaHtmlMap.size,
      warnings,
    };
  }

  // Fallback to parsed Word tables if no SOAL blocks were found
  if (tableResult.records.length > 0) {
    const records = tableResult.records.map((rec) => {
      const enriched: Record<string, unknown> = { ...rec };
      if (!enriched.mapel && !enriched.Mapel && meta.mapel) enriched.mapel = meta.mapel;
      if (!enriched.semester && !enriched.Semester && meta.semester) enriched.semester = meta.semester;
      if (!enriched.jenisTes && !enriched.Jenis_Tes && meta.jenisTes) enriched.jenisTes = meta.jenisTes;
      if (!enriched.paket && !enriched.Paket_Soal && meta.paket) enriched.paket = meta.paket;
      const wRef = String(enriched.wacana || enriched.teksBacaan || enriched.Wacana || '').trim().toUpperCase();
      if (/^W-\d+$/.test(wRef) && wacanaHtmlMap.has(wRef)) {
        enriched.teksBacaan = sanitizeWacanaHtml((wacanaHtmlMap.get(wRef) || []).join(''));
      }
      return enriched;
    });
    return {
      records,
      meta,
      wacanaCount: wacanaHtmlMap.size,
      warnings,
    };
  }

  return {
    records: [],
    meta,
    wacanaCount: wacanaHtmlMap.size,
    warnings,
  };
}
