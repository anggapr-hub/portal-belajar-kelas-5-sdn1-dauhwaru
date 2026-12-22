export interface TabViolationInfo {
  count: number | null;
  label: string;
  shortLabel: string;
  detailNote: string;
  isWarning: boolean;
  isAutoSubmit: boolean;
  badgeClass: string;
  textClass: string;
}

const MAX_TAB_SWITCH = 3;

/**
 * Normalizes a raw `Pelanggaran_Tab` value safely (including legacy rows missing the field)
 * into consistent display labels and visual tones without changing any exam/scoring logic.
 */
export function getTabViolationInfo(raw: unknown): TabViolationInfo {
  if (raw === undefined || raw === null || raw === '') {
    return {
      count: null,
      label: '-',
      shortLabel: '-',
      detailNote: 'Data pindah tab tidak tersedia',
      isWarning: false,
      isAutoSubmit: false,
      badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
      textClass: 'text-slate-600',
    };
  }

  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return {
      count: 0,
      label: `0/${MAX_TAB_SWITCH}`,
      shortLabel: `0/${MAX_TAB_SWITCH}`,
      detailNote: 'Tidak terdeteksi pindah tab',
      isWarning: false,
      isAutoSubmit: false,
      badgeClass: 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]',
      textClass: 'text-[#047857]',
    };
  }

  const count = Math.floor(parsed);
  if (count >= MAX_TAB_SWITCH) {
    return {
      count,
      label: `${count}/${MAX_TAB_SWITCH} - Terkirim otomatis`,
      shortLabel: `${count}/${MAX_TAB_SWITCH} · Auto`,
      detailNote: 'Terkirim otomatis karena mencapai batas 3x pindah tab',
      isWarning: true,
      isAutoSubmit: true,
      badgeClass: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
      textClass: 'text-[#B91C1C]',
    };
  }

  if (count > 0) {
    return {
      count,
      label: `${count}/${MAX_TAB_SWITCH}`,
      shortLabel: `${count}/${MAX_TAB_SWITCH}`,
      detailNote: `Terdeteksi ${count}x pindah tab / keluar halaman`,
      isWarning: true,
      isAutoSubmit: false,
      badgeClass: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
      textClass: 'text-[#B45309]',
    };
  }

  return {
    count: 0,
    label: `0/${MAX_TAB_SWITCH}`,
    shortLabel: `0/${MAX_TAB_SWITCH}`,
    detailNote: 'Tidak terdeteksi pindah tab',
    isWarning: false,
    isAutoSubmit: false,
    badgeClass: 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]',
    textClass: 'text-[#047857]',
  };
}
