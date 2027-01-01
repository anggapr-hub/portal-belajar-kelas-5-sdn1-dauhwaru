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
  RotateCw,
  Star,
  Trash2,
  Type,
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

type RotationDeg = 0 | 90 | 180 | 270;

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
    rotationDeg?: RotationDeg;
  }) => Promise<void>;
}

type DrawTool =
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'stamp_check'
  | 'stamp_cross'
  | 'stamp_star'
  | 'text_badge';

type BadgeTone = 'neutral' | 'emerald' | 'rose' | 'amber';

interface TextBadgeItem {
  id: string;
  x: number; // normalized 0..1 of stage width
  y: number; // normalized 0..1 of stage height
  text: string;
  tone: BadgeTone;
  widthRatio?: number; // optional normalized width (0..1 of stage width)
  heightRatio?: number; // optional normalized height (0..1 of stage height)
  scale?: number; // optional font/padding scale factor (default 1)
}

const MIN_BADGE_SCALE = 0.65;
const MAX_BADGE_SCALE = 2.2;
const MIN_BADGE_WIDTH_RATIO = 0.12;
const MAX_BADGE_WIDTH_RATIO = 0.84;
const MIN_BADGE_HEIGHT_RATIO = 0.035;
const MAX_BADGE_HEIGHT_RATIO = 0.45;

const BADGE_TONE_OPTIONS: Array<{
  tone: BadgeTone;
  label: string;
  bgClass: string;
  borderClass: string;
  textClass: string;
  swatch: string;
  canvasBg: string;
  canvasBorder: string;
  canvasText: string;
}> = [
  {
    tone: 'neutral',
    label: 'Netral',
    bgClass: 'bg-[#FFFFFF]',
    borderClass: 'border-[#334155]',
    textClass: 'text-[#0F172A]',
    swatch: '#334155',
    canvasBg: '#FFFFFF',
    canvasBorder: '#334155',
    canvasText: '#0F172A',
  },
  {
    tone: 'emerald',
    label: 'Hijau',
    bgClass: 'bg-[#DCFCE7]',
    borderClass: 'border-[#059669]',
    textClass: 'text-[#064E3B]',
    swatch: '#059669',
    canvasBg: '#DCFCE7',
    canvasBorder: '#059669',
    canvasText: '#064E3B',
  },
  {
    tone: 'rose',
    label: 'Merah',
    bgClass: 'bg-[#FEE2E2]',
    borderClass: 'border-[#DC2626]',
    textClass: 'text-[#7F1D1D]',
    swatch: '#DC2626',
    canvasBg: '#FEE2E2',
    canvasBorder: '#DC2626',
    canvasText: '#7F1D1D',
  },
  {
    tone: 'amber',
    label: 'Kuning',
    bgClass: 'bg-[#FEF3C7]',
    borderClass: 'border-[#D97706]',
    textClass: 'text-[#78350F]',
    swatch: '#D97706',
    canvasBg: '#FEF3C7',
    canvasBorder: '#D97706',
    canvasText: '#78350F',
  },
];

function getBadgeToneStyle(tone: BadgeTone) {
  return BADGE_TONE_OPTIONS.find((o) => o.tone === tone) || BADGE_TONE_OPTIONS[0];
}

function wrapCanvasTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.replace(/\r\n?/g, '\n').split('\n');
  const wrapped: string[] = [];
  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      wrapped.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(candidate).width > maxWidth) {
        wrapped.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line) wrapped.push(line);
  }
  return wrapped.length > 0 ? wrapped : [''];
}

const CANVAS_WIDTH = 1200;
const SHEET_HEADER_HEIGHT = 44;
const SHEET_GAP = 14;
const MAX_STAGE_HEIGHT = 5600;
const MIN_ZOOM = 100;
const MAX_ZOOM = 250;
const ZOOM_STEP = 25;

interface StageLayout {
  yHeader: number;
  headerHeight: number;
  yImg: number;
  imgHeight: number;
}

interface StoredPhotoRotation {
  siswa: RotationDeg;
  koreksi: RotationDeg;
}

function normalizeRotationDeg(value: unknown): RotationDeg {
  const num = Number(value);
  if (num === 90 || num === 180 || num === 270) return num;
  if (num === -90) return 270;
  return 0;
}

function getPhotoRotationStorageKey(itemId: string | undefined): string {
  const clean = String(itemId || '').trim();
  return clean ? `gasing_photo_rot_v1:${clean}` : '';
}

function loadStoredPhotoRotation(itemId: string | undefined): StoredPhotoRotation {
  const key = getPhotoRotationStorageKey(itemId);
  if (!key) return { siswa: 0, koreksi: 0 };
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return { siswa: 0, koreksi: 0 };
    const parsed = JSON.parse(raw);
    if (typeof parsed === 'number') {
      return { siswa: normalizeRotationDeg(parsed), koreksi: 0 };
    }
    if (parsed && typeof parsed === 'object') {
      return {
        siswa: normalizeRotationDeg((parsed as { siswa?: unknown }).siswa),
        koreksi: normalizeRotationDeg((parsed as { koreksi?: unknown }).koreksi),
      };
    }
  } catch {
    // Fallback aman untuk data lama/rusak
  }
  return { siswa: 0, koreksi: 0 };
}

