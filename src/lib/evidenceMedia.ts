import mz01Url from '@/assets/images/mz_01_vault_b_cctv_1798033683801.jpg';
import mz05Url from '@/assets/images/mz_05_vault_strobe_1798033683982.jpg';
import mz07Url from '@/assets/images/mz_07_glass_reflection_1798033684337.jpg';
import mz12Url from '@/assets/images/mz_12_footprints_floor_1798033684467.jpg';
import mz14Url from '@/assets/images/mz_14_corridor_guard_1798033684894.jpg';
import mz20Url from '@/assets/images/mz_20_tamper_seal_1798033686954.jpg';
import type { FragmentView } from '@/shared/types';

/**
 * Client-only static ES import registry for bundled photorealistic forensic evidence images.
 * Keeping imports here ensures Node / server.ts / vitest never touch .jpg files.
 */
export const BUNDLED_EVIDENCE_IMAGES: Record<string, string> = {
  'mz-01': mz01Url,
  'mz-05': mz05Url,
  'mz-07': mz07Url,
  'mz-12': mz12Url,
  'mz-14': mz14Url,
  'mz-20': mz20Url,
};

const generatedCache = new Map<string, string>();
const loadedImageCache = new Map<string, HTMLImageElement>();

export function resolveEvidenceImageUrl(mediaKey?: string, explicitUrl?: string): string | null {
  if (explicitUrl) return explicitUrl;
  if (!mediaKey) return null;
  if (BUNDLED_EVIDENCE_IMAGES[mediaKey]) return BUNDLED_EVIDENCE_IMAGES[mediaKey];
  if (typeof document === 'undefined') return null;

  const cached = generatedCache.get(mediaKey);
  if (cached) return cached;

  const rendered = renderProceduralScene(mediaKey);
  if (rendered) {
    generatedCache.set(mediaKey, rendered);
    return rendered;
  }
  return null;
}

export function preloadEvidenceImage(url: string, onLoad?: (img: HTMLImageElement) => void): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  const existing = loadedImageCache.get(url);
  if (existing) {
    if (existing.complete && existing.naturalWidth > 0) onLoad?.(existing);
    return existing;
  }
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.referrerPolicy = 'no-referrer';
  img.onload = () => onLoad?.(img);
  img.src = url;
  loadedImageCache.set(url, img);
  return img;
}

function drawNoiseOverlay(ctx: CanvasRenderingContext2D, w: number, h: number, alpha = 0.045): void {
  ctx.fillStyle = `rgba(255,255,255,${alpha})`;
  for (let i = 0; i < 650; i++) {
    const x = (i * 79) % w;
    const y = (i * 193) % h;
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1);
}

/**
 * Generates coherent, scene-accurate forensic visuals for secondary MEMORY ZERO items
 * plus THE MISSING HOUR and ROOM 404 evidence records so nothing falls back to generic circles.
 */
