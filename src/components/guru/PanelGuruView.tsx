import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Award,
  BookOpen,
  ClipboardCheck,
  Download,
  FileCode2,
  FileQuestion,
  FolderOpen,
  KeyRound,
  Lock,
  Save,
  Settings,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { DEFAULT_MAPEL_LIST, GURU_MAPEL_ALLOWED_CODES } from '../../constants';
import {
  buildRaportRowsFromEvaluasi,
  filterRaportRowsByDeleted,
  gasPost,
  normalizeJenisTes,
  normalizeMapelCode,
  normalizeSemester,
  setActiveGuruPin,
  verifyGuruPin,
  writeLocalEvalFlags,
  writeLocalPengaturan,
} from '../../services/gasApi';
import {
  AdministrasiDocItem,
  GasingSoalItem,
  GuruSession,
  HasilGasingItem,
  LogEvaluasiItem,
  MateriItem,
  PengaturanData,
  PortalData,
  RaportRow,
  SoalItem,
} from '../../types';
import { GuruAdminDriveTab } from './GuruAdminDriveTab';
import { BulkDeleteCategoryId, GuruBulkDeleteModal } from './GuruBulkDeleteModal';
import { exportToJson } from './GuruExportHelpers';
import { GuruGasingTab } from './GuruGasingTab';
import { GuruMateriSoalTab } from './GuruMateriSoalTab';
import { GuruRekapRaportTab } from './GuruRekapRaportTab';
import { KodeGsModal } from './KodeGsModal';
import { TokenEvaluasiCard } from './TokenEvaluasiCard';

export type GuruArea = 'hub' | 'administrasi' | 'akademik' | 'pengaturan';
export type AkademikSubTab = 'materi' | 'soal' | 'rekap' | 'gasing' | 'raport';

interface PanelGuruViewProps {
  data: PortalData;
  isUnlocked: boolean;
  guruSession: GuruSession | null;
  guruArea: GuruArea;
  onGuruAreaChange: (area: GuruArea) => void;
  onUnlockChange: (unlocked: boolean) => void;
  onGuruSessionChange: (session: GuruSession | null) => void;
  onPengaturanChange?: (patch: Partial<PengaturanData>) => void;
  onMateriChange?: (updater: MateriItem[] | ((prev: MateriItem[]) => MateriItem[])) => void;
  onSoalChange?: (updater: SoalItem[] | ((prev: SoalItem[]) => SoalItem[])) => void;
  onAdministrasiChange?: (
    updater: AdministrasiDocItem[] | ((prev: AdministrasiDocItem[]) => AdministrasiDocItem[])
  ) => void;
  onGasingSoalChange?: (
    updater: GasingSoalItem[] | ((prev: GasingSoalItem[]) => GasingSoalItem[])
  ) => void;
  onLogEvaluasiChange?: (
    updater: LogEvaluasiItem[] | ((prev: LogEvaluasiItem[]) => LogEvaluasiItem[])
  ) => void;
  onHasilGasingChange?: (
    updater: HasilGasingItem[] | ((prev: HasilGasingItem[]) => HasilGasingItem[])
  ) => void;
  onRaportSem1Change?: (updater: RaportRow[] | ((prev: RaportRow[]) => RaportRow[])) => void;
  onRaportSem2Change?: (updater: RaportRow[] | ((prev: RaportRow[]) => RaportRow[])) => void;
  onRefreshData: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', title: string, description?: string) => void;
}

