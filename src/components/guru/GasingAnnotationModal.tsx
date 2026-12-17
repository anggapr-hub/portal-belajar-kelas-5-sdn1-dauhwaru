import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Eraser,
  ExternalLink,
  Highlighter,
  PenTool,
  RefreshCw,
  RotateCcw,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  buildDriveImageCandidates,
  fileToBase64,
  resolveGasingFotoKoreksiList,
  resolveGasingFotoSiswaList,
  resolveGasingNamaSiswa,
  resolveGasingNoAbsen,
  toDriveFileOpenUrl,
} from '../../services/gasApi';
import { HasilGasingItem } from '../../types';
import { DriveImage } from '../DriveImage';

interface GasingAnnotationModalProps {
  item: HasilGasingItem;
  saving: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    nilaiGuru: string;
    catatanGuru: string;
    fileBase64: string;
    fileName: string;
    mimeType: string;
    localPreviewDataUrl?: string;
    files?: Array<{
      fileBase64: string;
      fileName: string;
      mimeType: string;
    }>;
  }) => Promise<void>;
}

type DrawTool = 'pen' | 'highlighter' | 'eraser' | 'stamp_check' | 'stamp_cross' | 'stamp_star';

const COLOR_SWATCHES = [
  { name: 'Merah', value: '#DC2626' },
  { name: 'Biru', value: '#2563EB' },
  { name: 'Hijau', value: '#059669' },
  { name: 'Kuning', value: '#EAB308' },
  { name: 'Hitam', value: '#0F172A' },
];

const SIZE_OPTIONS = [
  { label: 'Tipis', value: 2.5 },
  { label: 'Sedang', value: 5 },
  { label: 'Tebal', value: 10 },
];

