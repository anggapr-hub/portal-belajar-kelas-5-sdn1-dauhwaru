import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Eraser,
  ExternalLink,
  Hand,
  Highlighter,
  PenTool,
  RefreshCw,
  RotateCcw,
  Star,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  buildDriveImageCandidates,
  fileToBase64,
  hasGasingStar100,
  isExternalHttpUrl,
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
    bintang100: boolean;
    catatanGuru: string;
    fileBase64: string;
    fileName: string;
    mimeType: string;
    localPreviewDataUrl?: string;
  }) => Promise<void>;
}

type DrawTool = 'pen' | 'highlighter' | 'eraser' | 'stamp_check' | 'stamp_cross' | 'stamp_star';

const CANVAS_WIDTH = 1200;
const SHEET_HEADER_HEIGHT = 44;
const SHEET_GAP = 14;
const MAX_STAGE_HEIGHT = 5600;
const MIN_ZOOM = 100;
const MAX_ZOOM = 250;
const ZOOM_STEP = 25;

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

interface SheetStageBgProps {
  rawUrl: string;
  reloadTick: number;
  alt: string;
  style: React.CSSProperties;
  onDimensions: (w: number, h: number) => void;
  onReloadRequest: () => void;
}

const SheetStageBg: React.FC<SheetStageBgProps> = ({
  rawUrl,
  reloadTick,
  alt,
  style,
  onDimensions,
  onReloadRequest,
}) => {
  const candidates = useMemo(() => buildDriveImageCandidates(rawUrl), [rawUrl]);
  const [candidateIdx, setCandidateIdx] = useState(0);
  const [allFailed, setAllFailed] = useState(false);

  useEffect(() => {
    setCandidateIdx(0);
    setAllFailed(false);
  }, [rawUrl, reloadTick]);

  const currentUrl = !allFailed ? candidates[candidateIdx] || '' : '';
  const openUrl = useMemo(() => toDriveFileOpenUrl(rawUrl), [rawUrl]);

  if (!currentUrl) {
    return (
      <div
        style={style}
        className="absolute inset-x-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-xs text-slate-600 bg-slate-100"
      >
        <p className="font-semibold text-slate-700">
          Pratinjau foto Google Drive belum dapat dimuat di kanvas.
        </p>
        <div className="relative z-20 flex flex-wrap items-center justify-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={onReloadRequest}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Muat Ulang Foto</span>
          </button>
          <a
            href={openUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={
              isExternalHttpUrl(rawUrl)
                ? 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#0F172A] bg-[#FFFFFF] border border-[#CBD5E1] rounded-lg hover:bg-[#F8FAFC]'
                : 'hidden'
            }
          >
            <span>Buka Foto Asli</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    );
  }

  return (
    <img
      key={`${currentUrl}-${reloadTick}`}
      src={currentUrl}
      alt={alt}
      referrerPolicy="no-referrer"
      style={style}
      onLoad={(e) => {
        setAllFailed(false);
        const img = e.currentTarget;
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          onDimensions(img.naturalWidth, img.naturalHeight);
        }
      }}
      onError={() => {
        if (candidateIdx < candidates.length - 1) {
          setCandidateIdx((i) => i + 1);
        } else {
          setAllFailed(true);
        }
      }}
      className="absolute inset-x-0 w-full object-contain pointer-events-none select-none bg-white"
    />
  );
};

async function loadCorsImageFromUrl(rawUrl: string): Promise<HTMLImageElement | null> {
  const candidates = buildDriveImageCandidates(rawUrl);
  for (const url of candidates) {
    const loaded = await new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      if (!url.startsWith('data:') && !url.startsWith('blob:')) {
        img.crossOrigin = 'anonymous';
        img.referrerPolicy = 'no-referrer';
      }
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
    if (loaded) return loaded;
  }
  return null;
}