function renderProceduralScene(mediaKey: string): string | null {
  const w = 960;
  const h = 540;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Background base
  ctx.fillStyle = '#070d16';
  ctx.fillRect(0, 0, w, h);

  if (mediaKey === 'mz-17') {
    // Corrupted Server Atrium thermal fault frame
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#16090c');
    g.addColorStop(1, '#090d16');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Server rack silhouettes
    for (let i = 0; i < 7; i++) {
      const rx = 80 + i * 116;
      ctx.fillStyle = '#111827';
      ctx.fillRect(rx, 80, 92, 380);
      ctx.strokeStyle = i === 3 ? '#f43f5e' : '#334155';
      ctx.lineWidth = 2;
      ctx.strokeRect(rx, 80, 92, 380);
      for (let ly = 104; ly < 430; ly += 22) {
        ctx.fillStyle = i === 3 ? 'rgba(244,63,94,0.85)' : 'rgba(56,189,248,0.22)';
        ctx.fillRect(rx + 12, ly, 68, 8);
      }
    }
    // Glitch tear bands
    ctx.fillStyle = 'rgba(244,63,94,0.38)';
    ctx.fillRect(0, 172, w, 28);
    ctx.fillStyle = 'rgba(34,211,238,0.22)';
    ctx.fillRect(40, 326, w - 120, 16);
    ctx.fillStyle = '#fda4af';
    ctx.font = 'bold 28px monospace';
    ctx.fillText('CAM-ATR-ERR // PACKET LOSS 48%', 44, 62);
    ctx.font = '20px monospace';
    ctx.fillText('TEMP READOUT: 82.4 C  [UNVERIFIED SPIKE]', 44, 496);
    drawNoiseOverlay(ctx, w, h, 0.08);
    return canvas.toDataURL('image/jpeg', 0.86);
  }

  if (mediaKey === 'mh-clock') {
    // Split forensic photo: Analog pendulum clock (01:27) vs Digital display (02:00)
    ctx.fillStyle = '#0c131d';
    ctx.fillRect(0, 0, w / 2, h);
    ctx.fillStyle = '#120d14';
    ctx.fillRect(w / 2, 0, w / 2, h);

    // Analog clock face
    const cx = w * 0.25;
    const cy = h * 0.48;
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(cx, cy, 140, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 10;
    ctx.stroke();

    // Ticks
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = i % 3 === 0 ? 5 : 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 112, cy + Math.sin(a) * 112);
      ctx.lineTo(cx + Math.cos(a) * 130, cy + Math.sin(a) * 130);
      ctx.stroke();
    }
    // Hour hand (01:27 -> ~43.5 deg)
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(-Math.PI / 2 + 0.76) * 76, cy + Math.sin(-Math.PI / 2 + 0.76) * 76);
    ctx.stroke();
    // Minute hand (27 -> ~162 deg)
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(-Math.PI / 2 + 2.83) * 108, cy + Math.sin(-Math.PI / 2 + 2.83) * 108);
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ANALOG WALL CLOCK — 01:27', cx, h - 56);

    // Digital LED clock
    ctx.fillStyle = '#05070c';
    ctx.fillRect(w * 0.56, h * 0.34, w * 0.38, 150);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 4;
    ctx.strokeRect(w * 0.56, h * 0.34, w * 0.38, 150);
    ctx.fillStyle = '#ef4444';
    ctx.font = 'bold 88px monospace';
    ctx.fillText('02:00', w * 0.75, h * 0.52);
    ctx.fillStyle = '#fca5a5';
    ctx.font = 'bold 20px monospace';
    ctx.fillText('NETWORK DIGITAL — JUMPED', w * 0.75, h - 56);

    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w / 2, h);
    ctx.stroke();
    drawNoiseOverlay(ctx, w, h, 0.04);
    return canvas.toDataURL('image/jpeg', 0.88);
  }

  if (mediaKey === 'mh-ribbon') {
    ctx.fillStyle = '#10151f';
    ctx.fillRect(0, 0, w, h);
    // Paper badge ribbon strip
    ctx.fillStyle = '#e5e0d4';
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-0.04);
    ctx.fillRect(-350, -135, 700, 270);
    ctx.strokeStyle = '#9ca3af';
    ctx.lineWidth = 2;
    ctx.strokeRect(-350, -135, 700, 270);
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 26px monospace';
    ctx.fillText('TIMING SYNC CHAMBER — BADGE RIBBON', -310, -76);
    ctx.font = '24px monospace';
    ctx.fillText('01:01:05  IN   E. VANCE    [L4-AUD]', -310, -14);
    ctx.fillText('01:01:12  IN   W. CHEN     [L4-SYS]', -310, 34);
    ctx.fillStyle = '#b91c1c';
    ctx.fillText('01:02:11  HOLD NTP_MASTER  [MANUAL]', -310, 86);
    ctx.restore();
    drawNoiseOverlay(ctx, w, h, 0.03);
    return canvas.toDataURL('image/jpeg', 0.88);
  }

  if (mediaKey === 'mh-whiteboard') {
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 24;
    ctx.strokeRect(12, 12, w - 24, h - 24);
    // Smudged marker ghosting
    ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
    ctx.fillRect(150, 120, 620, 260);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.font = 'italic bold 42px sans-serif';
    ctx.fillText('1. Kill NTP', 180, 195);
    ctx.fillText('2. Wedge doors', 180, 270);
    ctx.fillText('3. Swap 07', 180, 345);
    drawNoiseOverlay(ctx, w, h, 0.035);
    return canvas.toDataURL('image/jpeg', 0.86);
  }

  if (mediaKey === 'r4-floorplan') {
    // LiDAR blueprint scan showing hidden 24 sq m void behind Sector 4 Annex
    ctx.fillStyle = '#061423';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(56,189,248,0.16)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 36) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 36) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    // Outer slab
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 5;
    ctx.strokeRect(130, 100, 700, 340);
    // Interior scanned room
    ctx.fillStyle = 'rgba(14,165,233,0.14)';
    ctx.fillRect(136, 106, 480, 328);
    // Hidden void behind partition
    ctx.fillStyle = 'rgba(244,63,94,0.22)';
    ctx.fillRect(622, 106, 202, 328);
    ctx.strokeStyle = '#f43f5e';
    ctx.setLineDash([12, 8]);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(618, 100);
    ctx.lineTo(618, 440);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#e0f2fe';
    ctx.font = 'bold 24px monospace';
    ctx.fillText('SECTOR 4 ANNEX (SCANNED)', 170, 260);
    ctx.fillStyle = '#fda4af';
    ctx.fillText('4.8m VOID', 655, 250);
    ctx.font = '18px monospace';
    ctx.fillText('24 SQ M UNMAPPED', 636, 286);
    ctx.fillStyle = '#7dd3fc';
    ctx.fillText('LIDAR RANGEFINDER SCAN // ROOM 404 AUDIT', 130, 68);
    return canvas.toDataURL('image/jpeg', 0.88);
  }

  if (mediaKey === 'r4-blueprint') {
    ctx.fillStyle = '#0f2342';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(186,230,253,0.24)';
    ctx.lineWidth = 2;
    ctx.strokeRect(70, 60, w - 140, h - 120);
    ctx.strokeRect(180, 140, 600, 260);
    ctx.beginPath();
    ctx.moveTo(180, 140);
    ctx.lineTo(780, 400);
    ctx.moveTo(780, 140);
    ctx.lineTo(180, 400);
    ctx.stroke();
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-0.18);
    ctx.strokeStyle = '#f87171';
    ctx.lineWidth = 6;
    ctx.strokeRect(-220, -48, 440, 96);
    ctx.fillStyle = '#fca5a5';
    ctx.font = 'bold 42px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('DEMOLISHED 2021', 0, 15);
    ctx.restore();
    ctx.fillStyle = '#bae6fd';
    ctx.font = '20px monospace';
    ctx.fillText('DOC-404-ERR // NO MATCHING CITY PERMIT FOUND', 70, h - 26);
    return canvas.toDataURL('image/jpeg', 0.86);
  }

  if (mediaKey === 'r4-notepad') {
    ctx.fillStyle = '#141820';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f5e6a8';
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(0.03);
    ctx.fillRect(-260, -180, 520, 360);
    ctx.strokeStyle = 'rgba(59,130,246,0.35)';
    ctx.lineWidth = 2;
    for (let y = -130; y < 170; y += 44) {
      ctx.beginPath();
      ctx.moveTo(-240, y);
      ctx.lineTo(240, y);
      ctx.stroke();
    }
    ctx.fillStyle = '#1e293b';
    ctx.font = 'italic bold 30px sans-serif';
    ctx.fillText('1) Seed Hale in HR', -210, -86);
    ctx.fillText('2) Print badge', -210, -18);
    ctx.fillText('3) Put up Annex drywall', -210, 52);
    ctx.restore();
    return canvas.toDataURL('image/jpeg', 0.86);
  }

  return null;
}

