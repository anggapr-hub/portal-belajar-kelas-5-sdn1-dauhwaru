import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Award,
  BarChart3,
  CheckCircle2,
  FileSpreadsheet,
  TrendingUp,
  Users,
} from 'lucide-react';
import { getMapelLabel } from '../../constants';
import {
  deduplicateLogEvaluasi,
  formatWaktuIndo,
  isNonPgTipe,
  normalizeJenisTes,
  normalizeMapelCode,
  normalizeSemester,
  parseDetailJawaban,
} from '../../services/gasApi';
import { LogEvaluasiItem, RaportRow } from '../../types';

export type AnalisisJenisFilter = 'SEMUA' | 'UH' | 'STS' | 'SAS' | 'SAT';
export type AnalisisSemesterFilter = 'Semua' | 'Semester 1' | 'Semester 2';

const OFFICIAL_JENIS_LIST = ['UH', 'STS', 'SAS', 'SAT'] as const;

export function isOfficialEvaluasiRecord(row: LogEvaluasiItem): boolean {
  const j = normalizeJenisTes(row.Jenis_Tes || '').toUpperCase();
  const m = normalizeMapelCode(row.Mapel || '');
  if (j.includes('GASING') || m.includes('GASING')) return false;
  return j === 'UH' || j === 'STS' || j === 'SAS' || j === 'SAT';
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

function normalizeOfficialJenis(raw: string): 'UH' | 'STS' | 'SAS' | 'SAT' | null {
  const upper = normalizeJenisTes(raw).toUpperCase();
  if (upper.includes('STS') || upper.includes('PTS')) return 'STS';
  if (upper.includes('SAS') || upper.includes('PAS')) return 'SAS';
  if (upper.includes('SAT') || upper.includes('PAT')) return 'SAT';
  if (upper.includes('UH') || upper.includes('ULANGAN')) return 'UH';
  return null;
}

export interface ExcelExportFilterOptions {
  logEvaluasi: LogEvaluasiItem[];
  mapelList: string[];
  kktp: number;
  filterSemester: AnalisisSemesterFilter;
  filterMapel: string;
  filterJenis: AnalisisJenisFilter;
}

export function exportEvaluasiToExcel(opts: ExcelExportFilterOptions): number {
  const { logEvaluasi, mapelList, kktp, filterSemester, filterMapel, filterJenis } = opts;

  const filtered = deduplicateLogEvaluasi(logEvaluasi)
    .filter((row) => {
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
      return true;
    })
    .sort((a, b) => {
      const absDiff = (Number(a.No_Absen) || 0) - (Number(b.No_Absen) || 0);
      if (absDiff !== 0) return absDiff;
      return String(a.Nama_Siswa).localeCompare(String(b.Nama_Siswa), 'id');
    });

  // Sheet 1: Rekap Utama (Student x Mapel x Semester with UH/STS/SAS/SAT & Average)
  type RekapGroup = {
    absen: string;
    nama: string;
    semester: string;
    mapel: string;
    UH: number[];
    STS: number[];
    SAS: number[];
    SAT: number[];
  };
  const rekapMap = new Map<string, RekapGroup>();
  filtered.forEach((r) => {
    if (!isEvaluasiNumericReady(r)) return;
    const j = normalizeOfficialJenis(r.Jenis_Tes || '');
    if (!j) return;
    const sem = normalizeSemester(r.Semester);
    const mapelCode = normalizeMapelCode(r.Mapel);
    const key = `${r.No_Absen}::${r.Nama_Siswa}::${sem}::${mapelCode}`;
    if (!rekapMap.has(key)) {
      rekapMap.set(key, {
        absen: String(r.No_Absen || '-'),
        nama: String(r.Nama_Siswa || '-'),
        semester: sem,
        mapel: mapelCode,
        UH: [],
        STS: [],
        SAS: [],
        SAT: [],
      });
    }
    rekapMap.get(key)![j].push(Number(r.Skor || 0));
  });

  const avgOf = (arr: number[]): number | '' =>
    arr.length > 0 ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : '';

  const rekapRows = Array.from(rekapMap.values()).map((g) => {
    const uhAvg = avgOf(g.UH);
    const stsAvg = avgOf(g.STS);
    const sasAvg = avgOf(g.SAS);
    const satAvg = avgOf(g.SAT);
    const allScores = [...g.UH, ...g.STS, ...g.SAS, ...g.SAT];
    const overallAvg =
      allScores.length > 0
        ? Math.round((allScores.reduce((a, b) => a + b, 0) / allScores.length) * 10) / 10
        : '';
    const status =
      overallAvg === ''
        ? 'Menunggu'
        : Number(overallAvg) >= kktp
        ? 'Tuntas'
        : 'Perlu Bimbingan';
    return [
      Number(g.absen) || g.absen,
      g.nama,
      g.semester,
      getMapelLabel(g.mapel),
      uhAvg,
      stsAvg,
      sasAvg,
      satAvg,
      overallAvg,
      status,
    ];
  });

  const sheet1Aoa: Array<Array<string | number>> = [
    ['REKAPITULASI NILAI EVALUASI SISWA - SD NEGERI 1 DAUH WARU'],
    [
      `Filter: Semester=${filterSemester} | Mapel=${filterMapel === 'Semua' ? 'Semua Mapel' : getMapelLabel(filterMapel)} | Jenis=${filterJenis} | KKTP=${kktp}`,
    ],
    [],
    [
      'No. Absen',
      'Nama Siswa',
      'Semester',
      'Mata Pelajaran',
      'Rata-Rata UH',
      'STS',
      'SAS',
      'SAT',
      'Rata-Rata Akhir',
      'Ketuntasan KKTP',
    ],
    ...rekapRows,
  ];

  // Sheet 2: Rincian UH_STS_SAS_SAT (per attempt)
  const rincianRows = filtered.map((r) => {
    const ready = isEvaluasiNumericReady(r);
    const skorVal = ready ? Number(r.Skor || 0) : '';
    return [
      formatWaktuIndo(r.Waktu),
      Number(r.No_Absen) || r.No_Absen,
      r.Nama_Siswa,
      normalizeSemester(r.Semester),
      normalizeOfficialJenis(r.Jenis_Tes || '') || r.Jenis_Tes,
      getMapelLabel(r.Mapel),
      r.Paket_Soal || '-',
      skorVal,
      ready ? (Number(r.Skor) >= kktp ? 'Tuntas' : 'Perlu Bimbingan') : 'Menunggu Koreksi Guru',
      r.Status_Koreksi || 'Selesai',
      Number(r.Pelanggaran_Tab || 0),
      r.Catatan_Guru || '',
    ];
  });

  const sheet2Aoa: Array<Array<string | number>> = [
    ['RINCIAN LOG PENGERJAAN EVALUASI RESMI (UH, STS, SAS, SAT)'],
    [],
    [
      'Waktu Pengerjaan',
      'No. Absen',
      'Nama Siswa',
      'Semester',
      'Jenis Tes',
      'Mata Pelajaran',
      'Paket Soal',
      'Skor',
      'Status KKTP',
      'Status Koreksi',
      'Pelanggaran Tab',
      'Catatan Guru',
    ],
    ...rincianRows,
  ];

  // Sheet 3: Ringkasan Analisis
  const numericRows = filtered.filter(isEvaluasiNumericReady);
  const allScores = numericRows.map((r) => Number(r.Skor || 0));
  const avgAll =
    allScores.length > 0
      ? Math.round((allScores.reduce((a, b) => a + b, 0) / allScores.length) * 10) / 10
      : 0;
  const maxAll = allScores.length > 0 ? Math.max(...allScores) : 0;
  const minAll = allScores.length > 0 ? Math.min(...allScores) : 0;
  const tuntasCount = allScores.filter((s) => s >= kktp).length;
  const passRate = allScores.length > 0 ? Math.round((tuntasCount / allScores.length) * 1000) / 10 : 0;

  const targetMapels =
    filterMapel === 'Semua' ? mapelList : [normalizeMapelCode(filterMapel)];

  const mapelSummaryRows = targetMapels.map((m) => {
    const mRows = numericRows.filter((r) => normalizeMapelCode(r.Mapel) === normalizeMapelCode(m));
    const byJenis = (j: typeof OFFICIAL_JENIS_LIST[number]) => {
      const vals = mRows
        .filter((r) => normalizeOfficialJenis(r.Jenis_Tes || '') === j)
        .map((r) => Number(r.Skor || 0));
      return avgOf(vals);
    };
    const vals = mRows.map((r) => Number(r.Skor || 0));
    const mAvg = avgOf(vals);
    const mMax = vals.length > 0 ? Math.max(...vals) : '';
    const mMin = vals.length > 0 ? Math.min(...vals) : '';
    const mTuntas =
      vals.length > 0
        ? Math.round((vals.filter((v) => v >= kktp).length / vals.length) * 1000) / 10
        : '';
    return [
      getMapelLabel(m),
      vals.length,
      byJenis('UH'),
      byJenis('STS'),
      byJenis('SAS'),
      byJenis('SAT'),
      mAvg,
      mMax,
      mMin,
      mTuntas !== '' ? `${mTuntas}%` : '',
    ];
  });

  const sheet3Aoa: Array<Array<string | number>> = [
    ['RINGKASAN ANALISIS NILAI EVALUASI'],
    ['Metrik Umum', 'Nilai'],
    ['Total Pengerjaan Resmi (Selesai Dikoreksi)', numericRows.length],
    ['Menunggu Koreksi Guru', filtered.length - numericRows.length],
    ['Rata-Rata Keseluruhan', numericRows.length > 0 ? avgAll : '-'],
    ['Nilai Tertinggi', numericRows.length > 0 ? maxAll : '-'],
    ['Nilai Terendah', numericRows.length > 0 ? minAll : '-'],
    ['KKTP Kelas 5', kktp],
    ['Ketuntasan KKTP (%)', numericRows.length > 0 ? `${passRate}%` : '-'],
    [],
    ['ANALISIS PER MATA PELAJARAN & JENIS TES'],
    [
      'Mata Pelajaran',
      'Jumlah Data',
      'Rata UH',
      'Rata STS',
      'Rata SAS',
      'Rata SAT',
      'Rata Total',
      'Tertinggi',
      'Terendah',
      'Ketuntasan (%)',
    ],
    ...mapelSummaryRows,
  ];

  const wb = XLSX.utils.book_new();
  const ws1 = XLSX.utils.aoa_to_sheet(sheet1Aoa);
  ws1['!cols'] = [
    { wch: 11 },
    { wch: 26 },
    { wch: 14 },
    { wch: 22 },
    { wch: 14 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 16 },
    { wch: 18 },
  ];
  XLSX.utils.book_append_sheet(wb, ws1, 'Rekap Utama');

  const ws2 = XLSX.utils.aoa_to_sheet(sheet2Aoa);
  ws2['!cols'] = [
    { wch: 20 },
    { wch: 11 },
    { wch: 26 },
    { wch: 14 },
    { wch: 11 },
    { wch: 22 },
    { wch: 14 },
    { wch: 10 },
    { wch: 18 },
    { wch: 22 },
    { wch: 16 },
    { wch: 30 },
  ];
  XLSX.utils.book_append_sheet(wb, ws2, 'Rincian UH_STS_SAS_SAT');

  const ws3 = XLSX.utils.aoa_to_sheet(sheet3Aoa);
  ws3['!cols'] = [
    { wch: 34 },
    { wch: 14 },
    { wch: 12 },
    { wch: 12 },
    { wch: 12 },
    { wch: 12 },
    { wch: 13 },
    { wch: 12 },
    { wch: 12 },
    { wch: 16 },
  ];
  XLSX.utils.book_append_sheet(wb, ws3, 'Ringkasan Analisis');

  const dateTag = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `analisis-nilai-evaluasi-kelas5-${dateTag}.xlsx`);
  return filtered.length;
}