export const GasingAnnotationModal: React.FC<GasingAnnotationModalProps> = ({
  item,
  saving,
  onClose,
  onSubmit,
}) => {
  const [nilaiGuru, setNilaiGuru] = useState(String(item.Nilai_Guru ?? ''));
  const [bintang100, setBintang100] = useState<boolean>(() => hasGasingStar100(item));
  const [catatanGuru, setCatatanGuru] = useState(item.Catatan_Guru || '');
  const [tool, setTool] = useState<DrawTool>('pen');
  const [interactionMode, setInteractionMode] = useState<'draw' | 'scroll'>('draw');
  const [color, setColor] = useState<string>('#DC2626');
  const [brushSize, setBrushSize] = useState<number>(5);
  const [hasStrokes, setHasStrokes] = useState(false);
  const [undoStack, setUndoStack] = useState<ImageData[]>([]);
  const [zoomPercent, setZoomPercent] = useState<number>(MIN_ZOOM);
  const [isPanning, setIsPanning] = useState(false);

  const resolvedAbsen = resolveGasingNoAbsen(item) || '-';
  const resolvedNama = resolveGasingNamaSiswa(item) || 'Siswa';
  const studentPhotos = useMemo(() => resolveGasingFotoSiswaList(item), [item]);
  const existingKoreksiList = useMemo(() => resolveGasingFotoKoreksiList(item), [item]);

  const [bgSourceMode, setBgSourceMode] = useState<'siswa' | 'koreksi'>(
    studentPhotos.length > 0 ? 'siswa' : existingKoreksiList.length > 0 ? 'koreksi' : 'siswa'
  );
  const [reloadTick, setReloadTick] = useState(0);
  const [localBgUrl, setLocalBgUrl] = useState<string | null>(null);
  const [manualUploadFile, setManualUploadFile] = useState<File | null>(null);
  const [sheetDims, setSheetDims] = useState<Record<number, { width: number; height: number }>>({});
  const [corsBgImages, setCorsBgImages] = useState<Record<number, HTMLImageElement | null>>({});

  const activePhotoUrls = useMemo(() => {
    if (localBgUrl) return [localBgUrl];
    if (bgSourceMode === 'koreksi' && existingKoreksiList.length > 0) {
      return existingKoreksiList;
    }
    if (studentPhotos.length > 0) return studentPhotos;
    if (existingKoreksiList.length > 0) return existingKoreksiList;
    return [];
  }, [localBgUrl, bgSourceMode, existingKoreksiList, studentPhotos]);

  const primaryPhotoUrl = activePhotoUrls[0] || '';
  const openPhotoUrl = useMemo(() => toDriveFileOpenUrl(primaryPhotoUrl), [primaryPhotoUrl]);
  const openKoreksiUrl = useMemo(
    () => toDriveFileOpenUrl(existingKoreksiList[0] || ''),
    [existingKoreksiList]
  );

  const stageGeometry = useMemo(() => {
    if (activePhotoUrls.length === 0) {
      return {
        totalHeight: 900,
        layouts: [] as Array<{ yHeader: number; headerHeight: number; yImg: number; imgHeight: number }>,
      };
    }

    const isMulti = activePhotoUrls.length > 1;
    const headerH = isMulti ? SHEET_HEADER_HEIGHT : 0;
    const rawLayouts: Array<{ headerHeight: number; imgHeight: number }> = activePhotoUrls.map((_, idx) => {
      const dim = sheetDims[idx];
      const ratio = dim && dim.width > 0 && dim.height > 0 ? dim.height / dim.width : 0.75;
      const imgHeight = Math.max(360, Math.min(3400, Math.round(CANVAS_WIDTH * ratio)));
      return { headerHeight: headerH, imgHeight };
    });

    const fixedOverhead = rawLayouts.reduce(
      (acc, l, idx) => acc + l.headerHeight + (idx < rawLayouts.length - 1 ? SHEET_GAP : 0),
      0
    );
    const totalRawImgH = rawLayouts.reduce((acc, l) => acc + l.imgHeight, 0);
    const maxImgBudget = Math.max(600, MAX_STAGE_HEIGHT - fixedOverhead);
    const scaleFactor = totalRawImgH > maxImgBudget ? maxImgBudget / totalRawImgH : 1;

    let curY = 0;
    const layouts = rawLayouts.map((l, idx) => {
      const scaledImgH = Math.max(240, Math.round(l.imgHeight * scaleFactor));
      const yHeader = curY;
      const yImg = curY + l.headerHeight;
      curY = yImg + scaledImgH + (idx < rawLayouts.length - 1 ? SHEET_GAP : 0);
      return {
        yHeader,
        headerHeight: l.headerHeight,
        yImg,
        imgHeight: scaledImgH,
      };
    });

    return {
      totalHeight: Math.max(700, curY),
      layouts,
    };
  }, [activePhotoUrls, sheetDims]);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageViewportRef = useRef<HTMLDivElement>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const hasStrokesRef = useRef(false);
  const panStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);

  useEffect(() => {
    hasStrokesRef.current = hasStrokes;
  }, [hasStrokes]);

  useEffect(() => {
    setBgSourceMode(
      studentPhotos.length > 0 ? 'siswa' : existingKoreksiList.length > 0 ? 'koreksi' : 'siswa'
    );
    setLocalBgUrl(null);
    setManualUploadFile(null);
    setSheetDims({});
    setCorsBgImages({});
    setUndoStack([]);
    setHasStrokes(false);
    setInteractionMode('draw');
    setZoomPercent(MIN_ZOOM);
    setReloadTick(0);
  }, [item.ID_Gasing, studentPhotos.length, existingKoreksiList.length]);

  const handleReloadPhoto = useCallback(() => {
    setLocalBgUrl(null);
    setReloadTick((t) => t + 1);
  }, []);

  const handleSheetDimensions = useCallback((idx: number, w: number, h: number) => {
    setSheetDims((prev) => {
      const existing = prev[idx];
      if (existing && existing.width === w && existing.height === h) return prev;
      return { ...prev, [idx]: { width: w, height: h } };
    });
  }, []);

  // Preload CORS images in background so we can merge all sheets + strokes cleanly on save
  useEffect(() => {
    let cancelled = false;
    setCorsBgImages({});
    if (activePhotoUrls.length === 0) return;

    Promise.all(
      activePhotoUrls.map(async (url, idx) => {
        const img = await loadCorsImageFromUrl(url);
        return [idx, img] as const;
      })
    ).then((pairs) => {
      if (cancelled) return;
      const next: Record<number, HTMLImageElement | null> = {};
      pairs.forEach(([idx, img]) => {
        next[idx] = img;
      });
      setCorsBgImages(next);
    });

    return () => {
      cancelled = true;
    };
  }, [activePhotoUrls, reloadTick]);

  // Keep canvas logical height synchronized with stageGeometry without wiping strokes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const targetH = stageGeometry.totalHeight;
    if (canvas.width === CANVAS_WIDTH && canvas.height === targetH) return;

    let backup: HTMLCanvasElement | null = null;
    if (hasStrokesRef.current && canvas.width > 0 && canvas.height > 0) {
      backup = document.createElement('canvas');
      backup.width = canvas.width;
      backup.height = canvas.height;
      const bCtx = backup.getContext('2d');
      bCtx?.drawImage(canvas, 0, 0);
    }

    canvas.width = CANVAS_WIDTH;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (backup) {
        ctx.drawImage(backup, 0, 0);
      }
    }
  }, [stageGeometry.totalHeight]);

  // Clear canvas only when switching to another submission
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }, [item.ID_Gasing]);

  const jumpToSheet = (idx: number) => {
    const viewport = stageViewportRef.current;
    const layout = stageGeometry.layouts[idx];
    if (!viewport || !layout) return;
    const ratio = layout.yHeader / Math.max(1, stageGeometry.totalHeight);
    viewport.scrollTo({
      top: Math.max(0, Math.round(viewport.scrollHeight * ratio) - 8),
      behavior: 'smooth',
    });
  };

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
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (previous.width === canvas.width && previous.height === canvas.height) {
      ctx.putImageData(previous, 0, 0);
    } else {
      const temp = document.createElement('canvas');
      temp.width = previous.width;
      temp.height = previous.height;
      const tCtx = temp.getContext('2d');
      tCtx?.putImageData(previous, 0, 0);
      ctx.drawImage(temp, 0, 0);
    }
    setUndoStack((prev) => prev.slice(0, -1));
    if (undoStack.length <= 1) {
      setHasStrokes(false);
    }
  };

  const handleClearCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    pushUndoSnapshot();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasStrokes(false);
  };

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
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
    if (interactionMode === 'scroll') return;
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
    if (interactionMode === 'scroll' || !isDrawingRef.current || !lastPointRef.current) return;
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

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (interactionMode !== 'scroll') return;
    if (e.pointerType === 'touch') return;
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target && target.closest('button, a, input, label, textarea')) return;
    const viewport = stageViewportRef.current;
    if (!viewport) return;

    panStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: viewport.scrollLeft,
      scrollTop: viewport.scrollTop,
    };
    setIsPanning(true);
    viewport.setPointerCapture(e.pointerId);
    e.preventDefault();
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pan = panStateRef.current;
    const viewport = stageViewportRef.current;
    if (!pan || !viewport || pan.pointerId !== e.pointerId) return;
    const dx = e.clientX - pan.startX;
    const dy = e.clientY - pan.startY;
    viewport.scrollLeft = pan.scrollLeft - dx;
    viewport.scrollTop = pan.scrollTop - dy;
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const pan = panStateRef.current;
    if (!pan || pan.pointerId !== e.pointerId) return;
    panStateRef.current = null;
    setIsPanning(false);
    try {
      stageViewportRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer already released
    }
  };

  const handleZoomOut = () => setZoomPercent((z) => Math.max(MIN_ZOOM, z - ZOOM_STEP));
  const handleZoomIn = () => setZoomPercent((z) => Math.min(MAX_ZOOM, z + ZOOM_STEP));
  const handleZoomReset = () => setZoomPercent(MIN_ZOOM);

  const isNumericHundred = nilaiGuru.trim() !== '' && Number(nilaiGuru.trim()) === 100;
  const showStar100Badge = isNumericHundred && bintang100;

  const handlePresetHundredStar = () => {
    setNilaiGuru('100');
    setBintang100(true);
  };

  const handleLocalPhotoPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setManualUploadFile(file);
    const reader = new FileReader();
    reader.onload = () => setLocalBgUrl(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const renderUnifiedCompositeDataUrl = async (): Promise<string | null> => {
    const canvas = canvasRef.current;
    const rawW = CANVAS_WIDTH;
    const rawH = stageGeometry.totalHeight;
    const maxExportW = 1080;
    const maxExportH = 3600;
    const scaleW = maxExportW / rawW;
    const scaleH = rawH > maxExportH ? maxExportH / rawH : 1;
    const exportScale = Math.min(scaleW, scaleH, 1);

    const exportWidth = Math.max(480, Math.round(rawW * exportScale));
    const exportHeight = Math.max(360, Math.round(rawH * exportScale));

    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = exportWidth;
    exportCanvas.height = exportHeight;
    const ctx = exportCanvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, exportWidth, exportHeight);

    if (activePhotoUrls.length > 0) {
      for (let i = 0; i < activePhotoUrls.length; i += 1) {
        const layout = stageGeometry.layouts[i];
        if (!layout) continue;

        const yHeaderScaled = Math.round(layout.yHeader * exportScale);
        const headerHScaled = Math.round(layout.headerHeight * exportScale);
        const yImgScaled = Math.round(layout.yImg * exportScale);
        const imgHScaled = Math.round(layout.imgHeight * exportScale);

        if (activePhotoUrls.length > 1 && headerHScaled > 0) {
          ctx.fillStyle = '#1E293B';
          ctx.fillRect(0, yHeaderScaled, exportWidth, headerHScaled);
          ctx.fillStyle = '#FFFFFF';
          ctx.font = `bold ${Math.max(14, Math.round(20 * exportScale))}px sans-serif`;
          ctx.fillText(
            `Lembar ${i + 1} dari ${activePhotoUrls.length}`,
            Math.round(18 * exportScale),
            yHeaderScaled + Math.round(29 * exportScale)
          );
        }

        const bgImg = corsBgImages[i] || (await loadCorsImageFromUrl(activePhotoUrls[i]));
        if (bgImg && bgImg.naturalWidth > 0 && bgImg.naturalHeight > 0) {
          const imgRatio = bgImg.naturalWidth / bgImg.naturalHeight;
          const boxRatio = exportWidth / Math.max(1, imgHScaled);
          let drawW = exportWidth;
          let drawH = imgHScaled;
          let offsetX = 0;
          let offsetY = yImgScaled;
          if (imgRatio > boxRatio) {
            drawH = exportWidth / imgRatio;
            offsetY = yImgScaled + (imgHScaled - drawH) / 2;
          } else {
            drawW = imgHScaled * imgRatio;
            offsetX = (exportWidth - drawW) / 2;
          }
          ctx.drawImage(bgImg, offsetX, offsetY, drawW, drawH);
        }
      }
    }

    if (canvas) {
      ctx.drawImage(canvas, 0, 0, exportWidth, exportHeight);
    }

    if (nilaiGuru.trim() !== '') {
      ctx.save();
      const isStar100 = showStar100Badge;
      const stampScoreText = nilaiGuru.trim();
      const unit = exportWidth / 1080;
      const padX = Math.max(16, Math.round(24 * unit));
      const labelFontPx = Math.max(14, Math.round(22 * unit));
      const scoreFontPx = Math.max(40, Math.round(70 * unit));
      const outerR = Math.max(14, Math.round(24 * unit));
      const innerR = outerR * 0.46;
      const starGap = Math.max(8, Math.round(14 * unit));
      const marginEdge = Math.max(16, Math.round(28 * unit));

      ctx.font = `800 ${scoreFontPx}px monospace`;
      const scoreTextWidth = ctx.measureText(stampScoreText).width;
      ctx.font = `800 ${labelFontPx}px sans-serif`;
      const labelTextWidth = ctx.measureText('NILAI GURU').width;

      const contentWidth = isStar100
        ? Math.max(labelTextWidth, scoreTextWidth + starGap + outerR * 2)
        : Math.max(labelTextWidth, scoreTextWidth);
      const minBoxW = Math.round((isStar100 ? 228 : 194) * unit);
      const boxW = Math.min(
        exportWidth - marginEdge * 2,
        Math.max(minBoxW, Math.ceil(contentWidth + padX * 2))
      );
      const boxH = Math.max(96, Math.round(152 * unit));
      const boxX = Math.max(marginEdge, exportWidth - boxW - marginEdge);
      const boxY = marginEdge;

      ctx.fillStyle = isStar100 ? 'rgba(255, 251, 235, 0.98)' : 'rgba(255, 255, 255, 0.97)';
      ctx.strokeStyle = isStar100 ? '#D97706' : '#DC2626';
      ctx.lineWidth = Math.max(4, Math.round(7 * unit));
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, boxH, Math.max(12, Math.round(20 * unit)));
      ctx.fill();
      ctx.stroke();

      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = isStar100 ? '#78350F' : '#B91C1C';
      ctx.font = `800 ${labelFontPx}px sans-serif`;
      ctx.fillText('NILAI GURU', boxX + padX, boxY + Math.round(42 * unit));

      ctx.fillStyle = isStar100 ? '#92400E' : '#DC2626';
      ctx.font = `800 ${scoreFontPx}px monospace`;
      const scoreX = boxX + padX;
      const scoreY = boxY + Math.round(120 * unit);
      ctx.fillText(stampScoreText, scoreX, scoreY);

      if (isStar100) {
        const starCx = scoreX + scoreTextWidth + starGap + outerR;
        const starCy = boxY + Math.round(96 * unit);
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const angle = -Math.PI / 2 + (i * Math.PI) / 5;
          const r = i % 2 === 0 ? outerR : innerR;
          const sx = starCx + Math.cos(angle) * r;
          const sy = starCy + Math.sin(angle) * r;
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.closePath();
        ctx.fillStyle = '#F59E0B';
        ctx.fill();
        ctx.lineWidth = Math.max(1.8, 2.8 * unit);
        ctx.strokeStyle = '#92400E';
        ctx.stroke();
      }
      ctx.restore();
    }

    return exportCanvas.toDataURL('image/jpeg', 0.78);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nilaiGuru.trim()) return;

    let fileBase64 = '';
    let fileName = '';
    let mimeType = '';
    let localPreviewDataUrl = '';

    if (hasStrokes) {
      const dataUrl = await renderUnifiedCompositeDataUrl();
      if (dataUrl) {
        localPreviewDataUrl = dataUrl;
        fileBase64 = dataUrl.split(',')[1] || '';
        fileName = `koreksi_${item.ID_Gasing}_${Date.now()}.jpg`;
        mimeType = 'image/jpeg';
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
      bintang100: showStar100Badge,
      catatanGuru: catatanGuru.trim(),
      fileBase64,
      fileName,
      mimeType,
      localPreviewDataUrl,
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
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-slate-500">
              Koreksi Langsung GASING · Paket{' '}
              <span className="font-mono">{item.ID_Paket || '-'}</span> · Absen {resolvedAbsen}
            </p>
            <h3 id="gasing-grade-title" className="text-lg font-bold text-slate-900 truncate">
              {resolvedNama}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex items-center rounded-lg border border-slate-200 bg-white overflow-hidden"
              role="group"
              aria-label="Kontrol zoom foto"
            >
              <button
                type="button"
                onClick={handleZoomOut}
                disabled={zoomPercent <= MIN_ZOOM}
                title="Perkecil foto"
                aria-label="Perkecil foto"
                className="p-1.5 text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleZoomReset}
                title="Reset zoom ke 100%"
                aria-label="Reset zoom ke 100%"
                className="px-2 py-1 text-xs font-mono font-semibold text-slate-700 border-x border-slate-200 hover:bg-slate-50 min-w-[3.25rem] tabular-nums"
              >
                {zoomPercent}%
              </button>
              <button
                type="button"
                onClick={handleZoomIn}
                disabled={zoomPercent >= MAX_ZOOM}
                title="Perbesar foto"
                aria-label="Perbesar foto"
                className="p-1.5 text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
            {primaryPhotoUrl && (
              <>
                <button
                  type="button"
                  onClick={handleReloadPhoto}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Muat Ulang Foto</span>
                </button>
                {isExternalHttpUrl(primaryPhotoUrl) && (
                  <a
                    href={openPhotoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F172A] bg-[#FFFFFF] border border-[#CBD5E1] rounded-lg hover:bg-[#F8FAFC]"
                  >
                    <span>Buka Foto Asli</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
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

        {/* Body: Left Unified Interactive Canvas + Right Score & Feedback */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-5 p-5">
          {/* Left: Unified Canvas Corat-Coret (Mouse, Pentouch, Touch) */}
          <div className="lg:col-span-8 flex flex-col gap-3">
            {activePhotoUrls.length > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#ECFDF5]/60 border border-[#A7F3D0] rounded-xl px-3 py-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-bold text-[#047857] mr-1">
                    {activePhotoUrls.length} Lembar dalam 1 Kanvas:
                  </span>
                  {activePhotoUrls.map((_, idx) => (
                    <button
                      key={`jump-sheet-${idx}`}
                      type="button"
                      onClick={() => jumpToSheet(idx)}
                      className="px-2.5 py-1 rounded-lg bg-[#FFFFFF] border border-[#CBD5E1] text-[11px] font-bold text-[#0F172A] hover:bg-[#F8FAFC] transition-colors"
                    >
                      Lembar {idx + 1}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] text-[#047857]">
                  Gulir ke bawah untuk mencoret lembar berikutnya
                </span>
              </div>
            )}

            {/* Annotation Toolbar */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2">
              {/* Tool selector */}
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setInteractionMode('draw');
                    setTool('pen');
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    interactionMode === 'draw' && tool === 'pen'
                      ? 'bg-[#0F766E] text-white'
                      : 'bg-[#FFFFFF] text-[#334155] border border-[#CBD5E1]'
                  }`}
                >
                  <PenTool className="w-3.5 h-3.5" />
                  <span>Pena</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInteractionMode('draw');
                    setTool('highlighter');
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    interactionMode === 'draw' && tool === 'highlighter'
                      ? 'bg-[#0F766E] text-white'
                      : 'bg-[#FFFFFF] text-[#334155] border border-[#CBD5E1]'
                  }`}
                >
                  <Highlighter className="w-3.5 h-3.5" />
                  <span>Stabilo</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInteractionMode('draw');
                    setTool('eraser');
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    interactionMode === 'draw' && tool === 'eraser'
                      ? 'bg-[#0F766E] text-white'
                      : 'bg-[#FFFFFF] text-[#334155] border border-[#CBD5E1]'
                  }`}
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span>Hapus</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInteractionMode('draw');
                    setTool('stamp_check');
                  }}
                  title="Tap kanvas untuk cap Benar"
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    interactionMode === 'draw' && tool === 'stamp_check'
                      ? 'bg-[#047857] text-white'
                      : 'bg-[#FFFFFF] text-[#047857] border border-[#A7F3D0]'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Cap ✓</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInteractionMode('draw');
                    setTool('stamp_cross');
                  }}
                  title="Tap kanvas untuk cap Salah / Perbaiki"
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    interactionMode === 'draw' && tool === 'stamp_cross'
                      ? 'bg-[#B91C1C] text-white'
                      : 'bg-[#FFFFFF] text-[#B91C1C] border border-[#FECACA]'
                  }`}
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Cap ✗</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInteractionMode('draw');
                    setTool('stamp_star');
                  }}
                  title="Tap kanvas untuk cap Bintang"
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    interactionMode === 'draw' && tool === 'stamp_star'
                      ? 'bg-[#B45309] text-white'
                      : 'bg-[#FFFFFF] text-[#B45309] border border-[#FDE68A]'
                  }`}
                >
                  <Star className="w-3.5 h-3.5 fill-current" />
                  <span>Cap ★</span>
                </button>
                <button
                  type="button"
                  onClick={() => setInteractionMode((m) => (m === 'draw' ? 'scroll' : 'draw'))}
                  title="Aktifkan mode geser layar di perangkat sentuh"
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    interactionMode === 'scroll'
                      ? 'bg-[#0F766E] text-white'
                      : 'bg-[#FFFFFF] text-[#334155] border border-[#CBD5E1] hover:bg-[#F8FAFC]'
                  }`}
                >
                  <Hand className="w-3.5 h-3.5" />
                  <span>{interactionMode === 'scroll' ? 'Mode Geser Aktif' : 'Geser'}</span>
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
                      onClick={() => {
                        setInteractionMode('draw');
                        setColor(sw.value);
                      }}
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
                          ? 'bg-[#0F766E] text-white'
                          : 'bg-[#FFFFFF] text-[#334155] border border-[#CBD5E1]'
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
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-[#0F172A] bg-[#FFFFFF] border border-[#CBD5E1] rounded hover:bg-[#F8FAFC] disabled:opacity-40"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Urungkan</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClearCanvas}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-[#B91C1C] bg-[#FFFFFF] border border-[#FECACA] rounded hover:bg-[#FEF2F2]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Bersihkan</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Interactive Unified Scrollable Canvas Stage */}
            <div
              ref={stageViewportRef}
              onPointerDown={handleStagePointerDown}
              onPointerMove={handleStagePointerMove}
              onPointerUp={handleStagePointerUp}
              onPointerCancel={handleStagePointerUp}
              className={`relative w-full max-h-[60vh] overflow-auto rounded-xl border border-slate-300 bg-slate-100 select-none ${
                interactionMode === 'scroll'
                  ? isPanning
                    ? 'cursor-grabbing'
                    : 'cursor-grab'
                  : ''
              }`}
            >
              <div
                className="relative bg-white"
                style={{
                  width: `${zoomPercent}%`,
                  minWidth: '100%',
                  aspectRatio: `${CANVAS_WIDTH} / ${stageGeometry.totalHeight}`,
                }}
              >
                {activePhotoUrls.length > 0 ? (
                  stageGeometry.layouts.map((layout, idx) => (
                    <React.Fragment key={`unified-sheet-${idx}-${activePhotoUrls[idx]}`}>
                      {activePhotoUrls.length > 1 && layout.headerHeight > 0 && (
                        <div
                          style={{
                            top: `${(layout.yHeader / stageGeometry.totalHeight) * 100}%`,
                            height: `${(layout.headerHeight / stageGeometry.totalHeight) * 100}%`,
                          }}
                          className="absolute inset-x-0 px-3 bg-slate-800 text-white flex items-center justify-between text-xs font-bold pointer-events-none"
                        >
                          <span>
                            Lembar {idx + 1} dari {activePhotoUrls.length}
                          </span>
                          <span className="text-[11px] font-normal text-slate-300">
                            1 Pekerjaan Utuh
                          </span>
                        </div>
                      )}
                      <SheetStageBg
                        rawUrl={activePhotoUrls[idx]}
                        reloadTick={reloadTick}
                        alt={`Lembar jawaban ${resolvedNama} (${idx + 1})`}
                        style={{
                          top: `${(layout.yImg / stageGeometry.totalHeight) * 100}%`,
                          height: `${(layout.imgHeight / stageGeometry.totalHeight) * 100}%`,
                        }}
                        onDimensions={(w, h) => handleSheetDimensions(idx, w, h)}
                        onReloadRequest={handleReloadPhoto}
                      />
                    </React.Fragment>
                  ))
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
                  className={`absolute inset-0 z-10 w-full h-full ${
                    interactionMode === 'scroll'
                      ? 'pointer-events-none cursor-grab'
                      : 'touch-none cursor-crosshair'
                  }`}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>
                Mendukung Mouse, Stylus / Pen-Touch, dan Sentuhan Layar. Gunakan tombol Geser jika menggulir di tablet/HP.
              </span>
              <div className="flex flex-wrap items-center gap-3">
                {primaryPhotoUrl && (
                  <button
                    type="button"
                    onClick={handleReloadPhoto}
                    className="inline-flex items-center gap-1 text-[#0F766E] font-medium hover:underline"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Muat ulang foto</span>
                  </button>
                )}
                <label className="inline-flex items-center gap-1.5 text-[#0F766E] font-medium cursor-pointer hover:underline">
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
                  Nilai Guru (0–100) <span className="text-[#B91C1C]">*</span>
                </label>
                <div className="relative">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    required
                    value={nilaiGuru}
                    onChange={(e) => {
                      const nextVal = e.target.value;
                      setNilaiGuru(nextVal);
                      if (nextVal.trim() === '' || Number(nextVal.trim()) !== 100) {
                        setBintang100(false);
                      }
                    }}
                    placeholder="0 - 100"
                    className={`w-full px-3.5 py-2.5 text-lg font-bold font-mono bg-white border rounded-xl focus:outline-none ${
                      showStar100Badge
                        ? 'pr-24 border-[#F59E0B] bg-[#FFFBEB]/60 focus:border-[#D97706]'
                        : 'border-[#CBD5E1] focus:border-[#0F766E]'
                    }`}
                  />
                  {showStar100Badge && (
                    <span
                      title="Nilai 100 ⭐ (Benar semua termasuk soal tantangan)"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FEF3C7] border border-[#F59E0B] text-xs font-bold text-[#92400E] shadow-xs pointer-events-none"
                    >
                      <span>⭐</span>
                      <span className="font-mono">100</span>
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5 mt-2">
                  {[100, 95, 90, 85, 80, 75, 70].map((preset) => {
                    const isActivePreset =
                      preset === 100
                        ? isNumericHundred && !bintang100
                        : nilaiGuru.trim() === String(preset);
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setNilaiGuru(String(preset));
                          setBintang100(false);
                        }}
                        title={
                          preset === 100
                            ? 'Set nilai 100 tanpa bintang (mis. bonus/pembulatan/salah soal tantangan)'
                            : `Set nilai ${preset}`
                        }
                        className={`px-2.5 py-1 text-xs font-mono font-semibold rounded-lg border transition-colors ${
                          isActivePreset
                            ? 'bg-[#0F766E] text-white border-[#0F766E]'
                            : 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1] hover:bg-[#F8FAFC]'
                        }`}
                      >
                        {preset}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={handlePresetHundredStar}
                    title="Set nilai 100 ⭐ (benar semua termasuk soal tantangan) tanpa mengubah catatan manual"
                    className={`px-2.5 py-1 text-xs font-mono font-semibold rounded-lg border transition-colors ${
                      showStar100Badge
                        ? 'bg-[#D97706] text-white border-[#D97706]'
                        : 'bg-[#FEF3C7] text-[#92400E] border-[#F59E0B] hover:bg-[#FDE68A]'
                    }`}
                  >
                    100 ⭐
                  </button>
                </div>
                {isNumericHundred && (
                  <p className="mt-1.5 text-[11px] font-medium text-slate-600">
                    {showStar100Badge
                      ? 'Mode: 100 ⭐ (sempurna termasuk soal tantangan). Klik "100" jika tanpa bintang.'
                      : 'Mode: 100 tanpa bintang. Klik "100 ⭐" jika sempurna termasuk soal tantangan.'}
                  </p>
                )}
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
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-xl focus:outline-none focus:border-[#0F766E]"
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
                  ? 'Seluruh lembar dan coretan pada kanvas akan otomatis digabung menjadi 1 gambar Foto Koreksi Guru.'
                  : 'Anda dapat langsung memberi nilai & catatan, atau mencoret-coret kanvas di sebelah kiri.'}
              </div>

              {existingKoreksiList.length > 0 && (
                <div className="p-3 rounded-xl bg-[#ECFDF5]/60 border border-[#A7F3D0] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#047857]">
                      Foto Koreksi Tersimpan
                    </span>
                    {isExternalHttpUrl(existingKoreksiList[0]) && (
                      <a
                        href={openKoreksiUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F766E] hover:underline"
                      >
                        <span>Buka</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  <div className="w-full h-28 rounded-lg overflow-hidden border border-[#A7F3D0] bg-white flex items-center justify-center">
                    <DriveImage
                      src={existingKoreksiList[0]}
                      alt={`Hasil koreksi ${resolvedNama}`}
                      className="w-full h-full object-contain"
                      fallback={
                        <span className="text-[11px] text-slate-500 px-2 text-center">
                          Pratinjau koreksi tersimpan di Drive
                        </span>
                      }
                    />
                  </div>
                  {studentPhotos.length > 0 && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setBgSourceMode('siswa')}
                        className={`flex-1 px-2 py-1 text-[11px] font-semibold rounded-lg border ${
                          bgSourceMode === 'siswa'
                            ? 'bg-[#0F766E] text-white border-[#0F766E]'
                            : 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1]'
                        }`}
                      >
                        Foto Siswa
                      </button>
                      <button
                        type="button"
                        onClick={() => setBgSourceMode('koreksi')}
                        className={`flex-1 px-2 py-1 text-[11px] font-semibold rounded-lg border ${
                          bgSourceMode === 'koreksi'
                            ? 'bg-[#0F766E] text-white border-[#0F766E]'
                            : 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1]'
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
                className="btn-depth w-full py-3 px-4 text-sm font-bold text-white bg-[#0F766E] hover:bg-[#115E59] border border-transparent rounded-xl disabled:opacity-50"
              >
                {saving ? 'Menyimpan Koreksi...' : 'Simpan Nilai & Hasil Koreksi'}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="btn-depth w-full py-2.5 px-4 text-sm font-semibold text-[#0F172A] bg-[#FFFFFF] border border-[#CBD5E1] hover:bg-[#F8FAFC] rounded-xl"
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
