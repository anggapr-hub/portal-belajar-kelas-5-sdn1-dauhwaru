import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { getMapelLabel } from '../constants';

export interface GenerateMasterMateriDocxOptions {
  mapel: string;
  semester: 'Semester 1' | 'Semester 2';
  topik?: string;
  kodeMateri?: string;
}

const THIN_BORDER = {
  style: BorderStyle.SINGLE,
  size: 4,
  color: 'CBD5E1',
};

const CELL_BORDERS = {
  top: THIN_BORDER,
  bottom: THIN_BORDER,
  left: THIN_BORDER,
  right: THIN_BORDER,
};

// Minimal valid 1x1 PNG fallback for non-DOM environments
const FALLBACK_PNG_BYTES = Uint8Array.from([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0,
  0, 0, 144, 119, 83, 222, 0, 0, 0, 12, 73, 68, 65, 84, 8, 215, 99, 248, 207, 192, 0, 0, 3, 1, 1,
  0, 24, 221, 141, 176, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
]);

async function createSampleIllustrationPng(params: {
  label: string;
  title: string;
  subtitle: string;
  accentHex: string;
  bgHex: string;
  badgeHex: string;
}): Promise<Uint8Array> {
  if (typeof document === 'undefined') return FALLBACK_PNG_BYTES;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 760;
    canvas.height = 300;
    const ctx = canvas.getContext('2d');
    if (!ctx) return FALLBACK_PNG_BYTES;

    // Background card
    ctx.fillStyle = params.bgHex;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Outer accent border
    ctx.strokeStyle = params.accentHex;
    ctx.lineWidth = 6;
    ctx.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);

    // Left decorative illustration band
    ctx.fillStyle = params.accentHex;
    ctx.fillRect(28, 28, 16, canvas.height - 56);

    // Simple visual badge pill
    ctx.fillStyle = params.badgeHex;
    ctx.fillRect(68, 50, 210, 40);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(params.label, 86, 77);

    // Title
    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(params.title, 68, 150);

    // Subtitle
    ctx.fillStyle = '#334155';
    ctx.font = '22px sans-serif';
    ctx.fillText(params.subtitle, 68, 196);

    // Hint footer
    ctx.fillStyle = '#64748B';
    ctx.font = 'italic 18px sans-serif';
    ctx.fillText('Ganti gambar ini dengan foto/diagram materi asli langsung di Microsoft Word.', 68, 248);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png')
    );
    if (!blob) return FALLBACK_PNG_BYTES;
    return new Uint8Array(await blob.arrayBuffer());
  } catch {
    return FALLBACK_PNG_BYTES;
  }
}

function makeCell(
  text: string,
  options?: {
    bold?: boolean;
    fill?: string;
    color?: string;
    size?: number;
    widthPct?: number;
    colSpan?: number;
  }
): TableCell {
  return new TableCell({
    ...(options?.colSpan ? { columnSpan: options.colSpan } : {}),
    ...(options?.widthPct
      ? { width: { size: options.widthPct, type: WidthType.PERCENTAGE } }
      : {}),
    borders: CELL_BORDERS,
    shading: options?.fill
      ? { type: ShadingType.CLEAR, color: 'auto', fill: options.fill }
      : undefined,
    margins: { top: 80, bottom: 80, left: 120, right: 120 },
    children: [
      new Paragraph({
        spacing: { before: 0, after: 0 },
        children: [
          new TextRun({
            text,
            bold: Boolean(options?.bold),
            color: options?.color || '0F172A',
            size: options?.size ?? 20,
            font: 'Calibri',
          }),
        ],
      }),
    ],
  });
}

