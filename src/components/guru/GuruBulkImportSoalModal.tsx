import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { getMapelLabel } from '../../constants';
import {
  gasPost,
  isNonPgTipe,
  makePaketDurationKey,
  normalizeMapelCode,
  normalizePaketSoal,
  normalizeSemester,
  recordPendingSavedSoal,
  resolveSoalTeksBacaan,
  saveDurasiPaketToServer,
  saveSoalWacana,
  syncSoalWacanaToServer,
} from '../../services/gasApi';
import { PengaturanData, SoalItem } from '../../types';
import {
  buildSampleBulkCsv,
  buildSampleBulkJson,
  parseAndValidateBulkSoal,
} from '../../utils/bulkSoalImport';
import { DocxParseMeta, parseDocxToSoalRecords } from '../../utils/docxSoalParser';
import { isWacanaEmpty } from '../../utils/wacanaFormat';

interface GuruBulkImportSoalModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingSoal: SoalItem[];
  daftarMapel: string[];
  activeMapel: string;
  activeSemester: 'Semester 1' | 'Semester 2';
  pengaturan?: PengaturanData;
  onPengaturanChange?: (patch: Partial<PengaturanData>) => void;
  onSoalChange?: (updater: SoalItem[] | ((prev: SoalItem[]) => SoalItem[])) => void;
  onImportComplete: (importedItems: SoalItem[]) => Promise<void> | void;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', title: string, description?: string) => void;
}

function buildServerSoalPayload(item: SoalItem) {
  const targetMapel = normalizeMapelCode(item.Mapel);
  const nonPg = isNonPgTipe(item.Tipe_Soal);
  const paketBersih = normalizePaketSoal(item.Paket_Soal);
  const semBersih = normalizeSemester(item.Semester);
  const cleanWacana = item.Teks_Bacaan || '';
  return {
    isNew: true,
    ID_Soal: item.ID_Soal,
    id: item.ID_Soal,
    kode: item.ID_Soal,
    Semester: semBersih,
    semester: semBersih,
    Jenis_Tes: item.Jenis_Tes,
    jenis_tes: item.Jenis_Tes,
    Mapel: targetMapel,
    mapel: targetMapel,
    mata_pelajaran: targetMapel,
    Mata_Pelajaran: targetMapel,
    sheetName: targetMapel,
    tab: targetMapel,
    Paket_Soal: paketBersih,
    paket_soal: paketBersih,
    Paket: paketBersih,
    Bab_Topik: item.Bab_Topik || '',
    bab_topik: item.Bab_Topik || '',
    Tipe_Soal: item.Tipe_Soal,
    Teks_Bacaan: cleanWacana,
    teks_bacaan: cleanWacana,
    teksBacaan: cleanWacana,
    TeksBacaan: cleanWacana,
    Wacana: cleanWacana,
    wacana: cleanWacana,
    Bacaan: cleanWacana,
    bacaan: cleanWacana,
    Teks_Wacana: cleanWacana,
    Stimulus: cleanWacana,
    Pertanyaan: item.Pertanyaan,
    Opsi_A: nonPg ? '' : item.Opsi_A || '',
    Opsi_B: nonPg ? '' : item.Opsi_B || '',
    Opsi_C: nonPg ? '' : item.Opsi_C || '',
    Opsi_D: nonPg ? '' : item.Opsi_D || '',
    Kunci_Jawaban: item.Kunci_Jawaban || '',
    Bobot: Number(item.Bobot || 1),
    Gambar_URL: item.Gambar_URL || '',
    Status: item.Status || 'Aktif',
    status: item.Status || 'Aktif',
    Kisi_Kisi: item.Kisi_Kisi || '',
    kisi_kisi: item.Kisi_Kisi || '',
  };
}

