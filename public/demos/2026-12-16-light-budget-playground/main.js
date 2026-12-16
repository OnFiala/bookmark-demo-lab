"use strict";

// Toy 2D top-down lighting. Not a renderer.
// Baked: one lightmap blit. Direct: shadow rays, no bounce.
// Dynamic GI: the same rays plus stratified bounce samples.
// Sample directions come from a hash, so a still scene does not flicker.

const TAU = Math.PI * 2;
const WORLD_W = 960;
const WORLD_H = 600;
const ROOM = { x: 48, y: 44, w: 864, h: 512 };
const BUDGET = 1000 / 60;
const SCALE_MS = 50;
const BAKE_RAYS = 144;

const GI_W0 = 112;
const GI_W1 = 236;
const DIR_W0 = 150;
const DIR_W1 = 220;
const DIR_R0 = 128;
const DIR_R1 = 320;

const AMB_R = 0.075;
const AMB_G = 0.064;
const AMB_B = 0.052;
const BOUNCE = 2.85;
const WALL_R = 0.8;
const WALL_G = 0.76;
const WALL_B = 0.7;

const NX = [-1, 1, 0, 0];
const NY = [0, 0, -1, 1];

const LAMPS = [
  { x: 176, y: 148, range: 560, cr: 1, cg: 0.52, cb: 0.16, power: 1.55 },
  { x: 748, y: 128, range: 520, cr: 0.28, cg: 0.56, cb: 1, power: 1.38 },
  { x: 512, y: 458, range: 330, cr: 1, cg: 0.3, cb: 0.46, power: 1.22 },
];

const solids = [
  { kind: "column", x: 248, y: 228, w: 82, h: 82, ar: 0.86, ag: 0.78, ab: 0.64 },
  { kind: "table", x: 430, y: 248, w: 184, h: 104, ar: 0.66, ag: 0.42, ab: 0.22 },
  { kind: "shelf", x: 798, y: 236, w: 52, h: 176, ar: 0.74, ag: 0.24, ab: 0.2 },
  { kind: "sofa", x: 78, y: 400, w: 210, h: 58, ar: 0.3, ag: 0.66, ab: 0.48 },
  { kind: "crate", x: 300, y: 418, w: 66, h: 66, ar: 0.55, ag: 0.36, ab: 0.2 },
  { kind: "cabinet", x: 676, y: 398, w: 146, h: 92, ar: 0.36, ag: 0.5, ab: 0.7 },
];

const drawOrder = solids
  .map((_, i) => i)
  .sort((a, b) => solids[a].y - solids[b].y || solids[a].x - solids[b].x);

const COPY = {
  baked:
    "Web projects bake light because a finished lightmap is one blit per frame, easily inside 16.6 ms. You give up movement: drag a lamp and the shadows stay frozen until you bake again.",
  direct:
    "Direct light rebuilds shadows from the lamps every frame and does not bounce. You give up the color that should spill into shade, so anything a lamp cannot see falls off toward black.",
  gi:
    "Bounce samples splash wall and furniture color back onto the floor, which is why the room fills in. That extra work climbs past 16.6 ms as quality goes up — the reason browsers bake instead.",
};

const view = document.getElementById("view");
const ctx = view.getContext("2d");
const explainerEl = document.getElementById("explainer");
const qualityEl = document.getElementById("quality");
const qualityLabelEl = document.getElementById("quality-label");
const qualityValueEl = document.getElementById("quality-value");
const meterEl = document.getElementById("meter");
const msEl = document.getElementById("ms");
const fillEl = document.getElementById("fill");
const stateEl = document.getElementById("budget-state");
const detailEl = document.getElementById("detail");
const staleEl = document.getElementById("stale");
const lampCountEl = document.getElementById("lamp-count");
const lampMinus = document.getElementById("lamp-minus");
const lampPlus = document.getElementById("lamp-plus");
const bakeTimeEl = document.getElementById("bake-time");
const rebakeBtn = document.getElementById("rebake");
const modeButtons = Array.from(document.querySelectorAll(".modes button"));

const liveCanvas = document.createElement("canvas");
const bakedCanvas = document.createElement("canvas");
const mapPool = [null, null, null];
const bakedMaps = [null, null, null];
const bakedPos = [
  { x: 0, y: 0 },
  { x: 0, y: 0 },
  { x: 0, y: 0 },
];

const CACHE_W = 96;
const CACHE_H = 57;
const cacheR = new Float32Array(CACHE_W * CACHE_H);
const cacheG = new Float32Array(CACHE_W * CACHE_H);
const cacheB = new Float32Array(CACHE_W * CACHE_H);

