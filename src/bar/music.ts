// Bar audio, all synthesized with Web Audio: a jukebox of original tunes, crowd murmur and sound effects.
// Every melody here is generated, not copied from any real song.

export type Style = 'polka' | 'waltz' | 'twostep' | 'rock' | 'oompah' | 'christmas' | 'schottische';

export interface Song { title: string; artist: string; style: Style; seed: number; key: number }

/** The jukebox catalog. Titles are made up; tunes are generated from each song's seed. */
export const SONGS: Song[] = [
  { title: 'The Cheese Curd Polka', artist: 'Frankie & the Fryboys', style: 'polka', seed: 11, key: 0 },
  { title: 'Ope! (Excuse Me Polka)', artist: 'The Sheboygan Squeezers', style: 'polka', seed: 23, key: 5 },
  { title: 'Brandy Old Fashioned Waltz', artist: 'Darlene & the Hotdish Five', style: 'waltz', seed: 7, key: 7 },
  { title: 'Who Stole My Ice Shanty', artist: 'Lake Winnebago Ramblers', style: 'twostep', seed: 31, key: 2 },
  { title: 'Blaze Orange Boogie', artist: 'Deer Camp Revival', style: 'rock', seed: 44, key: 4 },
  { title: 'Ein Prosit Im Supper Club', artist: 'Die Fröhlichen Bratwürste', style: 'oompah', seed: 3, key: 10 },
  { title: 'Walleye on a Friday Night', artist: 'The Fish Fry Boys', style: 'twostep', seed: 58, key: 9 },
  { title: 'Muskie Got Away (Again)', artist: 'Lake Winnebago Ramblers', style: 'waltz', seed: 62, key: 0 },
  { title: 'Hotdish Hoedown', artist: 'Darlene & the Hotdish Five', style: 'schottische', seed: 77, key: 7 },
  { title: 'Tavern Cut Two-Step', artist: 'The Sheboygan Squeezers', style: 'twostep', seed: 19, key: 5 },
  { title: 'Snowblower Christmas', artist: 'Bud & the Bartones', style: 'christmas', seed: 88, key: 0 },
  { title: 'Squeaky Curd Shuffle', artist: 'Deer Camp Revival', style: 'rock', seed: 95, key: 9 },
  { title: 'Oma\'s Accordion', artist: 'Die Fröhlichen Bratwürste', style: 'polka', seed: 101, key: 3 },
  { title: 'Lutefisk Lament', artist: 'Uff Da Orchestra', style: 'waltz', seed: 13, key: 2 },
  { title: 'Booyah Bash', artist: 'The Fish Fry Boys', style: 'oompah', seed: 47, key: 5 },
  { title: 'Up Nort\' Schottische', artist: 'Uff Da Orchestra', style: 'schottische', seed: 29, key: 10 },
];

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);
const MAJOR = [0, 2, 4, 5, 7, 9, 11];

// ---------------------------------------------------------------- engine

export class BarAudio {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private ambBus!: GainNode;
  private murmur: { gain: GainNode; srcs: AudioBufferSourceNode[] } | null = null;
  private crowdLevel = 0.5;
  private musicLevel = 0.6;
  private ambLevel = 0.6;
  private noise: AudioBuffer | null = null;

