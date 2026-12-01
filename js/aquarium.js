// The living tank: background, plants, bubbles, food, the focus egg and all fish.
import { Fish } from './fish.js';
import { mulberry32, clamp, rand, lerp } from './util.js';

export const MAX_FISH = 60;

// Water colour through the day: [hour, top rgb, bottom rgb]
const DAY = [
  [0, [7, 22, 46], [1, 5, 14]],
  [5, [12, 34, 66], [2, 8, 22]],
  [8, [14, 84, 118], [3, 24, 46]],
  [13, [18, 104, 140], [4, 30, 56]],
  [18, [38, 56, 108], [6, 14, 36]],
  [21, [12, 28, 58], [2, 6, 18]],
  [24, [7, 22, 46], [1, 5, 14]],
];

function waterColors(date = new Date()) {
  const h = date.getHours() + date.getMinutes() / 60;
  let i = 0;
  while (i < DAY.length - 2 && h >= DAY[i + 1][0]) i++;
  const [h0, t0, b0] = DAY[i];
  const [h1, t1, b1] = DAY[i + 1];
  const k = (h - h0) / (h1 - h0);
  const mix = (a, b) => a.map((v, j) => Math.round(lerp(v, b[j], k)));
  return [mix(t0, t1), mix(b0, b1)];
}
const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

export class Aquarium {
  constructor(canvas, callbacks = {}) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.cb = callbacks;
    this.fish = [];
    this.food = [];
    this.bubbles = [];
    this.particles = [];
    this.egg = null;
    this.selected = null;
    this.eggAnchor = null;
    this.t = 0;
    this.last = performance.now();
    this.bg = document.createElement('canvas');
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.onEat = (fish, pellet) => {
      this.burst(pellet.x, pellet.y, 35, 6, 'spark');
      this.cb.onEat?.(fish);
    };