export const PanelGuruView: React.FC<PanelGuruViewProps> = ({
  data,
  isUnlocked,
  guruSession,
  guruArea,
  onGuruAreaChange,
  onUnlockChange,
  onGuruSessionChange,
  onPengaturanChange,
  onMateriChange,
  onSoalChange,
  onAdministrasiChange,
  onGasingSoalChange,
  onLogEvaluasiChange,
  onHasilGasingChange,
  onRaportSem1Change,
  onRaportSem2Change,
  onRefreshData,
  onNotify,
}) => {
  const [pinInput, setPinInput] = useState('');
  const [verifyingPin, setVerifyingPin] = useState(false);
  const [akademikTab, setAkademikTab] = useState<AkademikSubTab>('rekap');
  const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
  const [showKodeGsModal, setShowKodeGsModal] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingPin, setSavingPin] = useState(false);
  const [savingEvalFlags, setSavingEvalFlags] = useState(false);
  const sectionContentRef = useRef<HTMLDivElement>(null);

  const isGuruMapel = guruSession?.role === 'GURU_MAPEL';
  const allowedMapelList = useMemo(() => {
    if (isGuruMapel) {
      const fromSession = (guruSession?.allowedMapel || [])
        .map((m) => normalizeMapelCode(m))
        .filter((m) => m && m.toUpperCase() !== 'ALL');
      return Array.from(
        new Set(fromSession.length > 0 ? fromSession : GURU_MAPEL_ALLOWED_CODES)
      );
    }
    const base = data.daftarMapel && data.daftarMapel.length > 0 ? data.daftarMapel : DEFAULT_MAPEL_LIST;
    return Array.from(new Set([...base.map((m) => normalizeMapelCode(m)), 'Agama', 'Bahasa_Bali']));
  }, [isGuruMapel, guruSession?.allowedMapel, data.daftarMapel]);

  const allowedMapelSet = useMemo(
    () => new Set(allowedMapelList.map((m) => normalizeMapelCode(m).toLowerCase())),
    [allowedMapelList]
  );

  // Settings form state
  const [kktp, setKktp] = useState<number>(Number(data.pengaturan.KKTP || 75));
  const [keamananKetat, setKeamananKetat] = useState<boolean>(
    Boolean(data.pengaturan.KEAMANAN_KETAT ?? true)
  );
  const [tampilkanKunci, setTampilkanKunci] = useState<boolean>(
    Boolean(data.pengaturan.TAMPILKAN_KUNCI ?? false)
  );
  const [namaKepsek, setNamaKepsek] = useState<string>(String(data.pengaturan.NAMA_KEPSEK || ''));
  const [nipKepsek, setNipKepsek] = useState<string>(String(data.pengaturan.NIP_KEPSEK || ''));
  const [namaGuru, setNamaGuru] = useState<string>(String(data.pengaturan.NAMA_GURU || ''));
  const [nipGuru, setNipGuru] = useState<string>(String(data.pengaturan.NIP_GURU || ''));
  const [newPinKelas, setNewPinKelas] = useState<string>('');
  const [newPinMapel, setNewPinMapel] = useState<string>('');

  useEffect(() => {
    setKktp(Number(data.pengaturan.KKTP || 75));
    setKeamananKetat(Boolean(data.pengaturan.KEAMANAN_KETAT ?? true));
    setTampilkanKunci(Boolean(data.pengaturan.TAMPILKAN_KUNCI ?? false));
    setNamaKepsek(String(data.pengaturan.NAMA_KEPSEK || ''));
    setNipKepsek(String(data.pengaturan.NIP_KEPSEK || ''));
    setNamaGuru(String(data.pengaturan.NAMA_GURU || ''));
    setNipGuru(String(data.pengaturan.NIP_GURU || ''));
  }, [data.pengaturan]);

  // Enforce GURU_MAPEL navigation boundaries
  useEffect(() => {
    if (!isGuruMapel) return;
    if (guruArea === 'pengaturan') {
      onGuruAreaChange('hub');
    }
    if (akademikTab === 'gasing') {
      setAkademikTab('rekap');
    }
  }, [isGuruMapel, guruArea, akademikTab, onGuruAreaChange]);

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pinInput.trim();
    if (!cleaned) {
      onNotify('warning', 'PIN wajib diisi', 'Masukkan PIN akses terlebih dahulu.');
      return;
    }

    setVerifyingPin(true);
    try {
      const session = await verifyGuruPin(cleaned);
      setActiveGuruPin(session.pin);
      onGuruSessionChange(session);
      onUnlockChange(true);
      onGuruAreaChange('hub');
      setAkademikTab('rekap');
      setPinInput('');
      setKktp(Number(data.pengaturan.KKTP || 75));
      setKeamananKetat(Boolean(data.pengaturan.KEAMANAN_KETAT ?? true));
      setTampilkanKunci(Boolean(data.pengaturan.TAMPILKAN_KUNCI ?? false));
      setNamaKepsek(String(data.pengaturan.NAMA_KEPSEK || ''));
      setNipKepsek(String(data.pengaturan.NIP_KEPSEK || ''));
      setNamaGuru(String(data.pengaturan.NAMA_GURU || ''));
      setNipGuru(String(data.pengaturan.NIP_GURU || ''));
      onNotify(
        'success',
        session.role === 'GURU_MAPEL'
          ? 'Mode Guru Agama & Bahasa Bali aktif'
          : 'Akses Panel Guru dibuka',
        session.role === 'GURU_MAPEL'
          ? 'Akses difokuskan pada mata pelajaran Agama & Bahasa Bali.'
          : 'Silakan pilih Administrasi Guru atau Akademik & Evaluasi.'
      );
    } catch (err) {
      setActiveGuruPin('');
      onGuruSessionChange(null);
      onNotify(
        'error',
        'PIN tidak sesuai',
        err instanceof Error ? err.message : 'Periksa kembali PIN yang Anda masukkan.'
      );
    } finally {
      setVerifyingPin(false);
    }
  };

  const persistPengaturan = async (overrides: {
    strict?: boolean;
    kunci?: boolean;
    kktpVal?: number;
    pinVal?: string;
  }) => {
    const nextStrict = overrides.strict ?? keamananKetat;
    const nextKunci = overrides.kunci ?? tampilkanKunci;
    const nextKktp = overrides.kktpVal ?? Number(kktp || 75);

    writeLocalEvalFlags({ keamananKetat: nextStrict, tampilkanKunci: nextKunci });

    const pengPayload: Record<string, unknown> = {
      ...(overrides.pinVal ? { PIN_GURU: overrides.pinVal } : {}),
      KKTP: nextKktp,
      TOKEN_GLOBAL: String(data.pengaturan.TOKEN_GLOBAL || ''),
      TOKEN_UH: String(data.pengaturan.TOKEN_UH || ''),
      TOKEN_STS: String(data.pengaturan.TOKEN_STS || ''),
      TOKEN_SAS: String(data.pengaturan.TOKEN_SAS || ''),
      TOKEN_SAT: String(data.pengaturan.TOKEN_SAT || ''),
      NAMA_KEPSEK: namaKepsek.trim(),
      NIP_KEPSEK: nipKepsek.trim(),
      NAMA_GURU: namaGuru.trim(),
      NIP_GURU: nipGuru.trim(),
      KEAMANAN_KETAT: nextStrict,
      STRICT_MODE: nextStrict,
      TAMPILKAN_KUNCI: nextKunci,
      KUNCI_JAWABAN_AKTIF: nextKunci,
    };

    await gasPost('savePengaturan', {
      pengaturan: pengPayload,
      ...pengPayload,
    });
  };

  const handleToggleStrict = async () => {
    const nextVal = !keamananKetat;
    setKeamananKetat(nextVal);
    setSavingEvalFlags(true);
    try {
      await persistPengaturan({ strict: nextVal });
      await onRefreshData();
      onNotify(
        'success',
        nextVal ? 'Mode Keamanan Ketat diaktifkan' : 'Mode Keamanan Ketat dinonaktifkan',
        nextVal ? 'Layar penuh, acak soal & batas pindah tab aktif.' : 'Pengawasan ketat dimatikan.'
      );
    } catch (err) {
      setKeamananKetat(!nextVal);
      onNotify('error', 'Gagal memperbarui keamanan', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingEvalFlags(false);
    }
  };

  const handleToggleKunci = async () => {
    const nextVal = !tampilkanKunci;
    setTampilkanKunci(nextVal);
    setSavingEvalFlags(true);
    try {
      await persistPengaturan({ kunci: nextVal });
      await onRefreshData();
      onNotify(
        'success',
        nextVal ? 'Kunci jawaban dimunculkan' : 'Kunci jawaban disembunyikan',
        nextVal
          ? 'Siswa dapat melihat kunci jawaban setelah selesai evaluasi.'
          : 'Kunci jawaban disembunyikan dari tampilan hasil siswa.'
      );
    } catch (err) {
      setTampilkanKunci(!nextVal);
      onNotify('error', 'Gagal memperbarui kunci jawaban', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingEvalFlags(false);
    }
  };

  const handleSaveKktp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEvalFlags(true);
    try {
      await persistPengaturan({ kktpVal: Number(kktp || 75) });
      await onRefreshData();
      onNotify('success', 'Pengaturan evaluasi disimpan', `KKTP Kelas 5 disetel ke ${Number(kktp || 75)}.`);
    } catch (err) {
      onNotify('error', 'Gagal menyimpan KKTP', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingEvalFlags(false);
    }
  };

  const handleSavePinOnly = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const pinKelasBaru = newPinKelas.trim();
    const pinMapelBaru = newPinMapel.trim();

    if (!pinKelasBaru && !pinMapelBaru) {
      onNotify(
        'warning',
        'Isi minimal satu PIN',
        'Masukkan PIN Guru Kelas baru dan/atau PIN Guru Agama & Bahasa Bali baru.'
      );
      return;
    }
    if (pinKelasBaru && pinKelasBaru.length < 4) {
      onNotify('warning', 'PIN Guru Kelas terlalu pendek', 'PIN baru wajib minimal 4 digit/karakter.');
      return;
    }
    if (pinMapelBaru && pinMapelBaru.length < 4) {
      onNotify(
        'warning',
        'PIN Guru Agama & Bahasa Bali terlalu pendek',
        'PIN baru wajib minimal 4 digit/karakter.'
      );
      return;
    }

    setSavingPin(true);
    try {
      await gasPost('updateGuruPins', {
        ...(pinKelasBaru
          ? {
              pinGuruKelas: pinKelasBaru,
              pinKelas: pinKelasBaru,
              PIN_GURU: pinKelasBaru,
            }
          : {}),
        ...(pinMapelBaru
          ? {
              pinGuruMapel: pinMapelBaru,
              pinMapel: pinMapelBaru,
              PIN_GURU_MAPEL: pinMapelBaru,
            }
          : {}),
      });

      if (pinKelasBaru && guruSession) {
        const updatedSession: GuruSession = { ...guruSession, pin: pinKelasBaru };
        setActiveGuruPin(pinKelasBaru);
        onGuruSessionChange(updatedSession);
      }

      setNewPinKelas('');
      setNewPinMapel('');

      const updatedLabels: string[] = [];
      if (pinKelasBaru) updatedLabels.push('PIN Guru Kelas');
      if (pinMapelBaru) updatedLabels.push('PIN Guru Agama & Bahasa Bali');
      onNotify(
        'success',
        'PIN berhasil diperbarui',
        `${updatedLabels.join(' dan ')} langsung aktif.`
      );
      await onRefreshData();
    } catch (err) {
      onNotify('error', 'Gagal menyimpan PIN baru', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingPin(false);
    }
  };

  const handleSavePengesahan = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const identityPatch = {
        NAMA_KEPSEK: namaKepsek.trim(),
        NIP_KEPSEK: nipKepsek.trim(),
        NAMA_GURU: namaGuru.trim(),
        NIP_GURU: nipGuru.trim(),
      };

      await gasPost('savePengaturan', {
        pengaturan: identityPatch,
        ...identityPatch,
      });

      writeLocalPengaturan(identityPatch);
      onPengaturanChange?.(identityPatch);
      onNotify(
        'success',
        'Pengaturan pengesahan disimpan',
        'Identitas Kepala Sekolah dan Wali Kelas 5 berhasil diperbarui.'
      );
      await onRefreshData();
    } catch (err) {
      onNotify(
        'error',
        'Gagal menyimpan pengaturan pengesahan',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSelectAkademikCard = (tab: AkademikSubTab) => {
    const alreadyOnTab = akademikTab === tab;
    setAkademikTab(tab);
    if (tab === 'raport' && alreadyOnTab) {
      void onRefreshData();
    }
    window.setTimeout(() => {
      sectionContentRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  };

  // PIN Lock Screen
  if (!isUnlocked) {
    return (
      <div className="max-w-md mx-auto px-4 py-16">
        <motion.form
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
          onSubmit={handleVerifyPin}
          className="surface-card rounded-2xl p-7 sm:p-8 shadow-[0_18px_40px_-10px_rgba(49,46,129,0.22)] border-indigo-200/80 space-y-5"
        >
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#312E81] to-[#4C1D95] text-white flex items-center justify-center shadow-md">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-bold tracking-wider uppercase text-indigo-700 mb-1">
              Akses Terproteksi
            </p>
            <h1 className="font-display-bebas text-2xl sm:text-3xl text-slate-900 leading-tight">
              Verifikasi PIN Guru
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 mt-1.5">
              Masukkan PIN untuk membuka Administrasi &amp; Akademik.
            </p>
          </div>

          <div>
            <label htmlFor="guru-pin" className="block text-xs font-semibold text-slate-700 mb-1.5">
              PIN Akses Guru
            </label>
            <input
              id="guru-pin"
              type="password"
              inputMode="numeric"
              required
              autoFocus
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Masukkan PIN"
              className="w-full px-4 py-3 text-base font-mono tracking-widest bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-700 focus:bg-white"
            />
          </div>

          <button
            type="submit"
            disabled={verifyingPin}
            className="btn-depth w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-bold text-white bg-gradient-to-r from-[#312E81] to-[#4C1D95] hover:from-[#262469] hover:to-[#3E167A] border border-indigo-700 rounded-xl disabled:opacity-60"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{verifyingPin ? 'Memverifikasi PIN...' : 'Buka Panel Guru'}</span>
          </button>
        </motion.form>
      </div>
    );
  }

  const scopedMateri = isGuruMapel
    ? data.materi.filter((m) => allowedMapelSet.has(normalizeMapelCode(m.Mapel).toLowerCase()))
    : data.materi;
  const scopedSoal = isGuruMapel
    ? data.soal.filter((s) => allowedMapelSet.has(normalizeMapelCode(s.Mapel).toLowerCase()))
    : data.soal;
  const scopedLogEvaluasi = isGuruMapel
    ? data.logEvaluasi.filter((ev) => allowedMapelSet.has(normalizeMapelCode(ev.Mapel).toLowerCase()))
    : data.logEvaluasi;

  const scopedRaportSem1 = isGuruMapel
    ? filterRaportRowsByDeleted(
        'raportSem1',
        buildRaportRowsFromEvaluasi(scopedLogEvaluasi, 'Semester 1', allowedMapelList)
      )
    : data.raportSem1;
  const scopedRaportSem2 = isGuruMapel
    ? filterRaportRowsByDeleted(
        'raportSem2',
        buildRaportRowsFromEvaluasi(scopedLogEvaluasi, 'Semester 2', allowedMapelList)
      )
    : data.raportSem2;

  const scopedData: PortalData = isGuruMapel
    ? {
        ...data,
        daftarMapel: allowedMapelList,
        materi: scopedMateri,
        soal: scopedSoal,
        logEvaluasi: scopedLogEvaluasi,
        raportSem1: scopedRaportSem1,
        raportSem2: scopedRaportSem2,
      }
    : {
        ...data,
        daftarMapel: allowedMapelList,
      };

  const gasingSudahDikoreksi = data.hasilGasing.filter(
    (item) => String(item.Nilai_Guru ?? '').trim() !== ''
  ).length;
  const gasingBelumDikoreksi = data.hasilGasing.length - gasingSudahDikoreksi;

  const materiMapelSet = new Set<string>();
  const materiSemSet = new Set<'1' | '2'>();
  scopedMateri.forEach((m) => {
    materiMapelSet.add(normalizeMapelCode(m.Mapel));
    const sem = normalizeSemester(m.Semester);
    if (sem === 'Semester 1') materiSemSet.add('1');
    else if (sem === 'Semester 2') materiSemSet.add('2');
  });
  const materiSemList = ['1', '2'].filter((s) => materiSemSet.has(s as '1' | '2'));
  const materiExtraLine =
    scopedMateri.length === 0
      ? 'Belum ada materi'
      : `${materiMapelSet.size} mapel${
          materiSemList.length > 0 ? ` · Sem ${materiSemList.join('/')}` : ''
        }`;

  const jenisOrderRank: Record<string, number> = { UH: 1, STS: 2, SAS: 3, SAT: 4 };
  const soalMapelSet = new Set<string>();
  const soalJenisSet = new Set<string>();
  scopedSoal.forEach((s) => {
    soalMapelSet.add(normalizeMapelCode(s.Mapel));
    const jt = normalizeJenisTes(s.Jenis_Tes).toUpperCase();
    if (jt === 'UH' || jt === 'STS' || jt === 'SAS' || jt === 'SAT') {
      soalJenisSet.add(jt);
    }
  });
  const soalJenisList = Array.from(soalJenisSet).sort(
    (a, b) => (jenisOrderRank[a] || 99) - (jenisOrderRank[b] || 99)
  );
  const soalExtraLine =
    scopedSoal.length === 0
      ? 'Belum ada soal'
      : `${soalMapelSet.size} mapel${
          soalJenisList.length > 0 ? ` · ${soalJenisList.join('/')}` : ''
        }`;

  // Distinctly Colored Interactive Section Cards inside Akademik & Evaluasi
  const allAkademikCards: Array<{
    id: AkademikSubTab;
    label: string;
    subtitle: string;
    extraLine?: string;
    extraLineIdleClass?: string;
    extraLineActiveClass?: string;
    value: number | string;
    icon?: React.ElementType;
    useGasingLogo?: boolean;
    idleStyle: string;
    activeStyle: string;
    iconWrapStyle: string;
  }> = [
    {
      id: 'materi',
      label: 'Materi Ajar',
      subtitle: isGuruMapel ? 'Agama & Bahasa Bali' : 'Materi & video ajar',
      extraLine: materiExtraLine,
      extraLineIdleClass: isGuruMapel ? 'text-[#7C2D12]' : 'text-[#1D4ED8]',
      extraLineActiveClass: isGuruMapel ? 'text-[#9A3412]' : 'text-blue-50',
      value: scopedMateri.length,
      icon: BookOpen,
      idleStyle: isGuruMapel
        ? 'bg-[#FEF3C7] border-[#F59E0B] text-[#1C1917] shadow-[0_10px_22px_-8px_rgba(194,65,12,0.18)] hover:bg-[#FDE68A]/70 hover:border-[#EA580C]'
        : 'bg-[#EFF6FF] border-[#93C5FD] text-[#0F172A] shadow-[0_10px_24px_-6px_rgba(37,99,235,0.20)] hover:bg-[#DBEAFE]/80 hover:border-[#60A5FA] hover:shadow-[0_16px_30px_-6px_rgba(37,99,235,0.32)]',
      activeStyle: isGuruMapel
        ? 'bg-[#FDE68A] border-[#C2410C] text-[#1C1917] shadow-[0_14px_26px_-8px_rgba(194,65,12,0.30)] ring-2 ring-[#F59E0B]'
        : 'bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] border-[#1D4ED8] text-white shadow-[0_16px_32px_-6px_rgba(37,99,235,0.46)] ring-2 ring-[#93C5FD]',
      iconWrapStyle: isGuruMapel
        ? 'bg-[#C2410C] text-white shadow-sm'
        : 'bg-[#2563EB] text-white shadow-sm',
    },
    {
      id: 'soal',
      label: 'Bank Soal & Kisi',
      subtitle: isGuruMapel ? 'Agama & Bahasa Bali' : 'Butir soal UH–SAT',
      extraLine: soalExtraLine,
      extraLineIdleClass: isGuruMapel ? 'text-[#7C2D12]' : 'text-[#6D28D9]',
      extraLineActiveClass: isGuruMapel ? 'text-[#9A3412]' : 'text-violet-50',
      value: scopedSoal.length,
      icon: FileQuestion,
      idleStyle: isGuruMapel
        ? 'bg-[#FEF3C7] border-[#F59E0B] text-[#1C1917] shadow-[0_10px_22px_-8px_rgba(194,65,12,0.18)] hover:bg-[#FDE68A]/70 hover:border-[#EA580C]'
        : 'bg-[#F5F3FF] border-[#C4B5FD] text-[#0F172A] shadow-[0_10px_24px_-6px_rgba(124,58,237,0.20)] hover:bg-[#EDE9FE]/85 hover:border-[#A78BFA] hover:shadow-[0_16px_30px_-6px_rgba(124,58,237,0.32)]',
      activeStyle: isGuruMapel
        ? 'bg-[#FDE68A] border-[#C2410C] text-[#1C1917] shadow-[0_14px_26px_-8px_rgba(194,65,12,0.30)] ring-2 ring-[#F59E0B]'
        : 'bg-gradient-to-br from-[#7C3AED] to-[#6D28D9] border-[#6D28D9] text-white shadow-[0_16px_32px_-6px_rgba(124,58,237,0.46)] ring-2 ring-[#C4B5FD]',
      iconWrapStyle: isGuruMapel
        ? 'bg-[#C2410C] text-white shadow-sm'
        : 'bg-[#7C3AED] text-white shadow-sm',
    },
    {
      id: 'rekap',
      label: 'Hasil Evaluasi & Rekap Nilai',
      subtitle: isGuruMapel ? 'Nilai Agama & Bali' : 'Uraian & matrik skor',
      value: scopedLogEvaluasi.length,
      icon: ClipboardCheck,
      idleStyle: isGuruMapel
        ? 'bg-[#FEF3C7] border-[#F59E0B] text-[#1C1917] shadow-[0_10px_22px_-8px_rgba(194,65,12,0.18)] hover:bg-[#FDE68A]/70 hover:border-[#EA580C]'
        : 'bg-[#ECFDF5] border-[#6EE7B7] text-[#0F172A] shadow-[0_10px_24px_-6px_rgba(5,150,105,0.20)] hover:bg-[#D1FAE5]/85 hover:border-[#34D399] hover:shadow-[0_16px_30px_-6px_rgba(5,150,105,0.32)]',
      activeStyle: isGuruMapel
        ? 'bg-[#FDE68A] border-[#C2410C] text-[#1C1917] shadow-[0_14px_26px_-8px_rgba(194,65,12,0.30)] ring-2 ring-[#F59E0B]'
        : 'bg-gradient-to-br from-[#059669] to-[#047857] border-[#047857] text-white shadow-[0_16px_32px_-6px_rgba(5,150,105,0.46)] ring-2 ring-[#6EE7B7]',
      iconWrapStyle: isGuruMapel
        ? 'bg-[#C2410C] text-white shadow-sm'
        : 'bg-[#059669] text-white shadow-sm',
    },
    {
      id: 'gasing',
      label: 'Matematika GASING',
      subtitle: 'Corat-coret & nilai',
      extraLine: `${gasingBelumDikoreksi} Belum · ${gasingSudahDikoreksi} Sudah dikoreksi`,
      value: data.hasilGasing.length,
      useGasingLogo: true,
      idleStyle:
        'bg-[#F0FDFA] border-[#5EEAD4] text-[#0F172A] shadow-[0_10px_24px_-6px_rgba(13,148,136,0.22)] hover:bg-[#CCFBF1]/85 hover:border-[#2DD4BF] hover:shadow-[0_16px_30px_-6px_rgba(13,148,136,0.34)]',
      activeStyle:
        'bg-gradient-to-br from-[#0D9488] to-[#0F766E] border-[#0F766E] text-white shadow-[0_16px_32px_-6px_rgba(13,148,136,0.48)] ring-2 ring-[#5EEAD4]',
      iconWrapStyle: 'bg-white border border-[#5EEAD4] shadow-sm p-1',
    },
    {
      id: 'raport',
      label: 'Rekap Raport S1 & S2',
      subtitle: isGuruMapel ? 'Kolom Agama & Bali' : 'Cetak & unduh .doc',
      value: `${scopedRaportSem1.length + scopedRaportSem2.length}`,
      icon: Award,
      idleStyle: isGuruMapel
        ? 'bg-[#FEF3C7] border-[#F59E0B] text-[#1C1917] shadow-[0_10px_22px_-8px_rgba(194,65,12,0.18)] hover:bg-[#FDE68A]/70 hover:border-[#EA580C]'
        : 'bg-[#FFF1F2] border-[#FDA4AF] text-[#0F172A] shadow-[0_10px_24px_-6px_rgba(225,29,72,0.20)] hover:bg-[#FFE4E6]/85 hover:border-[#FB7185] hover:shadow-[0_16px_30px_-6px_rgba(225,29,72,0.32)]',
      activeStyle: isGuruMapel
        ? 'bg-[#FDE68A] border-[#C2410C] text-[#1C1917] shadow-[0_14px_26px_-8px_rgba(194,65,12,0.30)] ring-2 ring-[#F59E0B]'
        : 'bg-gradient-to-br from-[#E11D48] to-[#BE123C] border-[#BE123C] text-white shadow-[0_16px_32px_-6px_rgba(225,29,72,0.46)] ring-2 ring-[#FDA4AF]',
      iconWrapStyle: isGuruMapel
        ? 'bg-[#C2410C] text-white shadow-sm'
        : 'bg-[#E11D48] text-white shadow-sm',
    },
  ];
  const akademikCards = isGuruMapel
    ? allAkademikCards.filter((card) => card.id !== 'gasing')
    : allAkademikCards;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3.5 no-print">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <p
              className={`text-xs font-bold tracking-wider uppercase ${
                isGuruMapel ? 'text-amber-800' : 'text-indigo-700'
              }`}
            >
              {isGuruMapel
                ? 'Ruang Kendali Guru Mapel · SD NEGERI 1 DAUH WARU'
                : 'Ruang Kendali Wali Kelas 5 · SD NEGERI 1 DAUH WARU'}
            </p>
            {isGuruMapel && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-orange-600 text-white border border-orange-700 shadow-xs">
                <ShieldCheck className="w-3 h-3" />
                Mode Guru Agama &amp; Bahasa Bali
              </span>
            )}
          </div>
          <h1
            className={`font-display-bebas text-2xl sm:text-3xl lg:text-[2.1rem] leading-tight ${
              isGuruMapel ? 'text-amber-950' : 'text-slate-900'
            }`}
          >
            {guruArea === 'hub'
              ? 'Panel Guru & Administrasi'
              : guruArea === 'administrasi'
              ? 'Administrasi Guru'
              : guruArea === 'pengaturan'
              ? 'Pengaturan Kelas & PIN'
              : 'Akademik, Evaluasi & Raport'}
          </h1>
        </div>

        <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
          {guruArea !== 'hub' && (
            <button
              type="button"
              onClick={() => onGuruAreaChange('hub')}
              className={`btn-depth inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold whitespace-nowrap border rounded-xl ${
                isGuruMapel
                  ? 'text-amber-950 bg-[#fffdf5] border-amber-300 hover:bg-amber-100'
                  : 'text-slate-800 bg-white border-slate-300 hover:bg-slate-50'
              }`}
            >
              <span>Menu Utama Guru</span>
            </button>
          )}
          {guruArea === 'akademik' && (
            <button
              type="button"
              onClick={() => setShowBulkDeleteModal(true)}
              className="btn-depth inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold whitespace-nowrap text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-300 rounded-xl"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Hapus Data</span>
            </button>
          )}
          {!isGuruMapel && (
            <button
              type="button"
              onClick={() => onGuruAreaChange('pengaturan')}
              className={`btn-depth inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold whitespace-nowrap rounded-xl border ${
                guruArea === 'pengaturan'
                  ? 'bg-indigo-700 text-white border-indigo-600'
                  : 'text-slate-800 bg-white border-slate-300 hover:bg-slate-50'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Pengaturan &amp; Ubah PIN</span>
            </button>
          )}
          {!isGuruMapel && (
            <button
              type="button"
              onClick={() => setShowKodeGsModal(true)}
              className="btn-depth inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold whitespace-nowrap text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-xl"
              title="Lihat, salin, atau unduh script backend Kode.gs"
            >
              <FileCode2 className="w-3.5 h-3.5" />
              <span>Kode.gs</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setActiveGuruPin('');
              onGuruSessionChange(null);
              onUnlockChange(false);
              onGuruAreaChange('hub');
              onNotify('info', 'Panel Guru dikunci', 'PIN diperlukan untuk membuka kembali panel ini.');
            }}
            className={`btn-depth inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold whitespace-nowrap border rounded-xl ${
              isGuruMapel
                ? 'text-amber-50 bg-amber-950 hover:bg-amber-900 border-amber-900'
                : 'text-white bg-slate-900 hover:bg-slate-800 border-slate-800'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Kunci Akses</span>
          </button>
        </div>
      </div>

      <AnimatePresence mode="wait">
        {/* 2-Card Hub right after PIN login */}
        {guruArea === 'hub' && (
          <motion.div
            key="guru-hub"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="grid grid-cols-1 md:grid-cols-2 gap-6 py-2"
          >
            {/* Card 1: Administrasi Guru */}
            <motion.button
              type="button"
              whileHover={{ y: -4, scale: 1.01 }}
              whileTap={{ scale: 0.98 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              onClick={() => onGuruAreaChange('administrasi')}
              className={`group text-left rounded-2xl bg-gradient-to-br border text-white p-7 sm:p-8 transition-shadow flex flex-col justify-between min-h-[210px] ${
                isGuruMapel
                  ? 'from-[#EA580C] to-[#C2410C] border-orange-300/70 shadow-[0_18px_38px_-8px_rgba(194,65,12,0.44)] hover:shadow-[0_24px_46px_-8px_rgba(194,65,12,0.54)]'
                  : 'from-[#1D4ED8] via-[#2563EB] to-[#3730A3] border-blue-400/50 shadow-[0_18px_38px_-8px_rgba(37,99,235,0.44)] hover:shadow-[0_24px_46px_-8px_rgba(37,99,235,0.54)]'
              }`}
            >
              <div>
                <div className="mb-5">
                  <div className="w-13 h-13 rounded-2xl bg-white/18 border border-white/25 shadow-inner flex items-center justify-center">
                    <FolderOpen className="w-7 h-7 text-white" />
                  </div>
                </div>
                <h2 className="font-display-bebas text-2xl sm:text-[1.75rem] text-white tracking-wide mb-1.5 uppercase">
                  ADMINISTRASI GURU
                </h2>
                <p className={`text-xs sm:text-sm font-medium ${isGuruMapel ? 'text-orange-50' : 'text-blue-100'}`}>
                  Modul Ajar · ATP/Prota · Jurnal · Daftar Nilai · Kisi-Kisi
                </p>
              </div>
              <div className="pt-5 mt-5 border-t border-white/20 flex items-center justify-between text-sm font-bold">
                <span>Masuk Administrasi Guru</span>
                <ArrowRight className="w-5 h-5 group-hover:translate-x-1.5 ui-smooth" />
              </div>
            </motion.button>

            {/* Card 2: Akademik, Evaluasi & Raport */}
            <motion.button
              type="button"
              whileHover={{ y: -4, scale: 1.01 }}
              whileTap={{ scale: 0.98 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              onClick={() => onGuruAreaChange('akademik')}
              className={`group text-left rounded-2xl bg-gradient-to-br border text-white p-7 sm:p-8 transition-shadow flex flex-col justify-between min-h-[210px] ${
                isGuruMapel
                  ? 'from-[#D97706] to-[#92400E] border-amber-300/70 shadow-[0_18px_38px_-8px_rgba(146,64,14,0.44)] hover:shadow-[0_24px_46px_-8px_rgba(146,64,14,0.54)]'
                  : 'from-[#059669] via-[#047857] to-[#0F766E] border-emerald-400/50 shadow-[0_18px_38px_-8px_rgba(5,150,105,0.44)] hover:shadow-[0_24px_46px_-8px_rgba(5,150,105,0.54)]'
              }`}
            >
              <div>
                <div className="mb-5">
                  <div className="w-13 h-13 rounded-2xl bg-white/18 border border-white/25 shadow-inner flex items-center justify-center">
                    <ClipboardCheck className="w-7 h-7 text-white" />
                  </div>
                </div>
                <h2 className="font-display-bebas text-2xl sm:text-[1.75rem] text-white tracking-wide mb-1.5 uppercase">
                  AKADEMIK, EVALUASI &amp; RAPORT
                </h2>
                <p className={`text-xs sm:text-sm font-medium ${isGuruMapel ? 'text-amber-50' : 'text-emerald-50'}`}>
                  {isGuruMapel
                    ? 'Materi Ajar · Bank Soal · Rekap Nilai · Raport (Agama & Bahasa Bali)'
                    : 'Materi Ajar · Bank Soal · Rekap Nilai · GASING · Raport S1–S2'}
                </p>
              </div>
              <div className="pt-5 mt-5 border-t border-white/20 flex items-center justify-between text-sm font-bold">
                <span>Masuk Rekap, Materi &amp; Evaluasi</span>
                <ArrowRight className="w-5 h-5 group-hover:translate-x-1.5 ui-smooth" />
              </div>
            </motion.button>
          </motion.div>
        )}

        {/* Area 1: Administrasi Guru */}
        {guruArea === 'administrasi' && (
          <motion.div
            key="guru-admin"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          >
            <GuruAdminDriveTab
              administrasi={data.administrasi}
              daftarMapel={allowedMapelList}
              isGuruMapel={isGuruMapel}
              onAdministrasiChange={onAdministrasiChange}
              onRefreshData={onRefreshData}
              onNotify={onNotify}
            />
          </motion.div>
        )}

        {/* Area 2: Akademik, Evaluasi & Raport */}
        {guruArea === 'akademik' && (
          <motion.div
            key="guru-akademik"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-6"
          >
            {/* Top Row: Pengaturan Evaluasi & Keamanan + Token Sesi Evaluasi (khusus GURU_KELAS) */}
            {!isGuruMapel && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch no-print">
              {/* Moved Card: Pengaturan Evaluasi & Keamanan + Switch Munculkan Kunci Jawaban */}
              <form
                onSubmit={handleSaveKktp}
                className="xl:col-span-6 surface-card h-full rounded-2xl p-5 sm:p-6 border-emerald-200/90 shadow-[0_12px_30px_-8px_rgba(5,150,105,0.16)] flex flex-col justify-between gap-4"
              >
                <div className="space-y-3.5">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white shadow-sm flex items-center justify-center shrink-0">
                      <Settings className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-900 leading-tight">
                        Pengaturan Evaluasi &amp; Keamanan
                      </h2>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Atur keamanan ujian, kunci jawaban siswa, dan KKTP.
                      </p>
                    </div>
                  </div>

                  {/* Toggle 1: Mode Keamanan Ketat */}
                  <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div>
                      <p className="text-sm font-bold text-slate-900">Mode Keamanan Ketat</p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Layar penuh, acak soal &amp; opsi, batas 3x pindah tab.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={keamananKetat}
                      disabled={savingEvalFlags}
                      onClick={handleToggleStrict}
                      className={`w-12 h-7 rounded-full ui-smooth p-1 shrink-0 shadow-inner disabled:opacity-60 ${
                        keamananKetat ? 'bg-emerald-600' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-white shadow-xs ui-smooth ${
                          keamananKetat ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Toggle 2: Munculkan Kunci Jawaban */}
                  <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div>
                      <p className="text-sm font-bold text-slate-900">Munculkan Kunci Jawaban</p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Tampilkan kunci jawaban pada hasil evaluasi siswa setelah selesai ujian.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={tampilkanKunci}
                      disabled={savingEvalFlags}
                      onClick={handleToggleKunci}
                      className={`w-12 h-7 rounded-full ui-smooth p-1 shrink-0 shadow-inner disabled:opacity-60 ${
                        tampilkanKunci ? 'bg-indigo-600' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-white shadow-xs ui-smooth ${
                          tampilkanKunci ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* KKTP Row */}
                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-end justify-between gap-3">
                  <div className="flex-1 min-w-[160px]">
                    <label
                      htmlFor="eval-kktp-input"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      KKTP Kelas 5 (Default 75)
                    </label>
                    <input
                      id="eval-kktp-input"
                      type="number"
                      min={0}
                      max={100}
                      value={kktp}
                      onChange={(e) => setKktp(Number(e.target.value) || 0)}
                      className="w-full px-3.5 py-2 text-sm font-mono font-bold bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-emerald-600 focus:bg-white"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingEvalFlags}
                    className="btn-depth inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 border border-emerald-600 rounded-xl disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingEvalFlags ? 'Menyimpan...' : 'Simpan KKTP'}</span>
                  </button>
                </div>
              </form>

              {/* Token Sesi Evaluasi (UH, STS, SAS, SAT) control panel */}
              <div className="xl:col-span-6">
                <TokenEvaluasiCard
                  pengaturan={data.pengaturan}
                  keamananKetat={keamananKetat}
                  tampilkanKunci={tampilkanKunci}
                  kktp={kktp}
                  onRefreshData={onRefreshData}
                  onNotify={onNotify}
                />
              </div>
            </div>
            )}

            {/* Distinctly Colored Interactive Section Cards */}
            <div
              className={`grid grid-cols-1 sm:grid-cols-2 ${
                isGuruMapel ? 'lg:grid-cols-4' : 'lg:grid-cols-5'
              } gap-3.5 items-stretch no-print`}
            >
              {akademikCards.map((card) => {
                const isActive = akademikTab === card.id;
                const Icon = card.icon;
                return (
                  <motion.button
                    key={card.id}
                    type="button"
                    whileHover={{ y: -3 }}
                    whileTap={{ scale: 0.985 }}
                    transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                    onClick={() => handleSelectAkademikCard(card.id)}
                    className={`ui-smooth h-full min-h-[138px] text-left rounded-2xl border p-4 flex flex-col justify-between gap-3 ${
                      isActive ? card.activeStyle : card.idleStyle
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 overflow-hidden ${
                          isActive
                            ? card.useGasingLogo
                              ? 'bg-white p-1'
                              : isGuruMapel
                              ? 'bg-[#C2410C] text-white shadow-sm'
                              : 'bg-white/20 text-white'
                            : card.iconWrapStyle
                        }`}
                      >
                        {card.useGasingLogo ? (
                          <img
                            src="/assets/aistudio/Logo_Gasing_4cf24f85.jpg"
                            alt="Logo GASING"
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          Icon && <Icon className="w-5 h-5" />
                        )}
                      </div>
                      <span
                        className={`text-2xl font-bold font-mono tabular-nums ${
                          isGuruMapel ? 'text-[#1C1917]' : ''
                        }`}
                      >
                        {card.value}
                      </span>
                    </div>

                    <div>
                      <p className="text-sm font-bold leading-snug">{card.label}</p>
                      <p
                        className={`text-xs mt-0.5 ${
                          isGuruMapel
                            ? 'text-[#44403C]'
                            : isActive
                            ? 'text-white/90'
                            : 'text-[#475569]'
                        }`}
                      >
                        {card.subtitle}
                      </p>
                      {card.extraLine && (
                        <p
                          className={`text-[11px] font-bold mt-1.5 leading-tight tabular-nums truncate ${
                            isActive
                              ? card.extraLineActiveClass || 'text-teal-50'
                              : card.extraLineIdleClass || 'text-[#0D9488]'
                          }`}
                          title={card.extraLine}
                        >
                          {card.extraLine}
                        </p>
                      )}
                    </div>
                  </motion.button>
                );
              })}
            </div>

            {/* Dynamic animated section content */}
            <div ref={sectionContentRef} className="scroll-mt-24">
              <AnimatePresence mode="wait">
                <motion.div
                  key={akademikTab}
                  initial={{ opacity: 0, y: 10, scale: 0.99 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                >
                  {akademikTab === 'materi' && (
                    <GuruMateriSoalTab
                      mode="materi"
                      materi={scopedMateri}
                      soal={scopedSoal}
                      daftarMapel={allowedMapelList}
                      isGuruMapel={isGuruMapel}
                      onMateriChange={onMateriChange}
                      onSoalChange={onSoalChange}
                      onRefreshData={onRefreshData}
                      onNotify={onNotify}
                    />
                  )}

                  {akademikTab === 'soal' && (
                    <GuruMateriSoalTab
                      mode="soal"
                      materi={scopedMateri}
                      soal={scopedSoal}
                      daftarMapel={allowedMapelList}
                      isGuruMapel={isGuruMapel}
                      pengaturan={data.pengaturan}
                      onPengaturanChange={onPengaturanChange}
                      onMateriChange={onMateriChange}
                      onSoalChange={onSoalChange}
                      onRefreshData={onRefreshData}
                      onNotify={onNotify}
                    />
                  )}

                  {(akademikTab === 'rekap' || akademikTab === 'raport') && (
                    <GuruRekapRaportTab
                      logEvaluasi={scopedLogEvaluasi}
                      soal={scopedSoal}
                      siswa={data.siswa}
                      raportSem1={scopedRaportSem1}
                      raportSem2={scopedRaportSem2}
                      administrasi={data.administrasi}
                      pengaturan={data.pengaturan}
                      daftarMapel={allowedMapelList}
                      isGuruMapel={isGuruMapel}
                      onAdministrasiChange={onAdministrasiChange}
                      onLogEvaluasiChange={onLogEvaluasiChange}
                      onRefreshData={onRefreshData}
                      onNotify={onNotify}
                      initialSection={akademikTab === 'raport' ? 'raport1' : 'evaluasi'}
                    />
                  )}

                  {!isGuruMapel && akademikTab === 'gasing' && (
                    <GuruGasingTab
                      gasingSoal={data.gasingSoal}
                      hasilGasing={data.hasilGasing}
                      pengaturan={data.pengaturan}
                      onGasingSoalChange={onGasingSoalChange}
                      onHasilGasingChange={onHasilGasingChange}
                      onRefreshData={onRefreshData}
                      onNotify={onNotify}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            </div>
          </motion.div>
        )}

        {/* Area 3: Pengaturan & PIN (khusus GURU_KELAS) */}
        {!isGuruMapel && guruArea === 'pengaturan' && (
          <motion.div
            key="guru-pengaturan"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
          >
            <div className="lg:col-span-6 surface-card rounded-2xl p-6 space-y-5">
              <div className="flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-indigo-700" />
                <h2 className="text-base font-bold text-slate-900">
                  Keamanan PIN &amp; Cadangan Data
                </h2>
              </div>

              <form onSubmit={handleSavePinOnly} className="space-y-3.5">
                <div>
                  <label
                    htmlFor="pin-guru-kelas-input"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    PIN Guru Kelas (Akses Penuh)
                  </label>
                  <input
                    id="pin-guru-kelas-input"
                    type="password"
                    inputMode="numeric"
                    value={newPinKelas}
                    onChange={(e) => setNewPinKelas(e.target.value)}
                    placeholder="Kosongkan jika tidak diubah (min. 4 digit)"
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-600 focus:bg-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="pin-guru-mapel-input"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    PIN Guru Agama &amp; Bahasa Bali
                  </label>
                  <input
                    id="pin-guru-mapel-input"
                    type="password"
                    inputMode="numeric"
                    value={newPinMapel}
                    onChange={(e) => setNewPinMapel(e.target.value)}
                    placeholder="Kosongkan jika tidak diubah (min. 4 digit)"
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-600 focus:bg-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingPin}
                  className="btn-depth w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold text-white bg-indigo-700 hover:bg-indigo-800 border border-indigo-600 rounded-xl disabled:opacity-50"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>{savingPin ? 'Menyimpan PIN...' : 'Simpan PIN Baru'}</span>
                </button>
              </form>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-slate-800">Cadangan Data Lengkap</p>
                  <p className="text-xs text-slate-500">Unduh cadangan portal (.json)</p>
                </div>
                <button
                  type="button"
                  onClick={() => exportToJson(data, `backup-portal-kelas5-${Date.now()}.json`)}
                  className="btn-depth inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh Semua Data (JSON)</span>
                </button>
              </div>
            </div>

            <form
              onSubmit={handleSavePengesahan}
              className="lg:col-span-6 surface-card rounded-2xl p-6 space-y-5"
            >
              <div>
                <h2 className="text-base font-bold text-slate-900">Identitas Pengesahan Laporan</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Untuk KOP &amp; tanda tangan laporan (.doc / PDF).
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nama Kepala Sekolah
                  </label>
                  <input
                    type="text"
                    value={namaKepsek}
                    onChange={(e) => setNamaKepsek(e.target.value)}
                    placeholder="Nama lengkap beserta gelar"
                    className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    NIP Kepala Sekolah
                  </label>
                  <input
                    type="text"
                    value={nipKepsek}
                    onChange={(e) => setNipKepsek(e.target.value)}
                    placeholder="NIP Kepala Sekolah"
                    className="w-full px-3.5 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nama Wali Kelas 5
                  </label>
                  <input
                    type="text"
                    value={namaGuru}
                    onChange={(e) => setNamaGuru(e.target.value)}
                    placeholder="Nama lengkap wali kelas"
                    className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    NIP Wali Kelas 5
                  </label>
                  <input
                    type="text"
                    value={nipGuru}
                    onChange={(e) => setNipGuru(e.target.value)}
                    placeholder="NIP Wali Kelas"
                    className="w-full px-3.5 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={savingSettings}
                className="btn-depth w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-bold text-white bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-xl disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan Pengesahan'}</span>
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      <GuruBulkDeleteModal
        open={showBulkDeleteModal}
        onClose={() => setShowBulkDeleteModal(false)}
        data={scopedData}
        isGuruMapel={isGuruMapel}
        initialCategory={
          (akademikTab === 'rekap' ? 'evaluasi' : isGuruMapel && (akademikTab === 'gasing' || akademikTab === 'raport') ? 'evaluasi' : akademikTab) as BulkDeleteCategoryId
        }
        onMateriChange={onMateriChange}
        onSoalChange={onSoalChange}
        onLogEvaluasiChange={onLogEvaluasiChange}
        onGasingSoalChange={onGasingSoalChange}
        onHasilGasingChange={onHasilGasingChange}
        onAdministrasiChange={onAdministrasiChange}
        onRaportSem1Change={onRaportSem1Change}
        onRaportSem2Change={onRaportSem2Change}
        onRefreshData={onRefreshData}
        onNotify={onNotify}
      />

      {!isGuruMapel && (
        <KodeGsModal
          open={showKodeGsModal}
          onClose={() => setShowKodeGsModal(false)}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};
