import ExcelJS from 'exceljs';
import { getMapelLabel } from '../constants';
import {
  buildDriveImageCandidates,
  extractGasingInstruksi,
  extractGasingRawSoal,
  formatGasingSoalForEdit,
  getGasingPackageId,
  isSoalStatusAktif,
  normalizeJenisTes,
  normalizeMapelCode,
  normalizePaketSoal,
  normalizeSemester,
  parseGasingQuestions,
  resolveSoalTeksBacaan,
  toDriveFileOpenUrl,
} from '../services/gasApi';
import { GasingQuestionItem, GasingSoalItem, PengaturanData, SoalItem } from '../types';
import { downloadBlob, fetchKopImageDataUri } from '../components/guru/GuruExportHelpers';
import {
  decodeBsStatements,
  decodeMatchingData,
  decodePgkOptions,
  getSoalTipeLabel,
  normalizeAtomicSoalTipe,
  normalizeBsKey,
  normalizeMatchingKey,
  normalizePgkKey,
  OPTION_LETTERS,
} from './soalTypes';
import { isWacanaEmpty, sanitizeWacanaHtml } from './wacanaFormat';

export interface BankSoalExportMeta {
  mapelLabel: string;
  semesterLabel: string;
  jenisTesLabel: string;
  paketLabel: string;
  statusLabel: string;
  tipeLabel: string;
  roleLabel: string;
  isGuruMapel?: boolean;
}

export interface GasingPackageExportRecord {
  ID_Soal: string;
  ID_Paket: string;
  Judul: string;
  Tahap: string;
  Semester: string;
  Status: string;
  Instruksi_Soal: string;
  Daftar_Soal_10_Plus_1: GasingQuestionItem[];
  Daftar_Soal_Teks: string;
}

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeSafeUrl(raw?: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^data:image\/(?:png|jpe?g|gif|webp|bmp);base64,/i.test(s)) return s;
  try {
    const u = new URL(s);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
  } catch {
    return '';
  }
  return '';
}

function sanitizeFileSlug(raw: string, fallback = 'ekspor'): string {
  const slug = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug || fallback;
}

function getDateTag(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

export function stripHtmlToPlainText(raw?: string): string {
  const s = String(raw || '');
  if (!s.trim()) return '';
  if (typeof DOMParser !== 'undefined' && /<[^>]+>/.test(s)) {
    try {
      const normalized = s
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(?:div|p|li|h[1-6]|blockquote)>/gi, '\n');
      const doc = new DOMParser().parseFromString(normalized, 'text/html');
      return (doc.body.textContent || '')
        .replace(/\u00a0/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    } catch {
      // Fallback regex
    }
  }
  return s
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:div|p|li|h[1-6]|blockquote)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function getSoalOptionsSummary(q: SoalItem): {
  opsiA: string;
  opsiB: string;
  opsiC: string;
  opsiD: string;
  lengkap: string;
} {
  const tipe = normalizeAtomicSoalTipe(q.Tipe_Soal);
  const rawA = String(q.Opsi_A ?? '').trim();
  const rawB = String(q.Opsi_B ?? '').trim();
  const rawC = String(q.Opsi_C ?? '').trim();
  const rawD = String(q.Opsi_D ?? '').trim();

  if (tipe === 'PG') {
    const parts = [
      rawA ? `A. ${rawA}` : '',
      rawB ? `B. ${rawB}` : '',
      rawC ? `C. ${rawC}` : '',
      rawD ? `D. ${rawD}` : '',
    ].filter(Boolean);
    return { opsiA: rawA, opsiB: rawB, opsiC: rawC, opsiD: rawD, lengkap: parts.join('\n') };
  }

  if (tipe === 'PGK') {
    const opts = decodePgkOptions(q);
    return {
      opsiA: opts[0]?.text || rawA,
      opsiB: opts[1]?.text || rawB,
      opsiC: opts[2]?.text || rawC,
      opsiD: opts[3]?.text || rawD,
      lengkap: opts.map((o) => `${o.key}. ${o.text}`).join('\n'),
    };
  }

  if (tipe === 'BS') {
    const stmts = decodeBsStatements(q);
    return {
      opsiA: stmts[0] || rawA,
      opsiB: stmts[1] || rawB,
      opsiC: stmts[2] || rawC,
      opsiD: stmts[3] || rawD,
      lengkap: stmts.map((s, idx) => `${idx + 1}. ${s} [Benar / Salah]`).join('\n'),
    };
  }

  if (tipe === 'Menjodohkan') {
    const { left, right } = decodeMatchingData(q);
    const leftText = left.map((l, idx) => `${idx + 1}. ${l}`).join('\n');
    const rightText = right.map((r) => `${r.letter}. ${r.text}`).join('\n');
    return {
      opsiA: leftText,
      opsiB: rightText,
      opsiC: '',
      opsiD: '',
      lengkap: [
        left.length ? `Premis (Kiri):\n${leftText}` : '',
        right.length ? `Pasangan (Kanan):\n${rightText}` : '',
      ]
        .filter(Boolean)
        .join('\n\n'),
    };
  }

  return { opsiA: '', opsiB: '', opsiC: '', opsiD: '', lengkap: '-' };
}

export function getSoalKeyReadable(q: SoalItem): string {
  const tipe = normalizeAtomicSoalTipe(q.Tipe_Soal);
  const rawKey = String(q.Kunci_Jawaban ?? '').trim();
  if (!rawKey) return '-';

  if (tipe === 'PG') {
    const upper = rawKey.toUpperCase();
    const letter = upper.length === 1 && /[A-D]/.test(upper) ? upper : upper.replace(/[^A-D]/g, '').slice(0, 1);
    if (letter) {
      const optText = String(q[`Opsi_${letter}` as keyof SoalItem] ?? '').trim();
      return optText ? `${letter} (${optText})` : letter;
    }
    return rawKey;
  }

  if (tipe === 'PGK') {
    const norm = normalizePgkKey(rawKey);
    if (!norm) return rawKey;
    const opts = decodePgkOptions(q);
    const optMap = new Map(opts.map((o) => [o.key, o.text]));
    const keys = norm.split(',').filter(Boolean);
    const detail = keys
      .map((k) => (optMap.get(k) ? `${k} (${optMap.get(k)})` : k))
      .join('; ');
    return `${keys.join(', ')}${detail && detail !== keys.join('; ') ? ` — ${detail}` : ''}`;
  }

  if (tipe === 'BS') {
    const stmts = decodeBsStatements(q);
    const norm = normalizeBsKey(rawKey, stmts.length || undefined);
    if (!norm) return rawKey;
    return norm
      .split(',')
      .map((tok, idx) => `${idx + 1}: ${tok === 'B' ? 'Benar' : tok === 'S' ? 'Salah' : tok}`)
      .join(', ');
  }

  if (tipe === 'Menjodohkan') {
    const norm = normalizeMatchingKey(rawKey);
    return norm ? norm.split(',').join(', ') : rawKey;
  }

  return rawKey;
}

function getPrintImageSrc(rawUrl?: string): string {
  const clean = String(rawUrl || '').trim();
  if (!clean) return '';
  if (/^data:image\//i.test(clean)) return clean;
  const candidates = buildDriveImageCandidates(clean);
  return sanitizeSafeUrl(candidates[0] || clean);
}

/**
 * Triggers printing using a hidden transient iframe (`srcdoc`) so it never calls
 * `window.open` (compatible with sandboxed iframes).
 */
export function printHtmlViaIframe(html: string): Promise<void> {
  return new Promise((resolve) => {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      window.setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 2000);
      resolve();
    };

    iframe.onload = () => {
      const win = iframe.contentWindow;
      if (!win) {
        cleanup();
        return;
      }
      const doc = win.document;
      const imgs = Array.from(doc.querySelectorAll('img'));
      const waitForImages = imgs.map(
        (img) =>
          new Promise<void>((res) => {
            if (img.complete) return res();
            const timer = window.setTimeout(res, 2500);
            img.addEventListener('load', () => {
              window.clearTimeout(timer);
              res();
            });
            img.addEventListener('error', () => {
              window.clearTimeout(timer);
              res();
            });
          })
      );

      void Promise.all(waitForImages).then(() => {
        window.setTimeout(() => {
          try {
            win.focus();
            win.print();
          } catch {
            // Ignore print dialog restriction errors gracefully
          } finally {
            cleanup();
          }
        }, 180);
      });
    };

    iframe.srcdoc = html;
    document.body.appendChild(iframe);

    // Hard safety fallback in case onload never fires
    window.setTimeout(cleanup, 10000);
  });
}

