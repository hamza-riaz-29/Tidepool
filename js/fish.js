// Procedural fish: traits are derived from a seed, drawing is pure Canvas 2D paths.
import { mulberry32, clamp, rand } from './util.js';
import { TAGS, speciesById } from './species.js';

export function traitsFrom(rec) {
  const r = mulberry32(rec.seed);
  const sp = speciesById(rec.species);
  const tagHue = (TAGS[rec.tag] || TAGS.life).hue;
  return {
    sp,
    hue: (tagHue + (r() - 0.5) * 44 + 360) % 360,
    hue2: (tagHue + 130 + r() * 100) % 360,
    size: (sp.size || 24) * (0.88 + r() * 0.24),
    sat: 62 + r() * 28,
    light: 54 + r() * 12,
    patternSeed: Math.floor(r() * 1e9),
    tailSpread: 0.85 + r() * 0.35,
    rare: !!rec.rare,
    pure: !!rec.pure,
  };
}

function bodyPath(ctx, L, H) {
  ctx.beginPath();
  ctx.moveTo(L * 0.5, 0);
  ctx.bezierCurveTo(L * 0.42, -H * 0.66, -L * 0.18, -H * 0.62, -L * 0.42, 0);
  ctx.bezierCurveTo(-L * 0.18, H * 0.62, L * 0.42, H * 0.66, L * 0.5, 0);
  ctx.closePath();
}

/**
 * Draw a fish at the origin facing +x.
 * @param t    global time in seconds (drives iridescence)
 * @param wag  swim phase (drives tail/fin motion)
 */
