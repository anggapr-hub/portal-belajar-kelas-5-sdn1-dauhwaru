import ExcelJS from 'exceljs';
import { getMapelLabel } from '../constants';
import {
  renderDayaSerapBarChartPng,
  renderKetuntasanPieChartPng,
} from './analisisChartImages';
import {
  deduplicateLogEvaluasi,
  getKktpForMapel,
  isNonPgTipe,
  isSoalStatusAktif,
  normalizeJenisTes,
  normalizeMapelCode,
  normalizePaketSoal,
  normalizeSemester,
  parseDetailJawaban,
} from '../services/gasApi';
import {
  DetailJawabanItem,
  LogEvaluasiItem,
  PengaturanData,
  RaportRow,
  SoalItem,
} from '../types';

export type AnalisisJenisFilter = 'SEMUA' | 'UH' | 'STS' | 'SAS' | 'SAT';
export type AnalisisSemesterFilter = 'Semua' | 'Semester 1' | 'Semester 2';

export interface AnalisisQuestionDescriptor {
  key: string;
  idSoal: string;
  group: 'PG' | 'IS' | 'UR';
  numberInGroup: number;
  shortLabel: string;
  pertanyaan: string;
  indikator: string;
  bobot: number;
}

export interface AnalisisItemStat extends AnalisisQuestionDescriptor {
  attemptedCount: number;
  totalScore: number;
  avgScore: number;
  dayaSerapRatio: number; // 0..1
  dayaSerapPct: number; // 0..100
  tingkatKesukaran: 'Mudah' | 'Sedang' | 'Sukar' | 'Belum Ada Data';
}

export interface AnalisisStudentMatrixRow {
  no: number;
  absen: string;
  nisn: string;
  nama: string;
  hasAttempt: boolean;
  scoresByQuestionKey: Record<string, number | null>;
  subtotalPg: number | null;
  subtotalIs: number | null;
  subtotalUr: number | null;
  totalSkor: number | null;
  nilaiAkhir: number | null;
  predikat: 'A' | 'B' | 'C' | 'D' | '-';
  ketuntasan: 'Tuntas' | 'Belum Tuntas' | '-';
  tindakLanjut: 'Pengayaan' | 'Remedial' | '-';
}

export interface AnalisisPackageComputation {
  questionsPg: AnalisisQuestionDescriptor[];
  questionsIs: AnalisisQuestionDescriptor[];
  questionsUr: AnalisisQuestionDescriptor[];
  allQuestions: AnalisisQuestionDescriptor[];
  totalBobotMax: number;
  studentRows: AnalisisStudentMatrixRow[];
  itemStats: AnalisisItemStat[];
  filledCount: number;
  avgNilaiAkhir: number;
  maxNilaiAkhir: number;
  minNilaiAkhir: number;
  tuntasCount: number;
  belumTuntasCount: number;
  passRatePct: number;
  predikatCounts: Record<'A' | 'B' | 'C' | 'D', number>;
}

export function isOfficialEvaluasiRecord(row: LogEvaluasiItem): boolean {
  const j = normalizeJenisTes(row.Jenis_Tes || '').toUpperCase();
  const m = normalizeMapelCode(row.Mapel || '');
  if (j.includes('GASING') || m.includes('GASING')) return false;
  return j === 'UH' || j === 'STS' || j === 'SAS' || j === 'SAT';
}

export function normalizeOfficialJenis(raw: string): 'UH' | 'STS' | 'SAS' | 'SAT' | null {
  const upper = normalizeJenisTes(raw).toUpperCase();
  if (upper.includes('STS') || upper.includes('PTS')) return 'STS';
  if (upper.includes('SAS') || upper.includes('PAS')) return 'SAS';
  if (upper.includes('SAT') || upper.includes('PAT')) return 'SAT';
  if (upper.includes('UH') || upper.includes('ULANGAN')) return 'UH';
  return null;
}

export function isEvaluasiNumericReady(row: LogEvaluasiItem): boolean {
  const statusStr = String(row.Status_Koreksi || '').trim().toLowerCase();
  if (statusStr.includes('sudah dikoreksi')) return true;
  const details = parseDetailJawaban(row.Detail_Jawaban);
  const hasNonPg = details.some((d) => isNonPgTipe(d.tipe));
  if (hasNonPg) {
    const stillPending =
      statusStr.includes('menunggu') ||
      details.some((d) => isNonPgTipe(d.tipe) && (d.benar === null || d.benar === undefined));
    if (stillPending) {
      return false;
    }
  } else if (statusStr.includes('menunggu')) {
    return false;
  }
  const n = Number(row.Skor);
  return !Number.isNaN(n) && Number.isFinite(n);
}

export function classifyQuestionGroup(rawTipe: string): 'PG' | 'IS' | 'UR' {
  const t = String(rawTipe || '').toLowerCase();
  if (!isNonPgTipe(t)) return 'PG';
  if (t.includes('isian') || t.includes('singkat')) return 'IS';
  return 'UR';
}

export function computePredikat(nilai: number, kktp: number): 'A' | 'B' | 'C' | 'D' {
  if (nilai >= 90) return 'A';
  if (nilai >= kktp) return 'B';
  if (nilai >= 60) return 'C';
  return 'D';
}

function normPersonName(name: string): string {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function pickStr(obj: Record<string, unknown>, keys: string[]): string {
  for (const k of keys) {
    const v = obj[k];
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      return String(v).trim();
    }
  }
  return '';
}

export interface BuildAnalisisMatrixParams {
  soal: SoalItem[];
  logEvaluasi: LogEvaluasiItem[];
  siswa?: Array<Record<string, unknown>>;
  kktp: number;
  filterSemester: AnalisisSemesterFilter;
  filterMapel: string;
  filterJenis: AnalisisJenisFilter;
  filterPaket: string;
  includeRosterEmptyStudents?: boolean;
}