  /** Audio can only start after the user touches the page; call this from any gesture. */
  unlock() {
    if (!this.ctx) {
      try { this.ctx = new AudioContext(); } catch { return null; }
      const c = this.ctx;
      this.master = c.createGain();
      this.master.connect(c.destination);
      // the jukebox is across the room: muffle the highs and add a little room
      const muffle = c.createBiquadFilter();
      muffle.type = 'lowpass';
      muffle.frequency.value = 3600;
      const room = c.createConvolver();
      room.buffer = this.impulse(1.4);
      const wet = c.createGain();
      wet.gain.value = 0.28;
      this.musicBus = c.createGain();
      this.musicBus.connect(muffle);
      muffle.connect(this.master);
      muffle.connect(room).connect(wet).connect(this.master);
      this.ambBus = c.createGain();
      this.ambBus.connect(this.master);
      this.noise = this.makeNoise(2);
      this.apply();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  get ready() { return !!this.ctx && this.ctx.state === 'running'; }

  setLevels(music: number, ambience: number) {
    this.musicLevel = music;
    this.ambLevel = ambience;
    this.apply();
  }

  private apply() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.musicBus.gain.setTargetAtTime(this.musicLevel * 0.42, t, 0.2);
    this.ambBus.gain.setTargetAtTime(this.ambLevel, t, 0.2);
  }

  get music() { return this.musicBus; }
  get now() { return this.ctx?.currentTime ?? 0; }

  private makeNoise(sec: number) {
    const c = this.ctx!;
    const b = c.createBuffer(1, Math.floor(c.sampleRate * sec), c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  private impulse(sec: number) {
    const c = this.ctx!;
    const b = c.createBuffer(2, Math.floor(c.sampleRate * sec), c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
    }
    return b;
  }

  private noiseSrc() {
    const s = this.ctx!.createBufferSource();
    s.buffer = this.noise;
    return s;
  }

  // ---------------------------------------------------------------- ambience

  /** Background babble: band-limited noise whose loudness wanders like a room full of talk. */
  startMurmur() {
    const c = this.unlock();
    if (!c || this.murmur) return;
    const gain = c.createGain();
    gain.gain.value = 0;
    gain.connect(this.ambBus);
    const srcs: AudioBufferSourceNode[] = [];
    for (const [f, q] of [[320, 1.2], [700, 1.6], [1300, 2.4]] as const) {
      const s = this.noiseSrc();
      s.loop = true;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f;
      bp.Q.value = q;
      const g = c.createGain();
      g.gain.value = 0.05;
      s.connect(bp).connect(g).connect(gain);
      s.start(c.currentTime + Math.random());
      srcs.push(s);
      // syllable-ish wobble
      const lfo = c.createOscillator();
      lfo.frequency.value = 2.5 + Math.random() * 3;
      const lg = c.createGain();
      lg.gain.value = 0.025;
      lfo.connect(lg).connect(g.gain);
      lfo.start();
    }
    this.murmur = { gain, srcs };
    const wander = () => {
      if (!this.murmur || !this.ctx) return;
      const lvl = this.crowdLevel * (0.6 + Math.random() * 0.5);
      this.murmur.gain.gain.setTargetAtTime(lvl, this.ctx.currentTime, 0.6);
      setTimeout(wander, 700 + Math.random() * 900);
    };
    wander();
  }

  /** How full the bar is, 0..1 (scales the murmur). */
  setCrowd(level: number) { this.crowdLevel = Math.max(0.15, Math.min(1, level)); }

  clink() {
    const c = this.ctx;
    if (!this.ready || !c) return;
    const t = c.currentTime;
    for (const [f, a] of [[2900 + Math.random() * 400, 0.06], [4300 + Math.random() * 500, 0.04]] as const) {
      const o = c.createOscillator();
      o.frequency.value = f;
      const g = c.createGain();
      g.gain.setValueAtTime(a, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      o.connect(g).connect(this.ambBus);
      o.start(t);
      o.stop(t + 0.4);
    }
  }

  /** The bell on the front door. */
  doorBell() {
    const c = this.ctx;
    if (!this.ready || !c) return;
    for (let k = 0; k < 4; k++) {
      const t = c.currentTime + k * 0.09;
      for (const f of [1568, 2093, 2637]) {
        const o = c.createOscillator();
        o.type = 'triangle';
        o.frequency.value = f * (1 + (Math.random() - 0.5) * 0.01);
        const g = c.createGain();
        g.gain.setValueAtTime(0.05, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
        o.connect(g).connect(this.ambBus);
        o.start(t);
        o.stop(t + 0.75);
      }
    }
    this.whoosh(0.8);
  }

  /** Winter wind through the open door. */
  whoosh(dur = 1) {
    const c = this.ctx;
    if (!this.ready || !c) return;
    const s = this.noiseSrc();
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(400, c.currentTime);
    lp.frequency.linearRampToValueAtTime(1400, c.currentTime + dur * 0.4);
    lp.frequency.linearRampToValueAtTime(300, c.currentTime + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0, c.currentTime);
    g.gain.linearRampToValueAtTime(0.18, c.currentTime + dur * 0.3);
    g.gain.linearRampToValueAtTime(0, c.currentTime + dur);
    s.connect(lp).connect(g).connect(this.ambBus);
    s.start();
    s.stop(c.currentTime + dur);
  }

  /** The whole bar reacting to the TV. */
  crowdRoar(happy: boolean) {
    const c = this.ctx;
    if (!this.ready || !c) return;
    const t = c.currentTime;
    const dur = happy ? 2.6 : 1.6;
    for (const f of happy ? [500, 900, 1600] : [250, 420]) {
      const s = this.noiseSrc();
      s.loop = true;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(f, t);
      bp.frequency.linearRampToValueAtTime(happy ? f * 1.3 : f * 0.7, t + dur);
      bp.Q.value = 1.5;
      const g = c.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(happy ? 0.22 : 0.16, t + 0.25);
      g.gain.linearRampToValueAtTime(0, t + dur);
      s.connect(bp).connect(g).connect(this.ambBus);
      s.start(t);
      s.stop(t + dur);
    }
  }

  /** A dart hitting cork. */
  thunk() {
    const c = this.ctx;
    if (!this.ready || !c) return;
    const t = c.currentTime;
    const o = c.createOscillator();
    o.frequency.setValueAtTime(220, t);
    o.frequency.exponentialRampToValueAtTime(70, t + 0.08);
    const g = c.createGain();
    g.gain.setValueAtTime(0.25, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(g).connect(this.ambBus);
    o.start(t);
    o.stop(t + 0.15);
  }

  /** Bumping, shoving, a stool going over. */
  scuffle() {
    const c = this.ctx;
    if (!this.ready || !c) return;
    for (let k = 0; k < 5; k++) {
      const t = c.currentTime + k * (0.12 + Math.random() * 0.15);
      const s = this.noiseSrc();
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 500 + Math.random() * 500;
      const g = c.createGain();
      g.gain.setValueAtTime(0.3, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      s.connect(lp).connect(g).connect(this.ambBus);
      s.start(t);
      s.stop(t + 0.15);
    }
  }

  /** The jukebox mechanism clunking to a new record. */
  jukeClunk() {
    const c = this.ctx;
    if (!this.ready || !c) return;
    this.thunk();
    setTimeout(() => this.thunk(), 180);
  }
}

// ---------------------------------------------------------------- instruments

type Inst = (a: BarAudio, out: AudioNode, t: number, midi: number, dur: number, vel: number) => void;

function env(c: BaseAudioContext, t: number, a: number, d: number, s: number, r: number, dur: number, peak: number) {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.linearRampToValueAtTime(peak * s, t + a + d);
  g.gain.setValueAtTime(peak * s, t + Math.max(a + d, dur));
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a + d, dur) + r);
  return g;
}

function osc(c: BaseAudioContext, type: OscillatorType, f: number, t: number, stop: number, detune = 0) {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.value = f;
  o.detune.value = detune;
  o.start(t);
  o.stop(stop);
  return o;
}

/** Musette accordion: three reeds slightly out of tune with each other, the polka sound. */
const accordion: Inst = (a, out, t, m, dur, v) => {
  const c = a.ctx!;
  const g = env(c, t, 0.02, 0.05, 0.85, 0.06, dur, 0.09 * v);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2600;
  for (const d of [-9, 0, 11]) osc(c, 'sawtooth', hz(m), t, t + dur + 0.1, d).connect(lp);
  osc(c, 'square', hz(m - 12), t, t + dur + 0.1).connect(lp);
  lp.connect(g).connect(out);
};

const clarinet: Inst = (a, out, t, m, dur, v) => {
  const c = a.ctx!;
  const g = env(c, t, 0.04, 0.05, 0.8, 0.08, dur, 0.08 * v);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 1800;
  const o = osc(c, 'square', hz(m), t, t + dur + 0.12);
  const vib = osc(c, 'sine', 5.5, t, t + dur + 0.12);
  const vg = c.createGain();
  vg.gain.value = 6;
  vib.connect(vg).connect(o.detune);
  o.connect(lp).connect(g).connect(out);
};

const brass: Inst = (a, out, t, m, dur, v) => {
  const c = a.ctx!;
  const g = env(c, t, 0.03, 0.08, 0.75, 0.08, dur, 0.09 * v);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(600, t);
  lp.frequency.linearRampToValueAtTime(2400, t + 0.06);
  lp.frequency.linearRampToValueAtTime(1500, t + dur);
  osc(c, 'sawtooth', hz(m), t, t + dur + 0.1).connect(lp);
  osc(c, 'sawtooth', hz(m), t, t + dur + 0.1, 7).connect(lp);
  lp.connect(g).connect(out);
};

const tuba: Inst = (a, out, t, m, dur, v) => {
  const c = a.ctx!;
  const g = env(c, t, 0.02, 0.1, 0.55, 0.05, dur * 0.8, 0.22 * v);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 600;
  osc(c, 'triangle', hz(m), t, t + dur + 0.1).connect(lp);
  osc(c, 'sawtooth', hz(m), t, t + dur + 0.1).connect(lp);
  lp.connect(g).connect(out);
};

const pluckBass: Inst = (a, out, t, m, dur, v) => {
  const c = a.ctx!;
  const g = env(c, t, 0.005, 0.25, 0.2, 0.05, dur * 0.7, 0.25 * v);
  osc(c, 'triangle', hz(m), t, t + dur + 0.1).connect(g).connect(out);
};

/** The "pah" of oom-pah: a short chord stab. */
const stab = (notes: number[]): Inst => (a, out, t, _m, dur, v) => {
  const c = a.ctx!;
  const g = env(c, t, 0.005, 0.06, 0.3, 0.04, Math.min(dur, 0.12), 0.05 * v);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 1700;
  for (const n of notes) osc(c, 'square', hz(n), t, t + 0.3).connect(lp);
  lp.connect(g).connect(out);
};

/** Twangy guitar: bright saw with a fast-closing filter. */
const twang: Inst = (a, out, t, m, dur, v) => {
  const c = a.ctx!;
  const g = env(c, t, 0.004, 0.3, 0.35, 0.1, dur, 0.1 * v);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 4;
  lp.frequency.setValueAtTime(3800, t);
  lp.frequency.exponentialRampToValueAtTime(700, t + 0.25);
  osc(c, 'sawtooth', hz(m), t, t + dur + 0.15).connect(lp);
  lp.connect(g).connect(out);
};

const steel: Inst = (a, out, t, m, dur, v) => {
  const c = a.ctx!;
  const g = env(c, t, 0.08, 0.2, 0.7, 0.3, dur, 0.05 * v);
  const o = osc(c, 'sine', hz(m - 0.6), t, t + dur + 0.4);
  o.frequency.linearRampToValueAtTime(hz(m), t + 0.12); // the slide
  const o2 = osc(c, 'triangle', hz(m + 12), t, t + dur + 0.4);
  const g2 = c.createGain();
  g2.gain.value = 0.3;
  o.connect(g);
  o2.connect(g2).connect(g);
  g.connect(out);
};

const fuzz: Inst = (a, out, t, m, dur, v) => {
  const c = a.ctx!;
  const g = env(c, t, 0.005, 0.1, 0.7, 0.05, dur, 0.06 * v);
  const ws = c.createWaveShaper();
  const curve = new Float32Array(256);
  for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 4); }
  ws.curve = curve;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2200;
  osc(c, 'sawtooth', hz(m), t, t + dur + 0.1).connect(ws);
  osc(c, 'sawtooth', hz(m + 7), t, t + dur + 0.1).connect(ws);
  ws.connect(lp).connect(g).connect(out);
};

const bell: Inst = (a, out, t, m, dur, v) => {
  const c = a.ctx!;
  for (const [mul, amp] of [[1, 0.08], [2.76, 0.03], [5.4, 0.015]] as const) {
    const g = env(c, t, 0.002, 0.6, 0.2, 0.6, dur, amp * v);
    osc(c, 'sine', hz(m) * mul, t, t + dur + 1.2).connect(g).connect(out);
  }
};

function drum(a: BarAudio, out: AudioNode, t: number, kind: 'kick' | 'snare' | 'hat' | 'jingle', v = 1) {
  const c = a.ctx!;
  if (kind === 'kick') {
    const o = osc(c, 'sine', 120, t, t + 0.25);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.15);
    const g = env(c, t, 0.002, 0.15, 0.01, 0.05, 0.05, 0.35 * v);
    o.connect(g).connect(out);
    return;
  }
  const s = c.createBufferSource();
  s.buffer = noiseBuf(c);
  const f = c.createBiquadFilter();
  f.type = kind === 'snare' ? 'bandpass' : 'highpass';
  f.frequency.value = kind === 'snare' ? 1800 : kind === 'hat' ? 7000 : 5500;
  const len = kind === 'snare' ? 0.15 : kind === 'jingle' ? 0.2 : 0.04;
  const g = env(c, t, 0.002, len, 0.01, 0.03, 0.01, (kind === 'snare' ? 0.18 : kind === 'jingle' ? 0.08 : 0.05) * v);
  s.connect(f).connect(g).connect(out);
  s.start(t);
  s.stop(t + len + 0.1);
}

let _noise: AudioBuffer | null = null;
function noiseBuf(c: BaseAudioContext) {
  if (_noise && _noise.sampleRate === c.sampleRate) return _noise;
  _noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const d = _noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return _noise;
}

// ---------------------------------------------------------------- composer

interface Ev { beat: number; fn: (t: number, spb: number) => void }

interface StyleDef {
  bpm: number;
  meter: number; // beats per bar
  lead: Inst;
  lead2?: Inst;
  progression: number[]; // scale degrees (0-based) per bar, 16 bars
  rhythms: number[][]; // melody rhythm cells, in beats, each summing to one bar
  comp: (bar: number, chord: number[], root: number, push: (beat: number, fn: Ev['fn']) => void, a: BarAudio, out: AudioNode) => void;
}

const I = 0, IV = 3, V = 4, VI = 5, II = 1;

function chordOf(keyRoot: number, degree: number) {
  const tri = [0, 2, 4].map(k => {
    const idx = degree + k;
    return keyRoot + MAJOR[idx % 7] + 12 * Math.floor(idx / 7);
  });
  if (degree === V) tri.push(keyRoot + MAJOR[(degree + 6) % 7] + 12 * Math.floor((degree + 6) / 7)); // dominant seventh
  return tri;
}

const STYLES: Record<Style, StyleDef> = {
  polka: {
    bpm: 124, meter: 2, lead: accordion, lead2: clarinet,
    progression: [I, I, V, V, V, V, I, I, I, I, IV, IV, V, V, I, I],
    rhythms: [[0.5, 0.5, 0.5, 0.5], [0.25, 0.25, 0.5, 0.5, 0.5], [0.5, 0.25, 0.25, 1], [0.25, 0.25, 0.25, 0.25, 0.5, 0.5]],
    comp: (bar, ch, root, push, a, out) => {
      const bass = bar % 2 ? root - 5 : root;
      push(0, t => tuba(a, out, t, bass - 12, 0.3, 1));
      push(1, t => tuba(a, out, t, root - 5 - 12 + (bar % 2 ? 5 : 0), 0.3, 0.9));
      for (const b of [0.5, 1.5]) push(b, t => stab(ch)(a, out, t, 0, 0.12, 1));
      push(0, t => drum(a, out, t, 'kick'));
      push(1, t => drum(a, out, t, 'kick', 0.8));
      for (const b of [0.5, 1.5]) push(b, t => drum(a, out, t, 'snare', 0.6));
    },
  },
  schottische: {
    bpm: 112, meter: 4, lead: accordion, lead2: brass,
    progression: [I, I, IV, I, I, V, V, I, IV, IV, I, I, II, V, I, I],
    rhythms: [[0.75, 0.25, 0.75, 0.25, 1, 1], [1, 0.5, 0.5, 1, 1], [0.75, 0.25, 0.75, 0.25, 2]],
    comp: (_bar, ch, root, push, a, out) => {
      for (const b of [0, 2]) push(b, t => tuba(a, out, t, root - 12 - (b ? 5 : 0), 0.4, 1));
      for (const b of [1, 3]) push(b, t => stab(ch)(a, out, t, 0, 0.15, 1));
      push(0, t => drum(a, out, t, 'kick'));
      push(2, t => drum(a, out, t, 'kick', 0.8));
      for (const b of [1, 3]) push(b, t => drum(a, out, t, 'snare', 0.6));
    },
  },
  oompah: {
    bpm: 108, meter: 2, lead: brass, lead2: clarinet,
    progression: [I, I, I, V, V, V, V, I, IV, IV, I, I, V, V, I, I],
    rhythms: [[0.5, 0.5, 1], [0.75, 0.25, 0.5, 0.5], [1, 1], [0.5, 0.5, 0.5, 0.5]],
    comp: (bar, ch, root, push, a, out) => {
      push(0, t => tuba(a, out, t, root - 12, 0.4, 1.1));
      push(1, t => tuba(a, out, t, root - 17 + (bar % 2) * 12, 0.4, 0.9));
      for (const b of [0.5, 1.5]) push(b, t => stab(ch.map(n => n + 12))(a, out, t, 0, 0.1, 1.2));
      push(0, t => drum(a, out, t, 'kick', 1.1));
      push(1, t => drum(a, out, t, 'snare', 0.5));
    },
  },
  waltz: {
    bpm: 150, meter: 3, lead: accordion, lead2: clarinet,
    progression: [I, I, IV, I, V, V, I, I, I, I, IV, IV, I, V, I, I],
    rhythms: [[2, 1], [1, 1, 1], [1.5, 0.5, 1], [3]],
    comp: (_bar, ch, root, push, a, out) => {
      push(0, t => tuba(a, out, t, root - 12, 0.5, 1));
      for (const b of [1, 2]) push(b, t => stab(ch)(a, out, t, 0, 0.15, 0.8));
      push(0, t => drum(a, out, t, 'kick', 0.7));
    },
  },
  twostep: {
    bpm: 104, meter: 4, lead: twang, lead2: steel,
    progression: [I, I, IV, IV, I, I, V, V, I, I, IV, IV, V, V, I, I],
    rhythms: [[1, 0.5, 0.5, 1, 1], [0.5, 0.5, 0.5, 0.5, 2], [1, 1, 1, 1], [1.5, 0.5, 2]],
    comp: (_bar, ch, root, push, a, out) => {
      push(0, t => pluckBass(a, out, t, root - 12, 0.9, 1));
      push(2, t => pluckBass(a, out, t, root - 17, 0.9, 1));
      for (const b of [1, 3]) push(b, t => stab(ch)(a, out, t, 0, 0.1, 0.7));
      for (const b of [0, 2]) push(b, t => drum(a, out, t, 'kick', 0.8));
      for (const b of [1, 3]) push(b, t => drum(a, out, t, 'snare', 0.7));
      for (let h = 0; h < 4; h += 0.5) push(h, t => drum(a, out, t, 'hat', h % 1 ? 0.5 : 0.8));
    },
  },
  rock: {
    bpm: 132, meter: 4, lead: fuzz,
    progression: [I, I, IV, I, V, IV, I, I, I, I, IV, I, V, IV, I, V],
    rhythms: [[0.5, 0.5, 1, 0.5, 0.5, 1], [1, 1, 2], [0.5, 0.5, 0.5, 0.5, 1, 1]],
    comp: (_bar, _ch, root, push, a, out) => {
      for (let b = 0; b < 4; b += 0.5) push(b, t => fuzz(a, out, t, root - 12, 0.22, 0.8));
      for (const b of [0, 1.5, 2]) push(b, t => drum(a, out, t, 'kick', 1));
      for (const b of [1, 3]) push(b, t => drum(a, out, t, 'snare', 1));
      for (let h = 0; h < 4; h += 0.5) push(h, t => drum(a, out, t, 'hat', 0.7));
    },
  },
  christmas: {
    bpm: 96, meter: 4, lead: bell, lead2: accordion,
    progression: [I, I, IV, I, I, I, V, V, I, VI, IV, I, II, V, I, I],
    rhythms: [[1, 1, 2], [0.5, 0.5, 1, 2], [1, 1, 1, 1], [2, 2]],
    comp: (_bar, ch, root, push, a, out) => {
      push(0, t => pluckBass(a, out, t, root - 12, 1.5, 0.9));
      push(2, t => pluckBass(a, out, t, root - 5 - 12, 1.5, 0.9));
      for (const b of [1, 3]) push(b, t => stab(ch.map(n => n + 12))(a, out, t, 0, 0.1, 0.6));
      for (let h = 0; h < 4; h += 0.5) push(h, t => drum(a, out, t, 'jingle', h % 1 ? 0.6 : 1));
    },
  },
};

/** Build a whole song as timed events: AABA melody over the style's progression, played twice. */
function compose(song: Song, a: BarAudio, out: AudioNode): { events: Ev[]; beats: number; bpm: number } {
  const st = STYLES[song.style];
  const r = rng(song.seed);
  const keyRoot = 60 + song.key - (song.key > 6 ? 12 : 0);
  const events: Ev[] = [];
  const scale = (deg: number) => keyRoot + 12 + MAJOR[((deg % 7) + 7) % 7] + 12 * Math.floor(deg / 7);
  // a few remembered phrases so the tune repeats like a real one
  const phrase = (): { dur: number; deg: number }[][] => {
    const bars: { dur: number; deg: number }[][] = [];
    let deg = Math.floor(r() * 5);
    for (let b = 0; b < 4; b++) {
      const cell = st.rhythms[Math.floor(r() * st.rhythms.length)];
      bars.push(cell.map((dur, i) => {
        const step = i === 0 ? 0 : Math.floor(r() * 5) - 2;
        deg = Math.max(-2, Math.min(9, deg + step + (r() < 0.15 ? (r() < 0.5 ? 3 : -3) : 0)));
        return { dur, deg };
      }));
    }
    return bars;
  };
  const A = phrase(), B = phrase();
  const form = [A, A, B, A];
  const bars = st.progression.length;
  let beat = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let bar = 0; bar < bars; bar++) {
      const degree = st.progression[bar];
      const ch = chordOf(keyRoot, degree);
      const lead = pass === 1 && st.lead2 && Math.floor(bar / 4) === 2 ? st.lead2 : st.lead;
      const ph = form[Math.floor(bar / 4)][bar % 4];
      let b0 = 0;
      for (const n of ph) {
        // snap strong-beat notes onto the chord so it sounds right
        let midi = scale(n.deg);
        if (b0 === 0) {
          const pcs = ch.map(x => ((x % 12) + 12) % 12);
          let best = midi, bestD = 99;
          for (let k = -3; k <= 3; k++) {
            const cand = midi + k;
            if (pcs.includes(((cand % 12) + 12) % 12) && Math.abs(k) < bestD) { best = cand; bestD = Math.abs(k); }
          }
          midi = best;
        }
        const at = beat + b0, d = n.dur, m = midi;
        events.push({ beat: at, fn: (t, spb) => lead(a, out, t, m, d * spb * 0.92, 1) });
        b0 += n.dur;
      }
      const startBeat = beat;
      st.comp(bar, ch, keyRoot + MAJOR[degree % 7] - (degree >= 4 ? 12 : 0), (b, fn) => events.push({ beat: startBeat + b, fn }), a, out);
      beat += st.meter;
    }
  }
  // final chord
  const end = beat;
  const fin = chordOf(keyRoot, I);
  events.push({ beat: end, fn: (t, spb) => { for (const n of fin) st.lead(a, out, t, n + 12, spb * st.meter, 0.8); tuba(a, out, t, keyRoot - 12, spb * 2, 1); } });
  events.sort((x, y) => x.beat - y.beat);
  return { events, beats: end + st.meter * 1.5, bpm: st.bpm };
}