function getThemeColors(isGuruMapel?: boolean) {
  if (isGuruMapel) {
    return {
      headerBg: 'FF134E4A',
      subHeaderBg: 'FFF4F7F6',
      subHeaderText: 'FF134E4A',
      accentHex: '#0D9488',
      accentSoft: '#F4F7F6',
      borderHex: '#D8E2DF',
      zebraBg: 'FFF4F7F6',
    };
  }
  return {
    headerBg: 'FF0F172A',
    subHeaderBg: 'FFF1F5F9',
    subHeaderText: 'FF0F172A',
    accentHex: '#2563EB',
    accentSoft: '#F1F5F9',
    borderHex: '#CBD5E1',
    zebraBg: 'FFF8FAFC',
  };
}

function applyThinBorder(cell: ExcelJS.Cell, colorArgb = 'FFCBD5E1') {
  cell.border = {
    top: { style: 'thin', color: { argb: colorArgb } },
    left: { style: 'thin', color: { argb: colorArgb } },
    bottom: { style: 'thin', color: { argb: colorArgb } },
    right: { style: 'thin', color: { argb: colorArgb } },
  };
}

export async function exportBankSoalExcel(
  items: SoalItem[],
  meta: BankSoalExportMeta
): Promise<string> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Portal Belajar & Evaluasi Kelas 5 SD Negeri 1 Dauh Waru';
  wb.created = new Date();

  const colors = getThemeColors(meta.isGuruMapel);
  const tanggal = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const totalBobot = items.reduce((sum, q) => sum + Number(q.Bobot || 1), 0);

  // Sheet 1: Soal_dan_Kisi
  const wsSoal = wb.addWorksheet('Soal_dan_Kisi', {
    views: [{ state: 'frozen', ySplit: 6 }],
  });

  wsSoal.columns = [
    { header: 'No', key: 'no', width: 6 },
    { header: 'ID_Soal', key: 'id', width: 16 },
    { header: 'Mapel', key: 'mapel', width: 18 },
    { header: 'Semester', key: 'semester', width: 13 },
    { header: 'Jenis_Tes', key: 'jenis', width: 11 },
    { header: 'Paket_Soal', key: 'paket', width: 14 },
    { header: 'Status', key: 'status', width: 12 },
    { header: 'Tipe_Soal', key: 'tipe', width: 22 },
    { header: 'Bab_Topik', key: 'bab', width: 18 },
    { header: 'Teks_Bacaan', key: 'wacana', width: 32 },
    { header: 'Pertanyaan', key: 'pertanyaan', width: 42 },
    { header: 'Gambar_URL', key: 'gambar', width: 28 },
    { header: 'Opsi_A', key: 'opsiA', width: 22 },
    { header: 'Opsi_B', key: 'opsiB', width: 22 },
    { header: 'Opsi_C', key: 'opsiC', width: 22 },
    { header: 'Opsi_D', key: 'opsiD', width: 22 },
    { header: 'Opsi_Lengkap', key: 'opsiLengkap', width: 36 },
    { header: 'Bobot', key: 'bobot', width: 9 },
    { header: 'Kisi_Kisi', key: 'kisi', width: 38 },
  ];

  // Insert title & metadata rows above header
  wsSoal.spliceRows(1, 0, [], [], [], [], []);
  wsSoal.mergeCells('A1:S1');
  const titleCell1 = wsSoal.getCell('A1');
  titleCell1.value = 'BANK SOAL & KISI-KISI — KELAS 5 SD NEGERI 1 DAUH WARU';
  titleCell1.font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } };
  titleCell1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: colors.headerBg } };
  titleCell1.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsSoal.getRow(1).height = 28;

  wsSoal.mergeCells('A2:S2');
  const metaCell1 = wsSoal.getCell('A2');
  metaCell1.value = `Mapel: ${meta.mapelLabel}   |   Semester: ${meta.semesterLabel}   |   Jenis Tes: ${meta.jenisTesLabel}   |   Paket: ${meta.paketLabel}   |   Status: ${meta.statusLabel}   |   Tipe: ${meta.tipeLabel}`;
  metaCell1.font = { bold: true, size: 10, color: { argb: colors.subHeaderText } };
  metaCell1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: colors.subHeaderBg } };
  metaCell1.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsSoal.getRow(2).height = 20;

  wsSoal.mergeCells('A3:S3');
  const metaCell2 = wsSoal.getCell('A3');
  metaCell2.value = `Peran: ${meta.roleLabel}   |   Total Soal: ${items.length}   |   Total Bobot: ${totalBobot}   |   Tanggal Ekspor: ${tanggal}`;
  metaCell2.font = { size: 9.5, color: { argb: 'FF475569' } };
  metaCell2.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsSoal.getRow(3).height = 18;

  wsSoal.mergeCells('A4:S4');
  wsSoal.getCell('A4').value =
    'Catatan: Kunci jawaban tersedia pada sheet "Kunci_Jawaban". Format teks bacaan telah dibersihkan dari tag HTML untuk kemudahan cetak/pengolahan.';
  wsSoal.getCell('A4').font = { italic: true, size: 9, color: { argb: 'FF64748B' } };
  wsSoal.getRow(4).height = 16;

  wsSoal.getRow(5).height = 8;

  // Row 6 is header row moved down by spliceRows
  const headerRow1 = wsSoal.getRow(6);
  headerRow1.height = 26;
  headerRow1.eachCell((cell) => {
    cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: colors.headerBg } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    applyThinBorder(cell, 'FF94A3B8');
  });

  items.forEach((q, idx) => {
    const opts = getSoalOptionsSummary(q);
    const wacanaPlain = stripHtmlToPlainText(resolveSoalTeksBacaan(q));
    const bobotNum = Number(q.Bobot || 1);
    const row = wsSoal.addRow({
      no: idx + 1,
      id: String(q.ID_Soal || '-'),
      mapel: getMapelLabel(normalizeMapelCode(q.Mapel)),
      semester: normalizeSemester(q.Semester),
      jenis: normalizeJenisTes(q.Jenis_Tes) || '-',
      paket: normalizePaketSoal(q.Paket_Soal),
      status: isSoalStatusAktif(q.Status) ? 'Aktif' : 'Nonaktif',
      tipe: getSoalTipeLabel(q.Tipe_Soal),
      bab: String(q.Bab_Topik || '-'),
      wacana: wacanaPlain || '-',
      pertanyaan: String(q.Pertanyaan || ''),
      gambar: String(q.Gambar_URL || '').trim() || '-',
      opsiA: opts.opsiA || '-',
      opsiB: opts.opsiB || '-',
      opsiC: opts.opsiC || '-',
      opsiD: opts.opsiD || '-',
      opsiLengkap: opts.lengkap || '-',
      bobot: bobotNum,
      kisi: String(q.Kisi_Kisi || '').trim() || '-',
    });

    row.eachCell((cell, colNumber) => {
      cell.alignment = {
        vertical: 'top',
        horizontal: colNumber === 1 || colNumber === 5 || colNumber === 7 || colNumber === 18 ? 'center' : 'left',
        wrapText: true,
      };
      cell.font = { size: 9.5, color: { argb: 'FF0F172A' } };
      if (idx % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: colors.zebraBg } };
      }
      applyThinBorder(cell);
    });
  });

  const sumRow1 = wsSoal.addRow({
    no: '',
    pertanyaan: `TOTAL (${items.length} BUTIR SOAL)`,
    bobot: totalBobot,
  });
  sumRow1.eachCell((cell, colNumber) => {
    cell.font = { bold: true, size: 10, color: { argb: colors.subHeaderText } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: colors.subHeaderBg } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: colNumber === 18 ? 'center' : 'left',
    };
    applyThinBorder(cell, 'FF94A3B8');
  });
  sumRow1.height = 22;

  // Sheet 2: Kunci_Jawaban
  const wsKunci = wb.addWorksheet('Kunci_Jawaban', {
    views: [{ state: 'frozen', ySplit: 5 }],
  });

  wsKunci.columns = [
    { header: 'No', key: 'no', width: 6 },
    { header: 'ID_Soal', key: 'id', width: 16 },
    { header: 'Mapel', key: 'mapel', width: 18 },
    { header: 'Semester', key: 'semester', width: 13 },
    { header: 'Jenis_Tes', key: 'jenis', width: 11 },
    { header: 'Paket_Soal', key: 'paket', width: 14 },
    { header: 'Status', key: 'status', width: 12 },
    { header: 'Tipe_Soal', key: 'tipe', width: 22 },
    { header: 'Pertanyaan_Ringkas', key: 'pertanyaan', width: 42 },
    { header: 'Kunci_Jawaban', key: 'kunci', width: 38 },
    { header: 'Bobot', key: 'bobot', width: 9 },
    { header: 'Kisi_Kisi', key: 'kisi', width: 36 },
  ];

  wsKunci.spliceRows(1, 0, [], [], [], []);
  wsKunci.mergeCells('A1:L1');
  const titleCell2 = wsKunci.getCell('A1');
  titleCell2.value = 'KUNCI JAWABAN & PEDOMAN SKOR — KELAS 5 SD NEGERI 1 DAUH WARU';
  titleCell2.font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } };
  titleCell2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: colors.headerBg } };
  titleCell2.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsKunci.getRow(1).height = 28;

  wsKunci.mergeCells('A2:L2');
  const metaKunci = wsKunci.getCell('A2');
  metaKunci.value = `Mapel: ${meta.mapelLabel}   |   Semester: ${meta.semesterLabel}   |   Jenis Tes: ${meta.jenisTesLabel}   |   Paket: ${meta.paketLabel}   |   Status: ${meta.statusLabel}`;
  metaKunci.font = { bold: true, size: 10, color: { argb: colors.subHeaderText } };
  metaKunci.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: colors.subHeaderBg } };
  metaKunci.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsKunci.getRow(2).height = 20;

  wsKunci.mergeCells('A3:L3');
  wsKunci.getCell('A3').value = `Peran: ${meta.roleLabel}   |   Total Soal: ${items.length}   |   Total Bobot: ${totalBobot}   |   Tanggal Ekspor: ${tanggal}`;
  wsKunci.getCell('A3').font = { size: 9.5, color: { argb: 'FF475569' } };
  wsKunci.getRow(3).height = 18;
  wsKunci.getRow(4).height = 8;

  const headerRow2 = wsKunci.getRow(5);
  headerRow2.height = 26;
  headerRow2.eachCell((cell) => {
    cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: colors.headerBg } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    applyThinBorder(cell, 'FF94A3B8');
  });

  items.forEach((q, idx) => {
    const qShort = String(q.Pertanyaan || '').replace(/\s+/g, ' ').trim();
    const row = wsKunci.addRow({
      no: idx + 1,
      id: String(q.ID_Soal || '-'),
      mapel: getMapelLabel(normalizeMapelCode(q.Mapel)),
      semester: normalizeSemester(q.Semester),
      jenis: normalizeJenisTes(q.Jenis_Tes) || '-',
      paket: normalizePaketSoal(q.Paket_Soal),
      status: isSoalStatusAktif(q.Status) ? 'Aktif' : 'Nonaktif',
      tipe: getSoalTipeLabel(q.Tipe_Soal),
      pertanyaan: qShort.length > 160 ? `${qShort.slice(0, 157)}...` : qShort,
      kunci: getSoalKeyReadable(q),
      bobot: Number(q.Bobot || 1),
      kisi: String(q.Kisi_Kisi || '').trim() || '-',
    });

    row.eachCell((cell, colNumber) => {
      cell.alignment = {
        vertical: 'top',
        horizontal: colNumber === 1 || colNumber === 5 || colNumber === 7 || colNumber === 11 ? 'center' : 'left',
        wrapText: true,
      };
      cell.font = {
        size: 9.5,
        bold: colNumber === 10,
        color: { argb: colNumber === 10 ? 'FF065F46' : 'FF0F172A' },
      };
      if (idx % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: colors.zebraBg } };
      }
      applyThinBorder(cell);
    });
  });

  const sumRow2 = wsKunci.addRow({
    no: '',
    pertanyaan: `TOTAL SKOR MAKSIMAL (${items.length} BUTIR SOAL)`,
    bobot: totalBobot,
  });
  sumRow2.eachCell((cell, colNumber) => {
    cell.font = { bold: true, size: 10, color: { argb: colors.subHeaderText } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: colors.subHeaderBg } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: colNumber === 11 ? 'center' : 'left',
    };
    applyThinBorder(cell, 'FF94A3B8');
  });
  sumRow2.height = 22;

  const buffer = await wb.xlsx.writeBuffer();
  const fileName = `bank-soal-kunci-${sanitizeFileSlug(meta.mapelLabel)}-${sanitizeFileSlug(
    meta.semesterLabel
  )}-${sanitizeFileSlug(meta.jenisTesLabel)}-${getDateTag()}.xlsx`;
  downloadBlob(
    buffer as ArrayBuffer,
    fileName,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  return fileName;
}

