import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Copy,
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
  isGambarPlaceholderUrl,
  parseAndValidateBulkSoal,
} from '../../utils/bulkSoalImport';
import {
  DocxParseMeta,
  DocxSoalReviewNote,
  parseDocxToSoalRecords,
} from '../../utils/docxSoalParser';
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

function isEmbeddedImageUrl(url?: string): boolean {
  return /^data:image\//i.test(String(url || '').trim());
}

function isDriveRateLimitError(msg: string): boolean {
  const lower = msg.toLowerCase();
  return (
    lower.includes('batas terlampaui') ||
    lower.includes('limit exceeded') ||
    lower.includes('too many times') ||
    lower.includes('quota') ||
    lower.includes('rate limit')
  );
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildServerSoalPayload(item: SoalItem) {
  const targetMapel = normalizeMapelCode(item.Mapel);
  const nonPg = isNonPgTipe(item.Tipe_Soal);
  const paketBersih = normalizePaketSoal(item.Paket_Soal);
  const semBersih = normalizeSemester(item.Semester);
  const cleanWacana = item.Teks_Bacaan || '';
  const rawImg = String(item.Gambar_URL || '').trim();
  // Hindari mengirim placeholder maupun base64 besar ke Google Sheets / Drive saat impor massal
  const safeImgUrl =
    isGambarPlaceholderUrl(rawImg) || isEmbeddedImageUrl(rawImg) ? '' : rawImg;
  return {
    isNew: true,
    skipDriveUpload: true,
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
    Gambar_URL: safeImgUrl,
    ...(item.Agama_Kepercayaan
      ? {
          Agama_Kepercayaan: String(item.Agama_Kepercayaan),
          agama_kepercayaan: String(item.Agama_Kepercayaan),
        }
      : {}),
    Status: item.Status || 'Aktif',
    status: item.Status || 'Aktif',
    Kisi_Kisi: item.Kisi_Kisi || '',
    kisi_kisi: item.Kisi_Kisi || '',
  };
}

const AGAMA_OPTIONS = ['Hindu', 'Islam', 'Kristen', 'Katolik', 'Buddha', 'Konghucu'] as const;

function isAgamaMapelName(mapel?: string): boolean {
  return Boolean(mapel && /agama|pai\b|pak\b|pah\b|pab\b|budi\s*pekerti/i.test(mapel));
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
  const [targetMapel, setTargetMapel] = useState(activeMapel);
  const [targetSemester, setTargetSemester] = useState<'Semester 1' | 'Semester 2'>(activeSemester);
  const [targetJenisTes, setTargetJenisTes] = useState<'UH' | 'STS' | 'SAS' | 'SAT'>('UH');
  const [targetPaket, setTargetPaket] = useState('Paket 1');
  const [targetAgama, setTargetAgama] = useState('Hindu');
  const [copiedJson, setCopiedJson] = useState(false);
  const [parsingFile, setParsingFile] = useState(false);
  const [docxInfo, setDocxInfo] = useState<{
    fileName: string;
    meta: DocxParseMeta;
    formatDetected: 'template-blok' | 'naskah-guru' | 'tabel' | 'kosong';
    totalSoal: number;
    wacanaCount: number;
    kunciMappedCount: number;
    kunciTotalCount: number;
    reviewNotes: DocxSoalReviewNote[];
    warnings: string[];
  } | null>(null);
  const [importing, setImporting] = useState(false);
  const isImportingRef = useRef(false);
  const [duplicateMode, setDuplicateMode] = useState<'skip' | 'upsert'>('skip');
  const [lastImportSummary, setLastImportSummary] = useState<{
    inserted: number;
    updated: number;
    skipped: number;
    mode: 'skip' | 'upsert';
  } | null>(null);
  const [progressText, setProgressText] = useState('');

  useEffect(() => {
    if (isOpen) {
      setTargetMapel(activeMapel);
      setTargetSemester(activeSemester);
    }
  }, [isOpen, activeMapel, activeSemester]);

  const mapelSelectOptions = useMemo(() => {
    const list = [...daftarMapel];
    if (targetMapel && !list.includes(targetMapel)) {
      list.unshift(targetMapel);
    }
    return list;
  }, [daftarMapel, targetMapel]);

  const showAgamaField = isAgamaMapelName(targetMapel);

  const parsed = useMemo(
    () =>
      parseAndValidateBulkSoal(rawInput, existingSoal, mapelSelectOptions, {
        useDefaultsForMissing,
        mapel: targetMapel,
        semester: targetSemester,
        jenisTes: targetJenisTes,
        paket: targetPaket,
        agamaKepercayaan: showAgamaField ? targetAgama : undefined,
      }),
    [
      rawInput,
      existingSoal,
      mapelSelectOptions,
      useDefaultsForMissing,
      targetMapel,
      targetSemester,
      targetJenisTes,
      targetPaket,
      showAgamaField,
      targetAgama,
    ]
  );

  if (!isOpen) return null;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isImportingRef.current || importing) {
      e.target.value = '';
      return;
    }
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLastImportSummary(null);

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
        const res = await parseDocxToSoalRecords(file, {
          defaultMapel: targetMapel,
          defaultSemester: targetSemester,
          defaultJenisTes: targetJenisTes,
          defaultPaket: targetPaket,
          agamaKepercayaan: showAgamaField ? targetAgama : undefined,
          knownMapelList: mapelSelectOptions,
        });
        if (res.records.length === 0) {
          setRawInput('');
          setDocxInfo({
            fileName: file.name,
            meta: res.meta,
            formatDetected: res.formatDetected,
            totalSoal: 0,
            wacanaCount: res.wacanaCount,
            kunciMappedCount: 0,
            kunciTotalCount: res.kunciTotalCount,
            reviewNotes: [],
            warnings: res.warnings,
          });
          onNotify(
            'warning',
            res.kunciTotalCount > 0
              ? 'Naskah soal gagal terbaca (0 pertanyaan terdeteksi)'
              : 'Tidak ada butir soal terdeteksi di file Word',
            res.warnings[0] || 'Pastikan format penomoran soal atau tabel sesuai template Word.'
          );
          return;
        }
        setDocxInfo({
          fileName: file.name,
          meta: res.meta,
          formatDetected: res.formatDetected,
          totalSoal: res.records.length,
          wacanaCount: res.wacanaCount,
          kunciMappedCount: res.kunciMappedCount,
          kunciTotalCount: res.kunciTotalCount,
          reviewNotes: res.reviewNotes,
          warnings: res.warnings,
        });
        setRawInput(JSON.stringify(res.records, null, 2));
        onNotify(
          'success',
          `File Word berhasil dibaca (${res.records.length} soal)`,
          `${res.kunciMappedCount}/${res.records.length} kunci terpetakan. Periksa pratinjau validasi sebelum menyimpan.`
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

  const buildExportJsonString = (): string => {
    if (parsed.rows.length > 0 && !parsed.parseError) {
      const normalized = parsed.rows.map((r) => {
        const it = r.item;
        const nonPg = isNonPgTipe(it.Tipe_Soal);
        const agamaVal = it.Agama_Kepercayaan ? String(it.Agama_Kepercayaan).trim() : '';
        return {
          idSoal: it.ID_Soal,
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
          ...(agamaVal ? { agamaKepercayaan: agamaVal } : {}),
          status: it.Status || 'Aktif',
        };
      });
      return JSON.stringify(normalized, null, 2);
    }
    return rawInput.trim();
  };

  const handleCopyJson = async () => {
    const jsonText = buildExportJsonString();
    if (!jsonText) {
      onNotify('warning', 'Belum ada data JSON untuk disalin');
      return;
    }
    try {
      await navigator.clipboard.writeText(jsonText);
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 2000);
      onNotify('success', 'JSON berhasil disalin', 'Siap ditempel atau diarsipkan.');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = jsonText;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        setCopiedJson(true);
        setTimeout(() => setCopiedJson(false), 2000);
        onNotify('success', 'JSON berhasil disalin');
      } catch {
        onNotify('error', 'Gagal menyalin JSON otomatis');
      } finally {
        document.body.removeChild(ta);
      }
    }
  };

  const handleDownloadJson = () => {
    const jsonText = buildExportJsonString();
    if (!jsonText) {
      onNotify('warning', 'Belum ada data JSON untuk diunduh');
      return;
    }
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeMapel = (docxInfo?.meta?.mapel || targetMapel || 'soal').replace(/[^a-zA-Z0-9_-]/g, '');
    const safeSem = (docxInfo?.meta?.semester || targetSemester || 'S1').replace(/\s+/g, '');
    const safeJenis = (docxInfo?.meta?.jenisTes || targetJenisTes || 'UH').replace(/[^a-zA-Z0-9_-]/g, '');
    const safePaket = (docxInfo?.meta?.paket || targetPaket || 'Paket1').replace(/\s+/g, '');
    a.href = url;
    a.download = `impor-soal-${safeMapel}-${safeSem}-${safeJenis}-${safePaket}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('success', 'File JSON berhasil diunduh');
  };

  const handleDownloadCsvTemplate = () => {
    const csv = buildSampleBulkCsv(targetMapel, targetSemester);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `template-impor-soal-${targetMapel}-${targetSemester.replace(/\s+/g, '')}.csv`;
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
          ...(it.Agama_Kepercayaan ? { agamaKepercayaan: String(it.Agama_Kepercayaan) } : {}),
          status: it.Status,
        };
      });
    setRawInput(JSON.stringify(validItems, null, 2));
    onNotify('info', 'Baris bermasalah dibersihkan', `${validItems.length} soal valid siap disimpan.`);
  };

  const handleSaveBulk = async () => {
    // Synchronous guard so rapid double-clicks can never trigger duplicate requests
    if (isImportingRef.current || importing) return;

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

    // Pisahkan soal baru vs duplikat sesuai mode Lewati (skip) / Timpa (upsert)
    const deferredImageNumbers: number[] = [];
    const seenResolvedIds = new Set<string>();
    const itemsToSave: SoalItem[] = [];
    let plannedNewCount = 0;
    let plannedUpdateCount = 0;
    let plannedSkipCount = 0;

    parsed.rows.forEach((r) => {
      const isDuplicate = Boolean(r.duplicateOfId);
      if (isDuplicate && duplicateMode === 'skip') {
        plannedSkipCount += 1;
        return;
      }

      const resolvedId =
        isDuplicate && duplicateMode === 'upsert' && r.duplicateOfId
          ? r.duplicateOfId
          : r.item.ID_Soal;
      const resolvedKey = resolvedId.trim().toLowerCase();

      // Hindari mengirim ID ganda di dalam batch yang sama
      if (seenResolvedIds.has(resolvedKey)) {
        plannedSkipCount += 1;
        return;
      }
      seenResolvedIds.add(resolvedKey);

      const rawImg = String(r.item.Gambar_URL || '').trim();
      const needsSeparateUpload = isGambarPlaceholderUrl(rawImg) || isEmbeddedImageUrl(rawImg);
      if (needsSeparateUpload) {
        deferredImageNumbers.push(r.rowIndex);
      }

      if (isDuplicate) plannedUpdateCount += 1;
      else plannedNewCount += 1;

      itemsToSave.push({
        ...r.item,
        ID_Soal: resolvedId,
        Gambar_URL: needsSeparateUpload ? '' : rawImg,
        Status: autoActivateImported ? 'Aktif' : r.item.Status || 'Aktif',
      });
    });

    if (itemsToSave.length === 0) {
      setLastImportSummary({
        inserted: 0,
        updated: 0,
        skipped: plannedSkipCount,
        mode: duplicateMode,
      });
      onNotify(
        'info',
        'Tidak ada soal baru untuk disimpan',
        `${plannedSkipCount} soal duplikat dilewati. Ubah ke mode "Timpa data lama" jika ingin memperbarui soal yang sudah ada.`
      );
      return;
    }

    isImportingRef.current = true;
    setImporting(true);
    setLastImportSummary(null);
    setProgressText(`Menyimpan ${itemsToSave.length} butir soal...`);

    const savedItemsFromServer: Array<Record<string, unknown>> = [];
    let savedSoFarCount = 0;
    let serverInsertedTotal = 0;
    let serverUpdatedTotal = 0;
    let serverSkippedTotal = 0;
    let hasServerBreakdown = false;

    try {
      const payloads = itemsToSave.map(buildServerSoalPayload);
      const BATCH_SIZE = 15;
      let useBatchEndpoint = true;

      const postWithSingleBackoff = async <T,>(
        action: string,
        body: Record<string, unknown>
      ): Promise<{ data?: T; message?: string }> => {
        try {
          return await gasPost<T>(action, body);
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : String(err);
          if (isDriveRateLimitError(errMsg)) {
            setProgressText('Batas Drive sementara tercapai, mencoba ulang sebentar...');
            await sleepMs(2500);
            return await gasPost<T>(action, body);
          }
          throw err;
        }
      };

      for (let i = 0; i < payloads.length; i += BATCH_SIZE) {
        const batch = payloads.slice(i, i + BATCH_SIZE);
        setProgressText(
          `Menyimpan batch ${Math.min(i + batch.length, payloads.length)} dari ${payloads.length} soal...`
        );
        if (useBatchEndpoint) {
          try {
            const res = await postWithSingleBackoff<{
              items?: Array<Record<string, unknown>>;
              insertedCount?: number;
              updatedCount?: number;
              skippedCount?: number;
            }>('bulkUpsertSoal', {
              items: batch,
              skipDriveUpload: true,
              duplicateMode,
            });
            if (Array.isArray(res.data?.items)) {
              savedItemsFromServer.push(...res.data.items);
            } else {
              batch.forEach((b) => savedItemsFromServer.push(b));
            }
            if (
              typeof res.data?.insertedCount === 'number' ||
              typeof res.data?.updatedCount === 'number' ||
              typeof res.data?.skippedCount === 'number'
            ) {
              hasServerBreakdown = true;
              serverInsertedTotal += Number(res.data?.insertedCount || 0);
              serverUpdatedTotal += Number(res.data?.updatedCount || 0);
              serverSkippedTotal += Number(res.data?.skippedCount || 0);
            }
            savedSoFarCount += batch.length;
            if (i + BATCH_SIZE < payloads.length) {
              await sleepMs(400);
            }
            continue;
          } catch (batchErr) {
            const msg = batchErr instanceof Error ? batchErr.message.toLowerCase() : '';
            if (!msg.includes('action tidak dikenali')) {
              throw batchErr;
            }
            // Server belum mendukung bulkUpsertSoal -> lanjut fallback berurutan (1 per 1)
            useBatchEndpoint = false;
          }
        }

        // Fallback aman: kirim 1 per 1 secara berurutan (hindari panggilan Drive paralel)
        for (let j = 0; j < batch.length; j++) {
          const singlePayload = batch[j];
          const globalIndex = i + j + 1;
          setProgressText(`Menyimpan ${globalIndex} dari ${payloads.length} soal (mode berurutan)...`);
          const res = await postWithSingleBackoff<Record<string, unknown>>(
            'upsertSoal',
            singlePayload
          );
          savedItemsFromServer.push(res.data || singlePayload);
          savedSoFarCount += 1;
          if (globalIndex < payloads.length) {
            await sleepMs(600);
          }
        }
      }

      const serverById = new Map<string, Record<string, unknown>>();
      savedItemsFromServer.forEach((srv) => {
        const sid = String(srv?.ID_Soal ?? srv?.id ?? '').trim().toLowerCase();
        if (sid) serverById.set(sid, srv);
      });

      const finalSavedList: SoalItem[] = hasServerBreakdown
        ? itemsToSave
            .filter((item) => serverById.has(item.ID_Soal.trim().toLowerCase()))
            .map((item) => {
              const srv = serverById.get(item.ID_Soal.trim().toLowerCase())!;
              const finalId = String(srv.ID_Soal ?? item.ID_Soal).trim() || item.ID_Soal;
              return {
                ...item,
                ID_Soal: finalId,
                Gambar_URL: '',
                ...(item.Gambar_URL ? { Gambar_URL: item.Gambar_URL } : {}),
                Status: autoActivateImported ? 'Aktif' : item.Status,
              };
            })
        : itemsToSave.map((item, idx) => {
            const srv = savedItemsFromServer[idx];
            const finalId = srv
              ? String(srv.ID_Soal ?? item.ID_Soal).trim() || item.ID_Soal
              : item.ID_Soal;
            return {
              ...item,
              ID_Soal: finalId,
              Gambar_URL: '',
              ...(item.Gambar_URL ? { Gambar_URL: item.Gambar_URL } : {}),
              Status: autoActivateImported ? 'Aktif' : item.Status,
            };
          });

      // Simpan cache wacana lokal & kirim fallback server CUKUP 1x per mapel (bukan per soal)
      const wacanaByMapel = new Map<string, Array<{ id: string; text: string }>>();
      finalSavedList.forEach((item, idx) => {
        const cleanWacana = item.Teks_Bacaan || '';
        saveSoalWacana(item.ID_Soal, cleanWacana);
        recordPendingSavedSoal(item, true);
        const srv = hasServerBreakdown
          ? serverById.get(item.ID_Soal.trim().toLowerCase())
          : savedItemsFromServer[idx];
        const srvWacana = srv ? resolveSoalTeksBacaan(srv) : '';
        if (cleanWacana && cleanWacana !== srvWacana) {
          const mapelKey = normalizeMapelCode(item.Mapel);
          if (!wacanaByMapel.has(mapelKey)) wacanaByMapel.set(mapelKey, []);
          wacanaByMapel.get(mapelKey)!.push({ id: item.ID_Soal, text: cleanWacana });
        }
      });

      const mergedPool = [...existingSoal, ...finalSavedList];
      for (const [mapelKey, entries] of wacanaByMapel.entries()) {
        if (entries.length === 0) continue;
        try {
          const nextMap: Record<string, string> = {};
          mergedPool.forEach((s) => {
            if (normalizeMapelCode(s.Mapel) !== mapelKey) return;
            const sid = String(s.ID_Soal || '').trim();
            const w = resolveSoalTeksBacaan(s);
            if (sid && w) nextMap[sid] = w;
          });
          entries.forEach((entry) => {
            if (entry.id && entry.text) nextMap[entry.id] = entry.text;
          });
          let serialized = JSON.stringify(nextMap);
          if (serialized.length > 45000) {
            const trimmedMap: Record<string, string> = {};
            for (const entry of entries) {
              trimmedMap[entry.id] = entry.text;
              if (JSON.stringify(trimmedMap).length > 45000) {
                delete trimmedMap[entry.id];
                break;
              }
            }
            serialized = JSON.stringify(trimmedMap);
          }
          await gasPost('savePengaturan', {
            pengaturan: { [`SOAL_WACANA_${mapelKey}`]: serialized },
          });
        } catch {
          // Local wacana cache remains intact; avoid failing already-saved questions
          if (entries.length === 1) {
            try {
              await syncSoalWacanaToServer(mapelKey, entries[0].id, entries[0].text, mergedPool);
            } catch {
              // Ignore fallback error
            }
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
            const updatedJson = await saveDurasiPaketToServer(
              latestPengaturan,
              durKey,
              detectedDurasi
            );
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

      const finalInserted = hasServerBreakdown ? serverInsertedTotal : plannedNewCount;
      const finalUpdated = hasServerBreakdown ? serverUpdatedTotal : plannedUpdateCount;
      const finalSkipped = hasServerBreakdown
        ? plannedSkipCount + serverSkippedTotal
        : plannedSkipCount;

      const summaryParts: string[] = [];
      summaryParts.push(`${finalInserted} soal baru`);
      if (finalUpdated > 0) summaryParts.push(`${finalUpdated} ditimpa`);
      if (finalSkipped > 0) summaryParts.push(`${finalSkipped} duplikat dilewati`);
      const summaryLine = summaryParts.join(' · ');

      const imageNotice =
        deferredImageNumbers.length > 0
          ? ` Gambar perlu diunggah terpisah untuk: ${deferredImageNumbers
              .map((n) => `No. ${n}`)
              .join(', ')}.`
          : '';

      onNotify(
        deferredImageNumbers.length > 0 ? 'warning' : 'success',
        `Impor selesai: ${summaryLine}`,
        `${
          autoActivateImported
            ? 'Status soal disetel Aktif & tidak membuat baris ganda.'
            : 'Tersimpan di Bank Soal tanpa membuat baris ganda.'
        }${imageNotice}`
      );
      setLastImportSummary({
        inserted: finalInserted,
        updated: finalUpdated,
        skipped: finalSkipped,
        mode: duplicateMode,
      });
      setRawInput('');
      setDocxInfo(null);
      await onImportComplete(finalSavedList);
      onClose();
    } catch (err) {
      const serverMsg =
        err instanceof Error ? err.message : 'Terjadi kendala saat menyimpan ke server.';
      const partialNote =
        savedSoFarCount > 0 ? ` (${savedSoFarCount} soal sebelumnya sudah terkirim ke server.)` : '';
      const driveHint = isDriveRateLimitError(serverMsg)
        ? ' Tunggu beberapa saat lalu coba lagi, atau perbarui/deploy ulang Kode.gs agar penyimpanan batch tidak memanggil Google Drive berulang.'
        : '';
      onNotify(
        'error',
        'Gagal mengimpor soal',
        `${serverMsg}${partialNote}${driveHint}`
      );
    } finally {
      isImportingRef.current = false;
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
              <label
                aria-disabled={parsingFile || importing}
                className={`btn-depth inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold text-white bg-violet-700 border border-violet-600 hover:bg-violet-800 ${
                  parsingFile || importing ? 'opacity-50 pointer-events-none cursor-not-allowed' : 'cursor-pointer'
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {importing
                    ? 'Mengimpor...'
                    : parsingFile
                    ? 'Membaca .DOCX...'
                    : 'Unggah .DOCX / .JSON / .CSV'}
                </span>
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
                disabled={parsingFile || importing}
                onClick={() => {
                  setDocxInfo(null);
                  setLastImportSummary(null);
                  setRawInput(buildSampleBulkJson(targetMapel, targetSemester));
                }}
                className="btn-depth inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-violet-700" />
                <span>Isi Contoh JSON</span>
              </button>
              <button
                type="button"
                disabled={parsingFile || importing}
                onClick={() => {
                  setDocxInfo(null);
                  setLastImportSummary(null);
                  setRawInput(buildSampleBulkCsv(targetMapel, targetSemester));
                }}
                className="btn-depth inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                <span>Isi Contoh CSV</span>
              </button>
              <button
                type="button"
                disabled={parsingFile || importing}
                onClick={handleDownloadCsvTemplate}
                className="btn-depth inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5 text-sky-700" />
                <span>Unduh Template CSV</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  disabled={importing}
                  checked={useDefaultsForMissing}
                  onChange={(e) => setUseDefaultsForMissing(e.target.checked)}
                  className="rounded border-slate-300 text-violet-700 focus:ring-violet-600"
                />
                <span>
                  Lengkapi kolom kosong dengan <strong>{getMapelLabel(targetMapel)} · {targetSemester}</strong>
                </span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-800 cursor-pointer select-none">
                <input
                  type="checkbox"
                  disabled={importing}
                  checked={autoActivateImported}
                  onChange={(e) => setAutoActivateImported(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
                <span>Aktifkan paket otomatis</span>
              </label>
              <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 border border-slate-200">
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => setDuplicateMode('skip')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors disabled:opacity-50 ${
                    duplicateMode === 'skip'
                      ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Lewati Duplikat
                </button>
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => setDuplicateMode('upsert')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors disabled:opacity-50 ${
                    duplicateMode === 'upsert'
                      ? 'bg-amber-100 text-amber-900 shadow-xs border border-amber-300'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Timpa Data Lama
                </button>
              </div>
            </div>
          </div>

          {/* Target Context Bar for Word / Missing Fields */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wide text-slate-600 mb-1">
                Mapel Aktif
              </label>
              <select
                value={targetMapel}
                onChange={(e) => setTargetMapel(e.target.value)}
                disabled={importing || parsingFile}
                className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-violet-600"
              >
                {mapelSelectOptions.map((code) => (
                  <option key={code} value={code}>
                    {getMapelLabel(code)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wide text-slate-600 mb-1">
                Semester
              </label>
              <select
                value={targetSemester}
                onChange={(e) =>
                  setTargetSemester(e.target.value === 'Semester 2' ? 'Semester 2' : 'Semester 1')
                }
                disabled={importing || parsingFile}
                className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-violet-600"
              >
                <option value="Semester 1">Semester 1</option>
                <option value="Semester 2">Semester 2</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wide text-slate-600 mb-1">
                Jenis Tes
              </label>
              <select
                value={targetJenisTes}
                onChange={(e) =>
                  setTargetJenisTes(e.target.value as 'UH' | 'STS' | 'SAS' | 'SAT')
                }
                disabled={importing || parsingFile}
                className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-violet-600"
              >
                <option value="UH">UH</option>
                <option value="STS">STS</option>
                <option value="SAS">SAS</option>
                <option value="SAT">SAT</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wide text-slate-600 mb-1">
                Paket Soal
              </label>
              <input
                type="text"
                value={targetPaket}
                onChange={(e) => setTargetPaket(e.target.value)}
                disabled={importing || parsingFile}
                placeholder="Paket 1"
                className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-violet-600"
              />
            </div>
            {showAgamaField && (
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wide text-slate-600 mb-1">
                  Agama / Kepercayaan
                </label>
                <select
                  value={targetAgama}
                  onChange={(e) => setTargetAgama(e.target.value)}
                  disabled={importing || parsingFile}
                  className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-violet-600"
                >
                  {AGAMA_OPTIONS.map((ag) => (
                    <option key={ag} value={ag}>
                      {ag}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* DOCX Parse Info Banner */}
          {docxInfo && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-bold text-indigo-950">
                  <FileText className="w-4 h-4 text-indigo-700" />
                  <span>Hasil Baca Word: {docxInfo.fileName}</span>
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded-md bg-violet-100 border border-violet-200 font-bold text-violet-900">
                    {docxInfo.formatDetected === 'naskah-guru'
                      ? 'Format Naskah Guru'
                      : docxInfo.formatDetected === 'template-blok'
                      ? 'Format Blok SOAL'
                      : docxInfo.formatDetected === 'tabel'
                      ? 'Format Tabel Word'
                      : 'Kosong'}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-white border border-indigo-200 font-bold text-indigo-900 tabular-nums">
                    {docxInfo.totalSoal} Soal Terbaca
                  </span>
                  {docxInfo.totalSoal > 0 && (
                    <span
                      className={`px-2 py-0.5 rounded-md border font-bold tabular-nums ${
                        docxInfo.kunciMappedCount === docxInfo.totalSoal
                          ? 'bg-emerald-100 border-emerald-200 text-emerald-900'
                          : 'bg-amber-100 border-amber-200 text-amber-900'
                      }`}
                    >
                      {docxInfo.kunciMappedCount}/{docxInfo.totalSoal} Kunci Terpetakan
                    </span>
                  )}
                  {docxInfo.meta.mapel && (
                    <span className="px-2 py-0.5 rounded-md bg-white border border-indigo-200 font-semibold text-indigo-900">
                      {getMapelLabel(docxInfo.meta.mapel)}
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
                  {docxInfo.meta.agamaKepercayaan && (
                    <span className="px-2 py-0.5 rounded-md bg-white border border-indigo-200 font-semibold text-indigo-900">
                      Agama: {docxInfo.meta.agamaKepercayaan}
                    </span>
                  )}
                  {docxInfo.wacanaCount > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-indigo-100 border border-indigo-200 font-bold text-indigo-900">
                      {docxInfo.wacanaCount} Wacana / Konteks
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
              {docxInfo.reviewNotes.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50/90 px-3 py-2 text-[11px] text-amber-900 space-y-1">
                  <p className="font-bold inline-flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {docxInfo.reviewNotes.length} nomor soal perlu dicek ulang sebelum simpan:
                    </span>
                  </p>
                  <ul className="space-y-0.5 max-h-24 overflow-y-auto pl-4 list-disc">
                    {docxInfo.reviewNotes.map((note, idx) => (
                      <li key={idx}>
                        <span className="font-bold">No. {note.nomor}</span>
                        {note.idSoal ? ` (${note.idSoal})` : ''}: {note.reasons.join('; ')}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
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
            <code className="text-violet-800">.docx</code> (naskah ujian standar guru bernomor{' '}
            <code className="text-violet-800">1. ...</code> dengan opsi 2 kolom/tab &amp; tabel{' '}
            <code className="text-violet-800">KUNCI JAWABAN</code> multi-kolom, maupun template blok{' '}
            <code className="text-violet-800">SOAL ... | TIPE: ... | BOBOT: ... | BAB: ...</code> +{' '}
            <code className="text-violet-800">W-01</code>, atau tabel soal), serta JSON/CSV dengan properti:{' '}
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
            <code className="text-violet-800">kunciJawaban</code>*,{' '}
            <code className="text-violet-800">agamaKepercayaan</code>.
          </div>

          {/* Input Textarea */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="bulk-import-textarea"
                className="block text-xs font-bold text-slate-800"
              >
                Hasil Pembacaan Word (.docx) atau Tempel Data JSON / CSV / Tabel
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!rawInput.trim() || parsingFile || importing}
                  onClick={handleCopyJson}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-45"
                >
                  {copiedJson ? (
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-violet-700" />
                  )}
                  <span>{copiedJson ? 'Tersalin' : 'Salin JSON'}</span>
                </button>
                <button
                  type="button"
                  disabled={!rawInput.trim() || parsingFile || importing}
                  onClick={handleDownloadJson}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-45"
                >
                  <Download className="w-3.5 h-3.5 text-sky-700" />
                  <span>Unduh JSON</span>
                </button>
              </div>
            </div>
            <textarea
              id="bulk-import-textarea"
              rows={7}
              disabled={importing}
              value={rawInput}
              onChange={(e) => {
                setRawInput(e.target.value);
                if (docxInfo) setDocxInfo(null);
                if (lastImportSummary) setLastImportSummary(null);
              }}
              placeholder="Klik 'Unggah .DOCX / .JSON / .CSV' di atas atau tempel array JSON [...] / tabel CSV ber-header di sini..."
              className="w-full px-3.5 py-2.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-violet-600 focus:bg-white disabled:opacity-60"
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
                        <span>{parsed.newCount} Soal Baru</span>
                      </span>
                      {parsed.duplicateCount > 0 && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-200 tabular-nums">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>
                            {parsed.duplicateCount} Duplikat (
                            {duplicateMode === 'skip' ? 'akan dilewati' : 'akan ditimpa'})
                          </span>
                        </span>
                      )}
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
                        disabled={importing}
                        onClick={handleRemoveErrorRows}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus Baris Error</span>
                      </button>
                    )}
                  </div>

                  {lastImportSummary && (
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs text-indigo-900 font-semibold">
                      Ringkasan terakhir: {lastImportSummary.inserted} soal baru ·{' '}
                      {lastImportSummary.updated} ditimpa · {lastImportSummary.skipped} duplikat
                      dilewati.
                    </div>
                  )}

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
                                      <span
                                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold ${
                                          isGambarPlaceholderUrl(r.item.Gambar_URL)
                                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                                            : 'bg-sky-50 text-sky-700 border-sky-200'
                                        }`}
                                      >
                                        <ImageIcon className="w-2.5 h-2.5" />
                                        {isGambarPlaceholderUrl(r.item.Gambar_URL)
                                          ? 'Perlu Gambar'
                                          : 'Gambar'}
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
                                ) : r.duplicateOfId ? (
                                  <div className="space-y-0.5">
                                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800">
                                      <AlertTriangle className="w-3.5 h-3.5" />
                                      Duplikat · {duplicateMode === 'skip' ? 'Lewati' : 'Timpa'}
                                    </span>
                                    <p className="text-[10px] font-semibold text-amber-700">
                                      Cocok dengan {r.duplicateOfId} (
                                      {r.duplicateReason === 'id'
                                        ? 'ID sama'
                                        : r.duplicateReason === 'slot'
                                        ? 'slot nomor sama'
                                        : 'pertanyaan sama'}
                                      )
                                    </p>
                                  </div>
                                ) : (
                                  <div className="space-y-0.5">
                                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      Soal Baru
                                    </span>
                                    {r.warnings
                                      .filter((w) => !w.includes('ID Soal dibuat otomatis'))
                                      .map((w, wi) => (
                                        <p
                                          key={wi}
                                          className="text-[10px] font-semibold text-amber-700"
                                        >
                                          • {w}
                                        </p>
                                      ))}
                                  </div>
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
              (duplicateMode === 'skip'
                ? 'Mode Lewati: soal yang sudah ada tidak akan disimpan ulang (0 baris ganda).'
                : 'Mode Timpa: soal yang cocok diperbarui di baris lama tanpa membuat baris ganda.')}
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
                parsed.errorCount > 0 ||
                (duplicateMode === 'skip' && parsed.newCount === 0)
              }
              onClick={handleSaveBulk}
              className="btn-depth inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-bold text-white bg-violet-700 hover:bg-violet-800 border border-violet-600 rounded-xl disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              <span>
                {importing
                  ? 'Mengimpor...'
                  : duplicateMode === 'skip'
                  ? parsed.validCount > 0 && parsed.newCount === 0
                    ? 'Semua Duplikat (0 Baru)'
                    : `Simpan ${parsed.newCount > 0 ? parsed.newCount : ''} Soal Baru`
                  : parsed.duplicateCount > 0
                  ? `Simpan ${parsed.validCount} Soal (${parsed.duplicateCount} Timpa)`
                  : `Simpan ${parsed.validCount > 0 ? parsed.validCount : ''} Soal`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