const SLAB = { tmin: 0, tmax: 0, faceIn: 0, faceOut: 0, hit: false };
const pix = { r: 0, g: 0, b: 0 };
const surf = { r: 0, g: 0, b: 0 };
const hit = { ok: false, t: 0, x: 0, y: 0, nx: 0, ny: 0, ar: 0, ag: 0, ab: 0 };

let image = null;
let mode = "baked";
let lightCount = 2;
let shadeCount = 2;
let shadeRays = BAKE_RAYS;
let shadeLamps = LAMPS;
let shadeMaps = mapPool;
let drag = -1;
let bakeMs = null;
let bakedQ = 0;
let bakedCount = 0;
let bakedW = 0;
let bakedH = 0;
let bakedSamples = 0;
let bakedRays = BAKE_RAYS;
let baking = false;
let lastOver = false;
const hist = [];

function quality() {
  return Number(qualityEl.value) / 100;
}

function giSamples(q) {
  return 1 + Math.round(q * 7);
}

function bufferHeight(w) {
  return Math.max(12, Math.round((w * ROOM.h) / ROOM.w));
}

function hash01(x, y) {
  let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function enc(c) {
  if (c <= 0) return 0;
  const t = c / (1 + 0.55 * c);
  const s = Math.sqrt(t);
  const g = s * Math.sqrt(s);
  const v = g * 255 + 0.5;
  return v > 255 ? 255 : v | 0;
}

function raySlab(ox, oy, dx, dy, minX, minY, maxX, maxY) {
  let tmin = -1e20;
  let tmax = 1e20;
  let faceIn = 0;
  let faceOut = 1;
  SLAB.hit = false;

  if (dx < -1e-8 || dx > 1e-8) {
    let t1 = (minX - ox) / dx;
    let t2 = (maxX - ox) / dx;
    let f1 = 0;
    let f2 = 1;
    if (t1 > t2) {
      const ts = t1;
      t1 = t2;
      t2 = ts;
      const fs = f1;
      f1 = f2;
      f2 = fs;
    }
    if (t1 > tmin) {
      tmin = t1;
      faceIn = f1;
    }
    if (t2 < tmax) {
      tmax = t2;
      faceOut = f2;
    }
    if (tmin > tmax) return;
  } else if (ox <= minX || ox >= maxX) {
    return;
  }

  if (dy < -1e-8 || dy > 1e-8) {
    let t1 = (minY - oy) / dy;
    let t2 = (maxY - oy) / dy;
    let f1 = 2;
    let f2 = 3;
    if (t1 > t2) {
      const ts = t1;
      t1 = t2;
      t2 = ts;
      const fs = f1;
      f1 = f2;
      f2 = fs;
    }
    if (t1 > tmin) {
      tmin = t1;
      faceIn = f1;
    }
    if (t2 < tmax) {
      tmax = t2;
      faceOut = f2;
    }
    if (tmin > tmax) return;
  } else if (oy <= minY || oy >= maxY) {
    return;
  }

  SLAB.hit = true;
  SLAB.tmin = tmin;
  SLAB.tmax = tmax;
  SLAB.faceIn = faceIn;
  SLAB.faceOut = faceOut;
}

function castShadow(ox, oy, dx, dy, maxDist) {
  let best = maxDist;
  raySlab(ox, oy, dx, dy, ROOM.x, ROOM.y, ROOM.x + ROOM.w, ROOM.y + ROOM.h);
  if (SLAB.hit && SLAB.tmax > 0 && SLAB.tmax < best) best = SLAB.tmax;
  for (let i = 0; i < solids.length; i++) {
    const s = solids[i];
    raySlab(ox, oy, dx, dy, s.x, s.y, s.x + s.w, s.y + s.h);
    if (SLAB.hit && SLAB.tmin > 0.35 && SLAB.tmin < best) best = SLAB.tmin;
  }
  return best;
}

function castBounce(ox, oy, dx, dy, maxDist) {
  let best = maxDist;
  let kind = 0;
  let solid = 0;
  let face = 0;
  for (let i = 0; i < solids.length; i++) {
    const s = solids[i];
    raySlab(ox, oy, dx, dy, s.x, s.y, s.x + s.w, s.y + s.h);
    if (SLAB.hit && SLAB.tmin > 0.75 && SLAB.tmin < best) {
      best = SLAB.tmin;
      kind = 1;
      solid = i;
      face = SLAB.faceIn;
    }
  }
  raySlab(ox, oy, dx, dy, ROOM.x, ROOM.y, ROOM.x + ROOM.w, ROOM.y + ROOM.h);
  if (SLAB.hit && SLAB.tmax > 0.75 && SLAB.tmax < best) {
    best = SLAB.tmax;
    kind = 2;
    face = SLAB.faceOut;
  }
  if (kind === 0) {
    hit.ok = false;
    return;
  }
  hit.ok = true;
  hit.t = best;
  hit.x = ox + dx * best;
  hit.y = oy + dy * best;
  if (kind === 1) {
    hit.nx = NX[face];
    hit.ny = NY[face];
    const s = solids[solid];
    hit.ar = s.ar;
    hit.ag = s.ag;
    hit.ab = s.ab;
  } else {
    hit.nx = -NX[face];
    hit.ny = -NY[face];
    hit.ar = WALL_R;
    hit.ag = WALL_G;
    hit.ab = WALL_B;
  }
}

function sampleMap(map, rays, ang) {
  let u = (ang / TAU) * rays;
  u %= rays;
  if (u < 0) u += rays;
  const i0 = u | 0;
  let i1 = i0 + 1;
  if (i1 === rays) i1 = 0;
  const f = u - i0;
  return map[i0] * (1 - f) + map[i1] * f;
}

function directAt(px, py, out) {
  out.r = AMB_R;
  out.g = AMB_G;
  out.b = AMB_B;
  const rays = shadeRays;
  for (let i = 0; i < shadeCount; i++) {
    const L = LAMPS[i];
    const pos = shadeLamps[i];
    const map = shadeMaps[i];
    if (!map) continue;
    const dx = px - pos.x;
    const dy = py - pos.y;
    const dist = Math.hypot(dx, dy);
    if (dist >= L.range || dist < 0.001) continue;
    let ang = Math.atan2(dy, dx);
    if (ang < 0) ang += TAU;
    const sd = sampleMap(map, rays, ang);
    const delta = sd - dist;
    let vis = delta >= 16 ? 1 : delta > 0 ? delta / 16 : 0;
    if (vis <= 0) continue;
    vis = vis * vis * (3 - 2 * vis);
    const fall = 1 - dist / L.range;
    const w = fall * fall * L.power * vis;
    out.r += L.cr * w;
    out.g += L.cg * w;
    out.b += L.cb * w;
  }
}

function buildMaps(count, rays) {
  shadeRays = rays;
  shadeCount = count;
  shadeLamps = LAMPS;
  shadeMaps = mapPool;
  const step = TAU / rays;
  for (let i = 0; i < count; i++) {
    if (!mapPool[i] || mapPool[i].length !== rays) mapPool[i] = new Float32Array(rays);
    const map = mapPool[i];
    const L = LAMPS[i];
    for (let k = 0; k < rays; k++) {
      const ang = (k + 0.5) * step;
      map[k] = castShadow(L.x, L.y, Math.cos(ang), Math.sin(ang), L.range);
    }
  }
}

function buildCache() {
  let i = 0;
  for (let y = 0; y < CACHE_H; y++) {
    let py = ROOM.y + ((y + 0.5) * ROOM.h) / CACHE_H;
    for (let x = 0; x < CACHE_W; x++, i++) {
      let px = ROOM.x + ((x + 0.5) * ROOM.w) / CACHE_W;
      for (let s = 0; s < solids.length; s++) {
        const b = solids[s];
        if (px > b.x && px < b.x + b.w && py > b.y && py < b.y + b.h) {
          const dl = px - b.x;
          const dr = b.x + b.w - px;
          const dt = py - b.y;
          const db = b.y + b.h - py;
          const m = Math.min(dl, dr, dt, db);
          if (m === dl) px = b.x - 3;
          else if (m === dr) px = b.x + b.w + 3;
          else if (m === dt) py = b.y - 3;
          else py = b.y + b.h + 3;
        }
      }
      directAt(px, py, surf);
      cacheR[i] = surf.r;
      cacheG[i] = surf.g;
      cacheB[i] = surf.b;
    }
  }
}

function sampleCache(x, y, out) {
  const u = ((x - ROOM.x) / ROOM.w) * CACHE_W - 0.5;
  const v = ((y - ROOM.y) / ROOM.h) * CACHE_H - 0.5;
  let x0 = Math.floor(u);
  let y0 = Math.floor(v);
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x0 > CACHE_W - 2) x0 = CACHE_W - 2;
  if (y0 > CACHE_H - 2) y0 = CACHE_H - 2;
  const tx = Math.min(1, Math.max(0, u - x0));
  const ty = Math.min(1, Math.max(0, v - y0));
  const i00 = y0 * CACHE_W + x0;
  const i10 = i00 + 1;
  const i01 = i00 + CACHE_W;
  const i11 = i01 + 1;
  const w00 = (1 - tx) * (1 - ty);
  const w10 = tx * (1 - ty);
  const w01 = (1 - tx) * ty;
  const w11 = tx * ty;
  out.r = cacheR[i00] * w00 + cacheR[i10] * w10 + cacheR[i01] * w01 + cacheR[i11] * w11;
  out.g = cacheG[i00] * w00 + cacheG[i10] * w10 + cacheG[i01] * w01 + cacheG[i11] * w11;
  out.b = cacheB[i00] * w00 + cacheB[i10] * w10 + cacheB[i01] * w01 + cacheB[i11] * w11;
}