function renderSoalPrintBlock(q: SoalItem, idx: number, includeKey: boolean): string {
  const tipe = normalizeAtomicSoalTipe(q.Tipe_Soal);
  const wacanaRaw = resolveSoalTeksBacaan(q);
  const hasWacana = !isWacanaEmpty(wacanaRaw);
  const wacanaHtml = hasWacana ? sanitizeWacanaHtml(wacanaRaw) : '';
  const imgUrl = getPrintImageSrc(q.Gambar_URL);
  const rawImgLink = sanitizeSafeUrl(toDriveFileOpenUrl(q.Gambar_URL || ''));
  const bobot = Number(q.Bobot || 1);
  const isAktif = isSoalStatusAktif(q.Status);

  let optionsHtml = '';
  if (tipe === 'PG') {
    const opts = (['A', 'B', 'C', 'D'] as const)
      .map((letter) => ({
        letter,
        text: String(q[`Opsi_${letter}` as keyof SoalItem] ?? '').trim(),
      }))
      .filter((o) => o.text !== '');
    const kunciLetter = String(q.Kunci_Jawaban || '').trim().toUpperCase().replace(/[^A-D]/g, '').slice(0, 1);
    optionsHtml = `<div class="options-grid">${opts
      .map((o) => {
        const isCorrect = includeKey && kunciLetter === o.letter;
        return `<div class="opt-item${isCorrect ? ' opt-correct' : ''}"><strong>${o.letter}.</strong> ${escapeHtml(
          o.text
        )}${isCorrect ? ' <span class="key-mark">&#10003;</span>' : ''}</div>`;
      })
      .join('')}</div>`;
  } else if (tipe === 'PGK') {
    const opts = decodePgkOptions(q);
    const keySet = new Set(normalizePgkKey(q.Kunci_Jawaban).split(',').filter(Boolean));
    optionsHtml = `<div class="options-list"><div class="type-hint">Pilih lebih dari satu jawaban yang benar:</div>${opts
      .map((o) => {
        const isCorrect = includeKey && keySet.has(o.key);
        return `<div class="opt-item${isCorrect ? ' opt-correct' : ''}"><span class="checkbox-box">${
          isCorrect ? '&#10003;' : '&nbsp;'
        }</span> <strong>${escapeHtml(o.key)}.</strong> ${escapeHtml(o.text)}</div>`;
      })
      .join('')}</div>`;
  } else if (tipe === 'BS') {
    const stmts = decodeBsStatements(q);
    const keys = normalizeBsKey(q.Kunci_Jawaban, stmts.length || undefined).split(',');
    optionsHtml = `<table class="bs-table">
      <thead><tr><th style="width:36px;">No</th><th>Pernyataan</th><th style="width:68px;">Benar</th><th style="width:68px;">Salah</th></tr></thead>
      <tbody>${stmts
        .map((st, sIdx) => {
          const k = keys[sIdx];
          return `<tr>
            <td style="text-align:center;">${sIdx + 1}</td>
            <td>${escapeHtml(st)}</td>
            <td style="text-align:center;font-weight:bold;color:#065f46;">${includeKey && k === 'B' ? '&#10003;' : ''}</td>
            <td style="text-align:center;font-weight:bold;color:#991b1b;">${includeKey && k === 'S' ? '&#10003;' : ''}</td>
          </tr>`;
        })
        .join('')}</tbody>
    </table>`;
  } else if (tipe === 'Menjodohkan') {
    const { left, right } = decodeMatchingData(q);
    const maxLen = Math.max(left.length, right.length);
    optionsHtml = `<table class="match-table">
      <thead><tr><th style="width:50%;">Kolom A (Premis)</th><th style="width:50%;">Kolom B (Pilihan Pasangan)</th></tr></thead>
      <tbody>${Array.from({ length: maxLen }, (_, i) => {
        const lText = left[i] ? `<strong>${i + 1}.</strong> ${escapeHtml(left[i])} <span class="match-blank">( ... )</span>` : '';
        const rItem = right[i]
          ? `<strong>${escapeHtml(right[i].letter || OPTION_LETTERS[i] || '')}.</strong> ${escapeHtml(right[i].text)}`
          : '';
        return `<tr><td>${lText}</td><td>${rItem}</td></tr>`;
      }).join('')}</tbody>
    </table>`;
  } else if (tipe === 'Jawaban Singkat') {
    optionsHtml = `<div class="answer-short">Jawaban: ________________________________________________</div>`;
  } else if (tipe === 'Uraian') {
    optionsHtml = `<div class="answer-lines"><div></div><div></div><div></div></div>`;
  }

  const teacherMetaHtml = includeKey
    ? `<div class="teacher-meta">
        <div><strong>Kunci Jawaban:</strong> <span class="key-text">${escapeHtml(getSoalKeyReadable(q))}</span></div>
        ${q.Kisi_Kisi ? `<div><strong>Kisi-Kisi:</strong> ${escapeHtml(String(q.Kisi_Kisi))}</div>` : ''}
        <div class="meta-pills">
          <span>ID: ${escapeHtml(q.ID_Soal)}</span>
          <span>Tipe: ${escapeHtml(getSoalTipeLabel(q.Tipe_Soal))}</span>
          <span>Bobot: ${bobot}</span>
          <span>Status: ${isAktif ? 'Aktif' : 'Nonaktif'}</span>
        </div>
      </div>`
    : '';

  return `<div class="question-card">
    <div class="question-row">
      <div class="q-num">${idx + 1}.</div>
      <div class="q-body">
        ${
          !includeKey
            ? `<div class="q-sublabel">${escapeHtml(getSoalTipeLabel(q.Tipe_Soal))} · Bobot ${bobot}</div>`
            : ''
        }
        ${hasWacana ? `<div class="wacana-box">${wacanaHtml}</div>` : ''}
        ${
          imgUrl
            ? `<div class="img-wrap"><img src="${escapeHtml(imgUrl)}" alt="Gambar soal ${idx + 1}" />${
                includeKey && rawImgLink
                  ? `<div class="img-link">Tautan gambar: ${escapeHtml(rawImgLink)}</div>`
                  : ''
              }</div>`
            : ''
        }
        <div class="q-text">${escapeHtml(String(q.Pertanyaan || '')).replace(/\n/g, '<br/>')}</div>
        ${optionsHtml}
        ${teacherMetaHtml}
      </div>
    </div>
  </div>`;
}