    this.resize();
    addEventListener('resize', () => this.resize());
    canvas.addEventListener('pointerdown', (e) => this.pointerDown(e));
    canvas.addEventListener('pointermove', (e) => this.pointerMove(e));
    setInterval(() => this.paintBackground(), 60_000);
    requestAnimationFrame((ts) => this.frame(ts));
  }

  /* ---------- layout ---------- */

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = dpr;
    this.w = innerWidth;
    this.h = innerHeight;
    this.c.width = Math.round(this.w * dpr);
    this.c.height = Math.round(this.h * dpr);
    this.scale = clamp(Math.min(this.w, this.h) / 760, 0.68, 1.3);
    this.sandH = Math.max(64, this.h * 0.11);
    this.left = 24;
    this.right = this.w - 24;
    this.top = Math.max(84, this.h * 0.12);
    this.bottom = this.h - this.sandH - 14;
    this.buildScene();
    this.paintBackground();
    for (const f of this.fish) {
      f.x = clamp(f.x, this.left, this.right);
      f.y = clamp(f.y, this.top, this.bottom);
      f.pickTarget(this);
    }
  }

  sandY(x) {
    return this.h - this.sandH + Math.sin(x * 0.008) * 10 + Math.sin(x * 0.023 + 1.3) * 5;
  }

  buildScene() {
    const r = mulberry32(1337);
    const s = this.scale;
    const n = Math.ceil(this.w / 46);
    this.plants = [];
    for (let i = 0; i < n; i++) {
      const x = (i + r() * 0.9) * (this.w / n);
      const kelp = r() < 0.3;
      this.plants.push({
        x,
        y: this.sandY(x) + 6,
        h: (kelp ? 130 + r() * 190 : 40 + r() * 80) * s,
        seg: kelp ? 12 : 7,
        width: (kelp ? 7 : 4) * s,
        hue: kelp ? 26 + r() * 22 : 145 + r() * 45,
        light: kelp ? 30 + r() * 10 : 28 + r() * 14,
        phase: r() * 6.28,
        front: r() < 0.16,
        kelp,
      });
    }
    this.rocks = [];
    const rockCount = Math.max(3, Math.round(this.w / 260));
    for (let i = 0; i < rockCount; i++) {
      const x = (i + 0.2 + r() * 0.6) * (this.w / rockCount);
      const rx = (26 + r() * 46) * s;
      this.rocks.push({ x, y: this.sandY(x) + 8, rx, ry: rx * (0.5 + r() * 0.3), hue: 200 + r() * 30 });
    }
    const br = this.rocks[Math.floor(this.rocks.length / 2)];
    this.bubbler = { x: br.x + br.rx * 0.3, y: br.y - br.ry * 0.8, next: 0 };
    this.rays = Array.from({ length: 6 }, () => ({
      x: r() * this.w * 1.1, w: (50 + r() * 130) * s, skew: -(60 + r() * 160) * s, sp: 0.15 + r() * 0.35, ph: r() * 6.28,
    }));
    const count = Math.round((this.w * this.h) / 15000);
    this.plankton = Array.from({ length: count }, () => ({
      x: Math.random() * this.w, y: Math.random() * this.h, z: 0.3 + Math.random() * 0.7, ph: Math.random() * 6.28,
    }));
  }

  paintBackground() {
    const { w, h, dpr } = this;
    const bg = this.bg;
    bg.width = Math.round(w * dpr);
    bg.height = Math.round(h * dpr);
    const ctx = bg.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const [top, bot] = waterColors();
    this.waterTop = top;

    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, rgb(top));
    g.addColorStop(0.65, rgb(bot.map((v, i) => Math.round(lerp(v, top[i], 0.25)))));
    g.addColorStop(1, rgb(bot));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Soft light from above
    const glow = ctx.createRadialGradient(w * 0.5, -h * 0.2, 0, w * 0.5, -h * 0.2, h * 1.1);
    glow.addColorStop(0, 'rgba(160,235,255,.18)');
    glow.addColorStop(1, 'rgba(160,235,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    // Distant ridges for depth
    const ridge = (base, amp, freq, alpha, seed) => {
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 8) {
        ctx.lineTo(x, base - amp * (0.5 + 0.5 * Math.sin(x * freq + seed)) - amp * 0.4 * Math.sin(x * freq * 2.7 + seed * 2));
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = rgb(bot.map((v) => Math.round(v * 0.85 + 6)), alpha);
      ctx.fill();
    };
    ridge(h - this.sandH * 1.6, 70 * this.scale, 0.004, 0.55, 1);
    ridge(h - this.sandH * 1.1, 40 * this.scale, 0.007, 0.7, 4);

    // Sand
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 6) ctx.lineTo(x, this.sandY(x));
    ctx.lineTo(w, h);
    ctx.closePath();
    const sg = ctx.createLinearGradient(0, h - this.sandH, 0, h);
    sg.addColorStop(0, 'rgb(120,128,118)');
    sg.addColorStop(0.25, 'rgb(74,82,82)');
    sg.addColorStop(1, 'rgb(22,30,40)');
    ctx.fillStyle = sg;
    ctx.fill();
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = rgb(top, 0.55);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    const r = mulberry32(7);
    for (let i = 0; i < w / 2; i++) {
      const x = r() * w;
      const y = this.sandY(x) + 4 + r() * this.sandH;
      ctx.fillStyle = `rgba(220,230,220,${0.04 + r() * 0.1})`;
      ctx.fillRect(x, y, 1.5, 1.5);
    }

    // Rocks
    for (const rock of this.rocks) {
      const rg = ctx.createRadialGradient(rock.x - rock.rx * 0.3, rock.y - rock.ry * 0.6, 2, rock.x, rock.y, rock.rx * 1.2);
      rg.addColorStop(0, `hsl(${rock.hue},14%,34%)`);
      rg.addColorStop(1, `hsl(${rock.hue},22%,9%)`);
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.ellipse(rock.x, rock.y, rock.rx, rock.ry, 0, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
    }
  }

  /* ---------- fish management ---------- */

  setFish(records) {
    const keep = records.slice(-MAX_FISH);
    const ids = new Set(keep.map((r) => r.id));
    this.fish = this.fish.filter((f) => ids.has(f.id));
    const have = new Map(this.fish.map((f) => [f.id, f]));
    for (const rec of keep) {
      if (have.has(rec.id)) have.get(rec.id).rec = rec;
      else this.fish.push(new Fish(rec, this));
    }
    if (this.selected && !ids.has(this.selected.id)) this.select(null);
  }

  eggPos() {
    const a = this.eggAnchor || { x: this.w / 2, y: this.h * 0.4 };
    return { x: a.x, y: a.y + Math.sin(this.t * 1.3) * 6 * this.scale };
  }

  setEgg(hue) {
    this.egg = { hue, progress: 0, paused: false, chill: 0, born: this.t };
  }

  updateEgg(progress, paused) {
    if (!this.egg) return;
    this.egg.progress = progress;
    this.egg.paused = paused;
  }

  chillEgg() {
    if (this.egg) this.egg.chill = 3;
  }

  releaseEgg() {
    if (!this.egg) return;
    const { x, y } = this.eggPos();
    for (let i = 0; i < 26; i++) {
      this.bubbles.push({ x: x + rand(-20, 20), y: y + rand(-20, 20), r: rand(2, 7) * this.scale, vy: rand(30, 80), ph: rand(0, 6) });
    }
    this.egg = null;
  }

  hatch(rec) {
    const { x, y } = this.eggPos();
    const hue = this.egg?.hue ?? 190;
    this.egg = null;
    this.burst(x, y, hue, 60, 'spark');
    this.particles.push({ type: 'ring', x, y, life: 1, max: 1, hue });
    const f = new Fish(rec, this, { x, y, vx: rand(-60, 60), vy: rand(-40, 10), born: true });
    this.fish.push(f);
    if (this.fish.length > MAX_FISH) this.fish.shift();
    return f;
  }

  burst(x, y, hue, n, type) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = rand(20, 160) * this.scale;
      const life = rand(0.6, 1.4);
      this.particles.push({ type, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life, max: life, hue: hue + rand(-20, 20), size: rand(1, 3) });
    }
  }

  dropFood(x, y, n = 4) {
    for (let i = 0; i < n; i++) {
      this.food.push({ x: x + rand(-14, 14), y: y + rand(-6, 6), vx: rand(-8, 8), life: 14, eaten: false, ph: rand(0, 6) });
    }
    this.bubbles.push({ x, y, r: 5 * this.scale, vy: 50, ph: 0 });
  }

  feedRandom() {
    this.dropFood(rand(this.w * 0.2, this.w * 0.8), this.top + rand(0, 60), 6);
  }

  select(fish) {
    this.selected = fish;
    if (fish) fish.highlight = Math.max(fish.highlight, 1.5);
    this.cb.onSelect?.(fish ? fish.rec : null);
  }

  locate(id) {
    const f = this.fish.find((x) => x.id === id);
    if (!f) return false;
    f.tx = this.w / 2;
    f.ty = (this.top + this.bottom) / 2;
    f.highlight = 4;
    this.select(f);
    return true;
  }

  fishAt(x, y) {
    for (let i = this.fish.length - 1; i >= 0; i--) {
      const f = this.fish[i];
      const r = f.radius(this) + 6;
      if ((f.x - x) ** 2 + (f.y - y) ** 2 < r * r) return f;
    }
    return null;
  }

  pointerDown(e) {
    const f = this.fishAt(e.clientX, e.clientY);
    if (f) {
      this.select(f);
      this.cb.onPoke?.(f.rec);
      return;
    }
    if (this.selected) this.select(null);
    this.dropFood(e.clientX, e.clientY);
    this.cb.onFeed?.();
  }

  pointerMove(e) {
    this.c.style.cursor = this.fishAt(e.clientX, e.clientY) ? 'pointer' : 'crosshair';
  }

  /* ---------- simulation + rendering ---------- */

  frame(ts) {
    const dt = Math.min(0.05, (ts - this.last) / 1000);
    this.last = ts;
    if (!document.hidden) {
      this.t += dt;
      this.update(dt);
      this.draw();
    }
    requestAnimationFrame((n) => this.frame(n));
  }

  update(dt) {
    const s = this.scale;
    for (const f of this.fish) f.update(dt, this);

    for (const p of this.food) {
      const floor = this.sandY(p.x) - 3;
      if (p.y < floor) {
        p.y += 26 * s * dt;
        p.x += (p.vx + Math.sin(this.t * 2 + p.ph) * 8) * dt;
        p.vx *= 0.98;
      }
      p.life -= dt;
    }
    this.food = this.food.filter((p) => !p.eaten && p.life > 0);

    // ambient bubbler
    this.bubbler.next -= dt;
    if (this.bubbler.next <= 0) {
      this.bubbler.next = rand(0.25, 1.4);
      this.bubbles.push({ x: this.bubbler.x + rand(-3, 3), y: this.bubbler.y, r: rand(1.5, 4.5) * s, vy: rand(30, 60), ph: rand(0, 6) });
    }
    for (const b of this.bubbles) {
      b.vy = Math.min(b.vy + 20 * dt, 110);
      b.y -= b.vy * s * dt;
      b.x += Math.sin(this.t * 3 + b.ph) * 12 * dt;
    }
    this.bubbles = this.bubbles.filter((b) => b.y > -10);

    for (const p of this.particles) {
      p.life -= dt;
      if (p.type === 'spark') {
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.vx *= 0.94; p.vy = p.vy * 0.94 - 8 * dt;
      }
    }
    this.particles = this.particles.filter((p) => p.life > 0);

    if (this.egg) this.egg.chill = Math.max(0, this.egg.chill - dt);

    for (const p of this.plankton) {
      p.x += Math.sin(this.t * 0.3 + p.ph) * 4 * p.z * dt + 3 * p.z * dt;
      p.y += Math.cos(this.t * 0.2 + p.ph) * 3 * p.z * dt;
      if (p.x > this.w + 4) p.x = -4;
    }
  }

  drawPlants(ctx, front) {
    const t = this.reduced ? 0 : this.t;
    ctx.lineCap = 'round';
    for (const pl of this.plants) {
      if (pl.front !== front) continue;
      let x = pl.x, y = pl.y;
      const step = pl.h / pl.seg;
      for (let i = 1; i <= pl.seg; i++) {
        const sway = Math.sin(t * 0.9 + pl.phase + i * 0.38) * i * 0.9 * this.scale;
        const nx = pl.x + sway * (pl.kelp ? 1.6 : 1);
        const ny = pl.y - step * i;
        ctx.strokeStyle = `hsla(${pl.hue},45%,${pl.light + i * 1.6}%,${front ? 0.95 : 0.85})`;
        ctx.lineWidth = pl.width * (1 - (i / pl.seg) * 0.7);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo((x + nx) / 2 + sway * 0.3, (y + ny) / 2, nx, ny);
        ctx.stroke();
        if (pl.kelp && i % 2 === 0 && i < pl.seg) {
          const side = i % 4 === 0 ? 1 : -1;
          ctx.fillStyle = `hsla(${pl.hue},50%,${pl.light + 6}%,.8)`;
          ctx.beginPath();
          ctx.ellipse(nx + side * 7 * this.scale, ny, 9 * this.scale, 3.5 * this.scale, side * 0.5 + sway * 0.05, 0, Math.PI * 2);
          ctx.fill();
        }
        x = nx; y = ny;
      }
    }
  }

  drawEgg(ctx) {
    const e = this.egg;
    if (!e) return;
    const s = this.scale;
    const { x, y } = this.eggPos();
    const pulse = e.paused ? 1 : 1 + Math.sin(this.t * 3) * 0.035;
    const r = (16 + e.progress * 22) * s * pulse;
    const hue = e.hue;
    ctx.save();
    ctx.globalAlpha = e.paused ? 0.55 : 1;

    const glow = ctx.createRadialGradient(x, y, r * 0.3, x, y, r * 3.4);
    glow.addColorStop(0, `hsla(${hue},90%,68%,${0.28 + e.progress * 0.2})`);
    glow.addColorStop(1, `hsla(${hue},90%,60%,0)`);
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x, y, r * 3.4, 0, Math.PI * 2); ctx.fill();

    const shell = ctx.createRadialGradient(x - r * 0.3, y - r * 0.4, r * 0.1, x, y, r * 1.1);
    shell.addColorStop(0, `hsla(${hue},80%,90%,.95)`);
    shell.addColorStop(0.55, `hsla(${hue},72%,62%,.75)`);
    shell.addColorStop(1, `hsla(${hue},70%,32%,.45)`);
    ctx.fillStyle = shell;
    ctx.beginPath(); ctx.ellipse(x, y, r * 0.86, r, 0, 0, Math.PI * 2); ctx.fill();

    // the embryo: a tiny curled silhouette that becomes visible as you focus
    ctx.save();
    ctx.translate(x, y + r * 0.08);
    ctx.rotate(Math.sin(this.t * (e.paused ? 0.3 : 1.4)) * 0.4 * e.progress);
    ctx.strokeStyle = `hsla(${hue},60%,22%,${0.15 + e.progress * 0.55})`;
    ctx.lineWidth = r * 0.16;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, r * 0.32, -0.6, Math.PI * 1.15); ctx.stroke();
    ctx.fillStyle = ctx.strokeStyle;
    ctx.beginPath(); ctx.arc(r * 0.26, -r * 0.18, r * 0.12, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // orbiting motes
    for (let i = 0; i < 7; i++) {
      const a = this.t * (e.paused ? 0.2 : 0.9) + (i * Math.PI * 2) / 7;
      const rr = r * (1.55 + 0.15 * Math.sin(this.t * 2 + i));
      ctx.fillStyle = `hsla(${hue},100%,82%,${0.35 + 0.4 * e.progress})`;
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.8, 1.6 * s, 0, Math.PI * 2); ctx.fill();
    }

    // highlight
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.beginPath(); ctx.ellipse(x - r * 0.32, y - r * 0.45, r * 0.16, r * 0.24, -0.5, 0, Math.PI * 2); ctx.fill();

    if (e.chill > 0) {
      ctx.globalAlpha = Math.min(1, e.chill) * 0.75;
      ctx.strokeStyle = 'rgba(210,240,255,.9)';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + this.t;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(a) * r * 1.05, y + Math.sin(a) * r * 1.05);
        ctx.lineTo(x + Math.cos(a) * r * 1.35, y + Math.sin(a) * r * 1.35);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  draw() {
    const ctx = this.ctx;
    const { w, h, dpr } = this;
    const t = this.reduced ? 0 : this.t;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.bg, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // god rays
    ctx.globalCompositeOperation = 'lighter';
    for (const r of this.rays) {
      const a = 0.035 + 0.03 * Math.sin(t * r.sp + r.ph);
      const g = ctx.createLinearGradient(0, 0, 0, h * 0.85);
      g.addColorStop(0, `rgba(170,240,255,${a})`);
      g.addColorStop(1, 'rgba(170,240,255,0)');
      ctx.fillStyle = g;
      const x = r.x + Math.sin(t * 0.1 + r.ph) * 30;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + r.w, 0);
      ctx.lineTo(x + r.w + r.skew, h * 0.85);
      ctx.lineTo(x + r.skew, h * 0.85);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';

    // surface shimmer
    ctx.strokeStyle = 'rgba(190,245,255,.12)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 10) ctx.lineTo(x, 4 + Math.sin(x * 0.02 + t * 1.2) * 3 + Math.sin(x * 0.05 - t) * 2);
    ctx.stroke();

    this.drawPlants(ctx, false);

    for (const p of this.plankton) {
      ctx.fillStyle = `rgba(200,240,255,${(0.15 + 0.25 * Math.sin(t * 1.5 + p.ph) ** 2) * p.z})`;
      ctx.fillRect(p.x, p.y, 1.6 * p.z, 1.6 * p.z);
    }

    for (const p of this.food) {
      const a = Math.min(1, p.life / 2);
      ctx.fillStyle = `rgba(255,178,110,${a})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, 2.6 * this.scale, 0, Math.PI * 2); ctx.fill();
    }

    this.drawEgg(ctx);

    for (const f of this.fish) {
      if (f.highlight > 0 || f === this.selected) {
        const r = f.radius(this) * 1.6;
        const a = f === this.selected ? 0.5 : Math.min(1, f.highlight) * 0.45;
        const g = ctx.createRadialGradient(f.x, f.y, r * 0.2, f.x, f.y, r);
        g.addColorStop(0, `rgba(124,245,225,${a * 0.5})`);
        g.addColorStop(1, 'rgba(124,245,225,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(f.x, f.y, r, 0, Math.PI * 2); ctx.fill();
      }
      f.draw(ctx, this.t, this);
    }

    if (this.selected) {
      const f = this.selected;
      const r = f.radius(this) + 10;
      ctx.save();
      ctx.strokeStyle = 'rgba(124,245,225,.85)';
      ctx.setLineDash([4, 6]);
      ctx.lineDashOffset = -this.t * 20;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(f.x, f.y, r, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }

    for (const b of this.bubbles) {
      ctx.strokeStyle = 'rgba(210,245,255,.45)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.5)';
      ctx.beginPath(); ctx.arc(b.x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.25, 0, Math.PI * 2); ctx.fill();
    }

    for (const p of this.particles) {
      const k = p.life / p.max;
      if (p.type === 'ring') {
        const rr = (1 - k) * 160 * this.scale;
        ctx.strokeStyle = `hsla(${p.hue},100%,80%,${k * 0.7})`;
        ctx.lineWidth = 3 * k;
        ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, Math.PI * 2); ctx.stroke();
      } else {
        ctx.fillStyle = `hsla(${p.hue},100%,78%,${k})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * this.scale, 0, Math.PI * 2); ctx.fill();
      }
    }

    this.drawPlants(ctx, true);
  }
}
