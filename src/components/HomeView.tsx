import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, BookOpen, Check, GraduationCap, Link2, Lock } from 'lucide-react';
import { buildMenuUrl } from '../services/deepLink';
import { AppView, ToastMessage } from '../types';

interface HomeViewProps {
  onNavigate: (view: AppView) => void;
  onNotify?: (type: ToastMessage['type'], title: string, description?: string) => void;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export const HomeView: React.FC<HomeViewProps> = ({ onNavigate, onNotify }) => {
  const [copiedView, setCopiedView] = useState<AppView | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleCopyCardLink = async (view: AppView, label: string) => {
    const shareUrl = buildMenuUrl(view);
    const ok = await copyTextToClipboard(shareUrl);
    if (ok) {
      setCopiedView(view);
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        setCopiedView((prev) => (prev === view ? null : prev));
      }, 2200);
      onNotify?.(
        'success',
        `Link ${label} disalin`,
        'Siap dibagikan ke WhatsApp siswa atau rekan guru.'
      );
    } else {
      onNotify?.(
        'error',
        'Gagal menyalin link',
        'Izinkan akses papan klip di peramban lalu coba lagi.'
      );
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-14">
      {/* Centered 2-line Hero Title (Bebas Neue, no logo/school badge above) + Justified Intro Paragraph */}
      <section className="max-w-5xl mx-auto text-center mb-11 sm:mb-13">
        <h1 className="font-hero-bebas text-3xl sm:text-5xl lg:text-[3.5rem] text-[#0F172A] leading-[1.08] mb-5">
          <span className="block">Selamat Datang di Portal Belajar Kelas 5</span>
          <span className="block mt-1">dan Administrasi Guru</span>
        </h1>

        <p
          lang="id"
          className="max-w-[720px] mx-auto text-sm sm:text-[15.5px] font-normal text-[#334155] leading-[1.7] text-justify hyphens-auto"
        >
          Jelajahi materi pembelajaran tiap semester dengan mudah, ikuti evaluasi harian maupun ujian
          dengan penuh percaya diri, asah ketangkasan berhitung cepat lewat Matematika GASING, serta
          kelola administrasi dan rekap nilai kelas secara terpadu melalui Panel Guru.
        </p>
      </section>

      {/* 2x2 Color-Coded Menu Cards harmonized with fresh aqua/sky palette */}
      <section aria-label="Menu Utama Portal" className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
        {/* 1. Masuk Ruang Belajar — Putih bersih (#FFFFFF / #D8E2DF / aksen #0F766E) */}
        <div className="group relative ui-smooth text-left rounded-2xl bg-[#FFFFFF] border border-[#D8E2DF] text-[#1E293B] px-6 py-5 sm:px-7 sm:py-6 shadow-[0_6px_18px_-8px_rgba(19,78,74,0.12)] hover:-translate-y-[3px] hover:border-[#0F766E] hover:shadow-[0_12px_24px_-8px_rgba(15,118,110,0.2)] active:scale-[0.985]">
          <button
            type="button"
            onClick={() => onNavigate('belajar')}
            aria-label="Buka Masuk Ruang Belajar"
            className="absolute inset-0 z-0 rounded-2xl cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F766E]"
          />
          <div className="relative z-10 pointer-events-none flex items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-13 h-13 rounded-2xl bg-[#0F766E] text-white shadow-[0_8px_16px_-6px_rgba(15,118,110,0.34)] flex items-center justify-center shrink-0">
                <BookOpen className="w-6 h-6 text-white" />
              </div>
              <div className="min-w-0">
                <h2 className="text-lg sm:text-xl font-bold text-[#1E293B] leading-tight">
                  Masuk Ruang Belajar
                </h2>
                <p className="text-xs sm:text-sm text-[#52606D] mt-1 truncate">
                  Materi, video &amp; dokumen Semester 1–2
                </p>
                <div className="mt-2.5">
                  <button
                    type="button"
                    onClick={() => handleCopyCardLink('belajar', 'Ruang Belajar')}
                    title="Salin tautan langsung Ruang Belajar"
                    className="relative z-20 pointer-events-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#FFFFFF] hover:bg-[#F8FAFC] text-[#0F172A] border border-[#CBD5E1] shadow-xs ui-smooth cursor-pointer"
                  >
                    {copiedView === 'belajar' ? (
                      <>
                        <Check className="w-3 h-3 text-[#047857]" />
                        <span>Tersalin!</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="w-3 h-3" />
                        <span>Salin Link</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
            <div className="w-9 h-9 rounded-full bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center shrink-0 group-hover:bg-[#0F766E] group-hover:text-white ui-smooth">
              <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 ui-smooth" />
            </div>
          </div>
        </div>

        {/* 2. Evaluasi — Putih bersih (#FFFFFF / #D8E2DF / aksen #0F766E) */}
        <div className="group relative ui-smooth text-left rounded-2xl bg-[#FFFFFF] border border-[#D8E2DF] text-[#1E293B] px-6 py-5 sm:px-7 sm:py-6 shadow-[0_6px_18px_-8px_rgba(19,78,74,0.12)] hover:-translate-y-[3px] hover:border-[#0F766E] hover:shadow-[0_12px_24px_-8px_rgba(15,118,110,0.2)] active:scale-[0.985]">
          <button
            type="button"
            onClick={() => onNavigate('evaluasi')}
            aria-label="Buka Evaluasi"
            className="absolute inset-0 z-0 rounded-2xl cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F766E]"
          />
          <div className="relative z-10 pointer-events-none flex items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-13 h-13 rounded-2xl bg-[#0F766E] text-white shadow-[0_8px_16px_-6px_rgba(15,118,110,0.34)] flex items-center justify-center shrink-0">
                <GraduationCap className="w-6 h-6 text-white" />
              </div>
              <div className="min-w-0">
                <h2 className="text-lg sm:text-xl font-bold text-[#1E293B] leading-tight">Evaluasi</h2>
                <p className="text-xs sm:text-sm text-[#52606D] mt-1 truncate">
                  Kerjakan UH, STS, SAS, SAT &amp; cek nilai
                </p>
                <div className="mt-2.5">
                  <button
                    type="button"
                    onClick={() => handleCopyCardLink('evaluasi', 'Evaluasi')}
                    title="Salin tautan langsung Evaluasi"
                    className="relative z-20 pointer-events-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#FFFFFF] hover:bg-[#F8FAFC] text-[#0F172A] border border-[#CBD5E1] shadow-xs ui-smooth cursor-pointer"
                  >
                    {copiedView === 'evaluasi' ? (
                      <>
                        <Check className="w-3 h-3 text-[#047857]" />
                        <span>Tersalin!</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="w-3 h-3" />
                        <span>Salin Link</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
            <div className="w-9 h-9 rounded-full bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center shrink-0 group-hover:bg-[#0F766E] group-hover:text-white ui-smooth">
              <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 ui-smooth" />
            </div>
          </div>
        </div>

        {/* 3. Matematika GASING — Putih bersih (#FFFFFF / #D8E2DF / aksen #0F766E) */}
        <div className="group relative ui-smooth text-left rounded-2xl bg-[#FFFFFF] border border-[#D8E2DF] text-[#1E293B] px-6 py-5 sm:px-7 sm:py-6 shadow-[0_6px_18px_-8px_rgba(19,78,74,0.12)] hover:-translate-y-[3px] hover:border-[#0F766E] hover:shadow-[0_12px_24px_-8px_rgba(15,118,110,0.2)] active:scale-[0.985]">
          <button
            type="button"
            onClick={() => onNavigate('gasing')}
            aria-label="Buka Matematika GASING"
            className="absolute inset-0 z-0 rounded-2xl cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F766E]"
          />
          <div className="relative z-10 pointer-events-none flex items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-13 h-13 rounded-2xl bg-white border-2 border-[#0F766E] p-1 shadow-[0_8px_16px_-6px_rgba(15,118,110,0.28)] flex items-center justify-center shrink-0 overflow-hidden">
                <img
                  src="/assets/aistudio/Logo_Gasing_4cf24f85.jpg"
                  alt="Logo Matematika GASING"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="min-w-0">
                <h2 className="text-lg sm:text-xl font-bold text-[#1E293B] leading-tight">
                  Matematika GASING
                </h2>
                <p className="text-xs sm:text-sm text-[#52606D] mt-1 truncate">
                  Latihan berhitung, unggah foto &amp; cek nilai
                </p>
                <div className="mt-2.5">
                  <button
                    type="button"
                    onClick={() => handleCopyCardLink('gasing', 'Matematika GASING')}
                    title="Salin tautan langsung Matematika GASING"
                    className="relative z-20 pointer-events-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#FFFFFF] hover:bg-[#F8FAFC] text-[#0F172A] border border-[#CBD5E1] shadow-xs ui-smooth cursor-pointer"
                  >
                    {copiedView === 'gasing' ? (
                      <>
                        <Check className="w-3 h-3 text-[#047857]" />
                        <span>Tersalin!</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="w-3 h-3" />
                        <span>Salin Link</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
            <div className="w-9 h-9 rounded-full bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center shrink-0 group-hover:bg-[#0F766E] group-hover:text-white ui-smooth">
              <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 ui-smooth" />
            </div>
          </div>
        </div>

        {/* 4. Akses Panel Guru — Putih bersih (#FFFFFF / #CBD5E1 / aksen #2563EB) */}
        <div className="group relative ui-smooth text-left rounded-2xl bg-[#FFFFFF] border border-[#CBD5E1] text-[#0F172A] px-6 py-5 sm:px-7 sm:py-6 shadow-[0_6px_18px_-8px_rgba(15,23,42,0.12)] hover:-translate-y-[3px] hover:border-[#2563EB] hover:shadow-[0_12px_24px_-8px_rgba(37,99,235,0.2)] active:scale-[0.985]">
          <button
            type="button"
            onClick={() => onNavigate('guru')}
            aria-label="Buka Akses Panel Guru"
            className="absolute inset-0 z-0 rounded-2xl cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
          />
          <div className="relative z-10 pointer-events-none flex items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-13 h-13 rounded-2xl bg-[#2563EB] text-white shadow-[0_8px_16px_-6px_rgba(37,99,235,0.34)] flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <h2 className="text-lg sm:text-xl font-bold text-[#0F172A] leading-tight">
                  Akses Panel Guru
                </h2>
                <p className="text-xs sm:text-sm text-[#475569] mt-1 truncate">
                  Administrasi, rekap nilai, bank soal &amp; raport
                </p>
                <div className="mt-2.5">
                  <button
                    type="button"
                    onClick={() => handleCopyCardLink('guru', 'Panel Guru')}
                    title="Salin tautan langsung Panel Guru"
                    className="relative z-20 pointer-events-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#FFFFFF] hover:bg-[#F8FAFC] text-[#0F172A] border border-[#CBD5E1] shadow-xs ui-smooth cursor-pointer"
                  >
                    {copiedView === 'guru' ? (
                      <>
                        <Check className="w-3 h-3 text-[#047857]" />
                        <span>Tersalin!</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="w-3 h-3" />
                        <span>Salin Link</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
            <div className="w-9 h-9 rounded-full bg-[#2563EB]/10 text-[#2563EB] flex items-center justify-center shrink-0 group-hover:bg-[#2563EB] group-hover:text-white ui-smooth">
              <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 ui-smooth" />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
