import { CanvasTexture, RepeatWrapping } from 'three';
import { canvas, rng, texture } from './textures';

/**
 * Canvas textures for the truck, modelled on the NSRL Eicher in the company's
 * own photograph (public/images/nsrl-truck-loading-dock-*.webp): a white body
 * lettered "GOODS CARRIER", a yellow commercial plate, a painted bumper insert,
 * and the reflective tape and under-run bars Indian rules require. The NSRL
 * logo is always the original image, drawn as-is and never redrawn.
 */

const FONT = "'Archivo Variable', 'Archivo', system-ui, sans-serif";
/** Radians a 0.49 m wheel turns at ~16 m/s while a 1/120 s shutter is open: tread and wheel holes are drawn smeared by it. */
const SHUTTER_TURN = 0.26;
const BRAND_RED = '#de2a1b';
const BODY_WHITE = '#efeee8';

/** Road dust and rain streaks: heavier low down, faint toward the roof. */
function weather(g: CanvasRenderingContext2D, W: number, H: number, seed: number, streaks = true): void {
  const rand = rng(seed);
  if (streaks) {
    for (let i = 0; i < W / 18; i++) {
      const x = rand() * W;
      const len = H * (0.08 + rand() * 0.35);
      const w = 2 + rand() * 7;
      const grad = g.createLinearGradient(0, 0, 0, len);
      grad.addColorStop(0, `rgba(78,70,62,${0.05 + rand() * 0.06})`);
      grad.addColorStop(1, 'rgba(78,70,62,0)');
      g.fillStyle = grad;
      g.fillRect(x, 0, w, len);
    }
  }
  const dust = g.createLinearGradient(0, H * 0.45, 0, H);
  dust.addColorStop(0, 'rgba(132,108,82,0)');
  dust.addColorStop(1, 'rgba(132,108,82,0.26)');
  g.fillStyle = dust;
  g.fillRect(0, H * 0.45, W, H * 0.55);
  for (let i = 0; i < (W * H) / 260; i++) {
    const y = H * Math.sqrt(rand());
    g.fillStyle = `rgba(96,80,64,${0.03 + rand() * 0.05})`;
    g.fillRect(rand() * W, y, 1 + rand() * 2, 1 + rand() * 2);
  }
}

function drawLogo(g: CanvasRenderingContext2D, logo: HTMLImageElement | null, cx: number, top: number, width: number): number {
  if (!logo) return 0;
  const h = (logo.naturalHeight / logo.naturalWidth) * width;
  g.drawImage(logo, cx - width / 2, top, width, h);
  return h;
}