function saveStoredPhotoRotation(
  itemId: string | undefined,
  next: StoredPhotoRotation
): void {
  const key = getPhotoRotationStorageKey(itemId);
  if (!key) return;
  try {
    if (next.siswa === 0 && next.koreksi === 0) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(next));
    }
  } catch {
    // Abaikan jika storage penuh / diblokir
  }
}

function computeStageGeometry(
  photoCount: number,
  sheetDims: Record<number, { width: number; height: number }>,
  rotationDeg: RotationDeg
): { totalHeight: number; layouts: StageLayout[] } {
  if (photoCount === 0) {
    return {
      totalHeight: 900,
      layouts: [],
    };
  }

  const isQuarterTurn = rotationDeg === 90 || rotationDeg === 270;
  const isMulti = photoCount > 1;
  const headerH = isMulti ? SHEET_HEADER_HEIGHT : 0;
  const rawLayouts: Array<{ headerHeight: number; imgHeight: number }> = Array.from(
    { length: photoCount },
    (_, idx) => {
      const dim = sheetDims[idx];
      let ratio = 0.75;
      if (dim && dim.width > 0 && dim.height > 0) {
        const effW = isQuarterTurn ? dim.height : dim.width;
        const effH = isQuarterTurn ? dim.width : dim.height;
        ratio = effH / Math.max(1, effW);
      }
      const imgHeight = Math.max(360, Math.min(3400, Math.round(CANVAS_WIDTH * ratio)));
      return { headerHeight: headerH, imgHeight };
    }
  );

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
}

function rotatePointAroundCenter(
  nx: number,
  ny: number,
  deltaDeg: RotationDeg
): { x: number; y: number } {
  if (deltaDeg === 90) return { x: 1 - ny, y: nx };
  if (deltaDeg === 270) return { x: ny, y: 1 - nx };
  if (deltaDeg === 180) return { x: 1 - nx, y: 1 - ny };
  return { x: nx, y: ny };
}

function rotateBadgesForLayouts(
  badges: TextBadgeItem[],
  deltaDeg: RotationDeg,
  oldLayouts: StageLayout[],
  oldTotalH: number,
  newLayouts: StageLayout[],
  newTotalH: number
): TextBadgeItem[] {
  if (deltaDeg === 0 || badges.length === 0) return badges;
  if (oldLayouts.length === 0 || newLayouts.length === 0) {
    return badges.map((b) => {
      const p = rotatePointAroundCenter(b.x, b.y, deltaDeg);
      return {
        ...b,
        x: Math.max(0.05, Math.min(0.95, p.x)),
        y: Math.max(0.03, Math.min(0.97, p.y)),
      };
    });
  }
  return badges.map((b) => {
    const oldYPx = b.y * oldTotalH;
    let sheetIdx = oldLayouts.findIndex(
      (l) => oldYPx >= l.yHeader && oldYPx <= l.yImg + l.imgHeight + SHEET_GAP / 2
    );
    if (sheetIdx < 0) {
      sheetIdx = oldYPx < oldLayouts[0].yHeader ? 0 : oldLayouts.length - 1;
    }
    const oldL = oldLayouts[sheetIdx];
    const newL = newLayouts[Math.min(sheetIdx, newLayouts.length - 1)];
    if (!oldL || !newL || oldL.imgHeight <= 0 || newL.imgHeight <= 0) return b;

    const localX = b.x;
    const localY = Math.max(0, Math.min(1, (oldYPx - oldL.yImg) / oldL.imgHeight));
    const rotated = rotatePointAroundCenter(localX, localY, deltaDeg);
    const nextYPx = newL.yImg + rotated.y * newL.imgHeight;
    return {
      ...b,
      x: Math.max(0.05, Math.min(0.95, rotated.x)),
      y: Math.max(0.03, Math.min(0.97, nextYPx / Math.max(1, newTotalH))),
    };
  });
}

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
  rotationDeg: RotationDeg;
  boxHeightRatio: number;
  onDimensions: (w: number, h: number) => void;
  onReloadRequest: () => void;
}

