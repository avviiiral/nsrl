import { CanvasTexture, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace, Texture } from 'three';

/**
 * Procedural textures for the highway scene. Everything is drawn on a canvas
 * at runtime, so the scene ships no image files except the original NSRL logo,
 * which is drawn as-is onto the container livery (never redrawn). The truck's
 * own surfaces live in truck-textures.ts.
 */

export function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

export function texture(c: HTMLCanvasElement, srgb = true): CanvasTexture {
  const t = new CanvasTexture(c);
  if (srgb) t.colorSpace = SRGBColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  return t;
}

/** Seeded PRNG so procedural surfaces look the same on every visit. */
export function rng(seed: number): () => number {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

export const ROAD = {
  /** Texture tile covers the carriageway width (m) by this length (m). */
  width: 11,
  tile: 40,
  laneEdge: 3.6,
};

/**
 * One 40 m tile of a two-lane Indian highway seen from above: worn asphalt
 * with repair patches, cracks and an oil line down each lane, tyre-polished
 * wheel tracks, faded white edge lines, a broken yellow centre line and
 * gravel shoulders. Returns the colour map and a matching roughness map,
 * in which the polished tracks are glossier, so lamps catch them.
 */
export function roadTextures(maxAnisotropy: number): { map: CanvasTexture; roughness: CanvasTexture } {
  const ppm = 48; // pixels per metre
  const [c, g] = canvas(ROAD.width * ppm, ROAD.tile * ppm);
  const [rc, r] = canvas(c.width, c.height);
  const W = c.width;
  const H = c.height;
  const x = (m: number) => W / 2 + m * ppm;
  const rand = rng(7);
  const grey = (v: number) => `rgb(${v},${v},${v})`;

  g.fillStyle = '#303335';
  g.fillRect(0, 0, W, H);
  r.fillStyle = grey(232); // roughness ≈ 0.91
  r.fillRect(0, 0, W, H);

  // Shoulders: lighter, coarser gravel beyond the edge lines, with a ragged seam.
  g.fillStyle = '#3a3a37';
  r.fillStyle = grey(250);
  for (let y = 0; y < H; y += 6) {
    const jl = (rand() - 0.5) * 6;
    const jr = (rand() - 0.5) * 6;
    g.fillRect(0, y, x(-ROAD.laneEdge - 0.2) + jl, 6);
    g.fillRect(x(ROAD.laneEdge + 0.2) + jr, y, W, 6);
    r.fillRect(0, y, x(-ROAD.laneEdge - 0.2) + jl, 6);
    r.fillRect(x(ROAD.laneEdge + 0.2) + jr, y, W, 6);
  }

  // Large-scale tonal drift, so no two stretches look alike.
  for (let i = 0; i < 40; i++) {
    const cx = rand() * W;
    const cy = rand() * H;
    const rad = (2 + rand() * 6) * ppm;
    const v = rand() < 0.5 ? '0,0,0' : '120,118,110';
    const grad = g.createRadialGradient(cx, cy, 0, cx, cy, rad);
    grad.addColorStop(0, `rgba(${v},${0.05 + rand() * 0.06})`);
    grad.addColorStop(1, `rgba(${v},0)`);
    g.fillStyle = grad;
    g.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
  }

  // Repair patches: rectangles of newer, darker asphalt with a sealed edge.
  for (let i = 0; i < 5; i++) {
    const pw = (1.2 + rand() * 2.4) * ppm;
    const ph = (1.5 + rand() * 4) * ppm;
    const px = x(-ROAD.laneEdge + 0.4) + rand() * (2 * ROAD.laneEdge - 0.8) * ppm - pw / 2;
    const py = rand() * (H - ph);
    g.fillStyle = 'rgba(16,18,19,0.22)';
    g.fillRect(px, py, pw, ph);
    g.strokeStyle = 'rgba(8,9,10,0.35)';
    g.lineWidth = 2;
    g.strokeRect(px, py, pw, ph);
    r.fillStyle = 'rgba(215,215,215,0.6)';
    r.fillRect(px, py, pw, ph);
  }

  // Aggregate speckle.
  for (let i = 0; i < 42000; i++) {
    const v = 30 + Math.floor(rand() * 42);
    g.fillStyle = `rgb(${v},${v},${v + 2})`;
    const s = rand() < 0.85 ? 1 : 2;
    g.fillRect(rand() * W, rand() * H, s, s);
  }

  // Tyre polish in each lane's wheel tracks: darker and markedly glossier.
  for (const lane of [-1.8, 1.8]) {
    for (const track of [-0.95, 0.95]) {
      const x0 = x(lane + track - 0.5);
      const grad = g.createLinearGradient(x0, 0, x0 + ppm, 0);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.5, 'rgba(0,0,0,0.26)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.fillRect(x0, 0, ppm, H);
      const rg = r.createLinearGradient(x0, 0, x0 + ppm, 0);
      rg.addColorStop(0, 'rgba(150,150,150,0)');
      rg.addColorStop(0.5, 'rgba(150,150,150,0.8)');
      rg.addColorStop(1, 'rgba(150,150,150,0)');
      r.fillStyle = rg;
      r.fillRect(x0, 0, ppm, H);
    }
    // Oil line down the middle of the lane: a faint stain of small drips.
    for (let y = 0; y < H; y += 3 + rand() * 18) {
      const w = (0.03 + rand() * 0.07) * ppm;
      g.fillStyle = `rgba(6,6,7,${0.12 + rand() * 0.2})`;
      g.beginPath();
      g.ellipse(x(lane + (rand() - 0.5) * 0.3), y, w, w * (0.6 + rand()), 0, 0, Math.PI * 2);
      g.fill();
    }
    const oil = r.createLinearGradient(x(lane - 0.3), 0, x(lane + 0.3), 0);
    oil.addColorStop(0, 'rgba(170,170,170,0)');
    oil.addColorStop(0.5, 'rgba(170,170,170,0.5)');
    oil.addColorStop(1, 'rgba(170,170,170,0)');
    r.fillStyle = oil;
    r.fillRect(x(lane - 0.3), 0, 0.6 * ppm, H);
  }

  // Cracks: meandering hairlines, mostly lengthwise near the edges.
  g.strokeStyle = 'rgba(8,8,9,0.75)';
  g.lineWidth = 1.5;
  for (let i = 0; i < 14; i++) {
    let cx = x((rand() < 0.5 ? -1 : 1) * (2.4 + rand() * 1.1));
    let cy = rand() * H;
    g.beginPath();
    g.moveTo(cx, cy);
    const steps = 10 + Math.floor(rand() * 30);
    for (let k = 0; k < steps; k++) {
      cx += (rand() - 0.5) * 14;
      cy += 6 + rand() * 14;
      g.lineTo(cx, cy);
      if (rand() < 0.08) g.moveTo(cx + (rand() - 0.5) * 10, cy);
    }
    g.stroke();
  }

  // Worn paint: coverage drifts slowly along the line, with the odd scuffed gap.
  const paint = (m0: number, wM: number, y0: number, y1: number, color: string) => {
    const phase = rand() * 10;
    let gap = 0;
    for (let y = y0; y < y1; y += 2) {
      if (gap > 0) {
        gap -= 2;
        continue;
      }
      if (rand() < 0.004) gap = (0.05 + rand() * 0.3) * ppm;
      const fade = 0.72 + 0.18 * Math.sin(y / 37 + phase) + 0.1 * Math.sin(y / 9.3 + phase * 2);
      g.globalAlpha = Math.min(1, fade);
      g.fillStyle = color;
      g.fillRect(x(m0), y, wM * ppm, 2);
      r.fillStyle = grey(195);
      r.fillRect(x(m0), y, wM * ppm, 2);
    }
    g.globalAlpha = 1;
  };
  paint(-ROAD.laneEdge - 0.15, 0.15, 0, H, '#d9d6cf');
  paint(ROAD.laneEdge, 0.15, 0, H, '#d9d6cf');
  // Broken centre line: 4 m dash, 6 m gap.
  for (let start = 2; start < ROAD.tile; start += 10) paint(-0.08, 0.16, start * ppm, (start + 4) * ppm, '#e8ad06');

  const map = texture(c);
  const roughness = texture(rc, false);
  for (const t of [map, roughness]) {
    t.wrapS = RepeatWrapping;
    t.wrapT = RepeatWrapping;
    t.anisotropy = maxAnisotropy;
  }
  return { map, roughness };
}

/** Soft radial falloff used for glows, light pools and the truck's contact shadow. */
export function radialTexture(inner: string, outer: string): CanvasTexture {
  const [c, g] = canvas(128, 128);
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, inner);
  grad.addColorStop(1, outer);
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return texture(c);
}