function addBounce(px, py, x, y, samples) {
  const j = hash01(x + 1, y + 1) * 0.35;
  const inv = 1 / samples;
  for (let s = 0; s < samples; s++) {
    const ang = (s + j) * inv * TAU;
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);
    castBounce(px, py, dx, dy, 700);
    if (!hit.ok) continue;
    const lambert = hit.nx * -dx + hit.ny * -dy;
    if (lambert <= 0.02) continue;
    let hx = hit.x + hit.nx * 16;
    let hy = hit.y + hit.ny * 16;
    if (hx < ROOM.x + 2) hx = ROOM.x + 2;
    else if (hx > ROOM.x + ROOM.w - 2) hx = ROOM.x + ROOM.w - 2;
    if (hy < ROOM.y + 2) hy = ROOM.y + 2;
    else if (hy > ROOM.y + ROOM.h - 2) hy = ROOM.y + ROOM.h - 2;
    sampleCache(hx, hy, surf);
    const atten = 1 / (1 + hit.t * 0.0028);
    const w = lambert * atten * BOUNCE * inv;
    pix.r += surf.r * hit.ar * w;
    pix.g += surf.g * hit.ag * w;
    pix.b += surf.b * hit.ab * w;
  }
}

function floorColor(px, py) {
  const band = ((py / 34) | 0) % 2 === 0 ? 1 : 0.93;
  const alt = (((px / 86) | 0) + ((py / 34) | 0)) % 2 === 0 ? 1 : 0.96;
  let ar = 0.66 * band * alt;
  let ag = 0.5 * band * alt;
  let ab = 0.36 * band * alt;
  if (px > 408 && px < 640 && py > 226 && py < 378) {
    ar = 0.5 * alt;
    ag = 0.16 * alt;
    ab = 0.14 * alt;
  }
  return [ar, ag, ab];
}