/** Rows of rivets along a panel joint. */
function rivets(g: CanvasRenderingContext2D, x0: number, x1: number, y: number, step: number): void {
  for (let x = x0; x <= x1; x += step) {
    g.fillStyle = 'rgba(0,0,0,0.22)';
    g.beginPath();
    g.arc(x + 0.6, y + 0.8, 2.6, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.beginPath();
    g.arc(x - 0.4, y - 0.4, 1.4, 0, Math.PI * 2);
    g.fill();
  }
}

/**
 * Body side, 6.32 m × 2.8 m. Painted steel panels on vertical posts, a red
 * base band carrying the logo's stripes, the original logo and the company name.
 * `logoAtEnd` puts the logo toward the cab on either side of the truck.
 */
export function boxSideTexture(logo: HTMLImageElement | null, logoAtEnd: 'left' | 'right', maxAnisotropy: number): CanvasTexture {
  const [c, g] = canvas(2048, 908);
  const W = c.width;
  const H = c.height;
  const ppm = W / 6.32;

  g.fillStyle = BODY_WHITE;
  g.fillRect(0, 0, W, H);

  // Panel joints over the body posts, every ~0.79 m, each with a rivet line.
  const posts = 8;
  for (let i = 1; i < posts; i++) {
    const x = (i * W) / posts;
    const shade = g.createLinearGradient(x - 14, 0, x + 14, 0);
    shade.addColorStop(0, 'rgba(0,0,0,0)');
    shade.addColorStop(0.42, 'rgba(0,0,0,0.09)');
    shade.addColorStop(0.5, 'rgba(0,0,0,0.2)');
    shade.addColorStop(0.58, 'rgba(255,255,255,0.55)');
    shade.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = shade;
    g.fillRect(x - 14, 0, 28, H);
    for (let y = 40; y < H - 40; y += 34) rivets(g, x - 8, x - 8, y, 1);
  }
  // Faint oil-canning on each sheet.
  const rand = rng(17);
  for (let i = 0; i < posts; i++) {
    const x = (i + 0.5) * (W / posts);
    const wave = g.createLinearGradient(x - 90, 0, x + 90, 0);
    wave.addColorStop(0, 'rgba(255,255,255,0)');
    wave.addColorStop(0.5, `rgba(0,0,0,${0.02 + rand() * 0.025})`);
    wave.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = wave;
    g.fillRect(x - 90, 0, 180, H);
  }
  rivets(g, 12, W, 20, 30);

  weather(g, W, H, 5);

  // Red band with the logo's horizontal stripes.
  const bandTop = H - 0.5 * ppm;
  const bandH = 0.42 * ppm;
  g.fillStyle = BRAND_RED;
  g.fillRect(0, bandTop, W, bandH);
  g.fillStyle = BODY_WHITE;
  for (let i = 0; i < 4; i++) g.fillRect(0, bandTop + bandH * 0.17 + i * bandH * 0.2, W, bandH * 0.07);
  rivets(g, 12, W, bandTop - 14, 30);
  // The band picks up road dust too.
  const low = g.createLinearGradient(0, bandTop, 0, H);
  low.addColorStop(0, 'rgba(120,98,74,0.05)');
  low.addColorStop(1, 'rgba(120,98,74,0.3)');
  g.fillStyle = low;
  g.fillRect(0, bandTop, W, H - bandTop);

  const toCab = logoAtEnd === 'right';
  const logoW = 1.55 * ppm;
  const logoX = toCab ? W - logoW / 2 - 0.42 * ppm : logoW / 2 + 0.42 * ppm;
  drawLogo(g, logo, logoX, 0.42 * ppm, logoW);

  g.fillStyle = '#15191b';
  g.textBaseline = 'alphabetic';
  g.textAlign = toCab ? 'right' : 'left';
  const textX = toCab ? logoX - logoW / 2 - 0.3 * ppm : logoX + logoW / 2 + 0.3 * ppm;
  g.font = `780 ${Math.round(0.4 * ppm)}px ${FONT}`;
  g.fillText('NORTH SOUTH', textX, 0.86 * ppm);
  g.fillText('ROADLINES', textX, 1.3 * ppm);
  g.font = `600 ${Math.round(0.17 * ppm)}px ${FONT}`;
  g.fillStyle = '#b81f14';
  g.fillText('nsrl.in', textX, 1.62 * ppm);

  const t = texture(c);
  t.anisotropy = maxAnisotropy;
  return t;
}

/**
 * Front of the body, the part that stands above the cab: the logo, "NSRL. IN"
 * in the corner and "GOODS ● CARRIER" between two flourishes, laid out as on
 * the company's own truck. 2.45 m × 2.8 m; only the top third is seen.
 */
export function boxFrontTexture(logo: HTMLImageElement | null, maxAnisotropy: number): CanvasTexture {
  const [c, g] = canvas(1024, 1170);
  const W = c.width;
  const ppm = W / 2.45;
  g.fillStyle = BODY_WHITE;
  g.fillRect(0, 0, W, c.height);
  weather(g, W, c.height, 9);
  rivets(g, 12, W, 18, 30);

  // Only the top ~0.7 m clears the cab roof seen from the road, so everything sits in that band.
  const logoW = 0.62 * ppm;
  const logoH = drawLogo(g, logo, W / 2, 0.05 * ppm, logoW);

  g.fillStyle = '#121416';
  g.textBaseline = 'alphabetic';
  g.textAlign = 'right';
  g.font = `700 ${Math.round(0.075 * ppm)}px ${FONT}`;
  g.fillText('NSRL. IN', W - 0.26 * ppm, 0.19 * ppm);

  const y = 0.05 * ppm + Math.max(logoH, 0.36 * ppm) + 0.12 * ppm;
  const gap = 0.08 * ppm;
  g.font = `700 ${Math.round(0.105 * ppm)}px ${FONT}`;
  g.textAlign = 'right';
  g.fillText('GOODS', W / 2 - gap, y);
  g.textAlign = 'left';
  g.fillText('CARRIER', W / 2 + gap, y);
  g.fillStyle = BRAND_RED;
  g.beginPath();
  g.arc(W / 2, y - 0.04 * ppm, 0.035 * ppm, 0, Math.PI * 2);
  g.fill();
  // Flourishes either side, as painted on the real truck, clear of the longer word.
  const reach = gap + Math.max(g.measureText('GOODS').width, g.measureText('CARRIER').width) + 0.05 * ppm;
  g.strokeStyle = '#121416';
  g.lineWidth = 4;
  g.lineCap = 'round';
  for (const s of [-1, 1]) {
    const x0 = W / 2 + s * reach;
    const x1 = W / 2 + s * (reach + 0.26 * ppm);
    g.beginPath();
    g.moveTo(x0, y - 0.04 * ppm);
    g.bezierCurveTo(x0 + s * 0.07 * ppm, y - 0.1 * ppm, x0 + s * 0.14 * ppm, y + 0.02 * ppm, x1, y - 0.055 * ppm);
    g.stroke();
    g.beginPath();
    g.arc(x1 + s * 0.018 * ppm, y - 0.06 * ppm, 0.016 * ppm, 0, Math.PI * 2);
    g.stroke();
  }

  const t = texture(c);
  t.anisotropy = maxAnisotropy;
  return t;
}

/**
 * Rear doors, 2.45 m × 2.8 m: two leaves, the logo, red retro-reflective tape
 * on the outline, and the "HORN OK PLEASE" that Indian trucks carry on the back.
 */
export function boxRearTexture(logo: HTMLImageElement | null, maxAnisotropy: number): CanvasTexture {
  const [c, g] = canvas(1024, 1170);
  const W = c.width;
  const H = c.height;
  const ppm = W / 2.45;
  g.fillStyle = '#e9e8e2';
  g.fillRect(0, 0, W, H);

  // Door leaves: an inset line just inside the frame and the centre split.
  g.strokeStyle = 'rgba(0,0,0,0.22)';
  g.lineWidth = 3;
  g.strokeRect(0.07 * ppm, 0.07 * ppm, W - 0.14 * ppm, H - 0.14 * ppm);
  g.fillStyle = '#6f6e69';
  g.fillRect(W / 2 - 3, 0, 6, H);
  g.fillStyle = 'rgba(255,255,255,0.6)';
  g.fillRect(W / 2 + 3, 0, 2, H);

  weather(g, W, H, 13);
  drawLogo(g, logo, W / 2, 0.22 * ppm, 0.82 * ppm);

  // HORN OK PLEASE, with OK in a painted roundel straddling the door split.
  const y = 1.36 * ppm;
  g.textBaseline = 'middle';
  g.font = `800 ${Math.round(0.2 * ppm)}px ${FONT}`;
  g.fillStyle = '#16191b';
  g.textAlign = 'right';
  g.fillText('HORN', W / 2 - 0.22 * ppm, y);
  g.textAlign = 'left';
  g.fillText('PLEASE', W / 2 + 0.22 * ppm, y);
  g.fillStyle = '#f2b705';
  g.beginPath();
  g.arc(W / 2, y, 0.17 * ppm, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = BRAND_RED;
  g.lineWidth = 7;
  g.stroke();
  g.fillStyle = BRAND_RED;
  g.textAlign = 'center';
  g.font = `800 ${Math.round(0.15 * ppm)}px ${FONT}`;
  g.fillText('OK', W / 2, y + 2);
  g.fillStyle = '#16191b';
  g.font = `650 ${Math.round(0.075 * ppm)}px ${FONT}`;
  g.fillText('USE DIPPER AT NIGHT', W / 2, y + 0.29 * ppm);

  // Red retro-reflective tape: segmented along the bottom and up both sides.
  g.fillStyle = '#c8170f';
  const seg = 0.3 * ppm;
  const gap = 0.1 * ppm;
  for (let x = 0.04 * ppm; x < W - seg; x += seg + gap) g.fillRect(x, H - 0.11 * ppm, seg, 0.05 * ppm);
  for (const x of [0.03 * ppm, W - 0.08 * ppm]) {
    for (let yy = H - 0.5 * ppm; yy > 0.3 * ppm; yy -= seg + gap) g.fillRect(x, yy - seg, 0.05 * ppm, seg);
  }

  const t = texture(c);
  t.anisotropy = maxAnisotropy;
  return t;
}

/** Rear under-run bar: red and white diagonal hazard stripes. */
export function hazardStripeTexture(): CanvasTexture {
  const [c, g] = canvas(512, 32);
  g.fillStyle = '#f1efe9';
  g.fillRect(0, 0, 512, 32);
  g.fillStyle = '#d41e12';
  for (let x = -32; x < 512; x += 48) {
    g.beginPath();
    g.moveTo(x, 32);
    g.lineTo(x + 24, 32);
    g.lineTo(x + 56, 0);
    g.lineTo(x + 32, 0);
    g.closePath();
    g.fill();
  }
  return texture(c);
}

/**
 * Tyre: a lathe whose v runs bead → tread → bead. Block tread across the
 * crown, plain sidewalls with a moulded ring. Also used as the bump map.
 */
export function tyreTexture(): CanvasTexture {
  const [c, g] = canvas(1024, 128);
  const W = c.width;
  const H = c.height;
  g.fillStyle = '#1c1c1d';
  g.fillRect(0, 0, W, H);
  // Sidewall rings.
  g.fillStyle = '#242425';
  g.fillRect(0, 10, W, 4);
  g.fillRect(0, H - 14, W, 4);
  // Crown: v 0.36–0.64 of the profile.
  const top = Math.round(H * 0.36);
  const bot = Math.round(H * 0.64);
  g.fillStyle = '#2b2b2c';
  g.fillRect(0, top, W, bot - top);
  const lugs = 56;
  const lw = W / lugs;
  const [lc, lg] = canvas(W, H);
  lg.fillStyle = '#0c0c0d';
  for (let i = 0; i < lugs; i++) {
    const x = i * lw;
    // Transverse grooves, offset either side of a zig-zag centre rib.
    lg.fillRect(x, top, lw * 0.28, (bot - top) * 0.42);
    lg.fillRect(x + lw * 0.5, bot - (bot - top) * 0.42, lw * 0.28, (bot - top) * 0.42);
  }
  // Laid down smeared round the tyre (and across the wrap), as the moving wheel is on camera.
  const smear = (SHUTTER_TURN / (Math.PI * 2)) * W;
  g.globalAlpha = 0.16;
  for (let k = 0; k < 8; k++) for (const wrap of [0, -W]) g.drawImage(lc, wrap + (k / 7) * smear, 0);
  g.globalAlpha = 1;
  g.fillStyle = '#0c0c0d';
  // Circumferential groove.
  g.fillRect(0, (top + bot) / 2 - 2, W, 4);
  const t = texture(c, false);
  t.wrapS = RepeatWrapping;
  return t;
}

/** Steel disc wheel: painted face, eight hand holes, stud circle, hub bore. */
export function rimTexture(): CanvasTexture {
  const [c, g] = canvas(256, 256);
  const C = 128;
  const face = g.createRadialGradient(C, C, 10, C, C, 128);
  face.addColorStop(0, '#d9dbdb');
  face.addColorStop(0.55, '#b7babb');
  face.addColorStop(0.8, '#9da1a2');
  face.addColorStop(0.92, '#cfd2d3');
  face.addColorStop(1, '#6e7273');
  g.fillStyle = face;
  g.fillRect(0, 0, 256, 256);
  // Hand holes, smeared along the turn as the moving wheel is on camera.
  g.fillStyle = '#121314';
  g.globalAlpha = 0.28;
  for (let i = 0; i < 8; i++) {
    for (let k = 0; k < 7; k++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8 + (k / 6 - 0.5) * SHUTTER_TURN;
      g.beginPath();
      g.ellipse(C + Math.cos(a) * 80, C + Math.sin(a) * 80, 13, 19, a, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.globalAlpha = 1;
  // Raised centre ring and bore.
  g.strokeStyle = 'rgba(0,0,0,0.35)';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(C, C, 56, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#3a3d3f';
  g.beginPath();
  g.arc(C, C, 30, 0, Math.PI * 2);
  g.fill();
  // Rust bloom at the rim edge, as on any working truck.
  const rand = rng(23);
  for (let i = 0; i < 160; i++) {
    const a = rand() * Math.PI * 2;
    const r = 104 + rand() * 20;
    g.fillStyle = `rgba(110,70,40,${0.08 + rand() * 0.12})`;
    g.fillRect(C + Math.cos(a) * r, C + Math.sin(a) * r, 2 + rand() * 3, 2 + rand() * 3);
  }
  return texture(c);
}

/**
 * Windscreen: what shows through tinted glass at dusk. A dark cab, the dash
 * line and, on the right-hand side (India drives on the left), the wheel.
 */
export function windscreenTexture(): CanvasTexture {
  const [c, g] = canvas(512, 256);
  const W = c.width;
  const H = c.height;
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#07090b');
  bg.addColorStop(0.22, '#0f1215');
  bg.addColorStop(1, '#0a0b0d');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // Shade band along the top.
  g.fillStyle = 'rgba(30,60,80,0.35)';
  g.fillRect(0, 0, W, H * 0.14);
  // Seats' headrests, faintly.
  g.fillStyle = '#16191c';
  for (const x of [W * 0.27, W * 0.72]) {
    g.beginPath();
    g.ellipse(x, H * 0.48, 46, 34, 0, 0, Math.PI * 2);
    g.fill();
  }
  // Dashboard.
  g.fillStyle = '#1b1d20';
  g.fillRect(0, H * 0.8, W, H * 0.2);
  // Steering wheel on the driver's (right-hand) side: the left of this canvas as seen from the front.
  g.strokeStyle = '#25282c';
  g.lineWidth = 14;
  g.beginPath();
  g.ellipse(W * 0.27, H * 0.86, 78, 30, 0, Math.PI, Math.PI * 2);
  g.stroke();
  const t = texture(c);
  return t;
}

/**
 * Yellow commercial plate, with only the Indore RTO series (MP 09) of the
 * company's own trucks: no registration number is invented.
 */
export function plateTexture(): CanvasTexture {
  const [c, g] = canvas(512, 128);
  g.fillStyle = '#f4c20d';
  g.fillRect(0, 0, 512, 128);
  g.strokeStyle = '#111';
  g.lineWidth = 8;
  g.strokeRect(6, 6, 500, 116);
  g.fillStyle = '#111';
  g.font = `800 78px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('MP 09', 256, 68);
  return texture(c);
}

/** White bumper insert painted with red paisley, as on the company's truck. */
export function bumperArtTexture(): CanvasTexture {
  const [c, g] = canvas(1024, 192);
  const W = c.width;
  const H = c.height;
  g.fillStyle = '#ecebe5';
  g.fillRect(0, 0, W, H);
  // Boteh (paisley): a round body whose tip curls over, an inner outline, a ring of dots.
  const boteh = (g2: CanvasRenderingContext2D) => {
    g2.beginPath();
    g2.moveTo(0, 46);
    g2.bezierCurveTo(-44, 46, -56, 6, -40, -18);
    g2.bezierCurveTo(-26, -40, 8, -52, 30, -46);
    g2.bezierCurveTo(48, -40, 52, -22, 40, -16);
    g2.bezierCurveTo(30, -12, 22, -26, 30, -30);
    g2.bezierCurveTo(46, -14, 50, 20, 30, 36);
    g2.bezierCurveTo(22, 42, 12, 46, 0, 46);
    g2.closePath();
  };
  const paisley = (cx: number, cy: number, sc: number, dir: number) => {
    g.save();
    g.translate(cx, cy);
    g.scale(dir * sc, sc);
    g.fillStyle = '#c81e14';
    boteh(g);
    g.fill();
    g.save();
    g.scale(0.62, 0.62);
    g.translate(-4, 6);
    g.strokeStyle = '#ecebe5';
    g.lineWidth = 6;
    boteh(g);
    g.stroke();
    g.restore();
    g.fillStyle = '#ecebe5';
    g.beginPath();
    g.arc(-6, 12, 7, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#c81e14';
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * 0.35 + (i / 8) * Math.PI * 1.15;
      g.beginPath();
      g.arc(Math.cos(a) * 66 - 4, Math.sin(a) * 60 + 4, 4.5, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  };
  paisley(W * 0.17, H * 0.5, 1.05, 1);
  paisley(W * 0.83, H * 0.5, 1.05, -1);
  g.strokeStyle = 'rgba(0,0,0,0.25)';
  g.lineWidth = 4;
  g.strokeRect(2, 2, W - 4, H - 4);
  weather(g, W, H, 29, false);
  return texture(c);
}

/**
 * Cab side detail, as a transparent decal over the paint: door shut lines and
 * the handle recess. Covers the cab side from its back (left) to its front (right).
 */
export function cabSideTexture(cab: { back: number; front: number; floor: number; roof: number }): CanvasTexture {
  const [c, g] = canvas(512, 512);
  const W = c.width;
  const H = c.height;
  const len = cab.front - cab.back;
  const hgt = cab.roof - cab.floor;
  const px = (s: number) => ((s - cab.back) / len) * W; // s: distance forward
  const py = (y: number) => ((cab.roof - y) / hgt) * H;
  g.clearRect(0, 0, W, H);

  // Door: rear edge vertical, front edge following the A-pillar rake.
  const rake = (y: number) => cab.front - 0.18 - Math.max(0, y - 2.02) * 0.3; // clear of the rounded corner
  g.strokeStyle = 'rgba(12,6,4,0.8)';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(px(cab.back + 0.27), py(cab.floor + 0.09));
  g.lineTo(px(rake(cab.floor + 0.09)), py(cab.floor + 0.09));
  g.lineTo(px(rake(2.02)), py(2.02));
  g.lineTo(px(rake(cab.roof - 0.1)), py(cab.roof - 0.1));
  g.lineTo(px(cab.back + 0.27), py(cab.roof - 0.1));
  g.closePath();
  g.stroke();
  // Highlight on the lower lip of each shut line.
  g.strokeStyle = 'rgba(255,190,170,0.18)';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(px(cab.back + 0.27) + 2, py(cab.floor + 0.09) + 3);
  g.lineTo(px(rake(cab.floor + 0.09)) - 2, py(cab.floor + 0.09) + 3);
  g.stroke();

  // Waist crease under the window: a soft shadow line over a highlight.
  const crease = py(1.93);
  const cg = g.createLinearGradient(0, crease - 10, 0, crease + 12);
  cg.addColorStop(0, 'rgba(0,0,0,0)');
  cg.addColorStop(0.45, 'rgba(0,0,0,0.28)');
  cg.addColorStop(0.6, 'rgba(255,200,180,0.16)');
  cg.addColorStop(1, 'rgba(255,200,180,0)');
  g.fillStyle = cg;
  g.fillRect(px(cab.back + 0.1), crease - 10, px(cab.front - 0.1) - px(cab.back + 0.1), 22);

  // Handle recess near the rear edge, at waist height.
  const hx = px(cab.back + 0.42);
  const hy = py(1.97);
  const grad = g.createLinearGradient(0, hy - 14, 0, hy + 14);
  grad.addColorStop(0, 'rgba(0,0,0,0.7)');
  grad.addColorStop(1, 'rgba(0,0,0,0.15)');
  g.fillStyle = grad;
  g.beginPath();
  g.roundRect(hx - 30, hy - 12, 60, 24, 10);
  g.fill();
  g.fillStyle = '#1a1b1c';
  g.beginPath();
  g.roundRect(hx - 24, hy - 6, 48, 10, 4);
  g.fill();

  return texture(c);
}

/**
 * Lamp glare as a lens records it: a near-white core, a short warm bloom and
 * a faint wide falloff. Additive, so it only brightens.
 */
export function glareTexture(): CanvasTexture {
  const [c, g] = canvas(256, 256);
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, 'rgba(255,252,240,1)');
  grad.addColorStop(0.08, 'rgba(255,246,222,0.95)');
  grad.addColorStop(0.2, 'rgba(255,226,180,0.45)');
  grad.addColorStop(0.45, 'rgba(255,205,150,0.12)');
  grad.addColorStop(1, 'rgba(255,200,140,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  return texture(c);
}

/**
 * Height map for the body sides, laid out like boxSideTexture: raised posts
 * under each panel joint with a rivet line, sheets that bow a little between
 * them (oil-canning), and a seam above the base band. Used as a bump map, so
 * the low sun and the sky pick out the relief instead of it being painted on.
 */
export function boxSideBumpTexture(): CanvasTexture {
  const [c, g] = canvas(1024, 454);
  const W = c.width;
  const H = c.height;
  const posts = 8;
  const pw = W / posts;
  for (let i = 0; i < posts; i++) {
    // Each sheet bows outward a little in the middle.
    const sheet = g.createLinearGradient(i * pw, 0, (i + 1) * pw, 0);
    sheet.addColorStop(0, 'rgb(112,112,112)');
    sheet.addColorStop(0.5, 'rgb(136,136,136)');
    sheet.addColorStop(1, 'rgb(112,112,112)');
    g.fillStyle = sheet;
    g.fillRect(i * pw, 0, pw, H);
  }
  for (let i = 1; i < posts; i++) {
    const x = i * pw;
    const post = g.createLinearGradient(x - 9, 0, x + 9, 0);
    post.addColorStop(0, 'rgb(112,112,112)');
    post.addColorStop(0.3, 'rgb(200,200,200)');
    post.addColorStop(0.7, 'rgb(200,200,200)');
    post.addColorStop(1, 'rgb(112,112,112)');
    g.fillStyle = post;
    g.fillRect(x - 9, 0, 18, H);
    g.fillStyle = 'rgb(240,240,240)';
    for (let y = 20; y < H - 20; y += 17) {
      g.beginPath();
      g.arc(x - 4, y, 1.6, 0, Math.PI * 2);
      g.fill();
    }
  }
  // Seam where the sheets lap over the base band (0.5 m up from the bottom).
  const seam = H - (0.5 / 2.8) * H;
  g.fillStyle = 'rgb(70,70,70)';
  g.fillRect(0, seam - 2, W, 3);
  g.fillStyle = 'rgb(180,180,180)';
  g.fillRect(0, seam + 1, W, 2);
  return texture(c, false);
}
