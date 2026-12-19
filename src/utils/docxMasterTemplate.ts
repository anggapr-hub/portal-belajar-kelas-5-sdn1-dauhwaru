import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  PageBreak,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { getMapelLabel } from '../constants';
import {
  ATOMIC_SOAL_TYPES,
  AtomicSoalType,
  GABUNGAN_OBJEKTIF_TYPES,
  GABUNGAN_TYPES,
  SoalTipeDropdownValue,
} from './soalTypes';

export type DocxMasterTemplateKind = 'ALL' | SoalTipeDropdownValue;

export interface DocxMasterTemplateOption {
  kind: DocxMasterTemplateKind;
  label: string;
  shortLabel: string;
  description: string;
}

export const DOCX_MASTER_TEMPLATE_OPTIONS: DocxMasterTemplateOption[] = [
  {
    kind: 'ALL',
    label: 'Semua Tipe Lengkap (6 Contoh)',
    shortLabel: 'Semua Tipe',
    description: 'PG, PGK, B/S, Menjodohkan, Jawaban Singkat & Uraian dalam 1 file',
  },
  {
    kind: 'Gabungan',
    label: 'Gabungan (PG + Isian + Uraian)',
    shortLabel: 'Gabungan',
    description: 'Mode paket campuran standar sekolah',
  },
  {
    kind: 'Gabungan Objektif',
    label: 'Gabungan Objektif (PG/PGK/B-S/Jodoh)',
    shortLabel: 'Gab. Objektif',
    description: 'Seluruh tipe penilaian otomatis',
  },
  {
    kind: 'PG',
    label: 'Pilihan Ganda (PG)',
    shortLabel: 'PG',
    description: 'Contoh opsi A–D dengan kunci 1 huruf',
  },
  {
    kind: 'PGK',
    label: 'Pilihan Ganda Kompleks (PGK)',
    shortLabel: 'PGK',
    description: 'Contoh opsi A–E dengan multi-kunci',
  },
  {
    kind: 'BS',
    label: 'Benar / Salah (B/S)',
    shortLabel: 'B/S',
    description: 'Tabel pernyataan dengan kunci B/S per baris',
  },
  {
    kind: 'Menjodohkan',
    label: 'Menjodohkan',
    shortLabel: 'Menjodohkan',
    description: 'Tabel Kolom Kiri ↔ Kolom Kanan + kunci pasangan',
  },
  {
    kind: 'Jawaban Singkat',
    label: 'Jawaban Singkat (Isian)',
    shortLabel: 'Isian',
    description: 'Alternatif kunci dipisah tanda |',
  },
  {
    kind: 'Uraian',
    label: 'Uraian / Essay',
    shortLabel: 'Uraian',
    description: 'Pedoman skor / kata kunci koreksi manual',
  },
];

export interface GenerateDocxMasterOptions {
  kind: DocxMasterTemplateKind;
  mapel: string;
  semester: 'Semester 1' | 'Semester 2';
  jenisTes: 'UH' | 'STS' | 'SAS' | 'SAT';
  paket: string;
  agamaKepercayaan?: string;
  durasiMenit?: number;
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

function getIncludedTypes(kind: DocxMasterTemplateKind): AtomicSoalType[] {
  if (kind === 'ALL') return [...ATOMIC_SOAL_TYPES];
  if (kind === 'Gabungan') return [...GABUNGAN_TYPES];
  if (kind === 'Gabungan Objektif') return [...GABUNGAN_OBJEKTIF_TYPES];
  return [kind];
}

function getSectionTitle(tipe: AtomicSoalType): string {
  switch (tipe) {
    case 'PG':
      return 'PILIHAN GANDA';
    case 'PGK':
      return 'PILIHAN GANDA KOMPLEKS';
    case 'BS':
      return 'BENAR / SALAH';
    case 'Menjodohkan':
      return 'MENJODOHKAN';
    case 'Jawaban Singkat':
      return 'ISIAN / JAWABAN SINGKAT';
    case 'Uraian':
      return 'URAIAN';
  }
}

function getTipeTagToken(tipe: AtomicSoalType): string {
  if (tipe === 'BS') return 'B/S';
  return tipe;
}

function romanNumeral(indexZeroBased: number): string {
  const romans = ['I', 'II', 'III', 'IV', 'V', 'VI'];
  return romans[indexZeroBased] || String(indexZeroBased + 1);
}

function makeShadedCell(
  text: string,
  options?: {
    bold?: boolean;
    fill?: string;
    color?: string;
    size?: number;
    widthPct?: number;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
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
        alignment: options?.align || AlignmentType.LEFT,
        spacing: { before: 0, after: 0 },
        children: [
          new TextRun({
            text,
            bold: Boolean(options?.bold),
            color: options?.color || '0F172A',
            size: options?.size ?? 20, // half-points (20 = 10pt)
            font: 'Calibri',
          }),
        ],
      }),
    ],
  });
}

