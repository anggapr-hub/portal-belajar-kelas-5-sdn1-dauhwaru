import mammoth from 'mammoth';

export interface MateriDocxBlock {
  type: 'heading' | 'paragraph' | 'list' | 'table' | 'image';
  text?: string;
  level?: number;
  items?: string[];
  rows?: string[][];
  imageIndex?: number;
  dataUrl?: string;
  contentType?: string;
  caption?: string;
  isPlaceholder?: boolean;
  warning?: string;
}

export interface MateriDocxMeta {
  kodeMateri?: string;
  mapel?: string;
  semester?: 'Semester 1' | 'Semester 2';
  topik?: string;
  judulMateri?: string;
  ringkasanMateri?: string;
  videoUrl?: string;
}

export interface MateriDocxParseResult {
  fileName: string;
  meta: MateriDocxMeta;
  blocks: MateriDocxBlock[];
  isiMateriText: string;
  isiMateriRich: string;
  imageCount: number;
  placeholderCount: number;
  warnings: string[];
}

export const SHEETS_SAFE_RICH_TEXT_LIMIT = 45000;

function cleanText(raw: string): string {
  return String(raw || '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeLabel(raw: string): string {
  return cleanText(raw)
    .toLowerCase()
    .replace(/[.:/()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isGuideTable(table: HTMLElement): boolean {
  const firstRowText = cleanText(
    Array.from(table.querySelectorAll('tr')[0]?.querySelectorAll('th,td') || [])
      .map((c) => c.textContent || '')
      .join(' ')
  );
  return /^(?:petunjuk\s+(?:singkat|penggunaan|penulisan|master)|panduan\s+(?:penulisan|impor)|catatan\s+guru)\b/i.test(
    firstRowText
  );
}

function parseMetaPair(label: string, value: string, meta: MateriDocxMeta): boolean {
  const key = normalizeLabel(label);
  const val = cleanText(value);
  if (!key) return false;

  if (key.includes('kode') || key === 'id materi' || key === 'id' || key === 'kode materi') {
    if (val) meta.kodeMateri = val;
    return true;
  }
  if (key === 'semester' || key === 'sem') {
    if (/2|genap|\bii\b/i.test(val)) meta.semester = 'Semester 2';
    else if (/1|ganjil|gasal|\bi\b/i.test(val)) meta.semester = 'Semester 1';
    return true;
  }
  if (key.includes('mata pelajaran') || key === 'mapel' || key.includes('muatan')) {
    if (val) meta.mapel = val;
    return true;
  }
  if (key.includes('topik') || key.includes('bab')) {
    if (val) meta.topik = val;
    return true;
  }
  if (key.includes('judul')) {
    if (val) meta.judulMateri = val;
    return true;
  }
  if (key.includes('ringkasan') || key.includes('rangkuman')) {
    if (val) meta.ringkasanMateri = val;
    return true;
  }
  if (key.includes('youtube') || key.includes('video')) {
    if (val && /^https?:\/\//i.test(val)) meta.videoUrl = val;
    return true;
  }
  return false;
}

function isMetadataTable(table: HTMLElement): boolean {
  const rows = Array.from(table.querySelectorAll('tr'));
  if (rows.length < 1 || rows.length > 10) return false;
  let matched = 0;
  for (const tr of rows) {
    const cells = Array.from(tr.querySelectorAll('th,td')).map((c) => cleanText(c.textContent || ''));
    if (
      cells.length >= 2 &&
      /^(?:kode|id\s*materi|semester|mata\s*pelajaran|mapel|topik|bab|judul|ringkasan|tautan\s*video|video\s*youtube)/i.test(
        cells[0]
      )
    ) {
      matched += 1;
    }
  }
  return matched >= 2 || (matched >= 1 && rows.length <= 2);
}

function extractMetadataFromTable(table: HTMLElement, meta: MateriDocxMeta): void {
  const rows = Array.from(table.querySelectorAll('tr'));
  for (const tr of rows) {
    const cells = Array.from(tr.querySelectorAll('th,td')).map((c) => cleanText(c.textContent || ''));
    if (cells.length === 2) {
      parseMetaPair(cells[0], cells[1], meta);
    } else if (cells.length >= 4) {
      for (let i = 0; i + 1 < cells.length; i += 2) {
        parseMetaPair(cells[i], cells[i + 1], meta);
      }
    }
  }
}

function isBannerTitle(text: string): boolean {
  const t = text.trim();
  return (
    /^master\s+materi\s+pembelajaran$/i.test(t) ||
    /^portal\s+belajar\s*&\s*evaluasi\s+kelas\s*5/i.test(t)
  );
}

function isCaptionLine(text: string): boolean {
  return /^(?:gambar|gbr\.?|ilustrasi|foto|diagram|bagan|tabel)\s*\d*\s*[:.-]/i.test(text.trim());
}

function hasImagePlaceholder(text: string): boolean {
  return /\[\s*(?:unggah_)?(?:gambar|image|foto)(?:\s*[^\]]*)?\]/i.test(text);
}

function isUnsupportedImageType(contentType?: string, dataUrl?: string): boolean {
  const ct = String(contentType || '').toLowerCase();
  if (ct.includes('emf') || ct.includes('wmf') || ct.includes('tiff')) return true;
  if (dataUrl && /^data:image\/(?:x-emf|x-wmf|emf|wmf|tiff)/i.test(dataUrl)) return true;
  return false;
}

function approxBase64Bytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return 0;
  const b64Len = dataUrl.length - commaIdx - 1;
  return Math.floor((b64Len * 3) / 4);
}

function isSafeImageSrc(src: string): boolean {
  const s = src.trim();
  if (/^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(s)) return true;
  if (/^https?:\/\//i.test(s)) return true;
  return false;
}

export function compressImageDataUrl(
  dataUrl: string,
  maxWidth = 680,
  quality = 0.68
): Promise<string> {
  if (typeof document === 'undefined' || !/^data:image\//i.test(dataUrl)) {
    return Promise.resolve(dataUrl);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const origW = img.naturalWidth || img.width || maxWidth;
        const origH = img.naturalHeight || img.height || Math.round(maxWidth * 0.5);
        const scale = origW > maxWidth ? maxWidth / origW : 1;
        const targetW = Math.max(1, Math.round(origW * scale));
        const targetH = Math.max(1, Math.round(origH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        // Fill white backdrop so transparent PNGs convert cleanly to JPEG
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const jpegUrl = canvas.toDataURL('image/jpeg', quality);
        resolve(jpegUrl.length < dataUrl.length ? jpegUrl : dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function sanitizeCaptionForMarkdown(caption: string): string {
  return caption.replace(/[\[\]\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function serializeMateriBlocksToPlainText(blocks: MateriDocxBlock[]): string {
  const parts: string[] = [];
  blocks.forEach((b) => {
    if (b.type === 'heading' && b.text) {
      parts.push(b.text);
    } else if (b.type === 'paragraph' && b.text) {
      parts.push(b.text);
    } else if (b.type === 'list' && b.items?.length) {
      parts.push(b.items.join('\n'));
    } else if (b.type === 'table' && b.rows?.length) {
      parts.push(b.rows.map((r) => r.join(' | ')).join('\n'));
    } else if (b.type === 'image') {
      const cap = b.caption ? `: ${b.caption}` : '';
      parts.push(`[Gambar ${b.imageIndex || 1}${cap}]`);
    }
  });
  return parts.join('\n\n').trim();
}

export function serializeMateriBlocksToRichContent(blocks: MateriDocxBlock[]): string {
  const parts: string[] = [];
  blocks.forEach((b) => {
    if (b.type === 'heading' && b.text) {
      parts.push(b.text);
    } else if (b.type === 'paragraph' && b.text) {
      parts.push(b.text);
    } else if (b.type === 'list' && b.items?.length) {
      parts.push(b.items.join('\n'));
    } else if (b.type === 'table' && b.rows?.length) {
      parts.push(b.rows.map((r) => r.join(' | ')).join('\n'));
    } else if (b.type === 'image') {
      const alt = sanitizeCaptionForMarkdown(
        b.caption || `Gambar ${b.imageIndex || 1}`
      );
      if (b.dataUrl && !b.isPlaceholder && isSafeImageSrc(b.dataUrl)) {
        parts.push(`![${alt}](${b.dataUrl})`);
      } else {
        const cap = b.caption ? `: ${b.caption}` : '';
        parts.push(`[Gambar ${b.imageIndex || 1}${cap}]`);
      }
    }
  });
  return parts.join('\n\n').trim();
}

/**
 * Progressively compresses embedded images inside blocks so the serialized
 * Isi_Materi stays safely under Google Sheets' ~50,000 character cell cap.
 */
export async function fitMateriBlocksWithinLimit(
  blocks: MateriDocxBlock[],
  maxChars = SHEETS_SAFE_RICH_TEXT_LIMIT
): Promise<{ blocks: MateriDocxBlock[]; richText: string; truncatedWarning?: string }> {
  let currentBlocks = blocks.map((b) => ({ ...b }));
  let richText = serializeMateriBlocksToRichContent(currentBlocks);
  if (richText.length <= maxChars) {
    return { blocks: currentBlocks, richText };
  }

  const passes: Array<{ maxWidth: number; quality: number }> = [
    { maxWidth: 640, quality: 0.62 },
    { maxWidth: 500, quality: 0.5 },
    { maxWidth: 380, quality: 0.42 },
  ];

  for (const pass of passes) {
    const next: MateriDocxBlock[] = [];
    for (const blk of currentBlocks) {
      if (blk.type === 'image' && blk.dataUrl && !blk.isPlaceholder && /^data:image\//i.test(blk.dataUrl)) {
        const compressed = await compressImageDataUrl(blk.dataUrl, pass.maxWidth, pass.quality);
        next.push({ ...blk, dataUrl: compressed });
      } else {
        next.push(blk);
      }
    }
    currentBlocks = next;
    richText = serializeMateriBlocksToRichContent(currentBlocks);
    if (richText.length <= maxChars) {
      return { blocks: currentBlocks, richText };
    }
  }

  return {
    blocks: currentBlocks,
    richText,
    truncatedWarning:
      'Total ukuran gambar tersemat cukup besar (>45 KB). Jika penyimpanan server menolak sebagian data gambar, unggah dokumen Word/PDF asli lewat kolom Dokumen Pendukung Drive.',
  };
}

/**
 * Parses a saved Isi_Materi string (containing optional `![alt](src)` markdown images
 * or `<img src="..." alt="...">` tags) into strictly ordered React-safe blocks.
 */
export function parseMateriRichBlocks(rawContent?: string): MateriDocxBlock[] {
  const raw = String(rawContent || '').trim();
  if (!raw) return [];

  const blocks: MateriDocxBlock[] = [];
  let imageCounter = 0;

  // Split by markdown image tokens ![alt](src) or HTML <img ...> tags while keeping exact order
  const tokenRe =
    /!\[([^\]]*)\]\(([^)\s]+)\)|<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi;

  let cursor = 0;
  let match: RegExpExecArray | null;

  const pushTextChunk = (chunk: string) => {
    const lines = chunk.replace(/\r\n/g, '\n').split(/\n{2,}/);
    lines.forEach((seg) => {
      const cleaned = seg.trim();
      if (!cleaned) return;
      const isShortHeading =
        cleaned.length <= 110 &&
        !cleaned.includes('\n') &&
        (/^(?:[A-Z]|[IVX]+|\d+)\.\s+\S/.test(cleaned) || /^#{1,4}\s+\S/.test(cleaned));
      if (isShortHeading) {
        blocks.push({
          type: 'heading',
          level: 2,
          text: cleaned.replace(/^#{1,4}\s+/, '').trim(),
        });
      } else {
        blocks.push({ type: 'paragraph', text: cleaned });
      }
    });
  };

  while ((match = tokenRe.exec(raw)) !== null) {
    const before = raw.slice(cursor, match.index);
    if (before.trim()) {
      pushTextChunk(before);
    }

    const mdAlt = match[1];
    const mdSrc = match[2];
    const htmlSrc = match[3];
    const src = (mdSrc || htmlSrc || '').trim();

    if (src && isSafeImageSrc(src)) {
      imageCounter += 1;
      let alt = (mdAlt || '').trim();
      if (!alt && match[0].toLowerCase().startsWith('<img')) {
        const altMatch = match[0].match(/\balt=["']([^"']*)["']/i);
        alt = (altMatch?.[1] || '').trim();
      }
      blocks.push({
        type: 'image',
        imageIndex: imageCounter,
        dataUrl: src,
        caption: alt || `Gambar ${imageCounter}`,
      });
    } else if (mdAlt) {
      pushTextChunk(mdAlt);
    }

    cursor = match.index + match[0].length;
  }

  const tail = raw.slice(cursor);
  if (tail.trim()) {
    pushTextChunk(tail);
  }

  return blocks;
}

/**
 * Strips inline `![alt](data:image/...)` / `<img>` markup so card previews and search
 * never display raw base64 or markdown tokens.
 */
export function stripMateriImageMarkup(rawContent?: string): string {
  return String(rawContent || '')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, (_m, alt: string) => (alt ? ` ${alt} ` : ' '))
    .replace(/<img\b[^>]*>/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function parseMateriDocxFile(file: File): Promise<MateriDocxParseResult> {
  const arrayBuffer = await file.arrayBuffer();
  const warnings: string[] = [];

  const result = await mammoth.convertToHtml(
    { arrayBuffer },
    {
      convertImage: mammoth.images.imgElement((image) =>
        image.read('base64').then((base64Data) => {
          const ct = image.contentType || 'image/png';
          return {
            src: `data:${ct};base64,${base64Data}`,
            'data-content-type': ct,
          };
        })
      ),
    }
  );

  result.messages.forEach((msg) => {
    if (msg.message) {
      const mLower = msg.message.toLowerCase();
      if (msg.type === 'warning' && !mLower.includes('unrecognised paragraph style')) {
        warnings.push(msg.message);
      }
    }
  });

  const parser = new DOMParser();
  const doc = parser.parseFromString(result.value || '', 'text/html');
  const bodyChildren = Array.from(doc.body.children) as HTMLElement[];

  const meta: MateriDocxMeta = {};
  const blocks: MateriDocxBlock[] = [];
  let imageCounter = 0;
  let placeholderCount = 0;
  let hasEnteredContent = false;

  const pushImageBlock = (imgEl: HTMLImageElement) => {
    const src = imgEl.getAttribute('src') || '';
    const ct = imgEl.getAttribute('data-content-type') || '';
    imageCounter += 1;
    let imgWarn: string | undefined;

    if (!src) {
      imgWarn = `Gambar ${imageCounter} gagal dibaca dari file Word — silakan cek atau unggah ulang di Dokumen Pendukung Drive.`;
    } else if (isUnsupportedImageType(ct, src)) {
      imgWarn = `Gambar ${imageCounter} memakai format ${ct || 'WMF/EMF'} yang tidak selalu tampil di browser — simpan ulang sebagai PNG/JPG di Word atau unggah lewat Dokumen Pendukung Drive.`;
    } else if (approxBase64Bytes(src) > 2 * 1024 * 1024) {
      imgWarn = `Gambar ${imageCounter} berukuran besar (>2 MB) — gambar akan dikompresi otomatis agar tetap aman saat disimpan.`;
    }

    if (imgWarn) warnings.push(imgWarn);

    blocks.push({
      type: 'image',
      imageIndex: imageCounter,
      dataUrl: src || undefined,
      contentType: ct || undefined,
      warning: imgWarn,
    });
  };

  // Walk inline children of a paragraph sequentially so text + image + text never swap order
  const processParagraphInOrder = (pEl: HTMLElement) => {
    const hasImg = pEl.querySelector('img') !== null;
    if (!hasImg) {
      const txt = cleanText(pEl.textContent || '');
      if (!txt) return;

      if (!hasEnteredContent && isBannerTitle(txt)) return;

      if (!hasEnteredContent) {
        const kv = txt.match(/^([^:=]{2,28})\s*[:=]\s*(.+)$/);
        if (kv && parseMetaPair(kv[1], kv[2], meta)) {
          return;
        }
      }

      const prev = blocks[blocks.length - 1];
      if (prev && prev.type === 'image' && !prev.caption && isCaptionLine(txt)) {
        prev.caption = txt;
        return;
      }

      hasEnteredContent = true;

      if (hasImagePlaceholder(txt)) {
        placeholderCount += 1;
        imageCounter += 1;
        const warn = `Ditemukan penanda gambar pada bagian "${txt.slice(0, 50)}" — unggah gambar pendukung melalui kolom Dokumen Pendukung Drive.`;
        warnings.push(warn);
        blocks.push({
          type: 'image',
          imageIndex: imageCounter,
          isPlaceholder: true,
          caption: txt,
          warning: warn,
        });
        return;
      }

      blocks.push({ type: 'paragraph', text: txt });
      return;
    }

    // Paragraph contains one or more embedded images — flush segments strictly in DOM order
    hasEnteredContent = true;
    let textBuf = '';
    const flushTextBuf = () => {
      const cleaned = cleanText(textBuf);
      textBuf = '';
      if (!cleaned) return;
      const prev = blocks[blocks.length - 1];
      if (prev && prev.type === 'image' && !prev.caption && isCaptionLine(cleaned)) {
        prev.caption = cleaned;
      } else {
        blocks.push({ type: 'paragraph', text: cleaned });
      }
    };

    const walk = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        textBuf += node.textContent || '';
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const el = node as HTMLElement;
      const tag = el.tagName.toLowerCase();
      if (tag === 'img') {
        flushTextBuf();
        pushImageBlock(el as HTMLImageElement);
        return;
      }
      if (tag === 'br') {
        textBuf += '\n';
        return;
      }
      Array.from(el.childNodes).forEach(walk);
    };

    Array.from(pEl.childNodes).forEach(walk);
    flushTextBuf();
  };

  for (const node of bodyChildren) {
    const tag = node.tagName.toLowerCase();

    if (tag === 'table') {
      if (!hasEnteredContent && isMetadataTable(node)) {
        extractMetadataFromTable(node, meta);
        continue;
      }
      if (!hasEnteredContent && isGuideTable(node)) {
        continue;
      }
      hasEnteredContent = true;
      const rows: string[][] = [];
      const embeddedImgs: HTMLImageElement[] = [];
      Array.from(node.querySelectorAll('tr')).forEach((tr) => {
        const cells = Array.from(tr.querySelectorAll('th,td')).map((c) => {
          Array.from(c.querySelectorAll('img')).forEach((im) =>
            embeddedImgs.push(im as HTMLImageElement)
          );
          return cleanText(c.textContent || '');
        });
        if (cells.some(Boolean)) rows.push(cells);
      });
      if (embeddedImgs.length > 0) {
        embeddedImgs.forEach(pushImageBlock);
      }
      if (rows.length > 0) {
        blocks.push({ type: 'table', rows });
      }
      continue;
    }

    if (/^h[1-6]$/.test(tag)) {
      const txt = cleanText(node.textContent || '');
      if (!txt) continue;
      if (!hasEnteredContent && isBannerTitle(txt)) continue;
      const level = Number(tag.charAt(1)) || 2;
      hasEnteredContent = true;
      blocks.push({ type: 'heading', level, text: txt });
      continue;
    }

    if (tag === 'ul' || tag === 'ol') {
      const lis = Array.from(node.querySelectorAll(':scope > li'));
      const items: string[] = [];
      lis.forEach((li, idx) => {
        const liImgs = Array.from(li.querySelectorAll('img')) as HTMLImageElement[];
        const txt = cleanText(li.textContent || '');
        if (txt) items.push(tag === 'ol' ? `${idx + 1}. ${txt}` : `• ${txt}`);
        liImgs.forEach((im) => {
          if (items.length > 0) {
            blocks.push({ type: 'list', items: [...items] });
            items.length = 0;
          }
          pushImageBlock(im);
        });
      });
      if (items.length > 0) {
        hasEnteredContent = true;
        blocks.push({ type: 'list', items });
      }
      continue;
    }

    if (tag === 'p' || tag === 'div') {
      processParagraphInOrder(node);
      continue;
    }

    if (tag === 'img') {
      hasEnteredContent = true;
      pushImageBlock(node as HTMLImageElement);
      continue;
    }

    const fallbackTxt = cleanText(node.textContent || '');
    if (fallbackTxt) {
      hasEnteredContent = true;
      blocks.push({ type: 'paragraph', text: fallbackTxt });
    }
  }

  // Fallback title & summary derivation when absent from metadata table
  if (!meta.judulMateri) {
    const firstHeading = blocks.find((b) => b.type === 'heading' && b.text);
    if (firstHeading?.text) {
      meta.judulMateri = firstHeading.text.replace(/^[A-Z0-9IVX]+[.)]\s*/, '').trim();
    } else {
      meta.judulMateri = file.name.replace(/\.docx$/i, '').replace(/[_-]+/g, ' ').trim();
    }
  }
  if (!meta.ringkasanMateri) {
    const firstPara = blocks.find((b) => b.type === 'paragraph' && b.text && b.text.length >= 20);
    if (firstPara?.text) {
      meta.ringkasanMateri =
        firstPara.text.length > 220
          ? `${firstPara.text.slice(0, 217).trim()}...`
          : firstPara.text;
    }
  }

  // Compress embedded images so they store safely inside Isi_Materi as real data URLs
  const compressedBlocks: MateriDocxBlock[] = [];
  for (const blk of blocks) {
    if (blk.type === 'image' && blk.dataUrl && !blk.isPlaceholder && !isUnsupportedImageType(blk.contentType, blk.dataUrl)) {
      const compressed = await compressImageDataUrl(blk.dataUrl, 680, 0.68);
      compressedBlocks.push({ ...blk, dataUrl: compressed });
    } else {
      compressedBlocks.push(blk);
    }
  }

  const fitted = await fitMateriBlocksWithinLimit(compressedBlocks, SHEETS_SAFE_RICH_TEXT_LIMIT);
  if (fitted.truncatedWarning) {
    warnings.push(fitted.truncatedWarning);
  }

  const embeddedImageCount = fitted.blocks.filter((b) => b.type === 'image' && !b.isPlaceholder).length;

  return {
    fileName: file.name,
    meta,
    blocks: fitted.blocks,
    isiMateriText: serializeMateriBlocksToPlainText(fitted.blocks),
    isiMateriRich: fitted.richText,
    imageCount: embeddedImageCount,
    placeholderCount,
    warnings,
  };
}
