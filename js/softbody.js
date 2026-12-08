'use strict';
/* SoftBody: a jiggly mass-spring mesh cut from a silhouette mask.
   - structural springs give local ripples
   - shape matching (best-fit rigid pose of the rest shape) pulls it back into form
   - fingers pinch nearby nodes toward the touch point and can drag/stretch the body */

const FILLS = {
  mochi: { label: 'Mochi', desc: 'soft & doughy', kShape: 110, kSpring: 380, kd: 18, damp: 14, pinch: 0.58, bulge: 170, stretch: 0.5, dentDecay: 2.4 },
  jelly: { label: 'Jelly', desc: 'wobbly & wet', kShape: 320, kSpring: 1300, kd: 2.5, damp: 2.3, pinch: 0.5, bulge: 260, stretch: 0.4, dentDecay: 4.5 },
  foam: { label: 'Slow-rise', desc: 'sinks in, rises slowly', kShape: 22, kSpring: 70, kd: 20, damp: 16, pinch: 0.62, bulge: 70, stretch: 0.3, dentDecay: 0.9 },
  beads: { label: 'Crunchy', desc: 'bead-filled crackle', kShape: 170, kSpring: 1100, kd: 8, damp: 10, pinch: 0.48, bulge: 130, stretch: 0.3, dentDecay: 3 },
  slime: { label: 'Gooey', desc: 'stretchy & sticky', kShape: 38, kSpring: 260, kd: 5, damp: 5, pinch: 0.6, bulge: 150, stretch: 1.1, dentDecay: 1.4 },
};

class SoftBody {
  constructor(mask, M, G = 22) {
    this.mask = mask; this.M = M; this.G = G;
    const N1 = G + 1;
    const id = new Int16Array(N1 * N1).fill(-1);
    const rx = [], ry = [];
    const node = (i, j) => {
      const k = j * N1 + i;
      if (id[k] < 0) { id[k] = rx.length; rx.push(i / G - 0.5); ry.push(j / G - 0.5); }
      return id[k];
    };
    const sa = [], sb = [], tris = [], seen = new Set();
    const spring = (a, b) => {
      const k = a < b ? a * 4096 + b : b * 4096 + a;
      if (!seen.has(k)) { seen.add(k); sa.push(a); sb.push(b); }
    };
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const x0 = Math.max(0, Math.floor(i * M / G) - 1), x1 = Math.min(M - 1, Math.ceil((i + 1) * M / G) + 1);
      const y0 = Math.max(0, Math.floor(j * M / G) - 1), y1 = Math.min(M - 1, Math.ceil((j + 1) * M / G) + 1);
      let on = false;
      for (let y = y0; y <= y1 && !on; y++) for (let x = x0; x <= x1; x++) {
        if (mask[y * M + x] > 8) { on = true; break; }
      }
      if (!on) continue;
      const a = node(i, j), b = node(i + 1, j), c = node(i, j + 1), d = node(i + 1, j + 1);
      spring(a, b); spring(a, c); spring(b, d); spring(c, d); spring(a, d); spring(b, c);
      tris.push(a, b, d, a, d, c);
    }
    const n = this.n = rx.length;
    this.rx = new Float32Array(rx); this.ry = new Float32Array(ry);
    this.uv = new Float32Array(n * 2);
    this.inside = new Uint8Array(n);
    let mx = 0, my = 0;
    for (let i = 0; i < n; i++) {
      this.uv[i * 2] = rx[i] + 0.5; this.uv[i * 2 + 1] = ry[i] + 0.5;
      const px = Math.min(M - 1, Math.max(0, Math.round((rx[i] + 0.5) * M)));
      const py = Math.min(M - 1, Math.max(0, Math.round((ry[i] + 0.5) * M)));
      this.inside[i] = mask[py * M + px] > 8 ? 1 : 0;
      mx += rx[i]; my += ry[i];
    }
    // centre the rest shape on its own centroid (needed for shape matching)
    this.rcx = mx / n; this.rcy = my / n;
    for (let i = 0; i < n; i++) { this.rx[i] -= this.rcx; this.ry[i] -= this.rcy; }

    this.sa = new Uint16Array(sa); this.sb = new Uint16Array(sb);
    this.sl = new Float32Array(sa.length);
    for (let k = 0; k < sa.length; k++) {
      this.sl[k] = Math.hypot(this.rx[sa[k]] - this.rx[sb[k]], this.ry[sa[k]] - this.ry[sb[k]]);
    }
    this.tris = new Uint16Array(tris);