export async function printBankSoalDocument(options: {
  items: SoalItem[];
  meta: BankSoalExportMeta;
  mode: 'siswa' | 'guru';
  pengaturan?: PengaturanData;
}): Promise<void> {
  const { items, meta, mode, pengaturan } = options;
  const includeKey = mode === 'guru';
  const kopUri = await fetchKopImageDataUri();
  const colors = getThemeColors(meta.isGuruMapel);
  const tanggal = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const totalBobot = items.reduce((sum, q) => sum + Number(q.Bobot || 1), 0);

  const kopBlock = kopUri
    ? `<div class="kop-img"><img src="${kopUri}" alt="KOP Surat SD Negeri 1 Dauh Waru" /></div>`
    : `<div class="kop-text">
        <div class="kop-sub">Pemerintah Kabupaten Jembrana · Dinas Pendidikan, Kepemudaan dan Olahraga</div>
        <div class="kop-main">SD NEGERI 1 DAUH WARU</div>
        <div class="kop-addr">Jl. Pulau Nusa Ceningan No.11 Kelurahan Dauhwaru</div>
      </div>`;

  const studentIdentityBox = !includeKey
    ? `<div class="identity-box">
        <div><strong>Nama Siswa</strong>: ___________________________</div>
        <div><strong>No. Absen / Kelas</strong>: _______ / Kelas 5</div>
        <div><strong>Tanggal</strong>: ___________________________</div>
        <div><strong>Nilai</strong>: _____________</div>
      </div>`
    : `<div class="doc-badge">DOKUMEN GURU · SOAL, KISI-KISI &amp; KUNCI JAWABAN (${escapeHtml(meta.roleLabel)})</div>`;

  const questionsHtml = items.map((q, idx) => renderSoalPrintBlock(q, idx, includeKey)).join('');

  const summaryTableHtml = includeKey
    ? `<div class="summary-section">
        <h3>REKAPITULASI KISI-KISI &amp; KUNCI JAWABAN</h3>
        <table class="summary-table">
          <thead>
            <tr>
              <th style="width:34px;">No</th>
              <th style="width:92px;">ID Soal</th>
              <th style="width:110px;">Tipe</th>
              <th style="width:46px;">Bobot</th>
              <th>Kunci Jawaban</th>
              <th>Kisi-Kisi</th>
            </tr>
          </thead>
          <tbody>
            ${items
              .map(
                (q, i) => `<tr>
                <td style="text-align:center;">${i + 1}</td>
                <td style="font-family:monospace;font-size:8.5pt;">${escapeHtml(q.ID_Soal || '-')}</td>
                <td>${escapeHtml(getSoalTipeLabel(q.Tipe_Soal))}</td>
                <td style="text-align:center;">${Number(q.Bobot || 1)}</td>
                <td style="font-weight:bold;color:#065f46;">${escapeHtml(getSoalKeyReadable(q))}</td>
                <td>${escapeHtml(String(q.Kisi_Kisi || '-'))}</td>
              </tr>`
              )
              .join('')}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="3" style="text-align:right;font-weight:bold;">Total Bobot</td>
              <td style="text-align:center;font-weight:bold;">${totalBobot}</td>
              <td colspan="2">${items.length} butir soal</td>
            </tr>
          </tfoot>
        </table>
      </div>`
    : '';

  const kepsekNama = pengaturan?.NAMA_KEPSEK || '........................................';
  const kepsekNip = pengaturan?.NIP_KEPSEK ? `NIP. ${pengaturan.NIP_KEPSEK}` : 'NIP. -';
  const guruNama = pengaturan?.NAMA_GURU || '........................................';
  const guruNip = pengaturan?.NIP_GURU ? `NIP. ${pengaturan.NIP_GURU}` : 'NIP. -';

  const ttdHtml = includeKey
    ? `<table class="ttd">
        <tr>
          <td>
            Mengetahui,<br/>Kepala SD Negeri 1 Dauh Waru
            <div class="ttd-space"></div>
            <strong><u>${escapeHtml(kepsekNama)}</u></strong><br/>${escapeHtml(kepsekNip)}
          </td>
          <td>
            Dauh Waru, ${escapeHtml(tanggal)}<br/>${
        meta.isGuruMapel ? 'Guru Mata Pelajaran' : 'Wali Kelas 5'
      }
            <div class="ttd-space"></div>
            <strong><u>${escapeHtml(guruNama)}</u></strong><br/>${escapeHtml(guruNip)}
          </td>
        </tr>
      </table>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(includeKey ? 'Lembar Guru & Kunci' : 'Lembar Soal')} - ${escapeHtml(meta.mapelLabel)}</title>
  <style>
    @page { size: A4; margin: 14mm 14mm 16mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; font-size: 10pt; line-height: 1.45; margin: 0; }
    .kop-img { text-align: center; border-bottom: 2.5px double #0f172a; padding-bottom: 6px; margin-bottom: 12px; }
    .kop-img img { width: 100%; max-height: 115px; object-fit: contain; }
    .kop-text { text-align: center; border-bottom: 2.5px double #0f172a; padding-bottom: 8px; margin-bottom: 12px; font-family: "Times New Roman", serif; }
    .kop-sub { font-size: 9.5pt; text-transform: uppercase; }
    .kop-main { font-size: 14pt; font-weight: bold; }
    .kop-addr { font-size: 9pt; color: #334155; }
    .header-title { text-align: center; margin-bottom: 10px; }
    .header-title h1 { margin: 0; font-size: 13pt; text-transform: uppercase; letter-spacing: 0.4px; }
    .header-title p { margin: 3px 0 0; font-size: 9.5pt; color: #334155; }
    .doc-badge { text-align: center; font-size: 9pt; font-weight: bold; color: ${colors.accentHex}; background: ${colors.accentSoft}; border: 1.5px solid ${colors.borderHex}; padding: 5px 10px; border-radius: 6px; margin-bottom: 12px; }
    .identity-box { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 14px; border: 1px solid #334155; padding: 8px 12px; border-radius: 4px; font-size: 9.5pt; margin-bottom: 14px; }
    .question-card { margin-bottom: 12px; padding-bottom: 10px; border-bottom: 1px dashed #cbd5e1; break-inside: avoid; page-break-inside: avoid; }
    .question-row { display: flex; gap: 8px; align-items: flex-start; }
    .q-num { font-weight: bold; min-width: 22px; }
    .q-body { flex: 1; min-width: 0; }
    .q-sublabel { font-size: 8pt; color: #475569; margin-bottom: 3px; font-weight: bold; text-transform: uppercase; }
    .wacana-box { background: #f8fafc; border-left: 3px solid ${colors.accentHex}; padding: 7px 10px; margin: 4px 0 7px; font-size: 9.5pt; border-radius: 2px; }
    .img-wrap { margin: 6px 0; }
    .img-wrap img { max-width: 320px; max-height: 220px; object-fit: contain; border: 1px solid #cbd5e1; border-radius: 4px; padding: 2px; background: #fff; }
    .img-link { font-size: 7.5pt; color: #475569; word-break: break-all; margin-top: 2px; }
    .q-text { font-size: 10pt; margin-bottom: 6px; }
    .options-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 14px; margin-top: 4px; }
    .options-list { display: flex; flex-direction: column; gap: 4px; margin-top: 4px; }
    .type-hint { font-size: 8.5pt; font-style: italic; color: #475569; }
    .opt-item { font-size: 9.5pt; padding: 2px 4px; border-radius: 3px; }
    .opt-correct { background: #ecfdf5; border: 1px solid #6ee7b7; font-weight: bold; color: #065f46; }
    .key-mark { color: #059669; font-weight: bold; }
    .checkbox-box { display: inline-flex; align-items: center; justify-content: center; width: 13px; height: 13px; border: 1px solid #334155; font-size: 9pt; margin-right: 4px; }
    .bs-table, .match-table, .summary-table { width: 100%; border-collapse: collapse; margin-top: 5px; font-size: 9pt; }
    .bs-table th, .bs-table td, .match-table th, .match-table td, .summary-table th, .summary-table td { border: 1px solid #475569; padding: 4px 6px; vertical-align: top; }
    .bs-table th, .match-table th, .summary-table th { background: #f1f5f9; font-weight: bold; text-align: left; }
    .match-blank { font-family: monospace; color: #475569; }
    .answer-short { margin-top: 8px; font-size: 9.5pt; color: #334155; }
    .answer-lines { margin-top: 6px; }
    .answer-lines div { border-bottom: 1px dotted #475569; height: 19px; }
    .teacher-meta { margin-top: 7px; padding: 6px 9px; background: ${colors.accentSoft}; border: 1px solid ${colors.borderHex}; border-radius: 4px; font-size: 8.7pt; }
    .key-text { color: #065f46; font-weight: bold; }
    .meta-pills { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 3px; font-size: 8pt; color: #475569; }
    .summary-section { margin-top: 18px; page-break-before: auto; break-inside: avoid; }
    .summary-section h3 { font-size: 10.5pt; margin: 0 0 6px; text-transform: uppercase; color: ${colors.accentHex}; }
    table.ttd { width: 100%; margin-top: 24px; border: none; break-inside: avoid; }
    table.ttd td { width: 50%; text-align: center; vertical-align: top; font-size: 9.5pt; }
    .ttd-space { height: 54px; }
  </style>
</head>
<body>
  ${kopBlock}
  <div class="header-title">
    <h1>${includeKey ? 'NASKAH SOAL, KISI-KISI & KUNCI JAWABAN' : 'LEMBAR SOAL EVALUASI PESERTA DIDIK'}</h1>
    <p><strong>${escapeHtml(meta.mapelLabel)}</strong> · ${escapeHtml(meta.semesterLabel)} · Jenis Tes: ${escapeHtml(meta.jenisTesLabel)} · Paket: ${escapeHtml(meta.paketLabel)} · Jumlah: ${items.length} soal (Total Bobot: ${totalBobot})</p>
  </div>
  ${studentIdentityBox}
  <div class="questions-container">${questionsHtml}</div>
  ${summaryTableHtml}
  ${ttdHtml}
</body>
</html>`;

  await printHtmlViaIframe(html);
}

