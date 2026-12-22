import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  FileText,
  Link2,
  PlayCircle,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { DEFAULT_MAPEL_LIST, getMapelLabel } from '../constants';
import {
  extractYouTubeEmbedUrl,
  gasGet,
  getMateriSyncKeys,
  isItemMarkedDeleted,
  normalizeMapelCode,
  normalizeMateri,
  normalizeSemester,
  toDriveFileOpenUrl,
  toDrivePreviewUrl,
} from '../services/gasApi';
import { MateriItem } from '../types';
import { DriveImage } from './DriveImage';
import { parseMateriRichBlocks } from '../utils/materiDocxParser';
import {
  groupMateriTextLines,
  parseMateriSubSections,
  sortMateriList,
  splitInlineBold,
  stripMateriFormattingForPreview,
} from '../utils/materiFormat';
import {
  getReferensiDisplayLabel,
  getReferensiHostname,
  normalizeReferensiLinks,
} from '../utils/materiReferensi';

interface RuangBelajarViewProps {
  materi: MateriItem[];
  daftarMapel: string[];
  onRefreshMateri?: (freshList: MateriItem[]) => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, description?: string) => void;
}

const REQUIRED_MAPEL_CHIPS = [
  'Semua',
  'Bhs_Indonesia',
  'Matematika',
  'IPAS',
  'PKN',
  'KKA_Kls_5',
  'KKA_Kls_6',
  'Seni_Rupa',
  'Bahasa_Bali',
];

