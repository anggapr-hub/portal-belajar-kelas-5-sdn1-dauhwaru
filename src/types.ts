export type AppView = 'beranda' | 'belajar' | 'evaluasi' | 'gasing' | 'guru' | 'supervisi';

export type SyncStatus = 'connected' | 'syncing' | 'error';

export type JenisTes = 'UH' | 'STS' | 'SAS' | 'SAT';

export type GuruRole = 'GURU_KELAS' | 'GURU_MAPEL';

export interface GuruSession {
  role: GuruRole;
  allowedMapel: string[];
  pin: string;
}

export interface PengaturanData {
  PIN_GURU: string | number;
  PIN_GURU_MAPEL?: string | number;
  KODE_SUPERVISI?: string;
  KKTP: number;
  KKTP_PER_MAPEL_JSON?: string;
  TOKEN_GLOBAL: string;
  NAMA_KEPSEK: string;
  NIP_KEPSEK: string;
  NAMA_GURU: string;
  NIP_GURU: string;
  KEAMANAN_KETAT?: boolean | string;
  TAMPILKAN_KUNCI?: boolean | string;
  SEMBUNYIKAN_HASIL_GASING?: boolean | string;
  DURASI_PAKET_JSON?: string;
  [key: string]: unknown;
}

export interface MateriItem {
  ID_Materi: string;
  Semester: string;
  Mapel: string;
  Bab_Topik?: string;
  Topik?: string;
  Judul_Materi: string;
  Ringkasan_Materi: string;
  Isi_Materi: string;
  Link_Video_Youtube?: string;
  Video_URL?: string;
  Link_Dokumen_Drive?: string;
  Dokumen_URL?: string;
  Referensi_Links?: Array<{ title?: string; url: string }>;
  referensiLinks?: Array<{ title?: string; url: string }>;
  Status?: string;
  Tanggal?: string;
  [key: string]: unknown;
}

export interface SoalItem {
  ID_Soal: string;
  Semester: string;
  Jenis_Tes: string;
  Mapel: string;
  Paket_Soal: string;
  Bab_Topik?: string;
  Status: string;
  Tipe_Soal:
    | 'PG'
    | 'PGK'
    | 'BS'
    | 'Menjodohkan'
    | 'Uraian'
    | 'Jawaban Singkat'
    | 'Isian Singkat'
    | string;
  Teks_Bacaan?: string;
  Pertanyaan: string;
  Gambar_URL?: string;
  Opsi_A?: string;
  Opsi_B?: string;
  Opsi_C?: string;
  Opsi_D?: string;
  Kunci_Jawaban?: string;
  Kisi_Kisi?: string;
  Bobot?: number;
  Durasi_Menit?: number;
  [key: string]: unknown;
}

export interface DetailJawabanItem {
  idSoal: string;
  pertanyaan: string;
  tipe:
    | 'PG'
    | 'PGK'
    | 'BS'
    | 'Menjodohkan'
    | 'Uraian'
    | 'Jawaban Singkat'
    | 'Isian Singkat'
    | string;
  jawabanSiswa: string;
  kunciJawaban?: string;
  benar?: boolean | null;
  skorItem?: number;
  bobot?: number;
  catatanKoreksi?: string;
}

export interface LogEvaluasiItem {
  ID_Hasil: string;
  Waktu: string;
  Semester: string;
  Jenis_Tes: string;
  Mapel: string;
  Paket_Soal: string;
  Nama_Siswa: string;
  No_Absen: string | number;
  NISN?: string;
  Tanggal_Lahir?: string;
  Skor: number;
  Pelanggaran_Tab: number;
  Detail_Jawaban: string | DetailJawabanItem[];
  Status_Koreksi?: string;
  Catatan_Guru?: string;
  [key: string]: unknown;
}

export interface GasingQuestionItem {
  nomor: number;
  soal: string;
  tipe: 'reguler' | 'tantangan';
  petunjuk?: string;
}

export interface GasingSoalItem {
  ID_Paket: string;
  ID_Soal?: string;
  id?: string;
  kode?: string;
  Semester: string;
  Judul: string;
  Tahap: string;
  Status: string;
  Instruksi?: string;
  Daftar_Soal: string | GasingQuestionItem[];
  Daftar_Soal_10_Plus_1?: string | GasingQuestionItem[];
  [key: string]: unknown;
}

export interface HasilGasingItem {
  ID_Gasing: string;
  Waktu: string;
  Semester: string;
  ID_Paket: string;
  Nama_Siswa: string;
  No_Absen: string | number;
  Link_Foto_Drive?: string;
  Foto_Siswa_URL?: string;
  File_URL?: string;
  Nilai_Guru?: string | number;
  Bintang_100?: boolean;
  Catatan_Guru?: string;
  Link_Foto_Koreksi?: string;
  Foto_Koreksi_URL?: string;
  Status?: string;
  _mergedIds?: string[];
  [key: string]: unknown;
}

export interface AdministrasiDocItem {
  ID_Admin: string;
  Waktu: string;
  Tahun_Pelajaran: string;
  Semester: string;
  Kategori: string;
  Judul_Dokumen?: string;
  Judul: string;
  Link_Drive?: string;
  File_URL: string;
  Catatan?: string;
  Keterangan?: string;
  MimeType?: string;
  [key: string]: unknown;
}

export interface RaportRow {
  Nama_Siswa: string;
  No_Absen: string | number;
  NISN?: string;
  Rata_Rata?: number | string;
  Predikat?: string;
  [mapelKey: string]: unknown;
}

export interface PortalData {
  pengaturan: PengaturanData;
  siswa: Array<Record<string, unknown>>;
  logEvaluasi: LogEvaluasiItem[];
  hasilGasing: HasilGasingItem[];
  administrasi: AdministrasiDocItem[];
  raportSem1: RaportRow[];
  raportSem2: RaportRow[];
  materi: MateriItem[];
  soal: SoalItem[];
  gasingSoal: GasingSoalItem[];
  daftarMapel: string[];
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  description?: string;
}
