import { useCallback, useState, useEffect } from 'react';
import { ArrowLeft } from 'lucide-react';
import { EvaluasiView } from './components/EvaluasiView';
import { GasingView } from './components/GasingView';
import { HomeView } from './components/HomeView';
import { RuangBelajarView } from './components/RuangBelajarView';
import { ToastContainer } from './components/ToastContainer';
import { TopBar } from './components/TopBar';
import { GuruArea, PanelGuruView } from './components/guru/PanelGuruView';
import { DEFAULT_MAPEL_LIST } from './constants';
import { resolveViewFromLocation, syncBrowserUrl } from './services/deepLink';
import {
  buildRaportRowsFromEvaluasi,
  deduplicateLogEvaluasi,
  fetchAllPortalData,
  filterRaportRowsByDeleted,
  setActiveGuruPin,
} from './services/gasApi';
import {
  AdministrasiDocItem,
  AppView,
  GasingSoalItem,
  GuruSession,
  HasilGasingItem,
  LogEvaluasiItem,
  MateriItem,
  PengaturanData,
  PortalData,
  RaportRow,
  SoalItem,
  SyncStatus,
  ToastMessage,
} from './types';

const INITIAL_DATA: PortalData = {
  pengaturan: {
    PIN_GURU: '',
    KKTP: 75,
    TOKEN_GLOBAL: '',
    NAMA_KEPSEK: '',
    NIP_KEPSEK: '',
    NAMA_GURU: '',
    NIP_GURU: '',
    KEAMANAN_KETAT: true,
    SEMBUNYIKAN_HASIL_GASING: true,
  },
  siswa: [],
  logEvaluasi: [],
  hasilGasing: [],
  administrasi: [],
  raportSem1: [],
  raportSem2: [],
  materi: [],
  soal: [],
  gasingSoal: [],
  daftarMapel: DEFAULT_MAPEL_LIST,
};

const VIEW_BACKGROUNDS: Record<AppView, string> = {
  beranda: 'bg-pastel-beranda',
  belajar: 'bg-pastel-belajar',
  evaluasi: 'bg-pastel-evaluasi',
  gasing: 'bg-pastel-gasing',
  guru: 'bg-pastel-guru',
};

interface HistoryEntry {
  view: AppView;
  guruArea: GuruArea;
}

function buildInitialHistory(): HistoryEntry[] {
  const initialView = resolveViewFromLocation();
  if (initialView === 'beranda') {
    return [{ view: 'beranda', guruArea: 'hub' }];
  }
  return [
    { view: 'beranda', guruArea: 'hub' },
    { view: initialView, guruArea: 'hub' },
  ];
}