/* ============================================================================
 * MATEMATIKA GASING EXPORT HELPERS
 * ==========================================================================*/

export function buildGasingExportRecords(packages: GasingSoalItem[]): GasingPackageExportRecord[] {
  return packages.map((pkg) => {
    const pkgId = getGasingPackageId(pkg) || String(pkg.ID_Soal || pkg.ID_Paket || '').trim();
    const rawSoal = extractGasingRawSoal(pkg);
    const parsedQuestions = parseGasingQuestions(rawSoal);
    const rawText = formatGasingSoalForEdit(rawSoal);
    return {
      ID_Soal: String(pkg.ID_Soal || pkgId || '-').trim(),
      ID_Paket: pkgId || '-',
      Judul: String(pkg.Judul || `Paket ${pkgId || ''}`).trim(),
      Tahap: String(pkg.Tahap || 'Tahap 1').trim(),
      Semester: normalizeSemester(pkg.Semester || 'Umum'),
      Status: isSoalStatusAktif(pkg.Status) ? 'Aktif' : 'Tidak Aktif',
      Instruksi_Soal: extractGasingInstruksi(pkg) || '',
      Daftar_Soal_10_Plus_1: parsedQuestions,
      Daftar_Soal_Teks: rawText,
    };
  });
}

function getGasingExportBaseName(records: GasingPackageExportRecord[]): string {
  if (records.length === 1) {
    return `gasing-${sanitizeFileSlug(records[0].ID_Soal || records[0].ID_Paket)}-${sanitizeFileSlug(
      records[0].Judul
    )}-${getDateTag()}`;
  }
  return `gasing-paket-terpilih-${records.length}-${getDateTag()}`;
}