function occlusion(px, py) {
  let d = Math.min(px - ROOM.x, ROOM.x + ROOM.w - px, py - ROOM.y, ROOM.y + ROOM.h - py);
  for (let i = 0; i < solids.length; i++) {
    const s = solids[i];
    const dx = Math.max(s.x - px, 0, px - (s.x + s.w));
    const dy = Math.max(s.y - py, 0, py - (s.y + s.h));
    const dist = dx === 0 && dy === 0 ? 0 : Math.hypot(dx, dy);
    if (dist < d) d = dist;
  }
  const t = d / 46;
  const a = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return 0.58 + 0.42 * a;
}

function renderInto(target, w, h, bounce, samples) {
  if (!image || image.width !== w || image.height !== h) image = new ImageData(w, h);
  if (bounce) buildCache();
  const data = image.data;
  const sx = ROOM.w / w;
  const sy = ROOM.h / h;
  let p = 0;
  for (let y = 0; y < h; y++) {
    const py = ROOM.y + (y + 0.5) * sy;
    for (let x = 0; x < w; x++, p += 4) {
      const px = ROOM.x + (x + 0.5) * sx;
      directAt(px, py, pix);
      if (bounce) addBounce(px, py, x, y, samples);
      const ao = occlusion(px, py);
      const alb = floorColor(px, py);
      data[p] = enc(pix.r * alb[0] * ao);
      data[p + 1] = enc(pix.g * alb[1] * ao);
      data[p + 2] = enc(pix.b * alb[2] * ao);
      data[p + 3] = 255;
    }
  }
  if (target.width !== w || target.height !== h) {
    target.width = w;
    target.height = h;
  }
  target.getContext("2d").putImageData(image, 0, 0);
}

function movedFromBake() {
  if (bakedCount !== lightCount) return true;
  for (let i = 0; i < lightCount; i++) {
    const dx = LAMPS[i].x - bakedPos[i].x;
    const dy = LAMPS[i].y - bakedPos[i].y;
    if (dx * dx + dy * dy > 1) return true;
  }
  return false;
}

function qualityStale() {
  return Math.abs(bakedQ - quality()) > 0.0001;
}