function buildMetadataTable(opts: GenerateDocxMasterOptions, included: AtomicSoalType[]): Table {
  const modeLabel =
    opts.kind === 'ALL'
      ? 'Semua Tipe (PG/PGK/B-S/Menjodohkan/Isian/Uraian)'
      : opts.kind === 'Gabungan'
      ? 'Gabungan (PG + Isian + Uraian)'
      : opts.kind === 'Gabungan Objektif'
      ? 'Gabungan Objektif (PG + PGK + B/S + Menjodohkan)'
      : included[0];

  const rows: TableRow[] = [
    new TableRow({
      children: [
        makeShadedCell('Mata Pelajaran', { bold: true, fill: 'F1F5F9', widthPct: 22 }),
        makeShadedCell(getMapelLabel(opts.mapel) || opts.mapel, { widthPct: 28 }),
        makeShadedCell('Semester', { bold: true, fill: 'F1F5F9', widthPct: 22 }),
        makeShadedCell(opts.semester, { widthPct: 28 }),
      ],
    }),
    new TableRow({
      children: [
        makeShadedCell('Jenis Tes', { bold: true, fill: 'F1F5F9', widthPct: 22 }),
        makeShadedCell(opts.jenisTes, { widthPct: 28 }),
        makeShadedCell('Paket Soal', { bold: true, fill: 'F1F5F9', widthPct: 22 }),
        makeShadedCell(opts.paket || 'Paket 1', { widthPct: 28 }),
      ],
    }),
    new TableRow({
      children: [
        makeShadedCell('Alokasi Waktu', { bold: true, fill: 'F1F5F9', widthPct: 22 }),
        makeShadedCell(`${opts.durasiMenit && opts.durasiMenit > 0 ? opts.durasiMenit : 60} menit`, {
          widthPct: 28,
        }),
        makeShadedCell('Mode Tipe Soal', { bold: true, fill: 'F1F5F9', widthPct: 22 }),
        makeShadedCell(modeLabel, { widthPct: 28 }),
      ],
    }),
  ];

  if (opts.agamaKepercayaan) {
    rows.push(
      new TableRow({
        children: [
          makeShadedCell('Agama / Kepercayaan', { bold: true, fill: 'F1F5F9', widthPct: 22 }),
          makeShadedCell(opts.agamaKepercayaan, { colSpan: 3 }),
        ],
      })
    );
  }

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows,
  });
}

function buildGuideTable(): Table {
  const tips = [
    '• Pertahankan tabel identitas di atas dan tabel KUNCI JAWABAN di bagian paling bawah agar terpetakan otomatis (2 tahap).',
    '• Anda dapat mencampur beberapa tipe soal dalam satu file dengan menambahkan tag [TIPE: PG], [TIPE: PGK], [TIPE: B/S], [TIPE: Menjodohkan], [TIPE: Jawaban Singkat], atau [TIPE: Uraian] di awal soal (opsional tambah [BOBOT: angka]). Tag ini otomatis dihapus dari tampilan siswa.',
    '• Wacana / bacaan: tulis baris "Wacana untuk soal nomor 1:" (atau rentang seperti "nomor 1–3:") tepat sebelum paragraf bacaan.',
    '• Gambar: sisipkan gambar langsung di atas/dalam soal, atau tulis kata [GAMBAR] agar sistem memberi pengingat unggah gambar terpisah tanpa memblokir impor teks.',
    '• Format kunci: PG = huruf tunggal (A). PGK = multi-huruf (A, C, E). B/S = urut pernyataan (B, S, B). Menjodohkan = pasangan (1-C, 2-A, 3-B). Jawaban Singkat = alternatif dipisah tanda | (mis. termometer|Termometer). Uraian = pedoman skor / kata kunci.',
  ];

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          makeShadedCell('PETUNJUK SINGKAT PENULISAN MASTER SOAL (OTOMATIS DILEWATI SAAT IMPOR)', {
            bold: true,
            fill: 'EEF2FF',
            color: '312E81',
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
            children: tips.map(
              (line) =>
                new Paragraph({
                  spacing: { before: 20, after: 40 },
                  children: [
                    new TextRun({
                      text: line,
                      size: 18,
                      color: '334155',
                      font: 'Calibri',
                    }),
                  ],
                })
            ),
          }),
        ],
      }),
    ],
  });
}