    this.px = new Float32Array(n); this.py = new Float32Array(n);
    this.vx = new Float32Array(n); this.vy = new Float32Array(n);
    this.fx = new Float32Array(n); this.fy = new Float32Array(n);
    this.gx = new Float32Array(n); this.gy = new Float32Array(n);
    this.dent = new Float32Array(n);
    this.tangled = new Uint8Array(n);
    this.grabs = new Map();
    this.fill = FILLS.mochi;
    this.hx = 0; this.hy = 0; this.size = 300;
    this.cx = 0; this.cy = 0; this.ang = 0;
    this.activity = 0; this.strain = 0;
  }

  setLayout(hx, hy, size) { this.hx = hx; this.hy = hy; this.size = size; }

  // drop the body at its home spot; scale < 1 makes it spring up into shape
  place(scale = 1) {
    const s = this.size * scale;
    this.cx = this.hx + this.rcx * this.size; this.cy = this.hy + this.rcy * this.size; this.ang = 0;
    for (let i = 0; i < this.n; i++) {
      this.px[i] = this.cx + this.rx[i] * s; this.py[i] = this.cy + this.ry[i] * s;
      this.vx[i] = this.vy[i] = 0; this.dent[i] = 0;
    }
    this.grabs.clear();
  }

  // is (x,y) on the squishy? returns the touch point, or null
  hitPoint(x, y) {
    const c = Math.cos(-this.ang), s = Math.sin(-this.ang);
    const dx = (x - this.cx) / this.size, dy = (y - this.cy) / this.size;
    const u = c * dx - s * dy + this.rcx + 0.5, v = s * dx + c * dy + this.rcy + 0.5;
    const M = this.M;
    if (u >= 0 && u < 1 && v >= 0 && v < 1 && this.mask[(v * M | 0) * M + (u * M | 0)] > 8) return { x, y };
    let bd = Infinity;
    for (let i = 0; i < this.n; i++) {
      if (!this.inside[i]) continue;
      const ex = this.px[i] - x, ey = this.py[i] - y, d2 = ex * ex + ey * ey;
      if (d2 < bd) bd = d2;
    }
    const lim = 0.9 / this.G * this.size;
    return bd < lim * lim ? { x, y } : null;
  }

  grab(id, x, y) {
    const sig = this.size * 0.15, inv = 1 / (2 * sig * sig);
    const idx = [], w = [], ox = [], oy = [];
    for (let i = 0; i < this.n; i++) {
      const dx = this.px[i] - x, dy = this.py[i] - y;
      const wi = Math.exp(-(dx * dx + dy * dy) * inv);
      if (wi > 0.03) { idx.push(i); w.push(wi); ox.push(dx); oy.push(dy); }
    }
    this.grabs.set(id, { x0: x, y0: y, x, y, depth: 0, idx, w, ox, oy });
  }

  moveGrab(id, x, y) {
    const g = this.grabs.get(id);
    if (!g) return;
    const dx = x - g.x0, dy = y - g.y0, L = Math.hypot(dx, dy);
    if (L < 1e-3) { g.x = g.x0; g.y = g.y0; return; }
    const max = this.fill.stretch * this.size;
    const k = max * Math.tanh(L / max) / L;   // soft limit on how far it stretches
    g.x = g.x0 + dx * k; g.y = g.y0 + dy * k;
  }

  release(id) { this.grabs.delete(id); }

  // displaced "filling" pushes the surroundings outward
  poke(x, y) {
    const sig2 = this.size * 0.3, J = this.fill.bulge * (this.size / 360);
    for (let i = 0; i < this.n; i++) {
      const dx = this.px[i] - x, dy = this.py[i] - y, d = Math.hypot(dx, dy);
      if (d < 1) continue;
      const q = d / sig2, f = q * Math.exp(0.5 - 0.5 * q * q);
      this.vx[i] += dx / d * J * f; this.vy[i] += dy / d * J * f;
    }
  }

  // leave a touch mark without a finger (used to preview touch effects)
  stamp(x, y, amount = 1) {
    const sig = this.size * 0.15, inv = 1 / (2 * sig * sig);
    for (let i = 0; i < this.n; i++) {
      const dx = this.px[i] - x, dy = this.py[i] - y;
      const v = amount * Math.exp(-(dx * dx + dy * dy) * inv);
      if (v > this.dent[i]) this.dent[i] = v;
    }
  }

  // little outward "boing"
  pulse(k = 2.2) {
    for (let i = 0; i < this.n; i++) {
      this.vx[i] += (this.px[i] - this.cx) * k; this.vy[i] += (this.py[i] - this.cy) * k;
    }
  }

  step(dt, time) {
    const m = this.fill, n = this.n, size = this.size;
    const { px, py, vx, vy, fx, fy, gx, gy, rx, ry, sa, sb, sl } = this;
    const sub = Math.max(1, Math.ceil(dt * 240)), h = dt / sub;
    const damp = Math.exp(-m.damp * h);
    const S = size * (1 + 0.012 * Math.sin(time * 1.7));   // gentle breathing
    const KH = 40, KG = 2600, CG = 24;
    const tx = this.hx + this.rcx * size, ty = this.hy + this.rcy * size;

    // untangle: wild squishing can flip mesh cells inside-out, and springs alone would
    // happily hold them that way. Nodes of flipped triangles drop their springs and get
    // pulled firmly back toward their rest pose until the cell is the right way round.
    const tg = this.tangled, tris = this.tris;
    tg.fill(0);
    for (let t = 0; t < tris.length; t += 3) {
      const a = tris[t], b = tris[t + 1], c = tris[t + 2];
      if ((px[b] - px[a]) * (py[c] - py[a]) - (py[b] - py[a]) * (px[c] - px[a]) <= 0) tg[a] = tg[b] = tg[c] = 1;
    }
    const kFix = Math.max(700, m.kShape * 4);

    for (const g of this.grabs.values()) {
      g.depth = g.depth < 1 ? Math.min(1, g.depth + dt * 9) : Math.min(1.35, g.depth + dt * 0.12);
    }

    for (let s = 0; s < sub; s++) {
      let cx = 0, cy = 0;
      for (let i = 0; i < n; i++) { cx += px[i]; cy += py[i]; }
      cx /= n; cy /= n;
      let A = 0, B = 0;
      for (let i = 0; i < n; i++) {
        const qx = px[i] - cx, qy = py[i] - cy;
        A += rx[i] * qy - ry[i] * qx; B += rx[i] * qx + ry[i] * qy;
      }
      const ang = Math.atan2(A, B);
      const ga = ang * 0.8, co = Math.cos(ga) * S, si = Math.sin(ga) * S;
      const hfx = KH * (tx - cx), hfy = KH * (ty - cy);
      for (let i = 0; i < n; i++) {
        gx[i] = cx + co * rx[i] - si * ry[i];
        gy[i] = cy + si * rx[i] + co * ry[i];
        const ks = tg[i] ? kFix : m.kShape;
        fx[i] = ks * (gx[i] - px[i]) + hfx - (tg[i] ? 30 * vx[i] : 0);
        fy[i] = ks * (gy[i] - py[i]) + hfy - (tg[i] ? 30 * vy[i] : 0);
      }
      for (let k = 0; k < sa.length; k++) {
        const a = sa[k], b = sb[k];
        if (tg[a] || tg[b]) continue;
        const dx = px[b] - px[a], dy = py[b] - py[a];
        const len = Math.sqrt(dx * dx + dy * dy) || 1e-6;
        const rel = ((vx[b] - vx[a]) * dx + (vy[b] - vy[a]) * dy) / len;
        const f = (m.kSpring * (len - sl[k] * size) + m.kd * rel) / len;
        fx[a] += f * dx; fy[a] += f * dy; fx[b] -= f * dx; fy[b] -= f * dy;
      }
      for (const g of this.grabs.values()) {
        const pin = m.pinch * g.depth;
        for (let k = 0; k < g.idx.length; k++) {
          const i = g.idx[k], w = g.w[k], sc = 1 - pin * w;
          fx[i] += KG * w * (g.x + g.ox[k] * sc - px[i]) - CG * w * vx[i];
          fy[i] += KG * w * (g.y + g.oy[k] * sc - py[i]) - CG * w * vy[i];
        }
      }
      for (let i = 0; i < n; i++) {
        vx[i] = (vx[i] + fx[i] * h) * damp; vy[i] = (vy[i] + fy[i] * h) * damp;
        px[i] += vx[i] * h; py[i] += vy[i] * h;
      }
      this.cx = cx; this.cy = cy; this.ang = ang;
    }

    // touch marks fade at the filling's own pace
    const dd = Math.exp(-m.dentDecay * dt);
    for (let i = 0; i < n; i++) this.dent[i] *= dd;
    for (const g of this.grabs.values()) {
      const d = Math.min(1, g.depth);
      for (let k = 0; k < g.idx.length; k++) {
        const v = g.w[k] * d;
        if (v > this.dent[g.idx[k]]) this.dent[g.idx[k]] = v;
      }
    }

    // how much it is wobbling (drives sound) and how far from rest (strain)
    let mvx = 0, mvy = 0;
    for (let i = 0; i < n; i++) { mvx += vx[i]; mvy += vy[i]; }
    mvx /= n; mvy /= n;
    let act = 0, str = 0;
    for (let i = 0; i < n; i++) {
      act += Math.hypot(vx[i] - mvx, vy[i] - mvy);
      str += Math.hypot(px[i] - gx[i], py[i] - gy[i]);
    }
    this.activity = act / n / size;
    this.strain = str / n / size;
    if (!(this.activity < 1e4)) this.place();   // safety net against blow-ups
  }
}
