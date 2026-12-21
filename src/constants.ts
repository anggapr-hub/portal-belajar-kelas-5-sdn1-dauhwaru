export const GAS_WEBAPP_URL =
  'https://script.google.com/macros/s/AKfycbxVL2qVX6DQLJNv0SrSiM9QTW0Gk9kKrEUQjrbJMQbXgvNAnmM3DDQ5WGmsCU3wuBK4/exec';

export const DEFAULT_MAPEL_LIST: string[] = [
  'Bhs_Indonesia',
  'Matematika',
  'IPAS',
  'PKN',
  'KKA_Kls_5',
  'KKA_Kls_6',
  'Seni_Rupa',
  'Agama',
  'Bahasa_Bali',
];

export const GURU_MAPEL_ALLOWED_CODES: string[] = ['Agama', 'Bahasa_Bali'];

export const MAPEL_LABELS: Record<string, string> = {
  Bhs_Indonesia: 'Bahasa Indonesia',
  Matematika: 'Matematika',
  IPAS: 'IPAS',
  PKN: 'Pendidikan Pancasila (PKN)',
  KKA_Kls_5: 'KKA Kelas 5',
  KKA_Kls_6: 'KKA Kelas 6',
  Seni_Rupa: 'Seni Rupa',
  Agama: 'Pendidikan Agama & Budi Pekerti',
  Bahasa_Bali: 'Bahasa Bali',
};

export function isAgamaOrBahasaBaliMapel(code?: string): boolean {
  const norm = String(code || '')
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ');
  return (
    norm === 'agama' ||
    norm === 'bahasa bali' ||
    norm === 'bhs bali' ||
    norm.includes('agama') ||
    norm.includes('budi pekerti') ||
    norm.includes('bali')
  );
}

export function getMapelLabel(code: string): string {
  if (!code) return '-';
  return MAPEL_LABELS[code] || code.replace(/_/g, ' ');
}

export const JENIS_TES_OPTIONS: Array<{ value: 'UH' | 'STS' | 'SAS' | 'SAT'; label: string; short: string }> = [
  { value: 'UH', label: 'Ulangan Harian (UH)', short: 'UH' },
  { value: 'STS', label: 'Sumatif Tengah Semester (STS)', short: 'STS' },
  { value: 'SAS', label: 'Sumatif Akhir Semester (SAS)', short: 'SAS' },
  { value: 'SAT', label: 'Sumatif Akhir Tahun (SAT)', short: 'SAT' },
];

export const SEMESTER_OPTIONS = ['Semester 1', 'Semester 2'] as const;

export const ADMIN_CATEGORIES: Array<{ value: string; label: string }> = [
  { value: 'Modul Ajar', label: 'Modul Ajar' },
  { value: 'ATP_Prota_Promes', label: 'ATP / Prota / Promes' },
  { value: 'Jurnal_Mengajar', label: 'Jurnal Mengajar' },
  { value: 'Daftar_Nilai', label: 'Daftar Nilai' },
  { value: 'Kisi_Kisi_Soal', label: 'Kisi-Kisi Soal' },
  { value: 'Lainnya', label: 'Lainnya' },
];

export const TAHUN_PELAJARAN_PRESETS = [
  '2025 - 2026',
  '2026 - 2027',
  '2027 - 2028',
  '2028 - 2029',
  '2029 - 2030',
  '2030 - 2031',
];

export const BULAN_INDO = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];