export async function buildMasterMateriDocxDocument(
  opts: GenerateMasterMateriDocxOptions
): Promise<Document> {
  const mapelLabel = getMapelLabel(opts.mapel) || opts.mapel;
  const prefix = (opts.mapel || 'MTR').replace(/[^a-zA-Z0-9]/g, '').slice(0, 3).toUpperCase() || 'MTR';
  const semTag = opts.semester === 'Semester 2' ? 'S2' : 'S1';
  const sampleKode = opts.kodeMateri?.trim() || `MTR-${prefix}-${semTag}-01`;
  const sampleTopik = opts.topik?.trim() || 'Bab 1 Ekosistem dan Lingkungan';

  const [img1Bytes, img2Bytes] = await Promise.all([
    createSampleIllustrationPng({
      label: 'CONTOH GAMBAR 1',
      title: 'Komponen Biotik & Abiotik',
      subtitle: 'Letakkan gambar ini tepat sebelum/sesudah penjelasan Bagian 1',
      accentHex: '#0284C7',
      bgHex: '#F0F9FF',
      badgeHex: '#0369A1',
    }),
    createSampleIllustrationPng({
      label: 'CONTOH GAMBAR 2',
      title: 'Alur Rantai Makanan',
      subtitle: 'Letakkan gambar ini tepat pada penjelasan Bagian 2',
      accentHex: '#059669',
      bgHex: '#ECFDF5',
      badgeHex: '#047857',
    }),
  ]);

  const metaTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          makeCell('Kode/ID Materi', { bold: true, fill: 'F1F5F9', widthPct: 24 }),
          makeCell(sampleKode, { widthPct: 26 }),
          makeCell('Semester', { bold: true, fill: 'F1F5F9', widthPct: 22 }),
          makeCell(opts.semester, { widthPct: 28 }),
        ],
      }),
      new TableRow({
        children: [
          makeCell('Mata Pelajaran', { bold: true, fill: 'F1F5F9', widthPct: 24 }),
          makeCell(mapelLabel, { widthPct: 26 }),
          makeCell('Topik / Bab', { bold: true, fill: 'F1F5F9', widthPct: 22 }),
          makeCell(sampleTopik, { widthPct: 28 }),
        ],
      }),
      new TableRow({
        children: [
          makeCell('Judul Materi', { bold: true, fill: 'F1F5F9', widthPct: 24 }),
          makeCell(`Mengenal ${sampleTopik.replace(/^Bab\s*\d+\s*/i, '')} di Sekitar Kita`, {
            colSpan: 3,
          }),
        ],
      }),
      new TableRow({
        children: [
          makeCell('Ringkasan Materi', { bold: true, fill: 'F1F5F9', widthPct: 24 }),
          makeCell(
            'Ringkasan singkat mengenai pengertian ekosistem, perbedaan komponen biotik dan abiotik, serta alur rantai makanan sederhana yang menjaga keseimbangan alam.',
            { colSpan: 3 }
          ),
        ],
      }),
      new TableRow({
        children: [
          makeCell('Tautan Video YouTube', { bold: true, fill: 'F1F5F9', widthPct: 24 }),
          makeCell('', { colSpan: 3 }),
        ],
      }),
    ],
  });

  const guideTips = [
    '• Isi tabel identitas di atas agar Kode/ID Materi, Topik/Bab, Judul Materi, dan Ringkasan terisi otomatis saat file diimpor.',
    '• Penempatan gambar: letakkan setiap gambar langsung di dalam sub-bab atau di dekat paragraf penjelasannya (inline / "In Line with Text" di Word). Hindari fitur text box mengambang agar urutan Gambar 1 + penjelasannya dan Gambar 2 + penjelasannya tetap tepat.',
    '• Gunakan format gambar standar PNG atau JPG. Jika memakai gambar vektor lama (WMF/EMF) atau ingin melampirkan file asli ke Google Drive, tulis penanda [GAMBAR] agar sistem memberi pengingat.',
    '• Anda dapat menambahkan sub-bab sebanyak yang diperlukan (Bagian 3, Bagian 4, dst.). Paragraf penjelasan panjang di bawah tiap sub-bab akan dibaca berurutan sesuai dokumen.',
  ];

  const guideTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          makeCell('PETUNJUK SINGKAT PENULISAN MASTER MATERI (OTOMATIS DILEWATI SAAT IMPOR)', {
            bold: true,
            fill: 'E0F2FE',
            color: '0C4A6E',
            size: 19,
          }),
        ],
      }),
      new TableRow({
        children: [
          new TableCell({
            borders: CELL_BORDERS,
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F8FAFC' },
            margins: { top: 80, bottom: 80, left: 140, right: 140 },
            children: guideTips.map(
              (line) =>
                new Paragraph({
                  spacing: { before: 20, after: 40 },
                  children: [
                    new TextRun({ text: line, size: 18, color: '334155', font: 'Calibri' }),
                  ],
                })
            ),
          }),
        ],
      }),
    ],
  });

  const bodyChildren: Array<Paragraph | Table> = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 40 },
      children: [
        new TextRun({
          text: 'MASTER MATERI PEMBELAJARAN',
          bold: true,
          size: 30,
          color: '0C4A6E',
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 180 },
      children: [
        new TextRun({
          text: 'PORTAL BELAJAR & EVALUASI KELAS 5 · SD NEGERI 1 DAUH WARU',
          bold: true,
          size: 20,
          color: '475569',
          font: 'Calibri',
        }),
      ],
    }),
    metaTable,
    new Paragraph({ spacing: { before: 140, after: 0 }, children: [] }),
    guideTable,

    // Sub-bab 1 + Gambar 1 + Penjelasan Panjang
    new Paragraph({
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 260, after: 100 },
      children: [
        new TextRun({
          text: 'A. Pengertian dan Komponen Ekosistem',
          bold: true,
          size: 24,
          color: '0369A1',
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 60, after: 40 },
      children: [
        new ImageRun({
          type: 'png',
          data: img1Bytes,
          transformation: { width: 480, height: 190 },
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 100 },
      children: [
        new TextRun({
          text: 'Gambar 1: Contoh ilustrasi komponen biotik dan abiotik dalam ekosistem.',
          italics: true,
          size: 19,
          color: '475569',
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      spacing: { before: 40, after: 100 },
      children: [
        new TextRun({
          text: 'Ekosistem adalah hubungan timbal balik antara makhluk hidup (komponen biotik) dan benda tak hidup (komponen abiotik) di suatu lingkungan. Di sekitar SD Negeri 1 Dauh Waru, kita dapat mengamati ekosistem taman sekolah yang terdiri dari tanaman berbunga, kupu-kupu, semut, serta tanah dan sinar matahari yang membantu tumbuhan tumbuh subur.',
          size: 22,
          color: '0F172A',
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      spacing: { before: 0, after: 100 },
      children: [
        new TextRun({
          text: 'Komponen biotik meliputi tumbuhan sebagai produsen, hewan sebagai konsumen, serta jamur dan bakteri sebagai pengurai. Sementara itu, komponen abiotik mencakup cahaya matahari, air, udara, suhu, serta mineral di dalam tanah. Kedua komponen ini saling memengaruhi sehingga perubahan pada satu unsur dapat berdampak pada keseluruhan lingkungan.',
          size: 22,
          color: '0F172A',
          font: 'Calibri',
        }),
      ],
    }),

    // Sub-bab 2 + Gambar 2 + Penjelasan Panjang
    new Paragraph({
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 220, after: 100 },
      children: [
        new TextRun({
          text: 'B. Hubungan Rantai Makanan di Alam',
          bold: true,
          size: 24,
          color: '047857',
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 60, after: 40 },
      children: [
        new ImageRun({
          type: 'png',
          data: img2Bytes,
          transformation: { width: 480, height: 190 },
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 100 },
      children: [
        new TextRun({
          text: 'Gambar 2: Contoh alur perpindahan energi pada rantai makanan sederhana.',
          italics: true,
          size: 19,
          color: '475569',
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      spacing: { before: 40, after: 100 },
      children: [
        new TextRun({
          text: 'Rantai makanan merupakan peristiwa makan dan dimakan antarmakhluk hidup dalam urutan tertentu untuk memperoleh energi. Pada ekosistem sawah di desa kita, padi berperan sebagai produsen yang dimakan oleh belalang sebagai konsumen tingkat pertama. Selanjutnya, belalang dimakan oleh katak, katak dimakan oleh ular, dan ular dimakan oleh burung elang.',
          size: 22,
          color: '0F172A',
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      spacing: { before: 0, after: 100 },
      children: [
        new TextRun({
          text: 'Apabila salah satu anggota dalam rantai makanan jumlahnya berkurang drastis atau punah, keseimbangan ekosistem dapat terganggu. Oleh karena itu, menjaga kelestarian tumbuhan, kebersihan air, dan habitat hewan di lingkungan sekitar merupakan tanggung jawab kita bersama agar alam tetap lestari.',
          size: 22,
          color: '0F172A',
          font: 'Calibri',
        }),
      ],
    }),
  ];

  return new Document({
    creator: 'Portal Belajar & Evaluasi Kelas 5 SD Negeri 1 Dauh Waru',
    title: `Master Materi - ${mapelLabel}`,
    sections: [
      {
        properties: {
          page: {
            margin: { top: 900, right: 900, bottom: 900, left: 900 },
          },
        },
        children: bodyChildren,
      },
    ],
  });
}

export async function generateMasterMateriDocxBlob(
  opts: GenerateMasterMateriDocxOptions
): Promise<Blob> {
  const doc = await buildMasterMateriDocxDocument(opts);
  return Packer.toBlob(doc);
}

export function buildMasterMateriDocxFileName(opts: GenerateMasterMateriDocxOptions): string {
  const safeMapel = (opts.mapel || 'materi').replace(/[^a-zA-Z0-9_-]/g, '');
  const safeSem = (opts.semester || 'S1').replace(/\s+/g, '');
  return `master-materi-${safeMapel}-${safeSem}.docx`;
}
