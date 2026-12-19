// Procedural sound: no audio files, everything is synthesized with Web Audio.
// Groups: engine (motor), nature (wind, lapping water, hull slaps, wake rush, birds, koel, insects).
export class Sound {
  constructor() { this.ctx = null; this.vol = { master: .8, engine: .15, nature: .8, music: .35 }; this.night = 0; this.rain = 0; this.fire = 0; }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    let C;   // 'playback' asks for a roomy buffer, so busy frames can't cut the sound
    try { C = this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' }); } catch (e) { this.ctx = null; return; }
    const comp = C.createDynamicsCompressor();
    comp.threshold.value = -12; comp.knee.value = 18; comp.ratio.value = 2.5; comp.attack.value = .03; comp.release.value = .4;
    const hp = C.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 90; hp.Q.value = .5;
    const air = C.createBiquadFilter(); air.type = 'highshelf'; air.frequency.value = 4500; air.gain.value = -6;
    this.master = C.createGain(); this.master.gain.value = 0;
    this.muf = C.createBiquadFilter(); this.muf.type = 'lowpass'; this.muf.frequency.value = 20000; this.muf.Q.value = .6;   // under water everything goes muffled
    this.master.connect(this.muf).connect(hp).connect(air).connect(comp).connect(C.destination);
    this.eng = C.createGain(); this.nat = C.createGain();
    this.eng.connect(this.master); this.nat.connect(this.master);
    // chill music bus: soft pads + sparse plucks through a warm echo
    this.mus = C.createGain(); this.mus.connect(this.master);
    // soft hall reverb (generated impulse), shared by the music and distant birds: sounds like it drifts over water
    const len2 = Math.floor(C.sampleRate * 2.2), ir = C.createBuffer(2, len2, C.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len2; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len2, 3.2); }
    this.verb = C.createConvolver(); this.verb.buffer = ir; this.verbG = C.createGain(); this.verbG.gain.value = .55;
    this.verb.connect(this.verbG).connect(this.master); this.mus.connect(this.verb);
    this.birdSend = C.createGain(); this.birdSend.gain.value = .35; this.birdSend.connect(this.verb);
    this.musIn = C.createGain(); const lp = C.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1100; lp.Q.value = .4;
    const dl = C.createDelay(2); dl.delayTime.value = .62; const fb = C.createGain(); fb.gain.value = .22; const wet = C.createGain(); wet.gain.value = .2;
    const fbLp = C.createBiquadFilter(); fbLp.type = 'lowpass'; fbLp.frequency.value = 900;
    this.plk = C.createGain();
    this.musIn.connect(lp); lp.connect(this.mus);
    this.plk.connect(lp); this.plk.connect(dl); dl.connect(fbLp).connect(fb).connect(dl); fbLp.connect(wet).connect(this.mus);
    this.chordI = 0; this.nextChord = C.currentTime + .3; this.nextPluck = C.currentTime + 6;

