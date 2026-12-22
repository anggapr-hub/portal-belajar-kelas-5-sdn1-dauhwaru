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
      className={`no-print sticky top-0 z-40 overflow-x-clip border-b shadow-[0_4px_18px_-6px_rgba(15,23,42,0.22)] ${
        warmTheme
          ? 'bg-[#134E4A] border-[#0F766E]'
          : 'bg-[#0F172A] border-[#1E293B]'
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
            className={`lg:hidden shrink-0 p-2 rounded-xl border shadow-[0_2px_6px_rgba(15,23,42,0.18)] ui-smooth disabled:opacity-50 ${
              warmTheme
                ? 'border-[#0F766E] bg-[#115E59] text-white hover:bg-[#0F766E]'
                : 'border-[#334155] bg-[#1E293B] text-white hover:bg-[#334155]'
            }`}
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={() => handleNav('beranda')}
            disabled={examLocked}
            className={`inline-flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1 lg:flex-initial text-sm sm:text-lg font-bold tracking-tight text-white whitespace-nowrap lg:shrink-0 text-left focus-visible:outline-2 focus-visible:outline-offset-4 rounded ui-smooth hover:opacity-90 disabled:opacity-60 ${
              warmTheme ? 'focus-visible:outline-[#0F766E]' : 'focus-visible:outline-[#2563EB]'
            }`}
          >
            <img
              src="/assets/aistudio/LOGO_SDN_1_DAUH_WARU_7d80db6c.png"
              alt="Logo SD Negeri 1 Dauh Waru"
              className="w-7 h-7 sm:w-8 sm:h-8 object-contain shrink-0 rounded-full bg-white/95 p-0.5"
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
                      ? 'text-white focus-visible:outline-[#0F766E]'
                      : 'text-[#CCFBF1]/85 hover:text-white focus-visible:outline-[#0F766E]'
                    : isActive
                    ? 'text-white focus-visible:outline-[#2563EB]'
                    : 'text-[#CBD5E1] hover:text-white focus-visible:outline-[#2563EB]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className={`absolute inset-x-0 -bottom-[13px] h-0.5 rounded-full ${
                      warmTheme ? 'bg-[#0F766E]' : 'bg-[#2563EB]'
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
                ? 'bg-[#0F766E] hover:bg-[#115E59] border-[#0F766E]/60 focus-visible:outline-[#0F766E]'
                : 'bg-[#2563EB] hover:bg-[#1D4ED8] border-[#1D4ED8] focus-visible:outline-[#2563EB]'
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
              ? 'border-[#0F766E] bg-[#115E59]'
              : 'border-[#1E293B] bg-[#0F172A]'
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
                      ? 'bg-[#0F766E] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(15,118,110,0.35)]'
                      : 'bg-[#2563EB] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(37,99,235,0.35)]'
                    : warmTheme
                    ? 'bg-[#134E4A] text-[#F4F7F6] border-[#0F766E] hover:bg-[#0F766E]'
                    : 'bg-[#1E293B] text-[#F1F5F9] border-[#334155] hover:bg-[#334155]'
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
            ? 'border-[#D8E2DF] bg-[#F4F7F6]'
            : 'border-[#CBD5E1] bg-[#FFFFFF]'
        }`}
      >
        <div
          className={`max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
            warmTheme ? 'text-[#52606D]' : 'text-[#475569]'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span
              aria-hidden="true"
              className={`w-2 h-2 rounded-full shrink-0 ${
                syncStatus === 'connected'
                  ? 'bg-[#059669]'
                  : syncStatus === 'syncing'
                  ? 'bg-[#D97706]'
                  : 'bg-[#DC2626]'
              }`}
            />
            <span className={`font-semibold truncate ${warmTheme ? 'text-[#1E293B]' : 'text-[#0F172A]'}`}>
              {syncStatus === 'error'
                ? 'Koneksi tertunda · Gunakan Segarkan Data'
                : syncStatus === 'syncing'
                ? 'Menyegarkan data...'
                : 'Terhubung · Cache Aktif'}
            </span>
          </div>
          <span className={`font-medium tabular-nums shrink-0 whitespace-nowrap ${warmTheme ? 'text-[#52606D]' : 'text-[#475569]'}`}>
            Portal Kelas 5{lastSyncText ? ` · Pembaruan ${lastSyncText}` : ''}
          </span>
        </div>
      </div>
    </div>
  );
};
