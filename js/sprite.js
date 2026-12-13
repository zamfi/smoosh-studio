'use strict';
/* Sprite: draws a squishy design (shape, colour, pattern, topping, face) to a canvas.
   Everything is authored in a 512x512 design space and scaled to the requested size. */
const Sprite = (() => {
  const TAU = Math.PI * 2;
  const INK = '#4a2f45';

  // ---------- helpers ----------
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function hexToRgb(h) {
    h = h.replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16);
    return [n >> 16 & 255, n >> 8 & 255, n & 255];
  }
  function toHex(rgb) {
    return '#' + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  }
  function mix(a, b, t) {
    const A = hexToRgb(a), B = hexToRgb(b);
    return toHex([0, 1, 2].map((i) => A[i] + (B[i] - A[i]) * t));
  }
  const lighten = (h, t) => mix(h, '#ffffff', t);
  const darken = (h, t) => mix(h, '#43264f', t);
  function rgba(h, a) { const [r, g, b] = hexToRgb(h); return `rgba(${r},${g},${b},${a})`; }
  function luma(h) { const [r, g, b] = hexToRgb(h); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; }
  function makeCanvas(size) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    return c;
  }

  // ---------- path pieces (all wound the same way so unions never punch holes) ----------
  function ell(cx, cy, rx, ry, rot = 0) {
    const p = new Path2D();
    p.ellipse(cx, cy, rx, ry, rot, 0, TAU);
    p.closePath();
    return p;
  }
  function superEll(cx, cy, rx, ry, n) {
    const p = new Path2D(), e = 2 / n;
    for (let i = 0; i < 96; i++) {
      const t = i / 96 * TAU, c = Math.cos(t), s = Math.sin(t);
      const x = cx + rx * Math.sign(c) * Math.abs(c) ** e;
      const y = cy + ry * Math.sign(s) * Math.abs(s) ** e;
      if (i) p.lineTo(x, y); else p.moveTo(x, y);
    }
    p.closePath();
    return p;
  }
  function roundPoly(pts, r) {
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      area += a[0] * b[1] - b[0] * a[1];
    }
    if (area < 0) pts = pts.slice().reverse();
    const p = new Path2D(), n = pts.length;
    const mid = (A, B) => [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
    const s = mid(pts[n - 1], pts[0]);
    p.moveTo(s[0], s[1]);
    for (let i = 0; i < n; i++) {
      const c = pts[i], nx = mid(c, pts[(i + 1) % n]);
      p.arcTo(c[0], c[1], nx[0], nx[1], r);
      p.lineTo(nx[0], nx[1]);
    }
    p.closePath();
    return p;
  }
  function union(...ps) {
    const p = new Path2D();
    ps.forEach((q) => p.addPath(q));
    return p;
  }
  function heartPath(ctx, x, y, s) {
    ctx.beginPath();
    ctx.moveTo(x, y + s * 0.9);
    ctx.bezierCurveTo(x - s * 1.4, y - s * 0.1, x - s * 0.7, y - s * 1.1, x, y - s * 0.35);
    ctx.bezierCurveTo(x + s * 0.7, y - s * 1.1, x + s * 1.4, y - s * 0.1, x, y + s * 0.9);
    ctx.closePath();
  }
  function starPath(ctx, x, y, R, r, rot = 0, n = 5) {
    ctx.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const a = rot - Math.PI / 2 + i * Math.PI / n, q = i % 2 ? r : R;
      const px = x + Math.cos(a) * q, py = y + Math.sin(a) * q;
      if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    }
    ctx.closePath();
  }

  // ---------- shapes ----------
  // ice cream: a scoop with a wavy skirt, sitting on a cone
  const scoopPath = () => union(ell(256, 192, 152, 146), ell(150, 300, 46, 34), ell(222, 316, 48, 36), ell(292, 316, 48, 36), ell(362, 300, 46, 34));
  const conePath = () => roundPoly([[122, 296], [390, 296], [256, 492]], 16);
  // layer cake: frosting that drips over the edge, sponge layers below, a cherry on top
  const cakeCap = () => union(superEll(256, 190, 180, 62, 3), ell(112, 252, 30, 38), ell(184, 258, 32, 54), ell(256, 250, 32, 34), ell(328, 260, 32, 58), ell(400, 252, 30, 40));
  const cakeSide = () => roundPoly([[90, 190], [422, 190], [422, 474], [90, 474]], 34);
  const cherryPath = () => ell(256, 96, 40, 40);
  // dumpling: a plump half-moon with a row of pinched pleats along the top
  const PLEATS = [-158, -135, -112, -90, -68, -45, -22].map((a) => a * Math.PI / 180);
  const dumplingPath = () => union(ell(256, 320, 200, 136),
    ...PLEATS.map((a) => ell(256 + 188 * Math.cos(a), 320 + 128 * Math.sin(a), 36, 36)));
  // boba tea: a cup of tea with a domed lid, a fat straw and pearls at the bottom
  const bobaCup = () => roundPoly([[122, 176], [390, 176], [356, 472], [156, 472]], 30);
  const bobaRim = () => roundPoly([[104, 164], [408, 164], [408, 198], [104, 198]], 14);
  const bobaDome = () => ell(256, 180, 140, 70);
  const bobaStraw = () => roundPoly([[300, 36], [342, 50], [286, 196], [244, 182]], 9);
  // rainbow: an arch standing on two little clouds
  const rainbowArch = () => {
    const p = new Path2D();
    p.moveTo(60, 404); p.lineTo(60, 346);
    p.arc(256, 346, 196, Math.PI, TAU);
    p.lineTo(452, 404); p.lineTo(336, 404); p.lineTo(336, 346);
    p.arc(256, 346, 80, TAU, Math.PI, true);
    p.lineTo(176, 404);
    p.closePath();
    return p;
  };
  const cloudPuff = (m) => [ell(m(74), 420, 40, 34), ell(m(118), 396, 50, 46), ell(m(166), 418, 44, 38), ell(m(120), 434, 70, 28)];
  const rainbowClouds = () => union(...cloudPuff((x) => x), ...cloudPuff((x) => 512 - x));
  const RAINBOW = ['#ff8fa3', '#ffb877', '#ffe57a', '#a4e6a2', '#8fd0ff', '#c3a6ff'];
  // sushi: a slice of fish draped over a block of rice
  const sushiRice = () => superEll(256, 356, 184, 106, 3.2);
  const sushiFish = () => union(superEll(256, 236, 206, 88, 2.6), ell(78, 268, 38, 56), ell(434, 268, 38, 56));
  // Paints a part that keeps its own colours (cone, rice…) on a separate canvas, lets the
  // coloured part in `front` cast a shadow on it, then cuts `front` out so it sits on top.
  function behind(ctx, size, front, shadow, paint) {
    const k = size / 512, c = makeCanvas(size), o = c.getContext('2d');
    o.scale(k, k);
    paint(o);
    o.globalCompositeOperation = 'source-atop';
    o.shadowColor = shadow; o.shadowBlur = 14 * k; o.shadowOffsetY = 9 * k;
    o.fill(front);
    o.shadowColor = 'transparent';
    o.globalCompositeOperation = 'destination-out';
    o.fill(front);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(c, 0, 0);
    ctx.restore();
  }
  // cupcake: a swirl of frosting in three tiers, a cherry, and a pleated paper case
  const cupcakeFrosting = () => union(ell(256, 270, 176, 62), ell(256, 196, 132, 56), ell(256, 132, 84, 48));
  const cupcakeCase = () => roundPoly([[112, 296], [400, 296], [356, 472], [156, 472]], 22);
  // a glossy red cherry with a soft shadow under it (k = canvas pixels per design unit)
  function paintCherry(o, x, y, r, k) {
    const g = o.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r * 1.1);
    g.addColorStop(0, '#ff8a9c'); g.addColorStop(0.5, '#ea2c50'); g.addColorStop(1, '#b4123a');
    o.save();
    o.shadowColor = 'rgba(120,30,60,.35)'; o.shadowBlur = 10 * k; o.shadowOffsetY = 6 * k;
    o.fillStyle = g;
    o.beginPath(); o.arc(x, y, r, 0, TAU); o.fill();
    o.shadowColor = 'transparent';
    o.fillStyle = 'rgba(255,255,255,.8)';
    o.beginPath(); o.ellipse(x - r * 0.35, y - r * 0.45, r * 0.25, r * 0.15, -0.6, 0, TAU); o.fill();
    o.restore();
  }
  const earPink = (d) => mix(d.color, '#ff8fb3', 0.6);
  const SHAPES = {
    mochi: {
      label: 'Mochi',
      build: () => superEll(256, 284, 200, 172, 2.6),
      face: { y: 282, gap: 64, s: 1 }, hl: [168, 186], top: 112, bot: 456,
    },
    bunny: {
      label: 'Bunny',
      build: () => union(ell(256, 322, 174, 140), ell(184, 128, 46, 112, -0.14), ell(328, 128, 46, 112, 0.14)),
      face: { y: 316, gap: 60, s: 0.95 }, hl: [158, 256], top: 18, bot: 462,
      deco(ctx, d) {
        ctx.fillStyle = earPink(d);
        ctx.fill(ell(184, 124, 20, 72, -0.14));
        ctx.fill(ell(328, 124, 20, 72, 0.14));
      },
    },
    cat: {
      label: 'Kitty',
      build: () => union(
        superEll(256, 310, 192, 152, 2.4),
        roundPoly([[82, 268], [96, 86], [236, 170]], 22),
        roundPoly([[430, 268], [416, 86], [276, 170]], 22)),
      face: { y: 306, gap: 68, s: 1 }, hl: [172, 222], top: 86, bot: 462,
      deco(ctx, d) {
        ctx.fillStyle = earPink(d);
        ctx.fill(roundPoly([[114, 222], [114, 126], [194, 178]], 12));
        ctx.fill(roundPoly([[398, 222], [398, 126], [318, 178]], 12));
      },
    },
    bear: {
      label: 'Bear',
      build: () => union(ell(256, 312, 186, 156), ell(116, 170, 64, 64), ell(396, 170, 64, 64)),
      face: { y: 290, gap: 74, s: 1, my: 344 }, hl: [176, 218], top: 106, bot: 468,
      deco(ctx, d) {
        ctx.fillStyle = lighten(d.color, 0.45);
        ctx.fill(ell(116, 170, 34, 34));
        ctx.fill(ell(396, 170, 34, 34));
        ctx.fillStyle = lighten(d.color, 0.55);
        ctx.fill(ell(256, 352, 76, 56));
      },
    },
    frog: {
      label: 'Froggy',
      build: () => union(ell(256, 326, 200, 138), ell(158, 196, 70, 70), ell(354, 196, 70, 70)),
      face: { y: 196, gap: 98, s: 1.05, my: 338, bx: 132, by: 324 }, darkEyes: true,
      hl: [112, 296], top: 126, bot: 464,
      deco(ctx, d) {
        ctx.fillStyle = rgba(lighten(d.color, 0.5), 0.7);
        ctx.fill(ell(256, 420, 120, 60));
        ctx.fillStyle = '#ffffff';
        ctx.fill(ell(158, 196, 46, 46));
        ctx.fill(ell(354, 196, 46, 46));
      },
    },
    star: {
      label: 'Star',
      build: () => {
        const pts = [];
        for (let i = 0; i < 10; i++) {
          const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? 126 : 228;
          pts.push([256 + Math.cos(a) * q, 278 + Math.sin(a) * q]);
        }
        return roundPoly(pts, 36);
      },
      face: { y: 270, gap: 48, s: 0.85 }, hl: [212, 190], top: 50, bot: 462,
    },
    heart: {
      label: 'Heart',
      build: () => {
        const p = new Path2D();
        p.moveTo(256, 170);
        p.bezierCurveTo(256, 110, 190, 62, 132, 62);
        p.bezierCurveTo(60, 62, 40, 130, 40, 180);
        p.bezierCurveTo(40, 290, 160, 370, 256, 452);
        p.bezierCurveTo(352, 370, 472, 290, 472, 180);
        p.bezierCurveTo(472, 130, 452, 62, 380, 62);
        p.bezierCurveTo(322, 62, 256, 110, 256, 170);
        p.closePath();
        return p;
      },
      face: { y: 216, gap: 68, s: 1 }, hl: [126, 132], top: 62, bot: 452,
    },
    cloud: {
      label: 'Cloud',
      build: () => union(superEll(256, 350, 186, 82, 3), ell(160, 300, 84, 84), ell(250, 236, 112, 112), ell(352, 290, 88, 88)),
      face: { y: 318, gap: 60, s: 0.95 }, hl: [204, 196], top: 124, bot: 432,
    },
    ghost: {
      label: 'Boo',
      build: () => {
        const p = new Path2D();
        p.moveTo(96, 424);
        p.lineTo(96, 250);
        p.arc(256, 250, 160, Math.PI, 0);
        p.lineTo(416, 424);
        for (let i = 0; i < 5; i++) {
          const x1 = 416 - 64 * i;
          p.quadraticCurveTo(x1 - 32, i % 2 === 0 ? 478 : 388, x1 - 64, 424);
        }
        p.closePath();
        return p;
      },
      face: { y: 238, gap: 54, s: 1 }, hl: [176, 156], top: 90, bot: 455,
    },
    donut: {
      label: 'Donut',
      build: () => {
        const p = new Path2D();
        p.arc(256, 270, 205, 0, TAU);
        p.closePath();
        p.moveTo(316, 270);
        p.arc(256, 270, 60, 0, TAU, true);
        p.closePath();
        return p;
      },
      face: { y: 386, gap: 46, s: 0.72, my: 410 }, hl: [140, 160], top: 65, bot: 475, drip: 0.52,
    },
    cone: {
      label: 'Ice cream',
      build: () => union(scoopPath(), conePath()),
      face: { y: 198, gap: 56, s: 0.95 }, hl: [184, 112], top: 46, bot: 490, drip: 0.2,
      // The colour, pattern and topping belong to the scoop; the cone is always waffle.
      // It is painted on its own canvas so the scoop can be cut out of it cleanly.
      over(ctx, d, size) {
        const k = size / 512, c = makeCanvas(size), o = c.getContext('2d');
        const cone = conePath(), scoop = scoopPath();
        o.scale(k, k);
        const g = o.createLinearGradient(122, 0, 390, 0);
        g.addColorStop(0, '#f6cf90'); g.addColorStop(1, '#dfa558');
        o.fillStyle = g;
        o.fill(cone);
        o.save();
        o.clip(cone);
        o.fillStyle = 'rgba(160,98,38,.42)';
        for (const a of [0.62, -0.62]) {
          o.save(); o.translate(256, 390); o.rotate(a);
          for (let x = -300; x <= 300; x += 30) o.fillRect(x, -300, 5, 600);
          o.restore();
        }
        o.restore();
        o.globalCompositeOperation = 'source-atop';      // the scoop's shadow falls on the cone
        o.shadowColor = 'rgba(110,60,20,.4)'; o.shadowBlur = 16 * k; o.shadowOffsetY = 10 * k;
        o.fill(scoop);
        o.shadowColor = 'transparent';
        o.globalCompositeOperation = 'destination-out';  // the scoop sits in front of the cone
        o.fill(scoop);
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(c, 0, 0);
        ctx.restore();
      },
    },
    cake: {
      label: 'Cake',
      build: () => union(cakeCap(), cakeSide(), cherryPath()),
      face: { y: 364, gap: 58, s: 0.85 }, lightFace: true, hl: [150, 166], top: 56, bot: 474, drip: 0.26,
      // The colour, pattern and topping belong to the frosting. The sponge, its filling
      // and the cherry are painted over it, with the frosting cut back out in front.
      over(ctx, d, size) {
        const k = size / 512, c = makeCanvas(size), o = c.getContext('2d');
        const side = cakeSide(), cap = cakeCap();
        o.scale(k, k);
        const g = o.createLinearGradient(90, 0, 422, 0);
        g.addColorStop(0, '#fce8bd'); g.addColorStop(1, '#efcc8e');
        o.fillStyle = g;
        o.fill(side);
        o.save();
        o.clip(side);
        const r = mulberry32(d.seed + 5);                // crumbs, kept off the face
        o.fillStyle = 'rgba(176,118,50,.3)';
        for (let i = 0; i < 90; i++) {
          const x = 96 + r() * 320, y = 250 + r() * 220, w = 2 + r() * 3, a = r() * 3;
          if (Math.abs(x - 256) < 104 && y > 338 && y < 412) continue;
          o.beginPath(); o.ellipse(x, y, w, w * 0.7, a, 0, TAU); o.fill();
        }
        for (const y of [316, 416]) {                    // two stripes of filling
          o.fillStyle = 'rgba(150,90,40,.22)'; o.fillRect(80, y + 4, 352, 14);
          o.fillStyle = lighten(d.color, 0.1); o.fillRect(80, y, 352, 14);
          o.fillStyle = 'rgba(255,255,255,.4)'; o.fillRect(80, y + 2, 352, 3);
        }
        o.restore();
        o.globalCompositeOperation = 'source-atop';      // the frosting's shadow falls on the sponge
        o.shadowColor = 'rgba(120,70,25,.38)'; o.shadowBlur = 14 * k; o.shadowOffsetY = 9 * k;
        o.fill(cap);
        o.shadowColor = 'transparent';
        o.globalCompositeOperation = 'destination-out';  // the frosting sits in front of the sponge
        o.fill(cap);
        o.globalCompositeOperation = 'source-over';      // and the cherry sits on the frosting
        paintCherry(o, 256, 96, 40, k);
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(c, 0, 0);
        ctx.restore();
      },
    },
    dumpling: {
      label: 'Dumpling',
      build: dumplingPath,
      face: { y: 348, gap: 62, s: 1 }, hl: [134, 292], top: 156, bot: 456, drip: 0.24,
      // The folds are drawn over the pattern and topping so the pleats always show:
      // a seam where the wrapper is pinched shut, and a crease running up between each pleat.
      over(ctx, d) {
        const fold = rgba(darken(d.color, 0.6), 0.3), lit = 'rgba(255,255,255,.5)';
        ctx.save();
        ctx.lineCap = 'round';
        const crease = (x0, y0, x1, y1, w) => {
          const bend = x0 < 256 ? 0.12 : -0.12;          // each side bows outwards, like a fan
          const mx = (x0 + x1) / 2 + (y1 - y0) * bend, my = (y0 + y1) / 2 - (x1 - x0) * bend;
          ctx.lineWidth = w;
          ctx.strokeStyle = lit;
          ctx.beginPath(); ctx.moveTo(x0 + 4, y0 + 3); ctx.quadraticCurveTo(mx + 4, my + 3, x1 + 4, y1 + 3); ctx.stroke();
          ctx.strokeStyle = fold;
          ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(mx, my, x1, y1); ctx.stroke();
        };
        for (let i = 0; i < PLEATS.length - 1; i++) {
          const v = (PLEATS[i] + PLEATS[i + 1]) / 2, w = v + (-Math.PI / 2 - v) * 0.1;   // lean in towards the middle
          crease(256 + 197 * Math.cos(v), 320 + 133 * Math.sin(v), 256 + 166 * Math.cos(w), 338 + 98 * Math.sin(w), 5);
        }
        ctx.lineWidth = 5;
        ctx.strokeStyle = lit;
        ctx.beginPath(); ctx.ellipse(256, 344, 168, 100, 0, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
        ctx.strokeStyle = fold;
        ctx.lineWidth = 6;
        ctx.beginPath(); ctx.ellipse(256, 338, 168, 100, 0, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
        ctx.restore();
      },
    },
    boba: {
      label: 'Boba tea',
      build: () => union(bobaCup(), bobaRim(), bobaDome(), bobaStraw()),
      face: { y: 296, gap: 54, s: 0.95 }, hl: [172, 252], top: 110, bot: 472, drip: 0.33,
      // The colour is the tea (a topping floats on it like foam). Painted over it:
      // the straw, the clear dome, the lid's rim and the pearls sunk to the bottom.
      over(ctx, d, size) {
        const k = size / 512, straw = bobaStraw();
        ctx.save();
        ctx.fillStyle = moodColor(d.color);
        ctx.fill(straw);
        ctx.save();                                       // candy stripes round the straw
        ctx.clip(straw);
        ctx.translate(293, 116); ctx.rotate(Math.atan2(-146, 56) + 0.5);
        ctx.fillStyle = 'rgba(255,255,255,.55)';
        for (let x = -120; x <= 120; x += 34) ctx.fillRect(x, -80, 14, 160);
        ctx.restore();
        ctx.save();                                       // the dome is clear plastic: milky, with a glint
        ctx.beginPath(); ctx.rect(0, 0, 512, 166); ctx.clip();
        ctx.fillStyle = 'rgba(255,255,255,.6)';
        ctx.fill(bobaDome());
        ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 6; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.ellipse(256, 180, 118, 52, 0, Math.PI * 1.12, Math.PI * 1.36); ctx.stroke();
        ctx.restore();
        ctx.shadowColor = 'rgba(70,30,50,.28)'; ctx.shadowBlur = 9 * k; ctx.shadowOffsetY = 6 * k;
        ctx.fillStyle = '#fffaf5';
        ctx.fill(bobaRim());
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = 'rgba(190,160,175,.35)';
        ctx.fillRect(104, 188, 304, 10);
        ctx.clip(bobaCup());                              // pearls
        const r = mulberry32(d.seed + 23);
        const pearl = (x, y) => {
          x += (r() - 0.5) * 12; y += (r() - 0.5) * 10;
          ctx.fillStyle = '#3d2530';
          ctx.beginPath(); ctx.arc(x, y, 16, 0, TAU); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,.45)';
          ctx.beginPath(); ctx.arc(x - 5, y - 6, 4.5, 0, TAU); ctx.fill();
        };
        for (const x of [216, 256, 298]) pearl(x, 394);
        for (const x of [196, 236, 276, 316]) pearl(x, 420);
        for (const x of [176, 216, 256, 296, 336]) pearl(x, 448);
        ctx.restore();
      },
    },
    rainbow: {
      label: 'Rainbow',
      build: () => union(rainbowArch(), rainbowClouds()),
      face: { y: 207, gap: 50, s: 0.85 }, lightFace: true, hl: [128, 264], top: 352, bot: 462, drip: 0.2,
      // The colour, pattern and topping belong to the clouds; the arch is always a rainbow.
      over(ctx, d, size) {
        behind(ctx, size, rainbowClouds(), 'rgba(90,70,130,.3)', (o) => {
          o.save();
          o.clip(rainbowArch());
          const w = (196 - 80) / RAINBOW.length;
          o.lineWidth = w + 1.5;
          RAINBOW.forEach((col, i) => {
            const rad = 196 - (i + 0.5) * w;
            o.strokeStyle = col;
            o.beginPath();
            o.moveTo(256 - rad, 410); o.lineTo(256 - rad, 346);
            o.arc(256, 346, rad, Math.PI, TAU);
            o.lineTo(256 + rad, 410);
            o.stroke();
          });
          o.restore();
        });
      },
    },
    sushi: {
      label: 'Sushi',
      build: () => union(sushiRice(), sushiFish()),
      face: { y: 384, gap: 58, s: 0.9 }, lightFace: true, hl: [150, 198], top: 148, bot: 462, drip: 0.22,
      // The colour, pattern and topping belong to the fish; the rice is always rice.
      deco(ctx) {                                         // pale stripes of fat across the fish
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,.42)'; ctx.lineWidth = 10; ctx.lineCap = 'round';
        for (let x = 96; x <= 500; x += 68) {
          ctx.beginPath(); ctx.moveTo(x, 140); ctx.quadraticCurveTo(x + 8, 240, x - 46, 334); ctx.stroke();
        }
        ctx.restore();
      },
      over(ctx, d, size) {
        behind(ctx, size, sushiFish(), 'rgba(110,70,60,.32)', (o) => {
          const rice = sushiRice();
          const g = o.createLinearGradient(0, 250, 0, 462);
          g.addColorStop(0, '#fffdf7'); g.addColorStop(1, '#f1eadc');
          o.fillStyle = g;
          o.fill(rice);
          o.save();
          o.clip(rice);
          const r = mulberry32(d.seed + 31);              // grains of rice, kept off the face
          o.fillStyle = 'rgba(255,255,255,.95)'; o.strokeStyle = 'rgba(176,160,132,.45)'; o.lineWidth = 1.6;
          for (let i = 0; i < 90; i++) {
            const x = 76 + r() * 360, y = 300 + r() * 160, a = r() * 3;
            if (Math.abs(x - 256) < 106 && y > 352 && y < 434) continue;
            o.beginPath(); o.ellipse(x, y, 10, 5.5, a, 0, TAU); o.fill(); o.stroke();
          }
          o.restore();
        });
      },
    },
    cupcake: {
      label: 'Cupcake',
      build: () => union(cupcakeFrosting(), cupcakeCase(), ell(256, 78, 34, 34)),
      face: { y: 392, gap: 56, s: 0.9 }, lightFace: true, hl: [150, 240], top: 44, bot: 472, drip: 0.2,
      // The colour, pattern and topping belong to the frosting. The paper case is always
      // a pale colour from the other side of the colour wheel, so the face stays readable.
      over(ctx, d, size) {
        const k = size / 512;
        const fold = rgba(darken(d.color, 0.6), 0.28);
        ctx.save();                                       // a crease under each tier of the swirl
        ctx.lineCap = 'round';
        for (const [cy, rx, ry] of [[196, 132, 56], [132, 84, 48]]) {
          ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 5;
          ctx.beginPath(); ctx.ellipse(256, cy + 6, rx, ry, 0, Math.PI * 0.16, Math.PI * 0.84); ctx.stroke();
          ctx.strokeStyle = fold; ctx.lineWidth = 6;
          ctx.beginPath(); ctx.ellipse(256, cy, rx, ry, 0, Math.PI * 0.14, Math.PI * 0.86); ctx.stroke();
        }
        ctx.restore();
        const paper = lighten(moodColor(d.color), 0.38);
        behind(ctx, size, cupcakeFrosting(), 'rgba(90,50,80,.32)', (o) => {
          const wrap = cupcakeCase();
          const g = o.createLinearGradient(112, 0, 400, 0);
          g.addColorStop(0, lighten(paper, 0.3)); g.addColorStop(1, paper);
          o.fillStyle = g;
          o.fill(wrap);
          o.save();
          o.clip(wrap);
          o.fillStyle = rgba(darken(paper, 0.5), 0.16);   // pleats, fanning out towards the top
          for (let i = 0; i < 12; i += 2) {
            o.beginPath();
            o.moveTo(112 + i * 24, 290); o.lineTo(112 + (i + 1) * 24, 290);
            o.lineTo(156 + (i + 1) * 16.67, 476); o.lineTo(156 + i * 16.67, 476);
            o.closePath(); o.fill();
          }
          o.restore();
        });
        ctx.save();
        paintCherry(ctx, 256, 78, 34, k);
        ctx.restore();
      },
    },
  };

  const COLORS = [
    '#ffc6dc', '#ff9fb8', '#ff8f8f', '#ffb38a', '#ffe08a', '#fff4c9', '#c9f0a8', '#a8ecd0',
    '#a8dcff', '#b9b8ff', '#dcb8ff', '#ffffff', '#f2cf9c', '#b98a68', '#8a7fd6', '#5b5a8c',
  ];
  const PATTERNS = ['none', 'dots', 'stripes', 'sprinkles', 'hearts', 'stars', 'glitter', 'rainbow', 'marble', 'galaxy'];
  const TOPPINGS = {
    none: null,
    cream: { color: '#fffaf2' },
    strawberry: { color: '#ff8fb5' },
    choco: { color: '#7b4a34' },
    honey: { color: '#ffc04d', alpha: 0.85 },
    mint: { color: '#9ee8cf' },
  };
  const EYES = ['dot', 'sparkle', 'happy', 'sleepy', 'wink', 'heart'];
  const MOUTHS = ['smile', 'cat', 'open', 'tongue', 'tiny', 'none'];
  const BLUSH = ['rosy', 'lines', 'freckles', 'none'];
  // what happens under your finger when you press (id is the shader's effect number)
  const MAGIC = {
    glow: { label: 'Glow', id: 1 },
    rainbow: { label: 'Rainbow', id: 2 },
    mood: { label: 'Mood ring', id: 3 },
    hearts: { label: 'Hearts', id: 4 },
    galaxy: { label: 'Galaxy', id: 5 },
    blush: { label: 'Blush', id: 6 },
  };

  // ---------- patterns ----------
  function scatter(r, n) {
    const pts = [], g = Math.ceil(Math.sqrt(n)), c = 512 / g;
    for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) {
      pts.push([(i + 0.15 + r() * 0.7) * c, (j + 0.15 + r() * 0.7) * c]);
    }
    return pts;
  }
  function sparkle(ctx, x, y, s) {
    ctx.beginPath();
    ctx.moveTo(x, y - s);
    ctx.quadraticCurveTo(x, y, x + s, y);
    ctx.quadraticCurveTo(x, y, x, y + s);
    ctx.quadraticCurveTo(x, y, x - s, y);
    ctx.quadraticCurveTo(x, y, x, y - s);
    ctx.fill();
  }
  function drawPattern(ctx, d, sh, layer) {
    const r = mulberry32(d.seed + 11);
    // keep scattered bits off the face so it stays readable
    const f = sh.face, fmy = f.my || f.y + 32 * f.s;
    const clear = ([x, y]) => !(Math.abs(x - 256) < f.gap + 36 * f.s && y > f.y - 30 * f.s && y < fmy + 24 * f.s);
    const pale = luma(d.color) > 0.85;
    const accent = pale ? '#ffb3cf' : '#ffffff';
    const p = d.pattern;
    const onTop = p === 'sprinkles' || p === 'glitter';
    if ((layer === 'top') !== onTop) return;
    ctx.save();
    if (p === 'dots') {
      ctx.fillStyle = rgba(accent, 0.6);
      for (let j = 0; j < 11; j++) for (let i = 0; i < 11; i++) {
        ctx.beginPath();
        ctx.arc(i * 56 + (j % 2 ? 28 : 0) - 10, j * 50 - 6, 13, 0, TAU);
        ctx.fill();
      }
    } else if (p === 'stripes') {
      ctx.translate(256, 256); ctx.rotate(-0.5);
      ctx.fillStyle = rgba(accent, 0.45);
      for (let i = -9; i < 10; i++) ctx.fillRect(-400, i * 52, 800, 22);
    } else if (p === 'sprinkles') {
      const cols = ['#ff5f9a', '#ffd23f', '#5cc8ff', '#9a6bff', '#55e0a0', '#ffffff'];
      ctx.lineCap = 'round'; ctx.lineWidth = 8;
      for (const [x, y] of scatter(r, 90).filter(clear)) {
        const a = r() * TAU;
        ctx.strokeStyle = cols[r() * cols.length | 0];
        ctx.beginPath();
        ctx.moveTo(x - Math.cos(a) * 10, y - Math.sin(a) * 10);
        ctx.lineTo(x + Math.cos(a) * 10, y + Math.sin(a) * 10);
        ctx.stroke();
      }
    } else if (p === 'hearts') {
      for (const [x, y] of scatter(r, 36).filter(clear)) {
        ctx.fillStyle = r() < 0.5 ? rgba('#ff5f8f', 0.75) : rgba(accent, 0.8);
        ctx.save(); ctx.translate(x, y); ctx.rotate((r() - 0.5) * 0.8);
        heartPath(ctx, 0, 0, 12 + r() * 8); ctx.fill(); ctx.restore();
      }
    } else if (p === 'stars') {
      for (const [x, y] of scatter(r, 36).filter(clear)) {
        ctx.fillStyle = r() < 0.6 ? rgba('#fff3a0', 0.95) : rgba('#ffffff', 0.85);
        const s = 11 + r() * 9;
        starPath(ctx, x, y, s, s * 0.48, r() * TAU); ctx.fill();
      }
    } else if (p === 'glitter') {
      for (let i = 0; i < 220; i++) {
        ctx.fillStyle = rgba(r() < 0.3 ? '#fff3a0' : '#ffffff', 0.35 + r() * 0.6);
        ctx.beginPath(); ctx.arc(r() * 512, r() * 512, 1 + r() * 2.6, 0, TAU); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,.95)';
      for (const [x, y] of scatter(r, 25)) sparkle(ctx, x, y, 7 + r() * 9);
    } else if (p === 'rainbow') {
      const g = ctx.createLinearGradient(0, 40, 0, 470);
      ['#ff9aa2', '#ffcf9a', '#fff59a', '#b5f0b0', '#9ad8ff', '#c9a8ff'].forEach((c, i) => g.addColorStop(i / 5, c));
      ctx.globalAlpha = 0.9; ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 512);
    } else if (p === 'marble') {
      ctx.lineCap = 'round';
      for (let i = 0; i < 9; i++) {
        ctx.strokeStyle = i % 3 === 2 ? rgba(darken(d.color, 0.5), 0.14) : rgba(accent, 0.3);
        ctx.lineWidth = 14 + r() * 34;
        let y = -20 + i * 62 + r() * 30;
        ctx.beginPath(); ctx.moveTo(-30, y);
        for (let x = 60; x <= 560; x += 110) {
          const ny = y + (r() - 0.5) * 120;
          ctx.bezierCurveTo(x - 70, y + (r() - 0.5) * 90, x - 40, ny + (r() - 0.5) * 90, x, ny);
          y = ny;
        }
        ctx.stroke();
      }
    } else if (p === 'galaxy') {
      const g = ctx.createLinearGradient(60, 40, 440, 480);
      g.addColorStop(0, '#2a1a5e'); g.addColorStop(0.5, '#6b3fa0'); g.addColorStop(1, '#e56fb0');
      ctx.globalAlpha = 0.93; ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 512);
      ctx.globalAlpha = 1;
      for (let i = 0; i < 130; i++) {
        ctx.fillStyle = rgba('#ffffff', 0.3 + r() * 0.7);
        ctx.beginPath(); ctx.arc(r() * 512, r() * 512, 0.8 + r() * 2.2, 0, TAU); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      for (const [x, y] of scatter(r, 12)) sparkle(ctx, x, y, 6 + r() * 8);
    }
    ctx.restore();
  }

  // ---------- topping ----------
  function drawTopping(ctx, d, sh) {
    const T = TOPPINGS[d.topping];
    if (!T) return;
    const r = mulberry32(d.seed + 77);
    const y0 = sh.top + (sh.bot - sh.top) * (sh.drip || 0.3);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-20, -20);
    ctx.lineTo(-20, y0);
    let x = -20, i = 0;
    while (x < 532) {
      const w = 34 + r() * 30;
      const depth = i % 2 ? 22 + r() * 70 : -6 + r() * 12;
      ctx.bezierCurveTo(x + w * 0.1, y0 + depth * 1.25, x + w * 0.9, y0 + depth * 1.25, x + w, y0);
      x += w; i++;
    }
    ctx.lineTo(540, -20);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, sh.top, 0, y0 + 80);
    g.addColorStop(0, lighten(T.color, 0.25));
    g.addColorStop(1, T.color);
    ctx.globalAlpha = T.alpha || 1;
    ctx.shadowColor = 'rgba(60,20,50,.22)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 5;
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
  }

  // ---------- face ----------
  function drawFace(ctx, d, sh) {
    const f = sh.face, s = f.s, x = 256, y = f.y, gap = f.gap;
    // a face that sits on something pale (cake sponge) keeps dark ink whatever the colour
    const dark = !sh.lightFace && (luma(d.color) < 0.42 || d.pattern === 'galaxy');
    const ink = dark ? '#fff7f2' : INK;
    const eyeInk = sh.darkEyes ? INK : ink;
    const shine = eyeInk === INK ? '#ffffff' : '#5b3a66';
    const my = f.my || y + 32 * s;
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';

    // cheeks
    const bx = f.bx || gap + 32 * s, by = f.by || y + 24 * s;
    for (const side of [-1, 1]) {
      const cx = x + side * bx;
      if (d.blush === 'rosy') {
        ctx.fillStyle = 'rgba(255,90,130,.42)';
        ctx.beginPath(); ctx.ellipse(cx, by, 20 * s, 12 * s, 0, 0, TAU); ctx.fill();
      } else if (d.blush === 'lines') {
        ctx.strokeStyle = 'rgba(255,80,125,.7)'; ctx.lineWidth = 3.5 * s;
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath();
          ctx.moveTo(cx + i * 9 * s + 4 * s, by - 7 * s);
          ctx.lineTo(cx + i * 9 * s - 4 * s, by + 7 * s);
          ctx.stroke();
        }
      } else if (d.blush === 'freckles') {
        ctx.fillStyle = dark ? 'rgba(255,255,255,.6)' : 'rgba(150,80,60,.5)';
        for (const [ox, oy] of [[-9, 0], [0, -6], [9, 1]]) {
          ctx.beginPath(); ctx.arc(cx + ox * s, by + oy * s, 2.6 * s, 0, TAU); ctx.fill();
        }
      }
    }

    // eyes
    for (const side of [-1, 1]) {
      const ex = x + side * gap;
      let type = d.eyes;
      if (type === 'wink') type = side < 0 ? 'sparkle' : 'happy';
      ctx.fillStyle = eyeInk; ctx.strokeStyle = eyeInk; ctx.lineWidth = 5.5 * s;
      if (type === 'dot') {
        ctx.beginPath(); ctx.ellipse(ex, y, 9.5 * s, 12 * s, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = shine;
        ctx.beginPath(); ctx.arc(ex - 3 * s, y - 4.5 * s, 3.2 * s, 0, TAU); ctx.fill();
      } else if (type === 'sparkle') {
        ctx.beginPath(); ctx.arc(ex, y, 17 * s, 0, TAU); ctx.fill();
        ctx.fillStyle = shine;
        ctx.beginPath(); ctx.arc(ex - 5.5 * s, y - 6 * s, 6 * s, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(ex + 6 * s, y + 6.5 * s, 3 * s, 0, TAU); ctx.fill();
      } else if (type === 'happy') {
        ctx.beginPath(); ctx.arc(ex, y + 6 * s, 14 * s, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
      } else if (type === 'sleepy') {
        ctx.beginPath(); ctx.arc(ex, y - 5 * s, 14 * s, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
        ctx.lineWidth = 3.5 * s;
        ctx.beginPath();
        ctx.moveTo(ex + side * 12 * s, y + 3 * s);
        ctx.lineTo(ex + side * 19 * s, y + 7 * s);
        ctx.stroke();
      } else if (type === 'heart') {
        ctx.fillStyle = '#ff4d7d';
        heartPath(ctx, ex, y, 15 * s); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.85)';
        ctx.beginPath(); ctx.arc(ex - 6 * s, y - 5 * s, 3 * s, 0, TAU); ctx.fill();
      }
    }

    // mouth
    ctx.strokeStyle = ink; ctx.fillStyle = ink; ctx.lineWidth = 4.5 * s;
    if (d.mouth === 'smile') {
      ctx.beginPath(); ctx.arc(x, my - 7 * s, 11 * s, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
    } else if (d.mouth === 'cat') {
      ctx.beginPath(); ctx.arc(x - 8 * s, my - 4 * s, 8 * s, Math.PI * 0.05, Math.PI * 0.95); ctx.stroke();
      ctx.beginPath(); ctx.arc(x + 8 * s, my - 4 * s, 8 * s, Math.PI * 0.05, Math.PI * 0.95); ctx.stroke();
    } else if (d.mouth === 'open') {
      ctx.fillStyle = '#7a2f45';
      ctx.beginPath(); ctx.ellipse(x, my + 1 * s, 9 * s, 11 * s, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ff8fa8';
      ctx.beginPath(); ctx.ellipse(x, my + 6 * s, 6 * s, 4.5 * s, 0, 0, TAU); ctx.fill();
    } else if (d.mouth === 'tongue') {
      ctx.fillStyle = '#ff7f9f';
      ctx.beginPath(); ctx.ellipse(x + 3 * s, my + 5 * s, 6 * s, 8 * s, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(x, my - 7 * s, 11 * s, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
    } else if (d.mouth === 'tiny') {
      ctx.beginPath(); ctx.arc(x, my, 4 * s, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  // ---------- full render ----------
  function render(d, size) {
    const c = makeCanvas(size), ctx = c.getContext('2d');
    const k = size / 512;
    const sh = SHAPES[d.shape] || SHAPES.mochi;
    const path = sh.build();
    const base = d.color;
    ctx.scale(k, k);

    ctx.fillStyle = base;
    ctx.fill(path);
    ctx.globalCompositeOperation = 'source-atop';

    const g = ctx.createRadialGradient(190, 150, 20, 256, 290, 340);
    g.addColorStop(0, lighten(base, 0.3));
    g.addColorStop(0.55, base);
    g.addColorStop(1, darken(base, 0.2));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);

    if (sh.deco) sh.deco(ctx, d);
    drawPattern(ctx, d, sh, 'base');
    drawTopping(ctx, d, sh);
    drawPattern(ctx, d, sh, 'top');
    if (sh.over) sh.over(ctx, d, size);

    // soft inner shading: an inverse mask casts blurred shadows back into the body
    const inv = makeCanvas(size), ic = inv.getContext('2d');
    ic.fillStyle = darken(base, 0.4);
    ic.fillRect(0, 0, size, size);
    ic.globalCompositeOperation = 'destination-out';
    ic.scale(k, k);
    ic.fill(path);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.shadowColor = rgba(darken(base, 0.6), 0.5);
    ctx.shadowBlur = 36 * k; ctx.shadowOffsetX = -10 * k; ctx.shadowOffsetY = -16 * k;
    ctx.drawImage(inv, 0, 0);
    ctx.shadowColor = 'rgba(255,255,255,.6)';
    ctx.shadowBlur = 16 * k; ctx.shadowOffsetX = 7 * k; ctx.shadowOffsetY = 9 * k;
    ctx.drawImage(inv, 0, 0);
    ctx.restore();

    // glossy highlight
    const [hx, hy] = sh.hl;
    const hg = ctx.createRadialGradient(hx, hy, 0, hx, hy, 95);
    hg.addColorStop(0, 'rgba(255,255,255,.5)');
    hg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hg;
    ctx.fillRect(hx - 100, hy - 100, 200, 200);
    ctx.fillStyle = 'rgba(255,255,255,.72)';
    ctx.beginPath(); ctx.ellipse(hx - 8, hy - 10, 26, 12, -0.6, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(hx + 30, hy - 30, 7, 5, -0.6, 0, TAU); ctx.fill();

    drawFace(ctx, d, sh);
    return c;
  }

  // alpha mask of the silhouette, M x M, used to build the soft-body mesh and hit-test
  function mask(shapeId, M) {
    const c = makeCanvas(M), ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.scale(M / 512, M / 512);
    ctx.fill((SHAPES[shapeId] || SHAPES.mochi).build());
    const img = ctx.getImageData(0, 0, M, M).data;
    const out = new Uint8Array(M * M);
    for (let i = 0; i < out.length; i++) out[i] = img[i * 4 + 3];
    return out;
  }

  // small preview; crop 'face' zooms in on the face so eyes/mouths are readable
  function thumb(d, px, crop) {
    const S = 256, src = render(d, S), k = S / 512;
    const c = makeCanvas(px), ctx = c.getContext('2d');
    if (crop === 'face') {
      const f = (SHAPES[d.shape] || SHAPES.mochi).face;
      const my = f.my || f.y + 32 * f.s;
      const cy = (f.y + my) / 2;
      const half = Math.max(f.gap + 44 * f.s, (my - f.y) / 2 + 42 * f.s);
      ctx.drawImage(src, (256 - half) * k, (cy - half) * k, half * 2 * k, half * 2 * k, 0, 0, px, px);
    } else {
      ctx.drawImage(src, 0, 0, S, S, 0, 0, px, px);
    }
    return c;
  }

  // the colour a "mood ring" squishy shifts to: the body colour swung round the colour wheel
  function moodColor(hex) {
    const [r, g, b] = hexToRgb(hex).map((v) => v / 255);
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let h = 0.92;
    if (d > 0.02) {
      if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
      h /= 6; if (h < 0) h += 1;
    }
    h = (h + 0.45) % 1;
    const sat = 0.85, lit = 0.7, a = sat * Math.min(lit, 1 - lit);
    const f = (n) => { const k = (n + h * 12) % 12; return lit - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
    return toHex([f(0) * 255, f(8) * 255, f(4) * 255]);
  }

  // preview of a touch effect: the squishy with a pretend finger-press painted on it
  function magicThumb(d, px, key) {
    const c = thumb(d, px, 'full'), ctx = c.getContext('2d');
    const cx = px * 0.5, cy = px * 0.6, R = px * 0.3;
    const radial = (stops) => {
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
      stops.forEach(([t, col]) => g.addColorStop(t, col));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill();
    };
    ctx.globalCompositeOperation = 'source-atop';
    if (key === 'glow') {
      radial([[0, 'rgba(255,250,235,.95)'], [0.5, 'rgba(255,250,235,.6)'], [1, 'rgba(255,250,235,0)']]);
    } else if (key === 'rainbow') {
      radial([[0, '#ff9aa2'], [0.2, '#ffcf9a'], [0.4, '#fff59a'], [0.6, '#b5f0b0'], [0.78, '#9ad8ff'], [0.92, 'rgba(201,168,255,.9)'], [1, 'rgba(201,168,255,0)']]);
    } else if (key === 'mood') {
      const m = moodColor(d.color);
      radial([[0, m], [0.6, rgba(m, 0.9)], [1, rgba(m, 0)]]);
    } else if (key === 'hearts') {
      radial([[0, 'rgba(255,225,236,.7)'], [0.7, 'rgba(255,225,236,.45)'], [1, 'rgba(255,225,236,0)']]);
      ctx.fillStyle = '#ff5c94';
      const s = px * 0.055;
      for (const [ox, oy] of [[0, -0.02], [-0.55, -0.4], [0.55, -0.4], [-0.55, 0.42], [0.55, 0.42]]) {
        heartPath(ctx, cx + ox * R, cy + oy * R, s); ctx.fill();
      }
    } else if (key === 'galaxy') {
      radial([[0, '#2a1a5e'], [0.6, '#6b3fa0'], [0.88, 'rgba(229,111,176,.9)'], [1, 'rgba(229,111,176,0)']]);
      const r = mulberry32(5);
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 16; i++) {
        const a = r() * TAU, q = Math.sqrt(r()) * R * 0.78;
        ctx.beginPath(); ctx.arc(cx + Math.cos(a) * q, cy + Math.sin(a) * q, px * (0.008 + r() * 0.012), 0, TAU); ctx.fill();
      }
    } else if (key === 'blush') {
      radial([[0, 'rgba(255,100,150,.85)'], [0.55, 'rgba(255,100,150,.5)'], [1, 'rgba(255,100,150,0)']]);
    }
    return c;
  }

  return { SHAPES, COLORS, PATTERNS, TOPPINGS, EYES, MOUTHS, BLUSH, MAGIC, render, mask, thumb, magicThumb, moodColor, mix, lighten, darken, luma, hexToRgb };
})();