interface AnswerKeyEntry {
  no: number;
  tipeLabel: string;
  kunci: string;
  bobot: number;
}

function appendExampleForType(
  tipe: AtomicSoalType,
  qNo: number,
  bodyChildren: Array<Paragraph | Table>,
  keyEntries: AnswerKeyEntry[]
): void {
  const tag = getTipeTagToken(tipe);

  if (tipe === 'PG') {
    bodyChildren.push(
      new Paragraph({
        spacing: { before: 80, after: 40 },
        children: [
          new TextRun({
            text: `Wacana untuk soal nomor ${qNo}:`,
            bold: true,
            italics: true,
            size: 20,
            color: '334155',
            font: 'Calibri',
          }),
        ],
      }),
      new Paragraph({
        spacing: { before: 0, after: 100 },
        children: [
          new TextRun({
            text: 'Pagi hari di SD Negeri 1 Dauh Waru terasa sangat sejuk dan asri. Para siswa datang lebih awal untuk menyiram tanaman di taman sekolah serta merapikan meja kelas sebelum bel berbunyi.',
            size: 20,
            color: '1E293B',
            font: 'Calibri',
          }),
        ],
      }),
      new Paragraph({
        spacing: { before: 60, after: 60 },
        children: [
          new TextRun({
            text: `${qNo}. [TIPE: ${tag}] [BOBOT: 1] Berdasarkan wacana di atas, suasana pagi hari di SD Negeri 1 Dauh Waru terasa ...`,
            size: 22,
            color: '0F172A',
            font: 'Calibri',
          }),
        ],
      }),
      ...['a. Sejuk dan asri', 'b. Panas dan berdebu', 'c. Gelap dan sunyi', 'd. Ramai kendaraan'].map(
        (opt) =>
          new Paragraph({
            indent: { left: 360 },
            spacing: { before: 20, after: 20 },
            children: [new TextRun({ text: opt, size: 21, color: '0F172A', font: 'Calibri' })],
          })
      )
    );
    keyEntries.push({ no: qNo, tipeLabel: 'PG', kunci: 'A', bobot: 1 });
    return;
  }

  if (tipe === 'PGK') {
    bodyChildren.push(
      new Paragraph({
        spacing: { before: 100, after: 60 },
        children: [
          new TextRun({
            text: `${qNo}. [TIPE: ${tag}] [BOBOT: 2] Manakah pernyataan yang merupakan contoh sikap menjaga kebersihan sekolah? (Pilih lebih dari satu jawaban)`,
            size: 22,
            color: '0F172A',
            font: 'Calibri',
          }),
        ],
      }),
      ...[
        'a. Membuang sampah pada tempatnya',
        'b. Mencoret-coret dinding kelas',
        'c. Mengikuti piket kelas sesuai jadwal',
        'd. Membiarkan meja kelas kotor',
        'e. Menyiram tanaman di halaman sekolah',
      ].map(
        (opt) =>
          new Paragraph({
            indent: { left: 360 },
            spacing: { before: 20, after: 20 },
            children: [new TextRun({ text: opt, size: 21, color: '0F172A', font: 'Calibri' })],
          })
      )
    );
    keyEntries.push({ no: qNo, tipeLabel: 'PGK', kunci: 'A, C, E', bobot: 2 });
    return;
  }

  if (tipe === 'BS') {
    bodyChildren.push(
      new Paragraph({
        spacing: { before: 100, after: 80 },
        children: [
          new TextRun({
            text: `${qNo}. [TIPE: ${tag}] [BOBOT: 2] Tentukan Benar (B) atau Salah (S) untuk setiap pernyataan tentang menjaga lingkungan berikut!`,
            size: 22,
            color: '0F172A',
            font: 'Calibri',
          }),
        ],
      }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              makeShadedCell('No', {
                bold: true,
                fill: 'E2E8F0',
                widthPct: 8,
                align: AlignmentType.CENTER,
              }),
              makeShadedCell('Pernyataan', { bold: true, fill: 'E2E8F0', widthPct: 72 }),
              makeShadedCell('B', {
                bold: true,
                fill: 'E2E8F0',
                widthPct: 10,
                align: AlignmentType.CENTER,
              }),
              makeShadedCell('S', {
                bold: true,
                fill: 'E2E8F0',
                widthPct: 10,
                align: AlignmentType.CENTER,
              }),
            ],
          }),
          new TableRow({
            children: [
              makeShadedCell('1', { align: AlignmentType.CENTER }),
              makeShadedCell('Memilah sampah organik dan anorganik membantu mengurangi pencemaran.'),
              makeShadedCell('', { align: AlignmentType.CENTER }),
              makeShadedCell('', { align: AlignmentType.CENTER }),
            ],
          }),
          new TableRow({
            children: [
              makeShadedCell('2', { align: AlignmentType.CENTER }),
              makeShadedCell('Membiarkan keran air terus menyala adalah perilaku hemat energi.'),
              makeShadedCell('', { align: AlignmentType.CENTER }),
              makeShadedCell('', { align: AlignmentType.CENTER }),
            ],
          }),
          new TableRow({
            children: [
              makeShadedCell('3', { align: AlignmentType.CENTER }),
              makeShadedCell('Menanam pohon di sekitar rumah dapat membuat udara lebih segar.'),
              makeShadedCell('', { align: AlignmentType.CENTER }),
              makeShadedCell('', { align: AlignmentType.CENTER }),
            ],
          }),
        ],
      })
    );
    keyEntries.push({ no: qNo, tipeLabel: 'B/S', kunci: 'B, S, B', bobot: 2 });
    return;
  }

  if (tipe === 'Menjodohkan') {
    bodyChildren.push(
      new Paragraph({
        spacing: { before: 100, after: 80 },
        children: [
          new TextRun({
            text: `${qNo}. [TIPE: ${tag}] [BOBOT: 3] Jodohkanlah daerah pada Kolom Kiri dengan pasangan ibu kota yang tepat pada Kolom Kanan!`,
            size: 22,
            color: '0F172A',
            font: 'Calibri',
          }),
        ],
      }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              makeShadedCell('No', {
                bold: true,
                fill: 'E2E8F0',
                widthPct: 8,
                align: AlignmentType.CENTER,
              }),
              makeShadedCell('Kolom Kiri (Premis)', { bold: true, fill: 'E2E8F0', widthPct: 46 }),
              makeShadedCell('Kolom Kanan (Pilihan)', { bold: true, fill: 'E2E8F0', widthPct: 46 }),
            ],
          }),
          new TableRow({
            children: [
              makeShadedCell('1', { align: AlignmentType.CENTER }),
              makeShadedCell('1. Provinsi Bali'),
              makeShadedCell('A. Bandung'),
            ],
          }),
          new TableRow({
            children: [
              makeShadedCell('2', { align: AlignmentType.CENTER }),
              makeShadedCell('2. Provinsi Jawa Barat'),
              makeShadedCell('B. Surabaya'),
            ],
          }),
          new TableRow({
            children: [
              makeShadedCell('3', { align: AlignmentType.CENTER }),
              makeShadedCell('3. Provinsi Jawa Timur'),
              makeShadedCell('C. Denpasar'),
            ],
          }),
        ],
      })
    );
    keyEntries.push({ no: qNo, tipeLabel: 'Menjodohkan', kunci: '1-C, 2-A, 3-B', bobot: 3 });
    return;
  }

  if (tipe === 'Jawaban Singkat') {
    bodyChildren.push(
      new Paragraph({
        spacing: { before: 100, after: 60 },
        children: [
          new TextRun({
            text: `${qNo}. [TIPE: ${tag}] [BOBOT: 2] Alat yang digunakan untuk mengukur suhu badan disebut ...`,
            size: 22,
            color: '0F172A',
            font: 'Calibri',
          }),
        ],
      })
    );
    keyEntries.push({
      no: qNo,
      tipeLabel: 'Jawaban Singkat',
      kunci: 'termometer|Termometer|termometer suhu',
      bobot: 2,
    });
    return;
  }

  // Uraian
  bodyChildren.push(
    new Paragraph({
      spacing: { before: 100, after: 60 },
      children: [
        new TextRun({
          text: `${qNo}. [TIPE: ${tag}] [BOBOT: 4] Jelaskan 2 manfaat menghemat penggunaan air bersih di lingkungan rumah dan sekolah!`,
          size: 22,
          color: '0F172A',
          font: 'Calibri',
        }),
      ],
    })
  );
  keyEntries.push({
    no: qNo,
    tipeLabel: 'Uraian',
    kunci:
      'Skor 4 jika menyebutkan 2 manfaat logis (menjaga ketersediaan air bersih dan menghemat biaya listrik/air); skor 2 jika menyebutkan 1 manfaat.',
    bobot: 4,
  });
}