export function drawFish(ctx, tr, t, wag) {
  if (tr.sp.shape === 'manta') return drawManta(ctx, tr, t, wag);
  const sp = tr.sp;
  const L = tr.size;
  const H = L * sp.body;
  const hue = tr.rare ? (tr.hue + t * 40) % 360 : tr.hue;
  const s = tr.sat, l = tr.light;
  const sw = Math.sin(wag);

  ctx.save();
  if (tr.rare || tr.pure) {
    ctx.shadowColor = tr.rare ? `hsla(${(hue + 60) % 360},100%,72%,.9)` : 'rgba(255,212,128,.85)';
    ctx.shadowBlur = L * 0.45;
  }

  // Tail
  ctx.save();
  ctx.translate(-L * 0.38, 0);
  ctx.rotate(sw * 0.38);
  const tl = L * sp.tail;
  const th = Math.max(H, L * 0.4) * 0.55 * tr.tailSpread;
  ctx.beginPath();
  ctx.moveTo(L * 0.05, 0);
  ctx.quadraticCurveTo(-tl * 0.4, -th * 0.25, -tl, -th);
  ctx.quadraticCurveTo(-tl * 0.68, 0, -tl, th);
  ctx.quadraticCurveTo(-tl * 0.4, th * 0.25, L * 0.05, 0);
  ctx.fillStyle = `hsla(${hue},${s}%,${l - 6}%,.82)`;
  ctx.fill();
  ctx.restore();

  // Dorsal (and ventral) fins
  const fh = sp.fin * H;
  const finColor = `hsla(${hue},${s}%,${l - 12}%,.72)`;
  const fin = (dir) => {
    ctx.beginPath();
    ctx.moveTo(L * 0.14, dir * -H * 0.44);
    ctx.quadraticCurveTo(-L * 0.02, dir * (-H * 0.5 - fh), -L * 0.34 + sw * L * 0.02, dir * (-H * 0.32 - fh * 0.55));
    ctx.quadraticCurveTo(-L * 0.2, dir * -H * 0.3, -L * 0.3, dir * -H * 0.16);
    ctx.closePath();
    ctx.fillStyle = finColor;
    ctx.fill();
  };
  fin(1);
  if (sp.ventral) fin(-1);

  // Body
  bodyPath(ctx, L, H);
  const g = ctx.createLinearGradient(0, -H / 2, 0, H / 2);
  g.addColorStop(0, `hsl(${hue},${s}%,${l - 18}%)`);
  g.addColorStop(0.5, `hsl(${hue},${s}%,${l}%)`);
  g.addColorStop(1, `hsl(${hue},${s - 15}%,${Math.min(92, l + 26)}%)`);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.shadowBlur = 0;

  // Pattern, clipped to the body
  ctx.save();
  bodyPath(ctx, L, H);
  ctx.clip();
  const hue2 = tr.rare ? (tr.hue2 + t * 40) % 360 : tr.hue2;
  if (sp.pattern === 'stripe') {
    ctx.fillStyle = `hsla(${hue2},95%,64%,.92)`;
    ctx.fillRect(-L * 0.45, -H * 0.17, L * 0.9, H * 0.15);
    ctx.fillStyle = `hsla(${(hue2 + 160) % 360},85%,58%,.45)`;
    ctx.fillRect(-L * 0.45, H * 0.05, L * 0.55, H * 0.4);
  } else if (sp.pattern === 'bands') {
    ctx.fillStyle = `hsla(${hue},45%,14%,.5)`;
    for (const x of [L * 0.24, -L * 0.02, -L * 0.26]) ctx.fillRect(x, -H, L * 0.055, H * 2);
  } else if (sp.pattern === 'spots') {
    const r = mulberry32(tr.patternSeed);
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = r() < 0.5 ? `hsla(${hue2},80%,55%,.85)` : 'rgba(250,246,238,.85)';
      ctx.beginPath();
      ctx.ellipse(-L * 0.35 + r() * L * 0.7, -H * 0.4 + r() * H * 0.7, L * (0.05 + r() * 0.08), H * (0.12 + r() * 0.15), r() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.strokeStyle = 'rgba(255,255,255,.35)';
    ctx.lineWidth = Math.max(0.8, L * 0.025);
    ctx.beginPath();
    ctx.moveTo(L * 0.32, -H * 0.02);
    ctx.quadraticCurveTo(0, -H * 0.08, -L * 0.4, 0);
    ctx.stroke();
  }
  // soft sheen
  ctx.fillStyle = 'rgba(255,255,255,.13)';
  ctx.beginPath();
  ctx.ellipse(L * 0.05, -H * 0.2, L * 0.3, H * 0.13, -0.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Pectoral fin
  ctx.save();
  ctx.translate(L * 0.1, H * 0.12);
  ctx.rotate(0.6 + sw * 0.3);
  ctx.fillStyle = `hsla(${hue},${s}%,${Math.min(90, l + 14)}%,.6)`;
  ctx.beginPath();
  ctx.ellipse(-L * 0.05, 0, L * 0.09, Math.max(1, H * 0.07), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Gill line
  ctx.strokeStyle = 'rgba(0,0,0,.18)';
  ctx.lineWidth = Math.max(0.6, L * 0.018);
  ctx.beginPath();
  ctx.arc(L * 0.42, 0, Math.max(H, L * 0.4) * 0.34, 2.35, 3.95);
  ctx.stroke();

  // Eye
  const er = Math.max(1.5, L * 0.055);
  const ex = L * 0.33, ey = -Math.min(H, L * 0.5) * 0.1;
  ctx.fillStyle = '#f5fbff';
  ctx.beginPath(); ctx.arc(ex, ey, er, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#071019';
  ctx.beginPath(); ctx.arc(ex + er * 0.18, ey, er * 0.62, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.9)';
  ctx.beginPath(); ctx.arc(ex + er * 0.35, ey - er * 0.3, er * 0.22, 0, Math.PI * 2); ctx.fill();

  ctx.restore();
}

function drawManta(ctx, tr, t, wag) {
  const L = tr.size;
  const hue = tr.rare ? (tr.hue + t * 40) % 360 : (tr.hue * 0.4 + 230 * 0.6);
  const f = Math.sin(wag * 0.45);
  const W = L * 0.55 * (0.72 + 0.28 * f);

  ctx.save();
  if (tr.rare || tr.pure) {
    ctx.shadowColor = tr.rare ? `hsla(${hue},100%,72%,.9)` : 'rgba(255,212,128,.85)';
    ctx.shadowBlur = L * 0.4;
  }
  // tail
  ctx.strokeStyle = `hsla(${hue},40%,40%,.9)`;
  ctx.lineWidth = Math.max(1, L * 0.022);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-L * 0.3, 0);
  ctx.quadraticCurveTo(-L * 0.6, Math.sin(wag * 0.45 + 1) * L * 0.05, -L * 0.9, Math.sin(wag * 0.45 + 2) * L * 0.08);
  ctx.stroke();

  const path = () => {
    ctx.beginPath();
    ctx.moveTo(L * 0.38, -L * 0.07);
    ctx.quadraticCurveTo(L * 0.16, -W * 0.35, -L * 0.02, -W);
    ctx.quadraticCurveTo(-L * 0.08, -W * 0.45, -L * 0.34, 0);
    ctx.quadraticCurveTo(-L * 0.08, W * 0.45, -L * 0.02, W);
    ctx.quadraticCurveTo(L * 0.16, W * 0.35, L * 0.38, L * 0.07);
    ctx.closePath();
  };
  path();
  const g = ctx.createRadialGradient(L * 0.12, 0, 0, L * 0.05, 0, L * 0.6);
  g.addColorStop(0, `hsl(${hue},45%,62%)`);
  g.addColorStop(1, `hsl(${hue},55%,24%)`);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.shadowBlur = 0;

  // starlight dots
  ctx.save();
  path();
  ctx.clip();
  const r = mulberry32(tr.patternSeed);
  for (let i = 0; i < 16; i++) {
    const tw = 0.45 + 0.4 * Math.sin(t * 2 + i);
    ctx.fillStyle = `rgba(230,245,255,${tw})`;
    ctx.beginPath();
    ctx.arc(-L * 0.25 + r() * L * 0.55, (r() - 0.5) * W * 1.4, Math.max(0.6, L * 0.012 * (1 + r())), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255,255,255,.18)';
  ctx.lineWidth = L * 0.02;
  ctx.beginPath(); ctx.moveTo(L * 0.36, 0); ctx.lineTo(-L * 0.3, 0); ctx.stroke();
  ctx.restore();

  // cephalic fins + eyes
  ctx.fillStyle = `hsl(${hue},45%,34%)`;
  for (const d of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(L * 0.42, d * L * 0.075, L * 0.065, L * 0.024, d * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#e8f6ff';
  for (const d of [-1, 1]) {
    ctx.beginPath(); ctx.arc(L * 0.32, d * L * 0.085, Math.max(1.2, L * 0.018), 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/** Paint a static or animated thumbnail of a fish into a canvas element. */
export function paintThumb(canvas, rec, t = 0, locked = false) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth || canvas.width;
  const h = canvas.clientHeight || canvas.height;
  if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const tr = traitsFrom(rec);
  const manta = tr.sp.shape === 'manta';
  const spanX = tr.size * (manta ? 1.4 : 1.25);
  const spanY = tr.size * (manta ? 1.15 : Math.max(tr.sp.body * 1.7, 0.75));
  const k = Math.min((w * 0.78) / spanX, (h * 0.78) / spanY);
  ctx.translate(w / 2 + tr.size * 0.14 * k, h / 2 + Math.sin(t * 1.5) * 2);
  ctx.scale(k, k);
  drawFish(ctx, tr, t, t * 5);
  if (locked) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = 'rgba(140,180,205,.22)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'source-over';
  }
}

/** A living fish in the tank. */
export class Fish {
  constructor(rec, world, opts = {}) {
    this.rec = rec;
    this.tr = traitsFrom(rec);
    this.x = opts.x ?? rand(world.left + 40, world.right - 40);
    this.y = opts.y ?? rand(world.top, world.bottom);
    this.vx = opts.vx ?? (Math.random() < 0.5 ? -1 : 1) * 20;
    this.vy = opts.vy ?? 0;
    this.facing = Math.sign(this.vx) || 1;
    this.dirTarget = this.facing;
    this.tilt = 0;
    this.wag = Math.random() * 10;
    this.speed = this.tr.sp.speed * 40 * (0.85 + Math.random() * 0.3);
    this.scale = opts.born ? 0.15 : 1;
    this.highlight = opts.born ? 5 : 0;
    this.happy = 0;
    this.pickTarget(world);
  }

  get id() { return this.rec.id; }

  pickTarget(W) {
    const manta = this.tr.sp.shape === 'manta';
    this.tx = rand(W.left + 20, W.right - 20);
    this.ty = manta ? rand(W.top + (W.bottom - W.top) * 0.15, W.bottom - 20) : rand(W.top, W.bottom);
  }

  radius(W) {
    return this.tr.size * W.scale * this.scale * (this.tr.sp.shape === 'manta' ? 0.62 : 0.55);
  }

  update(dt, W) {
    const s = W.scale;
    let tx = this.tx, ty = this.ty, urgency = 1, chasing = false;

    // Chase the nearest food pellet
    let best = (280 * s) ** 2, pellet = null;
    for (const p of W.food) {
      if (p.eaten) continue;
      const d = (p.x - this.x) ** 2 + (p.y - this.y) ** 2;
      if (d < best) { best = d; pellet = p; }
    }
    if (pellet) {
      tx = pellet.x; ty = pellet.y; urgency = 2.3; chasing = true;
      if (best < (this.tr.size * s * 0.5) ** 2) {
        pellet.eaten = true;
        this.happy = 1.4;
        W.onEat(this, pellet);
      }
    } else {
      const d2 = (tx - this.x) ** 2 + (ty - this.y) ** 2;
      if (d2 < (30 * s) ** 2 || Math.random() < dt * 0.05) this.pickTarget(W);
    }
    if (W.selected === this) urgency *= 0.45;

    const dx = tx - this.x, dy = ty - this.y;
    const dist = Math.hypot(dx, dy) || 1;
    const slow = chasing ? 1 : Math.min(1, dist / (70 * s));
    const max = this.speed * s * urgency;
    const k = Math.min(1, dt * (chasing ? 3 : 1.1));
    this.vx += ((dx / dist) * max * slow - this.vx) * k;
    this.vy += ((dy / dist) * max * slow * 0.65 - this.vy) * k;

    this.x += this.vx * dt;
    this.y += this.vy * dt;
    if (this.x < W.left) { this.x = W.left; this.vx = Math.abs(this.vx); }
    if (this.x > W.right) { this.x = W.right; this.vx = -Math.abs(this.vx); }
    this.y = clamp(this.y, W.top, W.bottom);

    if (Math.abs(this.vx) > 3) this.dirTarget = Math.sign(this.vx);
    this.facing += (this.dirTarget - this.facing) * Math.min(1, dt * 4);
    const tilt = clamp(Math.atan2(this.vy, Math.abs(this.vx) + 8 * s), -0.5, 0.5);
    this.tilt += (tilt - this.tilt) * Math.min(1, dt * 3);
    this.wag += dt * (3 + Math.hypot(this.vx, this.vy) / (7 * s));
    if (this.scale < 1) this.scale = Math.min(1, this.scale + dt * 0.7);
    this.happy = Math.max(0, this.happy - dt);
    this.highlight = Math.max(0, this.highlight - dt);
  }

  draw(ctx, t, W) {
    const s = W.scale * this.scale;
    const flip = Math.abs(this.facing) < 0.08 ? 0.08 * Math.sign(this.facing || 1) : this.facing;
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.scale(flip * s, s);
    ctx.rotate(this.tilt);
    drawFish(ctx, this.tr, t, this.wag);
    ctx.restore();

    if (this.happy > 0) {
      const a = Math.min(1, this.happy);
      ctx.fillStyle = `rgba(255,190,200,${a})`;
      ctx.font = `${12 * W.scale}px system-ui`;
      ctx.textAlign = 'center';
      ctx.fillText('♥', this.x, this.y - this.radius(W) - (1.4 - this.happy) * 18);
    }
  }
}