const SheetStageBg: React.FC<SheetStageBgProps> = ({
  rawUrl,
  reloadTick,
  alt,
  style,
  rotationDeg,
  boxHeightRatio,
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

  const isQuarterTurn = rotationDeg === 90 || rotationDeg === 270;
  const safeRatio = Math.max(0.05, boxHeightRatio);
  const rotatedImgStyle: React.CSSProperties = isQuarterTurn
    ? {
        width: `${safeRatio * 100}%`,
        height: `${(1 / safeRatio) * 100}%`,
        maxWidth: 'none',
        maxHeight: 'none',
        flexShrink: 0,
        transform: `rotate(${rotationDeg}deg)`,
        transformOrigin: 'center center',
        objectFit: 'contain',
      }
    : {
        width: '100%',
        height: '100%',
        transform: rotationDeg === 180 ? 'rotate(180deg)' : undefined,
        transformOrigin: 'center center',
        objectFit: 'contain',
      };

  return (
    <div
      style={style}
      className="absolute inset-x-0 flex items-center justify-center overflow-hidden bg-white pointer-events-none select-none"
    >
      <img
        key={`${currentUrl}-${reloadTick}`}
        src={currentUrl}
        alt={alt}
        referrerPolicy="no-referrer"
        style={rotatedImgStyle}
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
        className="pointer-events-none select-none bg-white"
      />
    </div>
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
  const [textBadges, setTextBadges] = useState<TextBadgeItem[]>([]);
  const [badgeTone, setBadgeTone] = useState<BadgeTone>('rose');
  const [selectedBadgeId, setSelectedBadgeId] = useState<string | null>(null);
  const [editingBadgeId, setEditingBadgeId] = useState<string | null>(null);

  const resolvedAbsen = resolveGasingNoAbsen(item) || '-';
  const resolvedNama = resolveGasingNamaSiswa(item) || 'Siswa';
  const studentPhotos = useMemo(() => resolveGasingFotoSiswaList(item), [item]);
  const existingKoreksiList = useMemo(() => resolveGasingFotoKoreksiList(item), [item]);

  const [bgSourceMode, setBgSourceMode] = useState<'siswa' | 'koreksi'>(
    studentPhotos.length > 0 ? 'siswa' : existingKoreksiList.length > 0 ? 'koreksi' : 'siswa'
  );
  const [storedRotations, setStoredRotations] = useState<StoredPhotoRotation>(() =>
    loadStoredPhotoRotation(item.ID_Gasing)
  );
  const [localRotationDeg, setLocalRotationDeg] = useState<RotationDeg>(0);
  const [reloadTick, setReloadTick] = useState(0);
  const [localBgUrl, setLocalBgUrl] = useState<string | null>(null);
  const [manualUploadFile, setManualUploadFile] = useState<File | null>(null);
  const [sheetDims, setSheetDims] = useState<Record<number, { width: number; height: number }>>({});
  const [corsBgImages, setCorsBgImages] = useState<Record<number, HTMLImageElement | null>>({});

  const rotationDeg: RotationDeg = localBgUrl
    ? localRotationDeg
    : bgSourceMode === 'koreksi'
    ? storedRotations.koreksi
    : storedRotations.siswa;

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

  const stageGeometry = useMemo(
    () => computeStageGeometry(activePhotoUrls.length, sheetDims, rotationDeg),
    [activePhotoUrls.length, sheetDims, rotationDeg]
  );

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageViewportRef = useRef<HTMLDivElement>(null);
  const stageInnerRef = useRef<HTMLDivElement>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const hasStrokesRef = useRef(false);
  const badgeDragRef = useRef<{
    id: string;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);
  const badgeResizeRef = useRef<{
    id: string;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    originWidthPx: number;
    originHeightPx: number;
    originScale: number;
  } | null>(null);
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

  const prevRotationRef = useRef<RotationDeg>(rotationDeg);
  const prevBgSourceModeRef = useRef<'siswa' | 'koreksi' | 'local'>(
    localBgUrl ? 'local' : bgSourceMode
  );
  const prevLayoutsRef = useRef<StageLayout[]>(stageGeometry.layouts);
  const prevTotalHeightRef = useRef<number>(stageGeometry.totalHeight);

  useEffect(() => {
    const nextMode: 'siswa' | 'koreksi' =
      studentPhotos.length > 0 ? 'siswa' : existingKoreksiList.length > 0 ? 'koreksi' : 'siswa';
    const loadedRot = loadStoredPhotoRotation(item.ID_Gasing);
    setBgSourceMode(nextMode);
    setStoredRotations(loadedRot);
    setLocalRotationDeg(0);
    setLocalBgUrl(null);
    setManualUploadFile(null);
    setSheetDims({});
    setCorsBgImages({});
    setUndoStack([]);
    setHasStrokes(false);
    setTextBadges([]);
    setSelectedBadgeId(null);
    setEditingBadgeId(null);
    setInteractionMode('draw');
    setZoomPercent(MIN_ZOOM);
    setReloadTick(0);
    prevRotationRef.current = nextMode === 'koreksi' ? loadedRot.koreksi : loadedRot.siswa;
    prevBgSourceModeRef.current = nextMode;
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

  // Keep canvas logical height synchronized with stageGeometry & rotate existing strokes accurately
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const targetH = stageGeometry.totalHeight;
    const curModeKey: 'siswa' | 'koreksi' | 'local' = localBgUrl ? 'local' : bgSourceMode;
    const sameSource = prevBgSourceModeRef.current === curModeKey;
    const delta = sameSource
      ? (((rotationDeg - prevRotationRef.current + 360) % 360) as RotationDeg)
      : (0 as RotationDeg);
    const oldLayouts = prevLayoutsRef.current;

    if (delta === 0 && canvas.width === CANVAS_WIDTH && canvas.height === targetH) {
      prevRotationRef.current = rotationDeg;
      prevBgSourceModeRef.current = curModeKey;
      prevLayoutsRef.current = stageGeometry.layouts;
      prevTotalHeightRef.current = targetH;
      return;
    }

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
        if (delta !== 0) {
          const nextLayouts = stageGeometry.layouts;
          if (oldLayouts.length > 0 && nextLayouts.length > 0) {
            const count = Math.min(oldLayouts.length, nextLayouts.length);
            for (let i = 0; i < count; i += 1) {
              const oldL = oldLayouts[i];
              const newL = nextLayouts[i];
              if (!oldL || !newL || oldL.imgHeight <= 0 || newL.imgHeight <= 0) continue;
              ctx.save();
              ctx.translate(CANVAS_WIDTH / 2, newL.yImg + newL.imgHeight / 2);
              ctx.rotate((delta * Math.PI) / 180);
              if (delta === 90 || delta === 270) {
                ctx.drawImage(
                  backup,
                  0,
                  oldL.yImg,
                  backup.width,
                  oldL.imgHeight,
                  -newL.imgHeight / 2,
                  -CANVAS_WIDTH / 2,
                  newL.imgHeight,
                  CANVAS_WIDTH
                );
              } else {
                ctx.drawImage(
                  backup,
                  0,
                  oldL.yImg,
                  backup.width,
                  oldL.imgHeight,
                  -CANVAS_WIDTH / 2,
                  -newL.imgHeight / 2,
                  CANVAS_WIDTH,
                  newL.imgHeight
                );
              }
              ctx.restore();
            }
          } else {
            ctx.save();
            ctx.translate(canvas.width / 2, canvas.height / 2);
            ctx.rotate((delta * Math.PI) / 180);
            if (delta === 90 || delta === 270) {
              ctx.drawImage(
                backup,
                0,
                0,
                backup.width,
                backup.height,
                -canvas.height / 2,
                -canvas.width / 2,
                canvas.height,
                canvas.width
              );
            } else {
              ctx.drawImage(
                backup,
                0,
                0,
                backup.width,
                backup.height,
                -canvas.width / 2,
                -canvas.height / 2,
                canvas.width,
                canvas.height
              );
            }
            ctx.restore();
          }
        } else {
          ctx.drawImage(backup, 0, 0);
        }
      }
    }

    prevRotationRef.current = rotationDeg;
    prevBgSourceModeRef.current = curModeKey;
    prevLayoutsRef.current = stageGeometry.layouts;
    prevTotalHeightRef.current = targetH;
  }, [stageGeometry.totalHeight, stageGeometry.layouts, rotationDeg, bgSourceMode, localBgUrl]);

  // Clear canvas only when switching to another submission
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }, [item.ID_Gasing]);

  const applyRotationDeg = useCallback(
    (nextDeg: RotationDeg) => {
      if (nextDeg === rotationDeg) return;
      const delta = ((nextDeg - rotationDeg + 360) % 360) as RotationDeg;
      const nextGeom = computeStageGeometry(activePhotoUrls.length, sheetDims, nextDeg);

      // Transform existing badge positions to stay aligned with rotated sheet(s)
      setTextBadges((prev) =>
        rotateBadgesForLayouts(
          prev,
          delta,
          stageGeometry.layouts,
          stageGeometry.totalHeight,
          nextGeom.layouts,
          nextGeom.totalHeight
        )
      );
      setEditingBadgeId(null);

      // Clear stroke undo snapshots so Undo cannot paste unrotated pixels onto rotated image
      setUndoStack([]);

      if (localBgUrl) {
        setLocalRotationDeg(nextDeg);
      } else {
        setStoredRotations((prev) => {
          const updated: StoredPhotoRotation =
            bgSourceMode === 'koreksi'
              ? { ...prev, koreksi: nextDeg }
              : { ...prev, siswa: nextDeg };
          saveStoredPhotoRotation(item.ID_Gasing, updated);
          return updated;
        });
      }
    },
    [
      rotationDeg,
      activePhotoUrls.length,
      sheetDims,
      stageGeometry.layouts,
      stageGeometry.totalHeight,
      localBgUrl,
      bgSourceMode,
      item.ID_Gasing,
    ]
  );

  const handleRotateLeft = () =>
    applyRotationDeg((((rotationDeg - 90 + 360) % 360) as RotationDeg));
  const handleRotateRight = () => applyRotationDeg((((rotationDeg + 90) % 360) as RotationDeg));
  const handleRotateReset = () => applyRotationDeg(0);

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
    setTextBadges([]);
    setSelectedBadgeId(null);
    setEditingBadgeId(null);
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

  const handleBadgePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    badge: TextBadgeItem
  ) => {
    if (badgeResizeRef.current) return;
    if (editingBadgeId === badge.id) return;
    const target = e.target as HTMLElement | null;
    if (target && target.closest('button, textarea, input, [data-badge-resize]')) return;
    e.stopPropagation();
    e.preventDefault();
    setSelectedBadgeId(badge.id);
    badgeDragRef.current = {
      id: badge.id,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: badge.x,
      originY: badge.y,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleBadgeResizeStart = (
    e: React.PointerEvent<HTMLButtonElement>,
    badge: TextBadgeItem
  ) => {
    e.stopPropagation();
    e.preventDefault();
    const badgeEl = e.currentTarget.closest('[data-badge-box]') as HTMLElement | null;
    if (!badgeEl) return;
    const rect = badgeEl.getBoundingClientRect();
    setSelectedBadgeId(badge.id);
    setEditingBadgeId(null);
    badgeResizeRef.current = {
      id: badge.id,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originWidthPx: Math.max(40, rect.width),
      originHeightPx: Math.max(30, rect.height),
      originScale: Math.max(MIN_BADGE_SCALE, Math.min(MAX_BADGE_SCALE, badge.scale ?? 1)),
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleBadgeResizeMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const rs = badgeResizeRef.current;
    const stageEl = stageInnerRef.current;
    if (!rs || !stageEl || rs.pointerId !== e.pointerId) return;
    e.stopPropagation();
    e.preventDefault();
    const stageRect = stageEl.getBoundingClientRect();
    const dx = e.clientX - rs.startClientX;
    const dy = e.clientY - rs.startClientY;

    // Badge is centered via translate(-50%, -50%), so corner drag affects both sides symmetrically
    const targetWidthPx = rs.originWidthPx + dx * 2;
    const targetHeightPx = rs.originHeightPx + dy * 2;
    const ratioW = targetWidthPx / Math.max(1, rs.originWidthPx);
    const ratioH = targetHeightPx / Math.max(1, rs.originHeightPx);
    const dominantRatio =
      Math.abs(dx) >= Math.abs(dy) ? ratioW * 0.7 + ratioH * 0.3 : ratioH * 0.7 + ratioW * 0.3;

    const nextScale = Math.max(
      MIN_BADGE_SCALE,
      Math.min(MAX_BADGE_SCALE, rs.originScale * dominantRatio)
    );
    const nextWidthRatio = Math.max(
      MIN_BADGE_WIDTH_RATIO,
      Math.min(MAX_BADGE_WIDTH_RATIO, targetWidthPx / Math.max(1, stageRect.width))
    );
    const nextHeightRatio = Math.max(
      MIN_BADGE_HEIGHT_RATIO,
      Math.min(MAX_BADGE_HEIGHT_RATIO, targetHeightPx / Math.max(1, stageRect.height))
    );

    setTextBadges((prev) =>
      prev.map((b) =>
        b.id === rs.id
          ? {
              ...b,
              scale: Number(nextScale.toFixed(3)),
              widthRatio: Number(nextWidthRatio.toFixed(4)),
              heightRatio: Number(nextHeightRatio.toFixed(4)),
            }
          : b
      )
    );
  };

  const handleBadgeResizeEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    const rs = badgeResizeRef.current;
    if (!rs || rs.pointerId !== e.pointerId) return;
    e.stopPropagation();
    e.preventDefault();
    badgeResizeRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer already released
    }
  };

  const handleBadgePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = badgeDragRef.current;
    const stageEl = stageInnerRef.current;
    if (!drag || !stageEl || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      drag.moved = true;
    }
    if (!drag.moved) return;
    const rect = stageEl.getBoundingClientRect();
    const nextX = Math.max(0.05, Math.min(0.95, drag.originX + dx / Math.max(1, rect.width)));
    const nextY = Math.max(0.03, Math.min(0.97, drag.originY + dy / Math.max(1, rect.height)));
    setTextBadges((prev) =>
      prev.map((b) => (b.id === drag.id ? { ...b, x: nextX, y: nextY } : b))
    );
  };

  const handleBadgePointerUp = (
    e: React.PointerEvent<HTMLDivElement>,
    badgeId: string
  ) => {
    const drag = badgeDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const wasTap = !drag.moved;
    badgeDragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer already released
    }
    if (wasTap) {
      setSelectedBadgeId(badgeId);
      setEditingBadgeId(badgeId);
    }
  };

  const handleDeleteBadge = (badgeId: string) => {
    setTextBadges((prev) => prev.filter((b) => b.id !== badgeId));
    setSelectedBadgeId((cur) => (cur === badgeId ? null : cur));
    setEditingBadgeId((cur) => (cur === badgeId ? null : cur));
  };

  const handleToneSelect = (nextTone: BadgeTone) => {
    setBadgeTone(nextTone);
    if (selectedBadgeId) {
      setTextBadges((prev) =>
        prev.map((b) => (b.id === selectedBadgeId ? { ...b, tone: nextTone } : b))
      );
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (interactionMode === 'scroll') return;
    e.preventDefault();
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const pt = getCanvasPoint(e);

    if (tool === 'text_badge') {
      const nextX = Math.max(0.08, Math.min(0.92, pt.x / Math.max(1, canvas.width)));
      const nextY = Math.max(0.04, Math.min(0.96, pt.y / Math.max(1, canvas.height)));
      const newId = `tb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setTextBadges((prev) => [
        ...prev,
        { id: newId, x: nextX, y: nextY, text: '', tone: badgeTone },
      ]);
      setSelectedBadgeId(newId);
      setEditingBadgeId(newId);
      return;
    }

    canvas.setPointerCapture(e.pointerId);
    pushUndoSnapshot();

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
    setLocalRotationDeg(0);
    setUndoStack([]);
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
          const isQuarterTurn = rotationDeg === 90 || rotationDeg === 270;
          const effNatW = isQuarterTurn ? bgImg.naturalHeight : bgImg.naturalWidth;
          const effNatH = isQuarterTurn ? bgImg.naturalWidth : bgImg.naturalHeight;
          const imgRatio = effNatW / Math.max(1, effNatH);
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
          ctx.save();
          ctx.translate(offsetX + drawW / 2, offsetY + drawH / 2);
          ctx.rotate((rotationDeg * Math.PI) / 180);
          if (isQuarterTurn) {
            ctx.drawImage(bgImg, -drawH / 2, -drawW / 2, drawH, drawW);
          } else {
            ctx.drawImage(bgImg, -drawW / 2, -drawH / 2, drawW, drawH);
          }
          ctx.restore();
        }
      }
    }

    if (canvas) {
      ctx.drawImage(canvas, 0, 0, exportWidth, exportHeight);
    }

    // Optional editable Text Badge layer rendered before the locked NILAI GURU stamp
    const exportBadges = textBadges.filter((b) => b.text.trim() !== '');
    if (exportBadges.length > 0) {
      const unit = exportWidth / 1080;
      const edgeMargin = Math.max(12, Math.round(18 * unit));

      for (const badge of exportBadges) {
        const badgeScale = Math.max(
          MIN_BADGE_SCALE,
          Math.min(MAX_BADGE_SCALE, badge.scale ?? 1)
        );
        const fontPx = Math.max(13, Math.round(26 * unit * badgeScale));
        const lineH = Math.round(fontPx * 1.32);
        const padX = Math.max(10, Math.round(22 * unit * badgeScale));
        const padY = Math.max(7, Math.round(14 * unit * badgeScale));
        const radius = Math.max(8, Math.round(14 * unit * Math.min(1.4, badgeScale)));
        const strokeW = Math.max(2, Math.round(3.5 * unit * Math.min(1.35, badgeScale)));
        const targetBoxW =
          typeof badge.widthRatio === 'number' && Number.isFinite(badge.widthRatio)
            ? Math.round(
                Math.max(MIN_BADGE_WIDTH_RATIO, Math.min(MAX_BADGE_WIDTH_RATIO, badge.widthRatio)) *
                  exportWidth
              )
            : 0;
        const targetBoxH =
          typeof badge.heightRatio === 'number' && Number.isFinite(badge.heightRatio)
            ? Math.round(
                Math.max(MIN_BADGE_HEIGHT_RATIO, Math.min(MAX_BADGE_HEIGHT_RATIO, badge.heightRatio)) *
                  exportHeight
              )
            : 0;
        const maxTextW =
          targetBoxW > 0
            ? Math.max(Math.round(48 * unit), targetBoxW - padX * 2)
            : Math.min(Math.round(exportWidth * 0.42), Math.round(390 * unit * badgeScale));

        const style = getBadgeToneStyle(badge.tone);
        ctx.save();
        ctx.font = `700 ${fontPx}px sans-serif`;
        const lines = wrapCanvasTextLines(ctx, badge.text.trim(), maxTextW);
        const maxLineW = lines.reduce(
          (mx, ln) => Math.max(mx, ctx.measureText(ln).width),
          0
        );
        const minBoxW = Math.max(Math.round(52 * unit), Math.ceil(maxLineW + padX * 2));
        const boxW = Math.min(
          exportWidth - edgeMargin * 2,
          targetBoxW > 0 ? Math.max(targetBoxW, minBoxW) : minBoxW
        );
        const autoBoxH = Math.ceil(lines.length * lineH + padY * 2);
        const boxH = Math.min(
          exportHeight - edgeMargin * 2,
          targetBoxH > 0 ? Math.max(targetBoxH, autoBoxH) : autoBoxH
        );
        const centerX = badge.x * exportWidth;
        const centerY = badge.y * exportHeight;
        const boxX = Math.max(
          edgeMargin,
          Math.min(exportWidth - boxW - edgeMargin, Math.round(centerX - boxW / 2))
        );
        const boxY = Math.max(
          edgeMargin,
          Math.min(exportHeight - boxH - edgeMargin, Math.round(centerY - boxH / 2))
        );

        ctx.shadowColor = 'rgba(15, 23, 42, 0.18)';
        ctx.shadowBlur = Math.max(4, Math.round(8 * unit));
        ctx.shadowOffsetY = Math.max(1, Math.round(2 * unit));
        ctx.fillStyle = style.canvasBg;
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, boxW, boxH, radius);
        ctx.fill();

        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        ctx.strokeStyle = style.canvasBorder;
        ctx.lineWidth = strokeW;
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, boxW, boxH, radius);
        ctx.stroke();

        ctx.fillStyle = style.canvasText;
        ctx.textBaseline = 'top';
        ctx.textAlign = 'left';
        const textBlockH = lines.length * lineH;
        const textStartY = boxY + Math.max(padY, Math.round((boxH - textBlockH) / 2));
        lines.forEach((ln, liIdx) => {
          ctx.fillText(ln, boxX + padX, textStartY + liIdx * lineH);
        });
        ctx.restore();
      }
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

    const hasValidBadges = textBadges.some((b) => b.text.trim() !== '');
    const needsBake = hasStrokes || hasValidBadges || rotationDeg !== 0;
    setEditingBadgeId(null);

    if (needsBake) {
      const dataUrl = await renderUnifiedCompositeDataUrl();
      if (dataUrl) {
        localPreviewDataUrl = dataUrl;
        fileBase64 = dataUrl.split(',')[1] || '';
        fileName = `koreksi_${item.ID_Gasing}_${Date.now()}.jpg`;
        mimeType = 'image/jpeg';

        // Reset saved rotation for Foto Koreksi because exported JPEG is already baked upright
        const nextStored: StoredPhotoRotation = {
          siswa: bgSourceMode === 'siswa' && !localBgUrl ? rotationDeg : storedRotations.siswa,
          koreksi: 0,
        };
        setStoredRotations(nextStored);
        saveStoredPhotoRotation(item.ID_Gasing, nextStored);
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
      rotationDeg,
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
                  onClick={() => {
                    setInteractionMode('draw');
                    setTool('text_badge');
                  }}
                  title="Klik/tap foto untuk menambahkan badge teks yang bisa diketik dan digeser"
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    interactionMode === 'draw' && tool === 'text_badge'
                      ? 'bg-[#0F766E] text-white'
                      : 'bg-[#FFFFFF] text-[#0F766E] border border-[#99F6E4] hover:bg-[#F0FDFA]'
                  }`}
                >
                  <Type className="w-3.5 h-3.5" />
                  <span>+ Badge Teks</span>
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

                <div className="flex flex-wrap items-center gap-1 border-l border-slate-200 pl-2">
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

                <div
                  role="group"
                  aria-label="Kontrol putar foto"
                  className="flex flex-wrap items-center gap-1 border-l border-slate-200 pl-2"
                >
                  <button
                    type="button"
                    onClick={handleRotateLeft}
                    title="Putar foto ke kiri (-90°)"
                    aria-label="Putar foto ke kiri 90 derajat"
                    className="inline-flex min-h-[34px] sm:min-h-[30px] items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#0F172A] bg-[#FFFFFF] border border-[#CBD5E1] rounded-lg hover:bg-[#F8FAFC] active:bg-slate-100"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Putar Kiri</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRotateRight}
                    title="Putar foto ke kanan (+90°)"
                    aria-label="Putar foto ke kanan 90 derajat"
                    className="inline-flex min-h-[34px] sm:min-h-[30px] items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#0F172A] bg-[#FFFFFF] border border-[#CBD5E1] rounded-lg hover:bg-[#F8FAFC] active:bg-slate-100"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>Putar Kanan</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRotateReset}
                    disabled={rotationDeg === 0}
                    title="Kembalikan orientasi foto ke 0°"
                    aria-label="Reset rotasi foto ke 0 derajat"
                    className={`inline-flex min-h-[34px] sm:min-h-[30px] items-center gap-1 px-2 py-1 text-xs font-mono font-semibold rounded-lg border tabular-nums transition-colors ${
                      rotationDeg !== 0
                        ? 'bg-[#F0FDFA] text-[#0F766E] border-[#5EEAD4] hover:bg-[#CCFBF1]'
                        : 'bg-[#FFFFFF] text-slate-400 border-[#CBD5E1] cursor-not-allowed'
                    }`}
                  >
                    <span>{rotationDeg}°</span>
                    {rotationDeg !== 0 && <span className="font-sans font-medium">Reset</span>}
                  </button>
                </div>
              </div>
            </div>

            {(tool === 'text_badge' || selectedBadgeId || textBadges.length > 0) && (
              <div className="bg-[#F0FDFA]/70 border border-[#99F6E4] rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-[#0F766E]">Gaya Badge:</span>
                  {BADGE_TONE_OPTIONS.map((opt) => {
                    const activeTone = selectedBadgeId
                      ? textBadges.find((b) => b.id === selectedBadgeId)?.tone === opt.tone
                      : badgeTone === opt.tone;
                    return (
                      <button
                        key={opt.tone}
                        type="button"
                        onClick={() => handleToneSelect(opt.tone)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors ${
                          activeTone
                            ? `${opt.bgClass} ${opt.borderClass} ${opt.textClass}`
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: opt.swatch }}
                        />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-2 text-[11px] text-slate-600">
                  {textBadges.length > 0 && (
                    <span className="font-semibold text-[#0F766E]">
                      {textBadges.filter((b) => b.text.trim() !== '').length} badge
                    </span>
                  )}
                  {selectedBadgeId && (
                    <button
                      type="button"
                      onClick={() => handleDeleteBadge(selectedBadgeId)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-[#FECACA] text-[#B91C1C] font-semibold hover:bg-[#FEF2F2]"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Hapus Badge</span>
                    </button>
                  )}
                  <span className="hidden sm:inline text-slate-500">
                    {tool === 'text_badge'
                      ? 'Tap foto untuk tambah · Geser untuk pindah'
                      : 'Pilih + Badge Teks untuk edit/geser'}
                  </span>
                </div>
              </div>
            )}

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
                ref={stageInnerRef}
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
                        rotationDeg={rotationDeg}
                        boxHeightRatio={layout.imgHeight / CANVAS_WIDTH}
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
                      : tool === 'text_badge'
                      ? 'touch-none cursor-text'
                      : 'touch-none cursor-crosshair'
                  }`}
                />

                {/* Editable Text Badges Overlay */}
                {textBadges.length > 0 && (
                  <div className="absolute inset-0 z-20 pointer-events-none">
                    {textBadges.map((badge) => {
                      const style = getBadgeToneStyle(badge.tone);
                      const isSelected = selectedBadgeId === badge.id;
                      const isEditing = editingBadgeId === badge.id;
                      const canInteract = tool === 'text_badge' || isSelected || isEditing;
                      const badgeScale = Math.max(
                        MIN_BADGE_SCALE,
                        Math.min(MAX_BADGE_SCALE, badge.scale ?? 1)
                      );
                      const hasCustomWidth =
                        typeof badge.widthRatio === 'number' && Number.isFinite(badge.widthRatio);
                      const hasCustomHeight =
                        typeof badge.heightRatio === 'number' && Number.isFinite(badge.heightRatio);
                      const liveFontPx = Math.max(9, Math.round(14 * badgeScale));
                      return (
                        <div
                          key={badge.id}
                          data-badge-box="true"
                          style={{
                            left: `${badge.x * 100}%`,
                            top: `${badge.y * 100}%`,
                            transform: 'translate(-50%, -50%)',
                            fontSize: `${liveFontPx}px`,
                            ...(hasCustomWidth
                              ? {
                                  width: `${Math.max(
                                    MIN_BADGE_WIDTH_RATIO,
                                    Math.min(MAX_BADGE_WIDTH_RATIO, badge.widthRatio as number)
                                  ) * 100}%`,
                                  maxWidth: '88%',
                                }
                              : {}),
                            ...(hasCustomHeight
                              ? {
                                  minHeight: `${Math.max(
                                    MIN_BADGE_HEIGHT_RATIO,
                                    Math.min(MAX_BADGE_HEIGHT_RATIO, badge.heightRatio as number)
                                  ) * 100}%`,
                                }
                              : {}),
                          }}
                          onPointerDown={(e) => handleBadgePointerDown(e, badge)}
                          onPointerMove={handleBadgePointerMove}
                          onPointerUp={(e) => handleBadgePointerUp(e, badge.id)}
                          onPointerCancel={(e) => handleBadgePointerUp(e, badge.id)}
                          className={`absolute ${hasCustomWidth ? '' : 'max-w-[46%]'} min-w-[4.5rem] rounded-xl border-2 font-bold leading-snug tracking-[0.01em] select-none flex items-center ${style.bgClass} ${style.borderClass} ${style.textClass} ${
                            isSelected ? 'shadow-lg' : 'shadow-md'
                          } ${
                            canInteract
                              ? isEditing
                                ? 'pl-3.5 pr-6 py-2.5 pointer-events-auto cursor-text'
                                : 'pl-3.5 pr-6 py-2.5 pointer-events-auto cursor-move touch-none'
                              : 'px-3.5 py-2.5 pointer-events-none'
                          }`}
                        >
                          {isEditing ? (
                            <textarea
                              autoFocus
                              rows={Math.max(1, Math.min(5, badge.text.split('\n').length))}
                              value={badge.text}
                              placeholder="Ketik catatan..."
                              style={{ fontSize: `${liveFontPx}px` }}
                              onChange={(e) => {
                                const val = e.target.value;
                                setTextBadges((prev) =>
                                  prev.map((b) =>
                                    b.id === badge.id ? { ...b, text: val } : b
                                  )
                                );
                              }}
                              onKeyDown={(e) => {
                                e.stopPropagation();
                                if (e.key === 'Escape') {
                                  e.preventDefault();
                                  setEditingBadgeId(null);
                                  if (!badge.text.trim()) handleDeleteBadge(badge.id);
                                } else if (e.key === 'Enter' && !e.shiftKey) {
                                  e.preventDefault();
                                  setEditingBadgeId(null);
                                  if (!badge.text.trim()) handleDeleteBadge(badge.id);
                                }
                              }}
                              onBlur={() => {
                                setEditingBadgeId(null);
                                if (
                                  !badge.text.trim() &&
                                  badgeResizeRef.current?.id !== badge.id
                                ) {
                                  handleDeleteBadge(badge.id);
                                }
                              }}
                              className={`w-full min-w-[6rem] bg-transparent border-0 outline-none focus:outline-none focus:ring-0 p-0 resize-none font-bold leading-snug tracking-[0.01em] ${style.textClass} placeholder:opacity-55`}
                            />
                          ) : (
                            <span className="block w-full whitespace-pre-wrap break-words">
                              {badge.text || 'Ketik catatan...'}
                            </span>
                          )}

                          {canInteract && (
                            <button
                              type="button"
                              aria-label="Hapus badge teks"
                              title="Hapus badge"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteBadge(badge.id);
                              }}
                              className="absolute -top-2.5 -right-2.5 w-5.5 h-5.5 rounded-full bg-slate-900 hover:bg-[#DC2626] text-white border border-white flex items-center justify-center shadow-sm"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}

                          {canInteract && (isSelected || isEditing) && (
                            <button
                              type="button"
                              data-badge-resize="true"
                              aria-label="Ubah ukuran badge teks"
                              title="Tarik untuk mengubah ukuran badge"
                              onPointerDown={(e) => handleBadgeResizeStart(e, badge)}
                              onPointerMove={handleBadgeResizeMove}
                              onPointerUp={handleBadgeResizeEnd}
                              onPointerCancel={handleBadgeResizeEnd}
                              className="absolute -bottom-2.5 -right-2.5 w-6 h-6 rounded-full bg-[#0F766E] hover:bg-[#115E59] text-white border-2 border-white flex items-center justify-center shadow-md cursor-nwse-resize touch-none"
                            >
                              <svg
                                viewBox="0 0 12 12"
                                className="w-3 h-3 pointer-events-none"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinecap="round"
                              >
                                <path d="M9.5 3.5L3.5 9.5" />
                                <path d="M9.5 7L7 9.5" />
                              </svg>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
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
                {hasStrokes || textBadges.some((b) => b.text.trim() !== '') || rotationDeg !== 0
                  ? `Seluruh lembar${rotationDeg !== 0 ? ` (diputar ${rotationDeg}°)` : ''}, coretan, dan badge teks pada kanvas akan otomatis digabung menjadi 1 gambar Foto Koreksi Guru.`
                  : 'Anda dapat langsung memberi nilai & catatan, memutar foto, mencoret kanvas, atau menambahkan badge teks di sebelah kiri.'}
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
