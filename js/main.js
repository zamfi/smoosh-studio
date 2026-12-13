'use strict';
(() => {
  const { SHAPES, COLORS, PATTERNS, TOPPINGS, EYES, MOUTHS, BLUSH, MAGIC } = Sprite;
  const $ = (s) => document.querySelector(s);
  const TAU = Math.PI * 2;
  const R = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.random() * arr.length | 0];
  const TEX = 1024;

  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode etc. */ } },
  };

  // ---------- designs ----------
  const ADJ = ['Bubbly', 'Squishy', 'Mellow', 'Puffy', 'Jiggly', 'Sleepy', 'Sparkly', 'Dreamy', 'Bouncy', 'Fluffy', 'Gooey', 'Peachy', 'Toasty', 'Wobbly'];
  const NOUN = {
    mochi: ['Mochi', 'Dango', 'Puff'], bunny: ['Bun', 'Flopsy', 'Hopper'], cat: ['Mew', 'Whiskers', 'Purr'],
    bear: ['Cub', 'Teddy', 'Honeybear'], frog: ['Ribbit', 'Lily', 'Hops'], star: ['Twinkle', 'Starlet', 'Nova'],
    heart: ['Sweetheart', 'Lovebug', 'Darling'], cloud: ['Nimbus', 'Cumulus', 'Drift'], ghost: ['Boo', 'Wisp', 'Spook'],
    donut: ['Sprinkle', 'Glaze', 'Ring'], cone: ['Scoop', 'Sundae', 'Swirl'],
    cake: ['Cake', 'Sponge', 'Gateau'], dumpling: ['Dumpling', 'Gyoza', 'Potsticker'],
    boba: ['Boba', 'Bubble Tea', 'Pearl'], rainbow: ['Rainbow', 'Skybow', 'Prism'], sushi: ['Sushi', 'Nigiri', 'Sashimi'],
    cupcake: ['Cupcake', 'Muffin', 'Frosting'],
  };
  const newName = (shape) => pick(ADJ) + ' ' + pick(NOUN[shape] || ['Squish']);

  function sanitize(d) {
    d = d || {};
    const one = (v, list, def) => (list.includes(v) ? v : def);
    return {
      shape: one(d.shape, Object.keys(SHAPES), 'mochi'),
      color: /^#[0-9a-f]{6}$/i.test(d.color) ? d.color : COLORS[0],
      pattern: one(d.pattern, PATTERNS, 'none'),
      topping: one(d.topping, Object.keys(TOPPINGS), 'none'),
      eyes: one(d.eyes, EYES, 'dot'),
      mouth: one(d.mouth, MOUTHS, 'smile'),
      blush: one(d.blush, BLUSH, 'rosy'),
      magic: one(d.magic, Object.keys(MAGIC), 'glow'),
      fill: one(d.fill, Object.keys(FILLS), 'mochi'),
      seed: (d.seed >>> 0) || 1,
      name: String(d.name || 'Squishy').slice(0, 24),
      autoName: !!d.autoName,
    };
  }
  function randomDesign() {
    const shape = pick(Object.keys(SHAPES));
    return sanitize({
      shape, color: pick(COLORS),
      pattern: Math.random() < 0.35 ? 'none' : pick(PATTERNS),
      topping: Math.random() < 0.5 ? 'none' : pick(Object.keys(TOPPINGS)),
      eyes: pick(EYES), mouth: pick(MOUTHS.slice(0, 5)), blush: pick(BLUSH), magic: pick(Object.keys(MAGIC)),
      fill: pick(Object.keys(FILLS)), seed: (Math.random() * 1e9) | 0,
      name: newName(shape), autoName: true,
    });
  }
  const PRESETS = [
    { shape: 'bunny', color: '#ffc6dc', pattern: 'none', topping: 'none', eyes: 'sparkle', mouth: 'cat', blush: 'rosy', fill: 'mochi', magic: 'glow', seed: 7, name: 'Mochi Bun' },
    { shape: 'frog', color: '#c9f0a8', pattern: 'dots', topping: 'none', eyes: 'dot', mouth: 'smile', blush: 'rosy', fill: 'jelly', magic: 'mood', seed: 21, name: 'Jelly Hops' },
    { shape: 'donut', color: '#f2cf9c', pattern: 'sprinkles', topping: 'strawberry', eyes: 'happy', mouth: 'smile', blush: 'none', fill: 'beads', magic: 'hearts', seed: 33, name: 'Crunchy Ring' },
    { shape: 'cloud', color: '#ffffff', pattern: 'none', topping: 'none', eyes: 'sleepy', mouth: 'tiny', blush: 'rosy', fill: 'foam', magic: 'rainbow', seed: 5, name: 'Sleepy Nimbus' },
    { shape: 'ghost', color: '#b9b8ff', pattern: 'glitter', topping: 'none', eyes: 'sparkle', mouth: 'open', blush: 'lines', fill: 'slime', magic: 'galaxy', seed: 12, name: 'Gooey Boo' },
  ];

  let shelf = store.get('smoosh.shelf', null);
  shelf = Array.isArray(shelf) && shelf.length ? shelf.map(sanitize) : PRESETS.map(sanitize);
  let current = Math.min(shelf.length - 1, Math.max(0, store.get('smoosh.current', 0) | 0));
  let count = store.get('smoosh.count', 0) | 0;
  let mode = 'play', draft = null, editIndex = -1, activeTab = 'shape';
  let design = shelf[current];
  const persist = () => { store.set('smoosh.shelf', shelf); store.set('smoosh.current', current); };

  // ---------- elements ----------
  const stage = $('#stage'), glc = $('#gl'), fxc = $('#fx'), fx = fxc.getContext('2d');
  const nameTag = $('#nameTag'), hint = $('#hint'), toastEl = $('#toast'), countEl = $('#count'), counterEl = $('.counter');
  const shelfEl = $('#shelf'), tabsEl = $('#tabs'), optsEl = $('#options'), nameInput = $('#nameInput');
  const muteBtn = $('#mute'), delBtn = $('#delBtn'), briefEl = $('#brief');

  // ---------- WebGL ----------
  const gl = glc.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true });
  if (!gl) { $('#nogl').hidden = false; return; }
  const VS = `
    attribute vec2 a_pos; attribute vec2 a_uv; attribute float a_dent;
    uniform vec2 u_res; uniform vec2 u_off;
    varying vec2 v_uv; varying float v_dent;
    void main() {
      vec2 p = a_pos + u_off;
      gl_Position = vec4(p.x / u_res.x * 2.0 - 1.0, 1.0 - p.y / u_res.y * 2.0, 0.0, 1.0);
      v_uv = a_uv; v_dent = a_dent;
    }`;
  // The touch mark (v_dent: 1 under a finger, fading outward and over time) drives a
  // per-squishy "magic" effect instead of a shadow. u_fx picks it — see Sprite.MAGIC.
  const FS = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    uniform sampler2D u_tex; uniform float u_shadow; uniform vec3 u_shadowCol;
    uniform float u_fx; uniform float u_time; uniform vec3 u_col2;
    varying vec2 v_uv; varying float v_dent;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    void main() {
      if (u_shadow > 0.5) {
        float a = texture2D(u_tex, v_uv, 3.5).a * 0.3;
        gl_FragColor = vec4(u_shadowCol * a, a);
        return;
      }
      vec4 c = texture2D(u_tex, v_uv);
      float d = clamp(v_dent, 0.0, 1.0);
      if (d > 0.004 && c.a > 0.004) {
        vec3 t = vec3(1.0);   // colour the surface turns
        float k = 0.0;        // how strongly
        if (u_fx < 1.5) {                       // glow: lit from inside
          t = mix(vec3(1.0, 0.82, 0.5), vec3(1.0, 0.98, 0.93), smoothstep(0.15, 0.7, d));
          k = smoothstep(0.08, 0.55, d) * 0.88;
        } else if (u_fx < 2.5) {                // rainbow: shimmering rings round the finger
          t = 0.68 + 0.32 * cos(6.2832 * (d * 1.4 - u_time * 0.3 + vec3(0.0, 0.33, 0.67)));
          k = smoothstep(0.1, 0.42, d) * 0.78;
        } else if (u_fx < 3.5) {                // mood ring: shifts to a second colour
          float lum = dot(c.rgb, vec3(0.3, 0.59, 0.11)) / c.a;
          t = u_col2 * (0.72 + 0.42 * lum);
          k = smoothstep(0.12, 0.6, d) * 0.92;
        } else if (u_fx < 4.5) {                // hearts hiding under the surface
          vec2 g = v_uv * 9.0;
          g.x += 0.5 * mod(floor(g.y), 2.0);
          vec2 p = (fract(g) - 0.5) * 3.0;
          p.y = 0.12 - p.y;
          float a = p.x * p.x + p.y * p.y - 1.0;
          float m = smoothstep(0.08, -0.08, a * a * a - p.x * p.x * p.y * p.y * p.y);
          t = mix(vec3(1.0, 0.9, 0.94), vec3(1.0, 0.34, 0.58), m);
          k = smoothstep(0.14, 0.5, d) * mix(0.3, 0.95, m);
        } else if (u_fx < 5.5) {                // galaxy: a window onto twinkling stars
          t = mix(vec3(0.17, 0.1, 0.4), vec3(0.8, 0.36, 0.72), clamp(v_uv.y * 0.9 + 0.1 * sin(v_uv.x * 9.0 + u_time), 0.0, 1.0));
          vec2 sg = v_uv * 26.0, cell = floor(sg);
          float r = hash(cell);
          vec2 sp = fract(sg) - 0.5 - (vec2(hash(cell + 3.1), hash(cell + 7.7)) - 0.5) * 0.5;
          t += step(0.62, r) * smoothstep(0.2, 0.0, length(sp)) * (0.55 + 0.45 * sin(u_time * 3.0 + r * 60.0));
          t += 0.3 * smoothstep(0.14, 0.28, d) * (1.0 - smoothstep(0.28, 0.5, d));
          k = smoothstep(0.14, 0.45, d) * 0.95;
        } else {                                // blush: turns rosy where it's poked
          t = vec3(1.0, 0.38, 0.58);
          k = smoothstep(0.06, 0.7, d) * 0.72;
        }
        c.rgb = mix(c.rgb, min(t, 1.0) * c.a, k);
      }
      gl_FragColor = c;
    }`;
  function shader(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS));
  gl.bindAttribLocation(prog, 0, 'a_pos');
  gl.bindAttribLocation(prog, 1, 'a_uv');
  gl.bindAttribLocation(prog, 2, 'a_dent');
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const U = {};
  for (const n of ['u_res', 'u_off', 'u_tex', 'u_shadow', 'u_shadowCol', 'u_fx', 'u_time', 'u_col2']) U[n] = gl.getUniformLocation(prog, n);
  const posBuf = gl.createBuffer(), uvBuf = gl.createBuffer(), dentBuf = gl.createBuffer(), idxBuf = gl.createBuffer();
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1); gl.enableVertexAttribArray(2);

  let body = null, bodyShape = null, posArr = null;
  let stageW = 1, stageH = 1, dpr = 1, time = 0, shadowCol = [0.3, 0.15, 0.3], moodCol = [1, 1, 1];

  function uploadMesh() {
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, body.uv, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, body.tris, gl.STATIC_DRAW);
    posArr = new Float32Array(body.n * 2);
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, posArr, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, dentBuf);
    gl.bufferData(gl.ARRAY_BUFFER, body.dent, gl.DYNAMIC_DRAW);
  }

  function layout() {
    const r = stage.getBoundingClientRect();
    stageW = Math.max(1, r.width); stageH = Math.max(1, r.height);
    dpr = Math.min(3, window.devicePixelRatio || 1);
    for (const c of [glc, fxc]) {
      const w = Math.round(stageW * dpr), h = Math.round(stageH * dpr);
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    }
    if (body) {
      const foot = mode === 'make' ? 10 : 70;
      const top = 56 + (briefEl.hidden ? 0 : 54);   // leave room for the request note
      const size = Math.min(stageW * 0.95, (stageH - top - foot) * 1.02, 540);
      body.setLayout(stageW / 2, top + (stageH - top - foot) / 2, Math.max(120, size));
    }
  }

  function applyDesign(d, pop) {
    design = d;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, Sprite.render(d, TEX));
    gl.generateMipmap(gl.TEXTURE_2D);
    if (bodyShape !== d.shape) {
      const M = 128;
      body = new SoftBody(Sprite.mask(d.shape, M), M, 22);
      bodyShape = d.shape;
      layout();
      body.place(0.72);
      uploadMesh();
    } else if (pop) {
      body.pulse();
    }
    body.fill = FILLS[d.fill];
    nameTag.textContent = d.name;
    const root = document.documentElement.style;
    root.setProperty('--bg1', Sprite.mix(Sprite.lighten(d.color, 0.7), '#fff3f8', 0.35));
    root.setProperty('--bg2', Sprite.mix(Sprite.lighten(d.color, 0.45), '#d9ccff', 0.45));
    shadowCol = Sprite.hexToRgb(Sprite.darken(d.color, 0.75)).map((v) => v / 255);
    moodCol = Sprite.hexToRgb(Sprite.moodColor(d.color)).map((v) => v / 255);
  }

  function draw() {
    gl.viewport(0, 0, glc.width, glc.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!body) return;
    for (let i = 0; i < body.n; i++) { posArr[i * 2] = body.px[i]; posArr[i * 2 + 1] = body.py[i]; }
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, posArr);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, dentBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, body.dent);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.uniform2f(U.u_res, stageW, stageH);
    gl.uniform1i(U.u_tex, 0);
    gl.uniform3f(U.u_shadowCol, shadowCol[0], shadowCol[1], shadowCol[2]);
    gl.uniform1f(U.u_fx, (MAGIC[design.magic] || MAGIC.glow).id);
    gl.uniform1f(U.u_time, time % 600);
    gl.uniform3f(U.u_col2, moodCol[0], moodCol[1], moodCol[2]);
    gl.uniform1f(U.u_shadow, 1);
    gl.uniform2f(U.u_off, 0, body.size * 0.045);
    gl.drawElements(gl.TRIANGLES, body.tris.length, gl.UNSIGNED_SHORT, 0);
    gl.uniform1f(U.u_shadow, 0);
    gl.uniform2f(U.u_off, 0, 0);
    gl.drawElements(gl.TRIANGLES, body.tris.length, gl.UNSIGNED_SHORT, 0);
  }

  // ---------- sparkle particles ----------
  const parts = [], rings = [];
  function burst(x, y, n = 7, speed = 1) {
    const cols = [Sprite.lighten(design.color, 0.2), '#ffffff', '#ff8fbb', '#ffd86b', '#a9e4ff', '#d2b6ff'];
    for (let i = 0; i < n; i++) {
      const a = R(0, TAU), sp = R(90, 260) * speed;
      parts.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 70, life: 0, max: R(0.5, 0.95),
        size: R(5, 11), rot: R(0, TAU), vr: R(-6, 6), kind: pick(['heart', 'star', 'dot', 'spark']), col: pick(cols),
      });
    }
    rings.push({ x, y, t: 0 });
    if (parts.length > 400) parts.splice(0, parts.length - 400);
  }
  function drawFx(dt) {
    fx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fx.clearRect(0, 0, stageW, stageH);
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i]; r.t += dt;
      const k = r.t / 0.45;
      if (k >= 1) { rings.splice(i, 1); continue; }
      fx.strokeStyle = `rgba(255,255,255,${0.75 * (1 - k)})`;
      fx.lineWidth = 5 * (1 - k) + 1;
      fx.beginPath(); fx.arc(r.x, r.y, 16 + 70 * Math.sqrt(k), 0, TAU); fx.stroke();
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.life += dt;
      if (p.life >= p.max) { parts.splice(i, 1); continue; }
      p.vy += 420 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      const k = p.life / p.max, s = p.size * (1 - k * 0.5);
      fx.save();
      fx.translate(p.x, p.y); fx.rotate(p.rot);
      fx.globalAlpha = 1 - k * k; fx.fillStyle = p.col;
      fx.beginPath();
      if (p.kind === 'dot') fx.arc(0, 0, s * 0.55, 0, TAU);
      else if (p.kind === 'heart') {
        fx.moveTo(0, s * 0.9);
        fx.bezierCurveTo(-s * 1.4, -s * 0.1, -s * 0.7, -s * 1.1, 0, -s * 0.35);
        fx.bezierCurveTo(s * 0.7, -s * 1.1, s * 1.4, -s * 0.1, 0, s * 0.9);
      } else if (p.kind === 'star') {
        for (let j = 0; j < 10; j++) {
          const a = j * Math.PI / 5, q = j % 2 ? s * 0.45 : s;
          fx.lineTo(Math.cos(a) * q, Math.sin(a) * q);
        }
      } else {
        fx.moveTo(0, -s); fx.quadraticCurveTo(0, 0, s, 0); fx.quadraticCurveTo(0, 0, 0, s);
        fx.quadraticCurveTo(0, 0, -s, 0); fx.quadraticCurveTo(0, 0, 0, -s);
      }
      fx.fill();
      fx.restore();
    }
  }

  // ---------- squishing ----------
  const CHEERS = ['So satisfying!', 'Squish master ✦', 'Ahhh… bliss', 'Stress: melted', 'Peak squish!', 'Mmm, squishy'];
  let toastTimer = 0;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1800);
  }
  function bump() {
    count++;
    countEl.textContent = count;
    counterEl.classList.remove('pop'); void counterEl.offsetWidth; counterEl.classList.add('pop');
    if (count >= 3) hint.classList.add('gone');
    if (count % 25 === 0) {
      toast(count + ' squishes · ' + pick(CHEERS));
      for (let i = 0; i < 4; i++) burst(R(stageW * 0.2, stageW * 0.8), R(stageH * 0.25, stageH * 0.6), 9, 1.4);
    }
  }
  const stagePos = (e) => { const r = stage.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const panOf = (x) => (x / stageW * 2 - 1) * 0.75;

  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button') || !body) return;
    ASMR.init();
    const p = stagePos(e), hit = body.hitPoint(p.x, p.y);
    if (!hit) return;
    e.preventDefault();
    try { stage.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointers */ }
    body.grab(e.pointerId, hit.x, hit.y);
    body.poke(hit.x, hit.y);
    ASMR.press(design.fill, panOf(p.x));
    burst(p.x, p.y);
    bump();
    if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(8);
  });
  stage.addEventListener('pointermove', (e) => {
    if (!body || !body.grabs.has(e.pointerId)) return;
    const p = stagePos(e);
    body.moveGrab(e.pointerId, p.x, p.y);
  });
  function endPointer(e) {
    if (!body || !body.grabs.has(e.pointerId)) return;
    body.release(e.pointerId);
    ASMR.release(design.fill, panOf(stagePos(e).x));
    store.set('smoosh.count', count);
  }
  stage.addEventListener('pointerup', endPointer);
  stage.addEventListener('pointercancel', endPointer);
  stage.addEventListener('contextmenu', (e) => e.preventDefault());
  // browsers only let audio start from a real gesture — keep trying until it runs
  for (const ev of ['pointerup', 'touchend', 'click', 'keydown']) document.addEventListener(ev, () => ASMR.init(), { passive: true });

  // ---------- shelf (play mode) ----------
  function button(cls, onClick) {
    const b = document.createElement('button');
    b.className = cls;
    b.addEventListener('click', onClick);
    return b;
  }
  function renderShelf() {
    shelfEl.textContent = '';
    shelf.forEach((d, i) => {
      const b = button('shelf-item' + (i === current ? ' sel' : ''), () => {
        if (i === current) { body.pulse(3); return; }
        current = i; persist();
        ASMR.ui('tick');
        applyDesign(shelf[current], true);
        renderShelf();
      });
      b.title = d.name; b.setAttribute('aria-label', d.name);
      b.appendChild(Sprite.thumb(d, 124, 'full'));
      shelfEl.appendChild(b);
    });
    delBtn.disabled = shelf.length < 2;
    const sel = shelfEl.querySelector('.sel');
    if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  let delArmed = 0;
  function disarmDelete() { clearTimeout(delArmed); delArmed = 0; delBtn.textContent = 'Delete'; delBtn.classList.remove('warn'); }
  delBtn.addEventListener('click', () => {
    if (shelf.length < 2) return;
    if (!delArmed) {
      delBtn.textContent = 'Sure?'; delBtn.classList.add('warn');
      delArmed = setTimeout(disarmDelete, 2500);
      return;
    }
    disarmDelete();
    shelf.splice(current, 1);
    current = Math.min(current, shelf.length - 1);
    persist();
    applyDesign(shelf[current], true);
    renderShelf();
  });

  // ---------- maker ----------
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  const TABS = [
    { key: 'shape', label: 'Shape', opts: Object.keys(SHAPES), kind: 'thumb', crop: 'full', name: (o) => SHAPES[o].label },
    { key: 'color', label: 'Color', opts: COLORS, kind: 'swatch' },
    { key: 'pattern', label: 'Pattern', opts: PATTERNS, kind: 'thumb', crop: 'full' },
    { key: 'topping', label: 'Topping', opts: Object.keys(TOPPINGS), kind: 'thumb', crop: 'full' },
    { key: 'eyes', label: 'Eyes', opts: EYES, kind: 'thumb', crop: 'face' },
    { key: 'mouth', label: 'Mouth', opts: MOUTHS, kind: 'thumb', crop: 'face' },
    { key: 'blush', label: 'Cheeks', opts: BLUSH, kind: 'thumb', crop: 'face' },
    { key: 'fill', label: 'Squish', opts: Object.keys(FILLS), kind: 'chip' },
    { key: 'magic', label: 'Magic', opts: Object.keys(MAGIC), kind: 'thumb', name: (o) => MAGIC[o].label },
  ];

  function renderTabs() {
    tabsEl.textContent = '';
    for (const t of TABS) {
      const b = button('tab' + (t.key === activeTab ? ' sel' : ''), () => {
        activeTab = t.key; ASMR.ui('tick');
        renderTabs(); renderOptions();
      });
      b.textContent = t.label;
      tabsEl.appendChild(b);
    }
    const sel = tabsEl.querySelector('.sel');
    if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  function renderOptions() {
    const tab = TABS.find((t) => t.key === activeTab);
    optsEl.textContent = '';
    optsEl.className = 'options' + (tab.kind === 'swatch' ? ' swatches' : '');
    optsEl.scrollLeft = 0;
    for (const o of tab.opts) {
      const b = button('opt ' + tab.kind + (draft[tab.key] === o ? ' sel' : ''), () => {
        const showMagic = () => { if (tab.key === 'magic') body.stamp(body.cx, body.cy + body.size * 0.06); };
        if (draft[tab.key] === o) { body.pulse(3); showMagic(); return; }
        draft[tab.key] = o;
        if (tab.key === 'shape' && draft.autoName) { draft.name = newName(o); nameInput.value = draft.name; }
        ASMR.ui('tick');
        applyDesign(draft, true);
        showMagic();   // a pretend press so you can see the effect you picked
        for (const el of optsEl.children) el.classList.toggle('sel', el === b);
      });
      if (tab.kind === 'swatch') {
        b.style.background = o; b.setAttribute('aria-label', o);
      } else if (tab.kind === 'chip') {
        const t = document.createElement('b'); t.textContent = FILLS[o].label;
        const s = document.createElement('small'); s.textContent = FILLS[o].desc;
        b.append(t, s);
      } else {
        b.appendChild(tab.key === 'magic' ? Sprite.magicThumb(draft, 120, o) : Sprite.thumb(Object.assign({}, draft, { [tab.key]: o }), 120, tab.crop));
        const s = document.createElement('small'); s.textContent = tab.name ? tab.name(o) : cap(o);
        b.appendChild(s);
      }
      optsEl.appendChild(b);
    }
  }
  function setMode(m) {
    mode = m;
    document.body.dataset.mode = m;
    layout();
  }
  function openMaker(idx, start) {
    disarmDelete();
    editIndex = idx;
    draft = start || (idx >= 0 ? Object.assign({}, shelf[idx]) : randomDesign());
    activeTab = 'shape';
    nameInput.value = draft.name;
    setMode('make');
    renderTabs(); renderOptions();
    applyDesign(draft, true);
  }
  function closeMaker(save) {
    nameInput.blur();
    const req = makingReq, made = save ? draft : null;
    makingReq = null;
    briefEl.hidden = true;
    if (save) {
      draft.name = nameInput.value.trim() || draft.name;
      if (editIndex >= 0) shelf[editIndex] = draft;
      else { shelf.push(draft); current = shelf.length - 1; }
      persist();
      ASMR.ui('chime');
      toast(draft.name + ' is ready to squish!');
      for (let i = 0; i < 3; i++) burst(R(stageW * 0.25, stageW * 0.75), R(stageH * 0.3, stageH * 0.6), 10, 1.4);
    }
    draft = null;
    if (req && !made) {          // backed out of a request: return to the list
      setMode('inbox');
      applyDesign(shelf[current], true);
      renderInbox();
      return;
    }
    setMode('play');
    applyDesign(shelf[current], true);
    renderShelf();
    if (req) {                   // a requested squishy is finished: offer its link straight away
      req.status = 'done';
      req.design = Object.assign({}, made);
      saveRequests();
      syncInboxButton();
      openSheet({ kind: 'gift', design: made, to: req.from });
    }
  }
  $('#newBtn').addEventListener('click', () => { ASMR.ui('tick'); openMaker(-1); });
  $('#editBtn').addEventListener('click', () => { ASMR.ui('tick'); openMaker(current); });
  $('#cancelBtn').addEventListener('click', () => closeMaker(false));
  $('#saveBtn').addEventListener('click', () => closeMaker(true));
  $('#randBtn').addEventListener('click', () => {
    const keepName = makingReq ? draft.name : '';
    draft = randomDesign();
    if (keepName) { draft.name = keepName; draft.autoName = false; }
    nameInput.value = draft.name;
    ASMR.ui('tick');
    applyDesign(draft, true);
    renderOptions();
  });
  nameInput.addEventListener('input', () => { if (draft) { draft.autoName = false; draft.name = nameInput.value.trim() || draft.name; } });
  nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') nameInput.blur(); });

  // ---------- requests & gift links ----------
  // Request mode: someone fills in the request form and sends us the link it makes.
  // Opening that link drops their request into our list; we design the squishy here
  // and send back a gift link that opens it, ready to squish and pass on to friends.
  const FILL_KEYS = Object.keys(FILLS);
  const sheetEl = $('#sheet'), sheetLink = $('#sheetLink'), giftFor = $('#giftFor'), giftBy = $('#giftBy');
  const askName = $('#askName'), askText = $('#askText'), askFill = $('#askFill'), askColorsEl = $('#askColors');
  const inboxBtn = $('#inboxBtn'), inboxCount = $('#inboxCount'), inboxList = $('#inboxList');
  let makingReq = null, gift = null, sheet = null, askColor = '';

  function cleanRequest(r) {
    r = r || {};
    const design = r.design ? sanitize(r.design) : null;
    return {
      id: String(r.id || '').replace(/[^\w-]/g, '').slice(0, 16) || Math.random().toString(36).slice(2, 10),
      from: String(r.from || 'A friend').slice(0, 20),
      text: String(r.text || '').slice(0, 200),
      color: /^#?[0-9a-f]{6}$/i.test(r.color || '') ? '#' + String(r.color).replace('#', '').toLowerCase() : '',
      fill: FILL_KEYS.includes(r.fill) ? r.fill : '',
      status: r.status === 'done' && design ? 'done' : 'new',
      design,
    };
  }
  let requests = store.get('smoosh.requests', []);
  requests = Array.isArray(requests) ? requests.map(cleanRequest) : [];
  const saveRequests = () => store.set('smoosh.requests', requests);
  const clearHash = () => { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* file:// */ } };

  function syncInboxButton() {
    const fresh = requests.filter((r) => r.status === 'new').length;
    inboxBtn.hidden = requests.length === 0;
    inboxCount.textContent = fresh || '';
    inboxCount.hidden = !fresh;
  }
  // a button that asks "Sure?" before doing something you can't undo
  function twoTap(btn, label, fn) {
    let timer = 0;
    btn.textContent = label;
    btn.addEventListener('click', () => {
      if (!timer) {
        btn.textContent = 'Sure?'; btn.classList.add('warn');
        timer = setTimeout(() => { timer = 0; btn.textContent = label; btn.classList.remove('warn'); }, 2500);
        return;
      }
      clearTimeout(timer);
      fn();
    });
  }

  // --- asking for a squishy ---
  for (const [value, label] of [['', 'Any squish feel']].concat(FILL_KEYS.map((k) => [k, FILLS[k].label + ' feel']))) {
    const o = document.createElement('option');
    o.value = value; o.textContent = label;
    askFill.appendChild(o);
  }
  for (const c of [''].concat(COLORS)) {
    const b = button('opt swatch' + (c ? '' : ' any sel'), () => {
      askColor = c;
      ASMR.ui('tick');
      for (const el of askColorsEl.children) el.classList.toggle('sel', el === b);
    });
    if (c) b.style.background = c;
    b.setAttribute('aria-label', c ? 'Favourite colour ' + c : 'Any colour');
    askColorsEl.appendChild(b);
  }
  $('#askBtn').addEventListener('click', () => {
    disarmDelete();
    ASMR.ui('tick');
    if (!askName.value) askName.value = store.get('smoosh.me', '') || '';
    setMode('ask');
  });
  $('#askCancel').addEventListener('click', () => setMode('play'));
  $('#askSend').addEventListener('click', () => {
    const text = askText.value.replace(/\s+/g, ' ').trim();
    if (text.length < 3) { toast('Tell us a bit about your dream squishy'); askText.focus(); return; }
    const from = askName.value.trim();
    if (from) store.set('smoosh.me', from);
    openSheet({ kind: 'request', request: cleanRequest({ from: from || 'A friend', text, color: askColor, fill: askFill.value }) });
  });

  // --- our list of requests ---
  function renderInbox() {
    inboxList.textContent = '';
    if (!requests.length) {
      const p = document.createElement('p');
      p.className = 'lead';
      p.textContent = 'No requests yet. When someone sends you a request link, open it and it lands here.';
      inboxList.appendChild(p);
    }
    for (const r of requests) {
      const done = r.status === 'done';
      const row = document.createElement('div');
      row.className = 'req' + (done ? ' done' : '');
      if (done) row.appendChild(Sprite.thumb(r.design, 80, 'full'));
      else {
        const dot = document.createElement('i');
        dot.className = 'dot' + (r.color ? '' : ' any');
        if (r.color) dot.style.background = r.color;
        row.appendChild(dot);
      }
      const who = document.createElement('div'), name = document.createElement('b'), wish = document.createElement('span');
      who.className = 'who';
      name.textContent = r.from + (r.fill ? ' · ' + FILLS[r.fill].label : '');
      wish.textContent = '“' + r.text + '”';
      who.append(name, wish);
      const go = button('btn primary', () => (done ? openSheet({ kind: 'gift', design: r.design, to: r.from }) : makeFor(r)));
      go.textContent = done ? 'Send link' : 'Make it';
      const remove = button('btn ghost', () => {});
      remove.setAttribute('aria-label', 'Remove request from ' + r.from);
      twoTap(remove, '✕', () => {
        requests = requests.filter((x) => x !== r);
        saveRequests();
        renderInbox();
      });
      row.append(who, go, remove);
      inboxList.appendChild(row);
    }
    syncInboxButton();
  }
  function makeFor(r) {
    makingReq = r;
    $('#briefFrom').textContent = r.from + ' asked for:';
    $('#briefText').textContent = '“' + r.text + '”' + (r.fill ? ' · ' + FILLS[r.fill].label + ' feel' : '');
    briefEl.hidden = false;
    // start from a plain squishy in their colour and feel, ready to be designed
    openMaker(-1, sanitize({
      color: r.color || COLORS[0], fill: r.fill || 'mochi', seed: (Math.random() * 1e9) | 0,
      name: (r.from + '’s squishy').slice(0, 24),
    }));
  }
  inboxBtn.addEventListener('click', () => { disarmDelete(); ASMR.ui('tick'); setMode('inbox'); renderInbox(); });
  $('#inboxBack').addEventListener('click', () => setMode('play'));

  // --- the link sheet (used for both request links and gift links) ---
  function sheetUrl() {
    if (sheet.kind === 'request') return Links.requestUrl(sheet.request);
    return sheet.fixed ? Links.giftUrl(sheet.design, sheet.to, sheet.by) : Links.giftUrl(sheet.design, giftFor.value, giftBy.value);
  }
  function sheetText() {
    if (sheet.kind === 'request') return 'Squishy request from ' + sheet.request.from + ': “' + sheet.request.text + '”';
    const to = sheet.fixed ? sheet.to : giftFor.value.trim();
    return to ? 'A squishy made just for ' + to + '! Tap to squish it:' : 'Here’s a squishy for you! Tap to squish it:';
  }
  function openSheet(s) {
    sheet = s;
    const isGift = s.kind === 'gift';
    $('#sheetTitle').textContent = !isGift ? 'Send your request' : s.to ? 'Send ' + s.to + '’s squishy' : 'Share ' + s.design.name;
    $('#sheetHelp').textContent = isGift
      ? 'This link opens this exact squishy, ready to squish. Whoever gets it can pass it on to their friends too.'
      : 'Send this link to the squishy makers. When they open it, your request lands in their studio.';
    $('#sheetNames').hidden = !isGift || !!s.fixed;
    if (isGift && !s.fixed) { giftFor.value = s.to || ''; giftBy.value = store.get('smoosh.me', '') || ''; }
    sheetLink.value = sheetUrl();
    $('#sheetWarn').hidden = !Links.isLocal();
    $('#sheetShare').hidden = !navigator.share;
    $('#sheetCopy').textContent = 'Copy link';
    sheetEl.hidden = false;
  }
  function closeSheet() {
    const was = sheet;
    sheet = null;
    sheetEl.hidden = true;
    if (was && was.kind === 'request') { askText.value = ''; setMode('play'); }
  }
  for (const el of [giftFor, giftBy]) {
    el.addEventListener('input', () => {
      if (!sheet) return;
      sheetLink.value = sheetUrl();
      if (el === giftBy) store.set('smoosh.me', giftBy.value.trim());
    });
  }
  sheetLink.addEventListener('focus', () => sheetLink.select());
  sheetEl.addEventListener('click', (e) => { if (e.target === sheetEl) closeSheet(); });
  $('#sheetDone').addEventListener('click', closeSheet);
  $('#sheetCopy').addEventListener('click', async () => {
    const url = sheetUrl(), btn = $('#sheetCopy');
    try {
      await navigator.clipboard.writeText(url);
    } catch (e) {
      sheetLink.focus(); sheetLink.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e2) { /* fall through */ }
      if (!ok) { btn.textContent = 'Select the link to copy'; return; }
    }
    btn.textContent = 'Copied ✓';
    setTimeout(() => { btn.textContent = 'Copy link'; }, 1600);
  });
  $('#sheetShare').addEventListener('click', () => {
    navigator.share({ title: 'Smoosh Studio', text: sheetText(), url: sheetUrl() }).catch(() => { /* cancelled */ });
  });
  $('#shareBtn').addEventListener('click', () => { disarmDelete(); ASMR.ui('tick'); openSheet({ kind: 'gift', design: shelf[current], to: '' }); });

  // --- opening a gift link ---
  const DESIGN_KEYS = ['shape', 'color', 'pattern', 'topping', 'eyes', 'mouth', 'blush', 'fill', 'magic', 'seed', 'name'];
  const sameDesign = (a, b) => DESIGN_KEYS.every((k) => a[k] === b[k]);
  function openGift(g) {
    gift = { design: sanitize(g.design), to: g.to, by: g.by };
    $('#giftTitle').textContent = gift.to ? 'A squishy made just for ' + gift.to : 'Someone made you a squishy!';
    $('#giftSub').textContent = (gift.by ? 'Made with love by ' + gift.by + ' · ' : '') + 'tap it, hold it, squish it';
    setMode('gift');
    applyDesign(gift.design, true);
    for (let i = 0; i < 4; i++) burst(R(stageW * 0.2, stageW * 0.8), R(stageH * 0.25, stageH * 0.6), 9, 1.4);
  }
  function closeGift(keep) {
    if (keep && gift) {
      let i = shelf.findIndex((d) => sameDesign(d, gift.design));
      if (i < 0) { shelf.push(gift.design); i = shelf.length - 1; }
      current = i;
      persist();
      ASMR.ui('chime');
      toast(gift.design.name + ' is on your shelf!');
    }
    gift = null;
    clearHash();
    setMode('play');
    applyDesign(shelf[current], true);
    renderShelf();
  }
  $('#giftKeep').addEventListener('click', () => closeGift(true));
  $('#giftSkip').addEventListener('click', () => closeGift(false));
  // passing a gift on shares it exactly as it arrived (same "for" and "from")
  $('#giftShare').addEventListener('click', () => { if (gift) openSheet({ kind: 'gift', design: gift.design, to: gift.to, by: gift.by, fixed: true }); });

  // --- arriving by link ---
  function handleLink() {
    const link = Links.read(location.hash);
    if (!link) return;
    if (sheet) { sheet = null; sheetEl.hidden = true; }
    if (mode === 'make') closeMaker(false);
    if (link.kind === 'gift' && SHAPES[link.design.shape]) { openGift(link); return; }
    clearHash();
    const req = link.kind === 'request' ? cleanRequest(link.request) : null;
    if (!req || !req.text) { toast('That link looks broken. Ask for a fresh one!'); return; }
    const have = requests.some((r) => r.id === req.id);
    if (!have) { requests.unshift(req); saveRequests(); }
    setMode('inbox');
    renderInbox();
    toast(have ? 'You already have this request' : 'New request from ' + req.from + '!');
  }
  window.addEventListener('hashchange', handleLink);

  // ---------- sound toggle ----------
  function syncMute() { muteBtn.classList.toggle('off', ASMR.muted); }
  ASMR.setMuted(!!store.get('smoosh.muted', false));
  syncMute();
  muteBtn.addEventListener('click', () => {
    ASMR.init();
    ASMR.setMuted(!ASMR.muted);
    store.set('smoosh.muted', ASMR.muted);
    syncMute();
    ASMR.ui('tick');
  });

  // ---------- go ----------
  countEl.textContent = count;
  if (count >= 3) hint.classList.add('gone');
  applyDesign(design, false);
  renderShelf();
  syncInboxButton();
  handleLink();   // opened from a gift or request link?
  if (window.ResizeObserver) new ResizeObserver(layout).observe(stage);
  window.addEventListener('resize', layout);

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(1 / 30, Math.max(0.001, (now - last) / 1000));
    last = now; time += dt;
    if (body) {
      body.step(dt, time);
      ASMR.motion(design.fill, body.activity, panOf(body.cx), dt);
    }
    draw();
    drawFx(dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  window.__smoosh = { get body() { return body; }, get design() { return design; } };   // handy for poking at it in the console
})();
