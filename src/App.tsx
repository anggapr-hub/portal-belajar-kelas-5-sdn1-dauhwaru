import { useCallback, useRef, useState, useEffect } from 'react';
import { ArrowLeft } from 'lucide-react';
import { EvaluasiView } from './components/EvaluasiView';
import { GasingView } from './components/GasingView';
import { HomeView } from './components/HomeView';
import { RuangBelajarView } from './components/RuangBelajarView';
import { SupervisiView } from './components/SupervisiView';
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
import { sortMateriList } from './utils/materiFormat';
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
  supervisi: 'bg-pastel-beranda',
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

const PORTAL_CACHE_KEY = 'sdn1dw_portal_data_cache_v1';

function computePortalSignature(portal: PortalData): string {
  const str = JSON.stringify(portal);
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${str.length}:${(hash >>> 0).toString(16)}`;
}

function readCachedPortalData(): PortalData | null {
  try {
    const raw = window.localStorage.getItem(PORTAL_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PortalData>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      ...INITIAL_DATA,
      ...parsed,
      pengaturan: { ...INITIAL_DATA.pengaturan, ...(parsed.pengaturan || {}) },
      siswa: Array.isArray(parsed.siswa) ? parsed.siswa : [],
      logEvaluasi: Array.isArray(parsed.logEvaluasi) ? parsed.logEvaluasi : [],
      hasilGasing: Array.isArray(parsed.hasilGasing) ? parsed.hasilGasing : [],
      administrasi: Array.isArray(parsed.administrasi) ? parsed.administrasi : [],
      raportSem1: Array.isArray(parsed.raportSem1) ? parsed.raportSem1 : [],
      raportSem2: Array.isArray(parsed.raportSem2) ? parsed.raportSem2 : [],
      materi: Array.isArray(parsed.materi) ? parsed.materi : [],
      soal: Array.isArray(parsed.soal) ? parsed.soal : [],
      gasingSoal: Array.isArray(parsed.gasingSoal) ? parsed.gasingSoal : [],
      daftarMapel:
        Array.isArray(parsed.daftarMapel) && parsed.daftarMapel.length > 0
          ? parsed.daftarMapel
          : DEFAULT_MAPEL_LIST,
    };
  } catch {
    return null;
  }
}

function writeCachedPortalData(portal: PortalData): void {
  try {
    window.localStorage.setItem(PORTAL_CACHE_KEY, JSON.stringify(portal));
  } catch {
    // Ignore storage quota errors silently
  }
}

export default function App() {
  const [history, setHistory] = useState<HistoryEntry[]>(buildInitialHistory);
  const currentEntry = history[history.length - 1];
  const activeView = currentEntry.view;
  const guruArea = currentEntry.guruArea;

  const initialCacheRef = useRef<{ data: PortalData; hasCache: boolean; sig: string } | null>(null);
  if (initialCacheRef.current === null) {
    const cached = readCachedPortalData();
    const bootData = cached || INITIAL_DATA;
    initialCacheRef.current = {
      data: bootData,
      hasCache: Boolean(cached),
      sig: cached ? computePortalSignature(cached) : '',
    };
  }

  const [data, setData] = useState<PortalData>(initialCacheRef.current.data);
  const dataSigRef = useRef<string>(initialCacheRef.current.sig);
  const hasLoadedRef = useRef<boolean>(initialCacheRef.current.hasCache);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(
    initialCacheRef.current.hasCache ? 'connected' : 'connected'
  );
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
      if (!silent) {
        setSyncStatus('syncing');
      }
      try {
        const fresh = await fetchAllPortalData();
        const nextSig = computePortalSignature(fresh);
        const changed = nextSig !== dataSigRef.current;

        if (changed) {
          dataSigRef.current = nextSig;
          setData(fresh);
          writeCachedPortalData(fresh);
          setLastSyncText(
            new Date().toLocaleTimeString('id-ID', {
              hour: '2-digit',
              minute: '2-digit',
            })
          );
        } else if (!silent) {
          setLastSyncText(
            new Date().toLocaleTimeString('id-ID', {
              hour: '2-digit',
              minute: '2-digit',
            })
          );
        }

        hasLoadedRef.current = true;
        setSyncStatus('connected');

        if (!silent) {
          notify(
            'success',
            changed ? 'Data berhasil disegarkan' : 'Data sudah mutakhir',
            changed
              ? 'Seluruh data terbaru telah dimuat.'
              : 'Tidak ada perubahan baru dari server.'
          );
        }
      } catch (err) {
        if (!silent || !hasLoadedRef.current) {
          setSyncStatus('error');
        }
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
        materi: sortMateriList(typeof updater === 'function' ? updater(prev.materi) : updater),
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
    setData((prev) => {
      const next: PortalData = {
        ...prev,
        pengaturan: {
          ...prev.pengaturan,
          ...patch,
        },
      };
      writeCachedPortalData(next);
      return next;
    });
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

  const canGoBack =
    activeView !== 'beranda' && activeView !== 'supervisi' && history.length > 1 && !examLocked;
  const showFloatingBack = canGoBack;
  const isGuruMapelActive = activeView === 'guru' && guruSession?.role === 'GURU_MAPEL';
  const [isBackIdle, setIsBackIdle] = useState(false);
  const backIdleTimerRef = useRef<number | null>(null);

  const wakeBackButton = useCallback(() => {
    setIsBackIdle(false);
    if (backIdleTimerRef.current !== null) {
      window.clearTimeout(backIdleTimerRef.current);
    }
    backIdleTimerRef.current = window.setTimeout(() => {
      setIsBackIdle(true);
    }, 4000);
  }, []);

  useEffect(() => {
    if (!showFloatingBack) {
      if (backIdleTimerRef.current !== null) {
        window.clearTimeout(backIdleTimerRef.current);
        backIdleTimerRef.current = null;
      }
      setIsBackIdle(false);
      return;
    }

    wakeBackButton();
    const handleActivity = () => wakeBackButton();
    window.addEventListener('scroll', handleActivity, { passive: true });
    window.addEventListener('pointermove', handleActivity, { passive: true });
    window.addEventListener('touchstart', handleActivity, { passive: true });
    window.addEventListener('pointerdown', handleActivity, { passive: true });
    window.addEventListener('focus', handleActivity, true);

    return () => {
      if (backIdleTimerRef.current !== null) {
        window.clearTimeout(backIdleTimerRef.current);
        backIdleTimerRef.current = null;
      }
      window.removeEventListener('scroll', handleActivity);
      window.removeEventListener('pointermove', handleActivity);
      window.removeEventListener('touchstart', handleActivity);
      window.removeEventListener('pointerdown', handleActivity);
      window.removeEventListener('focus', handleActivity, true);
    };
  }, [showFloatingBack, wakeBackButton]);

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
      {!examLocked && activeView !== 'supervisi' && (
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

          {activeView === 'supervisi' && (
            <SupervisiView pengaturan={data.pengaturan} siswa={data.siswa} onNotify={notify} />
          )}
        </div>
      </main>

      {showFloatingBack && (
        <button
          type="button"
          onClick={handleGoBack}
          onMouseEnter={wakeBackButton}
          onFocus={wakeBackButton}
          onTouchStart={wakeBackButton}
          onPointerDown={wakeBackButton}
          className={`no-print fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] left-[max(1.25rem,env(safe-area-inset-left))] z-40 inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold text-[#0F172A] bg-white/95 backdrop-blur-md border border-[#CBD5E1] shadow-[0_12px_28px_-6px_rgba(15,23,42,0.22),0_4px_10px_-2px_rgba(15,23,42,0.08)] rounded-full hover:bg-[#0F172A] hover:text-white hover:border-transparent active:scale-[0.98] transition-opacity duration-200 ${
            isBackIdle ? 'opacity-0 pointer-events-none' : 'opacity-100 pointer-events-auto'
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