function bake() {
  const q = quality();
  const w = Math.round(GI_W0 + (GI_W1 - GI_W0) * q);
  const h = bufferHeight(w);
  const samples = giSamples(q);
  const t0 = performance.now();
  buildMaps(lightCount, BAKE_RAYS);
  renderInto(bakedCanvas, w, h, true, samples);
  bakeMs = performance.now() - t0;
  bakedRays = BAKE_RAYS;
  bakedQ = q;
  bakedCount = lightCount;
  bakedW = w;
  bakedH = h;
  bakedSamples = samples;
  for (let i = 0; i < 3; i++) {
    bakedPos[i].x = LAMPS[i].x;
    bakedPos[i].y = LAMPS[i].y;
    const src = mapPool[i];
    if (!src) continue;
    if (!bakedMaps[i] || bakedMaps[i].length !== src.length) {
      bakedMaps[i] = new Float32Array(src.length);
    }
    bakedMaps[i].set(src);
  }
  paintBakeLabel();
}

function roundRect(x, y, w, h, r) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function fitCanvas() {
  const rect = view.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(2, Math.round(rect.width * dpr));
  const h = Math.max(2, Math.round(rect.height * dpr));
  if (view.width !== w || view.height !== h) {
    view.width = w;
    view.height = h;
  }
}

function pxToWorld(px) {
  const rect = view.getBoundingClientRect();
  if (rect.width < 2) return px;
  return (px * WORLD_W) / rect.width;
}

function drawGrid() {
  ctx.save();
  ctx.beginPath();
  ctx.rect(ROOM.x, ROOM.y, ROOM.w, ROOM.h);
  ctx.clip();
  ctx.beginPath();
  ctx.strokeStyle = "rgba(28, 16, 10, 0.16)";
  ctx.lineWidth = 1;
  for (let x = ROOM.x + 48; x < ROOM.x + ROOM.w; x += 48) {
    ctx.moveTo(x, ROOM.y);
    ctx.lineTo(x, ROOM.y + ROOM.h);
  }
  for (let y = ROOM.y + 48; y < ROOM.y + ROOM.h; y += 48) {
    ctx.moveTo(ROOM.x, y);
    ctx.lineTo(ROOM.x + ROOM.w, y);
  }
  ctx.stroke();
  ctx.restore();
}

function drawKind(s, r, g, b) {
  if (s.kind === "sofa") {
    ctx.fillStyle = "rgb(" + enc(r * 0.7) + "," + enc(g * 0.7) + "," + enc(b * 0.7) + ")";
    roundRect(s.x + 10, s.y + 8, s.w - 20, 16, 6);
    ctx.fill();
  } else if (s.kind === "table") {
    ctx.fillStyle = "rgb(" + enc(r * 1.12) + "," + enc(g * 1.12) + "," + enc(b * 1.08) + ")";
    roundRect(s.x + 10, s.y + 10, s.w - 20, s.h - 20, 6);
    ctx.fill();
  } else if (s.kind === "shelf") {
    const span = (s.h - 20) / 4;
    for (let i = 0; i < 4; i++) {
      const lift = 0.72 + (i % 2) * 0.28;
      ctx.fillStyle = "rgb(" + enc(r * lift) + "," + enc(g * 0.75) + "," + enc(b * 0.75) + ")";
      ctx.fillRect(s.x + 7, s.y + 8 + i * span, s.w - 14, span - 7);
    }
  } else if (s.kind === "cabinet") {
    ctx.strokeStyle = "rgba(244, 239, 230, 0.28)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(s.x + s.w * 0.5, s.y + 10);
    ctx.lineTo(s.x + s.w * 0.5, s.y + s.h - 10);
    ctx.stroke();
  } else if (s.kind === "crate") {
    ctx.strokeStyle = "rgba(40, 22, 10, 0.45)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(s.x + 10, s.y + 10);
    ctx.lineTo(s.x + s.w - 10, s.y + s.h - 10);
    ctx.moveTo(s.x + s.w - 10, s.y + 10);
    ctx.lineTo(s.x + 10, s.y + s.h - 10);
    ctx.stroke();
  } else if (s.kind === "column") {
    ctx.fillStyle = "rgba(255, 244, 226, 0.16)";
    roundRect(s.x + 8, s.y + 8, s.w - 16, 12, 4);
    ctx.fill();
  }
}

function lightProp(s, out) {
  let best = -1;
  out.r = AMB_R;
  out.g = AMB_G;
  out.b = AMB_B;
  const ox = [s.w * 0.5, s.w * 0.5, -8, s.w + 8];
  const oy = [-8, s.h + 8, s.h * 0.5, s.h * 0.5];
  for (let i = 0; i < 4; i++) {
    directAt(s.x + ox[i], s.y + oy[i], surf);
    const energy = surf.r + surf.g + surf.b;
    if (energy > best) {
      best = energy;
      out.r = surf.r;
      out.g = surf.g;
      out.b = surf.b;
    }
  }
}