/** Night-time city glow on the horizon: a few hundred warm points on a dark band. */
export function horizonLightsTexture(): CanvasTexture {
  const [c, g] = canvas(2048, 64);
  const rand = rng(31);
  for (let i = 0; i < 420; i++) {
    const a = 0.25 + rand() * 0.75;
    g.fillStyle = rand() < 0.8 ? `rgba(255,196,128,${a})` : `rgba(220,235,255,${a})`;
    const s = rand() < 0.9 ? 2 : 3;
    g.fillRect(rand() * 2048, 30 + rand() * 30, s, s);
  }
  const t = texture(c);
  t.wrapS = RepeatWrapping;
  return t;
}

export function disposeTexture(t: Texture | null | undefined): void {
  t?.dispose();
}

/**
 * A spray of small leaves on a transparent ground, in greys so each crown can
 * tint it, densest in the middle with a ragged edge. Tree crowns are built
 * from crossed cards of it, which gives them a leafy outline at any distance.
 */
export function leafTexture(): CanvasTexture {
  const [c, g] = canvas(256, 256);
  const rand = rng(41);
  for (let i = 0; i < 1100; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.pow(rand(), 0.7) * 122;
    const len = 4 + rand() * 8;
    const v = 110 + Math.floor(rand() * 145);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.beginPath();
    g.ellipse(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, len, len * 0.36, rand() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  return texture(c);
}
