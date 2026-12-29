import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Award,
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  Copy,
  Download,
  FileCode2,
  FileQuestion,
  FolderOpen,
  KeyRound,
  Link as LinkIcon,
  Lock,
  Save,
  Settings,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { DEFAULT_MAPEL_LIST, GAS_WEBAPP_URL, GURU_MAPEL_ALLOWED_CODES, getMapelLabel } from '../../constants';
import {
  buildRaportRowsFromEvaluasi,
  filterRaportRowsByDeleted,
  gasPost,
  normalizeJenisTes,
  normalizeMapelCode,
  normalizeSemester,
  parseKktpPerMapelMap,
  saveKktpPerMapelToServer,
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
import { PortalAbsensiKaldikTab, PortalScope, SiswaRow } from '../PortalAbsensiKaldikTab';

export type GuruArea = 'hub' | 'administrasi' | 'akademik' | 'pengaturan';
export type AdministrasiSubTab = 'dokumen' | 'absensi';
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
  const [adminTab, setAdminTab] = useState<AdministrasiSubTab>('dokumen');
  const [akademikTab, setAkademikTab] = useState<AkademikSubTab>('rekap');
  const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
  const [showKodeGsModal, setShowKodeGsModal] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingPin, setSavingPin] = useState(false);
  const [savingEvalFlags, setSavingEvalFlags] = useState(false);
  const [savingKktpMapel, setSavingKktpMapel] = useState(false);
  const [showKktpModal, setShowKktpModal] = useState(false);
  const sectionContentRef = useRef<HTMLDivElement>(null);
  const adminSectionRef = useRef<HTMLDivElement>(null);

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

  const editableKktpMapelList = useMemo(() => {
    if (isGuruMapel) {
      return GURU_MAPEL_ALLOWED_CODES.filter((code) =>
        allowedMapelList.some((m) => normalizeMapelCode(m) === normalizeMapelCode(code))
      );
    }
    return DEFAULT_MAPEL_LIST;
  }, [isGuruMapel, allowedMapelList]);

  const allowedMapelSet = useMemo(
    () => new Set(allowedMapelList.map((m) => normalizeMapelCode(m).toLowerCase())),
    [allowedMapelList]
  );

  const absensiMapelScopes = useMemo<PortalScope[]>(() => {
    if (!isGuruMapel) return ['KELAS_5'];
    const scopes: PortalScope[] = [];
    if (allowedMapelSet.has('agama')) scopes.push('MAPEL_AGAMA');
    if (allowedMapelSet.has('bahasa_bali')) scopes.push('MAPEL_BALI');
    return scopes.length > 0 ? scopes : ['MAPEL_AGAMA', 'MAPEL_BALI'];
  }, [isGuruMapel, allowedMapelSet]);
  const [absensiScope, setAbsensiScope] = useState<PortalScope>('MAPEL_AGAMA');
  const activeAbsensiScope: PortalScope = isGuruMapel
    ? absensiMapelScopes.includes(absensiScope)
      ? absensiScope
      : absensiMapelScopes[0]
    : 'KELAS_5';
  const normalizedSiswaRows = useMemo<SiswaRow[]>(
    () =>
      (data.siswa || [])
        .map((s, idx) => ({
          No_Absen: (s.No_Absen ?? s.no_absen ?? s.noAbsen ?? idx + 1) as string | number,
          Nama_Siswa: String(s.Nama_Siswa ?? s.nama_siswa ?? s.Nama ?? ''),
          NISN: s.NISN || s.nisn ? String(s.NISN ?? s.nisn) : undefined,
        }))
        .filter((s) => s.Nama_Siswa.trim()),
    [data.siswa]
  );

  // Settings form state
  const [kktp, setKktp] = useState<number>(Number(data.pengaturan.KKTP || 75));
  const [kktpPerMapelInputs, setKktpPerMapelInputs] = useState<Record<string, string>>(() => {
    const parsed = parseKktpPerMapelMap(data.pengaturan);
    const out: Record<string, string> = {};
    Object.entries(parsed).forEach(([k, v]) => {
      out[k] = String(v);
    });
    return out;
  });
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
    const parsed = parseKktpPerMapelMap(data.pengaturan);
    const out: Record<string, string> = {};
    Object.entries(parsed).forEach(([k, v]) => {
      out[k] = String(v);
    });
    setKktpPerMapelInputs(out);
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
      ...(data.pengaturan.KKTP_PER_MAPEL_JSON
        ? { KKTP_PER_MAPEL_JSON: data.pengaturan.KKTP_PER_MAPEL_JSON }
        : {}),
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
      const nextDefault = Math.min(100, Math.max(0, Math.round(Number(kktp || 75))));
      setKktp(nextDefault);
      await persistPengaturan({ kktpVal: nextDefault });
      writeLocalPengaturan({ KKTP: nextDefault });
      onPengaturanChange?.({ KKTP: nextDefault });
      await onRefreshData();
      onNotify('success', 'Pengaturan evaluasi disimpan', `KKTP Kelas 5 disetel ke ${nextDefault}.`);
    } catch (err) {
      onNotify('error', 'Gagal menyimpan KKTP', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingEvalFlags(false);
    }
  };

  const handleSaveKktpPerMapel = async () => {
    const targetCodes = editableKktpMapelList.length > 0
      ? editableKktpMapelList
      : isGuruMapel
      ? GURU_MAPEL_ALLOWED_CODES
      : DEFAULT_MAPEL_LIST;

    const updates: Record<string, number | null> = {};
    for (const code of targetCodes) {
      const norm = normalizeMapelCode(code);
      const rawVal = String(kktpPerMapelInputs[norm] ?? '').trim();
      if (rawVal === '') {
        updates[norm] = null;
      } else {
        const parsed = Number(rawVal);
        if (Number.isNaN(parsed) || parsed < 0 || parsed > 100) {
          onNotify(
            'warning',
            `Nilai KKTP ${getMapelLabel(norm)} tidak valid`,
            'Masukkan angka antara 0 sampai 100, atau kosongkan untuk memakai KKTP default.'
          );
          return;
        }
        updates[norm] = Math.round(parsed);
      }
    }

    setSavingKktpMapel(true);
    try {
      const jsonStr = await saveKktpPerMapelToServer(
        data.pengaturan,
        updates,
        !isGuruMapel ? Math.min(100, Math.max(0, Math.round(Number(kktp || 75)))) : undefined
      );
      onPengaturanChange?.({
        KKTP_PER_MAPEL_JSON: jsonStr,
        ...(!isGuruMapel ? { KKTP: Math.min(100, Math.max(0, Math.round(Number(kktp || 75)))) } : {}),
      });
      await onRefreshData();
      setShowKktpModal(false);
      onNotify(
        'success',
        'KKTP per mata pelajaran disimpan',
        isGuruMapel
          ? 'KKTP Agama & Bahasa Bali diperbarui (mapel kosong memakai KKTP default).'
          : 'KKTP tiap mata pelajaran berhasil disimpan (mapel kosong memakai KKTP default).'
      );
    } catch (err) {
      onNotify('error', 'Gagal menyimpan KKTP per mapel', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingKktpMapel(false);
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

  const handleOpenAbsensiDiAdministrasi = () => {
    setAdminTab('absensi');
    onGuruAreaChange('administrasi');
    window.setTimeout(() => {
      adminSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);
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
          className="surface-card rounded-2xl p-7 sm:p-8 shadow-[0_18px_40px_-10px_rgba(15,23,42,0.12)] border-[#CBD5E1] space-y-5"
        >
          <div className="w-12 h-12 rounded-2xl bg-[#2563EB] text-[#FFFFFF] flex items-center justify-center shadow-sm">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-bold tracking-wider uppercase text-[#2563EB] mb-1">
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
              className="w-full px-4 py-3 text-base font-mono tracking-widest bg-slate-50 border border-[#CBD5E1] rounded-xl focus:outline-none focus:border-[#2563EB] focus:bg-white"
            />
          </div>

          <button
            type="submit"
            disabled={verifyingPin}
            className="btn-depth w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-bold text-[#FFFFFF] bg-[#2563EB] hover:bg-[#1D4ED8] border border-transparent rounded-xl disabled:opacity-60"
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
      extraLineIdleClass: isGuruMapel ? 'text-[#52606D]' : 'text-[#475569]',
      extraLineActiveClass: isGuruMapel ? 'text-[#CCFBF1]' : 'text-blue-50',
      value: scopedMateri.length,
      icon: BookOpen,
      idleStyle: isGuruMapel
        ? 'bg-[#FFFFFF] border-[#CBD5E1] text-[#0F172A] shadow-[0_8px_18px_-8px_rgba(15,23,42,0.12)] hover:bg-[#F8FAFC] hover:border-[#0F766E]'
        : 'bg-[#FFFFFF] border-[#CBD5E1] text-[#0F172A] shadow-[0_8px_18px_-8px_rgba(15,23,42,0.12)] hover:bg-[#F1F5F9] hover:border-[#2563EB]',
      activeStyle: isGuruMapel
        ? 'bg-gradient-to-br from-[#115E59] to-[#0F766E] border-[#0F766E] text-white shadow-[0_14px_26px_-8px_rgba(19,78,74,0.34)] ring-2 ring-[#0F766E]/40'
        : 'bg-gradient-to-br from-[#0F172A] to-[#1E3A8A] border-[#1E3A8A] text-white shadow-[0_14px_26px_-8px_rgba(15,23,42,0.34)] ring-2 ring-[#2563EB]/40',
      iconWrapStyle: isGuruMapel
        ? 'bg-[#0F766E] text-white shadow-sm'
        : 'bg-[#2563EB] text-white shadow-sm',
    },
    {
      id: 'soal',
      label: 'Bank Soal & Kisi',
      subtitle: isGuruMapel ? 'Agama & Bahasa Bali' : 'Butir soal UH–SAT',
      extraLine: soalExtraLine,
      extraLineIdleClass: isGuruMapel ? 'text-[#52606D]' : 'text-[#475569]',
      extraLineActiveClass: isGuruMapel ? 'text-[#CCFBF1]' : 'text-blue-50',
      value: scopedSoal.length,
      icon: FileQuestion,
      idleStyle: isGuruMapel
        ? 'bg-[#FFFFFF] border-[#D8E2DF] text-[#1E293B] shadow-[0_8px_18px_-8px_rgba(19,78,74,0.12)] hover:bg-[#F4F7F6] hover:border-[#0F766E]'
        : 'bg-[#FFFFFF] border-[#CBD5E1] text-[#0F172A] shadow-[0_8px_18px_-8px_rgba(15,23,42,0.12)] hover:bg-[#F1F5F9] hover:border-[#2563EB]',
      activeStyle: isGuruMapel
        ? 'bg-gradient-to-br from-[#115E59] to-[#0F766E] border-[#0F766E] text-white shadow-[0_14px_26px_-8px_rgba(19,78,74,0.34)] ring-2 ring-[#0F766E]/40'
        : 'bg-gradient-to-br from-[#0F172A] to-[#1E3A8A] border-[#1E3A8A] text-white shadow-[0_14px_26px_-8px_rgba(15,23,42,0.34)] ring-2 ring-[#2563EB]/40',
      iconWrapStyle: isGuruMapel
        ? 'bg-[#0F766E] text-white shadow-sm'
        : 'bg-[#0F766E] text-white shadow-sm',
    },
    {
      id: 'rekap',
      label: 'Hasil Evaluasi & Rekap Nilai',
      subtitle: isGuruMapel ? 'Nilai Agama & Bali' : 'Uraian & matrik skor',
      value: scopedLogEvaluasi.length,
      icon: ClipboardCheck,
      idleStyle: isGuruMapel
        ? 'bg-[#FFFFFF] border-[#D8E2DF] text-[#1E293B] shadow-[0_8px_18px_-8px_rgba(19,78,74,0.12)] hover:bg-[#F4F7F6] hover:border-[#0F766E]'
        : 'bg-[#FFFFFF] border-[#CBD5E1] text-[#0F172A] shadow-[0_8px_18px_-8px_rgba(15,23,42,0.12)] hover:bg-[#F1F5F9] hover:border-[#2563EB]',
      activeStyle: isGuruMapel
        ? 'bg-gradient-to-br from-[#115E59] to-[#0F766E] border-[#0F766E] text-white shadow-[0_14px_26px_-8px_rgba(19,78,74,0.34)] ring-2 ring-[#0F766E]/40'
        : 'bg-gradient-to-br from-[#0F172A] to-[#1E3A8A] border-[#1E3A8A] text-white shadow-[0_14px_26px_-8px_rgba(15,23,42,0.34)] ring-2 ring-[#2563EB]/40',
      iconWrapStyle: isGuruMapel
        ? 'bg-[#0F766E] text-white shadow-sm'
        : 'bg-[#2563EB] text-white shadow-sm',
    },
    {
      id: 'gasing',
      label: 'Matematika GASING',
      subtitle: 'Corat-coret & nilai',
      extraLine: `${gasingBelumDikoreksi} Belum · ${gasingSudahDikoreksi} Sudah dikoreksi`,
      value: data.hasilGasing.length,
      useGasingLogo: true,
      idleStyle:
        'bg-[#FFFFFF] border-[#CBD5E1] text-[#0F172A] shadow-[0_8px_18px_-8px_rgba(15,23,42,0.12)] hover:bg-[#F4F7F6] hover:border-[#0F766E]',
      activeStyle:
        'bg-gradient-to-br from-[#115E59] to-[#0F766E] border-[#0F766E] text-white shadow-[0_14px_26px_-8px_rgba(19,78,74,0.34)] ring-2 ring-[#0F766E]/40',
      iconWrapStyle: 'bg-white border border-[#D8E2DF] shadow-sm p-1',
    },
    {
      id: 'raport',
      label: 'Rekap Raport S1 & S2',
      subtitle: isGuruMapel ? 'Kolom Agama & Bali' : 'Cetak & unduh .doc',
      value: `${scopedRaportSem1.length + scopedRaportSem2.length}`,
      icon: Award,
      idleStyle: isGuruMapel
        ? 'bg-[#FFFFFF] border-[#D8E2DF] text-[#1E293B] shadow-[0_8px_18px_-8px_rgba(19,78,74,0.12)] hover:bg-[#F4F7F6] hover:border-[#0F766E]'
        : 'bg-[#FFFFFF] border-[#CBD5E1] text-[#0F172A] shadow-[0_8px_18px_-8px_rgba(15,23,42,0.12)] hover:bg-[#F1F5F9] hover:border-[#2563EB]',
      activeStyle: isGuruMapel
        ? 'bg-gradient-to-br from-[#115E59] to-[#0F766E] border-[#0F766E] text-white shadow-[0_14px_26px_-8px_rgba(19,78,74,0.34)] ring-2 ring-[#0F766E]/40'
        : 'bg-gradient-to-br from-[#0F172A] to-[#1E3A8A] border-[#1E3A8A] text-white shadow-[0_14px_26px_-8px_rgba(15,23,42,0.34)] ring-2 ring-[#2563EB]/40',
      iconWrapStyle: isGuruMapel
        ? 'bg-[#0F766E] text-white shadow-sm'
        : 'bg-[#2563EB] text-white shadow-sm',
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
                isGuruMapel ? 'text-[#0F766E]' : 'text-[#2563EB]'
              }`}
            >
              {isGuruMapel
                ? 'Ruang Kendali Guru Mapel · SD NEGERI 1 DAUH WARU'
                : 'Ruang Kendali Wali Kelas 5 · SD NEGERI 1 DAUH WARU'}
            </p>
            {isGuruMapel && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#134E4A] text-white border border-[#0F766E] shadow-xs">
                <ShieldCheck className="w-3 h-3" />
                Mode Guru Agama &amp; Bahasa Bali
              </span>
            )}
          </div>
          <h1
            className={`font-display-bebas text-2xl sm:text-3xl lg:text-[2.1rem] leading-tight ${
              isGuruMapel ? 'text-[#1E293B]' : 'text-[#0F172A]'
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
                  ? 'text-[#1E293B] bg-[#FFFFFF] border-[#D8E2DF] hover:bg-[#F4F7F6]'
                  : 'text-[#0F172A] bg-[#FFFFFF] border-[#CBD5E1] hover:bg-[#F1F5F9]'
              }`}
            >
              <span>Menu Utama Guru</span>
            </button>
          )}
          {guruArea === 'akademik' && (
            <button
              type="button"
              onClick={() => setShowBulkDeleteModal(true)}
              className="btn-depth inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold whitespace-nowrap text-[#B91C1C] bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] rounded-xl"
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
                  ? 'bg-[#2563EB] text-white border-[#1D4ED8]'
                  : 'text-[#0F172A] bg-[#FFFFFF] border-[#CBD5E1] hover:bg-[#F1F5F9]'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Pengaturan &amp; Ubah PIN</span>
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
                ? 'text-white bg-[#134E4A] hover:bg-[#0F766E] border-[#0F766E]'
                : 'text-white bg-[#0F172A] hover:bg-[#1E293B] border-[#0F172A]'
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
                  ? 'from-[#115E59] to-[#0F766E] border-[#0F766E]/60 shadow-[0_18px_38px_-8px_rgba(19,78,74,0.36)] hover:shadow-[0_24px_46px_-8px_rgba(19,78,74,0.46)]'
                  : 'from-[#0F172A] to-[#1E3A8A] border-[#2563EB]/40 shadow-[0_18px_38px_-8px_rgba(15,23,42,0.36)] hover:shadow-[0_24px_46px_-8px_rgba(15,23,42,0.46)]'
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
                <p className={`text-xs sm:text-sm font-medium ${isGuruMapel ? 'text-[#CCFBF1]' : 'text-blue-100'}`}>
                  Modul Ajar · ATP/Prota · Jurnal · Absensi &amp; Kaldik · Kisi-Kisi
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
                  ? 'from-[#134E4A] to-[#0F766E] border-[#0F766E]/60 shadow-[0_18px_38px_-8px_rgba(19,78,74,0.36)] hover:shadow-[0_24px_46px_-8px_rgba(19,78,74,0.46)]'
                  : 'from-[#0F172A] to-[#1E3A8A] border-[#2563EB]/40 shadow-[0_18px_38px_-8px_rgba(15,23,42,0.36)] hover:shadow-[0_24px_46px_-8px_rgba(15,23,42,0.46)]'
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
                <p className={`text-xs sm:text-sm font-medium ${isGuruMapel ? 'text-[#CCFBF1]' : 'text-blue-100'}`}>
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
            className="space-y-6"
          >
            <div className="no-print flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setAdminTab('dokumen')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border ui-smooth ${
                  adminTab === 'dokumen'
                    ? isGuruMapel
                      ? 'bg-[#0F766E] text-white border-[#0F766E] shadow-xs'
                      : 'bg-[#2563EB] text-white border-[#1D4ED8] shadow-xs'
                    : 'bg-white text-slate-700 border-[#CBD5E1] hover:bg-slate-50'
                }`}
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>Arsip Administrasi Drive</span>
              </button>
              <button
                type="button"
                onClick={() => setAdminTab('absensi')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border ui-smooth ${
                  adminTab === 'absensi'
                    ? isGuruMapel
                      ? 'bg-[#0F766E] text-white border-[#0F766E] shadow-xs'
                      : 'bg-[#2563EB] text-white border-[#1D4ED8] shadow-xs'
                    : 'bg-white text-slate-700 border-[#CBD5E1] hover:bg-slate-50'
                }`}
              >
                <CalendarDays className="w-3.5 h-3.5" />
                <span>Absensi &amp; Kaldik</span>
              </button>
            </div>

            {isGuruMapel && (() => {
              const kelas5Key = String(data.pengaturan.KODE_SUPERVISI || '').trim().toUpperCase();
              const sanitizeMapelKey = (raw: unknown): string => {
                const clean = String(raw ?? '').trim();
                if (!clean) return '';
                const upper = clean.toUpperCase();
                if (upper === 'KS1DW2026' || (kelas5Key && upper === kelas5Key)) return '';
                return clean;
              };
              const origin = typeof window !== 'undefined' ? window.location.origin : '';
              const mapelSupervisiLinks = [
                {
                  id: 'agama',
                  label: 'Pendidikan Agama',
                  key: sanitizeMapelKey(
                    data.pengaturan.KODE_SUPERVISI_AGAMA ??
                      data.pengaturan.kode_supervisi_agama
                  ),
                },
                {
                  id: 'bali',
                  label: 'Bahasa Bali',
                  key: sanitizeMapelKey(
                    data.pengaturan.KODE_SUPERVISI_BALI ??
                      data.pengaturan.kode_supervisi_bali
                  ),
                },
              ];
              const copyMapelLink = async (label: string, url: string) => {
                if (!url) return;
                try {
                  await navigator.clipboard.writeText(url);
                  onNotify('success', `Link Supervisi ${label} disalin`, url);
                } catch {
                  const ta = document.createElement('textarea');
                  ta.value = url;
                  ta.style.position = 'fixed';
                  ta.style.opacity = '0';
                  document.body.appendChild(ta);
                  ta.select();
                  document.execCommand('copy');
                  document.body.removeChild(ta);
                  onNotify('success', `Link Supervisi ${label} disalin`, url);
                }
              };
              return (
                <div className="no-print surface-card rounded-2xl p-4 sm:p-5 border border-[#CBD5E1] space-y-3">
                  <div className="flex items-center gap-2">
                    <LinkIcon className="w-4 h-4 text-[#0F766E] shrink-0" />
                    <h2 className="text-sm font-bold text-[#1E293B]">
                      Link Supervisi Kepala Sekolah (Mapel)
                    </h2>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {mapelSupervisiLinks.map((item) => {
                      const url =
                        item.key && origin
                          ? `${origin}/?menu=supervisi&key=${encodeURIComponent(item.key)}`
                          : '';
                      return (
                        <div
                          key={item.id}
                          className="rounded-xl border border-[#D8E2DF] bg-[#F8FAFC] px-3.5 py-2.5 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-[#1E293B]">{item.label}</p>
                            {url ? (
                              <p
                                title={url}
                                className="text-[11px] font-mono text-[#52606D] truncate"
                              >
                                {url}
                              </p>
                            ) : (
                              <p className="text-[11px] text-slate-400 italic">
                                Kode supervisi belum tersedia
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={!url}
                            onClick={() => void copyMapelLink(item.label, url)}
                            className="btn-depth inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-[#0F766E] bg-[#ECFDF5] border border-[#A7F3D0] hover:bg-[#D1FAE5] disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span>Salin</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            <div ref={adminSectionRef} className="scroll-mt-24">
              {adminTab === 'dokumen' ? (
                <GuruAdminDriveTab
                  administrasi={data.administrasi}
                  daftarMapel={allowedMapelList}
                  isGuruMapel={isGuruMapel}
                  pengaturan={data.pengaturan}
                  onPengaturanChange={onPengaturanChange}
                  onAdministrasiChange={onAdministrasiChange}
                  onRefreshData={onRefreshData}
                  onNotify={onNotify}
                />
              ) : (
                <div className="space-y-3">
                  {isGuruMapel && absensiMapelScopes.length > 1 && (
                    <div className="no-print flex flex-wrap gap-2">
                      {absensiMapelScopes.map((sc) => (
                        <button
                          key={sc}
                          type="button"
                          onClick={() => setAbsensiScope(sc)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border ui-smooth ${
                            activeAbsensiScope === sc
                              ? 'bg-[#0F766E] text-white border-[#0F766E]'
                              : 'bg-white text-[#1E293B] border-[#CBD5E1] hover:bg-[#F4F7F6]'
                          }`}
                        >
                          {sc === 'MAPEL_AGAMA' ? 'Mapel Agama' : 'Mapel Bahasa Bali'}
                        </button>
                      ))}
                    </div>
                  )}
                  <PortalAbsensiKaldikTab
                    key={activeAbsensiScope}
                    gasUrl={GAS_WEBAPP_URL}
                    scope={activeAbsensiScope}
                    mode="guru"
                    siswaList={normalizedSiswaRows}
                    pengaturan={data.pengaturan}
                  />
                </div>
              )}
            </div>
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
                className="xl:col-span-6 surface-card h-full rounded-2xl p-5 sm:p-6 border-[#CBD5E1] shadow-[0_12px_30px_-8px_rgba(15,23,42,0.08)] flex flex-col justify-between gap-4"
              >
                <div className="space-y-3.5">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#2563EB] text-[#FFFFFF] shadow-xs flex items-center justify-center shrink-0">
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
                        keamananKetat ? 'bg-[#047857]' : 'bg-slate-300'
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
                        tampilkanKunci ? 'bg-[#2563EB]' : 'bg-slate-300'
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

                {/* KKTP Row (Ultra-Minimalist Default + Modal Trigger) */}
                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    <label
                      htmlFor="eval-kktp-input"
                      className="text-xs font-semibold text-slate-700 whitespace-nowrap"
                    >
                      KKTP Kelas 5 (Default)
                    </label>
                    <input
                      id="eval-kktp-input"
                      type="number"
                      min={0}
                      max={100}
                      value={kktp}
                      onChange={(e) => setKktp(Number(e.target.value) || 0)}
                      className="w-16 px-2.5 py-1.5 text-sm font-mono font-bold text-center tabular-nums bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-[#2563EB] focus:bg-white"
                    />
                    <button
                      type="submit"
                      disabled={savingEvalFlags}
                      className="btn-depth inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#2563EB] hover:bg-[#1D4ED8] border border-[#1D4ED8] rounded-xl disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{savingEvalFlags ? 'Menyimpan...' : 'Simpan'}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowKktpModal(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-bold text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] rounded-xl ui-smooth whitespace-nowrap"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    <span>Atur Per Mapel ({DEFAULT_MAPEL_LIST.length})</span>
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

            {/* Slim KKTP Trigger Bar Khusus Mapel Ampuan (GURU_MAPEL: Agama & Bahasa Bali saja) */}
            {isGuruMapel && (
              <div className="surface-card rounded-2xl px-4 py-3 border-[#CBD5E1] no-print flex flex-wrap items-center justify-between gap-2.5">
                <p className="text-xs text-slate-700 font-medium tabular-nums">
                  <span className="font-bold text-slate-900">KKTP Default: {kktp}</span>
                  {' · '}Khusus mapel ampuan: Agama ({kktpPerMapelInputs.Agama || kktp}) &amp; Bahasa Bali ({kktpPerMapelInputs.Bahasa_Bali || kktp})
                </p>
                <button
                  type="button"
                  onClick={() => setShowKktpModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#0F766E] bg-[#F0FDFA] hover:bg-[#CCFBF1] border border-[#99F6E4] rounded-xl ui-smooth whitespace-nowrap"
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>Atur Per Mapel ({editableKktpMapelList.length})</span>
                </button>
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
                              ? 'bg-white/20 text-white'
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
                      <span className="text-2xl font-bold font-mono tabular-nums">
                        {card.value}
                      </span>
                    </div>

                    <div>
                      <p className="text-sm font-bold leading-snug">{card.label}</p>
                      <p
                        className={`text-xs mt-0.5 ${
                          isActive
                            ? 'text-white/90'
                            : isGuruMapel
                            ? 'text-[#52606D]'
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
                              : card.extraLineIdleClass || 'text-[#0F766E]'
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

            {/* Pintasan kecil ke Absensi & Kaldik di Administrasi Guru */}
            <div className="no-print flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleOpenAbsensiDiAdministrasi}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border ui-smooth ${
                  isGuruMapel
                    ? 'text-[#0F766E] bg-[#F0FDFA] hover:bg-[#CCFBF1] border-[#99F6E4]'
                    : 'text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] border-[#BFDBFE]'
                }`}
              >
                <CalendarDays className="w-3.5 h-3.5" />
                <span>Absensi &amp; Kaldik</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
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
                      viewScope={akademikTab === 'raport' ? 'raport' : 'evaluasi'}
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
                <KeyRound className="w-5 h-5 text-[#2563EB]" />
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
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-slate-50 border border-[#CBD5E1] rounded-xl focus:outline-none focus:border-[#2563EB] focus:bg-white"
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
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-slate-50 border border-[#CBD5E1] rounded-xl focus:outline-none focus:border-[#2563EB] focus:bg-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingPin}
                  className="btn-depth w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold text-white bg-[#2563EB] hover:bg-[#1D4ED8] border border-[#1D4ED8] rounded-xl disabled:opacity-50"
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
                className="btn-depth w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-bold text-white bg-[#2563EB] hover:bg-[#1D4ED8] border border-[#1D4ED8] rounded-xl disabled:opacity-50"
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
          (akademikTab === 'rekap'
            ? 'evaluasi'
            : isGuruMapel && (akademikTab === 'gasing' || akademikTab === 'raport')
            ? 'evaluasi'
            : akademikTab) as BulkDeleteCategoryId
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

      {/* Modal Popup Pengaturan KKTP Per Mata Pelajaran */}
      <AnimatePresence>
        {showKktpModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => !savingKktpMapel && setShowKktpModal(false)}
            className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4 no-print"
            role="dialog"
            aria-modal="true"
            aria-labelledby="kktp-modal-title"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
            >
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50/80">
                <div>
                  <h3 id="kktp-modal-title" className="text-base font-bold text-slate-900">
                    {isGuruMapel
                      ? 'KKTP Per Mata Pelajaran (Agama & Bahasa Bali)'
                      : `KKTP Per Mata Pelajaran (${DEFAULT_MAPEL_LIST.length} Mapel)`}
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Kosongkan input untuk menggunakan KKTP default ({kktp}).
                  </p>
                </div>
                <button
                  type="button"
                  disabled={savingKktpMapel}
                  onClick={() => setShowKktpModal(false)}
                  aria-label="Tutup pengaturan KKTP per mapel"
                  className="p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 ui-smooth disabled:opacity-50"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 overflow-y-auto">
                <div
                  className={`grid grid-cols-1 ${
                    editableKktpMapelList.length > 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-1'
                  } gap-2.5`}
                >
                  {editableKktpMapelList.map((code) => {
                    const norm = normalizeMapelCode(code);
                    const val = kktpPerMapelInputs[norm] ?? '';
                    const isCustom = val !== '';
                    return (
                      <div
                        key={norm}
                        className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 ${
                          isCustom
                            ? isGuruMapel
                              ? 'bg-[#F0FDFA] border-[#99F6E4]'
                              : 'bg-[#EFF6FF] border-[#BFDBFE]'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <label
                          htmlFor={`modal-kktp-mapel-${norm}`}
                          className="text-xs sm:text-sm font-semibold text-slate-800 leading-tight min-w-0 flex-1"
                        >
                          {getMapelLabel(norm)}
                        </label>
                        <input
                          id={`modal-kktp-mapel-${norm}`}
                          type="number"
                          min={0}
                          max={100}
                          placeholder={String(kktp)}
                          value={val}
                          onChange={(e) =>
                            setKktpPerMapelInputs((prev) => ({
                              ...prev,
                              [norm]: e.target.value,
                            }))
                          }
                          className={`w-20 px-2.5 py-1.5 text-sm font-mono font-bold text-center tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none shrink-0 ${
                            isGuruMapel ? 'focus:border-[#0F766E]' : 'focus:border-[#2563EB]'
                          }`}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={savingKktpMapel}
                  onClick={() => setShowKktpModal(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-xl ui-smooth disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={savingKktpMapel}
                  onClick={handleSaveKktpPerMapel}
                  className={`btn-depth inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white rounded-xl disabled:opacity-50 ${
                    isGuruMapel
                      ? 'bg-[#0F766E] hover:bg-[#115E59] border border-[#0F766E]'
                      : 'bg-[#2563EB] hover:bg-[#1D4ED8] border border-[#1D4ED8]'
                  }`}
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingKktpMapel ? 'Menyimpan...' : 'Simpan KKTP Mapel'}</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
