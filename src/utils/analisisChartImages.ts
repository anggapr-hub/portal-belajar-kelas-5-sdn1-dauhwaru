import type { AnalisisItemStat } from './analisisEvaluasiExcel';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawTopRoundedBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  if (h <= 0 || w <= 0) return;
  const radius = Math.min(r, w / 2, h);
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
}

export function renderDayaSerapBarChartPng(params: {
  itemStats: AnalisisItemStat[];
  titleSubtitle?: string;
}): string {
  const { itemStats, titleSubtitle } = params;
  const W = 720;
  const H = 360;
  const dpr = 2;

  const canvas = document.createElement('canvas');
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.scale(dpr, dpr);

  // Outer card background + subtle border
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);
  drawRoundedRect(ctx, 1, 1, W - 2, H - 2, 10);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = '#CBD5E1';
  ctx.stroke();

  // Header strip
  ctx.fillStyle = '#1E3A5F';
  drawTopRoundedBar(ctx, 1, 1, W - 2, 42, 10);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 14px "Segoe UI", Arial, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('GRAFIK DAYA SERAP (%) PER BUTIR SOAL', 18, 22);

  if (titleSubtitle) {
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '500 11px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(titleSubtitle.slice(0, 48), W - 18, 22);
  }

  // Legend row
  const legendY = 58;
  ctx.textAlign = 'left';
  ctx.font = '600 11px "Segoe UI", Arial, sans-serif';

  // PG Legend
  ctx.fillStyle = '#1E3A5F';
  ctx.fillRect(18, legendY - 5, 12, 10);
  ctx.fillStyle = '#334155';
  ctx.fillText('Pilihan Ganda', 35, legendY);

  // IS/UR Legend
  ctx.fillStyle = '#1B6B73';
  ctx.fillRect(126, legendY - 5, 12, 10);
  ctx.fillStyle = '#334155';
  ctx.fillText('Isian / Uraian', 143, legendY);

  // Threshold Legend
  ctx.fillStyle = '#059669';
  ctx.fillText('--- Mudah (>=70%)', 475, legendY);
  ctx.fillStyle = '#DC2626';
  ctx.fillText('--- Sukar (<30%)', 595, legendY);

  if (itemStats.length === 0) {
    ctx.fillStyle = '#64748B';
    ctx.font = '600 13px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Belum ada data butir soal atau hasil evaluasi untuk digambarkan.', W / 2, H / 2 + 12);
    return canvas.toDataURL('image/png');
  }

  // Plot region
  const padLeft = 52;
  const padRight = 24;
  const padTop = 82;
  const padBottom = itemStats.length > 14 ? 62 : 48;
  const plotW = W - padLeft - padRight;
  const plotH = H - padTop - padBottom;

  // Horizontal grid & Y axis labels (0% .. 100%)
  const yTicks = [0, 20, 40, 60, 80, 100];
  ctx.font = '500 10px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';

  yTicks.forEach((pct) => {
    const y = padTop + plotH - (pct / 100) * plotH;
    ctx.beginPath();
    ctx.strokeStyle = pct === 0 ? '#64748B' : '#E2E8F0';
    ctx.lineWidth = pct === 0 ? 1.2 : 1;
    ctx.moveTo(padLeft, y);
    ctx.lineTo(padLeft + plotW, y);
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.fillText(`${pct}%`, padLeft - 8, y);
  });

  // Left Y-axis spine
  ctx.beginPath();
  ctx.strokeStyle = '#64748B';
  ctx.lineWidth = 1.2;
  ctx.moveTo(padLeft, padTop);
  ctx.lineTo(padLeft, padTop + plotH);
  ctx.stroke();

  // Dashed threshold lines (70% & 30%)
  const drawThreshold = (pct: number, color: string) => {
    const y = padTop + plotH - (pct / 100) * plotH;
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.2;
    ctx.moveTo(padLeft, y);
    ctx.lineTo(padLeft + plotW, y);
    ctx.stroke();
    ctx.restore();
  };
  drawThreshold(70, '#10B981');
  drawThreshold(30, '#EF4444');

  // Bars (cap smoothly up to 40 items if very long, though normal exams have 10-40)
  const items = itemStats.slice(0, 45);
  const slotW = plotW / items.length;
  const barW = Math.max(6, Math.min(34, slotW * 0.62));
  const rotateLabels = items.length > 14;

  items.forEach((item, idx) => {
    const pct = Math.max(0, Math.min(100, item.dayaSerapPct));
    const barH = (pct / 100) * plotH;
    const cx = padLeft + idx * slotW + slotW / 2;
    const bx = cx - barW / 2;
    const by = padTop + plotH - barH;

    const isNonPg = item.group === 'IS' || item.group === 'UR';
    const grad = ctx.createLinearGradient(0, by, 0, padTop + plotH);
    if (isNonPg) {
      grad.addColorStop(0, '#22858E');
      grad.addColorStop(1, '#1B6B73');
    } else {
      grad.addColorStop(0, '#2A4F80');
      grad.addColorStop(1, '#1E3A5F');
    }

    ctx.fillStyle = grad;
    drawTopRoundedBar(ctx, bx, by, barW, barH, 4);
    ctx.fill();

    // Value label above bar
    if (items.length <= 28) {
      ctx.fillStyle = '#0F172A';
      ctx.font = items.length > 18 ? '700 8.5px "Segoe UI", Arial, sans-serif' : '700 10px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`${Math.round(pct)}%`, cx, Math.max(padTop + 10, by - 3));
    }

    // X-axis label
    ctx.fillStyle = '#334155';
    ctx.font = items.length > 22 ? '600 8.5px "Segoe UI", Arial, sans-serif' : '600 10px "Segoe UI", Arial, sans-serif';
    if (rotateLabels) {
      ctx.save();
      ctx.translate(cx, padTop + plotH + 8);
      ctx.rotate(-Math.PI / 4);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(item.shortLabel, 0, 0);
      ctx.restore();
    } else {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(item.shortLabel, cx, padTop + plotH + 8);
    }
  });

  return canvas.toDataURL('image/png');
}