export function buildAnalisisPackageMatrix(
  params: BuildAnalisisMatrixParams
): AnalisisPackageComputation {
  const {
    soal,
    logEvaluasi,
    siswa = [],
    kktp,
    filterSemester,
    filterMapel,
    filterJenis,
    filterPaket,
    includeRosterEmptyStudents = true,
  } = params;

  const filteredLogs = deduplicateLogEvaluasi(logEvaluasi).filter((row) => {
    if (!isOfficialEvaluasiRecord(row)) return false;
    if (filterSemester !== 'Semua' && normalizeSemester(row.Semester) !== filterSemester) {
      return false;
    }
    if (
      filterMapel !== 'Semua' &&
      normalizeMapelCode(row.Mapel) !== normalizeMapelCode(filterMapel)
    ) {
      return false;
    }
    if (filterJenis !== 'SEMUA') {
      const j = normalizeOfficialJenis(row.Jenis_Tes || '');
      if (j !== filterJenis) return false;
    }
    if (filterPaket !== 'Semua') {
      if (normalizePaketSoal(row.Paket_Soal) !== normalizePaketSoal(filterPaket)) {
        return false;
      }
    }
    return true;
  });

  // 1. Collect matching questions from Bank Soal (prioritize Aktif, fallback to all matching)
  const matchingSoalAll = soal.filter((s) => {
    if (!String(s.Pertanyaan || '').trim()) return false;
    if (filterSemester !== 'Semua' && normalizeSemester(s.Semester) !== filterSemester) {
      return false;
    }
    if (filterMapel !== 'Semua' && normalizeMapelCode(s.Mapel) !== normalizeMapelCode(filterMapel)) {
      return false;
    }
    if (filterJenis !== 'SEMUA') {
      const j = normalizeOfficialJenis(s.Jenis_Tes || '');
      if (j !== filterJenis) return false;
    }
    if (filterPaket !== 'Semua') {
      if (normalizePaketSoal(s.Paket_Soal) !== normalizePaketSoal(filterPaket)) {
        return false;
      }
    }
    return true;
  });

  const activeMatchingSoal = matchingSoalAll.filter((s) => isSoalStatusAktif(s.Status));
  const bankQuestions = activeMatchingSoal.length > 0 ? activeMatchingSoal : matchingSoalAll;

  // Build ordered descriptor list from bankQuestions + any missing items appearing in Detail_Jawaban
  const rawDescriptors: Array<{
    key: string;
    idSoal: string;
    group: 'PG' | 'IS' | 'UR';
    pertanyaan: string;
    indikator: string;
    bobot: number;
  }> = [];
  const seenKeySet = new Set<string>();

  const registerQuestion = (
    idSoal: string,
    rawTipe: string,
    pertanyaan: string,
    indikator: string,
    bobot: number
  ) => {
    const cleanId = String(idSoal || '').trim();
    const normQ = normPersonName(pertanyaan);
    const key = cleanId ? `id:${cleanId}` : `q:${normQ}`;
    if (!key || key === 'q:' || seenKeySet.has(key)) return;
    seenKeySet.add(key);
    rawDescriptors.push({
      key,
      idSoal: cleanId || `SOAL-${rawDescriptors.length + 1}`,
      group: classifyQuestionGroup(rawTipe),
      pertanyaan: String(pertanyaan || '').trim(),
      indikator: String(indikator || '').trim(),
      bobot: Math.max(0.5, Number(bobot || 1) || 1),
    });
  };

  bankQuestions.forEach((q) => {
    registerQuestion(q.ID_Soal, q.Tipe_Soal, q.Pertanyaan, q.Kisi_Kisi || '', Number(q.Bobot || 1));
  });

  filteredLogs.forEach((row) => {
    const details = parseDetailJawaban(row.Detail_Jawaban);
    details.forEach((d, idx) => {
      const fallbackId = String(d.idSoal || '').trim() || `ITEM-${idx + 1}`;
      registerQuestion(fallbackId, d.tipe, d.pertanyaan, '', Number(d.bobot || 1));
    });
  });

  const pgRaw = rawDescriptors.filter((q) => q.group === 'PG');
  const isRaw = rawDescriptors.filter((q) => q.group === 'IS');
  const urRaw = rawDescriptors.filter((q) => q.group === 'UR');

  const questionsPg: AnalisisQuestionDescriptor[] = pgRaw.map((q, idx) => ({
    ...q,
    numberInGroup: idx + 1,
    shortLabel: `PG ${idx + 1}`,
  }));
  const questionsIs: AnalisisQuestionDescriptor[] = isRaw.map((q, idx) => ({
    ...q,
    numberInGroup: idx + 1,
    shortLabel: `IS ${idx + 1}`,
  }));
  const questionsUr: AnalisisQuestionDescriptor[] = urRaw.map((q, idx) => ({
    ...q,
    numberInGroup: idx + 1,
    shortLabel: `UR ${idx + 1}`,
  }));

  const allQuestions = [...questionsPg, ...questionsIs, ...questionsUr];
  const totalBobotMax = allQuestions.reduce((acc, q) => acc + q.bobot, 0);

  // Build lookup from DetailJawabanItem -> question descriptor
  const questionById = new Map<string, AnalisisQuestionDescriptor>();
  const questionByNormText = new Map<string, AnalisisQuestionDescriptor>();
  allQuestions.forEach((q) => {
    questionById.set(q.idSoal, q);
    if (q.pertanyaan) questionByNormText.set(normPersonName(q.pertanyaan), q);
  });

  // 2. Build student roster (portal siswa + any student from filteredLogs)
  interface StudentAccumulator {
    absen: string;
    nisn: string;
    nama: string;
    attempts: LogEvaluasiItem[];
  }

  const studentMap = new Map<string, StudentAccumulator>();
  const nisnByAbsenOrName = new Map<string, string>();

  siswa.forEach((s) => {
    const absen = pickStr(s, ['No_Absen', 'no_absen', 'Absen', 'No']);
    const nama = pickStr(s, ['Nama_Siswa', 'nama_siswa', 'Nama', 'Siswa']);
    const nisn = pickStr(s, ['NISN', 'nisn', 'NIS', 'nis']);
    if (!nama) return;
    const normN = normPersonName(nama);
    if (nisn) {
      if (absen) nisnByAbsenOrName.set(`${absen}::${normN}`, nisn);
      nisnByAbsenOrName.set(normN, nisn);
    }
    if (includeRosterEmptyStudents) {
      const key = `${absen}::${normN}`;
      if (!studentMap.has(key)) {
        studentMap.set(key, {
          absen: absen || '-',
          nisn,
          nama,
          attempts: [],
        });
      }
    }
  });

  filteredLogs.forEach((row) => {
    const absen = String(row.No_Absen ?? '').trim();
    const nama = String(row.Nama_Siswa ?? '').trim();
    if (!nama) return;
    const normN = normPersonName(nama);
    const key = `${absen}::${normN}`;
    const rowNisn =
      String(row.NISN || '').trim() ||
      nisnByAbsenOrName.get(key) ||
      nisnByAbsenOrName.get(normN) ||
      '';
    if (!studentMap.has(key)) {
      studentMap.set(key, {
        absen: absen || '-',
        nisn: rowNisn,
        nama,
        attempts: [],
      });
    } else if (!studentMap.get(key)!.nisn && rowNisn) {
      studentMap.get(key)!.nisn = rowNisn;
    }
    studentMap.get(key)!.attempts.push(row);
  });

  const sortedStudents = Array.from(studentMap.values()).sort((a, b) => {
    const na = Number(a.absen);
    const nb = Number(b.absen);
    if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb;
    return a.nama.localeCompare(b.nama, 'id');
  });

  const resolveDetailItemScore = (
    d: DetailJawabanItem,
    qDesc: AnalisisQuestionDescriptor,
    attemptIsReady: boolean
  ): number | null => {
    if (qDesc.group === 'PG') {
      if (d.skorItem !== undefined && d.skorItem !== null && !Number.isNaN(Number(d.skorItem))) {
        return Number(d.skorItem);
      }
      if (d.benar === true) return qDesc.bobot;
      if (d.benar === false) return 0;
      return 0;
    }
    // Non-PG (IS / UR)
    if (!attemptIsReady && (d.benar === null || d.benar === undefined)) {
      return null;
    }
    if (d.skorItem !== undefined && d.skorItem !== null && !Number.isNaN(Number(d.skorItem))) {
      return Number(d.skorItem);
    }
    if (d.benar === true) return qDesc.bobot;
    if (d.benar === false) return 0;
    return null;
  };

  const studentRows: AnalisisStudentMatrixRow[] = sortedStudents.map((st, idx) => {
    // If multiple attempts exist for the same student under broad filters, average per question or take latest
    const readyAttempts = st.attempts.filter((a) => isEvaluasiNumericReady(a) || parseDetailJawaban(a.Detail_Jawaban).length > 0);
    // Sort newest first so latest attempt wins for the same question ID
    const sortedAttempts = [...readyAttempts].sort((a, b) =>
      String(b.Waktu || '').localeCompare(String(a.Waktu || ''))
    );

    const scoresByQuestionKey: Record<string, number | null> = {};
    allQuestions.forEach((q) => {
      scoresByQuestionKey[q.key] = null;
    });

    sortedAttempts.forEach((attempt) => {
      const attemptReady = isEvaluasiNumericReady(attempt);
      const details = parseDetailJawaban(attempt.Detail_Jawaban);
      details.forEach((d) => {
        const desc =
          questionById.get(String(d.idSoal || '').trim()) ||
          questionByNormText.get(normPersonName(d.pertanyaan));
        if (!desc) return;
        if (scoresByQuestionKey[desc.key] !== null) return; // keep latest
        scoresByQuestionKey[desc.key] = resolveDetailItemScore(d, desc, attemptReady);
      });
    });

    const sumGroup = (groupQs: AnalisisQuestionDescriptor[]): number | null => {
      if (groupQs.length === 0) return null;
      let anyNumeric = false;
      let total = 0;
      groupQs.forEach((q) => {
        const val = scoresByQuestionKey[q.key];
        if (val !== null && val !== undefined) {
          anyNumeric = true;
          total += val;
        }
      });
      return anyNumeric ? Math.round(total * 100) / 100 : null;
    };

    const hasAttempt = sortedAttempts.length > 0;
    const subtotalPg = sumGroup(questionsPg);
    const subtotalIs = sumGroup(questionsIs);
    const subtotalUr = sumGroup(questionsUr);

    const hasAnyComponent = subtotalPg !== null || subtotalIs !== null || subtotalUr !== null;
    let totalSkor: number | null = null;
    let nilaiAkhir: number | null = null;

    if (hasAnyComponent) {
      totalSkor =
        Math.round(((subtotalPg || 0) + (subtotalIs || 0) + (subtotalUr || 0)) * 100) / 100;
      nilaiAkhir =
        totalBobotMax > 0
          ? Math.round((totalSkor / totalBobotMax) * 1000) / 10
          : 0;
    } else if (sortedAttempts.length > 0 && isEvaluasiNumericReady(sortedAttempts[0])) {
      // Fallback when Detail_Jawaban is unavailable on legacy attempt rows
      nilaiAkhir = Math.round(Number(sortedAttempts[0].Skor || 0) * 10) / 10;
      totalSkor =
        totalBobotMax > 0 ? Math.round((nilaiAkhir / 100) * totalBobotMax * 100) / 100 : nilaiAkhir;
    }

    const predikat: 'A' | 'B' | 'C' | 'D' | '-' =
      nilaiAkhir !== null ? computePredikat(nilaiAkhir, kktp) : '-';
    const ketuntasan: 'Tuntas' | 'Belum Tuntas' | '-' =
      nilaiAkhir !== null ? (nilaiAkhir >= kktp ? 'Tuntas' : 'Belum Tuntas') : '-';
    const tindakLanjut: 'Pengayaan' | 'Remedial' | '-' =
      nilaiAkhir !== null ? (nilaiAkhir >= kktp ? 'Pengayaan' : 'Remedial') : '-';

    return {
      no: idx + 1,
      absen: st.absen,
      nisn: st.nisn,
      nama: st.nama,
      hasAttempt,
      scoresByQuestionKey,
      subtotalPg,
      subtotalIs,
      subtotalUr,
      totalSkor,
      nilaiAkhir,
      predikat,
      ketuntasan,
      tindakLanjut,
    };
  });

  // 3. Compute Item Analysis (Jumlah Skor, Rata-rata, Daya Serap %, Tingkat Kesukaran)
  const itemStats: AnalisisItemStat[] = allQuestions.map((q) => {
    const vals = studentRows
      .map((r) => r.scoresByQuestionKey[q.key])
      .filter((v): v is number => v !== null && v !== undefined);
    const attemptedCount = vals.length;
    const totalScore = Math.round(vals.reduce((a, b) => a + b, 0) * 100) / 100;
    const avgScore = attemptedCount > 0 ? Math.round((totalScore / attemptedCount) * 100) / 100 : 0;
    const dayaSerapRatio =
      attemptedCount > 0 && q.bobot > 0 ? avgScore / q.bobot : 0;
    const dayaSerapPct = Math.round(dayaSerapRatio * 1000) / 10;
    const tingkatKesukaran: AnalisisItemStat['tingkatKesukaran'] =
      attemptedCount === 0
        ? 'Belum Ada Data'
        : dayaSerapRatio >= 0.7
        ? 'Mudah'
        : dayaSerapRatio >= 0.3
        ? 'Sedang'
        : 'Sukar';

    return {
      ...q,
      attemptedCount,
      totalScore,
      avgScore,
      dayaSerapRatio,
      dayaSerapPct,
      tingkatKesukaran,
    };
  });

  const filledGrades = studentRows
    .map((r) => r.nilaiAkhir)
    .filter((v): v is number => v !== null && !Number.isNaN(v));
  const filledCount = filledGrades.length;
  const avgNilaiAkhir =
    filledCount > 0
      ? Math.round((filledGrades.reduce((a, b) => a + b, 0) / filledCount) * 10) / 10
      : 0;
  const maxNilaiAkhir = filledCount > 0 ? Math.max(...filledGrades) : 0;
  const minNilaiAkhir = filledCount > 0 ? Math.min(...filledGrades) : 0;
  const tuntasCount = studentRows.filter((r) => r.ketuntasan === 'Tuntas').length;
  const belumTuntasCount = studentRows.filter((r) => r.ketuntasan === 'Belum Tuntas').length;
  const passRatePct =
    filledCount > 0 ? Math.round((tuntasCount / filledCount) * 1000) / 10 : 0;

  const predikatCounts: Record<'A' | 'B' | 'C' | 'D', number> = { A: 0, B: 0, C: 0, D: 0 };
  studentRows.forEach((r) => {
    if (r.predikat === 'A' || r.predikat === 'B' || r.predikat === 'C' || r.predikat === 'D') {
      predikatCounts[r.predikat] += 1;
    }
  });

  return {
    questionsPg,
    questionsIs,
    questionsUr,
    allQuestions,
    totalBobotMax,
    studentRows,
    itemStats,
    filledCount,
    avgNilaiAkhir,
    maxNilaiAkhir,
    minNilaiAkhir,
    tuntasCount,
    belumTuntasCount,
    passRatePct,
    predikatCounts,
  };
}

