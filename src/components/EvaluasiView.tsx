import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Download,
  Eye,
  KeyRound,
  LayoutGrid,
  Lock,
  Maximize2,
  Search,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';
import { getTabViolationInfo } from '../utils/tabViolation';
import { BULAN_INDO, DEFAULT_MAPEL_LIST, JENIS_TES_OPTIONS, getMapelLabel } from '../constants';
import {
  deduplicateLogEvaluasi,
  formatWaktuIndo,
  gasPost,
  getDurasiPaketMenit,
  getKktpForMapel,
  isItemMarkedDeleted,
  isNonPgTipe,
  isSoalStatusAktif,
  normalizeJenisTes,
  normalizeMapelCode,
  normalizePaketSoal,
  normalizeSemester,
  parseDetailJawaban,
  recordPendingSavedEvaluasi,
  resolveActiveToken,
  resolveSoalTeksBacaan,
} from '../services/gasApi';
import {
  DetailJawabanItem,
  JenisTes,
  LogEvaluasiItem,
  PengaturanData,
  SoalItem,
} from '../types';
import { DriveImage } from './DriveImage';
import { FormattedWacana, isWacanaEmpty } from '../utils/wacanaFormat';
import {
  decodeBsStatements,
  decodeMatchingData,
  decodePgkOptions,
  formatReadableStudentAnswer,
  getSoalTipeLabel,
  gradeSoalItem,
  normalizeAtomicSoalTipe,
  normalizeBsKey,
  normalizePgkKey,
  OPTION_LETTERS,
  parseMatchingPairs,
  serializeMatchingPairs,
} from '../utils/soalTypes';

interface EvaluasiViewProps {
  soal: SoalItem[];
  logEvaluasi: LogEvaluasiItem[];
  pengaturan: PengaturanData;
  daftarMapel: string[];
  onExamLockChange: (locked: boolean) => void;
  onLogEvaluasiChange?: (
    updater: LogEvaluasiItem[] | ((prev: LogEvaluasiItem[]) => LogEvaluasiItem[])
  ) => void;
  onRefreshData: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', title: string, description?: string) => void;
}

interface ShuffledOption {
  originalKey: string;
  displayLabel: string;
  text: string;
}

interface PreparedSoal {
  uid: string;
  soal: SoalItem;
  teksBacaan: string;
  options: ShuffledOption[];
}

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function resolvePgKunciLetter(q: SoalItem): string {
  const rawKunci = String(q.Kunci_Jawaban || '').trim();
  if (!rawKunci) return '';
  const stripped = rawKunci
    .replace(/^(?:opsi|pilihan|jawaban|option)[_\s:-]*/i, '')
    .trim();
  const upper = stripped.toUpperCase();
  if (/^[A-D]$/.test(upper)) return upper;
  if (/^[A-D](?:\s|\.|\)|:|,|-)/.test(upper)) return upper.charAt(0);

  const lower = rawKunci.replace(/\s+/g, ' ').trim().toLowerCase();
  const candidates: Array<{ key: 'A' | 'B' | 'C' | 'D'; text: string }> = [
    { key: 'A', text: String(q.Opsi_A || '').replace(/\s+/g, ' ').trim().toLowerCase() },
    { key: 'B', text: String(q.Opsi_B || '').replace(/\s+/g, ' ').trim().toLowerCase() },
    { key: 'C', text: String(q.Opsi_C || '').replace(/\s+/g, ' ').trim().toLowerCase() },
    { key: 'D', text: String(q.Opsi_D || '').replace(/\s+/g, ' ').trim().toLowerCase() },
  ];
  const matched = candidates.find((c) => c.text !== '' && c.text === lower);
  return matched ? matched.key : upper;
}

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

const DEFAULT_JENIS_TES: JenisTes = 'UH';
const DEFAULT_SEMESTER: 'Semester 1' | 'Semester 2' = 'Semester 1';