export function exportRaportToExcel(
  raportRows: RaportRow[],
  mapelList: string[],
  semesterLabel: string,
  kktp: number
): number {
  const headers = ['No. Absen', 'Nama Siswa', ...mapelList.map(getMapelLabel), 'Rata-Rata', 'Status KKTP'];
  const rows = raportRows.map((row) => {
    const nums = mapelList.map((m) => {
      const val = row[m];
      return val !== '' && val !== null && val !== undefined ? Number(val) : '';
    });
    const valid = nums.filter((v): v is number => typeof v === 'number' && !Number.isNaN(v));
    const avg =
      valid.length > 0
        ? Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 10) / 10
        : '';
    const status =
      avg === '' ? '-' : Number(avg) >= kktp ? 'Tuntas' : 'Perlu Bimbingan';
    return [Number(row.No_Absen) || row.No_Absen, row.Nama_Siswa, ...nums, avg, status];
  });

  const aoa: Array<Array<string | number>> = [
    [`REKAP RAPORT ${semesterLabel.toUpperCase()} - SD NEGERI 1 DAUH WARU`],
    [`KKTP: ${kktp} | Sumber: Evaluasi Resmi (UH, STS, SAS, SAT)`],
    [],
    headers,
    ...rows,
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [
    { wch: 11 },
    { wch: 26 },
    ...mapelList.map(() => ({ wch: 15 })),
    { wch: 13 },
    { wch: 18 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, `Raport ${semesterLabel}`);
  const dateTag = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `rekap-raport-${semesterLabel.toLowerCase().replace(/\s+/g, '')}-${dateTag}.xlsx`);
  return raportRows.length;
}

