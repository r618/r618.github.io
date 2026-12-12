// Synthesised sound effects with a generated stone-hall reverb. No audio files needed.
window.KFAudio = (() => {
  let ctx = null, bus, master, noise, enabled = true, crackleTimer = 0;

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = enabled ? .9 : 0;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);
    const verb = ctx.createConvolver(); verb.buffer = impulse(2.6, 2.8);
    const wet = ctx.createGain(); wet.gain.value = .28; verb.connect(wet).connect(master);
    bus = ctx.createGain(); bus.connect(master); bus.connect(verb);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  function impulse(sec, decay) {
    const len = ctx.sampleRate * sec, b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay) * (i < 200 ? i / 200 : 1); }
    return b;
  }
  const ok = () => ctx && enabled && ctx.state === 'running';
  function env(g, t, a, peak, dur) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); }
  function tone(f, dur, vol, { type = 'sine', to = null, t = 0, a = .002, pan = 0 } = {}) {
    const now = ctx.currentTime + t, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, now); if (to) o.frequency.exponentialRampToValueAtTime(to, now + dur);
    env(g, now, a, vol, dur);
    let out = g;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p; }
    o.connect(g); out.connect(bus); o.start(now); o.stop(now + dur + .05);
  }
  function hiss(dur, vol, { type = 'bandpass', f = 1000, to = null, q = 1, t = 0, a = .005, pan = 0 } = {}) {
    const now = ctx.currentTime + t, s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; s.loop = true; s.playbackRate.value = .8 + Math.random() * .4;
    fl.type = type; fl.frequency.setValueAtTime(f, now); if (to) fl.frequency.exponentialRampToValueAtTime(to, now + dur); fl.Q.value = q;
    env(g, now, a, vol, dur);
    let out = g;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p; }
    s.connect(fl).connect(g); out.connect(bus); s.start(now, Math.random()); s.stop(now + dur + .05);
  }
  const metal = (base, vol, decay, pan = 0) => {
    for (const [r, v, d] of [[1, 1, 1], [2.76, .6, .7], [5.4, .35, .45], [8.93, .22, .3], [13.3, .12, .2]])
      if (base * r < 16000) tone(base * r * (1 + (Math.random() - .5) * .01), decay * d, vol * v, { pan });
  };

  return {
    init,
    get enabled() { return enabled; },
    setEnabled(v) { enabled = v; if (master) master.gain.value = v ? .9 : 0; },
    whoosh(power = 1, pan = 0) {
      if (!ok()) return;
      hiss(.22 + power * .1, .1 + power * .22, { f: 500 + power * 400, to: 2400 + power * 1800, q: 1.6, a: .03, pan });
      hiss(.18, .05 * power, { type: 'highpass', f: 3000, a: .04, pan });
    },
    clang(strength = 1, pan = 0) {
      if (!ok()) return;
      metal(380 + Math.random() * 60, .14 * strength, 1.2, pan);
      hiss(.08, .25 * strength, { type: 'highpass', f: 2500, a: .001, pan });
      tone(140, .18, .25 * strength, { to: 70, type: 'triangle', pan });
    },
    parry(pan = 0) {
      if (!ok()) return;
      metal(720 + Math.random() * 80, .12, 1.4, pan); metal(1010, .06, .9, pan);
      hiss(.12, .2, { type: 'highpass', f: 4000, a: .001, pan });
    },
    armorHit(pan = 0) {
      if (!ok()) return;
      tone(172, .17, .32, { to: 62, type: 'triangle', pan });
      hiss(.1, .32, { f: 3200, to: 650, q: .7, a: .001, pan });
      metal(305 + Math.random() * 40, .1, .38, pan);
    },
    riposte(pan = 0) {
      if (!ok()) return;
      tone(490, .21, .08, { to: 720, type: 'triangle', pan });
      tone(980, .3, .06, { to: 1320, t: .07, pan });
    },
    hit(pan = 0) {
      if (!ok()) return;
      tone(120, .35, .55, { to: 42, type: 'sine', pan });
      tone(260, .12, .25, { to: 90, type: 'square', pan });
      hiss(.25, .45, { type: 'lowpass', f: 2200, to: 300, a: .002, pan });
      metal(240, .09, .6, pan);
      hiss(.5, .12, { f: 3000, to: 800, q: 3, t: .05, pan });
    },
    dissolve(pan = 0) {
      if (!ok()) return;
      hiss(1.4, .12, { f: 1800, to: 400, q: .7, a: .2, pan });
      for (let i = 0; i < 10; i++) hiss(.03, .08 + Math.random() * .08, { type: 'highpass', f: 3000 + Math.random() * 3000, t: Math.random() * 1.2, a: .001, pan });
      tone(660, 1.3, .03, { to: 180, type: 'sine', a: .15, pan });
    },
    materialize(pan = 0) {
      if (!ok()) return;
      hiss(.9, .07, { f: 300, to: 2400, q: 2, a: .4, pan });
      tone(220, .9, .035, { to: 440, a: .4, pan }); tone(330, .9, .025, { to: 660, a: .45, pan });
    },
    step(vol = 1, pan = 0) {
      if (!ok()) return;
      tone(90 + Math.random() * 20, .08, .12 * vol, { to: 50, type: 'triangle', pan });
      metal(900 + Math.random() * 400, .012 * vol, .25, pan);
      hiss(.05, .05 * vol, { type: 'lowpass', f: 900, a: .002, pan });
    },
    armor(vol = 1, pan = 0) {
      if (!ok()) return;
      for (let i = 0; i < 3; i++) metal(1100 + Math.random() * 900, .02 * vol, .22, pan + (Math.random() - .5) * .2);
    },
    thud(vol = 1, pan = 0) {
      if (!ok()) return;
      tone(80, .3, .5 * vol, { to: 35, pan }); hiss(.2, .2 * vol, { type: 'lowpass', f: 600, a: .002, pan }); metal(300, .05 * vol, .5, pan);
    },
    clatter(vol = 1, pan = 0) {
      if (!ok()) return;
      metal(520 + Math.random() * 300, .07 * vol, .7, pan); hiss(.05, .12 * vol, { type: 'highpass', f: 2000, a: .001, pan });
    },
    hurt() {
      if (!ok()) return;
      tone(70, .45, .6, { to: 30 }); hiss(.3, .35, { type: 'lowpass', f: 900, to: 150, a: .002 }); metal(180, .06, .5);
    },
    knightSwing(pan = 0) {
      if (!ok()) return;
      hiss(.35, .22, { f: 300, to: 1500, q: 1.2, a: .08, pan });
    },
    glint(pan = 0) {
      if (!ok()) return;
      tone(2400, .5, .03, { to: 3200, a: .05, pan }); tone(3600, .4, .02, { a: .08, pan });
    },
    combo(n) {
      if (!ok()) return;
      const base = 440 * Math.pow(2, Math.min(n, 8) / 12);
      tone(base, .25, .05, { type: 'triangle' }); tone(base * 1.5, .3, .04, { type: 'triangle', t: .06 });
    },
    ambience(dt) {
      if (!ok()) return;
      crackleTimer -= dt;
      if (crackleTimer < 0) { crackleTimer = .04 + Math.random() * .25; hiss(.02 + Math.random() * .03, .015 + Math.random() * .03, { type: 'bandpass', f: 1500 + Math.random() * 2500, q: 2, a: .001, pan: Math.random() < .5 ? -.5 : .5 }); }
    }
  };
})();
