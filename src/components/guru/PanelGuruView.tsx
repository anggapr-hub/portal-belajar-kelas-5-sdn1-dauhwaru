import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Award,
  BookOpen,
  ClipboardCheck,
  Download,
  EyeOff,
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
import { gasPost, writeLocalEvalFlags, writeLocalPengaturan } from '../../services/gasApi';
import {
  AdministrasiDocItem,
  GasingSoalItem,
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
  guruArea: GuruArea;
  onGuruAreaChange: (area: GuruArea) => void;
  onUnlockChange: (unlocked: boolean) => void;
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
  guruArea,
  onGuruAreaChange,
  onUnlockChange,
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
  const [akademikTab, setAkademikTab] = useState<AkademikSubTab>('rekap');
  const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
  const [showKodeGsModal, setShowKodeGsModal] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingPin, setSavingPin] = useState(false);
  const [savingEvalFlags, setSavingEvalFlags] = useState(false);
  const [savingHideGasing, setSavingHideGasing] = useState(false);
  const sectionContentRef = useRef<HTMLDivElement>(null);

  const parseHideGasingFlag = (val: unknown): boolean => {
    if (val === undefined || val === null || val === '') return true;
    if (typeof val === 'boolean') return val;
    const s = String(val).trim().toLowerCase();
    return !(s === 'false' || s === '0' || s === 'nonaktif' || s === 'tidak');
  };

  // Settings form state
  const [kktp, setKktp] = useState<number>(Number(data.pengaturan.KKTP || 75));
  const [keamananKetat, setKeamananKetat] = useState<boolean>(
    Boolean(data.pengaturan.KEAMANAN_KETAT ?? true)
  );
  const [tampilkanKunci, setTampilkanKunci] = useState<boolean>(
    Boolean(data.pengaturan.TAMPILKAN_KUNCI ?? false)
  );
  const [sembunyikanHasilGasing, setSembunyikanHasilGasing] = useState<boolean>(() =>
    parseHideGasingFlag(data.pengaturan.SEMBUNYIKAN_HASIL_GASING)
  );
  const [namaKepsek, setNamaKepsek] = useState<string>(String(data.pengaturan.NAMA_KEPSEK || ''));
  const [nipKepsek, setNipKepsek] = useState<string>(String(data.pengaturan.NIP_KEPSEK || ''));
  const [namaGuru, setNamaGuru] = useState<string>(String(data.pengaturan.NAMA_GURU || ''));
  const [nipGuru, setNipGuru] = useState<string>(String(data.pengaturan.NIP_GURU || ''));
  const [newPin, setNewPin] = useState<string>('');

  useEffect(() => {
    setKktp(Number(data.pengaturan.KKTP || 75));
    setKeamananKetat(Boolean(data.pengaturan.KEAMANAN_KETAT ?? true));
    setTampilkanKunci(Boolean(data.pengaturan.TAMPILKAN_KUNCI ?? false));
    setSembunyikanHasilGasing(parseHideGasingFlag(data.pengaturan.SEMBUNYIKAN_HASIL_GASING));
    setNamaKepsek(String(data.pengaturan.NAMA_KEPSEK || ''));
    setNipKepsek(String(data.pengaturan.NIP_KEPSEK || ''));
    setNamaGuru(String(data.pengaturan.NAMA_GURU || ''));
    setNipGuru(String(data.pengaturan.NIP_GURU || ''));
  }, [data.pengaturan]);

  const expectedPin = String(data.pengaturan.PIN_GURU || '123456').trim();

  const handleVerifyPin = (e: React.FormEvent) => {
    e.preventDefault();
    if (pinInput.trim() === expectedPin) {
      onUnlockChange(true);
      onGuruAreaChange('hub');
      setPinInput('');
      setKktp(Number(data.pengaturan.KKTP || 75));
      setKeamananKetat(Boolean(data.pengaturan.KEAMANAN_KETAT ?? true));
      setTampilkanKunci(Boolean(data.pengaturan.TAMPILKAN_KUNCI ?? false));
      setSembunyikanHasilGasing(parseHideGasingFlag(data.pengaturan.SEMBUNYIKAN_HASIL_GASING));
      setNamaKepsek(String(data.pengaturan.NAMA_KEPSEK || ''));
      setNipKepsek(String(data.pengaturan.NIP_KEPSEK || ''));
      setNamaGuru(String(data.pengaturan.NAMA_GURU || ''));
      setNipGuru(String(data.pengaturan.NIP_GURU || ''));
      onNotify('success', 'Akses Panel Guru dibuka', 'Silakan pilih Administrasi Guru atau Akademik & Evaluasi.');
    } else {
      onNotify('error', 'PIN tidak sesuai', 'Periksa kembali PIN guru yang terdaftar pada Pengaturan.');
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
    const pinToSave = overrides.pinVal ?? expectedPin;

    writeLocalEvalFlags({ keamananKetat: nextStrict, tampilkanKunci: nextKunci });

    const pengPayload: Record<string, unknown> = {
      PIN_GURU: pinToSave,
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

  const handleToggleHideGasing = async () => {
    const nextVal = !sembunyikanHasilGasing;
    setSembunyikanHasilGasing(nextVal);
    setSavingHideGasing(true);
    try {
      writeLocalEvalFlags({ sembunyikanHasilGasing: nextVal });
      writeLocalPengaturan({ SEMBUNYIKAN_HASIL_GASING: nextVal });
      await gasPost('savePengaturan', {
        pengaturan: {
          SEMBUNYIKAN_HASIL_GASING: nextVal,
          SEMBUNYIKAN_KOREKSI_GASING: nextVal,
        },
        SEMBUNYIKAN_HASIL_GASING: nextVal,
        SEMBUNYIKAN_KOREKSI_GASING: nextVal,
      });
      onPengaturanChange?.({ SEMBUNYIKAN_HASIL_GASING: nextVal });
      await onRefreshData();
      onNotify(
        'success',
        nextVal
          ? 'Hasil koreksi GASING disembunyikan dari siswa'
          : 'Hasil koreksi GASING kini ditampilkan ke siswa',
        nextVal
          ? 'Nilai, catatan, dan foto koreksi disembunyikan di halaman Cek Hasil GASING siswa.'
          : 'Siswa kini dapat melihat nilai, catatan, dan foto koreksi di halaman Cek Hasil GASING.'
      );
    } catch (err) {
      setSembunyikanHasilGasing(!nextVal);
      writeLocalEvalFlags({ sembunyikanHasilGasing: !nextVal });
      writeLocalPengaturan({ SEMBUNYIKAN_HASIL_GASING: !nextVal });
      onNotify(
        'error',
        'Gagal memperbarui visibilitas hasil GASING',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setSavingHideGasing(false);
    }
  };

  const handleSavePinOnly = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const pinBaru = newPin.trim();
    if (pinBaru.length < 4) {
      onNotify('warning', 'PIN terlalu pendek', 'PIN baru wajib minimal 4 digit/karakter.');
      return;
    }

    setSavingPin(true);
    try {
      await gasPost('savePengaturan', {
        pengaturan: { PIN_GURU: pinBaru },
        PIN_GURU: pinBaru,
      });

      writeLocalPengaturan({ PIN_GURU: pinBaru });
      onPengaturanChange?.({ PIN_GURU: pinBaru });
      setNewPin('');
      onNotify('success', 'PIN Guru berhasil diperbarui', 'PIN baru langsung aktif untuk akses Panel Guru.');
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
              placeholder="Masukkan PIN (default: 123456)"
              className="w-full px-4 py-3 text-base font-mono tracking-widest bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-700 focus:bg-white"
            />
          </div>

          <button
            type="submit"
            className="btn-depth w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-bold text-white bg-gradient-to-r from-[#312E81] to-[#4C1D95] hover:from-[#262469] hover:to-[#3E167A] border border-indigo-700 rounded-xl"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Buka Panel Guru</span>
          </button>
        </motion.form>
      </div>
    );
  }

  const gasingSudahDikoreksi = data.hasilGasing.filter(
    (item) => String(item.Nilai_Guru ?? '').trim() !== ''
  ).length;
  const gasingBelumDikoreksi = data.hasilGasing.length - gasingSudahDikoreksi;

  // 5 Distinctly Colored Interactive Section Cards inside Akademik & Evaluasi
  const akademikCards: Array<{
    id: AkademikSubTab;
    label: string;
    subtitle: string;
    extraLine?: string;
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
      subtitle: 'Materi & video ajar',
      value: data.materi.length,
      icon: BookOpen,
      idleStyle:
        'bg-[#EFF6FF] border-[#93C5FD] text-[#0F172A] shadow-[0_10px_24px_-6px_rgba(37,99,235,0.20)] hover:bg-[#DBEAFE]/80 hover:border-[#60A5FA] hover:shadow-[0_16px_30px_-6px_rgba(37,99,235,0.32)]',
      activeStyle:
        'bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] border-[#1D4ED8] text-white shadow-[0_16px_32px_-6px_rgba(37,99,235,0.46)] ring-2 ring-[#93C5FD]',
      iconWrapStyle: 'bg-[#2563EB] text-white shadow-sm',
    },
    {
      id: 'soal',
      label: 'Bank Soal & Kisi',
      subtitle: 'Butir soal UH–SAT',
      value: data.soal.length,
      icon: FileQuestion,
      idleStyle:
        'bg-[#F5F3FF] border-[#C4B5FD] text-[#0F172A] shadow-[0_10px_24px_-6px_rgba(124,58,237,0.20)] hover:bg-[#EDE9FE]/85 hover:border-[#A78BFA] hover:shadow-[0_16px_30px_-6px_rgba(124,58,237,0.32)]',
      activeStyle:
        'bg-gradient-to-br from-[#7C3AED] to-[#6D28D9] border-[#6D28D9] text-white shadow-[0_16px_32px_-6px_rgba(124,58,237,0.46)] ring-2 ring-[#C4B5FD]',
      iconWrapStyle: 'bg-[#7C3AED] text-white shadow-sm',
    },
    {
      id: 'rekap',
      label: 'Hasil Evaluasi & Rekap Nilai',
      subtitle: 'Uraian & matrik skor',
      value: data.logEvaluasi.length,
      icon: ClipboardCheck,
      idleStyle:
        'bg-[#ECFDF5] border-[#6EE7B7] text-[#0F172A] shadow-[0_10px_24px_-6px_rgba(5,150,105,0.20)] hover:bg-[#D1FAE5]/85 hover:border-[#34D399] hover:shadow-[0_16px_30px_-6px_rgba(5,150,105,0.32)]',
      activeStyle:
        'bg-gradient-to-br from-[#059669] to-[#047857] border-[#047857] text-white shadow-[0_16px_32px_-6px_rgba(5,150,105,0.46)] ring-2 ring-[#6EE7B7]',
      iconWrapStyle: 'bg-[#059669] text-white shadow-sm',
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
      subtitle: 'Cetak & unduh .doc',
      value: `${data.raportSem1.length + data.raportSem2.length}`,
      icon: Award,
      idleStyle:
        'bg-[#FFF1F2] border-[#FDA4AF] text-[#0F172A] shadow-[0_10px_24px_-6px_rgba(225,29,72,0.20)] hover:bg-[#FFE4E6]/85 hover:border-[#FB7185] hover:shadow-[0_16px_30px_-6px_rgba(225,29,72,0.32)]',
      activeStyle:
        'bg-gradient-to-br from-[#E11D48] to-[#BE123C] border-[#BE123C] text-white shadow-[0_16px_32px_-6px_rgba(225,29,72,0.46)] ring-2 ring-[#FDA4AF]',
      iconWrapStyle: 'bg-[#E11D48] text-white shadow-sm',
    },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3.5 no-print">
        <div className="min-w-0">
          <p className="text-xs font-bold tracking-wider uppercase text-indigo-700 mb-1">
            Ruang Kendali Wali Kelas 5 · SD NEGERI 1 DAUH WARU
          </p>
          <h1 className="font-display-bebas text-2xl sm:text-3xl lg:text-[2.1rem] text-slate-900 leading-tight">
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
              className="btn-depth inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold whitespace-nowrap text-slate-800 bg-white border border-slate-300 rounded-xl hover:bg-slate-50"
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
          <button
            type="button"
            onClick={() => setShowKodeGsModal(true)}
            className="btn-depth inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold whitespace-nowrap text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-xl"
            title="Lihat, salin, atau unduh script backend Kode.gs"
          >
            <FileCode2 className="w-3.5 h-3.5" />
            <span>Kode.gs</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onUnlockChange(false);
              onGuruAreaChange('hub');
              onNotify('info', 'Panel Guru dikunci', 'PIN diperlukan untuk membuka kembali panel ini.');
            }}
            className="btn-depth inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold whitespace-nowrap text-white bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-xl"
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
            {/* Card 1: Administrasi Guru — Biru Indigo */}
            <motion.button
              type="button"
              whileHover={{ y: -4, scale: 1.01 }}
              whileTap={{ scale: 0.98 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              onClick={() => onGuruAreaChange('administrasi')}
              className="group text-left rounded-2xl bg-gradient-to-br from-[#1D4ED8] via-[#2563EB] to-[#3730A3] border border-blue-400/50 text-white p-7 sm:p-8 shadow-[0_18px_38px_-8px_rgba(37,99,235,0.44)] hover:shadow-[0_24px_46px_-8px_rgba(37,99,235,0.54)] transition-shadow flex flex-col justify-between min-h-[210px]"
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
                <p className="text-xs sm:text-sm text-blue-100 font-medium">
                  Modul Ajar · ATP/Prota · Jurnal · Daftar Nilai · Kisi-Kisi
                </p>
              </div>
              <div className="pt-5 mt-5 border-t border-white/20 flex items-center justify-between text-sm font-bold">
                <span>Masuk Administrasi Guru</span>
                <ArrowRight className="w-5 h-5 group-hover:translate-x-1.5 ui-smooth" />
              </div>
            </motion.button>

            {/* Card 2: Akademik, Evaluasi & Raport — Hijau Teal */}
            <motion.button
              type="button"
              whileHover={{ y: -4, scale: 1.01 }}
              whileTap={{ scale: 0.98 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              onClick={() => onGuruAreaChange('akademik')}
              className="group text-left rounded-2xl bg-gradient-to-br from-[#059669] via-[#047857] to-[#0F766E] border border-emerald-400/50 text-white p-7 sm:p-8 shadow-[0_18px_38px_-8px_rgba(5,150,105,0.44)] hover:shadow-[0_24px_46px_-8px_rgba(5,150,105,0.54)] transition-shadow flex flex-col justify-between min-h-[210px]"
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
                <p className="text-xs sm:text-sm text-emerald-50 font-medium">
                  Materi Ajar · Bank Soal · Rekap Nilai · GASING · Raport S1–S2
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
              onAdministrasiChange={onAdministrasiChange}
              onRefreshData={onRefreshData}
              onNotify={onNotify}
            />
          </motion.div>
        )}

        {/* Area 2: Akademik, Evaluasi & Raport with 5 Distinctly Colored Interactive Cards */}
        {guruArea === 'akademik' && (
          <motion.div
            key="guru-akademik"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-6"
          >
            {/* Top Row: Pengaturan Evaluasi & Keamanan + Token Sesi Evaluasi */}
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

            {/* 5 Distinctly Colored Interactive Section Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 items-stretch no-print">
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
                      <span className="text-2xl font-bold font-mono tabular-nums">{card.value}</span>
                    </div>

                    <div>
                      <p className="text-sm font-bold leading-snug">{card.label}</p>
                      <p
                        className={`text-xs mt-0.5 ${
                          isActive ? 'text-white/90' : 'text-[#475569]'
                        }`}
                      >
                        {card.subtitle}
                      </p>
                      {card.extraLine && (
                        <p
                          className={`text-[11px] font-bold mt-1.5 tabular-nums ${
                            isActive ? 'text-teal-50' : 'text-[#0D9488]'
                          }`}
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
                      materi={data.materi}
                      soal={data.soal}
                      daftarMapel={data.daftarMapel}
                      onMateriChange={onMateriChange}
                      onSoalChange={onSoalChange}
                      onRefreshData={onRefreshData}
                      onNotify={onNotify}
                    />
                  )}

                  {akademikTab === 'soal' && (
                    <GuruMateriSoalTab
                      mode="soal"
                      materi={data.materi}
                      soal={data.soal}
                      daftarMapel={data.daftarMapel}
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
                      logEvaluasi={data.logEvaluasi}
                      soal={data.soal}
                      siswa={data.siswa}
                      raportSem1={data.raportSem1}
                      raportSem2={data.raportSem2}
                      administrasi={data.administrasi}
                      pengaturan={data.pengaturan}
                      daftarMapel={data.daftarMapel}
                      onAdministrasiChange={onAdministrasiChange}
                      onLogEvaluasiChange={onLogEvaluasiChange}
                      onRefreshData={onRefreshData}
                      onNotify={onNotify}
                      initialSection={akademikTab === 'raport' ? 'raport1' : 'evaluasi'}
                    />
                  )}

                  {akademikTab === 'gasing' && (
                    <GuruGasingTab
                      gasingSoal={data.gasingSoal}
                      hasilGasing={data.hasilGasing}
                      hideHasilGasingSiswa={sembunyikanHasilGasing}
                      savingHideHasilGasing={savingHideGasing}
                      onToggleHideHasilGasing={handleToggleHideGasing}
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

        {/* Area 3: Pengaturan & PIN */}
        {guruArea === 'pengaturan' && (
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

              <form onSubmit={handleSavePinOnly} className="space-y-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Ubah PIN Guru (Kosongkan jika tidak diubah)
                </label>
                <input
                  type="password"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  placeholder="PIN baru minimal 4 digit"
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl"
                />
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

            {/* Privasi Detail Koreksi Matematika GASING di Halaman Siswa */}
            <div className="lg:col-span-12 surface-card rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-2.5">
                <EyeOff className="w-5 h-5 text-teal-700" />
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Privasi Hasil Matematika GASING (Halaman Siswa)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Cegah siswa melihat atau menyontek hasil koreksi teman selama jam pelajaran atau proses koreksi berlangsung.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    Sembunyikan Detail Koreksi GASING di Halaman Siswa
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {sembunyikanHasilGasing
                      ? 'Aktif: Nilai guru, catatan, pratinjau/foto koreksi, dan foto pekerjaan disembunyikan dari Cek Hasil GASING siswa (status: Sudah Dikoreksi · Disembunyikan Guru).'
                      : 'Nonaktif (Dirilis): Nilai guru, catatan, dan foto hasil koreksi ditampilkan di halaman Cek Hasil GASING siswa.'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={sembunyikanHasilGasing}
                  aria-label="Sembunyikan Detail Koreksi GASING di Halaman Siswa"
                  disabled={savingHideGasing}
                  onClick={handleToggleHideGasing}
                  className={`w-12 h-7 rounded-full ui-smooth p-1 shrink-0 shadow-inner disabled:opacity-60 ${
                    sembunyikanHasilGasing ? 'bg-teal-600' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white shadow-xs ui-smooth ${
                      sembunyikanHasilGasing ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <GuruBulkDeleteModal
        open={showBulkDeleteModal}
        onClose={() => setShowBulkDeleteModal(false)}
        data={data}
        initialCategory={
          (akademikTab === 'rekap' ? 'evaluasi' : akademikTab) as BulkDeleteCategoryId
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

      <KodeGsModal
        open={showKodeGsModal}
        onClose={() => setShowKodeGsModal(false)}
        onNotify={onNotify}
      />
    </div>
  );
};
