// Procedural textures (generated once at load, no external assets).
// Stone masonry, flagstones, brushed/scratched metal, chainmail, cloth weave, leather, heraldry.
window.KFTex = (() => {
  const T = THREE;

  function rng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Tileable fractal value noise, values roughly 0..1
  function fbm(size, period, octaves, seed, gain = 0.5) {
    const out = new Float32Array(size * size), r = rng(seed);
    let amp = 1, total = 0;
    for (let o = 0; o < octaves; o++) {
      const p = Math.min(size, period << o), lat = new Float32Array(p * p);
      for (let i = 0; i < lat.length; i++) lat[i] = r();
      const sc = p / size;
      for (let y = 0; y < size; y++) {
        const fy = y * sc, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
        const r0 = (y0 % p) * p, r1 = ((y0 + 1) % p) * p;
        for (let x = 0; x < size; x++) {
          const fx = x * sc, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
          const c0 = x0 % p, c1 = (x0 + 1) % p;
          const a = lat[r0 + c0], b = lat[r0 + c1], c = lat[r1 + c0], d = lat[r1 + c1];
          const top = a + (b - a) * sx, bot = c + (d - c) * sx;
          out[y * size + x] += amp * (top + (bot - top) * sy);
        }
      }
      total += amp; amp *= gain;
    }
    for (let i = 0; i < out.length; i++) out[i] /= total;
    return out;
  }

  const canvas = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  function fromData(size, fn) {
    const c = canvas(size), ctx = c.getContext('2d'), img = ctx.createImageData(size, size), d = img.data;
    for (let i = 0, n = size * size; i < n; i++) {
      const v = fn(i);
      d[i * 4] = v[0] * 255; d[i * 4 + 1] = v[1] * 255; d[i * 4 + 2] = v[2] * 255; d[i * 4 + 3] = (v[3] ?? 1) * 255;
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  function normalFromHeight(h, size, strength) {
    return fromData(size, i => {
      const x = i % size, y = (i / size) | 0;
      const xl = (x - 1 + size) % size, xr = (x + 1) % size, yu = (y - 1 + size) % size, yd = (y + 1) % size;
      const dx = (h[y * size + xr] - h[y * size + xl]) * strength;
      const dy = (h[yd * size + x] - h[yu * size + x]) * strength;
      const l = Math.hypot(dx, dy, 1);
      return [(-dx / l) * .5 + .5, (dy / l) * .5 + .5, (1 / l) * .5 + .5];
    });
  }

  let maxAniso = 4;
  function tex(c, { srgb = false, repeat = [1, 1] } = {}) {
    const t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
    t.anisotropy = maxAniso;
    if (srgb) t.colorSpace = T.SRGBColorSpace;
    return t;
  }

  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  // Running-bond ashlar / flagstones with chipped edges.
  function masonry(o) {
    const size = o.size, r = rng(o.seed);
    const n1 = fbm(size, 6, 5, o.seed + 1), n2 = fbm(size, 48, 3, o.seed + 2), n3 = fbm(size, 3, 4, o.seed + 3);
    const rowH = size / o.rows, rows = [];
    for (let j = 0; j < o.rows; j++) {
      const start = r() * size * .3, edges = [];
      let x = start;
      while (true) {
        edges.push(x);
        const w = (o.minW + r() * (o.maxW - o.minW)) * size;
        if (x + w > start + size - o.minW * size * .55) break;
        x += w;
      }
      rows.push({ start, blocks: edges.map((e, i) => ({ x0: e, x1: i + 1 < edges.length ? edges[i + 1] : start + size, tone: 1 + (r() - .5) * 2 * o.toneVar, warm: (r() - .5) * .06, h: r(), wet: r() })) });
    }
    const height = new Float32Array(size * size), col = new Float32Array(size * size * 3), rough = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      const j = Math.min(o.rows - 1, (y / rowH) | 0), ly = y - j * rowH, row = rows[j];
      for (let x = 0; x < size; x++) {
        const i = y * size + x;
        let xx = x; if (xx < row.start) xx += size;
        let b = row.blocks[row.blocks.length - 1];
        for (const blk of row.blocks) if (xx >= blk.x0 && xx < blk.x1) { b = blk; break; }
        const e = Math.min(xx - b.x0, b.x1 - xx, ly, rowH - ly);
        const t = smooth(0, o.bevel, e + (n2[i] - .5) * o.bevel * 1.8 + (n1[i] - .5) * o.bevel * .8 - o.gap);
        const bump = b.h * .3 + (n1[i] - .5) * .5 + (n2[i] - .5) * .22;
        height[i] = t * (.7 + bump * .3);
        const big = n1[i], fine = n2[i];
        const lum = o.tone * b.tone * (.68 + .55 * big) * (.86 + .26 * fine) * (.85 + .3 * n3[i]);
        const ao = .45 + .55 * t;
        const m = o.mortar * (.75 + .5 * fine);
        const v = (m + (lum - m) * t) * ao;
        col[i * 3] = v * (1 + b.warm + o.tint[0]); col[i * 3 + 1] = v * (1 + o.tint[1]); col[i * 3 + 2] = v * (1 - b.warm + o.tint[2]);
        let rg = .97 - t * (.1 + .08 * fine);
        if (o.wet) { const w = smooth(.55, .7, n3[i] * .7 + b.wet * .3); rg -= w * .55 * t; col[i * 3] *= 1 - w * .35; col[i * 3 + 1] *= 1 - w * .35; col[i * 3 + 2] *= 1 - w * .3; }
        rough[i] = rg;
      }
    }
    return {
      map: tex(fromData(size, i => [col[i * 3], col[i * 3 + 1], col[i * 3 + 2]]), { srgb: true }),
      normal: tex(normalFromHeight(height, size, o.normal)),
      rough: tex(fromData(size, i => [rough[i], rough[i], rough[i]]))
    };
  }

  function metal(size = 512, seed = 9) {
    const n = fbm(size, 4, 5, seed), f = fbm(size, 64, 2, seed + 4);
    const c = fromData(size, i => { const v = .55 + .25 * n[i] + .12 * f[i]; return [v, v, v]; });
    const ctx = c.getContext('2d'), r = rng(seed + 7);
    ctx.lineCap = 'round';
    for (let k = 0; k < 900; k++) {
      const x = r() * size, y = r() * size, a = r() * Math.PI, l = 4 + r() * 40;
      ctx.strokeStyle = r() < .5 ? `rgba(255,255,255,${.08 + r() * .2})` : `rgba(0,0,0,${.06 + r() * .14})`;
      ctx.lineWidth = .5 + r();
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
    }
    const grime = fbm(size, 5, 5, seed + 11);
    const g = fromData(size, i => { const v = .72 + .28 * smooth(.25, .7, grime[i]); return [v, v * .99, v * .97]; });
    return { rough: tex(c), grime: tex(g, { srgb: true }) };
  }

  function mail(size = 128) {
    // Staggered rows of rings; height = torus cross-section.
    const h = new Float32Array(size * size), cell = size / 8, R = cell * .42, w = cell * .16;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let best = 0;
      for (let j = -1; j <= 9; j++) {
        const cy = j * cell * .5, off = (j & 1) ? cell * .5 : 0;
        for (let k = -1; k <= 9; k++) {
          const cx = k * cell + off;
          let dx = x - cx, dy = y - cy;
          dx -= Math.round(dx / size) * size; dy -= Math.round(dy / size) * size;
          const d = Math.abs(Math.hypot(dx, dy * 1.15) - R) / w;
          if (d < 1) best = Math.max(best, Math.sqrt(1 - d * d) * (1 - (j & 1) * .25));
        }
      }
      h[y * size + x] = best;
    }
    return {
      normal: tex(normalFromHeight(h, size, 2.2)),
      map: tex(fromData(size, i => { const v = .1 + .9 * h[i]; return [v, v, v]; }), { srgb: true })
    };
  }

  function cloth(size = 256) {
    const n = fbm(size, 8, 4, 41), h = new Float32Array(size * size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = Math.sin(x / size * Math.PI * 2 * 48), v = Math.sin(y / size * Math.PI * 2 * 48);
      const over = ((Math.floor(x / size * 48) + Math.floor(y / size * 48)) & 1) ? u : v;
      h[y * size + x] = .5 + .35 * over * .5 + .2 * n[y * size + x];
    }
    return {
      normal: tex(normalFromHeight(h, size, 1.4)),
      map: tex(fromData(size, i => { const v = .78 + .22 * n[i] + .06 * h[i]; return [v, v, v]; }), { srgb: true })
    };
  }

  function leather(size = 256) {
    const n = fbm(size, 16, 4, 77), m = fbm(size, 3, 3, 78);
    return {
      map: tex(fromData(size, i => { const v = .6 + .3 * n[i] + .2 * m[i]; return [v, v * .92, v * .85]; }), { srgb: true }),
      normal: tex(normalFromHeight(n, size, 3))
    };
  }

  // Painted heraldry: field + ordinary, with chipped paint and scuffs.
  function heraldry(h, { banner = false } = {}) {
    const W = 512, H = banner ? 1024 : 512, c = canvas(W, H), ctx = c.getContext('2d'), r = rng(h.seed || 3);
    ctx.fillStyle = h.field; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = h.metal; ctx.strokeStyle = h.metal;
    const cx = W / 2, top = banner ? 120 : 0, hh = banner ? 640 : H;
    ctx.save();
    if (banner) {
      // gold border band
      ctx.lineWidth = 22; ctx.strokeRect(30, 30, W - 60, H - 60);
    }
    switch (h.charge) {
      case 'chevron':
        ctx.beginPath(); ctx.moveTo(0, top + hh * .78); ctx.lineTo(cx, top + hh * .32); ctx.lineTo(W, top + hh * .78);
        ctx.lineTo(W, top + hh * .98); ctx.lineTo(cx, top + hh * .52); ctx.lineTo(0, top + hh * .98); ctx.fill(); break;
      case 'cross':
        ctx.fillRect(cx - W * .09, top, W * .18, hh); ctx.fillRect(0, top + hh * .36, W, hh * .17); break;
      case 'saltire':
        ctx.lineWidth = W * .16; ctx.beginPath(); ctx.moveTo(0, top); ctx.lineTo(W, top + hh); ctx.moveTo(W, top); ctx.lineTo(0, top + hh); ctx.stroke(); break;
      case 'pale':
        ctx.fillRect(cx - W * .14, top, W * .28, hh); break;
      case 'bend':
        ctx.lineWidth = W * .2; ctx.beginPath(); ctx.moveTo(-20, top - 20); ctx.lineTo(W + 20, top + hh + 20); ctx.stroke(); break;
      case 'tierce':
        ctx.fillRect(0, top, W / 3, hh); ctx.fillRect(W * 2 / 3, top, W / 3, hh); break;
    }
    // central device: a simple star / rose
    if (h.device) {
      ctx.fillStyle = h.device;
      ctx.beginPath();
      const dy = top + hh * (h.charge === 'chevron' ? .2 : .44), R = W * .1;
      for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k & 1 ? R * .45 : R; ctx.lineTo(cx + Math.cos(a) * rr, dy + Math.sin(a) * rr); }
      ctx.fill();
    }
    ctx.restore();
    // wear: chipped paint, scratches, dirt toward the bottom
    const n = fbm(256, 6, 5, (h.seed || 3) + 5);
    const wear = fromData(256, i => { const v = n[i]; const a = smooth(.62, .72, v) * .55; return [.12, .1, .09, a]; });
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(wear, 0, 0, W, H);
    ctx.lineCap = 'round';
    for (let k = 0; k < 140; k++) {
      const x = r() * W, y = r() * H, a = r() * Math.PI, l = 6 + r() * 50;
      ctx.strokeStyle = r() < .6 ? `rgba(20,16,12,${.15 + r() * .25})` : `rgba(255,240,210,${.08 + r() * .15})`;
      ctx.lineWidth = .6 + r() * 1.5;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
    }
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(10,8,6,.35)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    if (banner) {
      // swallowtail cut (transparent)
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath(); ctx.moveTo(0, H); ctx.lineTo(cx, H * .86); ctx.lineTo(W, H); ctx.fill();
    }
    const t = tex(c, { srgb: true });
    t.wrapS = t.wrapT = T.ClampToEdgeWrapping;
    return t;
  }

  let cache = null;
  function init(renderer) {
    maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    if (cache) return cache;
    cache = {
      wall: masonry({ size: 1024, rows: 11, minW: .11, maxW: .26, seed: 12, tone: .5, toneVar: .16, mortar: .17, bevel: 9, gap: 2, normal: 5, tint: [.04, .01, -.03] }),
      floor: masonry({ size: 1024, rows: 5, minW: .16, maxW: .34, seed: 31, tone: .42, toneVar: .2, mortar: .09, bevel: 6, gap: 3, normal: 4, tint: [.02, .0, -.02], wet: true }),
      trim: masonry({ size: 512, rows: 4, minW: .2, maxW: .4, seed: 55, tone: .58, toneVar: .12, mortar: .2, bevel: 6, gap: 1.5, normal: 4, tint: [.05, .02, -.02] }),
      metal: metal(), mail: mail(), cloth: cloth(), leather: leather(),
      heraldry, fbm, rng
    };
    for (const t of [cache.mail.map, cache.mail.normal]) t.repeat.set(16, 3);
    for (const t of [cache.metal.rough, cache.metal.grime]) t.repeat.set(2, 1);
    for (const t of [cache.cloth.map, cache.cloth.normal]) t.repeat.set(3, 3);
    return cache;
  }
  return { init };
})();