// ---------------------------------------------------------------- jukebox

export class Jukebox {
  current: Song | null = null;
  private timer = 0;
  private songGain: GainNode | null = null;
  private onEndCb: (() => void) | null = null;
  private recent: number[] = [];

  constructor(private audio: BarAudio) {}

  /** Start a song (a random one if none given). Returns the song. */
  play(song?: Song, onEnd?: () => void): Song | null {
    const c = this.audio.ctx;
    if (!c) return null;
    this.stop(0.4);
    const pick = song ?? this.randomSong();
    this.current = pick;
    this.onEndCb = onEnd ?? null;
    const g = c.createGain();
    g.gain.value = 1;
    g.connect(this.audio.music);
    this.songGain = g;
    const { events, beats, bpm } = compose(pick, this.audio, g);
    const spb = 60 / bpm;
    const start = c.currentTime + 0.9; // after the record drops
    let i = 0;
    const tick = () => {
      if (this.songGain !== g) return;
      const horizon = c.currentTime + 0.3;
      while (i < events.length && start + events[i].beat * spb < horizon) {
        const ev = events[i++];
        try { ev.fn(start + ev.beat * spb, spb); } catch { /* a dropped note is fine */ }
      }
      if (c.currentTime > start + beats * spb) {
        this.current = null;
        const cb = this.onEndCb;
        this.onEndCb = null;
        cb?.();
        return;
      }
      this.timer = window.setTimeout(tick, 60);
    };
    tick();
    return pick;
  }

  stop(fade = 0.3) {
    clearTimeout(this.timer);
    const g = this.songGain;
    this.songGain = null;
    this.current = null;
    if (g && this.audio.ctx) {
      g.gain.setTargetAtTime(0, this.audio.ctx.currentTime, fade / 3);
      setTimeout(() => g.disconnect(), fade * 1000 + 200);
    }
  }

  private randomSong() {
    const pool = SONGS.map((_, i) => i).filter(i => !this.recent.includes(i));
    const i = pool[Math.floor(Math.random() * pool.length)];
    this.recent.push(i);
    if (this.recent.length > 6) this.recent.shift();
    return SONGS[i];
  }
}
