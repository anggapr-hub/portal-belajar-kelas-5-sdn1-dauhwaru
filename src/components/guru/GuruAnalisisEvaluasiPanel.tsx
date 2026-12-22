import React, { useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  CheckCircle2,
  FileSpreadsheet,
  Layers,
  TrendingUp,
  Users,
} from 'lucide-react';
import { getMapelLabel } from '../../constants';
import {
  deduplicateLogEvaluasi,
  normalizeMapelCode,
  normalizePaketSoal,
  normalizeSemester,
} from '../../services/gasApi';
import { LogEvaluasiItem, SoalItem } from '../../types';
import {
  AnalisisJenisFilter,
  AnalisisSemesterFilter,
  buildAnalisisPackageMatrix,
  computePredikat,
  exportDynamicAnalisisExcel,
  exportRaportToExcel,
  isEvaluasiNumericReady,
  isOfficialEvaluasiRecord,
  normalizeOfficialJenis,
} from '../../utils/analisisEvaluasiExcel';

export type { AnalisisJenisFilter, AnalisisSemesterFilter };
export { exportDynamicAnalisisExcel, exportRaportToExcel };

const OFFICIAL_JENIS_LIST = ['UH', 'STS', 'SAS', 'SAT'] as const;

interface GuruAnalisisEvaluasiPanelProps {
  logEvaluasi: LogEvaluasiItem[];
  soal: SoalItem[];
  siswa?: Array<Record<string, unknown>>;
  mapelList: string[];
  kktp: number;
  kktpByMapel?: Record<string, number>;
  filterSemester: AnalisisSemesterFilter;
  filterMapel: string;
  filterJenis: AnalisisJenisFilter;
  filterPaket: string;
  paketOptions: string[];
  onFilterSemesterChange: (val: AnalisisSemesterFilter) => void;
  onFilterMapelChange: (val: string) => void;
  onFilterJenisChange: (val: AnalisisJenisFilter) => void;
  onFilterPaketChange: (val: string) => void;
  onExportExcel: () => void;
}