function getExcelWorkbookClass(): typeof ExcelJS.Workbook {
  const mod = ExcelJS as unknown as {
    Workbook?: typeof ExcelJS.Workbook;
    default?: { Workbook?: typeof ExcelJS.Workbook };
  };
  if (mod.Workbook) return mod.Workbook;
  if (mod.default?.Workbook) return mod.default.Workbook;
  throw new Error('Modul ExcelJS tidak dapat dimuat di browser.');
}

function colLetter(zeroBasedColIdx: number): string {
  let n = zeroBasedColIdx;
  let s = '';
  while (n >= 0) {
    s = String.fromCharCode((n % 26) + 65) + s;
    n = Math.floor(n / 26) - 1;
  }
  return s;
}

function cellRef(zeroBasedColIdx: number, oneBasedRow: number): string {
  return `${colLetter(zeroBasedColIdx)}${oneBasedRow}`;
}

function sanitizeSheetName(raw: string): string {
  return raw.replace(/[\\/?*[\]:]/g, '-').slice(0, 31);
}

const PALETTE = {
  NAVY: 'FF1E3A5F',
  NAVY_DEEP: 'FF162D4C',
  TEAL: 'FF1B6B73',
  TEAL_DEEP: 'FF14545A',
  BOBOT_BG: 'FFE8EEF5',
  KPI_BLUE_BG: 'FFEFF6FF',
  KPI_GREEN_BG: 'FFECFDF5',
  ZEBRA_BG: 'FFF8FAFC',
  SUBTOTAL_BG: 'FFF1F5F9',
  PASS_BG: 'FFDCFCE7',
  PASS_FG: 'FF166534',
  FAIL_BG: 'FFFEE2E2',
  FAIL_FG: 'FF991B1B',
  MED_BG: 'FFFEF3C7',
  MED_FG: 'FF92400E',
  INFO_BG: 'FFE0F2FE',
  INFO_FG: 'FF0C4A6E',
  BORDER_LIGHT: 'FFCBD5E1',
  BORDER_MID: 'FF94A3B8',
  TEXT_DARK: 'FF0F172A',
  TEXT_MUTED: 'FF475569',
  WHITE: 'FFFFFFFF',
} as const;

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: PALETTE.BORDER_LIGHT } },
  left: { style: 'thin', color: { argb: PALETTE.BORDER_LIGHT } },
  bottom: { style: 'thin', color: { argb: PALETTE.BORDER_LIGHT } },
  right: { style: 'thin', color: { argb: PALETTE.BORDER_LIGHT } },
};

const NAVY_CARD_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: PALETTE.NAVY } },
  left: { style: 'thin', color: { argb: PALETTE.NAVY } },
  bottom: { style: 'thin', color: { argb: PALETTE.NAVY } },
  right: { style: 'thin', color: { argb: PALETTE.NAVY } },
};

function solidFill(argb: string): ExcelJS.Fill {
  return { type: 'pattern', pattern: 'solid', fgColor: { argb } };
}

function setFormulaCell(
  ws: ExcelJS.Worksheet,
  c0: number,
  r1: number,
  formula: string,
  cachedValue: number | string,
  numFmt?: string
): ExcelJS.Cell {
  const cell = ws.getCell(r1, c0 + 1);
  cell.value = {
    formula: formula.replace(/^=/, ''),
    result: cachedValue,
  };
  if (numFmt) cell.numFmt = numFmt;
  return cell;
}

function setTextCell(ws: ExcelJS.Worksheet, c0: number, r1: number, value: string): ExcelJS.Cell {
  const cell = ws.getCell(r1, c0 + 1);
  cell.value = value;
  return cell;
}

function setNumberCell(
  ws: ExcelJS.Worksheet,
  c0: number,
  r1: number,
  value: number,
  numFmt?: string
): ExcelJS.Cell {
  const cell = ws.getCell(r1, c0 + 1);
  cell.value = value;
  if (numFmt) cell.numFmt = numFmt;
  return cell;
}

function styleRange(
  ws: ExcelJS.Worksheet,
  r1Start: number,
  c0Start: number,
  r1End: number,
  c0End: number,
  applier: (cell: ExcelJS.Cell, r1: number, c0: number) => void
) {
  for (let r = r1Start; r <= r1End; r++) {
    for (let c = c0Start; c <= c0End; c++) {
      applier(ws.getCell(r, c + 1), r, c);
    }
  }
}

async function downloadWorkbookXlsx(wb: ExcelJS.Workbook, filename: string): Promise<void> {
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}

export interface DynamicExcelExportOptions {
  soal: SoalItem[];
  logEvaluasi: LogEvaluasiItem[];
  siswa?: Array<Record<string, unknown>>;
  pengaturan: PengaturanData;
  filterSemester: AnalisisSemesterFilter;
  filterMapel: string;
  filterJenis: AnalisisJenisFilter;
  filterPaket: string;
}