    // noise buffers: white and brown (deep rumble for wind)
    const len = C.sampleRate * 4;
    this.white = C.createBuffer(1, len, C.sampleRate);
    const brown = C.createBuffer(1, len, C.sampleRate);
    const w = this.white.getChannelData(0), b = brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const r = Math.random() * 2 - 1; w[i] = r; last = (last + .02 * r) / 1.02; b[i] = last * 3.5; }
    // blend the end of each noise loop into its start: the join used to click every 4 seconds
    const fade = C.sampleRate * .5 | 0, seamless = d => { const n = d.length - fade, o = d.slice(); for (let i = 0; i < fade; i++) { const k = i / fade * Math.PI / 2; o[i] = d[i] * Math.sin(k) + d[n + i] * Math.cos(k); } d.set(o); };
    seamless(w); seamless(b); const loopEnd = (len - fade) / C.sampleRate;
    const loop = buf => { const s = C.createBufferSource(); s.buffer = buf; s.loop = true; s.loopEnd = loopEnd; s.start(0, Math.random() * 3); return s; };
    const filt = (type, f, q = .7) => { const x = C.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; };
    const gain = v => { const g = C.createGain(); g.gain.value = v; return g; };

    // wind
    this.windF = filt('lowpass', 450); this.windG = gain(0);
    loop(brown).connect(this.windF).connect(this.windG).connect(this.nat);
    // constant soft lapping bed
    this.lapF = filt('bandpass', 420, .7); this.lapG = gain(0);
    loop(this.white).connect(this.lapF).connect(this.lapG).connect(this.nat);
    // rushing water along the hull at speed
    this.rushF = filt('bandpass', 900, .8); this.rushG = gain(0);
    loop(this.white).connect(this.rushF).connect(this.rushG).connect(this.nat);
    // insects: narrow band noise, amplitude-modulated
    const insG = gain(.0012); this.insG = insG;
    // rain: soft hiss + low patter; campfire: warm rumble (crackles are scheduled in update)
    this.rainG = gain(0); loop(this.white).connect(filt('bandpass', 2400, .45)).connect(filt('lowpass', 5000)).connect(this.rainG).connect(this.nat);
    this.rainLo = gain(0); loop(brown).connect(filt('lowpass', 600)).connect(this.rainLo).connect(this.nat);
    this.fireG = gain(0); this.firePan = C.createStereoPanner ? C.createStereoPanner() : gain(1); loop(brown).connect(filt('lowpass', 380)).connect(this.fireG).connect(this.firePan).connect(this.nat);
    this.nextDrip = 0; this.nextCrack = 0;
    loop(this.white).connect(filt('bandpass', 5200, 7)).connect(insG).connect(this.nat);
    const lfo = C.createOscillator(); lfo.frequency.value = .35; const lfoG = gain(.0006);   // a slow swell, not a fast buzz
    lfo.connect(lfoG).connect(insG.gain); lfo.start();

    // soft electric-style hum: sines and a triangle, heavily low-passed, no distortion
    this.o1 = C.createOscillator(); this.o1.type = 'sine';
    this.o2 = C.createOscillator(); this.o2.type = 'triangle'; this.o2.detune.value = 6;
    this.o3 = C.createOscillator(); this.o3.type = 'sine';
    const mix = gain(.5), hi = gain(.12), sub = gain(.5);
    this.o1.connect(mix); this.o2.connect(hi).connect(mix); this.o3.connect(sub).connect(mix);
    this.engF = filt('lowpass', 220, .5); this.engG = gain(0);
    mix.connect(this.engF).connect(this.engG).connect(this.eng);
    [this.o1, this.o2, this.o3].forEach(o => o.start());

    const now = C.currentTime;
    this.nextLap = now + .5; this.nextBird = now + 2; this.nextKoel = now + 10; this.nextSlap = now + 1;
    this.rpm = .2;
    this.setVol();
  }

  setVol() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (!this.away) this.master.gain.setTargetAtTime(this.vol.master, t, this.fadedIn ? .05 : 1.4); this.fadedIn = true;
    this.eng.gain.setTargetAtTime(this.vol.engine, t, .05);
    this.nat.gain.setTargetAtTime(this.vol.nature, t, .05);
    this.mus.gain.setTargetAtTime(this.vol.music * (1 - .45 * (this.rain || 0)), t, .5);
  }
  // pausing fades out first and coming back fades in, so it never snaps
  suspend() { if (!this.ctx) return; this.away = true; this.master.gain.cancelScheduledValues(this.ctx.currentTime); this.master.gain.setTargetAtTime(0, this.ctx.currentTime, .08); clearTimeout(this.sT); if (document.hidden) this.ctx.suspend(); else this.sT = setTimeout(() => { if (this.away) this.ctx.suspend(); }, 450); }
  resume() { if (!this.ctx) return; clearTimeout(this.sT); this.away = false; this.ctx.resume(); this.master.gain.cancelScheduledValues(this.ctx.currentTime); this.master.gain.setTargetAtTime(this.vol.master, this.ctx.currentTime, .5); }

  // short filtered noise hit: water lap, splash, slap
  burst(type, f, q, dur, vol, pan = 0, at = 0) {
    const C = this.ctx, t = C.currentTime + at;
    const s = C.createBufferSource(); s.buffer = this.white;
    const fl = C.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = C.createGain(); g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(.03, dur * .3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const p = C.createStereoPanner ? C.createStereoPanner() : null;
    s.connect(fl).connect(g);
    if (p) { p.pan.value = pan; g.connect(p).connect(this.nat); } else g.connect(this.nat);
    s.start(t, Math.random() * 3); s.stop(t + dur + .05);
  }

  tone(f0, f1, start, dur, vol, pan, lp = 8000) {
    const C = this.ctx;
    const o = C.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(f0, start); o.frequency.exponentialRampToValueAtTime(f1, start + dur * .9);
    const g = C.createGain(); g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(vol, start + Math.min(.02, dur * .25));
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    const fl = C.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp;
    o.connect(fl).connect(g); if (this.birdSend) g.connect(this.birdSend);
    if (C.createStereoPanner) { const p = C.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(this.nat); } else g.connect(this.nat);
    o.start(start); o.stop(start + dur + .05);
  }

  birdSong() {
    const C = this.ctx, now = C.currentTime + .05, pan = Math.random() * 1.6 - .8;
    const n = 2 + (Math.random() * 6 | 0), base = 2400 + Math.random() * 2600, far = .012 + Math.random() * .022;
    let t = now;
    for (let i = 0; i < n; i++) {
      const d = .05 + Math.random() * .09, up = Math.random() < .5;
      this.tone(base * (up ? .8 : 1.2), base * (up ? 1.25 : .75) * (.9 + Math.random() * .2), t, d, far, pan, 6500);
      t += d + .03 + Math.random() * .08;
    }
  }

  // Asian koel: rising two-part "ku-oo" call, repeated with rising pitch
  koel() {
    const C = this.ctx, now = C.currentTime + .05, pan = Math.random() * 1.4 - .7, reps = 3 + (Math.random() * 3 | 0);
    for (let k = 0; k < reps; k++) {
      const t = now + k * .78, f = 560 + k * 55;
      this.tone(f * .92, f, t, .16, .028, pan, 2600);
      this.tone(f, f * 1.42, t + .17, .36, .034, pan, 2600);
    }
  }

  pad(f, start, dur, vol, type) {
    const C = this.ctx, o = C.createOscillator(), g = C.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0, start); g.gain.linearRampToValueAtTime(vol, start + 4);
    g.gain.setValueAtTime(vol, start + dur - 5); g.gain.linearRampToValueAtTime(0, start + dur);
    o.connect(g).connect(this.musIn); o.start(start); o.stop(start + dur + .1);
  }
  pluck(f, start, vol) {
    const C = this.ctx, o = C.createOscillator(), g = C.createGain();
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0, start); g.gain.linearRampToValueAtTime(vol, start + .03);
    g.gain.setTargetAtTime(0, start + .05, .35);
    o.connect(g).connect(this.plk); o.start(start); o.stop(start + 2.5);
  }
  music(t) {
    if (this.vol.music <= 0 || this.radioOn) return;   // the radio is playing: step aside
    if (t > this.nextChord) {
      // Fmaj7 - Em7 - Dm9 - Cmaj7: each chord lasts 15 s and overlaps the next by 5 s, so the bed never drops out
      const CH = [[174.6, 220, 261.6, 329.6], [164.8, 196, 246.9, 293.7], [146.8, 174.6, 220, 329.6], [130.8, 164.8, 196, 246.9]];
      const ch = CH[this.chordI++ % 4], st = t + .05;
      ch.forEach((f, i) => { this.pad(f, st, 15, .012, 'sine'); this.pad(f * 1.0015, st, 15, .006, 'triangle'); });
      this.pad(ch[0], st, 15, .014, 'sine');
      this.nextChord = t + 10;
    }
    if (t > this.nextPluck) {
      if (Math.random() < .45) { const P = [523.3, 587.3, 659.3, 784, 880]; this.pluck(P[Math.random() * P.length | 0], t + .02, .012); }
      this.nextPluck = t + 3 + Math.random() * 5;
    }
  }

  // under water: muffle the world, a low hum of the lake, and the sounds of breath
  setUnder(on, hz = 520) {
    if (!this.ctx || this.underOn === on) return; this.underOn = on; const C = this.ctx, t = C.currentTime;
    this.muf.frequency.cancelScheduledValues(t); this.muf.frequency.setTargetAtTime(on ? hz : 20000, t, on ? .06 : .25);
    if (!this.hum) {
      const src = C.createBufferSource(); src.buffer = this.white; src.loop = true;
      const lp = C.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 160; lp.Q.value = 2;
      this.hum = C.createGain(); this.hum.gain.value = 0; src.connect(lp).connect(this.hum).connect(this.muf); src.start();
    }
    this.hum.gain.setTargetAtTime(on ? .09 : 0, t, .3);
  }
  bubbles(k = 1) { if (this.ctx && this.ctx.state === 'running') { const t = this.ctx.currentTime; for (let i = 0; i < 5; i++) this.tone(260 + Math.random() * 300, 700 + Math.random() * 500, t + i * .07 + Math.random() * .05, .05, .02 * k, Math.random() * .4 - .2, 2000); } }
  gasp() { if (this.ctx && this.ctx.state === 'running') { this.burst('bandpass', 1300, .9, .55, .03, 0); this.burst('bandpass', 700, .7, .9, .012, 0, .55); } }
  splash(k = 1) { if (this.ctx && this.ctx.state === 'running') { this.burst('bandpass', 700 + Math.random() * 500, 1, .35 * k + .1, .03 * k, Math.random() * 1.2 - .6); this.burst('bandpass', 2200, 1.5, .12, .01 * k, 0, .02); } }
  chime() { if (this.ctx && this.ctx.state === 'running') { const t = this.ctx.currentTime; this.tone(784, 790, t, .9, .025, 0, 4000); this.tone(1175, 1180, t + .12, 1.1, .02, 0, 4000); } }
  plop() { if (this.ctx && this.ctx.state === 'running') { const t = this.ctx.currentTime; this.tone(420, 900, t, .12, .03, 0, 3000); this.burst('bandpass', 1400, 1.2, .2, .012, 0, .01); } }

  // footsteps: wood (jetty), sand, grass
  step(surf = 'sand', speed = 1.4) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const v = .6 + Math.min(speed / 2.4, 1) * .5, pan = Math.random() * .3 - .15, r = 1 + Math.random() * .12 - .06;
    if (surf === 'wood') { const t = this.ctx.currentTime; this.tone(110 * r, 80 * r, t, .09, .03 * v, pan, 900); this.burst('bandpass', 900 * r, 2.5, .05, .012 * v, pan); }
    else if (surf === 'cave') { const t = this.ctx.currentTime; this.tone(190 * r, 120 * r, t, .07, .02 * v, pan, 1200); this.burst('bandpass', 1500 * r, 1.4, .07, .016 * v, pan); }
    else if (surf === 'sand') { this.burst('lowpass', 900 * r, .7, .13, .02 * v, pan); this.burst('bandpass', 3200 * r, .8, .06, .004 * v, pan, .02); }
    else { this.burst('bandpass', 2200 * r, .6, .11, .011 * v, pan); this.burst('highpass', 4500, .5, .07, .004 * v, pan, .03); }
  }
  // picking up / setting down sticks
  pick() { if (this.ctx && this.ctx.state === 'running') { const t = this.ctx.currentTime; this.tone(320, 260, t, .06, .02, 0, 1800); this.tone(410, 330, t + .07, .05, .015, .1, 1800); this.burst('bandpass', 1500, 1.5, .12, .008, 0, .02); } }
  // a match strike, then the fire catching
  strike() { if (this.ctx && this.ctx.state === 'running') { this.burst('highpass', 2500, .7, .18, .03, 0); this.burst('bandpass', 900, .6, 1.6, .02, 0, .25); this.burst('lowpass', 500, .5, 2.2, .025, 0, .5); } }
  // kettle and cups
  fill() { if (this.ctx && this.ctx.state === 'running') { for (let i = 0; i < 6; i++) this.burst('bandpass', 500 + i * 120 + Math.random() * 80, 2, .25, .012, 0, i * .22); this.burst('lowpass', 700, .6, 1.4, .012, 0); } }
  simmer(k, dist = 3) { if (this.ctx && this.ctx.state === 'running') { const v = k * Math.max(0, 1 - dist / 14) ** 2; if (v < .01) return; const t = this.ctx.currentTime; for (let i = 0; i < 3; i++) this.tone(280 + Math.random() * 380, 500 + Math.random() * 500, t + i * .07 + Math.random() * .05, .05, .012 * v, Math.random() * .4 - .2, 2500); this.burst('bandpass', 1800, .8, .3, .006 * v, 0); } }
  kettle() { if (this.ctx && this.ctx.state === 'running') { const t = this.ctx.currentTime; this.tone(1320, 1480, t, 1.6, .012, 0, 4000); this.tone(1985, 2050, t + .3, 1.3, .006, 0, 5000); } }
  pour() { if (this.ctx && this.ctx.state === 'running') { const t = this.ctx.currentTime; for (let i = 0; i < 8; i++) this.burst('bandpass', 900 + i * 90 + Math.random() * 150, 3, .18, .01, .1, i * .12); this.tone(300, 520, t, 1.1, .006, .1, 1500); } }
  sip() { if (this.ctx && this.ctx.state === 'running') { this.burst('bandpass', 2400, 1.2, .35, .008, 0); this.burst('lowpass', 300, .7, .12, .012, 0, .45); } }
  // radio tuning: a short sweep of static and a whistle
  static(k = 1) { if (this.ctx && this.ctx.state === 'running') { const t = this.ctx.currentTime; this.burst('bandpass', 1600, .4, .9 * k, .03 * k, 0); this.burst('bandpass', 3800, .6, .5 * k, .012 * k, 0, .15); this.tone(900, 2400, t + .1, .5 * k, .006 * k, 0, 5000); } }
  // fishing: the whip of a cast, the reel ticking, a tug on the line
  cast() { if (this.ctx && this.ctx.state === 'running') { this.burst('bandpass', 2200, .8, .35, .02, 0); this.burst('highpass', 5000, .7, .2, .006, 0, .05); } }
  reel() { if (this.ctx && this.ctx.state === 'running') { const t = this.ctx.currentTime; for (let i = 0; i < 26; i++) this.tone(2400 + Math.random() * 300, 1800, t + i * .11 + Math.random() * .02, .02, .007, .15, 6000); } }
  bite() { if (this.ctx && this.ctx.state === 'running') { const t = this.ctx.currentTime; this.tone(180, 90, t, .18, .03, 0, 800); this.burst('lowpass', 600, .7, .25, .02, 0, .02); } }
  // fish on the grate
  sizzle(k = 1, dist = 3) { if (this.ctx && this.ctx.state === 'running') { const v = Math.min(1.5, k) * Math.max(0, 1 - dist / 16) ** 2; if (v < .01) return; this.burst('highpass', 3500 + Math.random() * 1500, .6, .35 + Math.random() * .3, .01 * v, Math.random() * .3 - .15); this.burst('bandpass', 7000, .8, .15, .004 * v, 0, .1); } }
  // the hull bumping softly against wood
  thump() { if (this.ctx && this.ctx.state === 'running') { const t = this.ctx.currentTime; this.tone(70, 48, t, .35, .07, 0, 500); this.burst('lowpass', 400, 1, .25, .03, 0); this.tone(95, 60, t + .45, .25, .03, 0, 500); } }

  // ---- the hidden glen and the valley: falling water, a cave that drips, a train going by ----
  wild({ falls = 0, fallsPan = 0, cave = 0, land = 0, train = 0, trainPan = 0 }) {
    if (!this.ctx || this.ctx.state !== 'running') return; const C = this.ctx, t = C.currentTime; this.land = land; this.cave = cave;
    if (!this.wl) {
      if (!falls && !cave && !train) return;
      const src = () => { const s = C.createBufferSource(); s.buffer = this.white; s.loop = true; s.loopEnd = 3.5; s.start(0, Math.random() * 3); return s; }, f = (ty, hz, q) => { const x = C.createBiquadFilter(); x.type = ty; x.frequency.value = hz; x.Q.value = q; return x; }, g = () => { const x = C.createGain(); x.gain.value = 0; return x; }, p = () => C.createStereoPanner ? C.createStereoPanner() : C.createGain();
      const w = this.wl = { fg: g(), ff: f('lowpass', 1500, .4), fp: p(), tg: g(), tp: p(), next: 0, drip: 0 };
      src().connect(w.ff); w.ff.connect(f('highpass', 130, .5)).connect(w.fg).connect(w.fp).connect(this.nat); w.fg.connect(this.birdSend);
      src().connect(f('lowpass', 170, .8)).connect(w.tg); const hi = C.createGain(); hi.gain.value = .12; src().connect(f('bandpass', 1500, .7)).connect(hi).connect(w.tg); w.tg.connect(w.tp).connect(this.nat);
    }
    const w = this.wl; if (t > (w.set || 0)) { w.set = t + .1;
      w.fg.gain.setTargetAtTime(falls * .085, t, .25); w.ff.frequency.setTargetAtTime(cave ? 520 : 700 + falls * 2600, t, .3); if (w.fp.pan) w.fp.pan.setTargetAtTime(fallsPan * .6, t, .2);
      w.tg.gain.setTargetAtTime(train * .13, t, .3); if (w.tp.pan) w.tp.pan.setTargetAtTime(trainPan * .8, t, .2); }
    if (cave > .3 && t > w.drip) { const hz = 900 + Math.random() * 900; this.tone(hz, hz * 1.5, t + .02, .07, .016, Math.random() * 1.4 - .7, 4000); w.drip = t + .8 + Math.random() * 2.6; }
    if (train > .03 && t > w.next) { for (const [d, k] of [[0, 1], [.13, .8], [.52, .75], [.65, .6]]) { this.tone(150, 85, t + .02 + d, .07, .035 * k * train, trainPan * .8, 900); this.burst('bandpass', 1900, 2, .045, .012 * k * train, trainPan * .8, d + .02); } w.next = t + 1.48; }
  }
  // a soft two-note horn, far off, rolling round the hills
  horn(k = 1, pan = 0) { if (this.ctx && this.ctx.state === 'running') { const t = this.ctx.currentTime; for (const [d, l] of [[0, .9], [1.25, 1.7]]) for (const f of [277, 349, 415]) this.tone(f * .985, f, t + d, l, .016 * k, pan, 1100); } }

  world(rain, fire, pan = 0) { this.rain = rain; this.fire = fire; this.fpan = pan; if (!this.ctx || this.ctx.currentTime < (this.nextPan || 0)) return; this.nextPan = this.ctx.currentTime + .12; if (this.firePan && this.firePan.pan) this.firePan.pan.setTargetAtTime(pan * .8, this.ctx ? this.ctx.currentTime : 0, .2); }

  // called every frame: speed (m/s), thr (-0.5..1), waveMotion (0..1)
  update(speed, thr, waveMotion) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const car = this.car; if (car) { speed = 0; thr = car.thr; }   // [roads] in a car: no hull, no bow wave
    const C = this.ctx, t = C.currentTime, sf = Math.min(speed / 14, 1);
    const target = .18 + Math.abs(thr) * .82;
    this.rpm += (target - this.rpm) * .05;
    const steer = t > (this.nextSet || 0); if (steer) this.nextSet = t + .12;   // knobs turn 8 times a second, each one gliding, instead of on every frame
    if (steer) {
      this.windG.gain.setTargetAtTime((.03 + .02 * Math.sin(t * .13) + .012 * Math.sin(t * .37 + 1) + sf * .025) * (1 - .75 * (this.cave || 0)), t, .6);
      this.windF.frequency.setTargetAtTime(300 + 150 * (.5 + .5 * Math.sin(t * .21)) + sf * 200, t, .6);
      this.lapG.gain.setTargetAtTime(.005 + .006 * (.5 + .5 * Math.sin(t * 1.3)) * (1 - sf * .5) * (this.land > .5 ? 0 : 1), t, .3);
      this.rushG.gain.setTargetAtTime(sf * sf * .035, t, .4);
      this.rushF.frequency.setTargetAtTime(700 + sf * 500, t, .4);
      if (car) {   // a soft, low motor with easy gear changes, and the hush of tyres: louder and deeper on gravel and grass
        const k = Math.min(1, car.v / 15), gear = Math.min(3, Math.floor(car.v / 4.2)), rev = .25 + (car.v - gear * 4.2) / 4.2 * .45 + car.thr * .25; this.rev = (this.rev || .25) + (Math.min(1, rev) - (this.rev || .25)) * .3;
        this.rushG.gain.setTargetAtTime(Math.sqrt(k) * (.016 + car.rough * .03), t, .25); this.rushF.frequency.setTargetAtTime(car.rough ? 320 + k * 260 : 520 + k * 520, t, .25);
        this.windG.gain.setTargetAtTime(.03 + k * k * .05, t, .5); this.lapG.gain.setTargetAtTime(.002, t, .5);
        const f = 38 + this.rev * 44; this.o1.frequency.setTargetAtTime(f, t, .12); this.o2.frequency.setTargetAtTime(f * 2.01, t, .12); this.o3.frequency.setTargetAtTime(f / 2, t, .12);
        this.engF.frequency.setTargetAtTime(150 + this.rev * 330, t, .15); this.engG.gain.setTargetAtTime(.045 + car.thr * .05 + k * .02, t, .2);
      } else {
      const f = 55 + this.rpm * 35 + speed * .6;
      this.o1.frequency.setTargetAtTime(f, t, .2); this.o2.frequency.setTargetAtTime(f * 2, t, .2); this.o3.frequency.setTargetAtTime(f / 2, t, .2);
      this.engF.frequency.setTargetAtTime(180 + this.rpm * 320, t, .2);
      this.engG.gain.setTargetAtTime(.03 + this.rpm * .05, t, .25); }
    }

    if (t > this.nextLap) {
      if (!(this.land > .5)) this.burst('bandpass', 280 + Math.random() * 420, 1.2, .35 + Math.random() * .45, .012 + Math.random() * .022 * (1 - sf * .6), Math.random() * 1.4 - .7);
      this.nextLap = t + .7 + Math.random() * 1.8;
    }
    if (speed > 5 && t > this.nextSlap) {          // soft splash against the hull, not a thump
      const v = .012 + sf * .03;
      this.burst('bandpass', 500 + Math.random() * 400, .9, .3, v, Math.random() * .6 - .3);
      this.nextSlap = t + 1.2 + Math.random() * 2.2;
    }
    if (steer) this.insG.gain.setTargetAtTime(.0012 + this.night * .004, t, 1);
    if (t > this.nextBird) { if (Math.random() > this.night && this.rain < .3 && !(this.cave > .3)) this.birdSong(); this.nextBird = t + 2.5 + Math.random() * 6; }
    if (t > this.nextKoel) { if (this.night < .5 && !(this.land > .5)) this.koel(); this.nextKoel = t + 22 + Math.random() * 30; }
    if (steer) { this.rainG.gain.setTargetAtTime(this.rain * .05, t, .5); this.rainLo.gain.setTargetAtTime(this.rain * .05, t, .5); }
    if (steer) this.fireG.gain.setTargetAtTime(this.fire * .09, t, .3);
    if (this.rain > .15 && t > this.nextDrip) { this.burst('bandpass', 1800 + Math.random() * 3000, 3, .05, .006 + Math.random() * .01 * this.rain, Math.random() * 1.6 - .8); this.nextDrip = t + .03 + Math.random() * .25 / this.rain; }
    if (this.fire > .02 && t > this.nextCrack) { this.burst('highpass', 1800 + Math.random() * 2500, .8, .03 + Math.random() * .04, .02 + Math.random() * .05 * this.fire, (this.fpan || 0) * .8 + Math.random() * .2 - .1); this.nextCrack = t + .05 + Math.random() * .4; }
    this.music(t);
  }
}
