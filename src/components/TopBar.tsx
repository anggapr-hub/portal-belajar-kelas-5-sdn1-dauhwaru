import React, { useState } from 'react';
import { Menu, RefreshCw, X } from 'lucide-react';
import { AppView, SyncStatus } from '../types';

interface TopBarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  onRefresh: () => void;
  syncStatus: SyncStatus;
  lastSyncText: string;
  examLocked?: boolean;
  warmTheme?: boolean;
}

const NAV_ITEMS: Array<{ id: AppView; label: string }> = [
  { id: 'beranda', label: 'Beranda' },
  { id: 'belajar', label: 'Ruang Belajar' },
  { id: 'evaluasi', label: 'Evaluasi' },
  { id: 'gasing', label: 'Matematika GASING' },
  { id: 'guru', label: 'Panel Guru' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  onNavigate,
  onRefresh,
  syncStatus,
  lastSyncText,
  examLocked = false,
  warmTheme = false,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleNav = (id: AppView) => {
    if (examLocked) return;
    setMobileMenuOpen(false);
    onNavigate(id);
  };

  return (
    <div
      className={`no-print sticky top-0 z-40 overflow-x-clip backdrop-blur-md border-b shadow-[0_4px_18px_-6px_rgba(15,23,42,0.08)] ${
        warmTheme
          ? 'bg-[#fffbeb]/92 border-amber-300/80'
          : 'bg-white/88 border-slate-200/80'
      }`}
    >
      {/* Strict 3-zone top bar */}
      <header className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4 lg:gap-8">
        {/* Zone 1: Left group with mobile menu toggle + school logo & title */}
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1 lg:flex-initial">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            disabled={examLocked}
            aria-label={mobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
            className={`lg:hidden shrink-0 p-2 rounded-xl border shadow-[0_2px_6px_rgba(15,23,42,0.06)] ui-smooth disabled:opacity-50 ${
              warmTheme
                ? 'border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100'
                : 'border-[#CBD5E1] bg-white text-[#334155] hover:bg-slate-50'
            }`}
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={() => handleNav('beranda')}
            disabled={examLocked}
            className="inline-flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1 lg:flex-initial text-sm sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap lg:shrink-0 text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-600 rounded ui-smooth hover:opacity-85 disabled:opacity-60"
          >
            <img
              src="/assets/aistudio/LOGO_SDN_1_DAUH_WARU_7d80db6c.png"
              alt="Logo SD Negeri 1 Dauh Waru"
              className="w-7 h-7 sm:w-8 sm:h-8 object-contain shrink-0"
            />
            <span className="truncate">SD NEGERI 1 DAUH WARU</span>
          </button>
        </div>

        {/* Zone 2: Concise single-line navigation links */}
        <nav aria-label="Navigasi utama" className="hidden lg:flex items-center gap-6">
          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={examLocked}
                onClick={() => handleNav(item.id)}
                className={`relative py-2 text-sm font-semibold whitespace-nowrap shrink-0 ui-smooth focus-visible:outline-2 focus-visible:outline-offset-4 rounded disabled:opacity-50 ${
                  warmTheme
                    ? isActive
                      ? 'text-[#C2410C] focus-visible:outline-[#EA580C]'
                      : 'text-amber-950/75 hover:text-[#9A3412] focus-visible:outline-[#EA580C]'
                    : isActive
                    ? 'text-[#2563EB] focus-visible:outline-[#2563EB]'
                    : 'text-[#475569] hover:text-[#0F172A] focus-visible:outline-[#2563EB]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className={`absolute inset-x-0 -bottom-[13px] h-0.5 rounded-full ${
                      warmTheme ? 'bg-[#EA580C]' : 'bg-[#2563EB]'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            disabled={syncStatus === 'syncing' || examLocked}
            aria-label="Segarkan Data"
            className={`btn-depth inline-flex items-center gap-1.5 sm:gap-2 px-2.5 py-1.5 sm:px-4 sm:py-2 text-xs sm:text-sm font-bold text-white border rounded-xl whitespace-nowrap shrink-0 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 ${
              warmTheme
                ? 'bg-[#C2410C] hover:bg-[#9A3412] border-[#9A3412] focus-visible:outline-[#C2410C]'
                : 'bg-[#0F172A] hover:bg-[#1E293B] border-[#0F172A] focus-visible:outline-[#0F172A]'
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
            <span className="sm:hidden">Segarkan</span>
            <span className="hidden sm:inline">Segarkan Data</span>
          </button>
        </div>
      </header>

      {/* Mobile navigation drawer */}
      {mobileMenuOpen && !examLocked && (
        <nav
          aria-label="Navigasi seluler"
          className={`lg:hidden border-t px-4 py-3 flex flex-col gap-1.5 ${
            warmTheme
              ? 'border-amber-200 bg-[#fffbeb]/98'
              : 'border-slate-200 bg-white/95'
          }`}
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`w-full text-left px-3.5 py-2.5 rounded-xl text-sm font-semibold border ui-smooth whitespace-nowrap ${
                  isActive
                    ? warmTheme
                      ? 'bg-[#EA580C] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(234,88,12,0.3)]'
                      : 'bg-[#2563EB] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(15,23,42,0.22)]'
                    : warmTheme
                    ? 'bg-[#fffdf5] text-amber-950 border-amber-200 shadow-[0_2px_6px_rgba(180,83,9,0.06)] hover:bg-amber-50'
                    : 'bg-white text-[#334155] border-[#CBD5E1] shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:bg-slate-50'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      )}

      {/* Live backend connection bar */}
      <div
        className={`border-t ${
          warmTheme
            ? 'border-amber-200/80 bg-[#fef3c7]/55'
            : 'border-slate-200/60 bg-white/60'
        }`}
      >
        <div
          className={`max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
            warmTheme ? 'text-amber-950/80' : 'text-slate-600'
          }`}
        >
          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className={`w-2 h-2 rounded-full ${
                syncStatus === 'connected'
                  ? 'bg-emerald-600'
                  : syncStatus === 'syncing'
                  ? 'bg-amber-500 animate-pulse'
                  : 'bg-rose-600'
              }`}
            />
            <span className={`font-semibold ${warmTheme ? 'text-amber-950' : 'text-slate-700'}`}>
              {syncStatus === 'connected'
                ? 'Terhubung · Sinkron Otomatis'
                : syncStatus === 'syncing'
                ? 'Menyinkronkan data dengan server...'
                : 'Koneksi tertunda · Gunakan Segarkan Data'}
            </span>
          </div>
          <span className={`font-medium tabular-nums ${warmTheme ? 'text-amber-900/80' : 'text-slate-600'}`}>
            Portal Kelas 5{lastSyncText ? ` · Pembaruan ${lastSyncText}` : ''}
          </span>
        </div>
      </div>
    </div>
  );
};