function drawProps() {
  for (let n = 0; n < drawOrder.length; n++) {
    const s = solids[drawOrder[n]];
    lightProp(s, pix);
    const k = 0.32;
    const r = s.ar * (k + pix.r);
    const g = s.ag * (k + pix.g);
    const b = s.ab * (k + pix.b);
    roundRect(s.x + 4, s.y + 6, s.w, s.h, 10);
    ctx.fillStyle = "rgb(" + enc(r * 0.42) + "," + enc(g * 0.42) + "," + enc(b * 0.42) + ")";
    ctx.fill();
    roundRect(s.x, s.y, s.w, s.h, 10);
    ctx.fillStyle = "rgb(" + enc(r) + "," + enc(g) + "," + enc(b) + ")";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(255, 246, 232, 0.2)";
    ctx.stroke();
    drawKind(s, r, g, b);
  }
}

function drawLamp(x, y, lamp, index, stale) {
  const R = Math.max(12, pxToWorld(drag === index ? 17 : 14));
  const glow = ctx.createRadialGradient(x, y, R * 0.2, x, y, R * 2.4);
  const rr = (lamp.cr * 255) | 0;
  const gg = (lamp.cg * 255) | 0;
  const bb = (lamp.cb * 255) | 0;
  glow.addColorStop(0, "rgba(" + rr + "," + gg + "," + bb + ",0.45)");
  glow.addColorStop(1, "rgba(" + rr + "," + gg + "," + bb + ",0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, R * 2.4, 0, TAU);
  ctx.fill();

  ctx.beginPath();
  ctx.ellipse(x, y + R * 0.85, R * 0.95, R * 0.38, 0, 0, TAU);
  ctx.fillStyle = "rgba(8, 6, 4, 0.45)";
  ctx.fill();

  const body = ctx.createRadialGradient(x - R * 0.25, y - R * 0.3, R * 0.1, x, y, R);
  body.addColorStop(0, "#fff8ee");
  body.addColorStop(0.42, "rgb(" + rr + "," + gg + "," + bb + ")");
  body.addColorStop(1, "rgb(" + (rr * 0.7) + "," + (gg * 0.7) + "," + (bb * 0.7) + ")");
  ctx.beginPath();
  ctx.arc(x, y, R, 0, TAU);
  ctx.fillStyle = body;
  ctx.fill();
  ctx.lineWidth = stale ? 3 : 2;
  ctx.strokeStyle = "rgba(255,255,255,0.92)";
  if (stale) ctx.setLineDash([5, 4]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = "#24180f";
  ctx.font = "700 " + Math.max(12, R * 0.95).toFixed(1) + "px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(index + 1), x, y + 0.5);
}

function lampShifted(index) {
  const dx = LAMPS[index].x - bakedPos[index].x;
  const dy = LAMPS[index].y - bakedPos[index].y;
  return dx * dx + dy * dy > 1;
}

function drawGhost(x, y, lamp) {
  const R = Math.max(14, pxToWorld(16));
  const rr = (lamp.cr * 255) | 0;
  const gg = (lamp.cg * 255) | 0;
  const bb = (lamp.cb * 255) | 0;
  ctx.beginPath();
  ctx.arc(x, y, R, 0, TAU);
  ctx.fillStyle = "rgba(" + rr + "," + gg + "," + bb + ",0.22)";
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "rgba(" + rr + "," + gg + "," + bb + ",0.95)";
  ctx.setLineDash([5, 4]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(x, y, Math.max(3, R * 0.22), 0, TAU);
  ctx.fillStyle = "rgb(" + rr + "," + gg + "," + bb + ")";
  ctx.fill();
}

function drawWorld(lightCanvas) {
  fitCanvas();
  ctx.setTransform(view.width / WORLD_W, 0, 0, view.height / WORLD_H, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = "#100e0b";
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  ctx.fillStyle = "#2a241c";
  ctx.fillRect(20, 18, WORLD_W - 40, WORLD_H - 36);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(lightCanvas, ROOM.x, ROOM.y, ROOM.w, ROOM.h);
  drawGrid();
  ctx.strokeStyle = "rgba(255, 236, 214, 0.22)";
  ctx.lineWidth = 2;
  ctx.strokeRect(ROOM.x + 1.5, ROOM.y + 1.5, ROOM.w - 3, ROOM.h - 3);
  drawProps();

  for (let i = 0; i < lightCount; i++) {
    if (mode === "baked" && lampShifted(i)) drawGhost(bakedPos[i].x, bakedPos[i].y, LAMPS[i]);
  }
  for (let i = 0; i < lightCount; i++) {
    drawLamp(LAMPS[i].x, LAMPS[i].y, LAMPS[i], i, mode === "baked" && lampShifted(i));
  }
}

function useBakedShade() {
  shadeLamps = bakedPos;
  shadeMaps = bakedMaps;
  shadeRays = bakedRays;
  shadeCount = bakedCount;
}

function paintBakeLabel() {
  if (baking) {
    bakeTimeEl.textContent = "Baking…";
    return;
  }
  if (bakeMs == null) {
    bakeTimeEl.textContent = "Bake —";
    return;
  }
  const bits = "Bake " + bakeMs.toFixed(1) + " ms";
  bakeTimeEl.textContent = movedFromBake() || qualityStale() ? bits + " · stale" : bits;
}

function detailText() {
  const q = quality();
  if (mode === "direct") {
    const w = Math.round(DIR_W0 + (DIR_W1 - DIR_W0) * q);
    const rays = Math.round(DIR_R0 + (DIR_R1 - DIR_R0) * q);
    return "Direct · " + w + "×" + bufferHeight(w) + " · " + rays + " shadow rays";
  }
  if (mode === "gi") {
    const w = Math.round(GI_W0 + (GI_W1 - GI_W0) * q);
    const samples = giSamples(q);
    return (
      "Dynamic GI · " +
      w +
      "×" +
      bufferHeight(w) +
      " · " +
      samples +
      (samples === 1 ? " bounce sample" : " bounce samples")
    );
  }
  const noun = bakedSamples === 1 ? " bounce sample" : " bounce samples";
  return "Baked blit · map " + bakedW + "×" + bakedH + " · " + bakedSamples + noun;
}

function syncChrome() {
  explainerEl.textContent = COPY[mode];
  qualityLabelEl.textContent =
    mode === "baked" ? "Bake quality" : mode === "direct" ? "Shadow quality" : "GI quality";
  qualityValueEl.textContent = qualityEl.value;
  lampCountEl.textContent = String(lightCount);
  lampMinus.disabled = lightCount <= 1;
  lampPlus.disabled = lightCount >= 3;
  for (let i = 0; i < modeButtons.length; i++) {
    modeButtons[i].setAttribute(
      "aria-pressed",
      modeButtons[i].dataset.mode === mode ? "true" : "false"
    );
  }
  detailEl.textContent = detailText();
  const reason = movedFromBake()
    ? "Lightmap is stale — shadows stay where the lamps were when you baked."
    : "Quality changed — bake again to match the slider.";
  staleEl.textContent = reason;
  staleEl.hidden = !(mode === "baked" && (movedFromBake() || qualityStale()));
  paintBakeLabel();
}

function pushMeter(dt) {
  hist.push(dt);
  if (hist.length > 6) hist.shift();
  let sum = 0;
  for (let i = 0; i < hist.length; i++) sum += hist[i];
  const ms = sum / hist.length;
  const over = ms > BUDGET;
  fillEl.style.width = Math.min(100, (ms / SCALE_MS) * 100).toFixed(2) + "%";
  msEl.textContent = ms.toFixed(1) + " ms";
  meterEl.classList.toggle("over", over);
  if (over !== lastOver) {
    lastOver = over;
    stateEl.textContent = over ? "Over budget" : "Within budget";
  }
}

function frame() {
  if (document.hidden) return;
  const q = quality();
  const t0 = performance.now();
  if (mode === "baked") {
    useBakedShade();
    drawWorld(bakedCanvas);
  } else if (mode === "direct") {
    const w = Math.round(DIR_W0 + (DIR_W1 - DIR_W0) * q);
    const h = bufferHeight(w);
    const rays = Math.round(DIR_R0 + (DIR_R1 - DIR_R0) * q);
    buildMaps(lightCount, rays);
    renderInto(liveCanvas, w, h, false, 0);
    drawWorld(liveCanvas);
  } else {
    const w = Math.round(GI_W0 + (GI_W1 - GI_W0) * q);
    const h = bufferHeight(w);
    const samples = giSamples(q);
    buildMaps(lightCount, BAKE_RAYS);
    renderInto(liveCanvas, w, h, true, samples);
    drawWorld(liveCanvas);
  }
  pushMeter(performance.now() - t0);
  if (mode === "baked") {
    const moved = movedFromBake();
    const qStale = qualityStale();
    staleEl.hidden = !(moved || qStale);
    if (moved) {
      staleEl.textContent = "Lightmap is stale — shadows stay where the lamps were when you baked.";
    } else if (qStale) {
      staleEl.textContent = "Quality changed — bake again to match the slider.";
    }
    paintBakeLabel();
  }
  detailEl.textContent = detailText();
  requestAnimationFrame(frame);
}

function toWorld(e) {
  const rect = view.getBoundingClientRect();
  return {
    x: ((e.clientX - rect.left) / rect.width) * WORLD_W,
    y: ((e.clientY - rect.top) / rect.height) * WORLD_H,
  };
}

function clampLamp(L) {
  const pad = 22;
  const minX = ROOM.x + pad;
  const maxX = ROOM.x + ROOM.w - pad;
  const minY = ROOM.y + pad;
  const maxY = ROOM.y + ROOM.h - pad;
  L.x = Math.min(maxX, Math.max(minX, L.x));
  L.y = Math.min(maxY, Math.max(minY, L.y));
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < solids.length; i++) {
      const s = solids[i];
      const inflate = 10;
      const x0 = s.x - inflate;
      const y0 = s.y - inflate;
      const x1 = s.x + s.w + inflate;
      const y1 = s.y + s.h + inflate;
      if (L.x <= x0 || L.x >= x1 || L.y <= y0 || L.y >= y1) continue;
      const dl = L.x - x0;
      const dr = x1 - L.x;
      const dt = L.y - y0;
      const db = y1 - L.y;
      const m = Math.min(dl, dr, dt, db);
      if (m === dl) L.x = x0;
      else if (m === dr) L.x = x1;
      else if (m === dt) L.y = y0;
      else L.y = y1;
    }
    L.x = Math.min(maxX, Math.max(minX, L.x));
    L.y = Math.min(maxY, Math.max(minY, L.y));
  }
}

function pickLamp(x, y) {
  const rad = pxToWorld(30);
  let best = -1;
  let bestD = rad * rad;
  for (let i = 0; i < lightCount; i++) {
    const dx = LAMPS[i].x - x;
    const dy = LAMPS[i].y - y;
    const d = dx * dx + dy * dy;
    if (d <= bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

function setMode(next) {
  if (mode === next) return;
  mode = next;
  hist.length = 0;
  syncChrome();
}

view.addEventListener("pointerdown", (e) => {
  if (drag >= 0) return;
  const p = toWorld(e);
  const index = pickLamp(p.x, p.y);
  if (index < 0) return;
  drag = index;
  view.setPointerCapture(e.pointerId);
  view.style.cursor = "grabbing";
  LAMPS[index].x = p.x;
  LAMPS[index].y = p.y;
  clampLamp(LAMPS[index]);
  if (e.cancelable) e.preventDefault();
});

view.addEventListener("pointermove", (e) => {
  const p = toWorld(e);
  if (drag >= 0) {
    LAMPS[drag].x = p.x;
    LAMPS[drag].y = p.y;
    clampLamp(LAMPS[drag]);
    return;
  }
  view.style.cursor = pickLamp(p.x, p.y) >= 0 ? "grab" : "default";
});

function endDrag(e) {
  if (drag < 0) return;
  drag = -1;
  if (view.hasPointerCapture(e.pointerId)) view.releasePointerCapture(e.pointerId);
  view.style.cursor = "default";
}

view.addEventListener("pointerup", endDrag);
view.addEventListener("pointercancel", endDrag);

for (let i = 0; i < modeButtons.length; i++) {
  modeButtons[i].addEventListener("click", () => setMode(modeButtons[i].dataset.mode));
}

qualityEl.addEventListener("input", () => {
  qualityValueEl.textContent = qualityEl.value;
  if (mode === "baked") syncChrome();
});

lampMinus.addEventListener("click", () => {
  if (lightCount <= 1) return;
  lightCount -= 1;
  if (drag >= lightCount) drag = -1;
  syncChrome();
});

lampPlus.addEventListener("click", () => {
  if (lightCount >= 3) return;
  lightCount += 1;
  syncChrome();
});

rebakeBtn.addEventListener("click", () => {
  if (baking) return;
  baking = true;
  bakeTimeEl.textContent = "Baking…";
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      bake();
      baking = false;
      syncChrome();
    });
  });
});

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) requestAnimationFrame(frame);
});

fillEl.style.width = "0%";
document.getElementById("tick").style.left = (BUDGET / SCALE_MS) * 100 + "%";
document.getElementById("tick-label").style.left = (BUDGET / SCALE_MS) * 100 + "%";

if (!ctx) {
  explainerEl.textContent = "This browser could not open a 2D canvas.";
} else {
  bake();
  syncChrome();
  requestAnimationFrame(frame);
}
