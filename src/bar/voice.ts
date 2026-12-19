// Character voices via the browser's built-in speech synthesis, plus tiny synthesized card sounds.

import type { Persona } from './banter';

interface VoiceSpec { female: boolean; pitch: number; rate: number }

const SPEC: Record<Persona, VoiceSpec> = {
  greta: { female: true, pitch: 1.35, rate: 0.95 },
  otto: { female: false, pitch: 0.55, rate: 0.86 },
  helga: { female: true, pitch: 1.0, rate: 1.08 },
  lars: { female: false, pitch: 1.18, rate: 1.12 },
  bud: { female: false, pitch: 0.8, rate: 0.95 },
};

const FEMALE = /samantha|victoria|karen|moira|tessa|zira|susan|female|allison|ava|serena|fiona|kate|aria|jenny|michelle|nicky|joelle|zoe|anna|petra|helena|katja|hedda|marlene|vicki|google deutsch|google us english$/i;
const MALE = /alex|daniel|fred|david|mark|\bmale|tom\b|aaron|guy|ralph|bruce|junior|rishi|oliver|arthur|evan|nathan|reed|rocko|eddy|grandpa|markus|yannick|stefan|conrad|hans|google uk english male/i;

export class Voices {
  enabled = true;
  volume = 1;
  private voices: SpeechSynthesisVoice[] = [];
  private assigned = new Map<string, SpeechSynthesisVoice | null>();
  readonly supported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  constructor() {
    if (!this.supported) return;
    const load = () => { this.voices = speechSynthesis.getVoices(); this.assigned.clear(); };
    load();
    speechSynthesis.addEventListener?.('voiceschanged', load);
  }

  private pickVoice(persona: Persona, lang: 'en' | 'de'): SpeechSynthesisVoice | null {
    const key = persona + lang;
    if (this.assigned.has(key)) return this.assigned.get(key)!;
    const spec = SPEC[persona];
    const want = lang === 'de' ? /^de/i : /^en[-_]US/i;
    let pool = this.voices.filter(v => want.test(v.lang));
    if (!pool.length && lang === 'en') pool = this.voices.filter(v => /^en/i.test(v.lang));
    // Skip novelty voices that sing or whisper; keep the cheese in the script, not the robot.
    pool = pool.filter(v => !/bells|boing|bubbles|cellos|organ|whisper|zarvox|trinoids|bad news|good news|jester|superstar|wobble|albert/i.test(v.name));
    const gendered = pool.filter(v => (spec.female ? FEMALE : MALE).test(v.name));
    const candidates = gendered.length ? gendered : pool;
    // Spread the regulars across different voices where the machine has enough of them.
    const taken = new Set([...this.assigned.values()].filter(Boolean).map(v => v!.name));
    const v = candidates.find(c => !taken.has(c.name)) ?? candidates[0] ?? null;
    this.assigned.set(key, v);
    return v;
  }

  /**
   * Speak a line. Calls onStart/onEnd around the audio so mouths can move with it.
   * Falls back to a timer when voices are off or unavailable.
   */
  say(persona: Persona, text: string, lang: 'en' | 'de', onStart: (ms: number) => void, onEnd: () => void) {
    const est = Math.max(1100, text.length * 62);
    if (!this.enabled || !this.supported || this.volume <= 0) {
      onStart(est);
      setTimeout(onEnd, est);
      return est;
    }
    const spec = SPEC[persona];
    const u = new SpeechSynthesisUtterance(spokenForm(text));
    const v = this.pickVoice(persona, lang);
    if (v) u.voice = v;
    u.lang = v?.lang ?? (lang === 'de' ? 'de-DE' : 'en-US');
    u.pitch = spec.pitch;
    u.rate = spec.rate;
    u.volume = this.volume;
    let started = false, finished = false;
    const finish = () => { if (!finished) { finished = true; onEnd(); } };
    // If the browser won't speak (no click on the page yet, no voices installed), still show the line.
    const silent = () => { if (started) return; started = true; onStart(est); setTimeout(finish, est); };
    u.onstart = () => { if (!started) { started = true; onStart(est); } };
    u.onend = () => (started ? finish() : silent());
    u.onerror = () => (started ? finish() : silent());
    speechSynthesis.speak(u);
    setTimeout(silent, 600);
    return est;
  }

  hush() { if (this.supported) speechSynthesis.cancel(); }

  get busy() { return this.supported && speechSynthesis.speaking; }
}

/** Make written slang come out right when spoken. */
function spokenForm(s: string) {
  return s
    .replace(/J♦/g, 'jack of diamonds')
    .replace(/\bOpe\b/gi, 'Ope')
    .replace(/\bya\b/g, 'yuh')
    .replace(/\bSchatzi\b/g, 'Shot-see')
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, '');
}

// ---------------------------------------------------------------- card sounds

let ctx: AudioContext | null = null;
function audio() {
  if (!ctx) {
    try { ctx = new AudioContext(); } catch { return null; }
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

/** A short noise burst shaped like a card hitting felt. */
export function cardSnap(volume = 0.5, slap = false) {
  const a = audio();
  if (!a || volume <= 0) return;
  const len = slap ? 0.12 : 0.07;
  const buf = a.createBuffer(1, Math.floor(a.sampleRate * len), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, slap ? 2 : 4);
  const src = a.createBufferSource();
  src.buffer = buf;
  const bp = a.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = slap ? 900 : 2200;
  bp.Q.value = 0.8;
  const g = a.createGain();
  g.gain.value = volume * (slap ? 0.9 : 0.5);
  src.connect(bp).connect(g).connect(a.destination);
  src.start();
}

/** Quick riffle for the deal. */
export function riffle(volume = 0.5) {
  for (let i = 0; i < 9; i++) setTimeout(() => cardSnap(volume * 0.5), i * 38);
}