export function exportGasingPackagesTxt(packages: GasingSoalItem[]): string {
  const records = buildGasingExportRecords(packages);
  const tanggal = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const sections = records.map((rec, idx) => {
    const soalLines =
      rec.Daftar_Soal_10_Plus_1.length > 0
        ? rec.Daftar_Soal_10_Plus_1.map((q) => {
            const prefix = q.tipe === 'tantangan' ? `★ [Tantangan] ` : `${q.nomor}. `;
            const hint = q.petunjuk ? `\n    Petunjuk: ${q.petunjuk}` : '';
            return `${prefix}${q.soal}${hint}`;
          }).join('\n')
        : rec.Daftar_Soal_Teks || '(Daftar soal masih kosong)';

    return [
      `============================================================`,
      `PAKET ${idx + 1}: ${rec.Judul.toUpperCase()}`,
      `============================================================`,
      `ID_Soal        : ${rec.ID_Soal}`,
      `Tahap          : ${rec.Tahap}`,
      `Semester       : ${rec.Semester}`,
      `Status         : ${rec.Status}`,
      `Instruksi_Soal : ${rec.Instruksi_Soal || '-'}`,
      ``,
      `Daftar_Soal_10_Plus_1 (${rec.Daftar_Soal_10_Plus_1.length} butir):`,
      soalLines,
      ``,
    ].join('\n');
  });

  const header = [
    `MATEMATIKA GASING — KELAS 5 SD NEGERI 1 DAUH WARU`,
    `Tanggal Unduh: ${tanggal} | Total Paket: ${records.length}`,
    ``,
  ].join('\n');

  const fileName = `${getGasingExportBaseName(records)}.txt`;
  downloadBlob(header + sections.join('\n'), fileName, 'text/plain;charset=utf-8;');
  return fileName;
}