export async function exportDynamicAnalisisExcel(opts: DynamicExcelExportOptions): Promise<{
  studentCount: number;
  questionCount: number;
  sheet1Name: string;
}> {
  const {
    soal,
    logEvaluasi,
    siswa = [],
    pengaturan,
    filterSemester,
    filterMapel,
    filterJenis,
    filterPaket,
  } = opts;

  const kktp = getKktpForMapel(
    pengaturan,
    filterMapel !== 'Semua' ? filterMapel : undefined
  );
  const computation = buildAnalisisPackageMatrix({
    soal,
    logEvaluasi,
    siswa,
    kktp,
    filterSemester,
    filterMapel,
    filterJenis,
    filterPaket,
    includeRosterEmptyStudents: true,
  });

  const jenisLabel = filterJenis !== 'SEMUA' ? filterJenis : 'Evaluasi';
  const sheet1Name = sanitizeSheetName(`Analisis ${jenisLabel}`);
  const sheet2Name = 'Rekap & Grafik';
  const quotedSheet1 = `'${sheet1Name.replace(/'/g, "''")}'`;

  const mapelLabel =
    filterMapel === 'Semua' ? 'Semua Mata Pelajaran' : getMapelLabel(filterMapel);
  const semesterLabel =
    filterSemester === 'Semua' ? 'Kelas V / Semester 1 & 2' : `Kelas V / ${filterSemester}`;
  const paketLabel = filterPaket === 'Semua' ? 'Semua Paket Soal' : filterPaket;
  const tanggalCetak = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const nowYear = new Date().getFullYear();
  const tahunPelajaran =
    filterSemester === 'Semester 2'
      ? `${nowYear - 1}/${nowYear}`
      : `${nowYear}/${nowYear + 1}`;

  const WorkbookCtor = getExcelWorkbookClass();
  const wb = new WorkbookCtor();
  wb.creator = 'Portal Belajar Kelas 5 SD Negeri 1 Dauh Waru';
  wb.created = new Date();

  // =========================================================================
  // SHEET 1: "Analisis <JenisTes>" (100% dynamic columns + full styling + freeze)
  // =========================================================================
  const ws1 = wb.addWorksheet(sheet1Name, {
    views: [{ state: 'frozen', xSplit: 3, ySplit: 9, topLeftCell: 'D10', activeCell: 'D10' }],
  });

  let colCursor = 3;
  const pgStartCol = colCursor;
  const pgCount = computation.questionsPg.length;
  colCursor += pgCount;
  const pgEndCol = pgCount > 0 ? colCursor - 1 : -1;
  const subPgCol = colCursor++;

  const isStartCol = colCursor;
  const isCount = computation.questionsIs.length;
  colCursor += isCount;
  const isEndCol = isCount > 0 ? colCursor - 1 : -1;
  const subIsCol = colCursor++;

  const urStartCol = colCursor;
  const urCount = computation.questionsUr.length;
  colCursor += urCount;
  const urEndCol = urCount > 0 ? colCursor - 1 : -1;
  const subUrCol = colCursor++;

  const totalSkorCol = colCursor++;
  const nilaiAkhirCol = colCursor++;
  const predikatCol = colCursor++;
  const ketuntasanCol = colCursor++;
  const tindakLanjutCol = colCursor++;
  const totalCols1 = colCursor;

  const questionColMap = new Map<string, number>();
  computation.questionsPg.forEach((q, idx) => questionColMap.set(q.key, pgStartCol + idx));
  computation.questionsIs.forEach((q, idx) => questionColMap.set(q.key, isStartCol + idx));
  computation.questionsUr.forEach((q, idx) => questionColMap.set(q.key, urStartCol + idx));

  const groupHeaderRow = 7;
  const colHeaderRow = 8;
  const bobotRow = 9;
  const firstStudentRow = 10;
  const studentCount = computation.studentRows.length;
  const lastStudentRow = studentCount > 0 ? firstStudentRow + studentCount - 1 : firstStudentRow;

  const nilaiRangeSheet1 =
    studentCount > 0
      ? `${cellRef(nilaiAkhirCol, firstStudentRow)}:${cellRef(nilaiAkhirCol, lastStudentRow)}`
      : `${cellRef(nilaiAkhirCol, firstStudentRow)}:${cellRef(nilaiAkhirCol, firstStudentRow)}`;
  const tuntasRangeSheet1 =
    studentCount > 0
      ? `${cellRef(ketuntasanCol, firstStudentRow)}:${cellRef(ketuntasanCol, lastStudentRow)}`
      : `${cellRef(ketuntasanCol, firstStudentRow)}:${cellRef(ketuntasanCol, firstStudentRow)}`;

  // Banner Row 1
  setTextCell(ws1, 0, 1, `ANALISIS HASIL ${jenisLabel.toUpperCase()} — SD NEGERI 1 DAUH WARU`);
  ws1.mergeCells(1, 1, 1, totalCols1);
  ws1.getRow(1).height = 32;
  styleRange(ws1, 1, 0, 1, totalCols1 - 1, (cell) => {
    cell.fill = solidFill(PALETTE.NAVY);
    cell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: PALETTE.WHITE } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  });

  // Identity Metadata Block (Rows 2..5, Cols A..F)
  const metaRows: Array<{
    r: number;
    l1: string;
    v1: string | number;
    l2: string;
    v2: string | number;
    v1IsKktp?: boolean;
  }> = [
    { r: 2, l1: 'Satuan Pendidikan', v1: ': SD Negeri 1 Dauh Waru', l2: 'Mata Pelajaran', v2: `: ${mapelLabel}` },
    { r: 3, l1: 'Kelas / Semester', v1: `: ${semesterLabel}`, l2: 'Paket Soal', v2: `: ${paketLabel}` },
    { r: 4, l1: 'Tahun Pelajaran', v1: `: ${tahunPelajaran}`, l2: 'Tanggal Analisis', v2: `: ${tanggalCetak}` },
    { r: 5, l1: 'KKTP / KKM', v1: kktp, l2: 'Total Roster', v2: studentCount, v1IsKktp: true },
  ];

  metaRows.forEach((m) => {
    ws1.getRow(m.r).height = 21;
    setTextCell(ws1, 0, m.r, m.l1);
    ws1.mergeCells(m.r, 1, m.r, 2); // A..B
    styleRange(ws1, m.r, 0, m.r, 1, (cell) => {
      cell.fill = solidFill(PALETTE.ZEBRA_BG);
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PALETTE.NAVY } };
      cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
      cell.border = THIN_BORDER;
    });

    if (m.v1IsKktp) {
      // Keep $C$5 unmerged & strictly numeric so all formulas work reliably!
      const kktpCell = setNumberCell(ws1, 2, m.r, Number(m.v1), '0');
      kktpCell.fill = solidFill(PALETTE.KPI_BLUE_BG);
      kktpCell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: PALETTE.NAVY } };
      kktpCell.alignment = { vertical: 'middle', horizontal: 'center' };
      kktpCell.border = THIN_BORDER;

      const noteCell = setTextCell(ws1, 3, m.r, 'Skala 0 - 100');
      noteCell.fill = solidFill(PALETTE.WHITE);
      noteCell.font = { name: 'Calibri', size: 9, italic: true, color: { argb: PALETTE.TEXT_MUTED } };
      noteCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
      noteCell.border = THIN_BORDER;
    } else {
      setTextCell(ws1, 2, m.r, String(m.v1));
      ws1.mergeCells(m.r, 3, m.r, 4); // C..D
      styleRange(ws1, m.r, 2, m.r, 3, (cell) => {
        cell.fill = solidFill(PALETTE.WHITE);
        cell.font = { name: 'Calibri', size: 10, color: { argb: PALETTE.TEXT_DARK } };
        cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
        cell.border = THIN_BORDER;
      });
    }

    const l2Cell = setTextCell(ws1, 4, m.r, m.l2);
    l2Cell.fill = solidFill(PALETTE.ZEBRA_BG);
    l2Cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PALETTE.NAVY } };
    l2Cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    l2Cell.border = THIN_BORDER;

    const v2Cell =
      typeof m.v2 === 'number'
        ? setNumberCell(ws1, 5, m.r, m.v2, '0')
        : setTextCell(ws1, 5, m.r, m.v2);
    v2Cell.fill = solidFill(PALETTE.WHITE);
    v2Cell.font = {
      name: 'Calibri',
      size: 10,
      bold: typeof m.v2 === 'number',
      color: { argb: PALETTE.TEXT_DARK },
    };
    v2Cell.alignment = {
      vertical: 'middle',
      horizontal: typeof m.v2 === 'number' ? 'center' : 'left',
      indent: typeof m.v2 === 'number' ? 0 : 1,
    };
    v2Cell.border = THIN_BORDER;
  });

  // Top-Right Summary KPI Cards (Total Siswa, Rata-rata, Tuntas)
  const useTwoColCards = totalCols1 >= 13;
  const cardWidth = useTwoColCards ? 2 : 1;
  const kpiCardsStart = totalCols1 - cardWidth * 3;
  const kpiSpecs = [
    {
      idx: 0,
      title: 'Total Siswa',
      formula: `COUNT(${nilaiRangeSheet1})`,
      cached: computation.filledCount,
      fmt: '0',
      subFormula: undefined as string | undefined,
      subText: 'Peserta Terisi',
      valueFill: PALETTE.KPI_BLUE_BG,
      valueColor: PALETTE.NAVY,
    },
    {
      idx: 1,
      title: 'Rata-rata',
      formula: `IFERROR(AVERAGE(${nilaiRangeSheet1}),0)`,
      cached: computation.avgNilaiAkhir,
      fmt: '0.0',
      subFormula: undefined as string | undefined,
      subText: 'Skor Nilai Akhir',
      valueFill: PALETTE.KPI_BLUE_BG,
      valueColor: PALETTE.NAVY,
    },
    {
      idx: 2,
      title: 'Tuntas',
      formula: `COUNTIF(${tuntasRangeSheet1},"Tuntas")`,
      cached: computation.tuntasCount,
      fmt: '0',
      subFormula: `IFERROR(COUNTIF(${tuntasRangeSheet1},"Tuntas")/COUNT(${nilaiRangeSheet1}),0)`,
      subText: '',
      valueFill: PALETTE.KPI_GREEN_BG,
      valueColor: PALETTE.PASS_FG,
    },
  ];

  kpiSpecs.forEach((card) => {
    const cStart = kpiCardsStart + card.idx * cardWidth;
    const cEnd = cStart + cardWidth - 1;

    setTextCell(ws1, cStart, 2, card.title);
    if (cEnd > cStart) ws1.mergeCells(2, cStart + 1, 2, cEnd + 1);
    styleRange(ws1, 2, cStart, 2, cEnd, (cell) => {
      cell.fill = solidFill(PALETTE.NAVY);
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PALETTE.WHITE } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = NAVY_CARD_BORDER;
    });

    setFormulaCell(ws1, cStart, 3, card.formula, card.cached, card.fmt);
    ws1.mergeCells(3, cStart + 1, 4, cEnd + 1);
    styleRange(ws1, 3, cStart, 4, cEnd, (cell) => {
      cell.fill = solidFill(card.valueFill);
      cell.font = { name: 'Calibri', size: 18, bold: true, color: { argb: card.valueColor } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = NAVY_CARD_BORDER;
    });

    if (card.subFormula) {
      const subCached =
        computation.filledCount > 0 ? computation.tuntasCount / computation.filledCount : 0;
      setFormulaCell(ws1, cStart, 5, card.subFormula, subCached, '0.0% "Tuntas"');
    } else {
      setTextCell(ws1, cStart, 5, card.subText);
    }
    if (cEnd > cStart) ws1.mergeCells(5, cStart + 1, 5, cEnd + 1);
    styleRange(ws1, 5, cStart, 5, cEnd, (cell) => {
      cell.fill = solidFill(PALETTE.WHITE);
      cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: PALETTE.TEXT_MUTED } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = NAVY_CARD_BORDER;
    });
  });

  ws1.getRow(6).height = 10;

  // Row 7: Group Headers
  ws1.getRow(groupHeaderRow).height = 24;
  const applyGroupHeader = (
    cStart: number,
    cEnd: number,
    title: string,
    bgArgb: string
  ) => {
    setTextCell(ws1, cStart, groupHeaderRow, title);
    if (cEnd > cStart) ws1.mergeCells(groupHeaderRow, cStart + 1, groupHeaderRow, cEnd + 1);
    styleRange(ws1, groupHeaderRow, cStart, groupHeaderRow, cEnd, (cell) => {
      cell.fill = solidFill(bgArgb);
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PALETTE.WHITE } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = {
        top: { style: 'thin', color: { argb: PALETTE.WHITE } },
        left: { style: 'thin', color: { argb: PALETTE.WHITE } },
        bottom: { style: 'thin', color: { argb: PALETTE.WHITE } },
        right: { style: 'thin', color: { argb: PALETTE.WHITE } },
      };
    });
  };

  applyGroupHeader(0, 2, 'IDENTITAS SISWA', PALETTE.NAVY);
  applyGroupHeader(pgStartCol, subPgCol, `PILIHAN GANDA (${pgCount} SOAL)`, PALETTE.NAVY);
  applyGroupHeader(isStartCol, subIsCol, `ISIAN SINGKAT (${isCount} SOAL)`, PALETTE.TEAL);
  applyGroupHeader(urStartCol, subUrCol, `URAIAN (${urCount} SOAL)`, PALETTE.TEAL);
  applyGroupHeader(totalSkorCol, tindakLanjutCol, 'REKAPITULASI NILAI & TINDAK LANJUT', PALETTE.NAVY);

  // Row 8: Column Headers
  ws1.getRow(colHeaderRow).height = 26;
  const styleColHeader = (c0: number, text: string, bgArgb: string) => {
    const cell = setTextCell(ws1, c0, colHeaderRow, text);
    cell.fill = solidFill(bgArgb);
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PALETTE.WHITE } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: PALETTE.WHITE } },
      left: { style: 'thin', color: { argb: PALETTE.WHITE } },
      bottom: { style: 'medium', color: { argb: PALETTE.WHITE } },
      right: { style: 'thin', color: { argb: PALETTE.WHITE } },
    };
  };

  styleColHeader(0, 'No', PALETTE.NAVY);
  styleColHeader(1, 'NIS / NISN', PALETTE.NAVY);
  styleColHeader(2, 'Nama Siswa', PALETTE.NAVY);
  computation.questionsPg.forEach((q, idx) =>
    styleColHeader(pgStartCol + idx, q.shortLabel, PALETTE.NAVY)
  );
  styleColHeader(subPgCol, 'Subtotal PG', PALETTE.NAVY_DEEP);

  computation.questionsIs.forEach((q, idx) =>
    styleColHeader(isStartCol + idx, q.shortLabel, PALETTE.TEAL)
  );
  styleColHeader(subIsCol, 'Subtotal Isian', PALETTE.TEAL_DEEP);

  computation.questionsUr.forEach((q, idx) =>
    styleColHeader(urStartCol + idx, q.shortLabel, PALETTE.TEAL)
  );
  styleColHeader(subUrCol, 'Subtotal Uraian', PALETTE.TEAL_DEEP);

  styleColHeader(totalSkorCol, 'Total Skor', PALETTE.NAVY);
  styleColHeader(nilaiAkhirCol, 'Nilai Akhir', PALETTE.NAVY);
  styleColHeader(predikatCol, 'Predikat', PALETTE.NAVY);
  styleColHeader(ketuntasanCol, 'Ketuntasan', PALETTE.NAVY);
  styleColHeader(tindakLanjutCol, 'Tindak Lanjut', PALETTE.NAVY);

  // Row 9: Bobot / Skor Maksimal
  ws1.getRow(bobotRow).height = 22;
  setTextCell(ws1, 0, bobotRow, '');
  setTextCell(ws1, 1, bobotRow, 'Bobot Maks');
  setTextCell(ws1, 2, bobotRow, 'Skor Maksimal Tiap Butir');
  const bobotPgSum = computation.questionsPg.reduce((a, b) => a + b.bobot, 0);
  const bobotIsSum = computation.questionsIs.reduce((a, b) => a + b.bobot, 0);
  const bobotUrSum = computation.questionsUr.reduce((a, b) => a + b.bobot, 0);

  computation.questionsPg.forEach((q, idx) =>
    setNumberCell(ws1, pgStartCol + idx, bobotRow, q.bobot, '0.##')
  );
  if (pgCount > 0) {
    setFormulaCell(
      ws1,
      subPgCol,
      bobotRow,
      `SUM(${cellRef(pgStartCol, bobotRow)}:${cellRef(pgEndCol, bobotRow)})`,
      bobotPgSum,
      '0.##'
    );
  } else {
    setNumberCell(ws1, subPgCol, bobotRow, 0, '0');
  }

  computation.questionsIs.forEach((q, idx) =>
    setNumberCell(ws1, isStartCol + idx, bobotRow, q.bobot, '0.##')
  );
  if (isCount > 0) {
    setFormulaCell(
      ws1,
      subIsCol,
      bobotRow,
      `SUM(${cellRef(isStartCol, bobotRow)}:${cellRef(isEndCol, bobotRow)})`,
      bobotIsSum,
      '0.##'
    );
  } else {
    setNumberCell(ws1, subIsCol, bobotRow, 0, '0');
  }

  computation.questionsUr.forEach((q, idx) =>
    setNumberCell(ws1, urStartCol + idx, bobotRow, q.bobot, '0.##')
  );
  if (urCount > 0) {
    setFormulaCell(
      ws1,
      subUrCol,
      bobotRow,
      `SUM(${cellRef(urStartCol, bobotRow)}:${cellRef(urEndCol, bobotRow)})`,
      bobotUrSum,
      '0.##'
    );
  } else {
    setNumberCell(ws1, subUrCol, bobotRow, 0, '0');
  }

  setFormulaCell(
    ws1,
    totalSkorCol,
    bobotRow,
    `SUM(${cellRef(subPgCol, bobotRow)},${cellRef(subIsCol, bobotRow)},${cellRef(subUrCol, bobotRow)})`,
    computation.totalBobotMax,
    '0.##'
  );
  setNumberCell(ws1, nilaiAkhirCol, bobotRow, 100, '0');
  setTextCell(ws1, predikatCol, bobotRow, 'A / B / C / D');
  setTextCell(ws1, ketuntasanCol, bobotRow, `>= ${kktp}`);
  setTextCell(ws1, tindakLanjutCol, bobotRow, 'Rencana');

  styleRange(ws1, bobotRow, 0, bobotRow, totalCols1 - 1, (cell, _r, c) => {
    cell.fill = solidFill(PALETTE.BOBOT_BG);
    cell.font = {
      name: 'Calibri',
      size: 10,
      bold: true,
      color: { argb: c >= isStartCol && c <= subUrCol ? PALETTE.TEAL_DEEP : PALETTE.NAVY },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: c === 2 ? 'left' : 'center',
      indent: c === 2 ? 1 : 0,
    };
    cell.border = {
      top: { style: 'thin', color: { argb: PALETTE.BORDER_MID } },
      left: { style: 'thin', color: { argb: PALETTE.BORDER_LIGHT } },
      bottom: { style: 'medium', color: { argb: PALETTE.NAVY } },
      right: { style: 'thin', color: { argb: PALETTE.BORDER_LIGHT } },
    };
  });

  // Student Matrix Rows
  computation.studentRows.forEach((st, idx) => {
    const r = firstStudentRow + idx;
    ws1.getRow(r).height = 21;
    const rowBg = idx % 2 === 1 ? PALETTE.ZEBRA_BG : PALETTE.WHITE;

    setNumberCell(ws1, 0, r, st.no, '0');
    setTextCell(ws1, 1, r, st.nisn || st.absen || '-');
    setTextCell(ws1, 2, r, st.nama);

    const activeComponentSubCells: string[] = [];

    if (pgCount > 0) {
      computation.questionsPg.forEach((q, qIdx) => {
        const val = st.scoresByQuestionKey[q.key];
        if (val !== null && val !== undefined) {
          setNumberCell(ws1, pgStartCol + qIdx, r, val, '0.##');
        }
      });
      const pgRange = `${cellRef(pgStartCol, r)}:${cellRef(pgEndCol, r)}`;
      setFormulaCell(
        ws1,
        subPgCol,
        r,
        `IF(COUNT(${pgRange})=0,"",SUM(${pgRange}))`,
        st.subtotalPg ?? '',
        '0.##'
      );
      activeComponentSubCells.push(cellRef(subPgCol, r));
    } else {
      setNumberCell(ws1, subPgCol, r, 0, '0');
    }

    if (isCount > 0) {
      computation.questionsIs.forEach((q, qIdx) => {
        const val = st.scoresByQuestionKey[q.key];
        if (val !== null && val !== undefined) {
          setNumberCell(ws1, isStartCol + qIdx, r, val, '0.##');
        }
      });
      const isRange = `${cellRef(isStartCol, r)}:${cellRef(isEndCol, r)}`;
      setFormulaCell(
        ws1,
        subIsCol,
        r,
        `IF(COUNT(${isRange})=0,"",SUM(${isRange}))`,
        st.subtotalIs ?? '',
        '0.##'
      );
      activeComponentSubCells.push(cellRef(subIsCol, r));
    } else {
      setNumberCell(ws1, subIsCol, r, 0, '0');
    }

    if (urCount > 0) {
      computation.questionsUr.forEach((q, qIdx) => {
        const val = st.scoresByQuestionKey[q.key];
        if (val !== null && val !== undefined) {
          setNumberCell(ws1, urStartCol + qIdx, r, val, '0.##');
        }
      });
      const urRange = `${cellRef(urStartCol, r)}:${cellRef(urEndCol, r)}`;
      setFormulaCell(
        ws1,
        subUrCol,
        r,
        `IF(COUNT(${urRange})=0,"",SUM(${urRange}))`,
        st.subtotalUr ?? '',
        '0.##'
      );
      activeComponentSubCells.push(cellRef(subUrCol, r));
    } else {
      setNumberCell(ws1, subUrCol, r, 0, '0');
    }

    const totalRef = cellRef(totalSkorCol, r);
    const nilaiRef = cellRef(nilaiAkhirCol, r);
    const subPgRef = cellRef(subPgCol, r);
    const subIsRef = cellRef(subIsCol, r);
    const subUrRef = cellRef(subUrCol, r);
    const maxTotalRef = `$${colLetter(totalSkorCol)}$${bobotRow}`;
    const kktpRef = '$C$5';

    if (activeComponentSubCells.length > 0) {
      setFormulaCell(
        ws1,
        totalSkorCol,
        r,
        `IF(COUNT(${activeComponentSubCells.join(',')})=0,"",SUM(${subPgRef},${subIsRef},${subUrRef}))`,
        st.totalSkor ?? '',
        '0.##'
      );
    } else {
      setTextCell(ws1, totalSkorCol, r, '');
    }

    setFormulaCell(
      ws1,
      nilaiAkhirCol,
      r,
      `IF(${totalRef}="","",IFERROR(${totalRef}/${maxTotalRef}*100,0))`,
      st.nilaiAkhir ?? '',
      '0.0'
    );
    setFormulaCell(
      ws1,
      predikatCol,
      r,
      `IF(${nilaiRef}="","",IF(${nilaiRef}>=90,"A",IF(${nilaiRef}>=${kktpRef},"B",IF(${nilaiRef}>=60,"C","D"))))`,
      st.predikat === '-' ? '' : st.predikat
    );
    setFormulaCell(
      ws1,
      ketuntasanCol,
      r,
      `IF(${nilaiRef}="","",IF(${nilaiRef}>=${kktpRef},"Tuntas","Belum Tuntas"))`,
      st.ketuntasan === '-' ? '' : st.ketuntasan
    );
    setFormulaCell(
      ws1,
      tindakLanjutCol,
      r,
      `IF(${nilaiRef}="","",IF(${nilaiRef}>=${kktpRef},"Pengayaan","Remedial"))`,
      st.tindakLanjut === '-' ? '' : st.tindakLanjut
    );

    const isTuntas = st.ketuntasan === 'Tuntas';
    const isBelum = st.ketuntasan === 'Belum Tuntas';

    styleRange(ws1, r, 0, r, totalCols1 - 1, (cell, _row, c) => {
      const isSubtotalCol =
        c === subPgCol || c === subIsCol || c === subUrCol || c === totalSkorCol;
      const isStatusCol =
        c === nilaiAkhirCol || c === predikatCol || c === ketuntasanCol || c === tindakLanjutCol;

      let bg: string = rowBg;
      let fg: string = PALETTE.TEXT_DARK;
      let isBold = c === 2 || isSubtotalCol;

      if (isSubtotalCol) {
        bg = PALETTE.SUBTOTAL_BG;
      }
      if (isStatusCol && isTuntas) {
        bg = PALETTE.PASS_BG;
        fg = PALETTE.PASS_FG;
        isBold = true;
      } else if (isStatusCol && isBelum) {
        bg = PALETTE.FAIL_BG;
        fg = PALETTE.FAIL_FG;
        isBold = true;
      }

      cell.fill = solidFill(bg);
      cell.font = { name: 'Calibri', size: 10, bold: isBold, color: { argb: fg } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: c === 2 ? 'left' : 'center',
        indent: c === 2 ? 1 : 0,
      };
      cell.border = THIN_BORDER;
    });
  });

  // Item analysis summary rows below student rows
  const sumRow = (studentCount > 0 ? lastStudentRow : firstStudentRow) + 1;
  const avgRow = sumRow + 1;
  const dayaSerapRow = sumRow + 2;
  const kesukaranRow = sumRow + 3;

  [sumRow, avgRow, dayaSerapRow, kesukaranRow].forEach((sr) => {
    ws1.getRow(sr).height = 22;
  });

  setTextCell(ws1, 1, sumRow, 'JUMLAH SKOR');
  setTextCell(ws1, 2, sumRow, 'Total Skor Perolehan Siswa');
  setTextCell(ws1, 1, avgRow, 'RATA-RATA');
  setTextCell(ws1, 2, avgRow, 'Rata-Rata Skor Butir / Nilai');
  setTextCell(ws1, 1, dayaSerapRow, 'DAYA SERAP (%)');
  setTextCell(ws1, 2, dayaSerapRow, 'Persentase Penguasaan Butir');
  setTextCell(ws1, 1, kesukaranRow, 'TINGKAT KESUKARAN');
  setTextCell(ws1, 2, kesukaranRow, 'Mudah >=70% | Sedang 30-69% | Sukar <30%');

  const numericColsToAnalyze: number[] = [];
  computation.allQuestions.forEach((q) => {
    const c = questionColMap.get(q.key);
    if (c !== undefined) numericColsToAnalyze.push(c);
  });
  numericColsToAnalyze.push(subPgCol, subIsCol, subUrCol, totalSkorCol, nilaiAkhirCol);

  const statByCol = new Map<number, AnalisisItemStat>();
  computation.itemStats.forEach((st) => {
    const c = questionColMap.get(st.key);
    if (c !== undefined) statByCol.set(c, st);
  });

  // Base style for analysis summary rows
  styleRange(ws1, sumRow, 0, avgRow, totalCols1 - 1, (cell, _r, c) => {
    cell.fill = solidFill(PALETTE.SUBTOTAL_BG);
    cell.font = {
      name: 'Calibri',
      size: 10,
      bold: c <= 2 || c >= totalSkorCol,
      color: { argb: PALETTE.NAVY },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: c === 1 || c === 2 ? 'left' : 'center',
      indent: c === 1 || c === 2 ? 1 : 0,
    };
    cell.border = THIN_BORDER;
  });

  styleRange(ws1, dayaSerapRow, 0, dayaSerapRow, totalCols1 - 1, (cell, _r, c) => {
    cell.fill = solidFill(PALETTE.INFO_BG);
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PALETTE.INFO_FG } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: c === 1 || c === 2 ? 'left' : 'center',
      indent: c === 1 || c === 2 ? 1 : 0,
    };
    cell.border = THIN_BORDER;
  });

  styleRange(ws1, kesukaranRow, 0, kesukaranRow, totalCols1 - 1, (cell, _r, c) => {
    cell.fill = solidFill(PALETTE.ZEBRA_BG);
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PALETTE.TEXT_MUTED } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: c === 1 || c === 2 ? 'left' : 'center',
      indent: c === 1 || c === 2 ? 1 : 0,
    };
    cell.border = THIN_BORDER;
  });

  if (studentCount > 0) {
    numericColsToAnalyze.forEach((c) => {
      const colRange = `${cellRef(c, firstStudentRow)}:${cellRef(c, lastStudentRow)}`;
      const bobotCell = cellRef(c, bobotRow);
      const avgCell = cellRef(c, avgRow);
      const dayaCell = cellRef(c, dayaSerapRow);
      const itemSt = statByCol.get(c);

      const cachedSum = itemSt
        ? itemSt.totalScore
        : c === nilaiAkhirCol
        ? Math.round(
            computation.studentRows.reduce((acc, r) => acc + (r.nilaiAkhir || 0), 0) * 10
          ) / 10
        : 0;
      const cachedAvg = itemSt
        ? itemSt.avgScore
        : c === nilaiAkhirCol
        ? computation.avgNilaiAkhir
        : 0;
      const cachedRatio = itemSt
        ? itemSt.dayaSerapRatio
        : c === nilaiAkhirCol
        ? computation.avgNilaiAkhir / 100
        : 0;

      setFormulaCell(
        ws1,
        c,
        sumRow,
        `IF(COUNT(${colRange})=0,0,SUM(${colRange}))`,
        cachedSum,
        c === nilaiAkhirCol ? '0.0' : '0.##'
      );
      setFormulaCell(
        ws1,
        c,
        avgRow,
        `IFERROR(AVERAGE(${colRange}),0)`,
        cachedAvg,
        '0.00'
      );
      setFormulaCell(
        ws1,
        c,
        dayaSerapRow,
        `IFERROR(${avgCell}/${bobotCell},0)`,
        cachedRatio,
        '0.0%'
      );

      if (itemSt) {
        const kCell = setFormulaCell(
          ws1,
          c,
          kesukaranRow,
          `IF(COUNT(${colRange})=0,"-",IF(${dayaCell}>=0.7,"Mudah",IF(${dayaCell}>=0.3,"Sedang","Sukar")))`,
          itemSt.tingkatKesukaran === 'Belum Ada Data' ? '-' : itemSt.tingkatKesukaran
        );
        if (itemSt.tingkatKesukaran === 'Mudah') {
          kCell.fill = solidFill(PALETTE.PASS_BG);
          kCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PALETTE.PASS_FG } };
        } else if (itemSt.tingkatKesukaran === 'Sedang') {
          kCell.fill = solidFill(PALETTE.MED_BG);
          kCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PALETTE.MED_FG } };
        } else if (itemSt.tingkatKesukaran === 'Sukar') {
          kCell.fill = solidFill(PALETTE.FAIL_BG);
          kCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PALETTE.FAIL_FG } };
        }
      } else {
        setTextCell(ws1, c, kesukaranRow, '-');
      }
    });
  }

  // Dynamic Column Widths for Sheet 1
  const widths1: number[] = [
    5.5, // No
    15, // NIS / NISN
    28, // Nama Siswa
    ...computation.questionsPg.map(() => 7.5),
    13, // Subtotal PG
    ...computation.questionsIs.map(() => 7.5),
    13.5, // Subtotal Isian
    ...computation.questionsUr.map(() => 7.5),
    14, // Subtotal Uraian
    12, // Total Skor
    13, // Nilai Akhir
    12, // Predikat
    16, // Ketuntasan
    16, // Tindak Lanjut
  ];
  widths1.forEach((w, idx) => {
    ws1.getColumn(idx + 1).width = w;
  });

  // =========================================================================
  // SHEET 2: "Rekap & Grafik" (3 Tabel Ringkas Sejajar + Tabel Daya Serap + 2 Grafik Berwarna)
  // =========================================================================
  const ws2 = wb.addWorksheet(sheet2Name, {
    views: [{ state: 'frozen', ySplit: 2, topLeftCell: 'A3', activeCell: 'A3' }],
  });

  // Sheet 2 Banner & Subtitle (Cols A..M)
  setTextCell(ws2, 0, 1, `REKAPITULASI HASIL BELAJAR & GRAFIK ANALISIS — ${jenisLabel.toUpperCase()}`);
  ws2.mergeCells(1, 1, 1, 13);
  ws2.getRow(1).height = 32;
  styleRange(ws2, 1, 0, 1, 12, (cell) => {
    cell.fill = solidFill(PALETTE.NAVY);
    cell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: PALETTE.WHITE } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  });

  setTextCell(
    ws2,
    0,
    2,
    `SD Negeri 1 Dauh Waru · ${mapelLabel} · ${semesterLabel} · ${paketLabel} · KKTP ${kktp}`
  );
  ws2.mergeCells(2, 1, 2, 13);
  ws2.getRow(2).height = 22;
  styleRange(ws2, 2, 0, 2, 12, (cell) => {
    cell.fill = solidFill(PALETTE.BOBOT_BG);
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PALETTE.NAVY } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    cell.border = { bottom: { style: 'thin', color: { argb: PALETTE.BORDER_MID } } };
  });
  ws2.getRow(3).height = 10;

  const nilaiRangeRef =
    studentCount > 0
      ? `${quotedSheet1}!${cellRef(nilaiAkhirCol, firstStudentRow)}:${cellRef(nilaiAkhirCol, lastStudentRow)}`
      : `${quotedSheet1}!${cellRef(nilaiAkhirCol, firstStudentRow)}:${cellRef(nilaiAkhirCol, firstStudentRow)}`;
  const predRangeRef =
    studentCount > 0
      ? `${quotedSheet1}!${cellRef(predikatCol, firstStudentRow)}:${cellRef(predikatCol, lastStudentRow)}`
      : `${quotedSheet1}!${cellRef(predikatCol, firstStudentRow)}:${cellRef(predikatCol, firstStudentRow)}`;
  const tuntasRangeRef =
    studentCount > 0
      ? `${quotedSheet1}!${cellRef(ketuntasanCol, firstStudentRow)}:${cellRef(ketuntasanCol, lastStudentRow)}`
      : `${quotedSheet1}!${cellRef(ketuntasanCol, firstStudentRow)}:${cellRef(ketuntasanCol, firstStudentRow)}`;

  const styleBlockHeader = (r1: number, cStart: number, cEnd: number, title: string) => {
    ws2.getRow(r1).height = Math.max(ws2.getRow(r1).height || 0, 24);
    setTextCell(ws2, cStart, r1, title);
    if (cEnd > cStart) ws2.mergeCells(r1, cStart + 1, r1, cEnd + 1);
    styleRange(ws2, r1, cStart, r1, cEnd, (cell) => {
      cell.fill = solidFill(PALETTE.NAVY);
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PALETTE.WHITE } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = THIN_BORDER;
    });
  };

  // --- Top Table 1: STATISTIK HASIL BELAJAR (Cols A..C, Rows 4..12) ---
  styleBlockHeader(4, 0, 2, 'STATISTIK HASIL BELAJAR');
  ws2.getRow(5).height = 22;
  setTextCell(ws2, 0, 5, 'Indikator');
  ws2.mergeCells(5, 1, 5, 2);
  setTextCell(ws2, 2, 5, 'Nilai');
  styleRange(ws2, 5, 0, 5, 2, (cell, _r, c) => {
    cell.fill = solidFill(PALETTE.NAVY_DEEP);
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PALETTE.WHITE } };
    cell.alignment = { vertical: 'middle', horizontal: c === 2 ? 'center' : 'left', indent: c === 2 ? 0 : 1 };
    cell.border = THIN_BORDER;
  });

  const terisiCellRef = 'C6';
  const tuntasCellRef = 'C10';

  const statRowsDef: Array<{
    r: number;
    label: string;
    formula: string;
    cached: number;
    fmt?: string;
    accentBg?: string;
    accentFg?: string;
  }> = [
    { r: 6, label: 'Jumlah Siswa Terisi', formula: `COUNT(${nilaiRangeRef})`, cached: computation.filledCount, fmt: '0' },
    { r: 7, label: 'Rata-rata Nilai', formula: `IFERROR(AVERAGE(${nilaiRangeRef}),0)`, cached: computation.avgNilaiAkhir, fmt: '0.0', accentBg: PALETTE.KPI_BLUE_BG, accentFg: PALETTE.NAVY },
    { r: 8, label: 'Nilai Tertinggi', formula: `IF(${terisiCellRef}=0,0,MAX(${nilaiRangeRef}))`, cached: computation.maxNilaiAkhir, fmt: '0.0' },
    { r: 9, label: 'Nilai Terendah', formula: `IF(${terisiCellRef}=0,0,MIN(${nilaiRangeRef}))`, cached: computation.minNilaiAkhir, fmt: '0.0' },
    { r: 10, label: 'Jumlah Siswa Tuntas', formula: `COUNTIF(${tuntasRangeRef},"Tuntas")`, cached: computation.tuntasCount, fmt: '0', accentBg: PALETTE.PASS_BG, accentFg: PALETTE.PASS_FG },
    { r: 11, label: 'Jumlah Belum Tuntas', formula: `COUNTIF(${tuntasRangeRef},"Belum Tuntas")`, cached: computation.belumTuntasCount, fmt: '0', accentBg: PALETTE.FAIL_BG, accentFg: PALETTE.FAIL_FG },
    { r: 12, label: 'Persentase Ketuntasan', formula: `IFERROR(${tuntasCellRef}/${terisiCellRef},0)`, cached: computation.filledCount > 0 ? computation.tuntasCount / computation.filledCount : 0, fmt: '0.0%', accentBg: PALETTE.INFO_BG, accentFg: PALETTE.INFO_FG },
  ];

  statRowsDef.forEach((item, idx) => {
    ws2.getRow(item.r).height = 21;
    setTextCell(ws2, 0, item.r, item.label);
    ws2.mergeCells(item.r, 1, item.r, 2);
    const bg = item.accentBg || (idx % 2 === 1 ? PALETTE.ZEBRA_BG : PALETTE.WHITE);
    styleRange(ws2, item.r, 0, item.r, 1, (cell) => {
      cell.fill = solidFill(idx % 2 === 1 ? PALETTE.ZEBRA_BG : PALETTE.WHITE);
      cell.font = { name: 'Calibri', size: 10, bold: Boolean(item.accentBg), color: { argb: PALETTE.TEXT_DARK } };
      cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
      cell.border = THIN_BORDER;
    });
    const valCell = setFormulaCell(ws2, 2, item.r, item.formula, item.cached, item.fmt);
    valCell.fill = solidFill(bg);
    valCell.font = {
      name: 'Calibri',
      size: 10,
      bold: true,
      color: { argb: item.accentFg || PALETTE.NAVY },
    };
    valCell.alignment = { vertical: 'middle', horizontal: 'center' };
    valCell.border = THIN_BORDER;
  });

  // --- Top Table 2: DISTRIBUSI PREDIKAT (A-D + %) (Cols E..H, Rows 4..9) ---
  styleBlockHeader(4, 4, 7, 'DISTRIBUSI PREDIKAT (A - D)');
  ['Predikat', 'Kriteria Nilai', 'Jumlah', 'Persentase'].forEach((h, i) => {
    const c = setTextCell(ws2, 4 + i, 5, h);
    c.fill = solidFill(PALETTE.NAVY_DEEP);
    c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PALETTE.WHITE } };
    c.alignment = { vertical: 'middle', horizontal: i === 1 ? 'left' : 'center', indent: i === 1 ? 1 : 0 };
    c.border = THIN_BORDER;
  });

  const predRowsMeta: Array<{
    code: 'A' | 'B' | 'C' | 'D';
    desc: string;
    r: number;
    bg: string;
    fg: string;
  }> = [
    { code: 'A', desc: 'Sangat Baik (90 - 100)', r: 6, bg: PALETTE.PASS_BG, fg: PALETTE.PASS_FG },
    { code: 'B', desc: `Baik (${kktp} - 89)`, r: 7, bg: PALETTE.KPI_BLUE_BG, fg: PALETTE.NAVY },
    { code: 'C', desc: `Cukup (60 - ${Math.max(60, kktp - 1)})`, r: 8, bg: PALETTE.MED_BG, fg: PALETTE.MED_FG },
    { code: 'D', desc: 'Perlu Bimbingan (< 60)', r: 9, bg: PALETTE.FAIL_BG, fg: PALETTE.FAIL_FG },
  ];

  predRowsMeta.forEach((pm) => {
    const cnt = computation.predikatCounts[pm.code];
    const pct = computation.filledCount > 0 ? cnt / computation.filledCount : 0;
    const cCode = setTextCell(ws2, 4, pm.r, pm.code);
    cCode.fill = solidFill(pm.bg);
    cCode.font = { name: 'Calibri', size: 10, bold: true, color: { argb: pm.fg } };
    cCode.alignment = { vertical: 'middle', horizontal: 'center' };
    cCode.border = THIN_BORDER;

    const cDesc = setTextCell(ws2, 5, pm.r, pm.desc);
    cDesc.fill = solidFill(PALETTE.WHITE);
    cDesc.font = { name: 'Calibri', size: 10, color: { argb: PALETTE.TEXT_DARK } };
    cDesc.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    cDesc.border = THIN_BORDER;

    const cCnt = setFormulaCell(ws2, 6, pm.r, `COUNTIF(${predRangeRef},"${pm.code}")`, cnt, '0');
    cCnt.fill = solidFill(PALETTE.WHITE);
    cCnt.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PALETTE.NAVY } };
    cCnt.alignment = { vertical: 'middle', horizontal: 'center' };
    cCnt.border = THIN_BORDER;

    const cPct = setFormulaCell(ws2, 7, pm.r, `IFERROR(G${pm.r}/${terisiCellRef},0)`, pct, '0.0%');
    cPct.fill = solidFill(pm.bg);
    cPct.font = { name: 'Calibri', size: 10, bold: true, color: { argb: pm.fg } };
    cPct.alignment = { vertical: 'middle', horizontal: 'center' };
    cPct.border = THIN_BORDER;
  });

  // --- Top Table 3: STATUS KETUNTASAN KKTP (Cols J..M, Rows 4..8) ---
  styleBlockHeader(4, 9, 12, 'STATUS KETUNTASAN KKTP');
  ['Status', 'Tindak Lanjut', 'Jumlah', 'Persentase'].forEach((h, i) => {
    const c = setTextCell(ws2, 9 + i, 5, h);
    c.fill = solidFill(PALETTE.NAVY_DEEP);
    c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PALETTE.WHITE } };
    c.alignment = { vertical: 'middle', horizontal: 'center' };
    c.border = THIN_BORDER;
  });

  const tuntasPctVal =
    computation.filledCount > 0 ? computation.tuntasCount / computation.filledCount : 0;
  const belumPctVal =
    computation.filledCount > 0 ? computation.belumTuntasCount / computation.filledCount : 0;

  const styleKetuntasanRow = (
    r: number,
    statusLabel: string,
    tindakLabel: string,
    cntFormula: string,
    cntCached: number,
    pctFormula: string,
    pctCached: number,
    bg: string,
    fg: string
  ) => {
    const c0 = setTextCell(ws2, 9, r, statusLabel);
    const c1 = setTextCell(ws2, 10, r, tindakLabel);
    const c2 = setFormulaCell(ws2, 11, r, cntFormula, cntCached, '0');
    const c3 = setFormulaCell(ws2, 12, r, pctFormula, pctCached, '0.0%');
    [c0, c1, c2, c3].forEach((cell) => {
      cell.fill = solidFill(bg);
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: fg } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = THIN_BORDER;
    });
  };

  styleKetuntasanRow(
    6,
    'Tuntas',
    'Pengayaan',
    `COUNTIF(${tuntasRangeRef},"Tuntas")`,
    computation.tuntasCount,
    `IFERROR(L6/${terisiCellRef},0)`,
    tuntasPctVal,
    PALETTE.PASS_BG,
    PALETTE.PASS_FG
  );
  styleKetuntasanRow(
    7,
    'Belum Tuntas',
    'Remedial',
    `COUNTIF(${tuntasRangeRef},"Belum Tuntas")`,
    computation.belumTuntasCount,
    `IFERROR(L7/${terisiCellRef},0)`,
    belumPctVal,
    PALETTE.FAIL_BG,
    PALETTE.FAIL_FG
  );

  // Total Row (Row 8) for Table 3
  setTextCell(ws2, 9, 8, 'Total Terisi');
  setTextCell(ws2, 10, 8, `KKTP >= ${kktp}`);
  setFormulaCell(ws2, 11, 8, 'SUM(L6:L7)', computation.filledCount, '0');
  setFormulaCell(ws2, 12, 8, 'IFERROR(SUM(M6:M7),0)', computation.filledCount > 0 ? 1 : 0, '0.0%');
  styleRange(ws2, 8, 9, 8, 12, (cell) => {
    cell.fill = solidFill(PALETTE.SUBTOTAL_BG);
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PALETTE.NAVY } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = THIN_BORDER;
  });

  ws2.getRow(13).height = 12;

  // --- Bottom Left Table: DATA DAYA SERAP PER BUTIR SOAL (Cols A..H, Rows 14+) ---
  const itemTableTitleRow = 14;
  const itemTableHeaderRow = 15;
  const itemTableFirstRow = 16;

  styleBlockHeader(
    itemTableTitleRow,
    0,
    7,
    'DATA DAYA SERAP & TINGKAT KESUKARAN PER BUTIR SOAL'
  );

  ws2.getRow(itemTableHeaderRow).height = 24;
  const itemHeaders = [
    'No',
    'No Soal',
    'Jenis',
    'Bobot Maks',
    'Rata-rata',
    'Indikator / Materi',
    'Daya Serap (%)',
    'Kategori',
  ];
  itemHeaders.forEach((h, i) => {
    const c = setTextCell(ws2, i, itemTableHeaderRow, h);
    c.fill = solidFill(PALETTE.NAVY_DEEP);
    c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PALETTE.WHITE } };
    c.alignment = { vertical: 'middle', horizontal: i === 5 ? 'left' : 'center', indent: i === 5 ? 1 : 0 };
    c.border = THIN_BORDER;
  });

  computation.itemStats.forEach((st, idx) => {
    const r = itemTableFirstRow + idx;
    ws2.getRow(r).height = 21;
    const s1Col = questionColMap.get(st.key);
    const tipeLabel =
      st.group === 'PG' ? 'Pilihan Ganda' : st.group === 'IS' ? 'Isian Singkat' : 'Uraian';
    const summaryText = st.indikator
      ? `${st.indikator}${st.pertanyaan ? ` — ${st.pertanyaan.slice(0, 55)}` : ''}`
      : st.pertanyaan.slice(0, 70) || st.idSoal;

    setNumberCell(ws2, 0, r, idx + 1, '0');
    setTextCell(ws2, 1, r, `${st.shortLabel} (${st.idSoal})`);
    setTextCell(ws2, 2, r, tipeLabel);
    setTextCell(ws2, 5, r, summaryText);

    if (s1Col !== undefined && studentCount > 0) {
      setFormulaCell(ws2, 3, r, `${quotedSheet1}!${cellRef(s1Col, bobotRow)}`, st.bobot, '0.##');
      setFormulaCell(ws2, 4, r, `${quotedSheet1}!${cellRef(s1Col, avgRow)}`, st.avgScore, '0.00');
      setFormulaCell(
        ws2,
        6,
        r,
        `${quotedSheet1}!${cellRef(s1Col, dayaSerapRow)}`,
        st.dayaSerapRatio,
        '0.0%'
      );
      setFormulaCell(
        ws2,
        7,
        r,
        `${quotedSheet1}!${cellRef(s1Col, kesukaranRow)}`,
        st.tingkatKesukaran === 'Belum Ada Data' ? '-' : st.tingkatKesukaran
      );
    } else {
      setNumberCell(ws2, 3, r, st.bobot, '0.##');
      setNumberCell(ws2, 4, r, st.avgScore, '0.00');
      setNumberCell(ws2, 6, r, st.dayaSerapRatio, '0.0%');
      setTextCell(
        ws2,
        7,
        r,
        st.tingkatKesukaran === 'Belum Ada Data' ? '-' : st.tingkatKesukaran
      );
    }

    const rowBg = idx % 2 === 1 ? PALETTE.ZEBRA_BG : PALETTE.WHITE;
    styleRange(ws2, r, 0, r, 7, (cell, _row, c) => {
      let bg: string = rowBg;
      let fg: string = PALETTE.TEXT_DARK;
      let bold = c === 1 || c === 6;

      if (c === 2) {
        fg = st.group === 'PG' ? PALETTE.NAVY : PALETTE.TEAL;
        bold = true;
      }
      if (c === 7) {
        bold = true;
        if (st.tingkatKesukaran === 'Mudah') {
          bg = PALETTE.PASS_BG;
          fg = PALETTE.PASS_FG;
        } else if (st.tingkatKesukaran === 'Sedang') {
          bg = PALETTE.MED_BG;
          fg = PALETTE.MED_FG;
        } else if (st.tingkatKesukaran === 'Sukar') {
          bg = PALETTE.FAIL_BG;
          fg = PALETTE.FAIL_FG;
        }
      }

      cell.fill = solidFill(bg);
      cell.font = { name: 'Calibri', size: 10, bold, color: { argb: fg } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: c === 1 || c === 5 ? 'left' : 'center',
        indent: c === 1 || c === 5 ? 1 : 0,
      };
      cell.border = THIN_BORDER;
    });
  });

  // --- Bottom Right: Colored Canvas PNG Charts via workbook.addImage(...) ---
  if (typeof document !== 'undefined') {
    const barChartDataUrl = renderDayaSerapBarChartPng({
      itemStats: computation.itemStats,
      titleSubtitle: `${mapelLabel} · ${paketLabel}`,
    });
    if (barChartDataUrl) {
      const barImageId = wb.addImage({
        base64: barChartDataUrl,
        extension: 'png',
      });
      ws2.addImage(barImageId, {
        tl: { col: 9, row: 13 }, // Anchored cleanly at J14 beside the Daya Serap table
        ext: { width: 650, height: 325 },
      });
    }

    const pieChartDataUrl = renderKetuntasanPieChartPng({
      tuntasCount: computation.tuntasCount,
      belumTuntasCount: computation.belumTuntasCount,
      kktp,
      avgNilaiAkhir: computation.avgNilaiAkhir,
    });
    if (pieChartDataUrl) {
      const pieImageId = wb.addImage({
        base64: pieChartDataUrl,
        extension: 'png',
      });
      ws2.addImage(pieImageId, {
        tl: { col: 9, row: 31 }, // Positioned cleanly below the bar chart at J32
        ext: { width: 650, height: 280 },
      });
    }
  }

  // Sheet 2 Column Widths (Cols A..M, plus N..P comfortable margin for charts)
  const widths2 = [
    6, // A: No
    22, // B: No Soal
    15, // C: Jenis | Table 1 Nilai
    11.5, // D: Bobot Maks (also clean gap between Table 1 and Table 2)
    13, // E: Rata-rata | Table 2 Predikat
    24, // F: Indikator / Materi | Table 2 Kriteria Nilai
    14.5, // G: Daya Serap (%) | Table 2 Jumlah
    15, // H: Kategori | Table 2 Persentase
    3.5, // I: Clean gap before Table 3 & Charts
    16, // J: Table 3 Status | Chart left edge
    15, // K: Table 3 Tindak Lanjut
    11, // L: Table 3 Jumlah
    14, // M: Table 3 Persentase
  ];
  widths2.forEach((w, idx) => {
    ws2.getColumn(idx + 1).width = w;
  });

  const mapelSlug =
    filterMapel === 'Semua'
      ? 'semua-mapel'
      : normalizeMapelCode(filterMapel).toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const dateTag = new Date().toISOString().slice(0, 10);
  await downloadWorkbookXlsx(
    wb,
    `analisis-${jenisLabel.toLowerCase()}-${mapelSlug}-${dateTag}.xlsx`
  );

  return {
    studentCount: computation.studentRows.length,
    questionCount: computation.allQuestions.length,
    sheet1Name,
  };
}