export const EvaluasiView: React.FC<EvaluasiViewProps> = ({
  soal,
  logEvaluasi,
  pengaturan,
  daftarMapel,
  onExamLockChange,
  onLogEvaluasiChange,
  onRefreshData,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<'kerjakan' | 'hasil'>('kerjakan');

  // Setup state (Jenis Evaluasi & Semester use background defaults / active packet metadata)
  const [selectedMapel, setSelectedMapel] = useState<string>(daftarMapel[0] || DEFAULT_MAPEL_LIST[0]);
  const [selectedPaketKey, setSelectedPaketKey] = useState<string>('');

  // Student identity
  const [namaSiswa, setNamaSiswa] = useState('');
  const [noAbsen, setNoAbsen] = useState('');
  const [nisn, setNisn] = useState('');
  const [tglLahir, setTglLahir] = useState('');
  const [blnLahir, setBlnLahir] = useState('');
  const [thnLahir, setThnLahir] = useState('');
  const [tokenInput, setTokenInput] = useState('');

  // Active exam state
  const [examStarted, setExamStarted] = useState(false);
  const [preparedQuestions, setPreparedQuestions] = useState<PreparedSoal[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [passageExpanded, setPassageExpanded] = useState(true);
  const [showQuickNav, setShowQuickNav] = useState(false);
  const [violations, setViolations] = useState(0);
  const [examDeadlineMs, setExamDeadlineMs] = useState<number | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [unansweredPromptNumbers, setUnansweredPromptNumbers] = useState<number[] | null>(null);
  const [lastResult, setLastResult] = useState<{
    idHasil: string;
    namaSiswa: string;
    noAbsen: string;
    jenisTes: JenisTes;
    mapel: string;
    paketSoal: string;
    semester: string;
    skor: number;
    hasUraian: boolean;
    pelanggaran: number;
    benarPG: number;
    totalPG: number;
    totalNonPg: number;
    detailJawaban: DetailJawabanItem[];
  } | null>(null);

  // Results lookup tab state
  const [searchResultQuery, setSearchResultQuery] = useState('');
  const [filterResultJenis, setFilterResultJenis] = useState<string>('Semua');
  const [filterResultMapel, setFilterResultMapel] = useState<string>('Semua');
  const [reviewRow, setReviewRow] = useState<LogEvaluasiItem | null>(null);
  const [catatanModalRow, setCatatanModalRow] = useState<LogEvaluasiItem | null>(null);

  const strictMode = Boolean(pengaturan.KEAMANAN_KETAT ?? true);
  const showAnswerKey = Boolean(pengaturan.TAMPILKAN_KUNCI ?? false);
  const getMapelKktp = useCallback(
    (mapel?: string) => getKktpForMapel(pengaturan, mapel),
    [pengaturan]
  );
  const activeSetupKktp = getMapelKktp(selectedMapel);

  useEffect(() => {
    if (lastResult && isItemMarkedDeleted('evaluasi', [`id:${lastResult.idHasil}`])) {
      setLastResult(null);
    }
    if (reviewRow && !logEvaluasi.some((r) => r.ID_Hasil === reviewRow.ID_Hasil)) {
      setReviewRow(null);
    }
    if (catatanModalRow && !logEvaluasi.some((r) => r.ID_Hasil === catatanModalRow.ID_Hasil)) {
      setCatatanModalRow(null);
    }
  }, [logEvaluasi, lastResult, reviewRow, catatanModalRow]);

  const handleDownloadHasilSiswa = useCallback(
    (row: LogEvaluasiItem) => {
      const escapeHtml = (value: unknown): string =>
        String(value ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');

      const formatTanggalLahirIndo = (raw?: string): string => {
        const s = String(raw || '').trim();
        if (!s) return '';
        const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (isoMatch) {
          const year = Number(isoMatch[1]);
          const monthIdx = Number(isoMatch[2]) - 1;
          const day = Number(isoMatch[3]);
          const bulan = BULAN_INDO[monthIdx];
          if (bulan && day >= 1 && day <= 31) {
            return `${day} ${bulan} ${year}`;
          }
        }
        const parsed = new Date(s);
        if (!Number.isNaN(parsed.getTime()) && /\d{4}/.test(s) && /T|:|\//i.test(s)) {
          return parsed.toLocaleDateString('id-ID', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          });
        }
        return s;
      };

      const rowKktp = getMapelKktp(row.Mapel);
      const viol = getTabViolationInfo(row.Pelanggaran_Tab);
      const details = parseDetailJawaban(row.Detail_Jawaban);
      const statusLower = String(row.Status_Koreksi || '').trim().toLowerCase();
      const isGraded = statusLower.includes('sudah dikoreksi');
      const hasPending =
        !isGraded &&
        (statusLower.includes('menunggu') ||
          details.some(
            (d) =>
              (isNonPgTipe(d.tipe) || normalizeAtomicSoalTipe(d.tipe) === 'Uraian') &&
              (d.benar === null || d.benar === undefined)
          ));
      const tuntas = Number(row.Skor) >= rowKktp;
      const keterangan = hasPending
        ? 'Menunggu Koreksi Guru'
        : tuntas
        ? `Tidak Remidi · Tuntas / Lulus KKTP (${rowKktp})`
        : `Remidi · Belum Tuntas / Perlu Remidi (KKTP ${rowKktp})`;
      const statusColor = hasPending ? '#B45309' : tuntas ? '#047857' : '#B91C1C';
      const statusBg = hasPending ? '#FFFBEB' : tuntas ? '#ECFDF5' : '#FEF2F2';
      const statusBorder = hasPending ? '#FDE68A' : tuntas ? '#A7F3D0' : '#FECACA';
      const catatanUmum = String(row.Catatan_Guru || '').trim();
      const tglLahirIndo = formatTanggalLahirIndo(row.Tanggal_Lahir);
      const nisnText = String(row.NISN || '').trim();
      const notedItems = details
        .map((d, idx) => ({ item: d, no: idx + 1, note: String(d.catatanKoreksi || '').trim() }))
        .filter((x) => x.note !== '');

      const infoRows: Array<[string, string]> = [
        ['ID Hasil', String(row.ID_Hasil || '-')],
        ['Waktu Kirim', formatWaktuIndo(row.Waktu)],
        ['Nama Siswa', String(row.Nama_Siswa || '-')],
        ['No. Absen', String(row.No_Absen || '-')],
        ...(nisnText ? [['NISN', nisnText] as [string, string]] : []),
        ...(tglLahirIndo ? [['Tanggal Lahir', tglLahirIndo] as [string, string]] : []),
        ['Semester', String(row.Semester || '-')],
        ['Jenis Tes', String(row.Jenis_Tes || '-')],
        ['Mata Pelajaran', getMapelLabel(row.Mapel)],
        ['Paket Soal', String(row.Paket_Soal || '-')],
        ['KKTP Mapel', String(rowKktp)],
        ['Pindah Tab', `${viol.label}${viol.detailNote ? ` (${viol.detailNote})` : ''}`],
      ];

      const infoRowsHtml = infoRows
        .map(
          ([label, value]) =>
            `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`
        )
        .join('');

      const catatanUmumHtml = catatanUmum
        ? `<div class="section">
            <div class="section-title">Catatan / Umpan Balik Guru</div>
            <div class="note-box">${escapeHtml(catatanUmum)}</div>
          </div>`
        : '';

      const notedItemsHtml =
        notedItems.length > 0
          ? `<div class="section">
              <div class="section-title">Rincian Catatan per Butir Soal (${notedItems.length})</div>
              ${notedItems
                .map(
                  ({ item, no, note }) =>
                    `<div class="item-card">
                      <div class="item-head">Soal ${no} · ${escapeHtml(item.tipe)}</div>
                      ${
                        String(item.pertanyaan || '').trim()
                          ? `<div class="item-q">${escapeHtml(item.pertanyaan)}</div>`
                          : ''
                      }
                      <div class="item-ans"><strong>Jawaban Siswa:</strong> ${escapeHtml(
                        formatReadableStudentAnswer(item.tipe, item.jawabanSiswa)
                      )}</div>
                      <div class="item-note"><strong>Catatan Guru:</strong> ${escapeHtml(note)}</div>
                    </div>`
                )
                .join('')}
            </div>`
          : '';

      const docTitle = `Hasil Evaluasi - ${String(row.Nama_Siswa || 'Siswa')} - ${getMapelLabel(
        row.Mapel
      )}`;

      const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(docTitle)}</title>
  <style>
    @page { size: A4; margin: 16mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 20px;
      font-family: "Segoe UI", Arial, Helvetica, sans-serif;
      color: #0f172a;
      background: #f1f5f9;
      line-height: 1.45;
      font-size: 13px;
    }
    .toolbar {
      max-width: 780px;
      margin: 0 auto 14px;
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }
    .btn-print {
      border: 1px solid #0f766e;
      background: #0f766e;
      color: #ffffff;
      padding: 8px 16px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
    }
    .btn-close {
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #334155;
      padding: 8px 14px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .sheet {
      max-width: 780px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 12px;
      padding: 28px 32px;
    }
    .header {
      border-bottom: 2.5px solid #0f766e;
      padding-bottom: 14px;
      margin-bottom: 18px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
    }
    .title {
      margin: 0;
      font-size: 20px;
      font-weight: 800;
      letter-spacing: 0.3px;
      color: #0f172a;
    }
    .subtitle {
      margin: 3px 0 0;
      font-size: 13px;
      font-weight: 600;
      color: #0f766e;
    }
    .score-card {
      text-align: right;
      background: ${statusBg};
      border: 1px solid ${statusBorder};
      border-radius: 10px;
      padding: 10px 16px;
      min-width: 150px;
    }
    .score-label {
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.6px;
      color: #475569;
    }
    .score-value {
      font-size: 26px;
      font-weight: 800;
      color: ${statusColor};
      line-height: 1.15;
      margin-top: 2px;
      font-variant-numeric: tabular-nums;
    }
    .status-banner {
      margin-bottom: 16px;
      padding: 10px 14px;
      border-radius: 8px;
      border: 1px solid ${statusBorder};
      background: ${statusBg};
      color: ${statusColor};
      font-size: 12.5px;
      font-weight: 700;
    }
    table.meta {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 18px;
    }
    table.meta th, table.meta td {
      border: 1px solid #e2e8f0;
      padding: 7px 11px;
      text-align: left;
      font-size: 12.5px;
      vertical-align: top;
    }
    table.meta th {
      width: 32%;
      background: #f8fafc;
      color: #334155;
      font-weight: 700;
    }
    .section {
      margin-top: 18px;
      page-break-inside: avoid;
    }
    .section-title {
      font-size: 12px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      color: #0f766e;
      margin-bottom: 8px;
    }
    .note-box {
      border: 1px solid #a7f3d0;
      background: #ecfdf5;
      color: #065f46;
      border-radius: 8px;
      padding: 11px 14px;
      white-space: pre-line;
      font-size: 12.5px;
    }
    .item-card {
      border: 1px solid #cbd5e1;
      border-left: 4px solid #0f766e;
      border-radius: 8px;
      padding: 10px 14px;
      margin-bottom: 10px;
      background: #ffffff;
      page-break-inside: avoid;
    }
    .item-head {
      font-size: 11.5px;
      font-weight: 800;
      color: #0f766e;
      margin-bottom: 4px;
    }
    .item-q {
      font-size: 12.5px;
      font-weight: 600;
      color: #0f172a;
      margin-bottom: 4px;
      white-space: pre-line;
    }
    .item-ans {
      font-size: 12px;
      color: #334155;
      margin-bottom: 4px;
      white-space: pre-line;
    }
    .item-note {
      font-size: 12px;
      color: #047857;
      padding-top: 5px;
      border-top: 1px dashed #cbd5e1;
      white-space: pre-line;
    }
    .footer {
      margin-top: 22px;
      padding-top: 10px;
      border-top: 1px solid #e2e8f0;
      font-size: 11px;
      color: #64748b;
      display: flex;
      justify-content: space-between;
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .toolbar { display: none !important; }
      .sheet { border: none; border-radius: 0; padding: 0; max-width: none; }
    }
  </style>
</head>
<body>
  <div class="toolbar no-print">
    <button type="button" class="btn-print" onclick="window.print()">Cetak / Simpan PDF</button>
    <button type="button" class="btn-close" onclick="window.close()">Tutup</button>
  </div>
  <div class="sheet">
    <div class="header">
      <div>
        <h1 class="title">HASIL EVALUASI SISWA</h1>
        <p class="subtitle">SD Negeri 1 Dauh Waru · Kelas 5</p>
      </div>
      <div class="score-card">
        <div class="score-label">${hasPending ? 'Skor Sementara' : 'Skor Akhir'}</div>
        <div class="score-value">${escapeHtml(row.Skor)}</div>
      </div>
    </div>
    <div class="status-banner">Keterangan: ${escapeHtml(keterangan)}</div>
    <table class="meta">
      <tbody>${infoRowsHtml}</tbody>
    </table>
    ${catatanUmumHtml}
    ${notedItemsHtml}
    <div class="footer">
      <span>Portal Belajar &amp; Evaluasi Kelas 5 SD Negeri 1 Dauh Waru</span>
      <span>Dicetak: ${escapeHtml(formatWaktuIndo(new Date().toISOString()))}</span>
    </div>
  </div>
</body>
</html>`;

      const printWin = window.open('', '_blank', 'width=860,height=920');
      if (!printWin) {
        onNotify(
          'warning',
          'Jendela cetak diblokir browser',
          'Izinkan pop-up pada browser ini agar pratinjau cetak / Simpan sebagai PDF dapat dibuka.'
        );
        return;
      }
      printWin.document.open();
      printWin.document.write(html);
      printWin.document.close();
      printWin.focus();
      setTimeout(() => {
        try {
          printWin.print();
        } catch {
          // User dapat menekan tombol Cetak / Simpan PDF di halaman pratinjau
        }
      }, 250);
    },
    [getMapelKktp, onNotify]
  );

  const getOptionText = useCallback(
    (idSoal: string, key?: string, mapel?: string, semester?: string): string => {
      if (!key) return '';
      const normMapel = mapel ? normalizeMapelCode(mapel) : '';
      const normSem = semester ? normalizeSemester(semester) : '';
      const found =
        (normMapel && normSem
          ? soal.find(
              (s) =>
                s.ID_Soal === idSoal &&
                normalizeMapelCode(s.Mapel) === normMapel &&
                normalizeSemester(s.Semester) === normSem
            )
          : undefined) ||
        (normMapel
          ? soal.find(
              (s) => s.ID_Soal === idSoal && normalizeMapelCode(s.Mapel) === normMapel
            )
          : undefined) ||
        soal.find((s) => s.ID_Soal === idSoal);
      if (!found) return '';
      const k = key.trim().toUpperCase();
      if (k === 'A') return found.Opsi_A || '';
      if (k === 'B') return found.Opsi_B || '';
      if (k === 'C') return found.Opsi_C || '';
      if (k === 'D') return found.Opsi_D || '';
      return '';
    },
    [soal]
  );

  const answersRef = useRef(answers);
  answersRef.current = answers;
  const violationsRef = useRef(violations);
  violationsRef.current = violations;
  const submittingRef = useRef(submitting);
  submittingRef.current = submitting;
  const timeoutTriggeredRef = useRef(false);
  const questionCardRef = useRef<HTMLDivElement>(null);
  const syncInFlightRef = useRef(false);

  const triggerBackgroundSync = useCallback(() => {
    if (syncInFlightRef.current) return;
    syncInFlightRef.current = true;
    Promise.resolve(onRefreshData())
      .catch(() => {})
      .finally(() => {
        syncInFlightRef.current = false;
      });
  }, [onRefreshData]);

  useEffect(() => {
    if (!examStarted) {
      triggerBackgroundSync();
    }
  }, [examStarted, triggerBackgroundSync]);

  const goToQuestion = useCallback((idx: number) => {
    setCurrentIdx(idx);
    setPassageExpanded(true);
    window.setTimeout(() => {
      questionCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
  }, []);

  const activeMapelSoal = useMemo(() => {
    return soal.filter((item) => {
      if (!String(item.Pertanyaan || '').trim()) return false;
      if (!isSoalStatusAktif(item.Status)) return false;
      if (normalizeMapelCode(item.Mapel) !== normalizeMapelCode(selectedMapel)) return false;
      return true;
    });
  }, [soal, selectedMapel]);

  const availablePaketGroups = useMemo(() => {
    const jenisOrder: Record<string, number> = { UH: 1, STS: 2, SAS: 3, SAT: 4, SEMUA: 5 };
    const map = new Map<
      string,
      {
        key: string;
        jenisTes: JenisTes;
        semester: 'Semester 1' | 'Semester 2';
        paketSoal: string;
        items: SoalItem[];
      }
    >();

    activeMapelSoal.forEach((s) => {
      const rawJenis = normalizeJenisTes(s.Jenis_Tes).toUpperCase();
      const resolvedJenis: JenisTes =
        rawJenis === 'STS' || rawJenis === 'SAS' || rawJenis === 'SAT'
          ? rawJenis
          : DEFAULT_JENIS_TES;
      const rawSem = s.Semester ? normalizeSemester(s.Semester) : DEFAULT_SEMESTER;
      const resolvedSem: 'Semester 1' | 'Semester 2' =
        rawSem === 'Semester 2' ? 'Semester 2' : DEFAULT_SEMESTER;
      const paket = normalizePaketSoal(s.Paket_Soal);
      const key = `${resolvedJenis}::${resolvedSem}::${paket}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          jenisTes: resolvedJenis,
          semester: resolvedSem,
          paketSoal: paket,
          items: [],
        });
      }
      map.get(key)!.items.push(s);
    });

    return Array.from(map.values()).sort((a, b) => {
      const sa = a.semester.localeCompare(b.semester, 'id', { numeric: true });
      if (sa !== 0) return sa;
      const ja = jenisOrder[a.jenisTes] ?? 99;
      const jb = jenisOrder[b.jenisTes] ?? 99;
      if (ja !== jb) return ja - jb;
      return a.paketSoal.localeCompare(b.paketSoal, 'id', { numeric: true });
    });
  }, [activeMapelSoal]);

  useEffect(() => {
    if (
      availablePaketGroups.length > 0 &&
      !availablePaketGroups.some((g) => g.key === selectedPaketKey)
    ) {
      const defaultMatch = availablePaketGroups.find(
        (g) => g.jenisTes === DEFAULT_JENIS_TES && g.semester === DEFAULT_SEMESTER
      );
      setSelectedPaketKey((defaultMatch || availablePaketGroups[0]).key);
    } else if (availablePaketGroups.length === 0) {
      setSelectedPaketKey('');
    }
  }, [availablePaketGroups, selectedPaketKey]);

  const selectedPaketGroup = useMemo(() => {
    return availablePaketGroups.find((g) => g.key === selectedPaketKey) || null;
  }, [availablePaketGroups, selectedPaketKey]);

  const jenisTes: JenisTes = selectedPaketGroup?.jenisTes || DEFAULT_JENIS_TES;
  const semester: 'Semester 1' | 'Semester 2' =
    selectedPaketGroup?.semester || DEFAULT_SEMESTER;
  const selectedPaket = selectedPaketGroup?.paketSoal || '';
  const paketQuestions = useMemo(
    () => selectedPaketGroup?.items || [],
    [selectedPaketGroup]
  );
  const selectedDurasiMenit = useMemo(
    () =>
      selectedPaketGroup
        ? getDurasiPaketMenit(
            pengaturan,
            selectedMapel,
            semester,
            jenisTes,
            selectedPaket,
            paketQuestions
          )
        : 0,
    [pengaturan, selectedMapel, semester, jenisTes, selectedPaket, paketQuestions, selectedPaketGroup]
  );

  const hasMultipleContexts = useMemo(() => {
    const ctxSet = new Set(availablePaketGroups.map((g) => `${g.jenisTes}::${g.semester}`));
    return ctxSet.size > 1;
  }, [availablePaketGroups]);

  const activeTokenForTes = resolveActiveToken(pengaturan, jenisTes);
  const tokenRequired = activeTokenForTes !== '';

  const finishAndSubmitExam = useCallback(
    async (autoReason?: string) => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setSubmitting(true);

      try {
        const currentAnswers = answersRef.current;
        const currentViolations = violationsRef.current;

        let totalBobotAuto = 0;
        let earnedBobotAuto = 0;
        let benarAuto = 0;
        let totalAuto = 0;
        let totalNonPg = 0;
        let hasUraian = false;

        const detailJawaban: DetailJawabanItem[] = preparedQuestions.map(({ uid, soal: q }) => {
          const ans = (currentAnswers[uid] || '').trim();
          const graded = gradeSoalItem(
            q,
            ans,
            normalizeAtomicSoalTipe(q.Tipe_Soal) === 'PG' ? resolvePgKunciLetter(q) : undefined
          );

          if (graded.pendingManual) {
            hasUraian = true;
            totalNonPg += 1;
            return {
              idSoal: q.ID_Soal,
              pertanyaan: q.Pertanyaan,
              tipe: graded.tipe,
              jawabanSiswa: graded.normalizedAnswer,
              kunciJawaban: graded.normalizedKey,
              benar: null,
              bobot: graded.bobot,
              skorItem: 0,
            };
          }

          totalAuto += 1;
          totalBobotAuto += graded.bobot;
          earnedBobotAuto += graded.skorItem;
          if (graded.benar === true) benarAuto += 1;

          return {
            idSoal: q.ID_Soal,
            pertanyaan: q.Pertanyaan,
            tipe: graded.tipe,
            jawabanSiswa: graded.normalizedAnswer,
            kunciJawaban: graded.normalizedKey,
            benar: graded.benar,
            bobot: graded.bobot,
            skorItem: graded.skorItem,
          };
        });

        const skorAkhir =
          totalBobotAuto > 0 ? Math.round((earnedBobotAuto / totalBobotAuto) * 100) : 0;
        const benarPG = benarAuto;
        const totalPG = totalAuto;

        const idHasil = `EV-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
        const waktuIso = new Date().toISOString();
        const tglLahirStr =
          tglLahir && blnLahir && thnLahir ? `${tglLahir} ${blnLahir} ${thnLahir}` : '';
        const paketDipakai = selectedPaket || 'Paket 1';
        const statusKoreksi = hasUraian ? 'Menunggu Koreksi Guru' : 'Selesai';
        const detailJson = JSON.stringify(detailJawaban);

        const submittedPayload: LogEvaluasiItem = {
          ID_Hasil: idHasil,
          Waktu: waktuIso,
          Semester: semester,
          Jenis_Tes: jenisTes,
          Mapel: selectedMapel,
          Paket_Soal: paketDipakai,
          Nama_Siswa: namaSiswa.trim(),
          No_Absen: noAbsen.trim(),
          NISN: nisn.trim(),
          Tanggal_Lahir: tglLahirStr,
          Skor: skorAkhir,
          Pelanggaran_Tab: currentViolations,
          Detail_Jawaban: detailJson,
          Status_Koreksi: statusKoreksi,
          Catatan_Guru: '',
        };

        await gasPost('submitEvaluasi', submittedPayload);

        recordPendingSavedEvaluasi(submittedPayload);
        onLogEvaluasiChange?.((prev) => [
          submittedPayload,
          ...prev.filter((r) => r.ID_Hasil !== idHasil),
        ]);

        const docAny = document as Document & {
          webkitFullscreenElement?: Element | null;
          webkitExitFullscreen?: () => Promise<void> | void;
        };
        if (docAny.fullscreenElement && docAny.exitFullscreen) {
          docAny.exitFullscreen().catch(() => {});
        } else if (docAny.webkitFullscreenElement && docAny.webkitExitFullscreen) {
          try {
            docAny.webkitExitFullscreen();
          } catch {
            // Ignore exit fullscreen errors
          }
        }

        setShowQuickNav(false);
        setUnansweredPromptNumbers(null);
        setExamStarted(false);
        setExamDeadlineMs(null);
        setRemainingSeconds(null);
        onExamLockChange(false);
        setLastResult({
          idHasil,
          namaSiswa: namaSiswa.trim(),
          noAbsen: noAbsen.trim(),
          jenisTes,
          mapel: selectedMapel,
          paketSoal: paketDipakai,
          semester,
          skor: skorAkhir,
          hasUraian,
          pelanggaran: currentViolations,
          benarPG,
          totalPG,
          totalNonPg,
          detailJawaban,
        });
        window.scrollTo({ top: 0, behavior: 'smooth' });

        onNotify(
          autoReason ? 'warning' : 'success',
          autoReason ? 'Evaluasi Terkirim Otomatis' : 'Evaluasi Berhasil Dikirim',
          autoReason
            ? `${autoReason} Jawaban Anda telah disimpan ke server.`
            : hasUraian
            ? 'Jawaban disimpan. Soal Jawaban Singkat / Uraian menunggu koreksi dari guru.'
            : `Nilai Akhir Anda: ${skorAkhir} (${benarPG} dari ${totalPG} soal benar).`
        );

        await onRefreshData();
      } catch (err) {
        onNotify(
          'error',
          'Gagal mengirim evaluasi',
          err instanceof Error ? err.message : 'Periksa koneksi internet dan coba kirim kembali.'
        );
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
    },
    [
      preparedQuestions,
      semester,
      jenisTes,
      selectedMapel,
      selectedPaket,
      namaSiswa,
      noAbsen,
      nisn,
      tglLahir,
      blnLahir,
      thnLahir,
      onExamLockChange,
      onLogEvaluasiChange,
      onNotify,
      onRefreshData,
    ]
  );

  // Strict security mode listeners during active exam
  useEffect(() => {
    if (!examStarted || !strictMode) return;

    let lastViolationTs = 0;

    const recordViolation = () => {
      const now = Date.now();
      if (now - lastViolationTs < 1200) return;
      lastViolationTs = now;

      const next = violationsRef.current + 1;
      violationsRef.current = next;
      setViolations(next);
      if (next >= 3) {
        void finishAndSubmitExam('Batas 3 kali pelanggaran pindah tab/aplikasi tercapai.');
      } else {
        onNotify(
          'warning',
          `Peringatan Keamanan (${next}/3)`,
          `Terdeteksi berpindah tab atau keluar jendela ujian. Pada pelanggaran ke-3, evaluasi terkirim otomatis.`
        );
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        recordViolation();
      }
    };

    const handleBlur = () => {
      recordViolation();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleBlur);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleBlur);
    };
  }, [examStarted, strictMode, finishAndSubmitExam, onNotify]);

  // Wall-clock countdown timer & auto-submit at 00:00
  useEffect(() => {
    if (!examStarted || examDeadlineMs === null) return;

    const tick = () => {
      const left = Math.max(0, Math.ceil((examDeadlineMs - Date.now()) / 1000));
      setRemainingSeconds(left);
      if (left <= 0 && !timeoutTriggeredRef.current) {
        timeoutTriggeredRef.current = true;
        void finishAndSubmitExam('Waktu pengerjaan telah habis (00:00).');
      }
    };

    tick();
    const timerId = window.setInterval(tick, 500);
    return () => window.clearInterval(timerId);
  }, [examStarted, examDeadlineMs, finishAndSubmitExam]);

  const handleStartExam = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!namaSiswa.trim() || !noAbsen.trim()) {
      onNotify('warning', 'Identitas belum lengkap', 'Nama Lengkap Siswa dan No. Absen wajib diisi.');
      return;
    }

    if (tokenRequired) {
      const expected = activeTokenForTes.trim().toUpperCase();
      if (tokenInput.trim().toUpperCase() !== expected) {
        onNotify('error', 'Token Evaluasi tidak sesuai', `Periksa kembali token ${jenisTes} dari guru sebelum memulai.`);
        return;
      }
    }

    if (paketQuestions.length === 0) {
      onNotify(
        'warning',
        'Soal belum tersedia',
        'Belum ada soal berstatus Aktif untuk kombinasi jenis tes, mapel, dan paket yang dipilih.'
      );
      return;
    }

    const questionsToUse = strictMode ? shuffleArray(paketQuestions) : [...paketQuestions];
    const prepared: PreparedSoal[] = questionsToUse.map((q, qIdx) => {
      const uid = `${q.ID_Soal || 'SOAL'}__${qIdx}`;
      const teksBacaan = resolveSoalTeksBacaan(q);
      const atomic = normalizeAtomicSoalTipe(q.Tipe_Soal);
      if (atomic === 'Uraian' || atomic === 'Jawaban Singkat' || atomic === 'BS' || atomic === 'Menjodohkan') {
        return { uid, soal: q, teksBacaan, options: [] };
      }
      if (atomic === 'PGK') {
        const rawOpts = decodePgkOptions(q);
        const ordered = strictMode ? shuffleArray(rawOpts) : rawOpts;
        return {
          uid,
          soal: q,
          teksBacaan,
          options: ordered.map((o, idx) => ({
            originalKey: o.key,
            displayLabel: OPTION_LETTERS[idx] || o.key,
            text: o.text,
          })),
        };
      }
      const rawOpts: Array<{ key: string; text: string }> = [
        { key: 'A', text: String(q.Opsi_A ?? '') },
        { key: 'B', text: String(q.Opsi_B ?? '') },
        { key: 'C', text: String(q.Opsi_C ?? '') },
        { key: 'D', text: String(q.Opsi_D ?? '') },
      ].filter((o) => o.text.trim() !== '');

      const ordered = strictMode ? shuffleArray(rawOpts) : rawOpts;
      const letters = ['A', 'B', 'C', 'D'];
      return {
        uid,
        soal: q,
        teksBacaan,
        options: ordered.map((o, idx) => ({
          originalKey: o.key,
          displayLabel: letters[idx] || o.key,
          text: o.text,
        })),
      };
    });

    const docEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    if (docEl.requestFullscreen) {
      try {
        await docEl.requestFullscreen();
      } catch {
        // Fallback CSS full-viewport bila browser HP atau iframe menolak fullscreen
      }
    } else if (docEl.webkitRequestFullscreen) {
      try {
        await docEl.webkitRequestFullscreen();
      } catch {
        // Fallback CSS full-viewport
      }
    }

    setPreparedQuestions(prepared);
    setAnswers({});
    setCurrentIdx(0);
    setPassageExpanded(true);
    setShowQuickNav(false);
    setUnansweredPromptNumbers(null);
    setViolations(0);
    violationsRef.current = 0;
    timeoutTriggeredRef.current = false;
    if (selectedDurasiMenit > 0) {
      const totalSeconds = selectedDurasiMenit * 60;
      setExamDeadlineMs(Date.now() + totalSeconds * 1000);
      setRemainingSeconds(totalSeconds);
    } else {
      setExamDeadlineMs(null);
      setRemainingSeconds(null);
    }
    setLastResult(null);
    setExamStarted(true);
    onExamLockChange(true);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const filteredHasil = useMemo(() => {
    const q = searchResultQuery.trim().toLowerCase();
    return deduplicateLogEvaluasi(logEvaluasi)
      .slice()
      .sort((a, b) => String(b.Waktu).localeCompare(String(a.Waktu)))
      .filter((row) => {
        if (filterResultJenis !== 'Semua' && !String(row.Jenis_Tes).toUpperCase().includes(filterResultJenis)) {
          return false;
        }
        if (
          filterResultMapel !== 'Semua' &&
          normalizeMapelCode(row.Mapel) !== normalizeMapelCode(filterResultMapel)
        ) {
          return false;
        }
        if (q) {
          const hay = `${row.Nama_Siswa} ${row.No_Absen} ${row.NISN || ''} ${row.Paket_Soal}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }, [logEvaluasi, searchResultQuery, filterResultJenis, filterResultMapel]);

  // Active exam runner view
  if (examStarted && preparedQuestions.length > 0) {
    const currentItem = preparedQuestions[currentIdx];
    const currentQ = currentItem.soal;
    const currentUid = currentItem.uid;
    const answeredCount = preparedQuestions.filter(
      (p) => (answers[p.uid] || '').trim() !== ''
    ).length;

    const progressPercent = Math.round((answeredCount / preparedQuestions.length) * 100);

    return (
      <div
        onCopy={(e) => strictMode && e.preventDefault()}
        onPaste={(e) => strictMode && e.preventDefault()}
        onCut={(e) => strictMode && e.preventDefault()}
        onContextMenu={(e) => strictMode && e.preventDefault()}
        className={`min-h-[100dvh] w-full flex flex-col bg-pastel-evaluasi ${
          strictMode ? 'select-none' : ''
        }`}
      >
        {/* Minimal Sticky Top Exam Bar */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/90 shadow-xs">
          <div className="max-w-4xl mx-auto px-3 sm:px-6 py-2.5 flex items-center justify-between gap-2.5">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 min-w-0">
                <span className="px-2.5 py-0.5 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-[11px] sm:text-xs font-bold text-[#047857] tabular-nums shrink-0">
                  Soal {currentIdx + 1}/{preparedQuestions.length}
                </span>
                <span className="text-[11px] sm:text-xs font-bold text-slate-800 truncate">
                  {getMapelLabel(selectedMapel)} · {namaSiswa} ({noAbsen})
                </span>
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <div className="flex-1 h-1.5 rounded-full bg-slate-200 overflow-hidden max-w-[180px] sm:max-w-[240px]">
                  <div
                    className="h-full rounded-full bg-[#0F766E] transition-all duration-300"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
                <span className="text-[10px] sm:text-[11px] font-bold text-slate-600 font-mono tabular-nums shrink-0">
                  {answeredCount}/{preparedQuestions.length} terjawab
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <span
                className="hidden md:inline-flex items-center px-2.5 py-1 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] text-[11px] font-bold text-[#047857] tabular-nums"
                title={`KKTP ${getMapelLabel(selectedMapel)}`}
              >
                KKTP {activeSetupKktp}
              </span>
              {remainingSeconds !== null && (
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] sm:text-xs font-mono font-bold tabular-nums ${
                    remainingSeconds <= 300
                      ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C] animate-pulse'
                      : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span>{formatCountdown(remainingSeconds)}</span>
                </span>
              )}
              {strictMode && (
                <span
                  className={`hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold tabular-nums ${
                    violations > 0
                      ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
                      : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
                  }`}
                  title="Batas pindah tab"
                >
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                  <span>{violations}/3</span>
                </span>
              )}
              <button
                type="button"
                onClick={() => setShowQuickNav((prev) => !prev)}
                aria-expanded={showQuickNav}
                aria-label="Navigasi nomor soal"
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border text-[11px] sm:text-xs font-bold ui-smooth ${
                  showQuickNav
                    ? 'bg-[#0F766E] text-[#FFFFFF] border-[#0F766E]'
                    : 'bg-[#FFFFFF] text-[#0F172A] border-[#CBD5E1] hover:bg-[#F8FAFC]'
                }`}
              >
                {showQuickNav ? (
                  <X className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="hidden sm:inline">Navigasi</span>
              </button>
            </div>
          </div>

          {/* Slide-down Quick Question Navigator */}
          {showQuickNav && (
            <div className="border-t border-slate-200 bg-slate-50/95">
              <div className="max-w-4xl mx-auto px-3 sm:px-6 py-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-slate-600">
                  <span>
                    {semester} · {jenisTes} · {selectedPaket} · KKTP {activeSetupKktp}
                  </span>
                  {strictMode && (
                    <span
                      className={`sm:hidden inline-flex items-center gap-1 font-bold ${
                        violations > 0 ? 'text-[#B91C1C]' : 'text-[#047857]'
                      }`}
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      Pelanggaran: {violations}/3
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto overscroll-contain">
                  {preparedQuestions.map((p, idx) => {
                    const isAnswered = (answers[p.uid] || '').trim() !== '';
                    const isCurrent = idx === currentIdx;
                    return (
                      <button
                        key={`quick-${p.uid}`}
                        type="button"
                        onClick={() => {
                          goToQuestion(idx);
                          setShowQuickNav(false);
                        }}
                        className={`w-9 h-9 rounded-lg text-xs font-bold tabular-nums border ui-smooth ${
                          isAnswered
                            ? isCurrent
                              ? 'bg-[#0F766E] text-[#FFFFFF] border-[#0F766E] ring-2 ring-[#99F6E4]'
                              : 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                            : isCurrent
                            ? 'bg-[#0F766E] text-[#FFFFFF] border-[#0F766E] ring-2 ring-[#99F6E4]'
                            : 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1] hover:bg-[#F8FAFC]'
                        }`}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </header>

        {/* Scrollable Exam Body (no fixed bottom bar blocking content) */}
        <div className="flex-1 w-full max-w-4xl mx-auto px-3 sm:px-6 pt-4 sm:pt-6 pb-10">
          {remainingSeconds !== null && remainingSeconds > 0 && remainingSeconds <= 300 && (
            <div className="mb-4 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 flex items-center gap-2.5 text-xs sm:text-sm font-semibold text-[#B91C1C]">
              <AlertTriangle className="w-4 h-4 text-[#B91C1C] shrink-0" />
              <span>
                Sisa waktu kurang dari 5 menit ({formatCountdown(remainingSeconds)}). Jawaban akan terkirim otomatis saat waktu habis.
              </span>
            </div>
          )}

          {/* Question Card */}
          <div ref={questionCardRef} className="surface-card rounded-2xl p-4 sm:p-8 mb-5 scroll-mt-24">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3.5 border-b border-slate-100">
              <span className="px-3 py-1 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-xs font-bold text-[#047857] tabular-nums">
                Soal {currentIdx + 1}/{preparedQuestions.length} ·{' '}
                {getSoalTipeLabel(currentQ.Tipe_Soal)}
              </span>
              {currentQ.Kisi_Kisi && (
                <span className="text-xs text-slate-500 truncate max-w-xs" title={currentQ.Kisi_Kisi}>
                  Indikator: {currentQ.Kisi_Kisi}
                </span>
              )}
            </div>

            {(() => {
              const teksBacaan = currentItem.teksBacaan || resolveSoalTeksBacaan(currentQ);
              if (isWacanaEmpty(teksBacaan)) return null;
              return (
                <div className="mb-5 rounded-xl border border-[#D8E2DF] bg-[#F4F7F6] overflow-hidden">
                  <div className="px-3.5 sm:px-4 py-2.5 bg-[#ECFDF5]/80 border-b border-[#D8E2DF] flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <BookOpen className="w-4 h-4 text-[#0F766E] shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#0F172A]">Teks Bacaan / Wacana</p>
                        <p className="text-[11px] text-[#0F766E]">
                          Baca teks berikut sebelum menjawab pertanyaan ini.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPassageExpanded((prev) => !prev)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFFFFF] border border-[#CBD5E1] text-[11px] font-bold text-[#0F172A] hover:bg-[#F8FAFC] shrink-0 ui-smooth"
                    >
                      <span>{passageExpanded ? 'Lipat Bacaan' : 'Baca Lengkap'}</span>
                      {passageExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                  {passageExpanded && (
                    <div className="p-3.5 sm:p-4 max-h-[48dvh] sm:max-h-[55dvh] overflow-y-auto overscroll-contain text-sm sm:text-[15px] text-slate-800 leading-relaxed">
                      <FormattedWacana content={teksBacaan} />
                    </div>
                  )}
                </div>
              );
            })()}

            <p className="text-base sm:text-lg font-medium text-slate-900 leading-relaxed whitespace-pre-line mb-5">
              {currentQ.Pertanyaan}
            </p>

          {currentQ.Gambar_URL && (
            <div className="mb-6">
              <DriveImage
                src={currentQ.Gambar_URL}
                alt={`Ilustrasi soal ${currentIdx + 1}`}
                className="max-h-72 rounded-xl border border-slate-200 object-contain"
              />
            </div>
          )}

          {(() => {
            const atomic = normalizeAtomicSoalTipe(currentQ.Tipe_Soal);

            if (atomic === 'Uraian') {
              return (
                <div>
                  <label
                    htmlFor="uraian-answer"
                    className="block text-xs font-semibold text-slate-700 mb-2"
                  >
                    Jawaban Uraian (dikoreksi manual oleh guru):
                  </label>
                  <textarea
                    id="uraian-answer"
                    rows={5}
                    value={answers[currentUid] || ''}
                    onChange={(e) =>
                      setAnswers((prev) => ({ ...prev, [currentUid]: e.target.value }))
                    }
                    placeholder="Tuliskan penjelasan jawaban Anda dengan lengkap..."
                    className="w-full p-3.5 text-sm sm:text-base border border-[#CBD5E1] rounded-xl focus:outline-none focus:border-[#0F766E] bg-slate-50 focus:bg-white ui-smooth"
                  />
                </div>
              );
            }

            if (atomic === 'Jawaban Singkat') {
              return (
                <div>
                  <label
                    htmlFor="short-answer"
                    className="block text-xs font-semibold text-slate-700 mb-2"
                  >
                    Jawaban Singkat:
                  </label>
                  <input
                    id="short-answer"
                    type="text"
                    value={answers[currentUid] || ''}
                    onChange={(e) =>
                      setAnswers((prev) => ({ ...prev, [currentUid]: e.target.value }))
                    }
                    placeholder="Ketik jawaban singkat Anda..."
                    className="w-full p-3.5 text-sm sm:text-base border border-[#CBD5E1] rounded-xl focus:outline-none focus:border-[#0F766E] bg-slate-50 focus:bg-white ui-smooth"
                  />
                </div>
              );
            }

            if (atomic === 'PGK') {
              const selectedSet = new Set(
                normalizePgkKey(answers[currentUid] || '').split(',').filter(Boolean)
              );
              return (
                <div className="space-y-3">
                  <p className="text-xs font-semibold text-[#047857] bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl px-3.5 py-2">
                    Pilihan Ganda Kompleks: Anda dapat memilih lebih dari satu jawaban yang benar.
                  </p>
                  {currentItem.options.map((opt) => {
                    const checked = selectedSet.has(opt.originalKey);
                    return (
                      <button
                        key={opt.originalKey}
                        type="button"
                        onClick={() => {
                          const next = new Set(selectedSet);
                          if (next.has(opt.originalKey)) next.delete(opt.originalKey);
                          else next.add(opt.originalKey);
                          const serialized = Array.from(next).sort().join(',');
                          setAnswers((prev) => ({ ...prev, [currentUid]: serialized }));
                        }}
                        className={`w-full text-left p-4 rounded-xl border ui-smooth flex items-start gap-3.5 ${
                          checked
                            ? 'border-[#0F766E] bg-[#ECFDF5]/80 text-[#0F172A] shadow-[0_6px_16px_-4px_rgba(15,118,110,0.2)]'
                            : 'border-[#CBD5E1] bg-[#FFFFFF] hover:border-[#0F766E]/60 hover:bg-[#F8FAFC] text-[#0F172A] shadow-xs'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          readOnly
                          tabIndex={-1}
                          className="w-4 h-4 mt-1 rounded border-[#CBD5E1] text-[#0F766E] shrink-0 pointer-events-none"
                        />
                        <span
                          className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 ui-smooth ${
                            checked ? 'bg-[#0F766E] text-[#FFFFFF] shadow-xs' : 'bg-[#F1F5F9] text-[#334155]'
                          }`}
                        >
                          {opt.displayLabel}
                        </span>
                        <span className="text-sm sm:text-base leading-relaxed">{opt.text}</span>
                      </button>
                    );
                  })}
                </div>
              );
            }

            if (atomic === 'BS') {
              const stmts = decodeBsStatements(currentQ);
              const rawAns = normalizeBsKey(answers[currentUid] || '', stmts.length);
              const ansArr = rawAns ? rawAns.split(',') : [];
              const setRowVal = (rowIdx: number, val: 'B' | 'S') => {
                const next = Array.from({ length: stmts.length }, (_, i) =>
                  i === rowIdx ? val : ansArr[i] === 'B' || ansArr[i] === 'S' ? ansArr[i] : '-'
                );
                setAnswers((prev) => ({ ...prev, [currentUid]: next.join(',') }));
              };
              return (
                <div className="space-y-3">
                  <p className="text-xs font-semibold text-[#047857] bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl px-3.5 py-2">
                    Tentukan <strong>Benar</strong> atau <strong>Salah</strong> untuk setiap pernyataan berikut.
                  </p>
                  {stmts.map((stmt, idx) => {
                    const picked = ansArr[idx] === 'B' ? 'B' : ansArr[idx] === 'S' ? 'S' : '';
                    return (
                      <div
                        key={idx}
                        className="p-4 rounded-xl border border-slate-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-2.5 text-sm sm:text-base text-slate-900">
                          <span className="font-bold text-slate-500 tabular-nums shrink-0">
                            {idx + 1}.
                          </span>
                          <span>{stmt}</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setRowVal(idx, 'B')}
                            className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold border ui-smooth ${
                              picked === 'B'
                                ? 'bg-[#0F766E] text-[#FFFFFF] border-[#0F766E] shadow-xs'
                                : 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1] hover:border-[#0F766E]'
                            }`}
                          >
                            Benar
                          </button>
                          <button
                            type="button"
                            onClick={() => setRowVal(idx, 'S')}
                            className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold border ui-smooth ${
                              picked === 'S'
                                ? 'bg-[#B91C1C] text-[#FFFFFF] border-[#B91C1C] shadow-xs'
                                : 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1] hover:border-[#B91C1C]'
                            }`}
                          >
                            Salah
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            }

            if (atomic === 'Menjodohkan') {
              const md = decodeMatchingData(currentQ);
              const pairMap = parseMatchingPairs(answers[currentUid] || '');
              const updatePair = (leftIdx: number, rightLetter: string) => {
                const next = new Map(pairMap);
                if (rightLetter) next.set(leftIdx, rightLetter);
                else next.delete(leftIdx);
                setAnswers((prev) => ({
                  ...prev,
                  [currentUid]: serializeMatchingPairs(next),
                }));
              };
              return (
                <div className="space-y-4">
                  <p className="text-xs font-semibold text-[#047857] bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl px-3.5 py-2">
                    Pasangkan setiap pernyataan di <strong>Kolom Kiri</strong> dengan pilihan yang tepat di <strong>Kolom Kanan</strong>.
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                    <div className="md:col-span-7 space-y-2.5">
                      <p className="text-xs font-bold text-slate-700 uppercase tracking-wide">
                        Kolom Kiri (Premis)
                      </p>
                      {md.left.map((leftText, idx) => {
                        const leftNo = idx + 1;
                        return (
                          <div
                            key={leftNo}
                            className="p-3 rounded-xl border border-slate-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                          >
                            <div className="flex items-start gap-2 text-sm text-slate-900">
                              <span className="font-bold text-slate-500 tabular-nums">{leftNo}.</span>
                              <span>{leftText}</span>
                            </div>
                            <select
                              aria-label={`Pasangan untuk premis ${leftNo}`}
                              value={pairMap.get(leftNo) || ''}
                              onChange={(e) => updatePair(leftNo, e.target.value)}
                              className="px-2.5 py-1.5 text-xs sm:text-sm font-semibold bg-[#FFFFFF] border border-[#CBD5E1] rounded-lg text-[#0F172A] shrink-0"
                            >
                              <option value="">Pilih pasangan...</option>
                              {md.right.map((opt) => (
                                <option key={opt.letter} value={opt.letter}>
                                  {opt.letter}. {opt.text}
                                </option>
                              ))}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                    <div className="md:col-span-5 space-y-2">
                      <p className="text-xs font-bold text-slate-700 uppercase tracking-wide">
                        Kolom Kanan (Pilihan Jawaban)
                      </p>
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                        {md.right.map((opt) => (
                          <div key={opt.letter} className="flex items-start gap-2 text-sm text-slate-800">
                            <span className="w-6 h-6 rounded bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0] font-bold text-xs flex items-center justify-center shrink-0">
                              {opt.letter}
                            </span>
                            <span className="leading-snug">{opt.text}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              );
            }

            // Default: PG (radio buttons)
            return (
              <div className="space-y-3">
                {currentItem.options.map((opt) => {
                  const selected = answers[currentUid] === opt.originalKey;
                  return (
                    <button
                      key={opt.originalKey}
                      type="button"
                      onClick={() =>
                        setAnswers((prev) => ({ ...prev, [currentUid]: opt.originalKey }))
                      }
                      className={`w-full text-left p-4 rounded-xl border ui-smooth flex items-start gap-3.5 ${
                        selected
                          ? 'border-[#0F766E] bg-[#ECFDF5]/80 text-[#0F172A] shadow-[0_6px_16px_-4px_rgba(15,118,110,0.22)]'
                          : 'border-[#CBD5E1] bg-[#FFFFFF] hover:border-[#0F766E]/60 hover:bg-[#F8FAFC] text-[#0F172A] shadow-xs'
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 ui-smooth ${
                          selected
                            ? 'bg-[#0F766E] text-[#FFFFFF] shadow-xs'
                            : 'bg-[#F1F5F9] text-[#334155]'
                        }`}
                      >
                        {opt.displayLabel}
                      </span>
                      <span className="text-sm sm:text-base leading-relaxed">{opt.text}</span>
                    </button>
                  );
                })}
              </div>
            );
          })()}
        </div>

        {/* Question Navigator & Submit */}
        <div className="surface-card rounded-2xl p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 text-[11px] font-semibold text-slate-600">
            <span>Navigasi Nomor Soal (klik nomor untuk lompat langsung):</span>
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-4 rounded-md bg-[#D1FAE5] border border-[#6EE7B7] text-[#065F46] inline-flex items-center justify-center">
                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                </span>
                Sudah Dijawab
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-4 rounded-md bg-slate-100 border border-slate-300 inline-block" />
                Belum Dijawab
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-4 rounded-md bg-[#0F766E] ring-2 ring-[#99F6E4] ring-offset-1 inline-block" />
                Sedang Dibuka
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-wrap gap-2">
              {preparedQuestions.map((p, idx) => {
                const isAnswered = (answers[p.uid] || '').trim() !== '';
                const isCurrent = idx === currentIdx;
                return (
                  <button
                    key={p.uid}
                    type="button"
                    onClick={() => goToQuestion(idx)}
                    aria-label={`Soal nomor ${idx + 1}${isAnswered ? ' (sudah dijawab)' : ' (belum dijawab)'}`}
                    className={`relative w-10 h-10 rounded-xl text-xs font-bold tabular-nums border ui-smooth inline-flex items-center justify-center ${
                      isCurrent
                        ? 'bg-[#0F766E] text-[#FFFFFF] border-[#0F766E] ring-2 ring-offset-2 ring-[#99F6E4] shadow-md'
                        : isAnswered
                        ? 'bg-[#D1FAE5] text-[#065F46] border-[#6EE7B7] shadow-xs hover:bg-[#A7F3D0]'
                        : 'bg-slate-100 text-slate-500 border-slate-300 hover:bg-slate-200/80'
                    }`}
                  >
                    <span>{idx + 1}</span>
                    {isAnswered && (
                      <span
                        aria-hidden="true"
                        className={`absolute -top-1 -right-1 w-4 h-4 rounded-full flex items-center justify-center border border-white shadow-xs ${
                          isCurrent ? 'bg-[#047857] text-white' : 'bg-[#059669] text-white'
                        }`}
                      >
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                disabled={currentIdx === 0}
                onClick={() => goToQuestion(Math.max(0, currentIdx - 1))}
                className="btn-depth px-4 py-2 text-sm font-semibold text-[#0F172A] bg-[#FFFFFF] border border-[#CBD5E1] rounded-xl hover:bg-[#F8FAFC] disabled:opacity-40"
              >
                Sebelumnya
              </button>

              {currentIdx < preparedQuestions.length - 1 ? (
                <button
                  type="button"
                  onClick={() => goToQuestion(Math.min(preparedQuestions.length - 1, currentIdx + 1))}
                  className="btn-depth px-4 py-2 text-sm font-semibold text-[#FFFFFF] bg-[#0F766E] hover:bg-[#115E59] border border-transparent rounded-xl"
                >
                  Berikutnya
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    if (submitting || submittingRef.current) return;
                    const hasTimeLeft = remainingSeconds === null || remainingSeconds > 0;
                    if (hasTimeLeft) {
                      const emptyNums = preparedQuestions
                        .map((q, idx) => ((answers[q.uid] || '').trim() === '' ? idx + 1 : null))
                        .filter((n): n is number => n !== null);
                      if (emptyNums.length > 0) {
                        setUnansweredPromptNumbers(emptyNums);
                        return;
                      }
                    }
                    void finishAndSubmitExam();
                  }}
                  className="btn-depth inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-[#FFFFFF] bg-[#0F766E] hover:bg-[#115E59] border border-transparent rounded-xl disabled:opacity-60"
                >
                  <Send className="w-4 h-4" />
                  <span>{submitting ? 'Mengirim...' : 'Selesai & Kirim'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
        </div>

        {unansweredPromptNumbers && unansweredPromptNumbers.length > 0 && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="unanswered-modal-title"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-xs"
            onClick={() => setUnansweredPromptNumbers(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-modal-enter bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[#B45309] shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 id="unanswered-modal-title" className="text-base font-bold text-slate-900">
                    Masih Ada {unansweredPromptNumbers.length} Soal Belum Dijawab
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                    Periksa kembali soal berikut sebelum mengirim jawaban:{' '}
                    <span className="font-bold text-slate-900">
                      Nomor {unansweredPromptNumbers.join(', ')}
                    </span>
                    .
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setUnansweredPromptNumbers(null)}
                  aria-label="Tutup peringatan"
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {unansweredPromptNumbers.map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => {
                      goToQuestion(num - 1);
                      setUnansweredPromptNumbers(null);
                    }}
                    className="min-w-[2.25rem] h-9 px-2 rounded-lg text-xs font-bold tabular-nums bg-slate-100 text-slate-700 border border-slate-300 hover:bg-[#ECFDF5] hover:border-[#6EE7B7] hover:text-[#065F46] ui-smooth"
                  >
                    {num}
                  </button>
                ))}
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    if (submitting || submittingRef.current) return;
                    setUnansweredPromptNumbers(null);
                    void finishAndSubmitExam();
                  }}
                  className="btn-depth px-4 py-2 text-xs sm:text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 disabled:opacity-50"
                >
                  {submitting ? 'Mengirim...' : 'Kirim Tetap'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const firstEmptyIdx = unansweredPromptNumbers[0] - 1;
                    setUnansweredPromptNumbers(null);
                    goToQuestion(firstEmptyIdx);
                  }}
                  className="btn-depth px-4 py-2 text-xs sm:text-sm font-bold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-xl"
                >
                  Lompat ke Soal Kosong
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Compact Header & Distinct Capsule Tabs (hidden when focused result summary is open) */}
      {!(activeTab === 'kerjakan' && lastResult !== null) && (
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <p className="text-xs font-bold tracking-wider uppercase text-[#0F766E] mb-1">
              Evaluasi Pembelajaran Digital
            </p>
            <h1 className="font-display-bebas text-2xl sm:text-3xl lg:text-[2.1rem] text-[#0F172A] leading-tight">
              Evaluasi UH, STS, SAS &amp; SAT
            </h1>
            <p className="text-xs sm:text-sm text-[#475569] mt-1.5">
              Pilih tes, isi identitas, lalu mulai ujian.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'kerjakan'}
              onClick={() => {
                setActiveTab('kerjakan');
                setLastResult(null);
              }}
              className={`tab-capsule px-5 py-2.5 text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 ${
                activeTab === 'kerjakan'
                  ? 'bg-[#0F766E] text-[#FFFFFF] border-transparent shadow-[0_6px_16px_-4px_rgba(15,23,42,0.22)]'
                  : 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1] shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:border-[#0F766E]/50 hover:text-[#0F172A]'
              }`}
            >
              Kerjakan Evaluasi
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'hasil'}
              onClick={() => {
                setActiveTab('hasil');
                triggerBackgroundSync();
              }}
              className={`tab-capsule px-5 py-2.5 text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 ${
                activeTab === 'hasil'
                  ? 'bg-[#0F766E] text-[#FFFFFF] border-transparent shadow-[0_6px_16px_-4px_rgba(15,23,42,0.22)]'
                  : 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1] shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:border-[#0F766E]/50 hover:text-[#0F172A]'
              }`}
            >
              Cek Hasil &amp; Nilai Saya
            </button>
          </div>
        </div>
      )}

      {activeTab === 'kerjakan' ? (
        <div
          key={`kerjakan-${lastResult ? 'result' : 'setup'}`}
          className="space-y-6 animate-view-enter"
        >
          {/* Focused Result Summary after completion vs Exam Setup Form */}
          {lastResult ? (
            <div className="space-y-4">
              {!lastResult.hasUraian && lastResult.totalPG > 0 ? (
                (() => {
                  const resultKktp = getMapelKktp(lastResult.mapel);
                  const isTuntas = lastResult.skor >= resultKktp;
                  const statusRemidi = isTuntas ? 'Tidak Remidi' : 'Remidi';
                  const keteranganTuntas = isTuntas
                    ? 'Tuntas / Lulus KKTP'
                    : 'Belum Tuntas / Perlu Remidi';
                  return (
                    <div
                      className={`surface-card rounded-2xl p-6 sm:p-8 max-w-2xl mx-auto text-center space-y-5 ${
                        isTuntas
                          ? 'border-[#A7F3D0] bg-[#ECFDF5] shadow-[0_14px_32px_-10px_rgba(4,120,87,0.18)]'
                          : 'border-[#FECACA] bg-[#FEF2F2] shadow-[0_14px_32px_-10px_rgba(185,28,28,0.16)]'
                      }`}
                    >
                      <div className="space-y-1">
                        <p
                          className={`text-xs font-bold tracking-wider ${
                            isTuntas ? 'text-[#047857]' : 'text-[#B91C1C]'
                          }`}
                        >
                          Hasil Evaluasi
                        </p>
                        <p className="text-sm font-semibold text-slate-800">
                          {lastResult.namaSiswa} (Absen {lastResult.noAbsen}) · {lastResult.semester} ·{' '}
                          {lastResult.jenisTes} · {getMapelLabel(lastResult.mapel)} ({lastResult.paketSoal})
                        </p>
                      </div>

                      {/* Large Centered Score */}
                      <div className="py-2 flex flex-col items-center justify-center gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                          Nilai Akhir
                        </span>
                        <div
                          className={`text-5xl sm:text-6xl font-extrabold font-mono tabular-nums leading-none ${
                            isTuntas ? 'text-[#047857]' : 'text-[#B91C1C]'
                          }`}
                        >
                          {lastResult.skor}
                        </div>
                        <div className="pt-1 flex flex-col items-center gap-1">
                          <span
                            className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs sm:text-sm font-bold border ${
                              isTuntas
                                ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                                : 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
                            }`}
                          >
                            {isTuntas ? (
                              <CheckCircle2 className="w-4 h-4" />
                            ) : (
                              <AlertTriangle className="w-4 h-4" />
                            )}
                            <span>{statusRemidi}</span>
                          </span>
                          <span
                            className={`text-xs sm:text-sm font-semibold ${
                              isTuntas ? 'text-[#047857]' : 'text-[#B91C1C]'
                            }`}
                          >
                            {keteranganTuntas}
                          </span>
                        </div>
                      </div>

                      {/* Proportional Supporting Info */}
                      {(() => {
                        const viol = getTabViolationInfo(lastResult.pelanggaran);
                        return (
                          <>
                            {viol.isWarning && (
                              <div
                                className={`inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border text-xs sm:text-sm font-bold ${viol.badgeClass}`}
                              >
                                <ShieldAlert className="w-4 h-4 shrink-0" />
                                <span>
                                  {viol.isAutoSubmit
                                    ? 'Pelanggaran pindah tab: 3/3 - Terkirim otomatis'
                                    : `Terdeteksi pindah tab: ${viol.label}`}
                                </span>
                              </div>
                            )}
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                              <div className="rounded-xl bg-white/90 border border-slate-200/80 px-3 py-3">
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                                  Jawaban Benar
                                </p>
                                <p className="text-sm sm:text-base font-bold text-slate-900 tabular-nums mt-0.5">
                                  {lastResult.benarPG} dari {lastResult.totalPG}
                                </p>
                              </div>
                              <div className="rounded-xl bg-white/90 border border-slate-200/80 px-3 py-3">
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                                  Batas KKTP
                                </p>
                                <p className="text-sm sm:text-base font-bold font-mono text-slate-900 tabular-nums mt-0.5">
                                  {resultKktp}
                                </p>
                              </div>
                              <div className="rounded-xl bg-white/90 border border-slate-200/80 px-3 py-3">
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                                  Pindah Tab
                                </p>
                                <p
                                  className={`text-sm font-bold tabular-nums mt-0.5 ${viol.textClass}`}
                                  title={viol.detailNote}
                                >
                                  {viol.label}
                                </p>
                              </div>
                              <div className="rounded-xl bg-white/90 border border-slate-200/80 px-3 py-3">
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                                  Status
                                </p>
                                <p
                                  className={`text-sm sm:text-base font-bold mt-0.5 ${
                                    isTuntas ? 'text-[#047857]' : 'text-[#B91C1C]'
                                  }`}
                                >
                                  {statusRemidi}
                                </p>
                              </div>
                            </div>
                          </>
                        );
                      })()}

                      <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('hasil');
                            triggerBackgroundSync();
                          }}
                          className="btn-depth px-5 py-2.5 text-sm font-bold text-[#FFFFFF] bg-[#0F766E] hover:bg-[#115E59] rounded-xl whitespace-nowrap"
                        >
                          Lihat di Cek Hasil &amp; Nilai Saya
                        </button>
                        <button
                          type="button"
                          onClick={() => setLastResult(null)}
                          className="btn-depth px-4 py-2.5 text-sm font-semibold text-[#0F172A] bg-[#FFFFFF] hover:bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl whitespace-nowrap"
                        >
                          Tutup Ringkasan
                        </button>
                      </div>
                    </div>
                  );
                })()
              ) : (
                <div className="surface-card rounded-2xl border-[#A7F3D0] bg-[#ECFDF5]/80 p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-[0_12px_28px_-8px_rgba(15,118,110,0.2)]">
                  <div className="flex items-center gap-4">
                    <div className="p-3 rounded-xl bg-[#0F766E] text-[#FFFFFF] shadow-sm shrink-0">
                      <Award className="w-6 h-6" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-[#047857]">
                        Evaluasi Selesai · {lastResult.idHasil}
                      </p>
                      <div className="flex flex-wrap items-center gap-3 mt-1">
                        {lastResult.hasUraian && lastResult.totalPG === 0 ? (
                          <h2 className="text-lg font-bold text-[#B45309]">
                            Menunggu Koreksi Guru
                          </h2>
                        ) : (
                          <h2 className="text-xl font-bold text-slate-900">
                            {lastResult.hasUraian ? 'Skor Otomatis Sementara:' : 'Skor Akhir:'}{' '}
                            <span className="font-mono tabular-nums text-[#047857]">
                              {lastResult.skor}
                            </span>
                          </h2>
                        )}
                        {(() => {
                          const viol = getTabViolationInfo(lastResult.pelanggaran);
                          return (
                            <>
                              {lastResult.totalPG > 0 && (
                                <span className="text-xs font-semibold text-slate-600 tabular-nums">
                                  {lastResult.benarPG}/{lastResult.totalPG} soal dinilai otomatis penuh · KKTP{' '}
                                  {getMapelKktp(lastResult.mapel)}
                                </span>
                              )}
                              <span
                                title={viol.detailNote}
                                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border tabular-nums ${viol.badgeClass}`}
                              >
                                {viol.isWarning && <ShieldAlert className="w-3.5 h-3.5 shrink-0" />}
                                <span>Pindah Tab: {viol.label}</span>
                              </span>
                            </>
                          );
                        })()}
                        {lastResult.hasUraian && (
                          <span className="text-xs font-semibold text-[#B45309] tabular-nums">
                            · {lastResult.totalNonPg} soal Uraian / manual Menunggu Koreksi Guru
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('hasil');
                        triggerBackgroundSync();
                      }}
                      className="btn-depth px-4 py-2 text-sm font-bold text-[#FFFFFF] bg-[#0F766E] hover:bg-[#115E59] rounded-xl whitespace-nowrap"
                    >
                      Lihat di Daftar Nilai
                    </button>
                    <button
                      type="button"
                      onClick={() => setLastResult(null)}
                      className="btn-depth px-4 py-2 text-sm font-semibold text-[#0F172A] bg-[#FFFFFF] hover:bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl whitespace-nowrap"
                    >
                      Tutup Ringkasan
                    </button>
                  </div>
                </div>
              )}

              {showAnswerKey && lastResult.detailJawaban.length > 0 && (
                <div className="surface-card rounded-2xl p-5 sm:p-6 border-[#CBD5E1] shadow-[0_12px_28px_-8px_rgba(15,23,42,0.08)] space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-[#0F766E] text-[#FFFFFF] flex items-center justify-center shrink-0">
                        <KeyRound className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-base font-bold text-slate-900">
                          Kunci Jawaban Evaluasi
                        </h3>
                        <p className="text-xs text-slate-600">
                          Bandingkan jawaban Anda dengan kunci jawaban guru.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {lastResult.detailJawaban.map((item, idx) => {
                      const isPendingItem = item.benar === null || item.benar === undefined;
                      const isSinglePg = normalizeAtomicSoalTipe(item.tipe) === 'PG';
                      const ansOptText = isSinglePg
                        ? getOptionText(item.idSoal, item.jawabanSiswa, lastResult.mapel, lastResult.semester)
                        : '';
                      const keyOptText = isSinglePg
                        ? getOptionText(item.idSoal, item.kunciJawaban, lastResult.mapel, lastResult.semester)
                        : '';
                      const bobotVal = Number(item.bobot || 1);
                      const skorVal = Number(item.skorItem ?? (item.benar ? bobotVal : 0));
                      return (
                        <div
                          key={`${item.idSoal}-${idx}`}
                          className={`rounded-xl border p-4 space-y-2 ${
                            isPendingItem
                              ? 'bg-[#FFFBEB] border-[#FDE68A]'
                              : item.benar
                              ? 'bg-[#ECFDF5] border-[#A7F3D0]'
                              : skorVal > 0
                              ? 'bg-[#F8FAFC] border-[#CBD5E1]'
                              : 'bg-[#FEF2F2] border-[#FECACA]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-700 tabular-nums">
                              Soal {idx + 1} · {item.tipe}
                            </span>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                isPendingItem
                                  ? 'bg-[#FFFBEB] text-[#B45309]'
                                  : item.benar
                                  ? 'bg-[#ECFDF5] text-[#047857]'
                                  : skorVal > 0
                                  ? 'bg-[#F1F5F9] text-[#0F172A]'
                                  : 'bg-[#FEF2F2] text-[#B91C1C]'
                              }`}
                            >
                              {isPendingItem
                                ? 'Menunggu Koreksi Guru'
                                : item.benar
                                ? `Benar (${skorVal}/${bobotVal})`
                                : skorVal > 0
                                ? `Sebagian (${skorVal}/${bobotVal})`
                                : `Salah (0/${bobotVal})`}
                            </span>
                          </div>
                          <p className="text-xs sm:text-sm font-medium text-slate-900 line-clamp-3">
                            {item.pertanyaan}
                          </p>
                          <div className="pt-1.5 border-t border-slate-200/70 space-y-1 text-xs">
                            <p className="text-slate-700">
                              <span className="font-semibold">Jawaban Anda:</span>{' '}
                              <span className="font-mono font-bold">
                                {formatReadableStudentAnswer(item.tipe, item.jawabanSiswa)}
                              </span>
                              {ansOptText ? ` (${ansOptText})` : ''}
                            </p>
                            <p className="text-[#0F766E]">
                              <span className="font-semibold">Kunci Jawaban:</span>{' '}
                              <span className="font-mono font-bold">
                                {item.kunciJawaban
                                  ? formatReadableStudentAnswer(item.tipe, item.kunciJawaban)
                                  : 'Belum dicantumkan'}
                              </span>
                              {keyOptText ? ` (${keyOptText})` : ''}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <form
              onSubmit={handleStartExam}
              className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
            >
            {/* Left column: Test & Mapel Setup */}
            <div className="lg:col-span-7 surface-card rounded-2xl p-6 space-y-6 border-[#D8E2DF] shadow-[0_10px_24px_-6px_rgba(15,118,110,0.08)]">
              <div>
                <h2 className="text-base font-bold text-slate-900 mb-3">
                  1. Pilih Mata Pelajaran &amp; Paket Soal
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="eval-mapel"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Mata Pelajaran
                    </label>
                    <select
                      id="eval-mapel"
                      value={selectedMapel}
                      onChange={(e) => {
                        setSelectedMapel(e.target.value);
                        triggerBackgroundSync();
                      }}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-[#CBD5E1] rounded-xl text-slate-900 focus:outline-none focus:border-[#0F766E] focus:bg-white"
                    >
                      {(daftarMapel.length > 0 ? daftarMapel : DEFAULT_MAPEL_LIST).map((m) => (
                        <option key={m} value={m}>
                          {getMapelLabel(m)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="eval-paket"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Paket Soal Aktif
                    </label>
                    <select
                      id="eval-paket"
                      value={selectedPaketKey}
                      onChange={(e) => setSelectedPaketKey(e.target.value)}
                      disabled={availablePaketGroups.length === 0}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-[#CBD5E1] rounded-xl text-slate-900 focus:outline-none focus:border-[#0F766E] focus:bg-white disabled:opacity-60"
                    >
                      {availablePaketGroups.length === 0 ? (
                        <option value="">Belum ada paket soal aktif</option>
                      ) : (
                        availablePaketGroups.map((g) => (
                          <option key={g.key} value={g.key}>
                            {hasMultipleContexts ||
                            g.jenisTes !== DEFAULT_JENIS_TES ||
                            g.semester !== DEFAULT_SEMESTER
                              ? `${g.semester} · ${g.jenisTes} · ${g.paketSoal} (${g.items.length} soal)`
                              : `${g.paketSoal} (${g.items.length} soal)`}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                </div>

                <div className="mt-4 p-3.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] flex flex-wrap items-center justify-between gap-3 text-xs font-semibold text-[#047857]">
                  <span className="tabular-nums">
                    Soal Aktif: {paketQuestions.length} butir
                    {selectedPaketGroup ? ` · ${semester} · ${jenisTes}` : ''}
                  </span>
                  <div className="flex flex-wrap items-center gap-3 tabular-nums">
                    <span className="inline-flex items-center gap-1 text-[#047857]">
                      <Clock className="w-3.5 h-3.5 text-[#0F766E]" />
                      {selectedDurasiMenit > 0
                        ? `Durasi: ${selectedDurasiMenit} menit`
                        : 'Durasi: Tanpa batas waktu'}
                    </span>
                    <span>KKTP: {activeSetupKktp}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Right column: Identity, Token & Security */}
            <div className="lg:col-span-5 surface-card rounded-2xl p-6 space-y-5 border-[#D8E2DF] shadow-[0_12px_30px_-10px_rgba(15,118,110,0.08)]">
              <div>
                <h2 className="text-base font-bold text-slate-900 mb-3">
                  2. Identitas Siswa
                </h2>

                <div className="space-y-3.5">
                  <div>
                    <label
                      htmlFor="eval-nama"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Nama Lengkap Siswa <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="eval-nama"
                      type="text"
                      required
                      value={namaSiswa}
                      onChange={(e) => setNamaSiswa(e.target.value)}
                      placeholder="Contoh: Ni Putu Ayu Lestari"
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-[#CBD5E1] rounded-xl text-slate-900 focus:outline-none focus:border-[#0F766E] focus:bg-white"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="eval-absen"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        No. Absen <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id="eval-absen"
                        type="number"
                        min={1}
                        required
                        value={noAbsen}
                        onChange={(e) => setNoAbsen(e.target.value)}
                        placeholder="Contoh: 12"
                        className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-[#CBD5E1] rounded-xl text-slate-900 tabular-nums focus:outline-none focus:border-[#0F766E] focus:bg-white"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="eval-nisn"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        NISN (Opsional)
                      </label>
                      <input
                        id="eval-nisn"
                        type="text"
                        value={nisn}
                        onChange={(e) => setNisn(e.target.value)}
                        placeholder="10 digit NISN"
                        className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-[#CBD5E1] rounded-xl text-slate-900 font-mono tabular-nums focus:outline-none focus:border-[#0F766E] focus:bg-white"
                      />
                    </div>
                  </div>

                  <div>
                    <span className="block text-xs font-semibold text-slate-700 mb-1">
                      Tanggal Lahir
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      <select
                        aria-label="Tanggal lahir"
                        value={tglLahir}
                        onChange={(e) => setTglLahir(e.target.value)}
                        className="px-2.5 py-2 text-xs sm:text-sm bg-slate-50 border border-[#CBD5E1] rounded-xl text-slate-900 focus:outline-none focus:border-[#0F766E]"
                      >
                        <option value="">Tgl</option>
                        {Array.from({ length: 31 }, (_, i) => String(i + 1)).map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Bulan lahir"
                        value={blnLahir}
                        onChange={(e) => setBlnLahir(e.target.value)}
                        className="px-2.5 py-2 text-xs sm:text-sm bg-slate-50 border border-[#CBD5E1] rounded-xl text-slate-900 focus:outline-none focus:border-[#0F766E]"
                      >
                        <option value="">Bulan</option>
                        {BULAN_INDO.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Tahun lahir"
                        value={thnLahir}
                        onChange={(e) => setThnLahir(e.target.value)}
                        className="px-2.5 py-2 text-xs sm:text-sm bg-slate-50 border border-[#CBD5E1] rounded-xl text-slate-900 focus:outline-none focus:border-[#0F766E]"
                      >
                        <option value="">Tahun</option>
                        {Array.from({ length: 12 }, (_, i) => String(2019 - i)).map((y) => (
                          <option key={y} value={y}>
                            {y}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100">
                <label
                  htmlFor="eval-token"
                  className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5"
                >
                  <Lock className="w-3.5 h-3.5 text-[#B45309]" />
                  <span>
                    3. Token Evaluasi{' '}
                    {tokenRequired ? (
                      <span className="text-[#B91C1C]">* (Wajib dari Guru)</span>
                    ) : (
                      <span className="text-slate-500">(Opsional / Belum Diatur Guru)</span>
                    )}
                  </span>
                </label>
                <input
                  id="eval-token"
                  type="text"
                  required={tokenRequired}
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder={
                    tokenRequired
                      ? 'Masukkan token evaluasi dari guru'
                      : 'Masukkan token jika diberikan guru'
                  }
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-slate-50 border border-[#CBD5E1] rounded-xl text-slate-900 focus:outline-none focus:border-[#0F766E] focus:bg-white"
                />
              </div>

              {/* Concise Security Indicator */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                  <Maximize2 className="w-3.5 h-3.5 text-[#0F766E]" />
                  Mode Keamanan Ketat
                </span>
                <span
                  className={`font-bold ${
                    strictMode ? 'text-[#047857]' : 'text-slate-500'
                  }`}
                >
                  {strictMode ? 'Aktif · Fullscreen & Acak' : 'Nonaktif'}
                </span>
              </div>

              <button
                type="submit"
                disabled={paketQuestions.length === 0}
                className="btn-depth w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-bold text-[#FFFFFF] bg-[#0F766E] hover:bg-[#115E59] border border-transparent rounded-xl disabled:opacity-50"
              >
                <ClipboardCheck className="w-4 h-4" />
                <span>Mulai Kerjakan Evaluasi</span>
              </button>
            </div>
          </form>
          )}
        </div>
      ) : (
        /* Cek Hasil & Nilai Saya */
        <div className="space-y-5 animate-view-enter">
          <div className="surface-card rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchResultQuery}
                onChange={(e) => setSearchResultQuery(e.target.value)}
                placeholder="Cari nama siswa, no. absen, atau NISN..."
                className="w-full pl-10 pr-4 py-2 text-sm bg-slate-50 border border-[#CBD5E1] rounded-xl focus:outline-none focus:border-[#0F766E] focus:bg-white"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                aria-label="Filter jenis tes"
                value={filterResultJenis}
                onChange={(e) => setFilterResultJenis(e.target.value)}
                className="px-3.5 py-2 text-xs sm:text-sm font-semibold bg-[#FFFFFF] border border-[#CBD5E1] rounded-xl text-[#334155] shadow-xs"
              >
                <option value="Semua">Semua Jenis Tes</option>
                {JENIS_TES_OPTIONS.map((j) => (
                  <option key={j.value} value={j.value}>
                    {j.short}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter mata pelajaran"
                value={filterResultMapel}
                onChange={(e) => setFilterResultMapel(e.target.value)}
                className="px-3.5 py-2 text-xs sm:text-sm font-semibold bg-[#FFFFFF] border border-[#CBD5E1] rounded-xl text-[#334155] shadow-xs"
              >
                <option value="Semua">Semua Mapel</option>
                {(daftarMapel.length > 0 ? daftarMapel : DEFAULT_MAPEL_LIST).map((m) => (
                  <option key={m} value={m}>
                    {getMapelLabel(m)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredHasil.length === 0 ? (
            <div className="surface-card rounded-2xl p-10 text-center">
              <Clock className="w-10 h-10 text-[#0F766E]/50 mx-auto mb-3" />
              <h2 className="text-lg font-bold text-slate-900 mb-1">Belum ada hasil evaluasi</h2>
              <p className="text-sm text-slate-600">
                Nilai ulangan siswa akan tampil otomatis di sini.
              </p>
            </div>
          ) : (
            <div className="surface-card rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-bold text-slate-600">
                      <th className="py-3.5 px-4">Waktu</th>
                      <th className="py-3.5 px-4">Absen</th>
                      <th className="py-3.5 px-4">Nama Siswa</th>
                      <th className="py-3.5 px-4">Jenis · Mapel</th>
                      <th className="py-3.5 px-4">Paket</th>
                      <th className="py-3.5 px-4 text-center whitespace-nowrap">Pindah Tab</th>
                      <th className="py-3.5 px-4 text-right">Skor</th>
                      <th className="py-3.5 px-4">
                        {filterResultMapel !== 'Semua'
                          ? `Keterangan (KKTP ${getMapelKktp(filterResultMapel)})`
                          : `Keterangan (KKTP Mapel)`}
                      </th>
                      <th className="py-3.5 px-4">Catatan / Umpan Balik Guru</th>
                      {showAnswerKey && <th className="py-3.5 px-4 text-right">Kunci Jawaban</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredHasil.map((row) => {
                      const rowKktp = getMapelKktp(row.Mapel);
                      const tuntas = Number(row.Skor) >= rowKktp;
                      const detail = parseDetailJawaban(row.Detail_Jawaban);
                      const viol = getTabViolationInfo(row.Pelanggaran_Tab);
                      const statusLower = String(row.Status_Koreksi || '').trim().toLowerCase();
                      const isGraded = statusLower.includes('sudah dikoreksi');
                      const autoItems = detail.filter((d) => d.benar !== null && d.benar !== undefined);
                      const autoCorrectCount = autoItems.filter((d) => d.benar === true).length;
                      const hasAutoItems = autoItems.length > 0;
                      const hasPendingEssay =
                        !isGraded &&
                        (statusLower.includes('menunggu') ||
                          detail.some(
                            (d) =>
                              (isNonPgTipe(d.tipe) || normalizeAtomicSoalTipe(d.tipe) === 'Uraian') &&
                              (d.benar === null || d.benar === undefined)
                          ));
                      return (
                        <tr key={row.ID_Hasil} className="hover:bg-[#F4F7F6] ui-smooth">
                          <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                            {formatWaktuIndo(row.Waktu)}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                            {row.No_Absen}
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-900">{row.Nama_Siswa}</td>
                          <td className="py-3 px-4 text-slate-700">
                            {row.Semester ? `${row.Semester} · ` : ''}
                            {row.Jenis_Tes} · {getMapelLabel(row.Mapel)}
                          </td>
                          <td className="py-3 px-4 text-slate-600">{row.Paket_Soal}</td>
                          <td className="py-3 px-4 text-center whitespace-nowrap">
                            <span
                              title={viol.detailNote}
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border tabular-nums ${viol.badgeClass}`}
                            >
                              {viol.isWarning && <ShieldAlert className="w-3 h-3 shrink-0" />}
                              <span>{viol.label}</span>
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-slate-900">
                            <div>
                              {hasPendingEssay
                                ? hasAutoItems
                                  ? `${row.Skor} (Sementara)`
                                  : '-'
                                : row.Skor}
                            </div>
                            {!hasPendingEssay && hasAutoItems && autoItems.length === detail.length && (
                              <div className="text-[11px] font-sans font-medium text-slate-500 tabular-nums">
                                {autoCorrectCount}/{autoItems.length} tepat
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                                hasPendingEssay
                                  ? 'text-[#B45309]'
                                  : tuntas
                                  ? 'text-[#047857]'
                                  : 'text-[#B91C1C]'
                              }`}
                            >
                              {hasPendingEssay ? (
                                <Clock className="w-3.5 h-3.5 shrink-0" />
                              ) : tuntas ? (
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>
                                {hasPendingEssay
                                  ? 'Menunggu Koreksi Guru'
                                  : tuntas
                                  ? `Tidak Remidi · Tuntas / Lulus KKTP (${rowKktp})`
                                  : `Remidi · Belum Tuntas / Perlu Remidi (KKTP ${rowKktp})`}
                              </span>
                            </span>
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-700 max-w-xs">
                            {String(row.Catatan_Guru || '').trim() !== '' ? (
                              <p className="whitespace-pre-line leading-relaxed text-slate-800">
                                {row.Catatan_Guru}
                              </p>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                            {detail.some((d) => String(d.catatanKoreksi || '').trim() !== '') && (
                              <button
                                type="button"
                                onClick={() => setCatatanModalRow(row)}
                                className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F766E] hover:underline"
                              >
                                Catatan per butir (
                                {detail.filter((d) => String(d.catatanKoreksi || '').trim() !== '').length})
                              </button>
                            )}
                          </td>
                          {showAnswerKey && (
                            <td className="py-3 px-4 text-right">
                              {detail.length > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => setReviewRow(row)}
                                  className="btn-depth inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#0F172A] bg-[#FFFFFF] border border-[#CBD5E1] hover:bg-[#F8FAFC] rounded-xl"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>Lihat Kunci</span>
                                </button>
                              ) : (
                                <span className="text-xs text-slate-400">-</span>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Answer Key Review Modal */}
          {showAnswerKey && reviewRow && (
            <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
              <div className="animate-modal-enter bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-3xl w-full max-h-[85vh] flex flex-col overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-bold text-[#0F766E] uppercase">
                      Kunci Jawaban · {reviewRow.Jenis_Tes} · {getMapelLabel(reviewRow.Mapel)}
                    </p>
                    <h3 className="text-lg font-bold text-slate-900">
                      {reviewRow.Nama_Siswa} (Absen {reviewRow.No_Absen}) · Skor {reviewRow.Skor}
                    </h3>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleDownloadHasilSiswa(reviewRow)}
                      className="btn-depth inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#0F766E] bg-[#ECFDF5] border border-[#A7F3D0] hover:bg-[#D1FAE5] rounded-xl"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Unduh Hasil Saya</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setReviewRow(null)}
                      aria-label="Tutup kunci jawaban"
                      className="p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                </div>

                <div className="p-6 overflow-y-auto space-y-3">
                  {reviewRow.Catatan_Guru && (
                    <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-3.5 text-xs text-[#047857]">
                      <span className="font-bold">Catatan Guru:</span> {reviewRow.Catatan_Guru}
                    </div>
                  )}
                  {(() => {
                    const notedItems = parseDetailJawaban(reviewRow.Detail_Jawaban)
                      .map((item, idx) => ({
                        item,
                        no: idx + 1,
                        note: String(item.catatanKoreksi || '').trim(),
                      }))
                      .filter((entry) => entry.note !== '');
                    if (notedItems.length === 0) return null;
                    return (
                      <div className="rounded-xl border border-[#A7F3D0] bg-[#F0FDFA] p-3.5 space-y-2">
                        <p className="text-xs font-bold text-[#0F766E]">
                          Rincian Butir dengan Catatan Guru ({notedItems.length})
                        </p>
                        <div className="space-y-1.5">
                          {notedItems.map(({ item, no, note }) => (
                            <div
                              key={`noted-${item.idSoal}-${no}`}
                              className="text-xs text-slate-700 bg-white/90 border border-[#CCFBF1] rounded-lg px-3 py-2"
                            >
                              <p className="font-semibold text-slate-900">
                                Soal {no} · {item.tipe}
                              </p>
                              <p className="text-[#047857] mt-0.5 whitespace-pre-line">{note}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}
                  {parseDetailJawaban(reviewRow.Detail_Jawaban).map((item, idx) => {
                    const isSinglePg = normalizeAtomicSoalTipe(item.tipe) === 'PG';
                    const isItemGraded =
                      String(reviewRow.Status_Koreksi || '').toLowerCase().includes('sudah dikoreksi') ||
                      (item.benar !== null && item.benar !== undefined);
                    const ansOptText = isSinglePg
                      ? getOptionText(item.idSoal, item.jawabanSiswa, reviewRow.Mapel, reviewRow.Semester)
                      : '';
                    const keyOptText = isSinglePg
                      ? getOptionText(item.idSoal, item.kunciJawaban, reviewRow.Mapel, reviewRow.Semester)
                      : '';
                    const bobotVal = Number(item.bobot || 1);
                    const skorVal = Number(item.skorItem ?? (item.benar ? bobotVal : 0));
                    return (
                      <div
                        key={`${item.idSoal}-${idx}`}
                        className={`rounded-xl border p-4 space-y-2 ${
                          !isItemGraded
                            ? 'bg-[#FFFBEB] border-[#FDE68A]'
                            : item.benar
                            ? 'bg-[#ECFDF5] border-[#A7F3D0]'
                            : skorVal > 0
                            ? 'bg-[#F8FAFC] border-[#CBD5E1]'
                            : 'bg-[#FEF2F2] border-[#FECACA]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-700">
                            Soal {idx + 1} · {item.tipe}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                              !isItemGraded
                                ? 'bg-[#FFFBEB] text-[#B45309]'
                                : item.benar
                                ? 'bg-[#ECFDF5] text-[#047857]'
                                : skorVal > 0
                                ? 'bg-[#F1F5F9] text-[#0F172A]'
                                : 'bg-[#FEF2F2] text-[#B91C1C]'
                            }`}
                          >
                            {!isItemGraded
                              ? 'Menunggu Koreksi Guru'
                              : `Skor ${skorVal}/${bobotVal}`}
                          </span>
                        </div>
                        <p className="text-sm font-medium text-slate-900 whitespace-pre-line">
                          {item.pertanyaan}
                        </p>
                        <div className="pt-1.5 border-t border-slate-200/70 space-y-1 text-xs">
                          <p className="text-slate-700">
                            <span className="font-semibold">Jawaban Siswa:</span>{' '}
                            <span className="font-mono font-bold">
                              {formatReadableStudentAnswer(item.tipe, item.jawabanSiswa)}
                            </span>
                            {ansOptText ? ` (${ansOptText})` : ''}
                          </p>
                          <p className="text-[#0F766E]">
                            <span className="font-semibold">Kunci Jawaban:</span>{' '}
                            <span className="font-mono font-bold">
                              {item.kunciJawaban || 'Belum dicantumkan'}
                            </span>
                            {keyOptText ? ` (${keyOptText})` : ''}
                          </p>
                          {String(item.catatanKoreksi || '').trim() !== '' && (
                            <p className="pt-1 text-[#047857]">
                              <span className="font-semibold">Catatan Guru:</span>{' '}
                              {String(item.catatanKoreksi).trim()}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Student Item Notes Modal (no answer key exposed) */}
          {catatanModalRow && (() => {
            const modalDetails = parseDetailJawaban(catatanModalRow.Detail_Jawaban);
            const notedItems = modalDetails
              .map((item, idx) => ({
                item,
                no: idx + 1,
                note: String(item.catatanKoreksi || '').trim(),
              }))
              .filter((entry) => entry.note !== '');
            const modalKktp = getMapelKktp(catatanModalRow.Mapel);
            const modalViol = getTabViolationInfo(catatanModalRow.Pelanggaran_Tab);
            const modalStatusLower = String(catatanModalRow.Status_Koreksi || '').trim().toLowerCase();
            const modalPending =
              !modalStatusLower.includes('sudah dikoreksi') &&
              (modalStatusLower.includes('menunggu') ||
                modalDetails.some(
                  (d) =>
                    (isNonPgTipe(d.tipe) || normalizeAtomicSoalTipe(d.tipe) === 'Uraian') &&
                    (d.benar === null || d.benar === undefined)
                ));
            const modalTuntas = Number(catatanModalRow.Skor) >= modalKktp;
            return (
              <div
                className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
                onClick={() => setCatatanModalRow(null)}
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="animate-modal-enter bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden"
                >
                  <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-xs font-bold text-[#0F766E] uppercase">
                        Catatan Hasil Evaluasi · {catatanModalRow.Jenis_Tes} ·{' '}
                        {getMapelLabel(catatanModalRow.Mapel)}
                      </p>
                      <h3 className="text-lg font-bold text-slate-900">
                        {catatanModalRow.Nama_Siswa} (Absen {catatanModalRow.No_Absen}) · Skor{' '}
                        {modalPending ? `${catatanModalRow.Skor} (Sementara)` : catatanModalRow.Skor}
                      </h3>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleDownloadHasilSiswa(catatanModalRow)}
                        className="btn-depth inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#0F766E] bg-[#ECFDF5] border border-[#A7F3D0] hover:bg-[#D1FAE5] rounded-xl"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Unduh Hasil Saya</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setCatatanModalRow(null)}
                        aria-label="Tutup catatan hasil"
                        className="p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>
                  </div>

                  <div className="p-6 overflow-y-auto space-y-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="px-2.5 py-1 rounded-full font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                        KKTP: {modalKktp}
                      </span>
                      <span
                        className={`px-2.5 py-1 rounded-full font-semibold border ${
                          modalPending
                            ? 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                            : modalTuntas
                            ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                            : 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
                        }`}
                      >
                        {modalPending
                          ? 'Menunggu Koreksi Guru'
                          : modalTuntas
                          ? 'Tuntas / Lulus KKTP'
                          : 'Perlu Remidi'}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-bold border tabular-nums ${modalViol.badgeClass}`}
                      >
                        {modalViol.isWarning && <ShieldAlert className="w-3 h-3 shrink-0" />}
                        <span>Pindah Tab: {modalViol.label}</span>
                      </span>
                    </div>

                    {String(catatanModalRow.Catatan_Guru || '').trim() !== '' && (
                      <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-3.5 text-xs text-[#047857]">
                        <span className="font-bold">Catatan Umum Guru:</span>{' '}
                        {catatanModalRow.Catatan_Guru}
                      </div>
                    )}

                    {notedItems.length > 0 && (
                      <div className="space-y-2.5">
                        <p className="text-xs font-bold text-[#0F766E]">
                          Rincian Butir dengan Catatan Guru ({notedItems.length})
                        </p>
                        {notedItems.map(({ item, no, note }) => (
                          <div
                            key={`modal-note-${item.idSoal}-${no}`}
                            className="rounded-xl border border-[#A7F3D0] bg-[#F0FDFA] p-4 space-y-1.5 text-xs"
                          >
                            <p className="font-bold text-slate-800">
                              Soal {no} · {item.tipe}
                            </p>
                            <p className="text-sm font-medium text-slate-900 whitespace-pre-line">
                              {item.pertanyaan}
                            </p>
                            <p className="text-slate-700">
                              <span className="font-semibold">Jawaban Siswa:</span>{' '}
                              {formatReadableStudentAnswer(item.tipe, item.jawabanSiswa)}
                            </p>
                            <p className="pt-1 border-t border-[#CCFBF1] text-[#047857] whitespace-pre-line">
                              <span className="font-semibold">Catatan Guru:</span> {note}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
};