export async function buildMasterDocxDocument(opts: GenerateDocxMasterOptions): Promise<Document> {
  const included = getIncludedTypes(opts.kind);
  const bodyChildren: Array<Paragraph | Table> = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 40 },
      children: [
        new TextRun({
          text: 'MASTER NASKAH SOAL & KUNCI JAWABAN',
          bold: true,
          size: 30,
          color: '1E1B4B',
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
    buildMetadataTable(opts, included),
    new Paragraph({ spacing: { before: 140, after: 0 }, children: [] }),
    buildGuideTable(),
    new Paragraph({ spacing: { before: 180, after: 0 }, children: [] }),
  ];

  const keyEntries: AnswerKeyEntry[] = [];
  let qNo = 1;

  included.forEach((tipe, idx) => {
    bodyChildren.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: idx === 0 ? 60 : 200, after: 80 },
        children: [
          new TextRun({
            text: `${romanNumeral(idx)}. ${getSectionTitle(tipe)}`,
            bold: true,
            size: 23,
            color: '312E81',
            font: 'Calibri',
          }),
        ],
      })
    );
    appendExampleForType(tipe, qNo, bodyChildren, keyEntries);
    qNo += 1;
  });

  // Bottom isolated KUNCI JAWABAN table (100% compatible with Stage 0 parser isolation)
  bodyChildren.push(
    new Paragraph({
      children: [new PageBreak()],
    }),
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 140 },
      children: [
        new TextRun({
          text: 'KUNCI JAWABAN',
          bold: true,
          size: 26,
          color: '0F172A',
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 160 },
      children: [
        new TextRun({
          text: `${getMapelLabel(opts.mapel) || opts.mapel} · ${opts.semester} · ${opts.jenisTes} · ${opts.paket || 'Paket 1'}`,
          size: 19,
          color: '475569',
          font: 'Calibri',
        }),
      ],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeShadedCell('No', {
              bold: true,
              fill: '312E81',
              color: 'FFFFFF',
              widthPct: 8,
              align: AlignmentType.CENTER,
            }),
            makeShadedCell('Tipe', {
              bold: true,
              fill: '312E81',
              color: 'FFFFFF',
              widthPct: 18,
              align: AlignmentType.CENTER,
            }),
            makeShadedCell('Kunci Jawaban / Pedoman Skor', {
              bold: true,
              fill: '312E81',
              color: 'FFFFFF',
              widthPct: 62,
            }),
            makeShadedCell('Bobot', {
              bold: true,
              fill: '312E81',
              color: 'FFFFFF',
              widthPct: 12,
              align: AlignmentType.CENTER,
            }),
          ],
        }),
        ...keyEntries.map(
          (entry) =>
            new TableRow({
              children: [
                makeShadedCell(String(entry.no), { align: AlignmentType.CENTER }),
                makeShadedCell(entry.tipeLabel, { bold: true, align: AlignmentType.CENTER }),
                makeShadedCell(entry.kunci),
                makeShadedCell(String(entry.bobot), { align: AlignmentType.CENTER }),
              ],
            })
        ),
      ],
    })
  );

  return new Document({
    creator: 'Portal Belajar & Evaluasi Kelas 5 SD Negeri 1 Dauh Waru',
    title: `Master Soal ${opts.kind} - ${getMapelLabel(opts.mapel) || opts.mapel}`,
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

export async function generateMasterDocxBlob(opts: GenerateDocxMasterOptions): Promise<Blob> {
  const doc = await buildMasterDocxDocument(opts);
  return Packer.toBlob(doc);
}

export function buildMasterDocxFileName(opts: GenerateDocxMasterOptions): string {
  const safeMapel = (opts.mapel || 'soal').replace(/[^a-zA-Z0-9_-]/g, '');
  const safeSem = (opts.semester || 'S1').replace(/\s+/g, '');
  const safeKind = String(opts.kind).replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `master-soal-kunci-${safeKind}-${safeMapel}-${safeSem}.docx`;
}