export async function exportRaportToExcel(
  raportRows: RaportRow[],
  mapelList: string[],
  semesterLabel: string,
  kktp: number,
  kktpByMapel?: Record<string, number>
): Promise<number> {
  const WorkbookCtor = getExcelWorkbookClass();
  const wb = new WorkbookCtor();
  wb.creator = 'Portal Belajar Kelas 5 SD Negeri 1 Dauh Waru';
  wb.created = new Date();

  const getMapelThreshold = (code: string): number => {
    const norm = normalizeMapelCode(code);
    if (kktpByMapel && kktpByMapel[norm] !== undefined) return kktpByMapel[norm];
    return kktp;
  };
  const hasCustomKktp = mapelList.some((m) => getMapelThreshold(m) !== kktp);
  const kktpInfoLabel = hasCustomKktp
    ? `KKTP per Mapel (Default ${kktp})`
    : `KKTP: ${kktp}`;

  const totalCols = mapelList.length + 4;
  const ws = wb.addWorksheet(sanitizeSheetName(`Raport ${semesterLabel}`), {
    views: [{ state: 'frozen', xSplit: 2, ySplit: 4, topLeftCell: 'C5', activeCell: 'C5' }],
  });

  setTextCell(ws, 0, 1, `REKAP RAPORT ${semesterLabel.toUpperCase()} — SD NEGERI 1 DAUH WARU`);
  ws.mergeCells(1, 1, 1, totalCols);
  ws.getRow(1).height = 30;
  styleRange(ws, 1, 0, 1, totalCols - 1, (cell) => {
    cell.fill = solidFill(PALETTE.NAVY);
    cell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: PALETTE.WHITE } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  });

  setTextCell(ws, 0, 2, `${kktpInfoLabel} · Sumber: Evaluasi Resmi (UH, STS, SAS, SAT)`);
  ws.mergeCells(2, 1, 2, totalCols);
  ws.getRow(2).height = 21;
  styleRange(ws, 2, 0, 2, totalCols - 1, (cell) => {
    cell.fill = solidFill(PALETTE.BOBOT_BG);
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PALETTE.NAVY } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  });

  ws.getRow(3).height = 8;

  const headers = [
    'No. Absen',
    'Nama Siswa',
    ...mapelList.map(getMapelLabel),
    'Rata-Rata',
    'Status KKTP',
  ];
  ws.getRow(4).height = 25;
  headers.forEach((h, i) => {
    const c = setTextCell(ws, i, 4, h);
    c.fill = solidFill(PALETTE.NAVY);
    c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PALETTE.WHITE } };
    c.alignment = { vertical: 'middle', horizontal: i === 1 ? 'left' : 'center', indent: i === 1 ? 1 : 0, wrapText: true };
    c.border = THIN_BORDER;
  });

  raportRows.forEach((row, idx) => {
    const r = 5 + idx;
    ws.getRow(r).height = 21;
    const nums = mapelList.map((m) => {
      const val = row[m];
      return val !== '' && val !== null && val !== undefined ? Number(val) : null;
    });
    const valid = nums.filter((v): v is number => typeof v === 'number' && !Number.isNaN(v));
    const avg =
      valid.length > 0
        ? Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 10) / 10
        : null;
    const status = avg === null ? '-' : avg >= kktp ? 'Tuntas' : 'Perlu Bimbingan';

    setNumberCell(ws, 0, r, Number(row.No_Absen) || idx + 1, '0');
    setTextCell(ws, 1, r, row.Nama_Siswa);
    nums.forEach((v, mIdx) => {
      if (v !== null) {
        setNumberCell(ws, 2 + mIdx, r, v, '0.#');
      }
    });

    const avgCol = 2 + mapelList.length;
    const statusCol = avgCol + 1;
    const mapelRange = `${cellRef(2, r)}:${cellRef(2 + mapelList.length - 1, r)}`;
    setFormulaCell(
      ws,
      avgCol,
      r,
      `IF(COUNT(${mapelRange})=0,"",AVERAGE(${mapelRange}))`,
      avg ?? '',
      '0.0'
    );
    setFormulaCell(
      ws,
      statusCol,
      r,
      `IF(${cellRef(avgCol, r)}="","-",IF(${cellRef(avgCol, r)}>=${kktp},"Tuntas","Perlu Bimbingan"))`,
      status
    );

    const zebraBg = idx % 2 === 1 ? PALETTE.ZEBRA_BG : PALETTE.WHITE;
    styleRange(ws, r, 0, r, totalCols - 1, (cell, _row, c) => {
      let bg: string = zebraBg;
      let fg: string = PALETTE.TEXT_DARK;
      let bold = c === 1 || c >= avgCol;

      if (c >= avgCol && status === 'Tuntas') {
        bg = PALETTE.PASS_BG;
        fg = PALETTE.PASS_FG;
      } else if (c >= avgCol && status === 'Perlu Bimbingan') {
        bg = PALETTE.FAIL_BG;
        fg = PALETTE.FAIL_FG;
      }

      cell.fill = solidFill(bg);
      cell.font = { name: 'Calibri', size: 10, bold, color: { argb: fg } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: c === 1 ? 'left' : 'center',
        indent: c === 1 ? 1 : 0,
      };
      cell.border = THIN_BORDER;
    });
  });

  const widths = [11, 26, ...mapelList.map(() => 15), 13, 18];
  widths.forEach((w, idx) => {
    ws.getColumn(idx + 1).width = w;
  });

  const dateTag = new Date().toISOString().slice(0, 10);
  await downloadWorkbookXlsx(
    wb,
    `rekap-raport-${semesterLabel.toLowerCase().replace(/\s+/g, '')}-${dateTag}.xlsx`
  );
  return raportRows.length;
}

