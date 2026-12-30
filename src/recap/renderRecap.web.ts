// Web: draws the recap card on a canvas (1080×1920, Instagram-story size) and turns it into a PNG.
// Month = "Polaroid scrapbook", Year = "Heart mosaic".
import { RecapInput, RecapPhoto } from './build';

export const recapSupported = true;
export type RecapResult = { url: string; blob: Blob };

const W = 1080, H = 1920;
const HAND = '"Bradley Hand","Noteworthy","Segoe Print","Chalkboard SE","Comic Sans MS",cursive';
const SERIF = '"Didot","Bodoni 72","Playfair Display",Georgia,"Times New Roman",serif';
const SCRIPT = '"Snell Roundhand","Apple Chancery","Brush Script MT","Segoe Script",cursive';
const SANS = '-apple-system,"Avenir Next","Helvetica Neue","Segoe UI",Roboto,Arial,sans-serif';

type Ctx = CanvasRenderingContext2D;

// ───────── small helpers ─────────
function rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
/** a*(1-t) + b*t */
function mix(a: string, b: string, t: number): string {
  const x = rgb(a), y = rgb(b);
  return `rgb(${[0, 1, 2].map((i) => Math.round(x[i] * (1 - t) + y[i] * t)).join(',')})`;
}
function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
function rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function heart(ctx: Ctx, cx: number, cy: number, size: number, fill: string) {
  ctx.beginPath();
  for (let i = 0; i <= 120; i++) {
    const t = (i / 120) * 2 * Math.PI;
    const x = 16 * Math.sin(t) ** 3;
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    const px = cx + (x * size) / 32, py = cy - (y * size) / 32;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}
/** Fills a w×h box with the image like CSS object-fit: cover (caller clips). fx/fy pick the focus point. */
function cover(ctx: Ctx, img: HTMLImageElement, x: number, y: number, w: number, h: number, zoom = 1, fx = 0.5, fy = 0.5) {
  const s = Math.max(w / img.width, h / img.height) * zoom;
  const dw = img.width * s, dh = img.height * s;
  ctx.drawImage(img, x - (dw - w) * fx, y - (dh - h) * fy, dw, dh);
}
/** Draws text centred at (x, y), shrinking the font until it fits maxW. */
function fitText(ctx: Ctx, text: string, x: number, y: number, maxW: number, family: string, size: number, color: string, opts: { weight?: string; min?: number; align?: CanvasTextAlign } = {}) {
  let px = size;
  const min = opts.min ?? size * 0.5;
  const weight = opts.weight ?? '';
  ctx.font = `${weight} ${px}px ${family}`.trim();
  while (ctx.measureText(text).width > maxW && px > min) { px -= 2; ctx.font = `${weight} ${px}px ${family}`.trim(); }
  let t = text;
  while (ctx.measureText(t).width > maxW && t.length > 1) t = t.slice(0, -1);
  if (t !== text) t = t.trimEnd() + '…';
  ctx.fillStyle = color;
  ctx.textAlign = opts.align ?? 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(t, x, y);
}
/** Letter-spaced text (canvas letterSpacing isn't available everywhere). */
function spaced(ctx: Ctx, text: string, cx: number, y: number, spacing: number, font: string, color: string) {
  ctx.font = font; ctx.fillStyle = color; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  const widths = [...text].map((c) => ctx.measureText(c).width + spacing);
  let x = cx - (widths.reduce((a, b) => a + b, 0) - spacing) / 2;
  [...text].forEach((c, i) => { ctx.fillText(c, x, y); x += widths[i]; });
}

async function loadImages(photos: RecapPhoto[]): Promise<Map<string, HTMLImageElement>> {
  const map = new Map<string, HTMLImageElement>();
  await Promise.all(
    photos.map(async (p) => {
      if (map.has(p.uri)) return;
      const img = new Image();
      img.src = p.uri;
      try { await img.decode(); map.set(p.uri, img); } catch { /* skip photos that can't be read */ }
    }),
  );
  return map;
}

// ───────── Month: polaroid scrapbook ─────────
// [centre x, centre y, polaroid width, tilt in degrees]
const LAYOUTS: Record<number, [number, number, number, number][]> = {
  1: [[540, 1000, 760, -2]],
  2: [[540, 700, 580, -4], [540, 1330, 580, 3]],
  3: [[270, 660, 420, -6], [810, 710, 420, 5], [540, 1350, 580, -2]],
  4: [[270, 660, 420, -6], [810, 700, 420, 5], [270, 1330, 420, 4], [810, 1360, 420, -4]],
  5: [[270, 640, 390, -6], [810, 670, 390, 5], [540, 1140, 450, -2], [270, 1630, 360, 5], [810, 1635, 360, -4]],
};

/** One polaroid per day first, then extra photos from the same days, up to 5. */
function pickPolaroids(photos: RecapPhoto[]): RecapPhoto[] {
  const first: RecapPhoto[] = [], rest: RecapPhoto[] = [], seen = new Set<string>();
  for (const p of photos) { if (seen.has(p.eventId)) rest.push(p); else { seen.add(p.eventId); first.push(p); } }
  const picked = [...first, ...rest].slice(0, 5);
  return picked.sort((a, b) => photos.indexOf(a) - photos.indexOf(b));
}

function polaroid(ctx: Ctx, img: HTMLImageElement, p: RecapPhoto, cx: number, cy: number, w: number, angle: number, dark: string, idx: number) {
  const h = w * 1.2, pad = w * 0.065, side = w - 2 * pad;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((angle * Math.PI) / 180);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.28)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 14;
  rr(ctx, -w / 2, -h / 2, w, h, 5); ctx.fillStyle = '#fff'; ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.beginPath(); ctx.rect(-w / 2 + pad, -h / 2 + pad, side, side); ctx.clip();
  cover(ctx, img, -w / 2 + pad, -h / 2 + pad, side, side, 1, 0.5, [0.5, 0.4, 0.6, 0.5, 0.45][idx % 5]);
  ctx.restore();
  const top = -h / 2 + pad + side;
  fitText(ctx, p.title, 0, top + w * 0.115, w - 2 * pad, HAND, w * 0.082, '#4A3A34', { min: w * 0.05 });
  fitText(ctx, p.by ? `${p.date}  ·  by ${p.by}` : p.date, 0, top + w * 0.205, w - 2 * pad, HAND, w * 0.056, dark, { min: w * 0.04 });
  ctx.translate(0, -h / 2 + 4); ctx.rotate((-4 * Math.PI) / 180);
  ctx.fillStyle = 'rgba(242,216,121,0.78)'; ctx.fillRect(-w * 0.14, -20, w * 0.28, 40);
  ctx.restore();
}

