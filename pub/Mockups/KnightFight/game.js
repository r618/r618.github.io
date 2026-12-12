// Game loop, swipe input, scoring, juice (hit-stop, slow-mo, shake), debris physics.
(() => {
  const T = THREE, $ = id => document.getElementById(id);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rand = (a, b) => a + Math.random() * (b - a);
  const arena = $('arena'), canvas = $('view');
  const A = KFAudio;

  // ---------- UI chrome ----------
  const icons = {
    mute: '<path d="M3 9h4l5-4v14l-5-4H3zM16 9l5 6m0-6-5 6"/>',
    sound: '<path d="M3 9h4l5-4v14l-5-4H3zM16 8q5 4 0 8m3-11q8 7 0 14"/>',
    full: '<path d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4"/>',
    exit: '<path d="M4 8h4V4m8 0v4h4M8 20v-4H4m12 4v-4h4"/>'
  };
  function icon(id, key, label) { const el = $(id); el.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + icons[key] + '</svg>'; el.title = label; el.setAttribute('aria-label', label); }
  const syncSound = () => { icon('sound', A.enabled ? 'sound' : 'mute', A.enabled ? 'Mute sound' : 'Enable sound'); $('sound').setAttribute('aria-pressed', String(A.enabled)); };
  syncSound(); icon('full', 'full', 'Enter fullscreen');
  $('sound').onclick = () => { A.init(); A.setEnabled(!A.enabled); syncSound(); };
  $('full').onclick = async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else await arena.requestFullscreen(); } catch { notice('Fullscreen unavailable'); } };
  document.addEventListener('fullscreenchange', () => icon('full', document.fullscreenElement ? 'exit' : 'full', document.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen'));

  let S;
  try { S = KFScene.create(canvas); }
  catch (e) { console.error(e); $('notice').textContent = 'WebGL unavailable: ' + e.message; document.querySelector('.live').textContent = 'Arena unavailable'; return; }

  const ROSTER = [
    { name: 'Crimson Warden', cloth: 0x7a1622, plume: 0x9e1b2b, trim: 0xc9a24a, steel: 0xc8d0d8, dark: 0x3a3f47, heraldry: { field: '#7a1622', metal: '#d4af5a', charge: 'chevron', device: '#ecd69a', seed: 3 } },
    { name: 'Ashen Sentinel', cloth: 0x34465a, plume: 0xd8d6cc, trim: 0xb8bcc0, steel: 0x98a2ae, dark: 0x23272d, rough: .38, heraldry: { field: '#2c3b4f', metal: '#c8ccd0', charge: 'pale', device: '#2c3b4f', seed: 5 } },
    { name: 'Verdant Marshal', cloth: 0x2f4a2c, plume: 0x3d6b35, trim: 0xd0a850, steel: 0xbcc4bc, dark: 0x30352f, heraldry: { field: '#2d4a2a', metal: '#d8b45a', charge: 'saltire', seed: 7 } },
    { name: 'Gilded Paladin', cloth: 0xd8d0c0, plume: 0xf2eee2, trim: 0xe6bc62, steel: 0xdccca4, dark: 0x6a5a3a, rough: .24, heraldry: { field: '#ece4d4', metal: '#b88a30', charge: 'cross', seed: 9 } },
    { name: 'Obsidian Reaver', cloth: 0x2a1636, plume: 0x5a1a6a, trim: 0x9a7aaa, steel: 0x3c3e46, dark: 0x16171b, rough: .34, eyes: 0xff3010, heraldry: { field: '#1a1220', metal: '#8a2a9a', charge: 'bend', device: '#c04040', seed: 11 } }
  ];

  const best0 = +(localStorage.getItem('kfBest') || 0);
  const G = { hits: 0, score: 0, combo: 0, best: best0, spawned: 0, knights: [], active: null, brain: null, debris: [], hitStop: 0, slow: 1, gt: 0, nextSpawn: null, started: false, paused: false, debugSlow: false };

  // ---------- HUD ----------
  let noticeTimer = 0;
  function notice(text, dur = .9, cls = '') { const n = $('notice'); n.textContent = text; n.className = cls; n.style.animation = 'none'; void n.offsetWidth; n.style.animation = ''; noticeTimer = dur; }
  function counters() {
    $('hits').textContent = G.hits; $('score').textContent = String(G.score).padStart(5, '0');
    $('best').textContent = G.best;
    const c = $('combo'); c.textContent = G.combo > 1 ? '×' + Math.min(G.combo, 5) : ''; c.classList.toggle('on', G.combo > 1);
  }
  const _p = new T.Vector3();
  function popup(world, text, cls = '') {
    _p.copy(world).project(S.camera);
    const el = document.createElement('div'); el.className = 'pop ' + cls; el.textContent = text;
    el.style.left = ((_p.x * .5 + .5) * 100) + '%'; el.style.top = ((-_p.y * .5 + .5) * 100) + '%';
    arena.appendChild(el); setTimeout(() => el.remove(), 1100);
  }
  const panOf = x => clamp(x / 3, -.8, .8);

  // ---------- knights ----------
  function spawn() {
    const pal = ROSTER[G.spawned % ROSTER.length]; G.spawned++;
    const k = new KFKnight.Knight(S, pal);
    const gates = S.hall.gates;
    const gate = G.spawned === 1 ? gates[0] : gates[Math.floor(Math.random() * gates.length)];
    k.place(gate.x + rand(-.15, .15), gate.z - .55, 0);
    k.setBase('carry', 0);
    const prevX = G.active ? G.active.pos.x : 0;
    let tx = rand(-1.5, 1.5); if (Math.abs(tx - prevX) < .6) tx = clamp(tx + Math.sign(tx - prevX || 1) * .8, -1.6, 1.6);
    k.moveTo(tx, rand(.15, .45), 1.55);
    k.turnRate = 4;
    k.U.uDis.value = 1; k.U.uEdge.value.setRGB(.35, .65, 1.2);
    k.materialize = 0;
    gate.mist.material.uniforms.intensity.value = 1;
    k.feet.onStep = (side, p, speed) => {
      A.step(clamp(.5 + speed * .4, .4, 1), panOf(p.x));
      if (speed > .5 || k.dead) for (let i = 0; i < 3; i++) S.smoke.spawn({ pos: p.clone().add(new T.Vector3(rand(-.08, .08), .02, rand(-.08, .08))), vel: new T.Vector3(rand(-.2, .2), rand(.05, .15), rand(-.2, .2)), life: rand(.6, 1), size: .05, size1: .16, color: [.22, .2, .18], alpha: .22, drag: 2 });
    };
    k.onEvent = (name) => onKnightEvent(k, name);
    G.knights.push(k); G.active = k; G.brain = new KFCombat.Brain(k, G.spawned);
    document.querySelector('.target').hidden = false;
    showHealth(G.brain);
    A.materialize(panOf(gate.x));
    $('opponent').textContent = pal.name; $('number').textContent = String(G.spawned).padStart(2, '0');
    document.querySelector('.target').classList.remove('show'); void document.querySelector('.target').offsetWidth; document.querySelector('.target').classList.add('show');
  }

  function showHealth(b) {
    const meter = $('health');
    if (b.hp === b.maxHP) {
      meter.replaceChildren(...Array.from({ length: b.maxHP }, () => document.createElement('i')));
      meter.setAttribute('aria-valuemax', b.maxHP);
    } else {
      meter.children[b.hp].classList.add('spent');
    }
    meter.setAttribute('aria-valuenow', b.hp);
  }

  function onKnightEvent(k, name) {
    const pan = panOf(k.pos.x);
    if (name === 'glint') {
      k.glint = 1; A.glint(pan);
      const a = new T.Vector3(), b = new T.Vector3(); k.swordWorld(a, b);
      S.flashes.spawn(b, Math.PI / 4, [3, 2.6, 1.8], .5, .35);
      if (k.clip.riposte) A.riposte(pan);
      notice(k.clip.riposte ? 'RIPOSTE!' : 'COUNTER NOW', k.clip.flags.vulnerable[1] - k.clipT, 'warn');
    }
    if (name === 'swing') { A.knightSwing(pan); if (G.brain && G.brain.k === k) k.moveTo(k.pos.x, Math.min(1.0, k.pos.z + .35), 3); }
    if (name === 'strike' && !k.dead) playerHurt(k);
    if (name === 'taunt') A.armor(1, pan);
    if (name === 'drop') dropWeapons(k);
    if (name === 'kneel') { A.thud(.8, pan); dust(k.pos, 10); S.shake(.12); }
    if (name === 'dissolve') { k.dissolving = 0; k.U.uEdge.value.setRGB(1, .42, .1); A.dissolve(pan); }
  }

  function dust(pos, n) {
    for (let i = 0; i < n; i++) S.smoke.spawn({ pos: new T.Vector3(pos.x + rand(-.3, .3), .03, pos.z + rand(-.3, .3)), vel: new T.Vector3(rand(-.4, .4), rand(.05, .3), rand(-.4, .4)), life: rand(.8, 1.4), size: .08, size1: .3, color: [.24, .21, .19], alpha: .25, drag: 2.5 });
  }

  function playerHurt(k) {
    G.combo = 0; counters();
    S.hurt(1); S.shake(.55); S.aberration(1.2); S.flash([1, .05, .02], .25);
    A.hurt(); notice('OUCH!', .8, 'bad');
    G.hitStop = .06;
  }

  // ---------- debris physics (dropped sword / shield) ----------
  class Body {
    constructor(obj, pts, vel, ang, sound) { Object.assign(this, { obj, pts, vel, ang, sound, lastHit: 0, age: 0 }); }
    step(dt) {
      const o = this.obj; this.age += dt;
      this.vel.y -= 9.8 * dt; o.position.addScaledVector(this.vel, dt);
      const al = this.ang.length();
      if (al > 1e-5) { const q = new T.Quaternion().setFromAxisAngle(this.ang.clone().multiplyScalar(1 / al), al * dt); o.quaternion.premultiply(q); }
      let minY = Infinity, low = null;
      for (const p of this.pts) { const w = p.clone().applyQuaternion(o.quaternion).add(o.position); if (w.y < minY) { minY = w.y; low = w; } }
      if (minY < 0) {
        o.position.y -= minY;
        const impact = -this.vel.y;
        if (impact > 0) {
          const r = low.sub(o.position);
          this.ang.add(new T.Vector3().crossVectors(r, new T.Vector3(0, impact * .9, 0)).multiplyScalar(4));
          this.vel.y = impact * .28; this.vel.x *= .65; this.vel.z *= .65;
          if (impact > 1 && this.age - this.lastHit > .08) { this.lastHit = this.age; A.clatter(clamp(impact / 4, .2, 1), panOf(o.position.x)); for (let i = 0; i < 4; i++) S.sparks.spawn({ pos: o.position.clone(), vel: new T.Vector3(rand(-1, 1), rand(.5, 2), rand(-1, 1)), life: .3, size: .006, color: [5, 2.5, .8], grav: 9, stretch: .02 }); }
        }
        this.ang.multiplyScalar(Math.pow(.15, dt));
        this.vel.x *= Math.pow(.2, dt); this.vel.z *= Math.pow(.2, dt);
      }
    }
  }
  function dropWeapons(k) {
    const v = k.vel.clone();
    const sw = k.detach(k.sword), sh = k.detach(k.shield);
    G.debris.push(new Body(sw, [new T.Vector3(0, 0, -.17), new T.Vector3(0, 0, 1.0), new T.Vector3(.14, 0, .085), new T.Vector3(-.14, 0, .085)], v.clone().add(new T.Vector3(rand(-.6, .6), rand(.6, 1.2), rand(.2, .8))), new T.Vector3(rand(-6, 6), rand(-3, 3), rand(-6, 6))));
    G.debris.push(new Body(sh, [new T.Vector3(-.27, .32, 0), new T.Vector3(.27, .32, 0), new T.Vector3(0, -.37, 0), new T.Vector3(-.26, 0, .03), new T.Vector3(.26, 0, .03), new T.Vector3(0, 0, -.04), new T.Vector3(0, 0, .04)], v.clone().add(new T.Vector3(rand(-.4, .4), rand(.3, .8), rand(-.2, .4))), new T.Vector3(rand(-3, 3), rand(-2, 2), rand(-3, 3))));
    A.clatter(.8, panOf(k.pos.x));
  }

  // ---------- strikes ----------
  const ray = new T.Raycaster();
  const ndc = new T.Vector2();
  function probe(px, py) {
    const k = G.active; if (!k || k.dead || !G.brain.ready || k.materialize < .45) return null;
    const r = canvas.getBoundingClientRect();
    ndc.set((px / r.width) * 2 - 1, -(py / r.height) * 2 + 1);
    ray.setFromCamera(ndc, S.camera);
    const hits = ray.intersectObjects(k.hitMeshes, false);
    for (const h of hits) {
      const part = h.object.userData.part;
      if (!part) continue;
      if (part === 'sword') { if (k.flag('parry')) return { type: 'parry', point: h.point }; continue; }
      if (part === 'shield') return { type: 'block', point: h.point };
      return { type: 'hit', part, point: h.point };
    }
    return null;
  }

  function burst(point, n, power, color = [6, 3, .9]) {
    for (let i = 0; i < n; i++) {
      const d = new T.Vector3(rand(-1, 1), rand(-.3, 1), rand(-.2, 1)).normalize().multiplyScalar(rand(1, 4.5) * power);
      S.sparks.spawn({ pos: point.clone(), vel: d, life: rand(.2, .55), size: rand(.004, .009), color, color1: [2, .4, .05], grav: 7, drag: 1.5, stretch: .035 });
    }
  }

  function resolve(res, dirX, dirY) {
    const k = G.active, b = G.brain;
    if (!b || !b.ready || G.paused) return;
    const pan = panOf(res.point.x);
    const angle = Math.atan2(-dirY, dirX);
    if (res.type === 'block') {
      burst(res.point, 26, .9); S.flashes.spawn(res.point, angle, [3, 2.4, 1.4], .7);
      A.clang(1, pan); S.shake(.22); G.hitStop = .045; k.flash = .35;
      k.impulse(-1.2, -dirX * 1.5, dirX * 1.5, -.5);
      b.onDefended('block');
      if (!k.flag('committed')) notice('BLOCKED', .6);
      popup(res.point, 'BLOCK', 'grey');
      return;
    }
    if (res.type === 'parry') {
      burst(res.point, 40, 1.2, [7, 5, 2.5]); S.flashes.spawn(res.point, angle, [4, 3.6, 2.4], .9);
      A.parry(pan); S.shake(.25); G.hitStop = .07;
      k.impulse(-.8, 0, dirX * 2, -.3);
      b.onDefended('parry'); notice('PARRIED', .6); popup(res.point, 'PARRY', 'grey');
      return;
    }
    // --- clean hit
    let pts = 100, tag = '';
    const counter = k.flag('vulnerable') && k.clipName === 'attack', ambush = b.state === 'enter', head = res.part === 'head';
    G.combo++; const mult = Math.min(G.combo, 5);
    if (counter) { pts += 100; tag = 'COUNTER!'; }
    else if (head) { pts += 50; tag = 'CRITICAL'; }
    else if (ambush) { pts += 25; tag = 'AMBUSH'; }
    pts *= mult;
    G.hits++; G.score += pts;
    if (G.score > G.best) { G.best = G.score; localStorage.setItem('kfBest', G.best); }
    counters();
    b.takeHit(dirX);
    showHealth(b);
    popup(res.point, '+' + pts, 'gold');
    if (tag) popup(res.point.clone().add(new T.Vector3(0, .25, 0)), tag, 'tag');
    if (mult > 1) A.combo(mult);

    if (b.hp > 0) {
      G.hitStop = .045;
      S.shake(.24); S.punch(.18);
      burst(res.point, 24, .92);
      S.flashes.spawn(res.point, angle, [4, 2.8, 1.4], .8, .18);
      A.armorHit(pan);
      k.flash = .68; k.U.uFlashCol.value.setRGB(1, .72, .4);
      k.impulse(-2.2, -dirX * 2, dirX * 3, -.65, dirX * .4);
      k.sp.headX.kick(head ? -5 : -2); k.sp.headY.kick(dirX * 3);
      notice(counter ? 'INTERRUPTED' : 'HIT!', .38, 'good');
      return;
    }

    G.hitStop = .09; G.slow = .22;
    S.shake(.5); S.flash([1, .7, .45], .06); S.aberration(1); S.punch(.5);
    burst(res.point, 55, 1.4); S.flashes.spawn(res.point, angle, [5, 3.4, 1.8], 1.6, .3);
    for (let i = 0; i < 14; i++) S.sparks.spawn({ pos: res.point.clone(), vel: new T.Vector3(rand(-.6, .6), rand(.2, 1.2), rand(-.3, .6)), life: rand(.5, 1.1), size: .02, size1: .002, color: [6, 2, .4], color1: [2, .3, .05], grav: -.4, drag: 2, wobble: 2, floor: false, flicker: true });
    A.hit(pan);
    k.flash = .9; k.U.uFlashCol.value.setRGB(1, .75, .5); k.dead = true;
    k.impulse(-5, -dirX * 4, dirX * 6, -1.4, dirX * .6); k.sp.headX.kick(-8); k.sp.headY.kick(dirX * 6);
    k.play('death'); k.faceYaw = k.yaw;
    const back = new T.Vector3(dirX * .25, 0, -.45).applyAxisAngle(new T.Vector3(0, 1, 0), 0);
    k.moveTo(clamp(k.pos.x + back.x, -2.2, 2.2), clamp(k.pos.z + back.z, -1, 1), 1.3);
    G.active = null; G.brain = null;
    notice('DEFEATED', .85, 'good');
    G.nextSpawn = G.gt + 1.25;
  }

  // ---------- input ----------
  const sw = { down: false, id: null, x: 0, y: 0, t: 0, speed: 0, armed: true, lastWhoosh: 0, threat: false, contactX: 0, contactY: 0, dirX: 0, dirY: 0 };
  const cursor = $('cursor');
  function local(e) { const r = arena.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  function trailPoint(px, py) {
    const r = canvas.getBoundingClientRect();
    ndc.set((px / r.width) * 2 - 1, -(py / r.height) * 2 + 1);
    ray.setFromCamera(ndc, S.camera);
    const zp = (G.active ? G.active.pos.z : .3) + .9;
    const t = (zp - ray.ray.origin.z) / ray.ray.direction.z;
    return ray.ray.origin.clone().addScaledVector(ray.ray.direction, t);
  }
  // Read the approach in screen space. Only a trajectory toward the silhouette alerts the AI.
  const projected = new T.Vector3();
  function warnKnight(px, py, ux, uy, height) {
    const k = G.active;
    if (G.paused || !k || sw.threat || !sw.armed || sw.speed < .55) return;
    projected.copy(k.pos).addScaledVector(up, 1).project(S.camera);
    const x = (projected.x + 1) * arena.clientWidth / 2 - px;
    const y = (1 - projected.y) * height / 2 - py;
    const ahead = x * ux + y * uy;
    if (ahead < 0 || ahead > height * .8) return;
    const offset = uy * x - ux * y;
    if (Math.abs(offset) > height * (.15 + .24 * Math.abs(ux))) return;
    sw.threat = true;
    G.brain.onThreat(offset * ux < -.13 * height, Math.abs(uy) > .72);
  }
  const up = new T.Vector3(0, 1, 0);
  function process(px, py, time) {
    const H = arena.clientHeight;
    const dx = px - sw.x, dy = py - sw.y, dist = Math.hypot(dx, dy), dtp = Math.max(.001, (time - sw.t) / 1000);
    if (dist < .5) return;
    const ux = dx / dist, uy = dy / dist;
    // A held button permits another stroke after a pause or a deliberate reversal.
    const reverse = ux * sw.dirX + uy * sw.dirY < -.55;
    const travel = Math.max(Math.hypot(sw.x - sw.contactX, sw.y - sw.contactY), Math.hypot(px - sw.contactX, py - sw.contactY));
    if (dtp > .14 || (!sw.armed && reverse && travel > .05 * H)) {
      sw.armed = true;
      sw.threat = false;
      sw.speed = 0;
    }
    const inst = dist / dtp / H;
    sw.speed = sw.speed * .45 + inst * .55;
    const power = clamp((sw.speed - .6) / 1.8, 0, 1);
    if (sw.down) {
      S.trail.add(trailPoint(px, py), tReal, power);
      warnKnight(sw.x, sw.y, ux, uy, H);
      if (sw.speed > 1.5 && performance.now() - sw.lastWhoosh > 260) { sw.lastWhoosh = performance.now(); A.whoosh(power, clamp((px / arena.clientWidth) * 2 - 1, -.8, .8)); }
      if (sw.armed && sw.speed > .9 && G.brain && G.brain.ready && !G.paused) {
        const steps = Math.max(1, Math.ceil(dist / 6));
        for (let i = 1; i <= steps; i++) {
          const f = i / steps, res = probe(sw.x + dx * f, sw.y + dy * f);
          if (res) {
            sw.armed = false;
            sw.dirX = ux; sw.dirY = uy;
            sw.contactX = sw.x + dx * f; sw.contactY = sw.y + dy * f;
            resolve(res, ux, uy);
            break;
          }
        }
      }
      if (!sw.armed && sw.speed < .3) sw.armed = true;
      if (sw.speed < .3) sw.threat = false;
    }
    sw.x = px; sw.y = py; sw.t = time;
  }
  function start() {
    if (G.started) return;
    G.started = true; $('intro').classList.add('gone');
    A.init(); syncSound();
    G.nextSpawn = G.gt + .3;
  }
  $('begin').onclick = e => { e.stopPropagation(); start(); };
  arena.addEventListener('pointerdown', e => {
    if (e.button !== 0 || sw.down || e.target.closest('button')) return;
    A.init();
    if (!G.started) { start(); }
    const [x, y] = local(e);
    sw.down = true; sw.id = e.pointerId; sw.x = x; sw.y = y; sw.t = e.timeStamp; sw.speed = 0; sw.armed = true; sw.threat = false;
    try { arena.setPointerCapture(e.pointerId); } catch { }
    cursor.classList.add('down');
  });
  arena.addEventListener('pointermove', e => {
    const [x, y] = local(e);
    cursor.style.transform = `translate(${x}px,${y}px)`; cursor.classList.add('in');
    if (!sw.down) { sw.x = x; sw.y = y; sw.t = e.timeStamp; return; }
    if (e.pointerId !== sw.id) return;
    const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    if (list.length) for (const s of list) { const [cx, cy] = local(s); process(cx, cy, s.timeStamp); }
    else process(x, y, e.timeStamp);
  });
  const release = e => { if (e && e.pointerId !== sw.id) return; sw.down = false; sw.id = null; cursor.classList.remove('down'); };
  arena.addEventListener('pointerup', release);
  arena.addEventListener('pointercancel', release);
  arena.addEventListener('pointerleave', () => cursor.classList.remove('in'));
  window.addEventListener('blur', () => release());

  $('reset').onclick = () => {
    release();
    G.hitStop = 0; G.slow = 1; G.paused = false;
    document.querySelector('.target').hidden = true;
    arena.querySelectorAll('.pop').forEach(el => el.remove());
    for (const k of G.knights) k.dispose(); G.knights = []; G.active = null; G.brain = null;
    G.debris = []; G.hits = 0; G.score = 0; G.combo = 0; G.spawned = 0; G.nextSpawn = G.started ? G.gt + .3 : null;
    S.sparks.clear(); S.smoke.clear(); counters(); notice('');
  };

  // debug keys (also handy for tuning)
  const debug = /debug/.test(location.search);
  if (debug) $('fps').style.display = 'block';
  window.addEventListener('keydown', e => {
    const k = G.active, b = G.brain;
    if (e.key === 'p') G.paused = !G.paused;
    if (e.key === 'o') G.debugSlow = !G.debugSlow;
    if (!k || !b) return;
    const acts = { '1': () => k.play('guard', 1), '2': () => k.play('parry', .6), '3': () => b.attack(), '5': () => b.reposition(), '6': () => k.play('parryHigh', .6), '7': () => k.play('salute'), '8': () => b.react(), '9': () => k.play('taunt') };
    if (acts[e.key]) { b.state = 'fight'; acts[e.key](); }
    if (e.key === '4') { const p = k.root.position.clone(); p.y = 1.3; resolve({ type: 'hit', part: 'body', point: p }, 1, 0); }
  });

  // ---------- main loop ----------
  let last = performance.now(), tReal = 0, fpsAcc = 0, fpsN = 0;
  function frame(ms) {
    requestAnimationFrame(frame);
    let dt = Math.min(.05, (ms - last) / 1000); last = ms;
    if (G.paused) dt = 0;
    tReal += dt;
    fpsAcc += dt; fpsN++; if (fpsAcc > .5) { $('fps').textContent = Math.round(fpsN / fpsAcc) + ' fps'; fpsAcc = 0; fpsN = 0; }
    // time dilation: hit-stop then slow-mo ramp
    let gdt = dt * (G.debugSlow ? .2 : 1);
    if (G.hitStop > 0) { G.hitStop -= dt; gdt = 0; }
    else { G.slow = Math.min(1, G.slow + dt * 2.2); gdt *= G.slow; }
    G.gt += gdt;

    if (G.nextSpawn !== null && G.gt >= G.nextSpawn) { G.nextSpawn = null; spawn(); }
    if (G.brain) G.brain.update(gdt);

    for (const k of G.knights) {
      if (k.materialize !== undefined && k.materialize < 1) {
        k.materialize = Math.min(1, k.materialize + gdt / .75);
        k.U.uDis.value = 1 - k.materialize;
        if (k.materialize >= 1) k.U.uDis.value = 0;
        for (let i = 0; i < 3; i++) S.sparks.spawn({ pos: k.randomSurfacePoint(new T.Vector3()), vel: new T.Vector3(rand(-.1, .1), rand(.2, .6), rand(-.1, .1)), life: rand(.4, .8), size: .012, size1: .002, color: [.8, 1.6, 3.5], floor: false });
      }
      if (k.dissolving !== undefined) {
        k.dissolving += gdt / 1.15;
        k.U.uDis.value = Math.min(1.08, k.dissolving);
        const n = k.dissolving < 1 ? 7 : 0;
        for (let i = 0; i < n; i++) S.sparks.spawn({ pos: k.randomSurfacePoint(new T.Vector3()), vel: new T.Vector3(rand(-.2, .2), rand(.3, 1.1), rand(-.2, .2)), life: rand(.7, 1.6), size: rand(.008, .018), size1: .002, color: [6, 2.2, .5], color1: [1.5, .25, .05], grav: -.3, wobble: 1.5, floor: false, flicker: true });
      }
      k.update(gdt, G.gt, S.camera.position);
    }
    G.knights = G.knights.filter(k => { if (k.dissolving > 1.08) { k.dispose(); return false; } return true; });
    for (const d of G.debris) d.step(gdt);
    G.debris = G.debris.filter(d => d.obj.parent);

    noticeTimer -= dt; if (noticeTimer <= 0 && $('notice').textContent) $('notice').textContent = '';
    A.ambience(dt);
    S.update(dt, tReal, G.active ? G.active.pos.x : 0);
    S.render();
    if (shotQueue.length) { const s = shotQueue.shift(); fetch('__shot/' + s.name, { method: 'POST', body: canvas.toDataURL('image/jpeg', .88) }).then(s.done); }
  }
  const shotQueue = [];
  counters();
  requestAnimationFrame(frame);
  window.KF = { G, S, spawn, resolve, probe, shot: name => new Promise(done => shotQueue.push({ name, done })) };
})();