export function renderKetuntasanPieChartPng(params: {
  tuntasCount: number;
  belumTuntasCount: number;
  kktp: number;
  avgNilaiAkhir: number;
}): string {
  const { tuntasCount, belumTuntasCount, kktp, avgNilaiAkhir } = params;
  const W = 720;
  const H = 310;
  const dpr = 2;

  const canvas = document.createElement('canvas');
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.scale(dpr, dpr);

  // Outer card background + border
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);
  drawRoundedRect(ctx, 1, 1, W - 2, H - 2, 10);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = '#CBD5E1';
  ctx.stroke();

  // Header strip
  ctx.fillStyle = '#1E3A5F';
  drawTopRoundedBar(ctx, 1, 1, W - 2, 42, 10);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 14px "Segoe UI", Arial, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(`PROPORSI KETUNTASAN SISWA (KKTP ${kktp})`, 18, 22);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '500 11px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`Rata-rata Nilai: ${avgNilaiAkhir.toFixed(1)}`, W - 18, 22);

  const total = tuntasCount + belumTuntasCount;
  const tuntasPct = total > 0 ? Math.round((tuntasCount / total) * 1000) / 10 : 0;
  const belumPct = total > 0 ? Math.round((belumTuntasCount / total) * 1000) / 10 : 0;

  // Doughnut center & radii (left half)
  const cx = 185;
  const cy = 180;
  const outerR = 96;
  const innerR = 56;

  if (total === 0) {
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2, true);
    ctx.fillStyle = '#E2E8F0';
    ctx.fill();

    ctx.fillStyle = '#64748B';
    ctx.font = '700 14px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('0 Siswa', cx, cy);
  } else {
    const startAngle = -Math.PI / 2;
    const tuntasAngle = (tuntasCount / total) * Math.PI * 2;
    const belumAngle = (belumTuntasCount / total) * Math.PI * 2;

    const drawSlice = (a0: number, a1: number, color: string) => {
      if (a1 - a0 <= 0.0001) return;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, a0, a1);
      ctx.arc(cx, cy, innerR, a1, a0, true);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      if (tuntasCount > 0 && belumTuntasCount > 0) {
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#FFFFFF';
        ctx.stroke();
      }
    };

    // Blue for Tuntas, Red for Belum Tuntas
    drawSlice(startAngle, startAngle + tuntasAngle, '#1D4ED8');
    drawSlice(startAngle + tuntasAngle, startAngle + tuntasAngle + belumAngle, '#DC2626');

    // Center KPI text
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#1E3A5F';
    ctx.font = '800 24px "Segoe UI", Arial, sans-serif';
    ctx.fillText(`${Math.round(tuntasPct)}%`, cx, cy - 8);
    ctx.fillStyle = '#475569';
    ctx.font = '700 11px "Segoe UI", Arial, sans-serif';
    ctx.fillText('TUNTAS', cx, cy + 16);
  }

  // Right-side summary cards
  const cardX = 335;
  const cardW = 355;

  // Tuntas card (Blue)
  drawRoundedRect(ctx, cardX, 82, cardW, 74, 8);
  ctx.fillStyle = '#EFF6FF';
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = '#93C5FD';
  ctx.stroke();

  ctx.fillStyle = '#1D4ED8';
  drawRoundedRect(ctx, cardX + 14, 100, 14, 38, 4);
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#1E3A8A';
  ctx.font = '700 13px "Segoe UI", Arial, sans-serif';
  ctx.fillText(`Tuntas (Nilai >= ${kktp})`, cardX + 40, 96);

  ctx.fillStyle = '#1E40AF';
  ctx.font = '500 11px "Segoe UI", Arial, sans-serif';
  ctx.fillText('Tindak Lanjut: Pengayaan', cardX + 40, 118);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#1E3A8A';
  ctx.font = '800 20px "Segoe UI", Arial, sans-serif';
  ctx.fillText(`${tuntasCount} Siswa`, cardX + cardW - 16, 94);
  ctx.font = '700 12px "Segoe UI", Arial, sans-serif';
  ctx.fillText(`${tuntasPct.toFixed(1)}%`, cardX + cardW - 16, 122);

  // Belum Tuntas card (Red)
  drawRoundedRect(ctx, cardX, 170, cardW, 74, 8);
  ctx.fillStyle = '#FEF2F2';
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = '#FCA5A5';
  ctx.stroke();

  ctx.fillStyle = '#DC2626';
  drawRoundedRect(ctx, cardX + 14, 188, 14, 38, 4);
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#991B1B';
  ctx.font = '700 13px "Segoe UI", Arial, sans-serif';
  ctx.fillText(`Belum Tuntas (Nilai < ${kktp})`, cardX + 40, 184);

  ctx.fillStyle = '#B91C1C';
  ctx.font = '500 11px "Segoe UI", Arial, sans-serif';
  ctx.fillText('Tindak Lanjut: Remedial', cardX + 40, 206);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#991B1B';
  ctx.font = '800 20px "Segoe UI", Arial, sans-serif';
  ctx.fillText(`${belumTuntasCount} Siswa`, cardX + cardW - 16, 182);
  ctx.font = '700 12px "Segoe UI", Arial, sans-serif';
  ctx.fillText(`${belumPct.toFixed(1)}%`, cardX + cardW - 16, 210);

  // Bottom footnote strip
  ctx.textAlign = 'left';
  ctx.fillStyle = '#64748B';
  ctx.font = '600 11px "Segoe UI", Arial, sans-serif';
  ctx.fillText(`Total Peserta Terisi: ${total} Siswa`, cardX, 260);

  return canvas.toDataURL('image/png');
}