/**
 * Generates an inline SVG data URI portrait tailored to each character dossier.
 */
export function buildCharacterPortraitUrl(name: string, accentColor: string): string {
  const initials = name
    .split(/\s+/)
    .filter((w) => !w.endsWith('.'))
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
  const safeAccent = /^#[0-9a-fA-F]{6}$/.test(accentColor) ? accentColor : '#22d3ee';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#0b1526"/>
        <stop offset="100%" stop-color="#050911"/>
      </linearGradient>
    </defs>
    <rect width="160" height="160" fill="url(#bg)"/>
    <circle cx="80" cy="60" r="28" fill="#1e293b" stroke="${safeAccent}" stroke-width="2"/>
    <path d="M28 148 C34 108, 126 108, 132 148 Z" fill="#162032" stroke="${safeAccent}" stroke-width="2"/>
    <line x1="0" y1="22" x2="160" y2="22" stroke="${safeAccent}" stroke-opacity="0.35" stroke-width="1"/>
    <line x1="0" y1="138" x2="160" y2="138" stroke="${safeAccent}" stroke-opacity="0.35" stroke-width="1"/>
    <text x="80" y="68" text-anchor="middle" fill="#f1f5f9" font-family="monospace" font-size="22" font-weight="bold">${initials}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function getFragmentMediaKindLabel(frag: FragmentView): string {
  const mt = frag.media?.mediaType;
  if (mt === 'cctv') return frag.media?.cameraId ? `CCTV · ${frag.media.cameraId}` : 'CCTV FOOTAGE';
  if (mt === 'image') return frag.media?.cameraId ? `PHOTO · ${frag.media.cameraId}` : 'PHOTO EVIDENCE';
  if (mt === 'audio') return 'AUDIO LOG';
  if (mt === 'sensor') return 'TELEMETRY';
  return 'DOCUMENT';
}