export function exportGasingPackagesJson(packages: GasingSoalItem[]): string {
  const records = buildGasingExportRecords(packages);
  const payload = {
    sumber: 'Portal Belajar & Evaluasi Kelas 5 SD Negeri 1 Dauh Waru',
    modul: 'Matematika GASING',
    tanggal_unduh: new Date().toISOString(),
    jumlah_paket: records.length,
    paket: records.map((rec) => ({
      ID_Soal: rec.ID_Soal,
      Judul: rec.Judul,
      Tahap: rec.Tahap,
      Semester: rec.Semester,
      Status: rec.Status,
      Instruksi_Soal: rec.Instruksi_Soal,
      Daftar_Soal_10_Plus_1: rec.Daftar_Soal_10_Plus_1,
    })),
  };

  const fileName = `${getGasingExportBaseName(records)}.json`;
  downloadBlob(JSON.stringify(payload, null, 2), fileName, 'application/json;charset=utf-8;');
  return fileName;
}

export async function printGasingPackagesDocument(
  packages: GasingSoalItem[],
  pengaturan?: PengaturanData
): Promise<void> {
  const records = buildGasingExportRecords(packages);
  const kopUri = await fetchKopImageDataUri();
  const tanggal = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const kopBlock = kopUri
    ? `<div class="kop-img"><img src="${kopUri}" alt="KOP Surat SD Negeri 1 Dauh Waru" /></div>`
    : `<div class="kop-text">
        <div class="kop-sub">Pemerintah Kabupaten Jembrana · Dinas Pendidikan, Kepemudaan dan Olahraga</div>
        <div class="kop-main">SD NEGERI 1 DAUH WARU</div>
        <div class="kop-addr">Jl. Pulau Nusa Ceningan No.11 Kelurahan Dauhwaru</div>
      </div>`;

  const bodySections = records
    .map((rec, idx) => {
      const soalItemsHtml =
        rec.Daftar_Soal_10_Plus_1.length > 0
          ? rec.Daftar_Soal_10_Plus_1.map((q) => {
              const isStar = q.tipe === 'tantangan';
              return `<div class="g-item${isStar ? ' g-star' : ''}">
                <div class="g-num">${isStar ? '&#9733;' : q.nomor}</div>
                <div class="g-content">
                  ${isStar ? '<div class="star-label">SOAL TANTANGAN (★)</div>' : ''}
                  <div class="g-text">${escapeHtml(q.soal).replace(/\n/g, '<br/>')}</div>
                  ${
                    q.petunjuk
                      ? `<div class="g-hint">Petunjuk: ${escapeHtml(q.petunjuk)}</div>`
                      : ''
                  }
                  <div class="g-work-space"></div>
                </div>
              </div>`;
            }).join('')
          : `<p style="color:#64748b;font-style:italic;">Daftar soal pada paket ini masih kosong.</p>`;

      return `<section class="pkg-section${idx > 0 ? ' page-break' : ''}">
        ${kopBlock}
        <div class="title-block">
          <h1>LEMBAR LATIHAN MATEMATIKA GASING</h1>
          <p class="pkg-title">${escapeHtml(rec.Judul)}</p>
        </div>
        <div class="meta-grid">
          <div><strong>ID Soal / Paket</strong>: ${escapeHtml(rec.ID_Soal)}</div>
          <div><strong>Tahap</strong>: ${escapeHtml(rec.Tahap)}</div>
          <div><strong>Semester</strong>: ${escapeHtml(rec.Semester)}</div>
          <div><strong>Jumlah Soal</strong>: ${rec.Daftar_Soal_10_Plus_1.length} butir</div>
        </div>
        <div class="identity-box">
          <div><strong>Nama Siswa</strong>: ___________________________</div>
          <div><strong>No. Absen / Kelas</strong>: _______ / Kelas 5</div>
          <div><strong>Tanggal</strong>: ___________________________</div>
          <div><strong>Nilai Guru</strong>: _____________</div>
        </div>
        ${
          rec.Instruksi_Soal
            ? `<div class="instruksi-box"><strong>Instruksi Soal:</strong> ${escapeHtml(rec.Instruksi_Soal).replace(/\n/g, '<br/>')}</div>`
            : ''
        }
        <div class="g-list">${soalItemsHtml}</div>
        <div class="footer-note">Dicetak pada ${escapeHtml(tanggal)}${
        pengaturan?.NAMA_GURU ? ` · Wali Kelas 5: ${escapeHtml(pengaturan.NAMA_GURU)}` : ''
      }</div>
      </section>`;
    })
    .join('');

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Paket Soal Matematika GASING</title>
  <style>
    @page { size: A4; margin: 14mm 14mm 15mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; font-size: 10pt; line-height: 1.4; margin: 0; }
    .page-break { page-break-before: always; }
    .kop-img { text-align: center; border-bottom: 2.5px double #0f172a; padding-bottom: 6px; margin-bottom: 10px; }
    .kop-img img { width: 100%; max-height: 110px; object-fit: contain; }
    .kop-text { text-align: center; border-bottom: 2.5px double #0f172a; padding-bottom: 8px; margin-bottom: 10px; font-family: "Times New Roman", serif; }
    .kop-sub { font-size: 9pt; text-transform: uppercase; }
    .kop-main { font-size: 14pt; font-weight: bold; }
    .kop-addr { font-size: 9pt; color: #334155; }
    .title-block { text-align: center; margin-bottom: 10px; }
    .title-block h1 { margin: 0; font-size: 13pt; color: #0f766e; letter-spacing: 0.4px; }
    .pkg-title { margin: 3px 0 0; font-size: 11.5pt; font-weight: bold; }
    .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 12px; background: #f0fdfa; border: 1px solid #5eead4; border-radius: 6px; padding: 7px 10px; font-size: 9pt; margin-bottom: 8px; }
    .identity-box { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 12px; border: 1px solid #334155; border-radius: 4px; padding: 7px 10px; font-size: 9pt; margin-bottom: 10px; }
    .instruksi-box { background: #f8fafc; border-left: 3px solid #0d9488; padding: 7px 10px; font-size: 9.2pt; margin-bottom: 12px; }
    .g-list { display: flex; flex-direction: column; gap: 8px; }
    .g-item { display: flex; gap: 10px; align-items: flex-start; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; break-inside: avoid; page-break-inside: avoid; }
    .g-star { background: #FFFBEB; border: 1.5px solid #D97706; }
    .g-num { width: 24px; height: 24px; border-radius: 6px; background: #0f766e; color: #fff; font-weight: bold; font-size: 9.5pt; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .g-star .g-num { background: #0F766E; }
    .g-content { flex: 1; min-width: 0; }
    .star-label { font-size: 8pt; font-weight: bold; color: #b45309; margin-bottom: 2px; }
    .g-text { font-size: 10.5pt; font-weight: bold; color: #0f172a; }
    .g-hint { font-size: 8.5pt; color: #475569; margin-top: 2px; font-style: italic; }
    .g-work-space { height: 28px; border-bottom: 1px dotted #94a3b8; margin-top: 4px; }
    .footer-note { margin-top: 12px; font-size: 8pt; color: #64748b; text-align: right; }
  </style>
</head>
<body>${bodySections}</body>
</html>`;

  await printHtmlViaIframe(html);
}