export const GuruAnalisisEvaluasiPanel: React.FC<GuruAnalisisEvaluasiPanelProps> = ({
  logEvaluasi,
  soal,
  siswa = [],
  mapelList,
  kktp,
  kktpByMapel,
  filterSemester,
  filterMapel,
  filterJenis,
  filterPaket,
  paketOptions,
  onFilterSemesterChange,
  onFilterMapelChange,
  onFilterJenisChange,
  onFilterPaketChange,
  onExportExcel,
}) => {
  const getRowKktp = (mapel?: string): number => {
    const norm = mapel ? normalizeMapelCode(mapel) : '';
    if (norm && kktpByMapel && kktpByMapel[norm] !== undefined) {
      return kktpByMapel[norm];
    }
    return kktp;
  };
  const activeKktp = filterMapel !== 'Semua' ? getRowKktp(filterMapel) : kktp;
  const [hoveredJenis, setHoveredJenis] = useState<string | null>(null);
  const [itemGroupFilter, setItemGroupFilter] = useState<'ALL' | 'PG' | 'IS' | 'UR'>('ALL');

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
      if (filterPaket !== 'Semua') {
        if (normalizePaketSoal(row.Paket_Soal) !== normalizePaketSoal(filterPaket)) {
          return false;
        }
      }
      return true;
    });
  }, [logEvaluasi, filterSemester, filterMapel, filterJenis, filterPaket]);

  const numericRows = useMemo(() => officialRows.filter(isEvaluasiNumericReady), [officialRows]);
  const pendingCount = officialRows.length - numericRows.length;

  const packageMatrix = useMemo(
    () =>
      buildAnalisisPackageMatrix({
        soal,
        logEvaluasi,
        siswa,
        kktp: activeKktp,
        filterSemester,
        filterMapel,
        filterJenis,
        filterPaket,
        includeRosterEmptyStudents: false,
      }),
    [soal, logEvaluasi, siswa, activeKktp, filterSemester, filterMapel, filterJenis, filterPaket]
  );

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
    const tuntasCount = numericRows.filter((r) => Number(r.Skor || 0) >= getRowKktp(r.Mapel)).length;
    const bimbinganCount = scores.length - tuntasCount;
    const passRate = Math.round((tuntasCount / scores.length) * 1000) / 10;
    const uniqueStudents = new Set(
      numericRows.map(
        (r) => `${String(r.No_Absen).trim()}::${String(r.Nama_Siswa).trim().toLowerCase()}`
      )
    ).size;
    return { avg, max, min, tuntasCount, bimbinganCount, passRate, uniqueStudents };
  }, [numericRows, kktp, kktpByMapel]);

  const perJenisStats = useMemo(() => {
    return OFFICIAL_JENIS_LIST.map((jenis) => {
      const rows = numericRows.filter((r) => normalizeOfficialJenis(r.Jenis_Tes || '') === jenis);
      const scores = rows.map((r) => Number(r.Skor || 0));
      const avg =
        scores.length > 0
          ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10
          : 0;
      const tuntas = rows.filter((r) => Number(r.Skor || 0) >= getRowKktp(r.Mapel)).length;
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
  }, [numericRows, kktp, kktpByMapel]);

  const perMapelStats = useMemo(() => {
    const targets = filterMapel === 'Semua' ? mapelList : [normalizeMapelCode(filterMapel)];
    return targets.map((code) => {
      const mapelKktp = getRowKktp(code);
      const rows = numericRows.filter(
        (r) => normalizeMapelCode(r.Mapel) === normalizeMapelCode(code)
      );
      const scores = rows.map((r) => Number(r.Skor || 0));
      const avg =
        scores.length > 0
          ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10
          : 0;
      const byJenis = (j: (typeof OFFICIAL_JENIS_LIST)[number]) => {
        const sub = rows
          .filter((r) => normalizeOfficialJenis(r.Jenis_Tes || '') === j)
          .map((r) => Number(r.Skor || 0));
        return sub.length > 0
          ? Math.round((sub.reduce((a, b) => a + b, 0) / sub.length) * 10) / 10
          : null;
      };
      const tuntas = scores.filter((s) => s >= mapelKktp).length;
      return {
        code,
        label: getMapelLabel(code),
        kktp: mapelKktp,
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
  }, [numericRows, mapelList, filterMapel, kktp, kktpByMapel]);

  const predikatDistribution = useMemo(() => {
    const bands: Array<{
      code: 'A' | 'B' | 'C' | 'D';
      label: string;
      color: string;
    }> = [
      { code: 'A', label: 'Predikat A · Sangat Baik (90–100)', color: '#059669' },
      { code: 'B', label: `Predikat B · Baik (${activeKktp}–89)`, color: '#2563EB' },
      { code: 'C', label: `Predikat C · Cukup (60–${Math.max(60, activeKktp - 1)})`, color: '#D97706' },
      { code: 'D', label: 'Predikat D · Perlu Bimbingan (< 60)', color: '#E11D48' },
    ];
    return bands.map((b) => {
      const count = numericRows.filter(
        (r) => computePredikat(Number(r.Skor || 0), getRowKktp(r.Mapel)) === b.code
      ).length;
      const pct = numericRows.length > 0 ? Math.round((count / numericRows.length) * 100) : 0;
      return { ...b, count, pct };
    });
  }, [numericRows, activeKktp, kktp, kktpByMapel]);

  const filteredItemStats = useMemo(() => {
    if (itemGroupFilter === 'ALL') return packageMatrix.itemStats;
    return packageMatrix.itemStats.filter((st) => st.group === itemGroupFilter);
  }, [packageMatrix.itemStats, itemGroupFilter]);

  const difficultySummary = useMemo(() => {
    let mudah = 0;
    let sedang = 0;
    let sukar = 0;
    packageMatrix.itemStats.forEach((st) => {
      if (st.tingkatKesukaran === 'Mudah') mudah += 1;
      else if (st.tingkatKesukaran === 'Sedang') sedang += 1;
      else if (st.tingkatKesukaran === 'Sukar') sukar += 1;
    });
    return { mudah, sedang, sukar };
  }, [packageMatrix.itemStats]);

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
            className={`px-3.5 py-2 text-xs sm:text-sm font-semibold bg-white border rounded-xl text-[#334155] focus:outline-none ${
              filterSemester !== 'Semua'
                ? 'border-[#2563EB] ring-1 ring-[#2563EB]/20 text-[#1D4ED8]'
                : 'border-[#CBD5E1] focus:border-[#2563EB]'
            }`}
          >
            <option value="Semua">Semua Semester</option>
            <option value="Semester 1">Semester 1</option>
            <option value="Semester 2">Semester 2</option>
          </select>

          <select
            aria-label="Filter jenis tes analisis"
            value={filterJenis}
            onChange={(e) => onFilterJenisChange(e.target.value as AnalisisJenisFilter)}
            className={`px-3.5 py-2 text-xs sm:text-sm font-semibold bg-white border rounded-xl text-[#334155] focus:outline-none ${
              filterJenis !== 'SEMUA'
                ? 'border-[#2563EB] ring-1 ring-[#2563EB]/20 text-[#1D4ED8]'
                : 'border-[#CBD5E1] focus:border-[#2563EB]'
            }`}
          >
            <option value="SEMUA">Semua Jenis (UH, STS, SAS, SAT)</option>
            <option value="UH">UH (Ulangan Harian)</option>
            <option value="STS">STS</option>
            <option value="SAS">SAS</option>
            <option value="SAT">SAT</option>
          </select>

          <select
            aria-label="Filter mata pelajaran analisis"
            value={filterMapel}
            onChange={(e) => onFilterMapelChange(e.target.value)}
            className={`px-3.5 py-2 text-xs sm:text-sm font-semibold bg-white border rounded-xl text-[#334155] focus:outline-none ${
              filterMapel !== 'Semua'
                ? 'border-[#2563EB] ring-1 ring-[#2563EB]/20 text-[#1D4ED8]'
                : 'border-[#CBD5E1] focus:border-[#2563EB]'
            }`}
          >
            <option value="Semua">Semua Mata Pelajaran</option>
            {mapelList.map((m) => (
              <option key={m} value={m}>
                {getMapelLabel(m)}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter paket soal analisis"
            value={filterPaket}
            onChange={(e) => onFilterPaketChange(e.target.value)}
            className={`px-3.5 py-2 text-xs sm:text-sm font-semibold bg-white border rounded-xl text-[#334155] focus:outline-none ${
              filterPaket !== 'Semua'
                ? 'border-[#2563EB] ring-1 ring-[#2563EB]/20 text-[#1D4ED8]'
                : 'border-[#CBD5E1] focus:border-[#2563EB]'
            }`}
          >
            <option value="Semua">Semua Paket Soal</option>
            {paketOptions.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {pendingCount > 0 && (
            <span className="px-3 py-1.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-xs font-semibold text-[#B45309] tabular-nums">
              {pendingCount} pengerjaan menunggu koreksi uraian
            </span>
          )}
          <button
            type="button"
            onClick={onExportExcel}
            className="btn-depth inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-bold text-[#0F172A] bg-[#FFFFFF] hover:bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#047857]" />
            <span>Unduh Excel (.xlsx)</span>
          </button>
        </div>
      </div>

      {/* KPI Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="surface-card rounded-2xl p-4 sm:p-5 border-[#CBD5E1]">
          <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#2563EB] mb-2">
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

        <div className="surface-card rounded-2xl p-4 sm:p-5 border-[#CBD5E1]">
          <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#047857] mb-2">
            <span>KETUNTASAN KKTP ({kktp})</span>
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <p className="text-3xl font-extrabold font-mono tabular-nums text-[#047857]">
            {numericRows.length > 0 ? `${kpis.passRate}%` : '-'}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {kpis.tuntasCount} tuntas · {kpis.bimbinganCount} belum tuntas
          </p>
        </div>

        <div className="surface-card rounded-2xl p-4 sm:p-5 border-[#CBD5E1]">
          <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#2563EB] mb-2">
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
            <span>KOMPOSISI BUTIR PAKET</span>
            <Users className="w-4 h-4" />
          </div>
          <p className="text-3xl font-extrabold font-mono tabular-nums text-slate-900">
            {packageMatrix.allQuestions.length}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {packageMatrix.questionsPg.length} PG · {packageMatrix.questionsIs.length} Isian ·{' '}
            {packageMatrix.questionsUr.length} Uraian ({numericRows.length} pengerjaan)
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
            Coba ubah filter Semester, Mata Pelajaran, Jenis Tes, atau Paket Soal untuk melihat grafik analisis.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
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
                <svg
                  viewBox="0 0 360 210"
                  className="w-full h-52 overflow-visible"
                  role="img"
                  aria-label="Grafik perbandingan rata-rata per jenis tes"
                >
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
                        <rect x={x} y={30} width={barWidth} height={140} rx={8} fill="#F8FAFC" />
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
                    Menampilkan rata-rata nilai dan posisi terhadap batas KKTP
                  </p>
                </div>
                <span className="text-xs font-bold text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] px-2.5 py-0.5 rounded-full">
                  {filterMapel !== 'Semua' ? `KKTP: ${activeKktp}` : `KKTP Mapel (Default ${kktp})`}
                </span>
              </div>

              <div className="space-y-3">
                {perMapelStats.map((m) => {
                  const isTuntas = m.count > 0 && m.avg >= m.kktp;
                  return (
                    <div key={m.code} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-800 truncate">{m.label}</span>
                        <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                          <span className="text-[11px] text-slate-500">
                            (KKTP {m.kktp} · {m.count} tes)
                          </span>
                          <span
                            className={`font-bold ${
                              m.count === 0
                                ? 'text-slate-400'
                                : isTuntas
                                ? 'text-[#047857]'
                                : 'text-[#B45309]'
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
                              isTuntas ? 'bg-[#047857]' : 'bg-[#B45309]'
                            }`}
                            style={{ width: `${Math.min(100, Math.max(2, m.avg))}%` }}
                          />
                        )}
                        <div
                          className="absolute top-0 bottom-0 w-0.5 bg-[#B91C1C]/80"
                          style={{ left: `${Math.min(100, Math.max(0, m.kktp))}%` }}
                          title={`Batas KKTP ${m.label}: ${m.kktp}`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Chart 3: Distribusi Predikat (A, B, C, D) & Ketuntasan KKTP */}
            <div className="lg:col-span-5 surface-card rounded-2xl p-5 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Distribusi Predikat (A–D) &amp; Ketuntasan KKTP
                </h3>
                <p className="text-xs text-slate-500">
                  Sebaran predikat nilai dan persentase tuntas ({kktp})
                </p>
              </div>

              <div className="flex items-center gap-5">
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
                    <span className="text-[10px] font-bold text-[#047857]">Tuntas</span>
                  </div>
                </div>

                <div className="flex-1 space-y-2">
                  {predikatDistribution.map((band) => (
                    <div key={band.code} className="space-y-0.5">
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
                              : m.avg >= m.kktp
                              ? 'text-[#047857]'
                              : 'text-[#B45309]'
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

          {/* Item Analysis: Daya Serap & Tingkat Kesukaran per Butir Soal */}
          <div className="surface-card rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#2563EB]" />
                  <span>Analisis Daya Serap &amp; Tingkat Kesukaran per Butir Soal</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Dinamis mengikuti jumlah butir PG, Isian Singkat, dan Uraian pada paket terpilih (Mudah ≥ 70%, Sedang 30–69%, Sukar &lt; 30%).
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] font-bold text-[#047857] tabular-nums">
                  Mudah: {difficultySummary.mudah}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-[#FFFBEB] border border-[#FDE68A] font-bold text-[#B45309] tabular-nums">
                  Sedang: {difficultySummary.sedang}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-[#FEF2F2] border border-[#FECACA] font-bold text-[#B91C1C] tabular-nums">
                  Sukar: {difficultySummary.sukar}
                </span>
                <select
                  aria-label="Filter komponen butir soal"
                  value={itemGroupFilter}
                  onChange={(e) =>
                    setItemGroupFilter(e.target.value as 'ALL' | 'PG' | 'IS' | 'UR')
                  }
                  className="px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-xl text-slate-700"
                >
                  <option value="ALL">Semua Butir ({packageMatrix.allQuestions.length})</option>
                  <option value="PG">PG ({packageMatrix.questionsPg.length})</option>
                  <option value="IS">Isian Singkat ({packageMatrix.questionsIs.length})</option>
                  <option value="UR">Uraian ({packageMatrix.questionsUr.length})</option>
                </select>
              </div>
            </div>

            {filteredItemStats.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Belum ada rincian butir soal untuk filter yang dipilih.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0 z-10">
                    <tr>
                      <th className="py-2.5 px-4">Butir</th>
                      <th className="py-2.5 px-3">Komponen</th>
                      <th className="py-2.5 px-3">Indikator / Ringkasan Pertanyaan</th>
                      <th className="py-2.5 px-3 text-right">Bobot</th>
                      <th className="py-2.5 px-3 text-right">Rata Skor</th>
                      <th className="py-2.5 px-4 min-w-[160px]">Daya Serap (%)</th>
                      <th className="py-2.5 px-4 text-right">Kesukaran</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredItemStats.map((st) => {
                      const barColor =
                        st.tingkatKesukaran === 'Mudah'
                          ? 'bg-[#047857]'
                          : st.tingkatKesukaran === 'Sedang'
                          ? 'bg-[#B45309]'
                          : st.tingkatKesukaran === 'Sukar'
                          ? 'bg-[#B91C1C]'
                          : 'bg-slate-300';
                      const badgeCls =
                        st.tingkatKesukaran === 'Mudah'
                          ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                          : st.tingkatKesukaran === 'Sedang'
                          ? 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                          : st.tingkatKesukaran === 'Sukar'
                          ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
                          : 'bg-slate-100 text-slate-600 border-slate-200';
                      return (
                        <tr key={st.key} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            <span className="font-bold text-slate-900">{st.shortLabel}</span>
                            <span className="block font-mono text-[10px] text-slate-500">
                              {st.idSoal}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 font-semibold text-slate-700">
                              {st.group === 'PG'
                                ? 'PG'
                                : st.group === 'IS'
                                ? 'Isian Singkat'
                                : 'Uraian'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 max-w-md">
                            {st.indikator && (
                              <p className="text-[11px] font-semibold text-[#2563EB] line-clamp-1">
                                {st.indikator}
                              </p>
                            )}
                            <p className="text-slate-700 line-clamp-1">
                              {st.pertanyaan || '-'}
                            </p>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                            {st.bobot}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums text-slate-900">
                            {st.attemptedCount > 0 ? st.avgScore.toFixed(2) : '-'}
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-2.5 rounded-full bg-slate-100 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${barColor}`}
                                  style={{
                                    width: `${Math.min(100, Math.max(0, st.dayaSerapPct))}%`,
                                  }}
                                />
                              </div>
                              <span className="w-12 text-right font-mono font-bold tabular-nums text-slate-800">
                                {st.attemptedCount > 0 ? `${st.dayaSerapPct.toFixed(1)}%` : '-'}
                              </span>
                            </div>
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            <span
                              className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badgeCls}`}
                            >
                              {st.tingkatKesukaran}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
