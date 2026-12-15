import React from 'react';
import { ArrowRight, BookOpen, GraduationCap, Lock } from 'lucide-react';
import { AppView } from '../types';

interface HomeViewProps {
  onNavigate: (view: AppView) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({ onNavigate }) => {
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-14">
      {/* Centered 2-line Hero Title (Bebas Neue, no logo/school badge above) + Justified Intro Paragraph */}
      <section className="max-w-5xl mx-auto text-center mb-11 sm:mb-13">
        <h1 className="font-hero-bebas text-3xl sm:text-5xl lg:text-[3.5rem] text-[#0F172A] leading-[1.06] uppercase mb-5">
          <span className="block">SELAMAT DATANG DI PORTAL BELAJAR KELAS 5</span>
          <span className="block mt-1">DAN ADMINISTRASI GURU</span>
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
        {/* 1. Masuk Ruang Belajar — Hijau Zamrud (#059669 / #ECFDF5) */}
        <button
          type="button"
          onClick={() => onNavigate('belajar')}
          className="group ui-smooth text-left rounded-2xl bg-[#ECFDF5] bg-gradient-to-br from-[#ECFDF5] to-[#D1FAE5]/85 border border-[#6EE7B7] text-[#0F172A] px-6 py-5 sm:px-7 sm:py-6 shadow-[0_12px_28px_-6px_rgba(5,150,105,0.22)] hover:-translate-y-[3px] hover:border-[#34D399] hover:shadow-[0_18px_36px_-6px_rgba(5,150,105,0.34)] active:scale-[0.985] flex items-center justify-between gap-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#059669]"
        >
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-13 h-13 rounded-2xl bg-gradient-to-br from-[#059669] to-[#10B981] text-white shadow-[0_8px_16px_-4px_rgba(5,150,105,0.45)] flex items-center justify-center shrink-0">
              <BookOpen className="w-6 h-6 text-white" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl font-bold text-[#0F172A] leading-tight">
                Masuk Ruang Belajar
              </h2>
              <p className="text-xs sm:text-sm text-[#475569] mt-1 truncate">
                Materi, video &amp; dokumen Semester 1–2
              </p>
            </div>
          </div>
          <div className="w-9 h-9 rounded-full bg-[#059669]/15 text-[#059669] flex items-center justify-center shrink-0 group-hover:bg-[#059669] group-hover:text-white ui-smooth">
            <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 ui-smooth" />
          </div>
        </button>

        {/* 2. Evaluasi — Biru Kobalt / Biru Laut (#1D4ED8 / #EFF6FF) */}
        <button
          type="button"
          onClick={() => onNavigate('evaluasi')}
          className="group ui-smooth text-left rounded-2xl bg-[#EFF6FF] bg-gradient-to-br from-[#EFF6FF] to-[#DBEAFE]/85 border border-[#93C5FD] text-[#0F172A] px-6 py-5 sm:px-7 sm:py-6 shadow-[0_12px_28px_-6px_rgba(29,78,216,0.22)] hover:-translate-y-[3px] hover:border-[#60A5FA] hover:shadow-[0_18px_36px_-6px_rgba(29,78,216,0.34)] active:scale-[0.985] flex items-center justify-between gap-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8]"
        >
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-13 h-13 rounded-2xl bg-gradient-to-br from-[#1D4ED8] to-[#0284C7] text-white shadow-[0_8px_16px_-4px_rgba(29,78,216,0.45)] flex items-center justify-center shrink-0">
              <GraduationCap className="w-6 h-6 text-white" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl font-bold text-[#0F172A] leading-tight">Evaluasi</h2>
              <p className="text-xs sm:text-sm text-[#475569] mt-1 truncate">
                Kerjakan UH, STS, SAS, SAT &amp; cek nilai
              </p>
            </div>
          </div>
          <div className="w-9 h-9 rounded-full bg-[#1D4ED8]/15 text-[#1D4ED8] flex items-center justify-center shrink-0 group-hover:bg-[#1D4ED8] group-hover:text-white ui-smooth">
            <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 ui-smooth" />
          </div>
        </button>

        {/* 3. Matematika GASING — Toska / Aqua Cerah (#0D9488 / #F0FDFA) */}
        <button
          type="button"
          onClick={() => onNavigate('gasing')}
          className="group ui-smooth text-left rounded-2xl bg-[#F0FDFA] bg-gradient-to-br from-[#F0FDFA] to-[#CCFBF1]/85 border border-[#5EEAD4] text-[#0F172A] px-6 py-5 sm:px-7 sm:py-6 shadow-[0_12px_28px_-6px_rgba(13,148,136,0.22)] hover:-translate-y-[3px] hover:border-[#2DD4BF] hover:shadow-[0_18px_36px_-6px_rgba(13,148,136,0.34)] active:scale-[0.985] flex items-center justify-between gap-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D9488]"
        >
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-13 h-13 rounded-2xl bg-white border-2 border-[#0D9488] p-1 shadow-[0_8px_16px_-4px_rgba(13,148,136,0.32)] flex items-center justify-center shrink-0 overflow-hidden">
              <img
                src="/assets/aistudio/Logo_Gasing_4cf24f85.jpg"
                alt="Logo Matematika GASING"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl font-bold text-[#0F172A] leading-tight">
                Matematika GASING
              </h2>
              <p className="text-xs sm:text-sm text-[#475569] mt-1 truncate">
                Latihan berhitung, unggah foto &amp; cek nilai
              </p>
            </div>
          </div>
          <div className="w-9 h-9 rounded-full bg-[#0D9488]/15 text-[#0D9488] flex items-center justify-center shrink-0 group-hover:bg-[#0D9488] group-hover:text-white ui-smooth">
            <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 ui-smooth" />
          </div>
        </button>

        {/* 4. Akses Panel Guru — Nila / Biru Indigo (#4338CA / #EEF2FF) */}
        <button
          type="button"
          onClick={() => onNavigate('guru')}
          className="group ui-smooth text-left rounded-2xl bg-[#EEF2FF] bg-gradient-to-br from-[#EEF2FF] to-[#E0E7FF]/85 border border-[#A5B4FC] text-[#0F172A] px-6 py-5 sm:px-7 sm:py-6 shadow-[0_12px_28px_-6px_rgba(67,56,202,0.22)] hover:-translate-y-[3px] hover:border-[#818CF8] hover:shadow-[0_18px_36px_-6px_rgba(67,56,202,0.34)] active:scale-[0.985] flex items-center justify-between gap-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4338CA]"
        >
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-13 h-13 rounded-2xl bg-gradient-to-br from-[#4338CA] to-[#4F46E5] text-white shadow-[0_8px_16px_-4px_rgba(67,56,202,0.45)] flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl font-bold text-[#0F172A] leading-tight">
                Akses Panel Guru
              </h2>
              <p className="text-xs sm:text-sm text-[#475569] mt-1 truncate">
                Administrasi, rekap nilai, bank soal &amp; raport
              </p>
            </div>
          </div>
          <div className="w-9 h-9 rounded-full bg-[#4338CA]/15 text-[#4338CA] flex items-center justify-center shrink-0 group-hover:bg-[#4338CA] group-hover:text-white ui-smooth">
            <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 ui-smooth" />
          </div>
        </button>
      </section>
    </div>
  );
};