export default function App() {
  const [history, setHistory] = useState<HistoryEntry[]>(buildInitialHistory);
  const currentEntry = history[history.length - 1];
  const activeView = currentEntry.view;
  const guruArea = currentEntry.guruArea;

  const [data, setData] = useState<PortalData>(INITIAL_DATA);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('syncing');
  const [lastSyncText, setLastSyncText] = useState<string>('');
  const [guruUnlocked, setGuruUnlocked] = useState(false);
  const [guruSession, setGuruSession] = useState<GuruSession | null>(null);
  const [examLocked, setExamLocked] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback(
    (type: ToastMessage['type'], title: string, description?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, type, title, description }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 5000);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshData = useCallback(
    async (silent = true) => {
      setSyncStatus('syncing');
      try {
        const fresh = await fetchAllPortalData();
        setData(fresh);
        setSyncStatus('connected');
        setLastSyncText(
          new Date().toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
          })
        );
        if (!silent) {
          notify('success', 'Data berhasil disegarkan', 'Seluruh data terbaru telah dimuat.');
        }
      } catch (err) {
        setSyncStatus('error');
        if (!silent) {
          notify(
            'error',
            'Gagal menyegarkan data',
            err instanceof Error ? err.message : 'Periksa koneksi ke Google Apps Script.'
          );
        }
      }
    },
    [notify]
  );

  useEffect(() => {
    refreshData(true);
  }, [refreshData]);

  // Automatic background sync every 60s when not in active exam
  useEffect(() => {
    if (examLocked) return;
    const timer = window.setInterval(() => {
      refreshData(true);
    }, 60000);
    return () => window.clearInterval(timer);
  }, [examLocked, refreshData]);

  // Sync active view when browser URL changes (back/forward or hashchange)
  useEffect(() => {
    const handleUrlChange = () => {
      const nextView = resolveViewFromLocation();
      if (examLocked) {
        syncBrowserUrl(activeView, 'replace');
        return;
      }
      setHistory((prev) => {
        const last = prev[prev.length - 1];
        if (last.view === nextView) return prev;
        if (nextView === 'beranda') {
          return [{ view: 'beranda', guruArea: 'hub' }];
        }
        return [...prev, { view: nextView, guruArea: 'hub' }];
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    window.addEventListener('popstate', handleUrlChange);
    window.addEventListener('hashchange', handleUrlChange);
    return () => {
      window.removeEventListener('popstate', handleUrlChange);
      window.removeEventListener('hashchange', handleUrlChange);
    };
  }, [activeView, examLocked]);

  const handleMateriChange = useCallback(
    (updater: MateriItem[] | ((prev: MateriItem[]) => MateriItem[])) => {
      setData((prev) => ({
        ...prev,
        materi: typeof updater === 'function' ? updater(prev.materi) : updater,
      }));
    },
    []
  );

  const handleSoalChange = useCallback(
    (updater: SoalItem[] | ((prev: SoalItem[]) => SoalItem[])) => {
      setData((prev) => ({
        ...prev,
        soal: typeof updater === 'function' ? updater(prev.soal) : updater,
      }));
    },
    []
  );

  const handleAdministrasiChange = useCallback(
    (updater: AdministrasiDocItem[] | ((prev: AdministrasiDocItem[]) => AdministrasiDocItem[])) => {
      setData((prev) => ({
        ...prev,
        administrasi: typeof updater === 'function' ? updater(prev.administrasi) : updater,
      }));
    },
    []
  );

  const handlePengaturanChange = useCallback((patch: Partial<PengaturanData>) => {
    setData((prev) => ({
      ...prev,
      pengaturan: {
        ...prev.pengaturan,
        ...patch,
      },
    }));
  }, []);

  const handleGasingSoalChange = useCallback(
    (updater: GasingSoalItem[] | ((prev: GasingSoalItem[]) => GasingSoalItem[])) => {
      setData((prev) => ({
        ...prev,
        gasingSoal: typeof updater === 'function' ? updater(prev.gasingSoal) : updater,
      }));
    },
    []
  );

  const handleLogEvaluasiChange = useCallback(
    (updater: LogEvaluasiItem[] | ((prev: LogEvaluasiItem[]) => LogEvaluasiItem[])) => {
      setData((prev) => {
        const rawNextLogs = typeof updater === 'function' ? updater(prev.logEvaluasi) : updater;
        const nextLogs = deduplicateLogEvaluasi(rawNextLogs);
        return {
          ...prev,
          logEvaluasi: nextLogs,
          raportSem1: filterRaportRowsByDeleted(
            'raportSem1',
            buildRaportRowsFromEvaluasi(nextLogs, 'Semester 1', prev.daftarMapel, prev.siswa)
          ),
          raportSem2: filterRaportRowsByDeleted(
            'raportSem2',
            buildRaportRowsFromEvaluasi(nextLogs, 'Semester 2', prev.daftarMapel, prev.siswa)
          ),
        };
      });
    },
    []
  );

  const handleHasilGasingChange = useCallback(
    (updater: HasilGasingItem[] | ((prev: HasilGasingItem[]) => HasilGasingItem[])) => {
      setData((prev) => ({
        ...prev,
        hasilGasing: typeof updater === 'function' ? updater(prev.hasilGasing) : updater,
      }));
    },
    []
  );

  const handleRaportSem1Change = useCallback(
    (updater: RaportRow[] | ((prev: RaportRow[]) => RaportRow[])) => {
      setData((prev) => ({
        ...prev,
        raportSem1: typeof updater === 'function' ? updater(prev.raportSem1) : updater,
      }));
    },
    []
  );

  const handleRaportSem2Change = useCallback(
    (updater: RaportRow[] | ((prev: RaportRow[]) => RaportRow[])) => {
      setData((prev) => ({
        ...prev,
        raportSem2: typeof updater === 'function' ? updater(prev.raportSem2) : updater,
      }));
    },
    []
  );

  const handleNavigate = (view: AppView) => {
    if (examLocked) return;
    if (view === 'beranda') {
      setHistory([{ view: 'beranda', guruArea: 'hub' }]);
    } else {
      setHistory((prev) => {
        const last = prev[prev.length - 1];
        if (last.view === view && last.guruArea === 'hub') return prev;
        return [...prev, { view, guruArea: 'hub' }];
      });
    }
    syncBrowserUrl(view, 'push');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleGuruAreaChange = (nextArea: GuruArea) => {
    setHistory((prev) => {
      const last = prev[prev.length - 1];
      if (last.view === 'guru' && last.guruArea === nextArea) return prev;
      if (nextArea === 'hub' && last.view === 'guru' && last.guruArea !== 'hub') {
        return [...prev, { view: 'guru', guruArea: 'hub' }];
      }
      return [...prev, { view: 'guru', guruArea: nextArea }];
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const canGoBack = activeView !== 'beranda' && history.length > 1 && !examLocked;
  const isGuruMapelActive = activeView === 'guru' && guruSession?.role === 'GURU_MAPEL';

  const handleGoBack = () => {
    if (!canGoBack) return;
    const nextHistory = history.length > 1 ? history.slice(0, -1) : history;
    const nextView = nextHistory[nextHistory.length - 1]?.view ?? 'beranda';
    setHistory(nextHistory);
    syncBrowserUrl(nextView, 'replace');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div
      className={`min-h-screen flex flex-col bg-pastel-canvas ${
        isGuruMapelActive ? 'bg-pastel-guru-mapel theme-guru-mapel' : VIEW_BACKGROUNDS[activeView]
      }`}
    >
      {!examLocked && (
        <TopBar
          activeView={activeView}
          onNavigate={handleNavigate}
          onRefresh={() => refreshData(false)}
          syncStatus={syncStatus}
          lastSyncText={lastSyncText}
          examLocked={examLocked}
          warmTheme={isGuruMapelActive}
        />
      )}

      <main className="flex-1">
        <div key={activeView} className="animate-view-enter">
          {activeView === 'beranda' && <HomeView onNavigate={handleNavigate} onNotify={notify} />}

          {activeView === 'belajar' && (
            <RuangBelajarView
              materi={data.materi}
              daftarMapel={data.daftarMapel}
              onRefreshMateri={handleMateriChange}
              onNotify={notify}
            />
          )}

          {activeView === 'evaluasi' && (
            <EvaluasiView
              soal={data.soal}
              logEvaluasi={data.logEvaluasi}
              pengaturan={data.pengaturan}
              daftarMapel={data.daftarMapel}
              onExamLockChange={setExamLocked}
              onLogEvaluasiChange={handleLogEvaluasiChange}
              onRefreshData={() => refreshData(true)}
              onNotify={notify}
            />
          )}

          {activeView === 'gasing' && (
            <GasingView
              gasingSoal={data.gasingSoal}
              hasilGasing={data.hasilGasing}
              pengaturan={data.pengaturan}
              onRefreshData={() => refreshData(true)}
              onNotify={notify}
            />
          )}

          {activeView === 'guru' && (
            <PanelGuruView
              data={data}
              isUnlocked={guruUnlocked}
              guruSession={guruSession}
              guruArea={guruArea}
              onGuruAreaChange={handleGuruAreaChange}
              onUnlockChange={(unlocked) => {
                setGuruUnlocked(unlocked);
                if (!unlocked) {
                  setGuruSession(null);
                  setActiveGuruPin('');
                }
              }}
              onGuruSessionChange={(session) => {
                setGuruSession(session);
                setActiveGuruPin(session?.pin || '');
                setGuruUnlocked(Boolean(session));
              }}
              onPengaturanChange={handlePengaturanChange}
              onMateriChange={handleMateriChange}
              onSoalChange={handleSoalChange}
              onAdministrasiChange={handleAdministrasiChange}
              onGasingSoalChange={handleGasingSoalChange}
              onLogEvaluasiChange={handleLogEvaluasiChange}
              onHasilGasingChange={handleHasilGasingChange}
              onRaportSem1Change={handleRaportSem1Change}
              onRaportSem2Change={handleRaportSem2Change}
              onRefreshData={() => refreshData(true)}
              onNotify={notify}
            />
          )}
        </div>
      </main>

      {canGoBack && (
        <button
          type="button"
          onClick={handleGoBack}
          className={`no-print fixed bottom-5 left-5 z-40 inline-flex items-center gap-2.5 px-5 py-3 text-xs sm:text-sm font-bold backdrop-blur-md border shadow-[0_12px_28px_-6px_rgba(15,23,42,0.24),0_4px_10px_-2px_rgba(15,23,42,0.1)] rounded-full hover:-translate-y-0.5 hover:shadow-[0_16px_32px_-6px_rgba(15,23,42,0.34)] active:scale-[0.98] ui-smooth ${
            isGuruMapelActive
              ? 'text-amber-950 bg-amber-50/95 border-amber-300 hover:bg-orange-600 hover:text-white hover:border-transparent'
              : 'text-[#0F172A] bg-white/95 border-[#CBD5E1] hover:bg-[#0F172A] hover:text-white hover:border-transparent'
          }`}
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Kembali ke Halaman Sebelumnya</span>
        </button>
      )}

      {!examLocked && (
        <footer
          className={`no-print border-t backdrop-blur-xs mt-10 ${
            isGuruMapelActive
              ? 'border-amber-200/90 bg-amber-50/70'
              : 'border-slate-200/60 bg-white/50'
          }`}
        >
          <div
            className={`max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 text-center text-xs ${
              isGuruMapelActive ? 'text-amber-900/80' : 'text-slate-600'
            }`}
          >
            © I G N Pt. Angga Pr.
          </div>
        </footer>
      )}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