export const RuangBelajarView: React.FC<RuangBelajarViewProps> = ({
  materi,
  daftarMapel,
  onRefreshMateri,
  onNotify,
}) => {
  const [semesterFilter, setSemesterFilter] = useState<'Semua' | 'Semester 1' | 'Semester 2'>('Semua');
  const [mapelFilter, setMapelFilter] = useState<string>('Semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMateri, setSelectedMateri] = useState<MateriItem | null>(null);
  const [showDocPreview, setShowDocPreview] = useState(false);
  const [activeSectionTab, setActiveSectionTab] = useState<string>('ALL');
  const [loadingDirect, setLoadingDirect] = useState(false);

  const mapelChips = useMemo(() => {
    const merged = new Set<string>(REQUIRED_MAPEL_CHIPS);
    (daftarMapel.length > 0 ? daftarMapel : DEFAULT_MAPEL_LIST).forEach((m) =>
      merged.add(normalizeMapelCode(m))
    );
    return Array.from(merged);
  }, [daftarMapel]);

  const handleSyncMateri = async () => {
    setLoadingDirect(true);
    try {
      const res = await gasGet<Record<string, unknown>>('getMateri');
      const rawList = Array.isArray(res.materi)
        ? (res.materi as Array<Record<string, unknown>>)
        : Array.isArray(res.data)
        ? (res.data as Array<Record<string, unknown>>)
        : Array.isArray(res)
        ? (res as Array<Record<string, unknown>>)
        : [];
      const normalized = sortMateriList(
        rawList
          .map(normalizeMateri)
          .filter(
            (m) =>
              (m.Judul_Materi !== 'Materi Tanpa Judul' ||
                m.Ringkasan_Materi.trim() !== '' ||
                m.Isi_Materi.trim() !== '' ||
                (m.Bab_Topik || '').trim() !== '') &&
              !isItemMarkedDeleted('materi', getMateriSyncKeys(m))
          )
      );
      if (onRefreshMateri) {
        onRefreshMateri(normalized);
      }
      onNotify('success', 'Materi belajar disinkronkan', `${normalized.length} materi berhasil dimuat.`);
    } catch (err) {
      onNotify(
        'error',
        'Gagal memuat materi',
        err instanceof Error ? err.message : 'Terjadi kesalahan saat menghubungi backend.'
      );
    } finally {
      setLoadingDirect(false);
    }
  };

  const filteredMateri = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortMateriList(
      materi.filter((item) => {
        const normalizedStatus = String(item.Status || 'Aktif').trim().toLowerCase();
        if (['nonaktif', 'tidak aktif', 'draft', 'arsip', '0', 'false'].includes(normalizedStatus)) {
          return false;
        }
        if (semesterFilter !== 'Semua' && normalizeSemester(item.Semester) !== semesterFilter) {
          return false;
        }
        if (
          mapelFilter !== 'Semua' &&
          normalizeMapelCode(item.Mapel) !== normalizeMapelCode(mapelFilter)
        ) {
          return false;
        }
        if (q) {
          const topikText = item.Bab_Topik || item.Topik || '';
          const hay = `${item.Judul_Materi} ${topikText} ${item.Ringkasan_Materi} ${stripMateriFormattingForPreview(item.Isi_Materi)} ${item.ID_Materi}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
    );
  }, [materi, semesterFilter, mapelFilter, searchQuery]);

  const selectedVideoUrl = selectedMateri?.Link_Video_Youtube || selectedMateri?.Video_URL || '';
  const selectedDocUrl = selectedMateri?.Link_Dokumen_Drive || selectedMateri?.Dokumen_URL || '';
  const selectedReferensiLinks = useMemo(
    () =>
      selectedMateri
        ? normalizeReferensiLinks(selectedMateri.Referensi_Links ?? selectedMateri.referensiLinks)
        : [],
    [selectedMateri]
  );
  const embedUrl = extractYouTubeEmbedUrl(selectedVideoUrl);
  const selectedMateriSections = useMemo(
    () => (selectedMateri ? parseMateriSubSections(selectedMateri.Isi_Materi) : { introText: '', sections: [], source: 'none' as const }),
    [selectedMateri]
  );
  const hasTabbedSections =
    selectedMateriSections.sections.length >= 2 ||
    (selectedMateriSections.source === 'explicit' && selectedMateriSections.sections.length >= 1);
  const readableSectionItems = useMemo(() => {
    if (!hasTabbedSections) return [];
    const list: Array<{ id: string; title: string; content: string; isIntro?: boolean }> = [];
    if (selectedMateriSections.introText.trim()) {
      list.push({
        id: 'sec-intro',
        title: 'Pendahuluan',
        content: selectedMateriSections.introText.trim(),
        isIntro: true,
      });
    }
    selectedMateriSections.sections.forEach((sec) => {
      list.push({ id: sec.id, title: sec.title, content: sec.content });
    });
    return list;
  }, [hasTabbedSections, selectedMateriSections]);

  const renderInlineBold = (text: string) =>
    splitInlineBold(text).map((seg, i) =>
      seg.bold ? (
        <strong key={i} className="font-bold text-slate-900">
          {seg.text}
        </strong>
      ) : (
        <React.Fragment key={i}>{seg.text}</React.Fragment>
      )
    );

  const renderFormattedContent = (rawContent: string, keyPrefix: string) => {
    const blocks = parseMateriRichBlocks(rawContent);
    if (blocks.length === 0) {
      return (
        <p className="text-sm sm:text-base text-slate-600 leading-relaxed italic">
          Belum ada uraian pada bagian ini.
        </p>
      );
    }
    return (
      <div className="space-y-3.5">
        {blocks.map((blk, idx) => {
          if (blk.type === 'heading' && blk.text) {
            return (
              <h4
                key={`${keyPrefix}-h-${idx}`}
                className="text-[15px] sm:text-base font-bold text-[#0F172A] pt-2 first:pt-0"
              >
                {renderInlineBold(blk.text.replace(/^\*\*(.+)\*\*$/, '$1'))}
              </h4>
            );
          }
          if (blk.type === 'image' && blk.dataUrl) {
            return (
              <figure
                key={`${keyPrefix}-img-${idx}`}
                className="my-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 sm:p-4 text-center"
              >
                <DriveImage
                  src={blk.dataUrl}
                  alt={blk.caption || `Gambar ${blk.imageIndex || idx + 1}`}
                  className="max-w-full max-h-[420px] w-auto mx-auto rounded-xl border border-slate-200 bg-white object-contain"
                />
                {blk.caption && (
                  <figcaption className="mt-2.5 text-xs sm:text-sm font-medium text-slate-600">
                    {blk.caption}
                  </figcaption>
                )}
              </figure>
            );
          }
          if (blk.text) {
            const groups = groupMateriTextLines(blk.text);
            return (
              <div key={`${keyPrefix}-g-${idx}`} className="space-y-2.5">
                {groups.map((grp, gIdx) => {
                  if (grp.type === 'heading') {
                    return (
                      <h4
                        key={`${keyPrefix}-gh-${idx}-${gIdx}`}
                        className="text-[15px] sm:text-base font-bold text-[#0F172A] pt-2 first:pt-0"
                      >
                        {grp.text}
                      </h4>
                    );
                  }
                  if (grp.type === 'bullets') {
                    return (
                      <ul
                        key={`${keyPrefix}-ul-${idx}-${gIdx}`}
                        className="list-disc pl-5 sm:pl-6 space-y-1.5 text-[15px] sm:text-base font-normal text-slate-700 leading-[1.65]"
                      >
                        {grp.items.map((item, liIdx) => (
                          <li key={liIdx} className="pl-0.5">
                            {renderInlineBold(item)}
                          </li>
                        ))}
                      </ul>
                    );
                  }
                  if (grp.type === 'letters') {
                    return (
                      <div
                        key={`${keyPrefix}-lt-${idx}-${gIdx}`}
                        className="pl-1 sm:pl-2 space-y-2"
                      >
                        {grp.items.map((item, liIdx) => (
                          <div
                            key={liIdx}
                            className="flex items-start gap-1.5 text-[15px] sm:text-base text-slate-700 leading-[1.65]"
                          >
                            <span className="font-bold text-[#0F766E] shrink-0">
                              {item.label}
                            </span>
                            <span className="min-w-0 flex-1">{renderInlineBold(item.text)}</span>
                          </div>
                        ))}
                      </div>
                    );
                  }
                  if (grp.type === 'numbered') {
                    return (
                      <div
                        key={`${keyPrefix}-num-${idx}-${gIdx}`}
                        className="pl-6 sm:pl-8 space-y-1.5"
                      >
                        {grp.items.map((item, liIdx) => (
                          <div
                            key={liIdx}
                            className="flex items-start gap-1.5 text-[15px] sm:text-base font-normal text-slate-700 leading-[1.65]"
                          >
                            <span className="font-normal text-slate-600 tabular-nums shrink-0">
                              {item.label}
                            </span>
                            <span className="min-w-0 flex-1 font-normal">
                              {renderInlineBold(item.text)}
                            </span>
                          </div>
                        ))}
                      </div>
                    );
                  }
                  return (
                    <p
                      key={`${keyPrefix}-p-${idx}-${gIdx}`}
                      className="text-[15px] sm:text-base font-normal text-slate-700 leading-[1.65] whitespace-pre-line"
                    >
                      {renderInlineBold(grp.text)}
                    </p>
                  );
                })}
              </div>
            );
          }
          return null;
        })}
      </div>
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Compact Scannable Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
        <div>
          <p className="text-xs font-bold tracking-wider uppercase text-[#0F766E] mb-1">
            Ruang Belajar Siswa · Kelas 5
          </p>
          <h1 className="font-display-bebas text-2xl sm:text-3xl lg:text-[2.1rem] text-[#0F172A] leading-tight">
            Materi, Video &amp; Dokumen Pelajaran
          </h1>
          <p className="text-xs sm:text-sm text-[#475569] mt-1.5">
            Pilih semester, mapel, atau cari topik belajar.
          </p>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleSyncMateri}
            disabled={loadingDirect}
            className="btn-depth inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-bold text-white bg-[#0F766E] hover:bg-[#115E59] border border-transparent rounded-xl whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${loadingDirect ? 'animate-spin' : ''}`} />
            <span>Muat Ulang Materi</span>
          </button>
        </div>
      </div>

      {/* Filters Toolbar with Dropdowns & Search */}
      <div className="surface-card rounded-2xl p-4 sm:p-5 mb-6">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end">
          {/* Semester Dropdown */}
          <div className="md:col-span-3">
            <label
              htmlFor="ruang-belajar-semester"
              className="block text-xs font-bold text-[#475569] mb-1.5"
            >
              Semester
            </label>
            <select
              id="ruang-belajar-semester"
              aria-label="Filter Semester"
              value={semesterFilter}
              onChange={(e) =>
                setSemesterFilter(e.target.value as 'Semua' | 'Semester 1' | 'Semester 2')
              }
              className="w-full px-3.5 py-2.5 text-sm font-semibold bg-slate-50/90 border border-[#CBD5E1] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#0F766E] focus:bg-white ui-smooth"
            >
              <option value="Semua">Semua Semester</option>
              <option value="Semester 1">Semester 1</option>
              <option value="Semester 2">Semester 2</option>
            </select>
          </div>

          {/* Mata Pelajaran Dropdown */}
          <div className="md:col-span-4">
            <label
              htmlFor="ruang-belajar-mapel"
              className="block text-xs font-bold text-[#475569] mb-1.5"
            >
              Mata Pelajaran
            </label>
            <select
              id="ruang-belajar-mapel"
              aria-label="Filter Mata Pelajaran"
              value={mapelFilter}
              onChange={(e) => setMapelFilter(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm font-semibold bg-slate-50/90 border border-[#CBD5E1] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#0F766E] focus:bg-white ui-smooth"
            >
              <option value="Semua">Semua Mata Pelajaran</option>
              {mapelChips
                .filter((code) => code !== 'Semua')
                .map((code) => (
                  <option key={code} value={code}>
                    {getMapelLabel(code)}
                  </option>
                ))}
            </select>
          </div>

          {/* Search Input */}
          <div className="md:col-span-5">
            <label
              htmlFor="ruang-belajar-search"
              className="block text-xs font-bold text-[#475569] mb-1.5"
            >
              Cari Judul / Topik Materi
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="ruang-belajar-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari judul atau topik materi..."
                aria-label="Cari materi berdasarkan judul atau topik"
                className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50/90 border border-[#CBD5E1] rounded-xl text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:border-[#0F766E] focus:bg-white shadow-inner ui-smooth"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Material Grid */}
      <div key={`${semesterFilter}-${mapelFilter}`} className="animate-view-enter">
      {filteredMateri.length === 0 ? (
        <div className="surface-card rounded-2xl p-10 text-center">
          <BookOpen className="w-10 h-10 text-[#0F766E]/60 mx-auto mb-3" />
          <h2 className="text-lg font-bold text-slate-900 mb-1">Belum ada materi ditemukan</h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            {materi.length === 0
              ? 'Materi belum tersedia. Klik Muat Ulang Materi.'
              : 'Ubah filter semester, mapel, atau kata kunci.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredMateri.map((item) => {
            const topikText = item.Bab_Topik || item.Topik || '';
            const hasVideo = Boolean(item.Link_Video_Youtube || item.Video_URL);
            const hasDoc = Boolean(item.Link_Dokumen_Drive || item.Dokumen_URL);
            const hasReferensi =
              normalizeReferensiLinks(item.Referensi_Links ?? item.referensiLinks).length > 0;
            return (
              <article
                key={`${item.Mapel}-${item.ID_Materi}`}
                className="group ui-smooth bg-[#FFFFFF] backdrop-blur-sm rounded-2xl border border-[#D8E2DF] p-5 sm:p-6 flex flex-col justify-between shadow-[0_10px_24px_-6px_rgba(15,118,110,0.08)] hover:-translate-y-1 hover:border-[#0F766E] hover:shadow-[0_16px_32px_-6px_rgba(15,118,110,0.16)]"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="px-2.5 py-1 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[11px] font-bold text-[#047857]">
                      {getMapelLabel(item.Mapel)}
                    </span>
                    <span className="text-xs font-mono font-medium text-[#475569] tabular-nums">
                      {item.Semester} · {item.ID_Materi}
                    </span>
                  </div>

                  {topikText && (
                    <h2 className="text-base sm:text-[17px] font-extrabold text-[#0F766E] leading-snug mb-1.5 line-clamp-2">
                      {topikText}
                    </h2>
                  )}

                  <h3
                    className={
                      topikText
                        ? 'text-sm sm:text-[15px] font-semibold text-[#1E293B] leading-snug mb-2'
                        : 'text-base sm:text-[17px] font-bold text-[#0F172A] leading-snug mb-2'
                    }
                  >
                    {item.Judul_Materi}
                  </h3>

                  <p className="text-xs sm:text-sm text-[#475569] line-clamp-2 leading-relaxed mb-4">
                    {item.Ringkasan_Materi ||
                      stripMateriFormattingForPreview(item.Isi_Materi) ||
                      'Klik Baca Materi untuk membuka isi.'}
                  </p>
                </div>

                <div className="pt-3.5 border-t border-[#D8E2DF] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    {hasVideo && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]">
                        <PlayCircle className="w-3.5 h-3.5" />
                        Video
                      </span>
                    )}
                    {hasDoc && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F1F5F9] text-[#0F172A] border border-[#CBD5E1]">
                        <FileText className="w-3.5 h-3.5" />
                        Dokumen
                      </span>
                    )}
                    {hasReferensi && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE]">
                        <Link2 className="w-3.5 h-3.5" />
                        Referensi
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setShowDocPreview(false);
                      setActiveSectionTab('ALL');
                      setSelectedMateri(item);
                    }}
                    className="btn-depth inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl text-xs font-bold text-white bg-[#0F766E] hover:bg-[#115E59] border border-transparent whitespace-nowrap shrink-0"
                  >
                    <span>Baca Materi</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
      </div>

      {/* Detail Materi Modal */}
      {selectedMateri && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="materi-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-xs"
          onClick={() => setSelectedMateri(null)}
        >
          <div
            className="animate-modal-enter bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-6 py-5 border-b border-[#CBD5E1] bg-[#F4F7F6] flex items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 mb-1.5">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0] font-bold">
                    {getMapelLabel(selectedMateri.Mapel)}
                  </span>
                  <span className="font-semibold">{selectedMateri.Semester}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">Kode: {selectedMateri.ID_Materi}</span>
                </div>
                <h2 id="materi-modal-title" className="text-xl sm:text-2xl font-bold text-slate-900">
                  {selectedMateri.Judul_Materi}
                </h2>
                {(selectedMateri.Bab_Topik || selectedMateri.Topik) && (
                  <p className="text-xs sm:text-sm font-semibold text-[#0F766E] mt-1">
                    Topik / Bab: {selectedMateri.Bab_Topik || selectedMateri.Topik}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedMateri(null)}
                aria-label="Tutup materi"
                className="p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-white border border-transparent hover:border-slate-200 ui-smooth shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 pb-10 sm:pb-12 overflow-y-auto space-y-6">
              {selectedMateri.Ringkasan_Materi && (
                <section>
                  <h3 className="text-xs font-bold text-[#0F766E] uppercase tracking-wider mb-2">
                    Ringkasan Materi
                  </h3>
                  <div className="p-4 rounded-xl bg-[#ECFDF5]/60 border border-[#A7F3D0] text-sm sm:text-base text-slate-800 leading-relaxed whitespace-pre-line">
                    {selectedMateri.Ringkasan_Materi}
                  </div>
                </section>
              )}

              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                    Isi Materi
                  </h3>
                  {hasTabbedSections && (
                    <span className="text-[11px] font-semibold text-[#0F766E]">
                      {readableSectionItems.length} bagian bacaan
                    </span>
                  )}
                </div>

                {hasTabbedSections && readableSectionItems.length > 0 && (
                  <nav
                    aria-label="Navigasi sub-bagian materi"
                    className="flex flex-wrap items-center gap-2 pb-1"
                  >
                    <button
                      type="button"
                      onClick={() => setActiveSectionTab('ALL')}
                      aria-pressed={activeSectionTab === 'ALL'}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap ${
                        activeSectionTab === 'ALL'
                          ? 'bg-[#0F766E] text-white border-[#0F766E] shadow-xs'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-[#ECFDF5] hover:border-[#A7F3D0] hover:text-[#047857]'
                      }`}
                    >
                      Semua Bagian
                    </button>
                    {readableSectionItems.map((sec) => {
                      const isActive = activeSectionTab === sec.id;
                      return (
                        <button
                          key={sec.id}
                          type="button"
                          onClick={() => setActiveSectionTab(sec.id)}
                          aria-pressed={isActive}
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors max-w-full truncate ${
                            isActive
                              ? 'bg-[#0F766E] text-white border-[#0F766E] shadow-xs'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-[#ECFDF5] hover:border-[#A7F3D0] hover:text-[#047857]'
                          }`}
                        >
                          {sec.title}
                        </button>
                      );
                    })}
                  </nav>
                )}

                {hasTabbedSections && readableSectionItems.length > 0 ? (
                  (() => {
                    const visibleSections =
                      activeSectionTab === 'ALL'
                        ? readableSectionItems
                        : readableSectionItems.filter((s) => s.id === activeSectionTab);
                    const activeIdx =
                      activeSectionTab === 'ALL'
                        ? -1
                        : readableSectionItems.findIndex((s) => s.id === activeSectionTab);
                    return (
                      <div className="space-y-5">
                        {visibleSections.map((sec, idx) => (
                          <article
                            key={sec.id}
                            className="rounded-2xl border border-slate-200/90 bg-slate-50/40 p-4 sm:p-5 space-y-3.5"
                          >
                            <div className="flex items-start gap-2.5 pb-2.5 border-b border-slate-200/80">
                              <span className="w-1.5 self-stretch rounded-full bg-[#0F766E] shrink-0" />
                              <h4 className="text-base sm:text-lg font-bold text-[#0F172A] leading-snug">
                                {sec.title}
                              </h4>
                            </div>
                            {renderFormattedContent(sec.content, `sec-${sec.id}-${idx}`)}
                          </article>
                        ))}

                        {activeIdx !== -1 && readableSectionItems.length > 1 && (
                          <div className="flex items-center justify-between gap-3 pt-1">
                            <button
                              type="button"
                              disabled={activeIdx === 0}
                              onClick={() =>
                                setActiveSectionTab(readableSectionItems[activeIdx - 1].id)
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
                            >
                              <ChevronLeft className="w-4 h-4" />
                              <span>Sebelumnya</span>
                            </button>
                            <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                              {activeIdx + 1} / {readableSectionItems.length}
                            </span>
                            <button
                              type="button"
                              disabled={activeIdx === readableSectionItems.length - 1}
                              onClick={() =>
                                setActiveSectionTab(readableSectionItems[activeIdx + 1].id)
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-white bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-40"
                            >
                              <span>Berikutnya</span>
                              <ChevronRight className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })()
                ) : (
                  <div className="space-y-4">
                    {selectedMateri.Isi_Materi.trim() ? (
                      renderFormattedContent(selectedMateri.Isi_Materi, 'full')
                    ) : (
                      <p className="text-sm sm:text-base text-slate-700 leading-relaxed">
                        Belum ada uraian isi materi.
                      </p>
                    )}
                  </div>
                )}
              </section>

              {selectedVideoUrl && (
                <section>
                  <div className="flex items-center justify-between gap-3 mb-2">
                    <h3 className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                      Video Pembelajaran YouTube
                    </h3>
                    <a
                      href={selectedVideoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F766E] hover:underline"
                    >
                      <span>Buka di YouTube</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                  {embedUrl ? (
                    <div className="aspect-video w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-900 shadow-sm">
                      <iframe
                        src={embedUrl}
                        title={selectedMateri.Judul_Materi}
                        className="w-full h-full"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    </div>
                  ) : (
                    <a
                      href={selectedVideoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-depth inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59]"
                    >
                      <PlayCircle className="w-4 h-4" />
                      <span>Tonton Video Pembelajaran</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </section>
              )}

              {selectedDocUrl && (
                <section className="pt-2 border-t border-slate-100 space-y-3">
                  <h3 className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                    Dokumen Pendukung (Google Drive)
                  </h3>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setShowDocPreview((v) => !v)}
                      className="btn-depth inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59]"
                    >
                      <Eye className="w-4 h-4" />
                      <span>{showDocPreview ? 'Tutup Pratinjau' : 'Pratinjau Dokumen'}</span>
                    </button>
                    <a
                      href={toDriveFileOpenUrl(selectedDocUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-depth inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-[#FFFFFF] text-[#0F172A] border border-[#CBD5E1] text-sm font-semibold hover:bg-[#F8FAFC]"
                    >
                      <FileText className="w-4 h-4" />
                      <span>Buka Dokumen Drive</span>
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  </div>
                  {showDocPreview && (
                    <div className="w-full h-96 rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                      <iframe
                        src={toDrivePreviewUrl(selectedDocUrl)}
                        title={`Pratinjau ${selectedMateri.Judul_Materi}`}
                        className="w-full h-full bg-white"
                        allow="autoplay"
                      />
                    </div>
                  )}
                </section>
              )}

              {selectedReferensiLinks.length > 0 && (
                <section className="pt-2 border-t border-slate-100 space-y-3">
                  <h3 className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                    Tautan Web / Referensi Lainnya
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {selectedReferensiLinks.map((refItem, refIdx) => (
                      <a
                        key={`${refItem.url}-${refIdx}`}
                        href={refItem.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-depth flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-white text-[#0F172A] border border-[#CBD5E1] hover:bg-[#ECFDF5] hover:border-[#A7F3D0] hover:text-[#047857] transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="p-1.5 rounded-lg bg-[#ECFDF5] text-[#0F766E] border border-[#A7F3D0] shrink-0">
                            <Link2 className="w-4 h-4" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-bold truncate">
                              {getReferensiDisplayLabel(refItem)}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {getReferensiHostname(refItem.url)}
                            </p>
                          </div>
                        </div>
                        <ExternalLink className="w-4 h-4 shrink-0 opacity-70" />
                      </a>
                    ))}
                  </div>
                </section>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedMateri(null)}
                className="btn-depth px-4 py-2 text-sm font-semibold text-[#0F172A] bg-[#FFFFFF] border border-[#CBD5E1] rounded-xl hover:bg-[#F8FAFC]"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