interface GuruAnalisisEvaluasiPanelProps {
  logEvaluasi: LogEvaluasiItem[];
  mapelList: string[];
  kktp: number;
  filterSemester: AnalisisSemesterFilter;
  filterMapel: string;
  filterJenis: AnalisisJenisFilter;
  onFilterSemesterChange: (val: AnalisisSemesterFilter) => void;
  onFilterMapelChange: (val: string) => void;
  onFilterJenisChange: (val: AnalisisJenisFilter) => void;
  onExportExcel: () => void;
}

export const GuruAnalisisEvaluasiPanel: React.FC<GuruAnalisisEvaluasiPanelProps> = ({
  logEvaluasi,
  mapelList,
  kktp,
  filterSemester,
  filterMapel,
  filterJenis,
  onFilterSemesterChange,
  onFilterMapelChange,
  onFilterJenisChange,
  onExportExcel,
}) => {
  const [hoveredJenis, setHoveredJenis] = useState<string | null>(null);

  const officialRows = useMemo(() => {
    return deduplicateLogEvaluasi(logEvaluasi).filter((row) => {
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
      return true;
    });
  }, [logEvaluasi, filterSemester, filterMapel, filterJenis]);

  const numericRows = useMemo(() => officialRows.filter(isEvaluasiNumericReady), [officialRows]);
  const pendingCount = officialRows.length - numericRows.length;

  const kpis = useMemo(() => {
    if (numericRows.length === 0) {
      return {
        avg: 0,
        max: 0,
        min: 0,
        tuntasCount: 0,
        bimbinganCount: 0,
        passRate: 0,
        uniqueStudents: 0,
      };
    }
    const scores = numericRows.map((r) => Number(r.Skor || 0));
    const avg = Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10;
    const max = Math.max(...scores);
    const min = Math.min(...scores);
    const tuntasCount = scores.filter((s) => s >= kktp).length;
    const bimbinganCount = scores.length - tuntasCount;
    const passRate = Math.round((tuntasCount / scores.length) * 1000) / 10;
    const uniqueStudents = new Set(
      numericRows.map((r) => `${String(r.No_Absen).trim()}::${String(r.Nama_Siswa).trim().toLowerCase()}`)
    ).size;
    return { avg, max, min, tuntasCount, bimbinganCount, passRate, uniqueStudents };
  }, [numericRows, kktp]);

  const perJenisStats = useMemo(() => {
    return OFFICIAL_JENIS_LIST.map((jenis) => {
      const rows = numericRows.filter((r) => normalizeOfficialJenis(r.Jenis_Tes || '') === jenis);
      const scores = rows.map((r) => Number(r.Skor || 0));
      const avg =
        scores.length > 0 ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : 0;
      const tuntas = scores.filter((s) => s >= kktp).length;
      const passPct = scores.length > 0 ? Math.round((tuntas / scores.length) * 100) : 0;
      return {
        jenis,
        count: scores.length,
        avg,
        max: scores.length > 0 ? Math.max(...scores) : 0,
        min: scores.length > 0 ? Math.min(...scores) : 0,
        passPct,
      };
    });
  }, [numericRows, kktp]);

  const perMapelStats = useMemo(() => {
    const targets = filterMapel === 'Semua' ? mapelList : [normalizeMapelCode(filterMapel)];
    return targets.map((code) => {
      const rows = numericRows.filter(
        (r) => normalizeMapelCode(r.Mapel) === normalizeMapelCode(code)
      );
      const scores = rows.map((r) => Number(r.Skor || 0));
      const avg =
        scores.length > 0 ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : 0;
      const byJenis = (j: typeof OFFICIAL_JENIS_LIST[number]) => {
        const sub = rows
          .filter((r) => normalizeOfficialJenis(r.Jenis_Tes || '') === j)
          .map((r) => Number(r.Skor || 0));
        return sub.length > 0
          ? Math.round((sub.reduce((a, b) => a + b, 0) / sub.length) * 10) / 10
          : null;
      };
      const tuntas = scores.filter((s) => s >= kktp).length;
      return {
        code,
        label: getMapelLabel(code),
        count: scores.length,
        avg,
        max: scores.length > 0 ? Math.max(...scores) : null,
        min: scores.length > 0 ? Math.min(...scores) : null,
        uh: byJenis('UH'),
        sts: byJenis('STS'),
        sas: byJenis('SAS'),
        sat: byJenis('SAT'),
        passPct: scores.length > 0 ? Math.round((tuntas / scores.length) * 100) : null,
      };
    });
  }, [numericRows, mapelList, filterMapel, kktp]);

  const scoreDistribution = useMemo(() => {
    const bands = [
      { label: 'Sangat Baik (90–100)', min: 90, max: 100, color: '#059669' },
      { label: `Tuntas (${kktp}–89)`, min: kktp, max: 89.99, color: '#2563EB' },
      { label: `Cukup (60–${Math.max(60, kktp - 1)})`, min: 60, max: kktp - 0.01, color: '#D97706' },
      { label: 'Perlu Bimbingan (< 60)', min: 0, max: 59.99, color: '#E11D48' },
    ];
    return bands.map((b) => {
      const count = numericRows.filter((r) => {
        const s = Number(r.Skor || 0);
        return s >= b.min && s <= b.max;
      }).length;
      const pct = numericRows.length > 0 ? Math.round((count / numericRows.length) * 100) : 0;
      return { ...b, count, pct };
    });
  }, [numericRows, kktp]);

  const jenisColors: Record<string, string> = {
    UH: '#2563EB',
    STS: '#7C3AED',
    SAS: '#059669',
    SAT: '#E11D48',
  };

  return (
    <div className="space-y-5 animate-view-enter">
      {/* Filter & Export Bar */}
      <div className="surface-card rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter semester analisis"
            value={filterSemester}
            onChange={(e) => onFilterSemesterChange(e.target.value as AnalisisSemesterFilter)}
            className="px-3.5 py-2 text-xs sm:text-sm font-semibold bg-white border border-[#CBD5E1] rounded-xl text-[#334155] focus:outline-none focus:border-[#4F46E5]"
          >
            <option value="Semua">Semua Semester</option>
            <option value="Semester 1">Semester 1</option>
            <option value="Semester 2">Semester 2</option>
          </select>

          <select
            aria-label="Filter mata pelajaran analisis"
            value={filterMapel}
            onChange={(e) => onFilterMapelChange(e.target.value)}
            className="px-3.5 py-2 text-xs sm:text-sm font-semibold bg-white border border-[#CBD5E1] rounded-xl text-[#334155] focus:outline-none focus:border-[#4F46E5]"
          >
            <option value="Semua">Semua Mata Pelajaran</option>
            {mapelList.map((m) => (
              <option key={m} value={m}>
                {getMapelLabel(m)}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter jenis tes analisis"
            value={filterJenis}
            onChange={(e) => onFilterJenisChange(e.target.value as AnalisisJenisFilter)}
            className="px-3.5 py-2 text-xs sm:text-sm font-semibold bg-white border border-[#CBD5E1] rounded-xl text-[#334155] focus:outline-none focus:border-[#4F46E5]"
          >
            <option value="SEMUA">Semua Jenis (UH, STS, SAS, SAT)</option>
            <option value="UH">UH (Ulangan Harian)</option>
            <option value="STS">STS</option>
            <option value="SAS">SAS</option>
            <option value="SAT">SAT</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {pendingCount > 0 && (
            <span className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-800 tabular-nums">
              {pendingCount} pengerjaan menunggu koreksi uraian (belum dihitung)
            </span>
          )}
          <button
            type="button"
            onClick={onExportExcel}
            className="btn-depth inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 border border-emerald-600 rounded-xl"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Unduh Excel (.xlsx)</span>
          </button>
        </div>
      </div>

      {/* KPI Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="surface-card rounded-2xl p-4 sm:p-5 border-blue-200/80">
          <div className="flex items-center justify-between gap-2 text-xs font-bold text-blue-700 mb-2">
            <span>RATA-RATA KELAS</span>
            <TrendingUp className="w-4 h-4" />
          </div>
          <p className="text-3xl font-extrabold font-mono tabular-nums text-slate-900">
            {numericRows.length > 0 ? kpis.avg : '-'}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {numericRows.length > 0
              ? kpis.avg >= kktp
                ? `Di atas batas KKTP (${kktp})`
                : `Di bawah batas KKTP (${kktp})`
              : 'Belum ada nilai selesai'}
          </p>
        </div>

        <div className="surface-card rounded-2xl p-4 sm:p-5 border-emerald-200/80">
          <div className="flex items-center justify-between gap-2 text-xs font-bold text-emerald-700 mb-2">
            <span>KETUNTASAN KKTP ({kktp})</span>
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <p className="text-3xl font-extrabold font-mono tabular-nums text-emerald-700">
            {numericRows.length > 0 ? `${kpis.passRate}%` : '-'}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {kpis.tuntasCount} tuntas · {kpis.bimbinganCount} perlu bimbingan
          </p>
        </div>

        <div className="surface-card rounded-2xl p-4 sm:p-5 border-violet-200/80">
          <div className="flex items-center justify-between gap-2 text-xs font-bold text-violet-700 mb-2">
            <span>RENTANG NILAI</span>
            <Award className="w-4 h-4" />
          </div>
          <div className="flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-3xl font-extrabold text-slate-900">
              {numericRows.length > 0 ? kpis.max : '-'}
            </span>
            <span className="text-xs font-bold text-slate-400">/</span>
            <span className="text-lg font-bold text-slate-600">
              {numericRows.length > 0 ? kpis.min : '-'}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">Nilai tertinggi / terendah</p>
        </div>

        <div className="surface-card rounded-2xl p-4 sm:p-5 border-slate-200">
          <div className="flex items-center justify-between gap-2 text-xs font-bold text-slate-600 mb-2">
            <span>TOTAL EVALUASI RESMI</span>
            <Users className="w-4 h-4" />
          </div>
          <p className="text-3xl font-extrabold font-mono tabular-nums text-slate-900">
            {numericRows.length}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {kpis.uniqueStudents} siswa · Non-GASING (UH/STS/SAS/SAT)
          </p>
        </div>
      </div>

      {/* Charts Grid */}
      {numericRows.length === 0 ? (
        <div className="surface-card rounded-2xl p-10 text-center space-y-2">
          <BarChart3 className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-700">
            Belum ada data nilai evaluasi resmi pada kombinasi filter yang dipilih.
          </p>
          <p className="text-xs text-slate-500">
            Coba pilih "Semua Semester" atau "Semua Mata Pelajaran" untuk melihat grafik analisis.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Chart 1: Comparison by Jenis Tes (UH, STS, SAS, SAT) */}
          <div className="lg:col-span-5 surface-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Perbandingan Rata-Rata per Jenis Tes
                </h3>
                <p className="text-xs text-slate-500">
                  Garis putus-putus menandakan batas KKTP ({kktp})
                </p>
              </div>
            </div>

            <div className="relative pt-2">
              <svg viewBox="0 0 360 210" className="w-full h-52 overflow-visible" role="img" aria-label="Grafik perbandingan rata-rata per jenis tes">
                {/* Horizontal grid lines (0, 25, 50, 75, 100) */}
                {[0, 25, 50, 75, 100].map((tick) => {
                  const y = 170 - (tick / 100) * 140;
                  return (
                    <g key={tick}>
                      <line x1={32} y1={y} x2={344} y2={y} stroke="#E2E8F0" strokeWidth={1} />
                      <text x={24} y={y + 4} textAnchor="end" fontSize="10" fill="#64748B">
                        {tick}
                      </text>
                    </g>
                  );
                })}

                {/* KKTP Reference Line */}
                {(() => {
                  const kktpY = 170 - (Math.min(100, Math.max(0, kktp)) / 100) * 140;
                  return (
                    <g>
                      <line
                        x1={32}
                        y1={kktpY}
                        x2={344}
                        y2={kktpY}
                        stroke="#E11D48"
                        strokeWidth={1.5}
                        strokeDasharray="4 4"
                      />
                      <text
                        x={344}
                        y={kktpY - 4}
                        textAnchor="end"
                        fontSize="10"
                        fontWeight="700"
                        fill="#E11D48"
                      >
                        KKTP {kktp}
                      </text>
                    </g>
                  );
                })()}

                {/* Bars */}
                {perJenisStats.map((st, idx) => {
                  const barWidth = 44;
                  const x = 56 + idx * 72;
                  const barHeight = st.count > 0 ? Math.max(4, (st.avg / 100) * 140) : 0;
                  const y = 170 - barHeight;
                  const isHovered = hoveredJenis === st.jenis;
                  return (
                    <g
                      key={st.jenis}
                      onMouseEnter={() => setHoveredJenis(st.jenis)}
                      onMouseLeave={() => setHoveredJenis(null)}
                      className="cursor-pointer"
                    >
                      <rect
                        x={x}
                        y={30}
                        width={barWidth}
                        height={140}
                        rx={8}
                        fill="#F8FAFC"
                      />
                      {st.count > 0 && (
                        <rect
                          x={x}
                          y={y}
                          width={barWidth}
                          height={barHeight}
                          rx={8}
                          fill={jenisColors[st.jenis]}
                          opacity={hoveredJenis && !isHovered ? 0.55 : 0.92}
                        />
                      )}
                      <text
                        x={x + barWidth / 2}
                        y={st.count > 0 ? Math.max(18, y - 6) : 162}
                        textAnchor="middle"
                        fontSize="11"
                        fontWeight="700"
                        fill={st.count > 0 ? '#0F172A' : '#94A3B8'}
                      >
                        {st.count > 0 ? st.avg : '-'}
                      </text>
                      <text
                        x={x + barWidth / 2}
                        y={188}
                        textAnchor="middle"
                        fontSize="11"
                        fontWeight="700"
                        fill="#334155"
                      >
                        {st.jenis}
                      </text>
                      <text
                        x={x + barWidth / 2}
                        y={202}
                        textAnchor="middle"
                        fontSize="9.5"
                        fill="#64748B"
                      >
                        {st.count} data
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>

          {/* Chart 2: Mapel Average Comparison */}
          <div className="lg:col-span-7 surface-card rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Perbandingan Rata-Rata Antar-Mata Pelajaran
                </h3>
                <p className="text-xs text-slate-500">
                  Menampilkan rata-rata nilai dan persentase ketuntasan per mapel
                </p>
              </div>
              <span className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-0.5 rounded-full">
                KKTP: {kktp}
              </span>
            </div>

            <div className="space-y-3">
              {perMapelStats.map((m) => {
                const isTuntas = m.count > 0 && m.avg >= kktp;
                return (
                  <div key={m.code} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-800 truncate">{m.label}</span>
                      <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                        <span className="text-[11px] text-slate-500">({m.count} tes)</span>
                        <span
                          className={`font-bold ${
                            m.count === 0
                              ? 'text-slate-400'
                              : isTuntas
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {m.count > 0 ? m.avg : '-'}
                        </span>
                      </div>
                    </div>
                    <div className="relative h-3 rounded-full bg-slate-100 overflow-hidden">
                      {m.count > 0 && (
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            isTuntas ? 'bg-emerald-600' : 'bg-amber-500'
                          }`}
                          style={{ width: `${Math.min(100, Math.max(2, m.avg))}%` }}
                        />
                      )}
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-rose-600/80"
                        style={{ left: `${Math.min(100, Math.max(0, kktp))}%` }}
                        title={`Batas KKTP: ${kktp}`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Chart 3: Sebaran Ketuntasan & Rentang Nilai */}
          <div className="lg:col-span-5 surface-card rounded-2xl p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Sebaran Ketuntasan &amp; Rentang Nilai Siswa
              </h3>
              <p className="text-xs text-slate-500">
                Distribusi skor terhadap kriteria ketuntasan ({kktp})
              </p>
            </div>

            <div className="flex items-center gap-5">
              {/* Donut Ring */}
              <div className="relative w-28 h-28 shrink-0">
                <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
                  <circle
                    cx="50"
                    cy="50"
                    r="38"
                    fill="none"
                    stroke="#F1F5F9"
                    strokeWidth="14"
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r="38"
                    fill="none"
                    stroke="#059669"
                    strokeWidth="14"
                    strokeDasharray={`${(kpis.passRate / 100) * 238.76} 238.76`}
                    strokeLinecap="round"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-lg font-extrabold font-mono tabular-nums text-slate-900">
                    {Math.round(kpis.passRate)}%
                  </span>
                  <span className="text-[10px] font-bold text-emerald-700">Tuntas</span>
                </div>
              </div>

              <div className="flex-1 space-y-2">
                {scoreDistribution.map((band) => (
                  <div key={band.label} className="space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-700">{band.label}</span>
                      <span className="font-mono font-bold tabular-nums text-slate-900">
                        {band.count} ({band.pct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${band.pct}%`,
                          backgroundColor: band.color,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Summary Table: Mapel x Jenis Tes */}
          <div className="lg:col-span-7 surface-card rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                Ringkasan Nilai per Mata Pelajaran &amp; Jenis Tes
              </h3>
              <span className="text-[11px] font-semibold text-slate-500">
                Sumber: UH, STS, SAS, SAT
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-3.5">Mata Pelajaran</th>
                    <th className="py-2.5 px-2.5 text-right">UH</th>
                    <th className="py-2.5 px-2.5 text-right">STS</th>
                    <th className="py-2.5 px-2.5 text-right">SAS</th>
                    <th className="py-2.5 px-2.5 text-right">SAT</th>
                    <th className="py-2.5 px-2.5 text-right">Rata</th>
                    <th className="py-2.5 px-3.5 text-right">Tuntas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {perMapelStats.map((m) => (
                    <tr key={m.code} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3.5 font-semibold text-slate-900 whitespace-nowrap">
                        {m.label}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-700">
                        {m.uh ?? '-'}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-700">
                        {m.sts ?? '-'}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-700">
                        {m.sas ?? '-'}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-700">
                        {m.sat ?? '-'}
                      </td>
                      <td
                        className={`py-2.5 px-2.5 text-right font-mono font-bold tabular-nums ${
                          m.count === 0
                            ? 'text-slate-400'
                            : m.avg >= kktp
                            ? 'text-emerald-700'
                            : 'text-amber-700'
                        }`}
                      >
                        {m.count > 0 ? m.avg : '-'}
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold tabular-nums text-slate-800">
                        {m.passPct !== null ? `${m.passPct}%` : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