export const GuruBulkImportSoalModal: React.FC<GuruBulkImportSoalModalProps> = ({
  isOpen,
  onClose,
  existingSoal,
  daftarMapel,
  activeMapel,
  activeSemester,
  pengaturan,
  onPengaturanChange,
  onSoalChange,
  onImportComplete,
  onNotify,
}) => {
  const [rawInput, setRawInput] = useState('');
  const [useDefaultsForMissing, setUseDefaultsForMissing] = useState(true);
  const [autoActivateImported, setAutoActivateImported] = useState(true);
  const [parsingFile, setParsingFile] = useState(false);
  const [docxInfo, setDocxInfo] = useState<{
    fileName: string;
    meta: DocxParseMeta;
    wacanaCount: number;
    warnings: string[];
  } | null>(null);
  const [importing, setImporting] = useState(false);
  const [progressText, setProgressText] = useState('');

  const parsed = useMemo(
    () =>
      parseAndValidateBulkSoal(rawInput, existingSoal, daftarMapel, {
        useDefaultsForMissing,
        mapel: activeMapel,
        semester: activeSemester,
        jenisTes: 'UH',
        paket: 'Paket 1',
      }),
    [rawInput, existingSoal, daftarMapel, useDefaultsForMissing, activeMapel, activeSemester]
  );

  if (!isOpen) return null;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) {
      onNotify('warning', 'Berkas terlalu besar', 'Maksimal ukuran berkas impor adalah 10 MB.');
      return;
    }

    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith('.doc')) {
      onNotify(
        'warning',
        'Format .doc lama tidak didukung langsung',
        'Silakan simpan ulang dokumen di Word sebagai .docx terlebih dahulu.'
      );
      return;
    }

    if (lowerName.endsWith('.docx')) {
      setParsingFile(true);
      try {
        const res = await parseDocxToSoalRecords(file);
        if (res.records.length === 0) {
          setDocxInfo({
            fileName: file.name,
            meta: res.meta,
            wacanaCount: res.wacanaCount,
            warnings: res.warnings,
          });
          onNotify(
            'warning',
            'Tidak ada butir soal terdeteksi di file Word',
            res.warnings[0] || 'Pastikan format penomoran soal atau tabel sesuai template Word.'
          );
          return;
        }
        setDocxInfo({
          fileName: file.name,
          meta: res.meta,
          wacanaCount: res.wacanaCount,
          warnings: res.warnings,
        });
        setRawInput(JSON.stringify(res.records, null, 2));
        onNotify(
          'success',
          `File Word berhasil dibaca (${res.records.length} soal)`,
          'Periksa tabel pratinjau validasi di bawah lalu klik Simpan.'
        );
      } catch (err) {
        onNotify(
          'error',
          'Gagal membaca file Word (.docx)',
          err instanceof Error ? err.message : 'Pastikan berkas .docx valid dan tidak terproteksi kata sandi.'
        );
      } finally {
        setParsingFile(false);
      }
      return;
    }

    setDocxInfo(null);
    const reader = new FileReader();
    reader.onload = () => {
      setRawInput(String(reader.result || ''));
    };
    reader.onerror = () => {
      onNotify('error', 'Gagal membaca berkas impor');
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleDownloadCsvTemplate = () => {
    const csv = buildSampleBulkCsv(activeMapel, activeSemester);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `template-impor-soal-${activeMapel}-${activeSemester.replace(/\s+/g, '')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRemoveErrorRows = () => {
    if (parsed.validCount === 0) {
      setRawInput('');
      return;
    }
    const validItems = parsed.rows
      .filter((r) => r.errors.length === 0)
      .map((r) => {
        const it = r.item;
        const nonPg = isNonPgTipe(it.Tipe_Soal);
        return {
          ...(r.rawId ? { idSoal: r.rawId } : {}),
          mapel: it.Mapel,
          semester: it.Semester,
          jenisTes: it.Jenis_Tes,
          paket: it.Paket_Soal,
          babTopik: it.Bab_Topik || '',
          tipeSoal: it.Tipe_Soal,
          bobot: it.Bobot || 1,
          indikator: it.Kisi_Kisi || '',
          teksBacaan: it.Teks_Bacaan || '',
          gambarUrl: it.Gambar_URL || '',
          pertanyaan: it.Pertanyaan,
          ...(!nonPg
            ? {
                opsi: {
                  a: it.Opsi_A || '',
                  b: it.Opsi_B || '',
                  c: it.Opsi_C || '',
                  d: it.Opsi_D || '',
                },
              }
            : {}),
          kunciJawaban: it.Kunci_Jawaban || '',
          status: it.Status,
        };
      });
    setRawInput(JSON.stringify(validItems, null, 2));
    onNotify('info', 'Baris bermasalah dibersihkan', `${validItems.length} soal valid siap disimpan.`);
  };

  const handleSaveBulk = async () => {
    if (parsed.parseError || parsed.rows.length === 0) {
      onNotify(
        'warning',
        'Data impor belum siap',
        parsed.parseError || 'Unggah file Word (.docx) atau tempel data JSON/CSV terlebih dahulu.'
      );
      return;
    }
    if (parsed.errorCount > 0) {
      onNotify(
        'warning',
        `Masih ada ${parsed.errorCount} baris belum valid`,
        'Perbaiki baris bertanda merah atau klik "Hapus Baris Error" sebelum menyimpan.'
      );
      return;
    }

    const itemsToSave = parsed.rows.map((r) => ({
      ...r.item,
      Status: autoActivateImported ? 'Aktif' : r.item.Status || 'Aktif',
    }));
    setImporting(true);
    setProgressText(`Menyimpan ${itemsToSave.length} butir soal...`);

    try {
      const payloads = itemsToSave.map(buildServerSoalPayload);
      let savedItemsFromServer: Array<Record<string, unknown>> = [];
      let batchDone = false;

      try {
        const res = await gasPost<{ items?: Array<Record<string, unknown>> }>('bulkUpsertSoal', {
          items: payloads,
        });
        if (Array.isArray(res.data?.items)) {
          savedItemsFromServer = res.data.items;
        }
        batchDone = true;
      } catch (batchErr) {
        const msg = batchErr instanceof Error ? batchErr.message.toLowerCase() : '';
        if (!msg.includes('action tidak dikenali')) {
          throw batchErr;
        }
      }

      if (!batchDone) {
        const chunkSize = 3;
        for (let i = 0; i < payloads.length; i += chunkSize) {
          const chunk = payloads.slice(i, i + chunkSize);
          setProgressText(
            `Menyimpan ${Math.min(i + chunk.length, payloads.length)} dari ${payloads.length} soal...`
          );
          const responses = await Promise.all(
            chunk.map((p) => gasPost<Record<string, unknown>>('upsertSoal', p))
          );
          responses.forEach((r) => {
            if (r.data) savedItemsFromServer.push(r.data);
          });
        }
      }

      const finalSavedList: SoalItem[] = itemsToSave.map((item, idx) => {
        const srv = savedItemsFromServer[idx];
        const finalId = srv ? String(srv.ID_Soal ?? item.ID_Soal).trim() || item.ID_Soal : item.ID_Soal;
        return {
          ...item,
          ID_Soal: finalId,
          Status: autoActivateImported ? 'Aktif' : item.Status,
        };
      });

      // Sync wacana fallback map per mapel if server did not preserve Teks_Bacaan column
      const wacanaByMapel = new Map<string, Array<{ id: string; text: string }>>();
      finalSavedList.forEach((item, idx) => {
        const cleanWacana = item.Teks_Bacaan || '';
        saveSoalWacana(item.ID_Soal, cleanWacana);
        recordPendingSavedSoal(item, true);
        const srv = savedItemsFromServer[idx];
        const srvWacana = srv ? resolveSoalTeksBacaan(srv) : '';
        if (cleanWacana && cleanWacana !== srvWacana) {
          const mapelKey = normalizeMapelCode(item.Mapel);
          if (!wacanaByMapel.has(mapelKey)) wacanaByMapel.set(mapelKey, []);
          wacanaByMapel.get(mapelKey)!.push({ id: item.ID_Soal, text: cleanWacana });
        }
      });

      const mergedPool = [...existingSoal, ...finalSavedList];
      for (const [mapelKey, entries] of wacanaByMapel.entries()) {
        for (const entry of entries) {
          try {
            await syncSoalWacanaToServer(mapelKey, entry.id, entry.text, mergedPool);
          } catch {
            // Local wacana cache remains intact
          }
        }
      }

      // If the .docx document specified a package duration, persist it for imported package(s)
      const detectedDurasi = Number(docxInfo?.meta?.durasiMenit || 0);
      if (detectedDurasi > 0 && finalSavedList.length > 0) {
        const seenDurKeys = new Set<string>();
        let latestPengaturan = pengaturan;
        for (const it of finalSavedList) {
          const durKey = makePaketDurationKey(it.Mapel, it.Semester, it.Jenis_Tes, it.Paket_Soal);
          if (seenDurKeys.has(durKey)) continue;
          seenDurKeys.add(durKey);
          try {
            const updatedJson = await saveDurasiPaketToServer(latestPengaturan, durKey, detectedDurasi);
            latestPengaturan = latestPengaturan
              ? { ...latestPengaturan, DURASI_PAKET_JSON: updatedJson }
              : ({ DURASI_PAKET_JSON: updatedJson } as PengaturanData);
            onPengaturanChange?.({ DURASI_PAKET_JSON: updatedJson });
          } catch {
            // Duration local fallback already written by saveDurasiPaketToServer
          }
        }
      }

      onSoalChange?.((prev) => {
        const byId = new Map<string, SoalItem>();
        prev.forEach((s) => byId.set(s.ID_Soal, s));
        finalSavedList.forEach((s) => byId.set(s.ID_Soal, s));
        return Array.from(byId.values());
      });

      onNotify(
        'success',
        `${finalSavedList.length} butir soal berhasil diimpor`,
        autoActivateImported
          ? 'Seluruh soal valid sudah tersimpan berstatus Aktif & langsung tampil di Evaluasi siswa.'
          : 'Seluruh soal valid sudah tersimpan di Bank Soal.'
      );
      setRawInput('');
      setDocxInfo(null);
      await onImportComplete(finalSavedList);
      onClose();
    } catch (err) {
      onNotify(
        'error',
        'Gagal mengimpor soal',
        err instanceof Error ? err.message : 'Terjadi kendala saat menyimpan ke server.'
      );
    } finally {
      setImporting(false);
      setProgressText('');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-import-soal-title"
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={() => !importing && onClose()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-enter bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-5xl w-full max-h-[90vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 bg-violet-50/70 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-violet-700">
              Bank Soal &amp; Kisi-Kisi · Lintas Mapel &amp; Semester
            </p>
            <h2 id="bulk-import-soal-title" className="text-base sm:text-lg font-bold text-slate-900">
              Impor Data Soal Sekaligus (Word .docx / JSON / CSV)
            </h2>
          </div>
          <button
            type="button"
            disabled={importing}
            onClick={onClose}
            aria-label="Tutup modal impor soal"
            className="p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-white/80 disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-4">
          {/* Action / Template Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <label className="btn-depth inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold text-white bg-violet-700 border border-violet-600 hover:bg-violet-800 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{parsingFile ? 'Membaca .DOCX...' : 'Unggah .DOCX / .JSON / .CSV'}</span>
                <input
                  type="file"
                  accept=".docx,.json,.csv,.tsv,.txt"
                  disabled={parsingFile || importing}
                  onChange={handleFileUpload}
                  className="sr-only"
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  setDocxInfo(null);
                  setRawInput(buildSampleBulkJson(activeMapel, activeSemester));
                }}
                className="btn-depth inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-violet-700" />
                <span>Isi Contoh JSON</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDocxInfo(null);
                  setRawInput(buildSampleBulkCsv(activeMapel, activeSemester));
                }}
                className="btn-depth inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                <span>Isi Contoh CSV</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadCsvTemplate}
                className="btn-depth inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50"
              >
                <Download className="w-3.5 h-3.5 text-sky-700" />
                <span>Unduh Template CSV</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={useDefaultsForMissing}
                  onChange={(e) => setUseDefaultsForMissing(e.target.checked)}
                  className="rounded border-slate-300 text-violet-700 focus:ring-violet-600"
                />
                <span>
                  Lengkapi kolom kosong dengan <strong>{getMapelLabel(activeMapel)} · {activeSemester}</strong>
                </span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-800 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoActivateImported}
                  onChange={(e) => setAutoActivateImported(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
                <span>Aktifkan paket otomatis</span>
              </label>
            </div>
          </div>

          {/* DOCX Parse Info Banner */}
          {docxInfo && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-bold text-indigo-950">
                  <FileText className="w-4 h-4 text-indigo-700" />
                  <span>Hasil Baca Word: {docxInfo.fileName}</span>
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {docxInfo.meta.mapel && (
                    <span className="px-2 py-0.5 rounded-md bg-white border border-indigo-200 font-semibold text-indigo-900">
                      {docxInfo.meta.mapel}
                    </span>
                  )}
                  {docxInfo.meta.semester && (
                    <span className="px-2 py-0.5 rounded-md bg-white border border-indigo-200 font-semibold text-indigo-900">
                      {docxInfo.meta.semester}
                    </span>
                  )}
                  {docxInfo.meta.jenisTes && (
                    <span className="px-2 py-0.5 rounded-md bg-white border border-indigo-200 font-semibold text-indigo-900">
                      {docxInfo.meta.jenisTes}
                    </span>
                  )}
                  {docxInfo.meta.paket && (
                    <span className="px-2 py-0.5 rounded-md bg-white border border-indigo-200 font-semibold text-indigo-900">
                      {docxInfo.meta.paket}
                    </span>
                  )}
                  {docxInfo.wacanaCount > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-indigo-100 border border-indigo-200 font-bold text-indigo-900">
                      {docxInfo.wacanaCount} Wacana Terdeteksi
                    </span>
                  )}
                  {docxInfo.meta.durasiMenit && docxInfo.meta.durasiMenit > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 border border-emerald-200 font-bold text-emerald-900">
                      <Clock className="w-3 h-3" />
                      Durasi {docxInfo.meta.durasiMenit} menit
                    </span>
                  )}
                </div>
              </div>
              {docxInfo.warnings.length > 0 && (
                <ul className="text-[11px] text-amber-800 space-y-0.5">
                  {docxInfo.warnings.map((w, idx) => (
                    <li key={idx}>• {w}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Supported Schema Info */}
          <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-[11px] text-slate-600 leading-relaxed">
            <span className="font-bold text-slate-800">Format yang didukung:</span> File Word{' '}
            <code className="text-violet-800">.docx</code> (Identitas Paket, Wacana{' '}
            <code className="text-violet-800">W-01</code> dst. dengan bold/italic/perataan, blok{' '}
            <code className="text-violet-800">SOAL ... | TIPE: ... | BOBOT: ... | BAB: ...</code>, opsi a–d,{' '}
            <code className="text-violet-800">KUNCI JAWABAN</code>, atau tabel soal), serta JSON/CSV dengan properti:{' '}
            <code className="text-violet-800">idSoal</code>,{' '}
            <code className="text-violet-800">mapel</code>*,{' '}
            <code className="text-violet-800">semester</code>*,{' '}
            <code className="text-violet-800">jenisTes</code>*,{' '}
            <code className="text-violet-800">paket</code>,{' '}
            <code className="text-violet-800">babTopik</code>,{' '}
            <code className="text-violet-800">tipeSoal</code>,{' '}
            <code className="text-violet-800">bobot</code>,{' '}
            <code className="text-violet-800">indikator</code>,{' '}
            <code className="text-violet-800">teksBacaan</code>,{' '}
            <code className="text-violet-800">gambarUrl</code>,{' '}
            <code className="text-violet-800">pertanyaan</code>*,{' '}
            <code className="text-violet-800">opsi</code>,{' '}
            <code className="text-violet-800">kunciJawaban</code>*.
          </div>

          {/* Input Textarea */}
          <div>
            <label
              htmlFor="bulk-import-textarea"
              className="block text-xs font-bold text-slate-800 mb-1.5"
            >
              Hasil Pembacaan Word (.docx) atau Tempel Data JSON / CSV / Tabel
            </label>
            <textarea
              id="bulk-import-textarea"
              rows={7}
              value={rawInput}
              onChange={(e) => {
                setRawInput(e.target.value);
                if (docxInfo) setDocxInfo(null);
              }}
              placeholder="Klik 'Unggah .DOCX / .JSON / .CSV' di atas atau tempel array JSON [...] / tabel CSV ber-header di sini..."
              className="w-full px-3.5 py-2.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-violet-600 focus:bg-white"
            />
          </div>

          {/* Validation Summary & Preview */}
          {parsed.format !== 'empty' && (
            <div className="space-y-3">
              {parsed.parseError ? (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{parsed.parseError}</span>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                      <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-800 border border-slate-200 tabular-nums">
                        Format: {docxInfo ? 'WORD (.DOCX)' : parsed.format.toUpperCase()} · {parsed.rows.length} baris
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 tabular-nums">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{parsed.validCount} Valid</span>
                      </span>
                      {parsed.errorCount > 0 && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 border border-rose-200 tabular-nums">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>{parsed.errorCount} Perlu Perbaikan</span>
                        </span>
                      )}
                    </div>

                    {parsed.errorCount > 0 && parsed.validCount > 0 && (
                      <button
                        type="button"
                        onClick={handleRemoveErrorRows}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus Baris Error</span>
                      </button>
                    )}
                  </div>

                  <div className="border border-slate-200 rounded-xl overflow-hidden max-h-64 overflow-y-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                        <tr>
                          <th className="py-2 px-3">#</th>
                          <th className="py-2 px-3">ID Soal</th>
                          <th className="py-2 px-3">Mapel · Sem</th>
                          <th className="py-2 px-3">Tes · Paket</th>
                          <th className="py-2 px-3">Pertanyaan &amp; Aset</th>
                          <th className="py-2 px-3">Kunci</th>
                          <th className="py-2 px-3">Status Validasi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {parsed.rows.map((r) => {
                          const hasErr = r.errors.length > 0;
                          const hasWacana = !isWacanaEmpty(r.item.Teks_Bacaan);
                          const hasImg = Boolean((r.item.Gambar_URL || '').trim());
                          return (
                            <tr
                              key={`${r.rowIndex}-${r.item.ID_Soal}`}
                              className={hasErr ? 'bg-rose-50/55' : 'hover:bg-slate-50/70'}
                            >
                              <td className="py-2 px-3 font-mono tabular-nums text-slate-500">
                                {r.rowIndex}
                              </td>
                              <td className="py-2 px-3 font-mono text-[11px] text-slate-800 whitespace-nowrap">
                                {r.item.ID_Soal}
                                {r.idGenerated && (
                                  <span className="block text-[10px] text-slate-500">(otomatis)</span>
                                )}
                              </td>
                              <td className="py-2 px-3 whitespace-nowrap">
                                <span className="font-semibold text-slate-900">
                                  {getMapelLabel(r.item.Mapel)}
                                </span>
                                <span className="block text-[11px] text-slate-500">
                                  {r.item.Semester}
                                </span>
                              </td>
                              <td className="py-2 px-3 whitespace-nowrap">
                                <span className="font-semibold text-slate-800">
                                  {r.item.Jenis_Tes} · {r.item.Paket_Soal}
                                </span>
                                <span className="block text-[11px] text-slate-500">
                                  {r.item.Tipe_Soal} (Bobot {r.item.Bobot || 1})
                                </span>
                              </td>
                              <td className="py-2 px-3 max-w-xs">
                                <p className="text-slate-900 line-clamp-2">{r.item.Pertanyaan || '-'}</p>
                                {(hasWacana || hasImg) && (
                                  <div className="flex items-center gap-1.5 mt-1">
                                    {hasWacana && (
                                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-semibold">
                                        <BookOpen className="w-2.5 h-2.5" />
                                        Wacana
                                      </span>
                                    )}
                                    {hasImg && (
                                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-semibold">
                                        <ImageIcon className="w-2.5 h-2.5" />
                                        Gambar
                                      </span>
                                    )}
                                  </div>
                                )}
                              </td>
                              <td className="py-2 px-3 font-mono font-semibold text-slate-800 max-w-[140px] truncate">
                                {r.item.Kunci_Jawaban || '-'}
                              </td>
                              <td className="py-2 px-3">
                                {hasErr ? (
                                  <ul className="space-y-0.5 text-[11px] font-semibold text-rose-700">
                                    {r.errors.map((err, i) => (
                                      <li key={i}>• {err}</li>
                                    ))}
                                  </ul>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    Siap Impor
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-600">
            {progressText ||
              'Data diimpor ke tab mata pelajaran & semester masing-masing tanpa menimpa soal lama.'}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={importing}
              onClick={onClose}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={
                importing ||
                parsingFile ||
                Boolean(parsed.parseError) ||
                parsed.validCount === 0 ||
                parsed.errorCount > 0
              }
              onClick={handleSaveBulk}
              className="btn-depth inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-bold text-white bg-violet-700 hover:bg-violet-800 border border-violet-600 rounded-xl disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              <span>
                {importing
                  ? 'Mengimpor...'
                  : `Simpan ${parsed.validCount > 0 ? parsed.validCount : ''} Soal`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