export const GasingAnnotationModal: React.FC<GasingAnnotationModalProps> = ({
  item,
  saving,
  onClose,
  onSubmit,
}) => {
  const [nilaiGuru, setNilaiGuru] = useState(String(item.Nilai_Guru ?? ''));
  const [catatanGuru, setCatatanGuru] = useState(item.Catatan_Guru || '');
  const [tool, setTool] = useState<DrawTool>('pen');
  const [color, setColor] = useState<string>('#DC2626');
  const [brushSize, setBrushSize] = useState<number>(5);
  const [hasStrokes, setHasStrokes] = useState(false);
  const [undoStack, setUndoStack] = useState<ImageData[]>([]);

  // Resolve all possible field names (root & nested)
  const resolvedAbsen = resolveGasingNoAbsen(item) || '-';
  const resolvedNama = resolveGasingNamaSiswa(item) || 'Siswa';
  const studentPhotos = useMemo(() => resolveGasingFotoSiswaList(item), [item]);
  const [selectedPhotoIdx, setSelectedPhotoIdx] = useState(0);
  const studentPhotoUrl = studentPhotos[selectedPhotoIdx] || studentPhotos[0] || '';
  const existingKoreksiList = useMemo(() => resolveGasingFotoKoreksiList(item), [item]);
  const existingKoreksiUrl =
    existingKoreksiList[selectedPhotoIdx] || existingKoreksiList[0] || '';

  const [bgSourceMode, setBgSourceMode] = useState<'siswa' | 'koreksi'>(
    studentPhotos.length > 0 ? 'siswa' : existingKoreksiUrl ? 'koreksi' : 'siswa'
  );

  const rawPhotoUrl =
    bgSourceMode === 'koreksi' && existingKoreksiUrl
      ? existingKoreksiUrl
      : studentPhotoUrl || existingKoreksiUrl;

  const openPhotoUrl = useMemo(() => toDriveFileOpenUrl(rawPhotoUrl), [rawPhotoUrl]);
  const openKoreksiUrl = useMemo(
    () => toDriveFileOpenUrl(existingKoreksiUrl),
    [existingKoreksiUrl]
  );
  const candidates = useMemo(() => buildDriveImageCandidates(rawPhotoUrl), [rawPhotoUrl]);
  const [candidateIdx, setCandidateIdx] = useState(0);
  const [allImgFailed, setAllImgFailed] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [localBgUrl, setLocalBgUrl] = useState<string | null>(null);
  const [corsBgImage, setCorsBgImage] = useState<HTMLImageElement | null>(null);
  const [manualUploadFile, setManualUploadFile] = useState<File | null>(null);

  const displayBgUrl = localBgUrl || (!allImgFailed ? candidates[candidateIdx] || '' : '');

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const sheetDrawingsRef = useRef<Record<number, ImageData>>({});
  const sheetUndoRef = useRef<Record<number, ImageData[]>>({});
  const dirtySheetsRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    setSelectedPhotoIdx(0);
    setBgSourceMode(studentPhotos.length > 0 ? 'siswa' : existingKoreksiList.length > 0 ? 'koreksi' : 'siswa');
    setLocalBgUrl(null);
    setManualUploadFile(null);
    sheetDrawingsRef.current = {};
    sheetUndoRef.current = {};
    dirtySheetsRef.current = new Set();
    setUndoStack([]);
    setHasStrokes(false);
  }, [item.ID_Gasing, studentPhotos.length, existingKoreksiList.length]);

  useEffect(() => {
    setCandidateIdx(0);
    setAllImgFailed(false);
    setReloadTick(0);
  }, [item.ID_Gasing, rawPhotoUrl]);

  const handleReloadPhoto = useCallback(() => {
    setLocalBgUrl(null);
    setCandidateIdx(0);
    setAllImgFailed(false);
    setReloadTick((t) => t + 1);
  }, []);

  // Try loading background image sequentially with CORS so we can merge photo + teacher ink on export
  useEffect(() => {
    setCorsBgImage(null);
    const urlsToTry = localBgUrl ? [localBgUrl] : candidates;
    if (urlsToTry.length === 0) return;

    let cancelled = false;
    let tryIdx = 0;

    const attemptLoad = () => {
      if (cancelled || tryIdx >= urlsToTry.length) return;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.referrerPolicy = 'no-referrer';
      img.onload = () => {
        if (!cancelled) setCorsBgImage(img);
      };
      img.onerror = () => {
        tryIdx += 1;
        if (!cancelled && tryIdx < urlsToTry.length) {
          attemptLoad();
        }
      };
      img.src = urlsToTry[tryIdx];
    };

    attemptLoad();
    return () => {
      cancelled = true;
    };
  }, [localBgUrl, candidates, reloadTick]);

  // Initialize crisp canvas resolution
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = 1200;
    canvas.height = 900;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }, [item.ID_Gasing]);

  const handleSwitchPhotoSheet = useCallback(
    (nextIdx: number, nextMode: 'siswa' | 'koreksi' = 'siswa') => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) {
        if (hasStrokes) {
          sheetDrawingsRef.current[selectedPhotoIdx] = ctx.getImageData(
            0,
            0,
            canvas.width,
            canvas.height
          );
          dirtySheetsRef.current.add(selectedPhotoIdx);
        } else {
          delete sheetDrawingsRef.current[selectedPhotoIdx];
          dirtySheetsRef.current.delete(selectedPhotoIdx);
        }
        sheetUndoRef.current[selectedPhotoIdx] = undoStack;

        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const savedNext = sheetDrawingsRef.current[nextIdx];
        if (savedNext) {
          ctx.putImageData(savedNext, 0, 0);
        }
      }

      const nextHasStrokes = dirtySheetsRef.current.has(nextIdx);
      setUndoStack(sheetUndoRef.current[nextIdx] || []);
      setHasStrokes(nextHasStrokes);
      setBgSourceMode(nextMode);
      setSelectedPhotoIdx(nextIdx);
      setLocalBgUrl(null);
    },
    [hasStrokes, selectedPhotoIdx, undoStack]
  );

  const pushUndoSnapshot = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const snapshot = ctx.getImageData(0, 0, canvas.width, canvas.height);
    setUndoStack((prev) => [...prev.slice(-19), snapshot]);
  }, []);

  const handleUndo = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    ctx.putImageData(previous, 0, 0);
    setUndoStack((prev) => prev.slice(0, -1));
    if (undoStack.length <= 1) {
      setHasStrokes(false);
      dirtySheetsRef.current.delete(selectedPhotoIdx);
    }
  };

  const handleClearCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    pushUndoSnapshot();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasStrokes(false);
    dirtySheetsRef.current.delete(selectedPhotoIdx);
    delete sheetDrawingsRef.current[selectedPhotoIdx];
  };

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const drawStamp = (
    ctx: CanvasRenderingContext2D,
    stampType: 'stamp_check' | 'stamp_cross' | 'stamp_star',
    x: number,
    y: number
  ) => {
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (stampType === 'stamp_check') {
      ctx.strokeStyle = '#059669';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(x - 22, y + 2);
      ctx.lineTo(x - 6, y + 18);
      ctx.lineTo(x + 26, y - 18);
      ctx.stroke();
    } else if (stampType === 'stamp_cross') {
      ctx.strokeStyle = '#DC2626';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(x - 18, y - 18);
      ctx.lineTo(x + 18, y + 18);
      ctx.moveTo(x + 18, y - 18);
      ctx.lineTo(x - 18, y + 18);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#F59E0B';
      ctx.strokeStyle = '#B45309';
      ctx.lineWidth = 3;
      const spikes = 5;
      const outerR = 26;
      const innerR = 11;
      let rot = (Math.PI / 2) * 3;
      const step = Math.PI / spikes;
      ctx.beginPath();
      ctx.moveTo(x, y - outerR);
      for (let i = 0; i < spikes; i += 1) {
        ctx.lineTo(x + Math.cos(rot) * outerR, y + Math.sin(rot) * outerR);
        rot += step;
        ctx.lineTo(x + Math.cos(rot) * innerR, y + Math.sin(rot) * innerR);
        rot += step;
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    canvas.setPointerCapture(e.pointerId);
    pushUndoSnapshot();
    const pt = getCanvasPoint(e);

    if (tool === 'stamp_check' || tool === 'stamp_cross' || tool === 'stamp_star') {
      drawStamp(ctx, tool, pt.x, pt.y);
      setHasStrokes(true);
      return;
    }

    isDrawingRef.current = true;
    lastPointRef.current = pt;

    // Draw initial dot for taps
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = 'rgba(0,0,0,1)';
    } else if (tool === 'highlighter') {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = color;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = color;
    }
    const pressureFactor = e.pointerType === 'pen' && e.pressure > 0 ? 0.6 + e.pressure : 1;
    const r = ((tool === 'highlighter' ? brushSize * 2.5 : brushSize) * pressureFactor) / 2;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    setHasStrokes(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !lastPointRef.current) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const pt = getCanvasPoint(e);
    const prev = lastPointRef.current;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const pressureFactor = e.pointerType === 'pen' && e.pressure > 0 ? 0.6 + e.pressure : 1;
    const widthBase =
      tool === 'highlighter' ? brushSize * 2.8 : tool === 'eraser' ? brushSize * 2.4 : brushSize;
    ctx.lineWidth = widthBase * pressureFactor;

    if (tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
    } else if (tool === 'highlighter') {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = color;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.strokeStyle = color;
    }

    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    ctx.restore();

    lastPointRef.current = pt;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isDrawingRef.current) {
      isDrawingRef.current = false;
      lastPointRef.current = null;
      try {
        canvasRef.current?.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer already released
      }
    }
  };

  const handleLocalPhotoPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setManualUploadFile(file);
    const reader = new FileReader();
    reader.onload = () => setLocalBgUrl(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const loadCorsImageFromUrl = async (rawUrl: string): Promise<HTMLImageElement | null> => {
    const urls = buildDriveImageCandidates(rawUrl);
    for (const url of urls) {
      const loaded = await new Promise<HTMLImageElement | null>((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.referrerPolicy = 'no-referrer';
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = url;
      });
      if (loaded) return loaded;
    }
    return null;
  };

  const renderCompositePngDataUrl = (
    bgImg: HTMLImageElement | null,
    strokeImageData: ImageData | null,
    fallbackCanvas: HTMLCanvasElement | null
  ): string | null => {
    const width = fallbackCanvas?.width || 1200;
    const height = fallbackCanvas?.height || 900;

    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = width;
    exportCanvas.height = height;
    const ctx = exportCanvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);

    if (bgImg) {
      const imgRatio = bgImg.naturalWidth / Math.max(1, bgImg.naturalHeight);
      const canvasRatio = exportCanvas.width / exportCanvas.height;
      let drawW = exportCanvas.width;
      let drawH = exportCanvas.height;
      let offsetX = 0;
      let offsetY = 0;
      if (imgRatio > canvasRatio) {
        drawH = exportCanvas.width / imgRatio;
        offsetY = (exportCanvas.height - drawH) / 2;
      } else {
        drawW = exportCanvas.height * imgRatio;
        offsetX = (exportCanvas.width - drawW) / 2;
      }
      ctx.drawImage(bgImg, offsetX, offsetY, drawW, drawH);
    }

    if (strokeImageData) {
      const tempCanvas = document.createElement('canvas');
      tempCanvas.width = strokeImageData.width;
      tempCanvas.height = strokeImageData.height;
      const tCtx = tempCanvas.getContext('2d');
      if (tCtx) {
        tCtx.putImageData(strokeImageData, 0, 0);
        ctx.drawImage(tempCanvas, 0, 0);
      }
    } else if (fallbackCanvas) {
      ctx.drawImage(fallbackCanvas, 0, 0);
    }

    if (nilaiGuru.trim() !== '') {
      ctx.save();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.strokeStyle = '#DC2626';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(exportCanvas.width - 210, 24, 184, 74, 14);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#DC2626';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText('NILAI GURU', exportCanvas.width - 190, 52);
      ctx.font = 'bold 34px monospace';
      ctx.fillText(nilaiGuru.trim(), exportCanvas.width - 190, 86);
      ctx.restore();
    }

    return exportCanvas.toDataURL('image/png');
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nilaiGuru.trim()) return;

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      if (hasStrokes) {
        sheetDrawingsRef.current[selectedPhotoIdx] = ctx.getImageData(0, 0, canvas.width, canvas.height);
        dirtySheetsRef.current.add(selectedPhotoIdx);
      } else {
        delete sheetDrawingsRef.current[selectedPhotoIdx];
        dirtySheetsRef.current.delete(selectedPhotoIdx);
      }
    }

    let fileBase64 = '';
    let fileName = '';
    let mimeType = '';
    let localPreviewDataUrl = '';
    const annotatedFiles: Array<{ fileBase64: string; fileName: string; mimeType: string }> = [];

    const dirtyIndices = Array.from(dirtySheetsRef.current).sort((a, b) => a - b);

    if (dirtyIndices.length > 0) {
      for (const sIdx of dirtyIndices) {
        const bgUrl = studentPhotos[sIdx] || existingKoreksiList[sIdx] || '';
        const bgImg =
          sIdx === selectedPhotoIdx
            ? corsBgImage
            : bgUrl
            ? await loadCorsImageFromUrl(bgUrl)
            : null;
        const dataUrl = renderCompositePngDataUrl(
          bgImg,
          sheetDrawingsRef.current[sIdx] || null,
          sIdx === selectedPhotoIdx ? canvas : null
        );
        if (dataUrl) {
          if (!localPreviewDataUrl) localPreviewDataUrl = dataUrl;
          annotatedFiles.push({
            fileBase64: dataUrl.split(',')[1] || '',
            fileName: `koreksi_${item.ID_Gasing}_L${sIdx + 1}_${Date.now()}.png`,
            mimeType: 'image/png',
          });
        }
      }
      if (annotatedFiles.length > 0) {
        fileBase64 = annotatedFiles[0].fileBase64;
        fileName = annotatedFiles[0].fileName;
        mimeType = annotatedFiles[0].mimeType;
      }
    } else if (manualUploadFile) {
      const enc = await fileToBase64(manualUploadFile);
      fileBase64 = enc.base64;
      fileName = enc.fileName;
      mimeType = enc.mimeType;
      localPreviewDataUrl = localBgUrl || '';
    }

    await onSubmit({
      nilaiGuru: nilaiGuru.trim(),
      catatanGuru: catatanGuru.trim(),
      fileBase64,
      fileName,
      mimeType,
      localPreviewDataUrl,
      ...(annotatedFiles.length > 0 ? { files: annotatedFiles } : {}),
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="gasing-grade-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmitForm}
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-enter bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-6xl w-full max-h-[95vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs text-slate-500">
              Koreksi Langsung GASING · Paket{' '}
              <span className="font-mono">{item.ID_Paket || '-'}</span> · Absen {resolvedAbsen}
            </p>
            <h3 id="gasing-grade-title" className="text-lg font-bold text-slate-900">
              {resolvedNama}
            </h3>
          </div>

          <div className="flex items-center gap-2">
            {rawPhotoUrl && (
              <>
                <button
                  type="button"
                  onClick={handleReloadPhoto}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Muat Ulang Foto</span>
                </button>
                <a
                  href={openPhotoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-sky-800 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100"
                >
                  <span>Buka Foto Asli</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup modal koreksi"
              className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body: Left Interactive Canvas + Right Score & Feedback */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-5 p-5">
          {/* Left: Canvas Corat-Coret (Mouse, Pentouch, Touch) */}
          <div className="lg:col-span-8 flex flex-col gap-3">
            {studentPhotos.length > 0 && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700">
                    Semua Lembar Foto Siswa ({studentPhotos.length} Foto)
                  </span>
                  {studentPhotos.length > 1 && (
                    <span className="text-[11px] text-slate-500">
                      Klik lembar untuk melihat atau mencoret-coret
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                  {studentPhotos.map((pUrl, idx) => {
                    const isSelected = bgSourceMode === 'siswa' && selectedPhotoIdx === idx;
                    return (
                      <button
                        key={`modal-sheet-${idx}`}
                        type="button"
                        onClick={() => handleSwitchPhotoSheet(idx, 'siswa')}
                        className={`relative shrink-0 rounded-xl overflow-hidden border-2 ui-smooth text-left ${
                          isSelected
                            ? 'border-emerald-600 ring-2 ring-emerald-200 shadow-sm'
                            : 'border-slate-200 hover:border-emerald-400'
                        }`}
                      >
                        <div className="w-24 h-16 bg-slate-100 flex items-center justify-center">
                          <DriveImage
                            src={pUrl}
                            alt={`Foto Lembar ${idx + 1} ${resolvedNama}`}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <span
                          className={`block px-2 py-0.5 text-[10px] font-bold text-center ${
                            isSelected
                              ? 'bg-emerald-700 text-white'
                              : 'bg-slate-50 text-slate-700'
                          }`}
                        >
                          Lembar {idx + 1}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {/* Annotation Toolbar */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2">
              {/* Tool selector */}
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => setTool('pen')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    tool === 'pen' ? 'bg-slate-900 text-white' : 'bg-white text-slate-700 border border-slate-200'
                  }`}
                >
                  <PenTool className="w-3.5 h-3.5" />
                  <span>Pena</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTool('highlighter')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    tool === 'highlighter'
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-700 border border-slate-200'
                  }`}
                >
                  <Highlighter className="w-3.5 h-3.5" />
                  <span>Stabilo</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTool('eraser')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    tool === 'eraser'
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-700 border border-slate-200'
                  }`}
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span>Hapus</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTool('stamp_check')}
                  title="Tap kanvas untuk cap Benar"
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    tool === 'stamp_check'
                      ? 'bg-emerald-700 text-white'
                      : 'bg-white text-emerald-700 border border-emerald-200'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Cap ✓</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTool('stamp_cross')}
                  title="Tap kanvas untuk cap Salah / Perbaiki"
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    tool === 'stamp_cross'
                      ? 'bg-rose-700 text-white'
                      : 'bg-white text-rose-700 border border-rose-200'
                  }`}
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Cap ✗</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTool('stamp_star')}
                  title="Tap kanvas untuk cap Bintang"
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    tool === 'stamp_star'
                      ? 'bg-amber-500 text-white'
                      : 'bg-white text-amber-700 border border-amber-200'
                  }`}
                >
                  <Star className="w-3.5 h-3.5 fill-current" />
                  <span>Cap ★</span>
                </button>
              </div>

              {/* Colors & Sizes & Undo */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1">
                  {COLOR_SWATCHES.map((sw) => (
                    <button
                      key={sw.value}
                      type="button"
                      aria-label={`Warna ${sw.name}`}
                      onClick={() => setColor(sw.value)}
                      style={{ backgroundColor: sw.value }}
                      className={`w-5 h-5 rounded-full border-2 transition-transform ${
                        color === sw.value ? 'border-slate-900 scale-115' : 'border-white'
                      }`}
                    />
                  ))}
                </div>

                <div className="flex items-center gap-1 border-l border-slate-200 pl-2">
                  {SIZE_OPTIONS.map((sz) => (
                    <button
                      key={sz.label}
                      type="button"
                      onClick={() => setBrushSize(sz.value)}
                      className={`px-2 py-1 rounded text-[11px] font-medium ${
                        brushSize === sz.value
                          ? 'bg-slate-800 text-white'
                          : 'bg-white text-slate-600 border border-slate-200'
                      }`}
                    >
                      {sz.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1 border-l border-slate-200 pl-2">
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={undoStack.length === 0}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-100 disabled:opacity-40"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Urungkan</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClearCanvas}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-rose-700 bg-white border border-rose-200 rounded hover:bg-rose-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Bersihkan</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Interactive Canvas Stage */}
            <div
              ref={containerRef}
              className="relative w-full aspect-[4/3] rounded-xl border border-slate-300 bg-slate-100 overflow-hidden select-none"
            >
              {displayBgUrl ? (
                <img
                  key={`${displayBgUrl}-${reloadTick}`}
                  src={displayBgUrl}
                  alt={`Lembar jawaban ${resolvedNama}`}
                  referrerPolicy="no-referrer"
                  onLoad={() => setAllImgFailed(false)}
                  onError={() => {
                    if (!localBgUrl && candidateIdx < candidates.length - 1) {
                      setCandidateIdx((i) => i + 1);
                    } else if (!localBgUrl) {
                      setAllImgFailed(true);
                    }
                  }}
                  className="absolute inset-0 w-full h-full object-contain pointer-events-none select-none"
                />
              ) : rawPhotoUrl ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-xs text-slate-600">
                  <p className="font-semibold text-slate-700">
                    Pratinjau foto Google Drive belum dapat dimuat di kanvas.
                  </p>
                  <div className="relative z-20 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={handleReloadPhoto}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Muat Ulang Foto</span>
                    </button>
                    <a
                      href={openPhotoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-sky-800 bg-white border border-sky-200 rounded-lg hover:bg-sky-50"
                    >
                      <span>Buka Foto Asli</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              ) : (
                <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-500 pointer-events-none">
                  Tidak ada pratinjau foto · Gunakan kanvas ini untuk corat-coret langsung
                </div>
              )}

              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="relative z-10 w-full h-full touch-none cursor-crosshair"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>
                Mendukung Mouse, Stylus / Pen-Touch (peka tekanan), dan Sentuhan Layar.
              </span>
              <div className="flex flex-wrap items-center gap-3">
                {rawPhotoUrl && (
                  <button
                    type="button"
                    onClick={handleReloadPhoto}
                    className="inline-flex items-center gap-1 text-emerald-700 font-medium hover:underline"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Muat ulang foto</span>
                  </button>
                )}
                <label className="inline-flex items-center gap-1.5 text-sky-700 font-medium cursor-pointer hover:underline">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{manualUploadFile ? manualUploadFile.name : 'Muat foto dari perangkat'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleLocalPhotoPick}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Right: Direct Score, Quick Presets & Teacher Note */}
          <div className="lg:col-span-4 flex flex-col justify-between gap-4 bg-slate-50/70 border border-slate-200 rounded-xl p-4 sm:p-5">
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nilai Guru (0–100) <span className="text-rose-600">*</span>
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  required
                  value={nilaiGuru}
                  onChange={(e) => setNilaiGuru(e.target.value)}
                  placeholder="0 - 100"
                  className="w-full px-3.5 py-2.5 text-lg font-bold font-mono bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600"
                />

                {/* Quick score buttons for rapid tablet/pen grading */}
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {[100, 95, 90, 85, 80, 75, 70].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setNilaiGuru(String(preset))}
                      className={`px-2.5 py-1 text-xs font-mono font-semibold rounded-lg border transition-colors ${
                        nilaiGuru === String(preset)
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Catatan Guru
                </label>
                <textarea
                  rows={4}
                  value={catatanGuru}
                  onChange={(e) => setCatatanGuru(e.target.value)}
                  placeholder="Tuliskan apresiasi atau catatan pembinaan..."
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {[
                    'Langkah hitungan rapi dan benar.',
                    'Bagus! Tingkatkan ketelitian pada soal tantangan ★.',
                    'Periksa kembali langkah perkaliannya.',
                  ].map((tmpl) => (
                    <button
                      key={tmpl}
                      type="button"
                      onClick={() => setCatatanGuru(tmpl)}
                      className="text-left px-2.5 py-1 text-[11px] bg-white border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-100"
                    >
                      + {tmpl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-white border border-slate-200 text-xs text-slate-600 leading-relaxed">
                {hasStrokes
                  ? 'Coretan pada kanvas akan otomatis digabung dan diunggah sebagai Foto Koreksi Guru.'
                  : 'Anda dapat langsung memberi nilai & catatan, atau mencoret-coret kanvas di sebelah kiri.'}
              </div>

              {existingKoreksiUrl && (
                <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-emerald-900">
                      Foto Koreksi Tersimpan
                    </span>
                    <a
                      href={openKoreksiUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline"
                    >
                      <span>Buka</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  <div className="w-full h-28 rounded-lg overflow-hidden border border-emerald-200 bg-white flex items-center justify-center">
                    <DriveImage
                      src={existingKoreksiUrl}
                      alt={`Hasil koreksi ${resolvedNama}`}
                      className="w-full h-full object-contain"
                      fallback={
                        <span className="text-[11px] text-slate-500 px-2 text-center">
                          Pratinjau koreksi tersimpan di Drive
                        </span>
                      }
                    />
                  </div>
                  {studentPhotoUrl && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setBgSourceMode('siswa')}
                        className={`flex-1 px-2 py-1 text-[11px] font-semibold rounded-lg border ${
                          bgSourceMode === 'siswa'
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        Foto Siswa
                      </button>
                      <button
                        type="button"
                        onClick={() => setBgSourceMode('koreksi')}
                        className={`flex-1 px-2 py-1 text-[11px] font-semibold rounded-lg border ${
                          bgSourceMode === 'koreksi'
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        Foto Koreksi
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2 pt-3 border-t border-slate-200">
              <button
                type="submit"
                disabled={saving}
                className="btn-depth w-full py-3 px-4 text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 border border-emerald-600 rounded-xl disabled:opacity-50"
              >
                {saving ? 'Menyimpan Koreksi...' : 'Simpan Nilai & Hasil Koreksi'}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="btn-depth w-full py-2.5 px-4 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl"
              >
                Batal
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};