function drawMonth(ctx: Ctx, input: RecapInput, imgs: Map<string, HTMLImageElement>) {
  const accent = input.accent, dark = mix(accent, '#000000', 0.32);
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#F9EFE2'); bg.addColorStop(1, '#F0DFCB');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  const r = rng(5);
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = `rgba(138,106,74,${(0.03 + r() * 0.09).toFixed(3)})`;
    ctx.beginPath(); ctx.arc(r() * W, r() * H, 0.8 + r(), 0, 7); ctx.fill();
  }

  fitText(ctx, input.heading, W / 2, 215, 860, HAND, 138, dark, { min: 70 });
  heart(ctx, 150, 205, 56, accent); heart(ctx, 940, 165, 36, mix(accent, '#ffffff', 0.55));
  const bits = [input.names, `${input.stats.days} special day${input.stats.days === 1 ? '' : 's'}`, `${input.stats.photos} photo${input.stats.photos === 1 ? '' : 's'}`];
  if (input.stats.together !== undefined) bits.push(`${input.stats.together.toLocaleString()} days together`);
  fitText(ctx, bits.filter(Boolean).join('  ·  '), W / 2, 345, 940, SANS, 36, '#8A6A5A', { min: 22 });

  const picks = pickPolaroids(input.photos).filter((p) => imgs.has(p.uri));
  const layout = LAYOUTS[Math.max(1, Math.min(5, picks.length))];
  picks.forEach((p, i) => {
    const [cx, cy, w, a] = layout[i];
    polaroid(ctx, imgs.get(p.uri)!, p, cx, cy, w, a, dark, i);
  });

  if (picks.length >= 5) {
    ctx.font = `90px ${SANS}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🌹', 96, 1075); ctx.fillText('💌', 990, 1085);
  }
  if (picks.length < 5) fitText(ctx, 'made with Our Days 💕', W / 2, 1850, 800, HAND, 42, '#8A6A5A');
}

// ───────── Year: heart mosaic ─────────
function drawYear(ctx: Ctx, input: RecapInput, imgs: Map<string, HTMLImageElement>) {
  const accent = input.accent, dark = mix(accent, '#000000', 0.32), soft = mix(accent, '#000000', 0.15);
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, mix(accent, '#ffffff', 0.88)); bg.addColorStop(1, mix('#FFD3C2', accent, 0.15));
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

  fitText(ctx, input.heading, W / 2, 235, 900, SCRIPT, 190, dark, { min: 100 });
  spaced(ctx, 'OUR YEAR IN PHOTOS', W / 2, 394, 10, `500 32px ${SANS}`, soft);

  const usable = input.photos.filter((p) => imgs.has(p.uri));
  const order = usable.map((_, i) => i);
  const r = rng(21);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }

  const cx = 540, cy = 905, k = 400, cell = 46;
  let t = 0;
  for (let n = -12; n <= 12; n++) {
    for (let m = -12; m <= 12; m++) {
      const px = cx + m * cell, py = cy + n * cell;
      const x = (px - cx) / k, y = -(py - cy) / k + 0.12;
      if ((x * x + y * y - 1) ** 3 - x * x * y ** 3 > 0) continue;
      const p = usable[order[t++ % order.length]];
      ctx.save();
      rr(ctx, px - cell / 2 + 2, py - cell / 2 + 2, cell - 4, cell - 4, 7); ctx.clip();
      cover(ctx, imgs.get(p.uri)!, px - cell / 2 + 2, py - cell / 2 + 2, cell - 4, cell - 4, 1.4 + r() * 2.4, 0.15 + r() * 0.7, 0.15 + r() * 0.7);
      ctx.fillStyle = `rgba(255,255,255,${(r() * 0.12).toFixed(3)})`; ctx.fillRect(px - cell / 2, py - cell / 2, cell, cell);
      ctx.restore();
    }
  }

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 10;
  rr(ctx, 250, 775, 580, 290, 40); ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.fill();
  ctx.restore();
  fitText(ctx, input.periodLabel, 540, 872, 520, SERIF, 150, dark, { min: 80 });
  fitText(ctx, input.names || 'in love  💕', 540, 995, 520, SCRIPT, 78, soft, { min: 36 });

  const pills: [string, string][] = [
    [input.stats.photos.toLocaleString(), 'photos'],
    [String(input.stats.days), 'special days'],
    input.stats.together !== undefined
      ? [input.stats.together.toLocaleString(), 'days together']
      : [String(input.stats.monthsWithPhotos), 'months with photos'],
  ];
  pills.forEach(([num, label], i) => {
    const x = 70 + i * 320;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.15)'; ctx.shadowBlur = 20; ctx.shadowOffsetY = 8;
    rr(ctx, x, 1480, 300, 190, 34); ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fill();
    ctx.restore();
    fitText(ctx, num, x + 150, 1556, 260, SERIF, 86, accent, { min: 40 });
    spaced(ctx, label.toUpperCase(), x + 150, 1634, 2, `500 21px ${SANS}`, soft);
  });
  fitText(ctx, 'made with Our Days 💕', W / 2, 1795, 800, SCRIPT, 46, soft);
}

// ───────── public API ─────────
export async function renderRecap(input: RecapInput): Promise<RecapResult | null> {
  const imgs = await loadImages(input.photos);
  if (imgs.size === 0) return null;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  if (input.kind === 'month') drawMonth(ctx, input, imgs); else drawYear(ctx, input, imgs);
  const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, 'image/png'));
  if (!blob) return null;
  return { blob, url: URL.createObjectURL(blob) };
}

export function downloadRecap(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** Opens the phone's share sheet ("Save Image" puts it in Photos); falls back to a download. */
export async function shareRecap(blob: Blob, name: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([blob], name, { type: 'image/png' });
  const nav: any = navigator;
  if (nav.canShare && nav.canShare({ files: [file] })) {
    try { await nav.share({ files: [file], title: 'Our Days' }); return 'shared'; }
    catch (e: any) { if (e?.name === 'AbortError') return 'cancelled'; }
  }
  downloadRecap(blob, name);
  return 'downloaded';
}
