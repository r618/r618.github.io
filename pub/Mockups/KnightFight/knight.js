// Armoured knight: hierarchical rig, two-bone IK (arms + legs), foot-planting step planner,
// layered pose blending (base pose + timed action clips + springs + procedural motion),
// verlet cloth (cape, tabard) and a plume. Materials support a dissolve / hit-flash shader patch.
window.KFKnight = (() => {
  const T = THREE, TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const V3 = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
  const Y = V3(0, 1, 0);
  const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
  const EASE = {
    lin: t => t, in: t => t * t * t, out: t => 1 - Math.pow(1 - t, 3), inOut: t => t * t * (3 - 2 * t),
    snap: t => 1 - Math.pow(1 - t, 5), smoother: t => t * t * t * (t * (t * 6 - 15) + 10),
    back: t => { const c = 1.6; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }
  };

  const DIM = { thigh: .44, shin: .44, ankle: .085, upper: .29, fore: .27 };

  // ---------------- Poses (root space, knight faces +Z, its right hand is -X) ----------------
  const KEYS = ['hips', 'hipsRot', 'spine', 'chest', 'head', 'hR', 'aR', 'pR', 'hL', 'aL', 'uL', 'pL', 'look'];
  const BASE = {
    hips: [0, .96, 0], hipsRot: [0, 0, 0], spine: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0],
    hR: [-.3, 1, .2], aR: [0, .4, 1], pR: [-.5, -.8, -.4], hL: [.3, 1, .2], aL: [.3, 0, 1], uL: [0, 1, 0], pL: [.6, -.8, -.4], look: [1]
  };
  const pose = (o, stance = 'combat') => { const p = { stance }; for (const k of KEYS) p[k] = (o[k] || BASE[k]).slice(); return p; };
  const POSES = {
    stance: pose({ hips: [0, .95, 0], hipsRot: [0, -.2, 0], spine: [.03, -.05, 0], chest: [.05, -.08, 0], hR: [-.3, 1.1, .24], aR: [.12, .95, .22], pR: [-.5, -.9, -.2], hL: [.3, 1.06, .3], aL: [.4, 0, .92], pL: [.8, -.8, -.4] }),
    guard: pose({ hips: [0, .9, -.03], hipsRot: [0, -.3, 0], spine: [.08, -.05, 0], chest: [.12, -.12, 0], head: [.15, 0, 0], hL: [.05, 1.36, .44], aL: [0, .08, 1], uL: [0, 1, -.1], pL: [1, -.4, -.3], hR: [-.28, 1.22, -.04], aR: [.12, .92, -.3], pR: [-.7, -.6, -.3], look: [.6] }),
    blockHit: pose({ hips: [0, .9, -.1], hipsRot: [0, -.35, 0], spine: [-.04, -.05, 0], chest: [-.1, -.18, 0], head: [-.12, 0, 0], hL: [.08, 1.42, .3], aL: [0, .35, 1], uL: [0, 1, .2], pL: [1, -.4, -.3], hR: [-.32, 1.2, -.08], aR: [.1, .9, -.4], pR: [-.7, -.6, -.3], look: [.3] }),
    parryWind: pose({ hips: [0, .93, 0], hipsRot: [0, -.15, 0], chest: [.04, -.12, 0], hR: [-.3, 1.32, .2], aR: [.4, .9, -.1], pR: [-.8, -.4, -.2], hL: [.34, 1.05, .2], aL: [.6, 0, .8], pL: [.8, -.7, -.4] }),
    parry: pose({ hips: [0, .93, .02], hipsRot: [0, .08, 0], spine: [.04, .1, 0], chest: [.06, .22, 0], head: [.05, 0, 0], hR: [.02, 1.24, .46], aR: [-.3, .95, .12], pR: [-.8, -.5, -.2], hL: [.36, 1.02, .12], aL: [.75, 0, .65], pL: [.8, -.7, -.4], look: [.8] }),
    parryHit: pose({ hips: [0, .91, -.04], hipsRot: [0, .1, 0], spine: [0, .12, 0], chest: [-.04, .3, 0], hR: [.12, 1.3, .36], aR: [-.6, .78, -.05], pR: [-.8, -.5, -.2], hL: [.38, 1.0, .1], aL: [.75, 0, .65], pL: [.8, -.7, -.4], look: [.5] }),
    parryHigh: pose({ hips: [0, .9, 0], hipsRot: [0, -.05, 0], chest: [.04, .05, 0], head: [.1, 0, 0], hR: [-.08, 1.6, .36], aR: [.95, .18, .1], pR: [-1, -.1, -.2], hL: [.3, 1.1, .3], aL: [0, 0, 1], pL: [.8, -.7, -.4], look: [.7] }),
    windup: pose({ hips: [0, .97, -.06], hipsRot: [0, -.32, 0], spine: [-.04, -.08, 0], chest: [-.08, -.22, 0], head: [.05, .1, 0], hR: [-.24, 1.74, -.06], aR: [.3, .72, -.62], pR: [-.8, .3, .5], hL: [.26, 1.2, .4], aL: [-.2, 0, 1], pL: [.8, -.7, -.4] }),
    strikeMid: pose({ hips: [0, .94, .1], hipsRot: [0, 0, 0], chest: [.1, .05, 0], hR: [-.08, 1.72, .32], aR: [.05, .95, .3], pR: [-.9, -.1, -.2], hL: [.28, 1.15, .36], aL: [-.1, 0, 1], pL: [.8, -.7, -.4] }, 'lunge'),
    strike: pose({ hips: [0, .86, .24], hipsRot: [0, .28, 0], spine: [.15, .08, 0], chest: [.25, .22, 0], head: [.12, -.05, 0], hR: [.18, 1.0, .68], aR: [.5, -.45, .74], pR: [-.6, -.6, -.4], hL: [.34, 1.0, .2], aL: [.8, 0, .6], pL: [.9, -.5, -.3] }, 'lunge'),
    follow: pose({ hips: [0, .86, .22], hipsRot: [0, .35, 0], spine: [.15, .1, 0], chest: [.3, .3, 0], head: [.1, -.05, 0], hR: [.3, .86, .5], aR: [.72, -.6, .3], pR: [-.5, -.7, -.5], hL: [.34, 1.0, .2], aL: [.8, 0, .6], pL: [.9, -.5, -.3] }, 'lunge'),
    hit: pose({ hips: [0, .92, -.12], spine: [-.15, 0, 0], chest: [-.28, 0, 0], head: [-.35, 0, 0], hR: [-.5, 1.25, -.1], aR: [-.5, .4, -.75], pR: [-.6, -.3, -.7], hL: [.52, 1.22, -.05], aL: [.9, .2, .2], pL: [.7, -.3, -.6], look: [0] }),
    stagger: pose({ hips: [0, .84, -.08], spine: [.18, 0, .06], chest: [.28, 0, .08], head: [.45, 0, .1], hR: [-.36, .8, .18], aR: [0, -.6, .8], pR: [-.4, -.9, -.2], hL: [.38, .88, .12], aL: [.7, -.3, .6], pL: [.6, -.8, -.3], look: [0] }, 'wide'),
    kneel: pose({ hips: [0, .56, -.06], hipsRot: [0, .1, 0], spine: [.25, 0, .05], chest: [.32, 0, .05], head: [.6, 0, .1], hR: [-.33, .42, .24], aR: [.1, -.9, .3], pR: [-.5, -.5, -.6], hL: [.32, .5, .24], aL: [.4, -.3, .85], pL: [.6, -.5, -.6], look: [0] }, 'kneel'),
    slump: pose({ hips: [0, .48, -.03], hipsRot: [0, .15, .05], spine: [.42, 0, .1], chest: [.5, .05, .12], head: [.75, 0, .25], hR: [-.3, .28, .36], aR: [.1, -.9, .3], pR: [-.5, -.5, -.6], hL: [.28, .32, .32], aL: [.4, -.3, .85], pL: [.6, -.5, -.6], look: [0] }, 'kneel'),
    salute: pose({ hips: [0, 1.0, 0], chest: [-.04, 0, 0], head: [-.06, 0, 0], hR: [-.04, 1.4, .3], aR: [0, 1, .06], pR: [-1, -.6, -.1], hL: [.3, 1.0, .14], aL: [.9, 0, .4], pL: [.8, -.8, -.3] }, 'neutral'),
    carry: pose({ hips: [0, 1.0, 0], chest: [.04, 0, 0], hR: [-.3, .98, .14], aR: [-.05, .3, 1], pR: [-.3, -1, -.5], hL: [.31, 1.04, .12], aL: [.95, 0, .3], pL: [.6, -.8, -.4], look: [.6] }, 'neutral'),
    dodge: pose({ hips: [0, .84, -.04], hipsRot: [0, -.3, 0], spine: [.15, 0, 0], chest: [.2, -.1, 0], head: [.2, 0, 0], hL: [.12, 1.22, .42], aL: [0, .05, 1], pL: [1, -.4, -.3], hR: [-.3, 1.1, 0], aR: [.15, .9, -.2], pR: [-.7, -.6, -.3], look: [.8] }, 'wide'),
    taunt: pose({ hips: [0, .98, 0], hipsRot: [0, -.1, 0], chest: [-.1, -.05, 0], head: [-.15, .1, 0], hR: [-.42, 1.5, .1], aR: [.3, .9, .2], pR: [-1, -.2, -.2], hL: [.3, 1.08, .3], aL: [-.1, 0, 1], pL: [.8, -.7, -.4] }, 'combat')
  };
  // [x, z, yaw] per foot (root space); optional pitch/lift for kneeling
  const STANCE = {
    combat: { L: [.15, .13, .32], R: [-.15, -.12, -.6] },
    neutral: { L: [.12, .02, .08], R: [-.12, -.02, -.08] },
    wide: { L: [.21, .15, .35], R: [-.2, -.18, -.6] },
    lunge: { L: [.16, .42, .25], R: [-.15, -.18, -.6] },
    kneel: { L: [.17, .3, .15], R: [-.15, -.38, -.15], pitchR: .95, liftR: .06 }
  };

  const clonePose = p => { const o = { stance: p.stance }; for (const k of KEYS) o[k] = p[k].slice(); return o; };
  function lerpPose(out, a, b, f) {
    for (const k of KEYS) { const A = a[k], B = b[k], O = out[k]; for (let i = 0; i < A.length; i++) O[i] = A[i] + (B[i] - A[i]) * f; }
    out.stance = f > 0.001 ? b.stance : a.stance;
    return out;
  }

  // Action clips: keys are [pose, time, ease]; '$from' = pose when the clip started, '$base' = live base pose.
  const CLIPS = {
    salute: () => ({ keys: [['$from', 0], ['salute', .45, 'inOut'], ['salute', 1.0], ['$base', 1.45, 'inOut']] }),
    taunt: () => ({ keys: [['$from', 0], ['taunt', .35, 'out'], ['taunt', .8], ['$base', 1.2, 'inOut']], events: [[.32, 'taunt']] }),
    guard: (hold = .9, s = .16) => ({ keys: [['$from', 0], ['guard', s, 'snap'], ['guard', s + hold], ['$base', s + hold + .4, 'inOut']], flags: { guard: [0, s + hold + .15] } }),
    dodge: (hold = .5) => ({ keys: [['$from', 0], ['dodge', .14, 'snap'], ['dodge', .14 + hold], ['$base', .14 + hold + .35, 'inOut']], flags: { guard: [0, .3 + hold] } }),
    parry: (hold = .45, s = .1) => ({ keys: [['$from', 0], ['parryWind', s, 'out'], ['parry', s + .1, 'snap'], ['parry', s + .1 + hold], ['$base', s + hold + .5, 'inOut']], flags: { parry: [s * .6, s + .1 + hold + .1] } }),
    parryHigh: (hold = .5) => ({ keys: [['$from', 0], ['parryHigh', .16, 'snap'], ['parryHigh', .16 + hold], ['$base', .16 + hold + .4, 'inOut']], flags: { parry: [.05, .16 + hold + .1] } }),
    attack: (w = .8) => ({
      keys: [['$from', 0], ['windup', w * .8, 'inOut'], ['windup', w], ['strikeMid', w + .07, 'in'], ['strike', w + .16, 'out'], ['follow', w + .42, 'out'], ['$base', w + 1.05, 'inOut']],
      events: [[w * .45, 'glint'], [w, 'swing'], [w + .13, 'strike']],
      flags: { vulnerable: [0, w + .13], windup: [w * .3, w], attacking: [w, w + .3],
        coverable: [0, w], committed: [0, w + .18] }
    }),
    blockHit: () => ({ keys: [['$from', 0], ['blockHit', .06, 'snap'], ['guard', .32, 'out'], ['$base', .75, 'inOut']], flags: { guard: [0, .5] } }),
    parryHit: () => ({ keys: [['$from', 0], ['parryHit', .06, 'snap'], ['parry', .3, 'out'], ['$base', .7, 'inOut']], flags: { parry: [0, .4] } }),
    recoil: duration => ({
      keys: [['$from', 0], ['hit', .075, 'snap'], ['stagger', duration * .54, 'inOut'], ['$base', duration, 'out']]
    }),
    death: () => ({
      keys: [['$from', 0], ['hit', .08, 'snap'], ['stagger', .5, 'out'], ['kneel', 1.0, 'inOut'], ['slump', 1.7, 'inOut'], ['slump', 9]],
      events: [[.42, 'drop'], [.95, 'kneel'], [.75, 'dissolve']]
    })
  };

  class Spring {
    constructor(k = 160, c = 16) { this.x = 0; this.v = 0; this.k = k; this.c = c; }
    update(dt, target = 0) { const a = -this.k * (this.x - target) - this.c * this.v; this.v += a * dt; this.x += this.v * dt; return this.x; }
    kick(v) { this.v += v; }
  }

  // ---------------- materials ----------------
  const DIS_GLSL = `
    uniform float uDis; uniform float uFlash; uniform vec3 uEdge; uniform vec3 uFlashCol; varying vec3 vKPos;
    float kH(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
    float kN(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(mix(kH(i),kH(i+vec3(1,0,0)),f.x),mix(kH(i+vec3(0,1,0)),kH(i+vec3(1,1,0)),f.x),f.y),
                 mix(mix(kH(i+vec3(0,0,1)),kH(i+vec3(1,0,1)),f.x),mix(kH(i+vec3(0,1,1)),kH(i+vec3(1,1,1)),f.x),f.y),f.z);}`;
  function patch(mat, U) {
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = 'varying vec3 vKPos;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvKPos=(modelMatrix*vec4(transformed,1.0)).xyz;');
      sh.fragmentShader = DIS_GLSL + '\n' + sh.fragmentShader
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          float kn=kN(vKPos*8.)*.6+kN(vKPos*21.)*.3+(1.-clamp(vKPos.y/2.1,0.,1.))*.18;
          float kth=uDis*1.25-.12;
          if(uDis>0.0005 && kn<kth) discard;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          if(uDis>0.0005) totalEmissiveRadiance+=uEdge*smoothstep(kth+.07,kth,kn)*7.;
          totalEmissiveRadiance+=uFlashCol*uFlash;`);
    };
    mat.customProgramCacheKey = () => 'kfdis' + mat.type;
    return mat;
  }

  function makeMats(pal, tex, U) {
    const ds = { side: T.DoubleSide };
    const steel = new T.MeshPhysicalMaterial({ color: pal.steel, metalness: 1, roughness: pal.rough ?? .3, roughnessMap: tex.metal.rough, map: tex.metal.grime, envMapIntensity: 1.35, ...ds });
    const dark = new T.MeshPhysicalMaterial({ color: pal.dark, metalness: 1, roughness: .48, roughnessMap: tex.metal.rough, map: tex.metal.grime, envMapIntensity: 1.1, ...ds });
    const gold = new T.MeshPhysicalMaterial({ color: pal.trim, metalness: 1, roughness: .3, roughnessMap: tex.metal.rough, envMapIntensity: 1.4, ...ds });
    const mail = new T.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 1, roughness: .45, map: tex.mail.map, normalMap: tex.mail.normal, normalScale: new T.Vector2(1.4, 1.4), envMapIntensity: 1.1, ...ds });
    const leather = new T.MeshStandardMaterial({ color: 0x5a3c2a, roughness: .7, map: tex.leather.map, normalMap: tex.leather.normal, envMapIntensity: .5, ...ds });
    const cloth = new T.MeshPhysicalMaterial({ color: pal.cloth, roughness: .85, sheen: 1, sheenRoughness: .5, sheenColor: new T.Color(pal.cloth).lerp(new T.Color(1, 1, 1), .35), map: tex.cloth.map, normalMap: tex.cloth.normal, envMapIntensity: .45, ...ds });
    const plume = cloth.clone(); plume.color = new T.Color(pal.plume ?? pal.cloth);
    const inner = new T.MeshStandardMaterial({ color: 0x050505, roughness: .9, emissive: new T.Color(pal.eyes || 0x000000), emissiveIntensity: 1, ...ds });
    const blade = new T.MeshPhysicalMaterial({ color: 0xd8dde3, metalness: 1, roughness: .16, roughnessMap: tex.metal.rough, envMapIntensity: 1.7, emissive: new T.Color(0, 0, 0), ...ds });
    const heraldry = tex.heraldry(pal.heraldry);
    heraldry.repeat.set(1 / .56, 1 / .7); heraldry.offset.set(.5, .37 / .7);
    const shield = new T.MeshPhysicalMaterial({ map: heraldry, roughness: .55, metalness: .05, clearcoat: .35, clearcoatRoughness: .4, envMapIntensity: .8, ...ds });
    const M = { steel, dark, gold, mail, leather, cloth, plume, inner, blade, shield };
    for (const m of Object.values(M)) patch(m, U);
    return M;
  }

  const L2 = pts => pts.map(p => new T.Vector2(p[0], p[1]));
  const lathe = (pts, seg = 24, ps = 0, pl = TAU) => new T.LatheGeometry(L2(pts), seg, ps, pl);

  function bladeGeo() {
    // edges along local X, flats face local Y (towards the viewer in most poses), blade runs along +Z
    const rings = [[.085, .03, .008], [.2, .029, .0075], [.55, .025, .007], [.82, .018, .005], [.95, .008, .003], [1.0, .0005, .0003]];
    const ring = r => [[-r[1], 0, r[0]], [0, r[2], r[0]], [r[1], 0, r[0]], [0, -r[2], r[0]]];
    const pos = [];
    for (let i = 0; i < rings.length - 1; i++) {
      const a = ring(rings[i]), b = ring(rings[i + 1]);
      for (let k = 0; k < 4; k++) { const k2 = (k + 1) % 4; pos.push(...a[k], ...a[k2], ...b[k2], ...a[k], ...b[k2], ...b[k]); }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    return g;
  }

  function shieldGeo() {
    const s = new T.Shape();
    s.moveTo(-.27, .32); s.quadraticCurveTo(0, .35, .27, .32);
    s.bezierCurveTo(.28, .05, .22, -.2, 0, -.37);
    s.bezierCurveTo(-.22, -.2, -.28, .05, -.27, .32);
    const g = new T.ExtrudeGeometry(s, { depth: .022, bevelEnabled: true, bevelThickness: .008, bevelSize: .008, bevelSegments: 2, curveSegments: 20 });
    g.translate(0, 0, -.011);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - p.getX(i) * p.getX(i) * .55);
    g.computeVertexNormals();
    const pts = s.getSpacedPoints(80).map(v => V3(v.x, v.y, .019 - v.x * v.x * .55));
    const rim = new T.TubeGeometry(new T.CatmullRomCurve3(pts, true), 120, .011, 6, true);
    return { face: g, rim, pts };
  }

  // ---------------- cloth ----------------
  class Cloth {
    constructor(scene, mat, cols, rows, topW, botW, len, part) {
      Object.assign(this, { cols, rows, scene });
      const n = cols * rows;
      this.p = new Float32Array(n * 3); this.o = new Float32Array(n * 3);
      const lay = (r, c) => { const w = topW + (botW - topW) * r / (rows - 1); return [(c / (cols - 1) - .5) * w, -r * len / (rows - 1)]; };
      this.cons = [];
      const link = (r1, c1, r2, c2, s = 1) => { const a = lay(r1, c1), b = lay(r2, c2); this.cons.push(r1 * cols + c1, r2 * cols + c2, Math.hypot(a[0] - b[0], a[1] - b[1]), s); };
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        if (c + 1 < cols) link(r, c, r, c + 1);
        if (r + 1 < rows) link(r, c, r + 1, c);
        if (r + 1 < rows && c + 1 < cols) { link(r, c, r + 1, c + 1, .5); link(r, c + 1, r + 1, c, .5); }
        if (r + 2 < rows) link(r, c, r + 2, c, .4);
      }
      this.lay = lay;
      const g = new T.BufferGeometry(), uv = [], idx = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) uv.push(c / (cols - 1), 1 - r / (rows - 1));
      for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) { const a = r * cols + c; idx.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1); }
      g.setAttribute('position', new T.BufferAttribute(this.p, 3).setUsage(T.DynamicDrawUsage));
      g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
      this.geo = g;
      this.mesh = new T.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.receiveShadow = true;
      this.mesh.userData.part = part;
      scene.add(this.mesh);
      this.placed = false;
    }
    place(anchor, down) {
      const a = V3();
      for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
        anchor(c, a); const l = this.lay(r, c), i = (r * this.cols + c) * 3;
        this.p[i] = a.x + down.x * -l[1]; this.p[i + 1] = a.y + down.y * -l[1]; this.p[i + 2] = a.z + down.z * -l[1];
      }
      this.o.set(this.p); this.placed = true;
    }
    step(dt, anchor, colliders, wind = 0, plane = null) {
      const { p, o, cols, rows } = this, n = cols * rows, a = V3();
      const h = Math.min(dt, 1 / 30), sub = 2, sh = h / sub, g = -9.8 * sh * sh;
      for (let s = 0; s < sub; s++) {
        for (let i = cols; i < n; i++) {
          const j = i * 3;
          const vx = (p[j] - o[j]) * .985, vy = (p[j + 1] - o[j + 1]) * .985, vz = (p[j + 2] - o[j + 2]) * .985;
          o[j] = p[j]; o[j + 1] = p[j + 1]; o[j + 2] = p[j + 2];
          p[j] += vx + wind * sh * sh; p[j + 1] += vy + g; p[j + 2] += vz;
        }
        for (let c = 0; c < cols; c++) { anchor(c, a); p[c * 3] = o[c * 3] = a.x; p[c * 3 + 1] = o[c * 3 + 1] = a.y; p[c * 3 + 2] = o[c * 3 + 2] = a.z; }
        for (let it = 0; it < 4; it++) {
          const C = this.cons;
          for (let k = 0; k < C.length; k += 4) {
            const i = C[k] * 3, j = C[k + 1] * 3, rest = C[k + 2], st = C[k + 3];
            const dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], dz = p[j + 2] - p[i + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
            const diff = (d - rest) / d * .5 * st;
            const pi = C[k] < cols ? 0 : 1, pj = C[k + 1] < cols ? 0 : 1, w = pi + pj; if (!w) continue;
            const f = 2 / w;
            p[i] += dx * diff * f * pi; p[i + 1] += dy * diff * f * pi; p[i + 2] += dz * diff * f * pi;
            p[j] -= dx * diff * f * pj; p[j + 1] -= dy * diff * f * pj; p[j + 2] -= dz * diff * f * pj;
          }
          for (let i = cols; i < n; i++) {
            const j = i * 3;
            for (const col of colliders) {
              const dx = p[j] - col.c.x, dy = p[j + 1] - col.c.y, dz = p[j + 2] - col.c.z, d2 = dx * dx + dy * dy + dz * dz;
              if (d2 < col.r * col.r) { const d = Math.sqrt(d2) || 1e-6, k = col.r / d; p[j] = col.c.x + dx * k; p[j + 1] = col.c.y + dy * k; p[j + 2] = col.c.z + dz * k; }
            }
            if (plane) { const n = plane.n, s = n.x * p[j] + n.y * p[j + 1] + n.z * p[j + 2] - plane.d; if (s > 0) { p[j] -= n.x * s; p[j + 1] -= n.y * s; p[j + 2] -= n.z * s; } }
            if (p[j + 1] < .015) p[j + 1] = .015;
          }
        }
      }
      this.geo.attributes.position.needsUpdate = true;
      this.geo.computeVertexNormals();
      this.geo.computeBoundingSphere();
    }
    dispose() { this.scene.remove(this.mesh); this.geo.dispose(); }
  }

  class Plume {
    constructor(scene, mat, n = 8) {
      this.scene = scene; this.n = n;
      this.rest = Array.from({ length: n }, (_, i) => V3(0, .31 + i * .05 - i * i * .007, -.035 - i * .045));
      this.p = this.rest.map(v => v.clone()); this.o = this.rest.map(v => v.clone());
      this.meshes = [];
      for (let i = 0; i < n - 1; i++) {
        const t = i / (n - 2), r = .022 + Math.sin(Math.min(1, t * 1.3) * Math.PI) * .03;
        const g = new T.CylinderGeometry(r * .9, r, 1, 9, 1, true); g.translate(0, .5, 0);
        const m = new T.Mesh(g, mat); m.castShadow = true; m.frustumCulled = false; m.userData.part = 'head';
        scene.add(m); this.meshes.push(m);
      }
      this.placed = false;
    }
    step(dt, head) {
      const h = Math.min(dt, 1 / 30), w = V3();
      if (!this.placed) { this.p.forEach((p, i) => { head.localToWorld(p.copy(this.rest[i])); this.o[i].copy(p); }); this.placed = true; }
      head.localToWorld(this.p[0].copy(this.rest[0]));
      for (let i = 1; i < this.n; i++) {
        const p = this.p[i], o = this.o[i];
        const vx = (p.x - o.x) * .94, vy = (p.y - o.y) * .94, vz = (p.z - o.z) * .94; o.copy(p);
        p.x += vx; p.y += vy - 3 * h * h; p.z += vz;
        head.localToWorld(w.copy(this.rest[i]));
        p.lerp(w, .07 + .2 * (1 - i / this.n));
      }
      for (let it = 0; it < 3; it++) for (let i = 1; i < this.n; i++) {
        const a = this.p[i - 1], b = this.p[i], rest = this.rest[i].distanceTo(this.rest[i - 1]);
        w.subVectors(b, a); const d = w.length() || 1e-6; b.copy(a).addScaledVector(w, rest / d);
      }
      for (let i = 0; i < this.n - 1; i++) {
        const m = this.meshes[i], a = this.p[i], b = this.p[i + 1];
        w.subVectors(b, a); const l = w.length();
        m.position.copy(a); m.quaternion.setFromUnitVectors(Y, w.multiplyScalar(1 / (l || 1))); m.scale.set(1, l * 1.15, 1);
      }
    }
    dispose() { for (const m of this.meshes) { this.scene.remove(m); m.geometry.dispose(); } }
  }

  // ---------------- IK helpers ----------------
  const _m = new T.Matrix4(), _x = V3(), _y = V3(), _z = V3();
  function quatYZ(yAxis, zHint, out) { // exact Y, Z orthogonalised
    _y.copy(yAxis).normalize(); _z.copy(zHint).addScaledVector(_y, -zHint.dot(_y));
    if (_z.lengthSq() < 1e-8) { _z.set(0, 0, 1).addScaledVector(_y, -_y.z); if (_z.lengthSq() < 1e-8) _z.set(1, 0, 0); }
    _z.normalize(); _x.crossVectors(_y, _z);
    return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
  }
  function quatZY(zAxis, yHint, out) { // exact Z, Y orthogonalised
    _z.copy(zAxis).normalize(); _y.copy(yHint).addScaledVector(_z, -yHint.dot(_z));
    if (_y.lengthSq() < 1e-8) { _y.set(0, 1, 0).addScaledVector(_z, -_z.y); if (_y.lengthSq() < 1e-8) _y.set(1, 0, 0); }
    _y.normalize(); _x.crossVectors(_y, _z);
    return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
  }
  const _A = V3(), _D = V3(), _Bd = V3(), _K = V3(), _E = V3(), _t = V3(), _pq = new T.Quaternion(), _qi = new T.Quaternion();
  function ik(upper, lower, l1, l2, target, pole, qU, qL) {
    upper.parent.updateWorldMatrix(true, false);
    _A.copy(upper.position).applyMatrix4(upper.parent.matrixWorld);
    _D.subVectors(target, _A);
    const dist = clamp(_D.length(), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3); _D.normalize();
    const cosA = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
    _Bd.copy(pole).addScaledVector(_D, -pole.dot(_D));
    if (_Bd.lengthSq() < 1e-8) _Bd.set(0, 0, 1).addScaledVector(_D, -_D.z);
    _Bd.normalize();
    _K.copy(_A).addScaledVector(_D, cosA * l1).addScaledVector(_Bd, sinA * l1);
    _E.copy(_A).addScaledVector(_D, dist);
    quatYZ(_t.subVectors(_A, _K), _Bd, qU);
    quatYZ(_t.subVectors(_K, _E), _Bd, qL);
    upper.parent.getWorldQuaternion(_pq);
    upper.quaternion.copy(_pq.invert()).multiply(qU);
    lower.quaternion.copy(_qi.copy(qU).invert()).multiply(qL);
  }

  // ---------------- foot planner ----------------
  class Feet {
    constructor(k) { this.k = k; this.L = this.mk(); this.R = this.mk(); this.onStep = null; }
    mk() { return { pos: V3(), plant: V3(), from: V3(), to: V3(), t: 1, dur: .3, yaw: 0, yawFrom: 0, yawTo: 0, pitch: 0, bp: 0, pFrom: 0, pTo: 0, bl: 0, lFrom: 0, lTo: 0, lift: .08 }; }
    desired(side, out, lead) {
      const k = this.k, st = STANCE[k.stance] || STANCE.combat, s = st[side];
      out.set(s[0], 0, s[1]).applyAxisAngle(Y, k.yaw).add(k.pos).addScaledVector(k.vel, lead); out.y = 0;
      return { yaw: k.yaw + s[2], pitch: (side === 'R' ? st.pitchR : st.pitchL) || 0, lift: (side === 'R' ? st.liftR : st.liftL) || 0 };
    }
    reset() {
      for (const side of ['L', 'R']) {
        const f = this[side], d = this.desired(side, f.plant, 0);
        f.pos.copy(f.plant); f.t = 1; f.yaw = d.yaw; f.bp = f.pitch = d.pitch; f.bl = d.lift;
      }
    }
    update(dt) {
      const k = this.k, speed = Math.hypot(k.vel.x, k.vel.z), tmp = _t;
      for (const side of ['L', 'R']) {
        const f = this[side];
        if (f.t >= 1) { f.pos.copy(f.plant); continue; }
        f.t = Math.min(1, f.t + dt / f.dur);
        if (f.t < .6 && !k.frozen) {
          const d = this.desired(side, tmp, f.dur * (1 - f.t) * .8 + .04);
          f.to.lerp(tmp, Math.min(1, dt * 14)); f.yawTo = d.yaw; f.pTo = d.pitch; f.lTo = d.lift;
        }
        const e = EASE.smoother(f.t);
        f.pos.lerpVectors(f.from, f.to, e); f.pos.y = Math.sin(Math.PI * f.t) * f.lift;
        f.yaw = f.yawFrom + angDiff(f.yawTo, f.yawFrom) * e;
        f.bp = f.pFrom + (f.pTo - f.pFrom) * e; f.bl = f.lFrom + (f.lTo - f.lFrom) * e;
        f.pitch = f.bp + .5 * Math.sin(Math.PI * f.t) * (.5 - f.t) * Math.min(1, f.lift / .06);
        if (f.t >= 1) { f.plant.copy(f.to); f.pos.copy(f.plant); this.onStep && this.onStep(side, f.plant, speed); }
      }
      if (k.frozen) return;
      const kneel = k.stance === 'kneel';
      const thresh = kneel ? .03 : speed > .25 ? .05 : .1;
      let best = null, bestErr = 0, bestD = null;
      const cand = V3();
      for (const side of ['L', 'R']) {
        const f = this[side], o = this[side === 'L' ? 'R' : 'L'];
        if (f.t < 1) continue;
        if (o.t < (speed > 1 ? .45 : .7)) continue;
        const d = this.desired(side, cand, .2);
        const err = cand.distanceTo(f.plant) + Math.abs(angDiff(d.yaw, f.yaw)) * .12 + Math.abs(d.pitch - f.bp) * .1 + Math.abs(d.lift - f.bl);
        if (err > thresh && err > bestErr) { best = side; bestErr = err; bestD = d; tmp.copy(cand); }
      }
      if (best) {
        const f = this[best];
        f.from.copy(f.plant); f.to.copy(tmp); f.t = 0;
        f.dur = (kneel ? .2 : clamp(.33 - speed * .05, .2, .33)) * (k.stepScale || 1);
        f.lift = kneel ? .05 : clamp(.05 + speed * .04 + bestErr * .1, .05, .13);
        f.yawFrom = f.yaw; f.yawTo = bestD.yaw; f.pFrom = f.bp; f.pTo = bestD.pitch; f.lFrom = f.bl; f.lTo = bestD.lift;
      }
    }
  }

  // ---------------- knight ----------------
  let SEQ = 0;
  class Knight {
    constructor(ctx, pal) {
      this.ctx = ctx; this.pal = pal; this.id = ++SEQ; this.seed = Math.random() * 100;
      const scene = ctx.scene;
      this.U = { uDis: { value: 0 }, uFlash: { value: 0 }, uEdge: { value: new T.Color(1, .42, .1) }, uFlashCol: { value: new T.Color(1, 1, 1) } };
      const M = this.M = makeMats(pal, ctx.tex, this.U);
      const root = this.root = new T.Group(); scene.add(root);
      const B = this.B = {};
      const bone = (name, parent, pos) => { const o = new T.Group(); o.name = name; o.position.set(...pos); parent.add(o); B[name] = o; return o; };
      const add = (parent, geo, mat, part = 'body', pos, rot, scale) => {
        const m = new T.Mesh(geo, mat); if (pos) m.position.set(...pos); if (rot) m.rotation.set(...rot); if (scale) m.scale.set(...scale);
        m.userData.part = part; parent.add(m); return m;
      };

      const hips = bone('hips', root, [0, .96, 0]); hips.rotation.order = 'YXZ';
      const spine = bone('spine', hips, [0, .1, 0]); spine.rotation.order = 'YXZ';
      const chest = bone('chest', spine, [0, .2, 0]); chest.rotation.order = 'YXZ';
      const neck = bone('neck', chest, [0, .31, 0]); neck.rotation.order = 'YXZ';
      const head = bone('head', neck, [0, .07, 0]); head.rotation.order = 'YXZ';

      // --- pelvis: mail skirt, faulds, belt
      add(hips, lathe([[.17, .03], [.2, -.08], [.228, -.17], [.236, -.24]], 30), M.mail, 'body', null, null, [1, 1, .8]);
      for (let i = 0; i < 3; i++) {
        const top = .07 - i * .058, r0 = .192 + i * .013;
        add(hips, lathe([[r0, top], [r0 + .016, top - .07]], 30), i === 2 ? M.steel : M.steel, 'body', null, null, [1, 1, .78]);
        add(hips, new T.TorusGeometry(r0 + .016, .0055, 5, 30), M.gold, 'body', [0, top - .07, 0], [Math.PI / 2, 0, 0], [1, .78, 1]);
      }
      add(hips, new T.TorusGeometry(.198, .016, 6, 30), M.leather, 'body', [0, .085, 0], [Math.PI / 2, 0, 0], [1, .8, 1]);
      add(hips, new T.BoxGeometry(.055, .045, .02), M.gold, 'body', [0, .085, .165]);

      // --- abdomen plackart
      add(spine, lathe([[.188, -.03], [.197, .06], [.207, .2]], 30), M.steel, 'body', null, null, [1, 1, .76]);
      add(spine, lathe([[.2, .07], [.203, .12]], 30), M.dark, 'body', null, null, [1, 1, .77]);

      // --- breastplate
      add(chest, lathe([[.205, -.03], [.228, .05], [.24, .14], [.236, .21], [.212, .27], [.165, .305], [.11, .315]], 34), M.steel, 'body', [0, 0, .006], null, [1, 1, .74]);
      add(chest, new T.BoxGeometry(.012, .27, .016), M.steel, 'body', [0, .14, .18], [-.18, 0, 0]);
      add(chest, new T.TorusGeometry(.112, .009, 6, 26), M.gold, 'body', [0, .312, .004], [Math.PI / 2, 0, 0], [1, .76, 1]);
      add(chest, new T.TorusGeometry(.205, .008, 6, 30), M.gold, 'body', [0, -.03, .006], [Math.PI / 2, 0, 0], [1, .74, 1]);
      // pigeon-breast highlight plate
      add(chest, new T.SphereGeometry(.16, 20, 12, -1.0, 2.0, .9, 1.0), M.steel, 'body', [0, .11, .045], null, [1, 1.2, .8]);

      // --- gorget
      add(neck, lathe([[.13, -.06], [.142, -.02], [.128, .04], [.095, .085]], 26), M.steel, 'body', null, null, [1, 1, .92]);
      add(neck, lathe([[.142, -.05], [.146, -.035]], 26), M.gold, 'body', null, null, [1, 1, .92]);

      // --- great bascinet: back shell, snouted visor, dark inner with eye glow
      const helm = [[.104, -.06], [.128, -.02], [.138, .05], [.142, .12], [.138, .18], [.12, .24], [.08, .285], [.03, .305], [.001, .308]];
      add(head, lathe(helm, 30, .95, TAU - 1.9), M.steel, 'head', null, null, [1, 1, 1.12]);
      add(head, new T.SphereGeometry(.128, 18, 12), M.inner, 'head', [0, .12, .005], null, [1, 1.25, 1.12]);
      const visorLow = lathe([[.11, -.07], [.135, -.02], [.146, .05], [.149, .115]], 24, -1.2, 2.4);
      const visorTop = lathe([[.151, .14], [.147, .18], [.128, .24], [.088, .286], [.04, .304]], 24, -1.25, 2.5);
      for (const g of [visorLow, visorTop]) {
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(x, z);
          const snout = Math.pow(Math.max(0, Math.cos(a)), 3) * .06 * Math.exp(-Math.pow((y - .055) / .085, 2));
          p.setZ(i, z * 1.12 + snout);
        }
        g.computeVertexNormals();
      }
      add(head, visorLow, M.steel, 'head');
      add(head, visorTop, M.steel, 'head');
      // breaths
      for (let i = 0; i < 6; i++) for (const sx of [1]) add(head, new T.CylinderGeometry(.005, .005, .02, 6), M.inner, 'head', [sx * (.05 + (i % 3) * .022), .02 + Math.floor(i / 3) * .03, .17 - (i % 3) * .012], [Math.PI / 2, 0, 0]);
      for (const sx of [-1, 1]) add(head, new T.SphereGeometry(.014, 10, 8), M.gold, 'head', [sx * .15, .125, .0]);
      add(head, new T.BoxGeometry(.008, .03, .26), M.steel, 'head', [0, .3, -.02]);
      add(head, new T.CylinderGeometry(.018, .022, .04, 10), M.gold, 'head', [0, .31, -.035]);

      // --- arms
      for (const [S, sx] of [['R', -1], ['L', 1]]) {
        const sh = bone('shoulder' + S, chest, [sx * .205, .19, -.01]);
        const up = bone('upper' + S, sh, [0, 0, 0]);
        const fo = bone('fore' + S, up, [0, -DIM.upper, 0]);
        const ha = bone('hand' + S, fo, [0, -DIM.fore, 0]);
        const pad = bone('pad' + S, chest, [sx * .2, .2, -.01]);
        // pauldron: dome + three lames + gold edge
        add(pad, new T.SphereGeometry(.115, 22, 12, 0, TAU, 0, 1.35), M.steel, 'body', [sx * .03, .0, 0], [0, 0, -sx * .35], [1.05, .9, 1.1]);
        for (let i = 0; i < 3; i++) {
          const r = .118 + i * .01, yy = -.03 - i * .045;
          add(pad, lathe([[r - .01, yy + .012], [r + .006, yy - .04]], 22), i === 2 ? M.dark : M.steel, 'body', [sx * (.035 + i * .012), 0, 0], [0, 0, -sx * (.35 + i * .06)], [1, 1, 1.08]);
        }
        // rerebrace + mail at armpit
        add(up, new T.SphereGeometry(.06, 12, 10), M.mail, 'body', [0, -.03, 0]);
        add(up, lathe([[.052, -.04], [.054, -.14], [.049, -.25]], 16), M.steel, 'body');
        add(up, new T.TorusGeometry(.05, .005, 5, 16), M.gold, 'body', [0, -.25, 0], [Math.PI / 2, 0, 0]);
        // couter (elbow cop points to +Z = elbow direction)
        add(fo, new T.SphereGeometry(.056, 14, 10), M.steel, 'body');
        add(fo, new T.SphereGeometry(.075, 16, 8, 0, TAU, 0, .9), M.steel, 'body', [0, 0, .01], [Math.PI / 2, 0, 0], [1, 1, .55]);
        add(fo, new T.TorusGeometry(.062, .005, 5, 20), M.gold, 'body', [0, 0, .028]);
        // vambrace
        add(fo, lathe([[.045, -.03], [.05, -.08], [.046, -.18], [.039, -.255]], 16), M.steel, 'body');
        // gauntlet
        add(ha, lathe([[.04, .01], [.058, -.035], [.054, -.055]], 14), M.steel, 'body');
        add(ha, new T.SphereGeometry(1, 14, 10), M.dark, 'body', [0, -.075, 0], null, [.042, .046, .048]);
        add(ha, new T.SphereGeometry(1, 14, 8, 0, TAU, 0, 1.4), M.steel, 'body', [0, -.055, 0], [Math.PI, 0, 0], [.046, .03, .052]);
        for (let i = 0; i < 3; i++) add(ha, new T.TorusGeometry(.04, .006, 4, 12, Math.PI), M.steel, 'body', [0, -.088 - i * .014, 0], [0, Math.PI / 2, 0], [1, 1, 1.1]);
        // pommel side holds sword (R) / shield (L)
      }

      // --- sword (right hand). Blade along hand +Z, edges along hand Y.
      const sword = this.sword = new T.Group(); sword.position.set(0, -.075, 0); B.handR.add(sword);
      add(sword, new T.CylinderGeometry(.016, .018, .2, 10), M.leather, 'sword', [0, 0, -.02], [Math.PI / 2, 0, 0]);
      add(sword, new T.CylinderGeometry(.011, .011, .27, 8), M.gold, 'sword', [0, 0, .085], [0, 0, Math.PI / 2]);
      for (const s of [-1, 1]) add(sword, new T.SphereGeometry(.016, 10, 8), M.gold, 'sword', [s * .138, 0, .085]);
      add(sword, new T.BoxGeometry(.05, .03, .03), M.gold, 'sword', [0, 0, .085]);
      add(sword, new T.SphereGeometry(.03, 14, 10), M.gold, 'sword', [0, 0, -.14], null, [1, .7, 1]);
      this.bladeMesh = add(sword, bladeGeo(), M.blade, 'sword');
      this.bladeMesh.scale.set(1, 1, 1.0);
      this.swordTip = V3(0, 0, 1.0); this.swordBase = V3(0, 0, .1);

      // --- shield (left hand). Face along hand +Z, top along hand +Y.
      const sg = shieldGeo();
      const shield = this.shield = new T.Group(); shield.position.set(0, -.04, .07); B.handL.add(shield);
      add(shield, sg.face, [M.shield, M.dark], 'shield');
      add(shield, sg.rim, M.gold, 'shield');
      for (const [x, y] of [[-.2, .26], [.2, .26], [0, -.25], [-.17, -.02], [.17, -.02]]) add(shield, new T.SphereGeometry(.012, 8, 6), M.gold, 'shield', [x, y, .02 - x * x * .55]);
      add(shield, new T.BoxGeometry(.04, .3, .02), M.leather, 'shield', [0, 0, -.03]);

      // --- legs
      for (const [S, sx] of [['R', -1], ['L', 1]]) {
        const th = bone('thigh' + S, hips, [sx * .105, -.07, 0]);
        const sn = bone('shin' + S, th, [0, -DIM.thigh, 0]);
        const ft = bone('foot' + S, sn, [0, -DIM.shin, 0]);
        add(th, lathe([[.088, -.01], [.092, -.1], [.082, -.26], [.068, -.37]], 18), M.steel, 'body', null, null, [1, 1, 1.05]);
        add(th, lathe([[.093, -.09], [.096, -.11]], 18), M.gold, 'body');
        // tasset on the outside of the thigh
        add(th, new T.SphereGeometry(.12, 14, 8, -.8, 1.6, 1.25, .7), M.steel, 'body', [0, .07, 0], [0, sx * Math.PI / 2, 0], [1, 1.2, .95]);
        // poleyn (+Z = knee front)
        add(sn, new T.SphereGeometry(.058, 14, 10), M.steel, 'body');
        add(sn, new T.SphereGeometry(.07, 16, 8, 0, TAU, 0, 1.0), M.steel, 'body', [0, 0, .012], [Math.PI / 2, 0, 0], [1, 1.1, .6]);
        add(sn, new T.CylinderGeometry(.052, .052, .01, 18), M.steel, 'body', [sx * .052, 0, .005], [0, 0, Math.PI / 2]);
        add(sn, new T.TorusGeometry(.066, .005, 5, 20), M.gold, 'body', [0, 0, .035]);
        // greave
        add(sn, lathe([[.052, -.04], [.064, -.11], [.066, -.18], [.055, -.29], [.044, -.4], [.043, -.44]], 18), M.steel, 'body', [0, 0, -.004], null, [1, 1, 1.08]);
        // sabaton
        add(ft, lathe([[.047, .02], [.054, -.03], [.06, -.06]], 14), M.steel, 'body');
        add(ft, new T.SphereGeometry(1, 18, 10, 0, TAU, 0, Math.PI / 2), M.steel, 'body', [0, -.078, .05], null, [.06, .06, .15]);
        for (let i = 0; i < 3; i++) add(ft, new T.TorusGeometry(1, .06, 4, 18, Math.PI), M.dark, 'body', [0, -.078, .06 + i * .045], [0, 0, 0], [.058 - i * .006, .052 - i * .01, .018]);
        add(ft, new T.ConeGeometry(.035, .09, 10), M.steel, 'body', [0, -.065, .22], [Math.PI / 2, 0, 0], [1, 1, .55]);
        add(ft, new T.BoxGeometry(.1, .018, .3), M.leather, 'body', [0, -.077, .06]);
      }

      root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

      // cloth: cape on the back, tabard hanging from the belt
      this.cape = new Cloth(scene, M.cloth, 9, 12, .36, .66, 1.02, 'body');
      this.tabard = new Cloth(scene, M.cloth, 5, 7, .22, .27, .46, 'body');
      this.plume = new Plume(scene, M.plume);
      this.hitMeshes = [];
      root.traverse(o => { if (o.isMesh && o.userData.part) this.hitMeshes.push(o); });
      this.hitMeshes.push(this.tabard.mesh, this.cape.mesh, ...this.plume.meshes);

      // motion state
      this.pos = V3(); this.vel = V3(); this.goal = V3(); this.acc = V3();
      this.maxSpeed = 1.4; this.accel = 5; this.yaw = 0; this.faceYaw = null; this.yawBias = 0; this.turnRate = 7;
      this.base = 'stance'; this.baseFrom = clonePose(POSES.stance); this.baseT = 1;
      this.clip = null; this.clipT = 0; this.clipName = '';
      this.out = clonePose(POSES.stance); this.work = clonePose(POSES.stance); this.snap = clonePose(POSES.stance);
      this.stance = 'combat';
      this.sp = { lean: new Spring(140, 14), roll: new Spring(140, 14), twist: new Spring(120, 12), pushZ: new Spring(90, 13), pushX: new Spring(90, 13), headX: new Spring(220, 14), headY: new Spring(220, 14) };
      this.feet = new Feet(this);
      this.glint = 0; this.flash = 0; this.dead = false; this.frozen = false;
      this.onEvent = null;
      this._qa = new T.Quaternion(); this._qb = new T.Quaternion(); this._qc = new T.Quaternion(); this._v = V3(); this._w = V3();
    }

    place(x, z, yaw) {
      this.pos.set(x, 0, z); this.goal.copy(this.pos); this.vel.set(0, 0, 0); this.yaw = yaw;
      this.root.position.copy(this.pos); this.root.rotation.y = yaw;
      this.feet.reset();
      this.cape.placed = this.tabard.placed = this.plume.placed = false;
    }
    setBase(name, fade = .35) {
      if (this.base === name) return;
      this.baseFrom = clonePose(this.evalBase()); this.base = name; this.baseT = fade > 0 ? 0 : 1; this.baseFade = fade;
    }
    play(name, ...args) {
      this.snap = clonePose(this.out);
      this.clip = CLIPS[name](...args); this.clipName = name; this.clipT = 0;
      this.clip.dur = this.clip.keys[this.clip.keys.length - 1][1];
      this.clip.fired = new Set();
    }
    cover() {
      if (this.flag('coverable') && this.clip.coverAt == null) this.clip.coverAt = this.clipT;
    }
    stop() { if (this.clip) { this.baseFrom = clonePose(this.out); this.baseT = 0; this.baseFade = .3; } this.clip = null; }
    get busy() { return !!this.clip; }
    flag(name) { const c = this.clip; if (!c || !c.flags || !c.flags[name]) return false; const [a, b] = c.flags[name]; return this.clipT >= a && this.clipT <= b; }
    moveTo(x, z, speed = 1.4) { this.goal.set(x, 0, z); this.maxSpeed = speed; }
    impulse(lean, roll, twist, pushZ, pushX = 0) { this.sp.lean.kick(lean); this.sp.roll.kick(roll); this.sp.twist.kick(twist); this.sp.pushZ.kick(pushZ); this.sp.pushX.kick(pushX); }

    evalBase() {
      const target = POSES[this.base];
      if (this.baseT >= 1) return target;
      return lerpPose(this.work, this.baseFrom, target, EASE.inOut(this.baseT));
    }
    evalPose(dt) {
      this.baseT = Math.min(1, this.baseT + dt / (this.baseFade || .35));
      const base = this.evalBase();
      if (!this.clip) { lerpPose(this.out, base, base, 1); this.stance = POSES[this.base].stance; return this.out; }
      const c = this.clip; this.clipT += dt;
      for (const [t, name] of c.events || []) if (this.clipT >= t && !c.fired.has(name)) { c.fired.add(name); this.onEvent && this.onEvent(name, this); }
      if (this.clipT >= c.dur) { this.clip = null; lerpPose(this.out, base, base, 1); this.stance = POSES[this.base].stance; return this.out; }
      const keys = c.keys;
      let i = 0; while (i < keys.length - 2 && this.clipT >= keys[i + 1][1]) i++;
      const k0 = keys[i], k1 = keys[i + 1];
      const pa = k0[0] === '$from' ? this.snap : k0[0] === '$base' ? clonePose(base) : POSES[k0[0]];
      const pb = k1[0] === '$from' ? this.snap : k1[0] === '$base' ? base : POSES[k1[0]];
      const f = (EASE[k1[2]] || EASE.inOut)(clamp((this.clipT - k0[1]) / Math.max(1e-4, k1[1] - k0[1]), 0, 1));
      lerpPose(this.out, pa, pb, f);
      // Blend just the shield IK targets, leaving the sword arm and torso on the attack clip.
      if (c.coverAt != null) {
        const rise = clamp((this.clipT - c.coverAt) / .12, 0, 1);
        const fall = clamp((c.flags.committed[1] + .1 - this.clipT) / .19, 0, 1);
        const weight = EASE.inOut(Math.min(rise, fall));
        for (const key of ['hL', 'aL', 'uL', 'pL']) {
          const arm = this.out[key], guard = POSES.guard[key];
          for (let j = 0; j < 3; j++) arm[j] += (guard[j] - arm[j]) * weight;
        }
      }
      this.stance = (k1[0] === '$base' ? POSES[this.base] : pb).stance;
      return this.out;
    }

    update(dt, t, camPos) {
      const { B, root } = this, v = this._v, w = this._w;
      // ---- root locomotion
      if (!this.frozen) {
        v.subVectors(this.goal, this.pos); v.y = 0;
        const dist = v.length();
        const sp = dist > .004 ? Math.min(this.maxSpeed, Math.sqrt(2 * this.accel * dist) * .85) : 0;
        if (dist > .004) v.multiplyScalar(sp / dist); else v.set(0, 0, 0);
        w.subVectors(v, this.vel); const maxDv = this.accel * dt * 1.6;
        if (w.length() > maxDv) w.setLength(maxDv);
        this.acc.copy(w).multiplyScalar(1 / Math.max(dt, 1e-4));
        this.vel.add(w); this.pos.addScaledVector(this.vel, dt);
        const targetYaw = this.faceYaw ?? (Math.atan2(camPos.x - this.pos.x, camPos.z - this.pos.z) + this.yawBias);
        this.yaw += angDiff(targetYaw, this.yaw) * Math.min(1, dt * this.turnRate);
      } else { this.vel.multiplyScalar(Math.pow(.01, dt)); this.acc.set(0, 0, 0); }
      root.position.copy(this.pos); root.rotation.y = this.yaw;
      const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
      const accZ = this.acc.x * sy + this.acc.z * cy, accX = this.acc.x * cy - this.acc.z * sy;

      // ---- pose
      const P = this.evalPose(dt);
      const sp = this.sp;
      sp.lean.update(dt, clamp(-accZ * .02, -.15, .15)); sp.roll.update(dt, clamp(accX * .02, -.12, .12));
      sp.twist.update(dt); sp.pushZ.update(dt); sp.pushX.update(dt); sp.headX.update(dt); sp.headY.update(dt);
      const breathe = Math.sin(t * 1.7 + this.seed), alive = this.dead ? .2 : 1;

      // gait coupling from the foot planner
      const fl = this.feet.L, fr = this.feet.R;
      let bob = 0; for (const f of [fl, fr]) if (f.t < 1) bob += Math.sin(Math.PI * f.t) * .022 - .01;
      w.copy(fl.pos).sub(this.pos); const lz = w.x * sy + w.z * cy;
      w.copy(fr.pos).sub(this.pos); const rz = w.x * sy + w.z * cy;
      const st = STANCE[this.stance] || STANCE.combat;
      const stride = clamp((lz - st.L[1]) - (rz - st.R[1]), -.6, .6);

      B.hips.position.set(P.hips[0] + sp.pushX.x, P.hips[1] + bob + .006 * breathe * alive, P.hips[2] + sp.pushZ.x);
      B.hips.rotation.set(P.hipsRot[0] + sp.lean.x * .3, P.hipsRot[1] - stride * .35, P.hipsRot[2] + .015 * Math.sin(t * .8 + this.seed) * alive + sp.roll.x * .4);
      B.spine.rotation.set(P.spine[0] + sp.lean.x * .5, P.spine[1] + stride * .15 + sp.twist.x * .4, P.spine[2] + sp.roll.x * .3);
      B.chest.rotation.set(P.chest[0] + sp.lean.x + .018 * breathe * alive, P.chest[1] + stride * .2 + sp.twist.x * .6, P.chest[2] + sp.roll.x * .6);
      // head look at camera
      root.updateMatrixWorld(true);
      const lc = root.worldToLocal(w.copy(camPos));
      const torsoYaw = P.hipsRot[1] + P.spine[1] + P.chest[1] + sp.twist.x;
      const lookYaw = clamp(Math.atan2(lc.x, lc.z) - torsoYaw, -1.1, 1.1);
      const lookPitch = Math.atan2(1.7 - lc.y, Math.hypot(lc.x, lc.z)) - (P.spine[0] + P.chest[0]) * .8;
      const lw = P.look[0];
      B.neck.rotation.set(lookPitch * lw * .3, lookYaw * lw * .35, 0);
      B.head.rotation.set(P.head[0] + lookPitch * lw * .6 + sp.headX.x, P.head[1] + lookYaw * lw * .6 + sp.headY.x, P.head[2] + .02 * Math.sin(t * .6 + this.seed) * alive);
      root.updateMatrixWorld(true);

      // ---- legs
      this.feet.update(dt);
      const q = this._qa, qU = this._qb, qL = this._qc;
      for (const S of ['L', 'R']) {
        const f = this.feet[S];
        const tgt = v.copy(f.pos); tgt.y += DIM.ankle + f.bl;
        const pole = w.set(Math.sin(f.yaw) + (S === 'L' ? .15 : -.15) * cy, 0, Math.cos(f.yaw) - (S === 'L' ? .15 : -.15) * sy);
        ik(B['thigh' + S], B['shin' + S], DIM.thigh, DIM.shin, tgt, pole, qU, qL);
        q.setFromEuler(new T.Euler(f.pitch, f.yaw, 0, 'YXZ'));
        B['foot' + S].quaternion.copy(qL.invert()).multiply(q);
      }

      // ---- arms
      const rq = root.quaternion, swing = this.base === 'carry' && !this.clip ? 1 : .25;
      for (const S of ['R', 'L']) {
        const h = P['h' + S];
        const tgt = v.set(h[0], h[1], h[2] + (S === 'R' ? stride : -stride) * .18 * swing + .008 * breathe * alive);
        root.localToWorld(tgt);
        const pole = w.set(...P['p' + S]).applyQuaternion(rq);
        ik(B['upper' + S], B['fore' + S], DIM.upper, DIM.fore, tgt, pole, qU, qL);
        const aim = this._aim || (this._aim = V3()), hint = this._hint || (this._hint = V3());
        aim.set(...P['a' + S]).applyQuaternion(rq);
        if (S === 'R') {
          // hand y follows forearm (edge leads the cut)
          hint.set(0, 1, 0).applyQuaternion(qL);
          quatZY(aim, hint, q);
        } else {
          hint.set(...P.uL).applyQuaternion(rq);
          quatZY(aim, hint, q);
        }
        B['hand' + S].quaternion.copy(qL.invert()).multiply(q);
        B['pad' + S].quaternion.slerpQuaternions(this._qid || (this._qid = new T.Quaternion()), B['upper' + S].quaternion, .4);
      }
      root.updateMatrixWorld(true);

      // ---- cloth, plume
      const anchorCape = (c, out) => out.set(-.17 + .34 * c / 8, .27, -.16).applyMatrix4(B.chest.matrixWorld);
      const anchorTab = (c, out) => out.set(-.11 + .22 * c / 4, .06, .175).applyMatrix4(B.hips.matrixWorld);
      const down = v.set(0, -1, 0);
      if (!this.cape.placed) { this.cape.place(anchorCape, down); this.tabard.place(anchorTab, down); }
      const C = this._cols || (this._cols = Array.from({ length: 9 }, () => ({ c: V3(), r: .1 })));
      const set = (i, obj, x, y, z, r) => { C[i].c.set(x, y, z).applyMatrix4(obj.matrixWorld); C[i].r = r; };
      set(0, B.chest, 0, .12, .03, .205); set(1, B.chest, 0, .25, .0, .18); set(2, B.hips, 0, -.06, -.01, .2);
      set(3, B.thighL, 0, -.18, .01, .1); set(4, B.thighR, 0, -.18, .01, .1); set(5, B.shinL, 0, -.05, .01, .08); set(6, B.shinR, 0, -.05, .01, .08);
      set(7, B.thighL, 0, -.36, .02, .085); set(8, B.thighR, 0, -.36, .02, .085);
      const wind = Math.sin(t * .7 + this.seed) * .6;
      const cf = this._cf || (this._cf = { n: V3(), d: 0 }), tf = this._tf || (this._tf = { n: V3(), d: 0 });
      cf.n.setFromMatrixColumn(B.chest.matrixWorld, 2).normalize(); cf.d = cf.n.dot(w.setFromMatrixPosition(B.chest.matrixWorld)) - .15;
      tf.n.setFromMatrixColumn(B.hips.matrixWorld, 2).normalize().negate(); tf.d = tf.n.dot(w.setFromMatrixPosition(B.hips.matrixWorld)) - .13;
      this.cape.step(dt, anchorCape, C, wind, cf);
      this.tabard.step(dt, anchorTab, C.slice(2), wind * .5, tf);
      this.plume.step(dt, B.head);

      // ---- shader params
      this.glint = Math.max(0, this.glint - dt * 1.6);
      const g = this.glint;
      this.M.blade.emissive.setRGB(g * 2.4, g * 1.6, g * .9);
      this.flash = Math.max(0, this.flash - dt * 7);
      this.U.uFlash.value = this.flash * this.flash * .55;
    }

    swordWorld(outBase, outTip) { this.bladeMesh.localToWorld(outBase.copy(this.swordBase)); this.bladeMesh.localToWorld(outTip.copy(this.swordTip)); }
    randomSurfacePoint(out) {
      const m = this.hitMeshes[Math.floor(Math.random() * this.hitMeshes.length)];
      if (!m.parent) return out.set(this.pos.x, 1, this.pos.z);
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
      const bs = m.geometry.boundingSphere;
      out.set((Math.random() - .5), (Math.random() - .5), (Math.random() - .5)).multiplyScalar(bs.radius).add(bs.center);
      return m.localToWorld(out);
    }
    detach(obj) {
      this.ctx.scene.attach(obj);
      obj.traverse(o => { if (o.isMesh) o.userData.part = null; });
      return obj;
    }
    dispose() {
      const scene = this.ctx.scene;
      scene.remove(this.root);
      for (const o of [this.sword, this.shield]) if (o.parent === scene) scene.remove(o);
      const geos = new Set();
      for (const r of [this.root, this.sword, this.shield]) r.traverse(o => { if (o.isMesh) geos.add(o.geometry); });
      geos.forEach(g => g.dispose());
      this.cape.dispose(); this.tabard.dispose(); this.plume.dispose();
      for (const m of Object.values(this.M)) { if (m.map && m === this.M.shield) m.map.dispose(); m.dispose(); }
    }
  }

  return { Knight, POSES, CLIPS, EASE };
})();
