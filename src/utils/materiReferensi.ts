export interface MateriReferensiLink {
  title?: string;
  url: string;
}

const REF_BLOCK_START = '[[REFERENSI_WEB]]';
const REF_BLOCK_END = '[[/REFERENSI_WEB]]';
const REF_BLOCK_RE = /\n*\[\[REFERENSI_WEB\]\]([\s\S]*?)\[\[\/REFERENSI_WEB\]\]\s*$/i;

/**
 * Validates that a URL string strictly uses http:// or https:// protocol.
 */
export function isValidHttpUrl(raw?: string): boolean {
  const trimmed = String(raw || '').trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

/**
 * Normalizes any raw reference link representation (array, JSON string, or lines)
 * into a deduplicated array of valid http/https links.
 */
export function normalizeReferensiLinks(input: unknown): MateriReferensiLink[] {
  let rawItems: unknown[] = [];

  if (Array.isArray(input)) {
    rawItems = input;
  } else if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) rawItems = parsed;
      } catch {
        rawItems = trimmed.split(/\r?\n/);
      }
    } else {
      rawItems = trimmed.split(/\r?\n/);
    }
  } else {
    return [];
  }

  const seen = new Set<string>();
  const result: MateriReferensiLink[] = [];

  rawItems.forEach((entry) => {
    let title = '';
    let url = '';

    if (typeof entry === 'string') {
      const line = entry.trim();
      if (!line) return;
      const pipeIdx = line.lastIndexOf('|');
      if (pipeIdx !== -1) {
        const possibleUrl = line.slice(pipeIdx + 1).trim();
        if (isValidHttpUrl(possibleUrl)) {
          title = line.slice(0, pipeIdx).trim();
          url = possibleUrl;
        } else if (isValidHttpUrl(line)) {
          url = line;
        }
      } else if (isValidHttpUrl(line)) {
        url = line;
      }
    } else if (entry && typeof entry === 'object') {
      const rec = entry as Record<string, unknown>;
      const rawUrl = rec.url ?? rec.URL ?? rec.link ?? rec.Link ?? rec.href ?? '';
      const rawTitle = rec.title ?? rec.Title ?? rec.label ?? rec.Label ?? rec.nama ?? rec.Nama ?? '';
      url = String(rawUrl || '').trim();
      title = String(rawTitle || '').trim();
    }

    if (!isValidHttpUrl(url)) return;
    const dedupeKey = url.toLowerCase();
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);

    result.push(title ? { title, url } : { url });
  });

  return result;
}

/**
 * Extracts optional trailing `[[REFERENSI_WEB]]...[[/REFERENSI_WEB]]` metadata
 * from `Isi_Materi` so the reading/editing body stays clean while remaining
 * 100% compatible with existing deployed Kode.gs without schema changes.
 */
export function extractReferensiFromIsiMateri(rawIsi?: string): {
  cleanIsi: string;
  links: MateriReferensiLink[];
} {
  const text = String(rawIsi || '');
  const match = text.match(REF_BLOCK_RE);
  if (!match) {
    return { cleanIsi: text, links: [] };
  }
  const cleanIsi = text.slice(0, match.index).replace(/\s+$/, '');
  const body = match[1].trim();
  return {
    cleanIsi,
    links: normalizeReferensiLinks(body),
  };
}

/**
 * Appends normalized reference links as a trailing marker inside `Isi_Materi`
 * ONLY when there is at least one valid link. When empty, returns `cleanIsi` unchanged.
 */
export function appendReferensiToIsiMateri(
  rawIsi: string,
  links?: MateriReferensiLink[]
): string {
  const { cleanIsi } = extractReferensiFromIsiMateri(rawIsi);
  const validLinks = normalizeReferensiLinks(links);
  if (validLinks.length === 0) {
    return cleanIsi;
  }
  const lines = validLinks.map((item) => {
    const safeTitle = (item.title || '').replace(/[\r\n|]+/g, ' ').trim();
    return safeTitle ? `${safeTitle} | ${item.url}` : item.url;
  });
  return `${cleanIsi}${cleanIsi ? '\n\n' : ''}${REF_BLOCK_START}\n${lines.join('\n')}\n${REF_BLOCK_END}`;
}

/**
 * Produces a concise display hostname (without www.) for a valid http/https URL.
 */
export function getReferensiHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return url;
  }
}

/**
 * Returns a clean user-facing label for a reference link button.
 */
export function getReferensiDisplayLabel(link: MateriReferensiLink): string {
  const title = (link.title || '').trim();
  if (title) return title;
  return getReferensiHostname(link.url) || 'Buka Referensi';
}
