// Character voices via the browser's built-in speech synthesis, plus tiny synthesized card sounds.
//
// Quality depends on the voices installed on the computer, so this module tries hard to find
// the good ones (Premium / Enhanced / Natural / Neural), lets you pick per character, and
// shapes each line (sentence by sentence) so it sounds less like a robot reading a list.

import type { Persona } from './banter';

export interface VoiceSpec { id: string; female: boolean; pitch: number; rate: number }

export const SPEC: Record<Persona, VoiceSpec> = {
  greta: { id: 'greta', female: true, pitch: 1.25, rate: 0.95 },
  otto: { id: 'otto', female: false, pitch: 0.7, rate: 0.88 },
  helga: { id: 'helga', female: true, pitch: 1.02, rate: 1.06 },
  lars: { id: 'lars', female: false, pitch: 1.12, rate: 1.1 },
  bud: { id: 'bud', female: false, pitch: 0.85, rate: 0.95 },
};

const FEMALE = /samantha|victoria|karen|moira|tessa|zira|susan|female|allison|ava|serena|fiona|kate|aria|jenny|michelle|nicky|joelle|zoe|anna|petra|helena|katja|hedda|marlene|vicki|emma|libby|sonia|natasha|clara|amala|ana\b|catherine|elsa|ingrid|seoyeon|google us english$/i;
const MALE = /alex|daniel|fred|david|mark|\bmale|tom\b|aaron|guy|ralph|bruce|junior|rishi|oliver|arthur|evan|nathan|reed|rocko|eddy|grandpa|markus|yannick|stefan|conrad|hans|ryan|eric|christopher|andrew|brian|roger|steffan|killian|google uk english male/i;
// 1990s Mac voices: they work, but sound like a robot reading a fax
const LEGACY = /^(fred|ralph|junior|kathy|vicki|victoria|bruce|agnes|bahh)\b/i;
// Eloquence voices (Eddy, Flo, Reed, ...): clear but a bit synthetic
const ELOQUENCE = /^(eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b/i;
const NOVELTY = /bells|boing|bubbles|cellos|organ|whisper|zarvox|trinoids|bad news|good news|jester|superstar|wobble|albert|hysterical|deranged|pipe|princess/i;

/** Rough quality score so the best installed voices win. */
export function voiceQuality(v: SpeechSynthesisVoice) {
  let q = 0;
  if (/premium/i.test(v.name)) q += 9;
  if (/enhanced|neural|natural/i.test(v.name)) q += 7;
  if (/online/i.test(v.name)) q += 4;
  if (/^google/i.test(v.name)) q += 4;
  if (/compact|eloquence/i.test(v.name)) q -= 3;
  if (!v.localService) q += 1;
  if (LEGACY.test(v.name)) q -= 8;
  if (ELOQUENCE.test(v.name)) q -= 3;
  if (NOVELTY.test(v.name)) q -= 50;
  return q;
}

export class Voices {
  enabled = true;
  volume = 1;
  private voices: SpeechSynthesisVoice[] = [];
  private assigned = new Map<string, SpeechSynthesisVoice | null>();
  /** User's picks: persona (or 'german') → voice name. Empty means automatic. */
  private choices: Record<string, string> = {};
  readonly supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  onVoicesChanged: (() => void) | null = null;

  constructor() {
    if (!this.supported) return;
    const load = () => { this.voices = speechSynthesis.getVoices(); this.assigned.clear(); this.onVoicesChanged?.(); };
    load();
    speechSynthesis.addEventListener?.('voiceschanged', load);
  }

  setChoices(c: Record<string, string>) { this.choices = { ...c }; this.assigned.clear(); }

  /** Voices worth offering, best first. */
  list(lang: 'en' | 'de') {
    const want = lang === 'de' ? /^de/i : /^en/i;
    return this.voices.filter(v => want.test(v.lang) && !NOVELTY.test(v.name)).sort((a, b) => voiceQuality(b) - voiceQuality(a));
  }

  private pickVoice(spec: VoiceSpec, lang: 'en' | 'de'): SpeechSynthesisVoice | null {
    const key = spec.id + lang;
    if (this.assigned.has(key)) return this.assigned.get(key)!;
    const chosen = this.choices[lang === 'de' ? `${spec.id}:de` : spec.id] || (lang === 'de' ? this.choices.german : '');
    let v = chosen ? this.voices.find(x => x.name === chosen) ?? null : null;
    if (!v) {
      let pool = this.list(lang);
      // Americans first for English; any English if that's all there is.
      const us = pool.filter(x => /^en[-_]US/i.test(x.lang));
      if (lang === 'en' && us.length) pool = [...us, ...pool.filter(x => !us.includes(x))];
      const gendered = pool.filter(x => (spec.female ? FEMALE : MALE).test(x.name));
      const candidates = (gendered.length ? gendered : pool).sort((a, b) => voiceQuality(b) - voiceQuality(a));
      // Spread the regulars across different voices where the machine has enough of them.
      const taken = new Set([...this.assigned.values()].filter(Boolean).map(x => x!.name));
      v = candidates.find(c => !taken.has(c.name)) ?? candidates[0] ?? null;
    }
    this.assigned.set(key, v);
    return v;
  }

  /** Which voice a character would use (for the settings screen). */
  voiceFor(spec: VoiceSpec, lang: 'en' | 'de') { return this.pickVoice(spec, lang)?.name ?? ''; }

  /**
   * Speak a line. Calls onStart/onEnd around the audio so mouths can move with it.
   * Falls back to a timer when voices are off or unavailable.
   */
  say(who: Persona | VoiceSpec, text: string, lang: 'en' | 'de', onStart: (ms: number) => void, onEnd: () => void, volume = 1) {
    const est = Math.max(1100, text.length * 62);
    if (!this.enabled || !this.supported || this.volume <= 0) {
      onStart(est);
      setTimeout(onEnd, est);
      return est;
    }
    const spec = typeof who === 'string' ? SPEC[who] : who;
    const v = this.pickVoice(spec, lang);
    // Big pitch shifts make the good voices sound robotic, so go easier on them.
    const soften = v && voiceQuality(v) >= 7 ? 0.45 : 1;
    const basePitch = 1 + (spec.pitch - 1) * soften;
    const chunks = phrases(lang === 'en' ? spokenForm(text) : text);
    let started = false, finished = false;
    const finish = () => { if (!finished) { finished = true; onEnd(); } };
    // If the browser won't speak (no click on the page yet, no voices installed), still show the line.
    const silent = () => { if (started) return; started = true; onStart(est); setTimeout(finish, est); };
    chunks.forEach((chunk, i) => {
      const u = new SpeechSynthesisUtterance(chunk);
      if (v) u.voice = v;
      u.lang = v?.lang ?? (lang === 'de' ? 'de-DE' : 'en-US');
      // exclamations come out a touch higher and quicker, questions a little slower
      const excited = /!\s*$/.test(chunk), asking = /\?\s*$/.test(chunk);
      u.pitch = clamp(basePitch + (excited ? 0.08 : 0) + (Math.random() - 0.5) * 0.06, 0.1, 2);
      u.rate = clamp(spec.rate * (excited ? 1.06 : asking ? 0.96 : 1) * (0.97 + Math.random() * 0.06), 0.5, 1.6);
      u.volume = clamp(this.volume * volume, 0, 1);
      const last = i === chunks.length - 1;
      if (i === 0) u.onstart = () => { if (!started) { started = true; onStart(est); } };
      u.onend = () => { if (last) (started ? finish() : silent()); };
      u.onerror = () => (started ? finish() : silent());
      speechSynthesis.speak(u);
    });
    setTimeout(silent, 600);
    return est;
  }

  /** Say a test line right now (settings screen). */
  preview(who: Persona | VoiceSpec, text: string, lang: 'en' | 'de') {
    if (!this.supported) return;
    speechSynthesis.cancel();
    const was = this.enabled;
    this.enabled = true;
    this.say(who, text, lang, () => {}, () => {});
    this.enabled = was;
  }

  hush() { if (this.supported) speechSynthesis.cancel(); }

  get busy() { return this.supported && speechSynthesis.speaking; }
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** Split into sentences so each gets its own little rise and fall. */
function phrases(s: string) {
  const parts = s.match(/[^.!?]+[.!?]*\s*/g)?.map(p => p.trim()).filter(Boolean) ?? [s];
  // don't chop very short bits ("Ope." "Pass.") off on their own; glue them to the next
  const out: string[] = [];
  for (const p of parts) {
    if (out.length && out[out.length - 1].length < 6) out[out.length - 1] += ' ' + p;
    else out.push(p);
  }
  return out;
}

/** Respell slang and a few vowels so the speech engine lands closer to a Wisconsin accent. */
export function spokenForm(s: string) {
  return s
    .replace(/J♦/g, 'jack of diamonds')
    .replace(/\bOpe\b/g, 'Ohp')
    .replace(/\bope\b/g, 'ohp')
    .replace(/\bUff da\b/gi, 'Oof dah')
    .replace(/\byah\b/gi, 'yaah')
    .replace(/\bYah\b/g, 'Yaah')
    .replace(/\bya\b/g, 'yuh')
    .replace(/\byous\b/g, 'yooz')
    .replace(/\bSchatzi\b/g, 'Shot-see')
    .replace(/\bdontcha know\b/gi, 'dontcha knoow')
    .replace(/\bbag\b/g, 'bayg')
    .replace(/\bflag(ged)?\b/g, 'flayg$1')
    .replace(/\bWisconsin\b/g, 'Wiscahnsin')
    .replace(/\bSheboygan\b/g, 'Shuh-boy-gun')
    .replace(/\bWinnebago\b/g, 'Winnuh-bay-go')
    .replace(/\bNort'\b/g, 'Nort')
    .replace(/\bbooyah\b/gi, 'boo-yah')
    .replace(/\bscotcheroo\b/gi, 'scotch-uh-roo')
    .replace(/\bkringle\b/gi, 'krin-gull')
    .replace(/\bhotdish\b/gi, 'hot dish')
    .replace(/\bSchneider\b/gi, 'Shnyder')
    .replace(/\bSchwarz\b/gi, 'Shvarts')
    .replace(/\bProst\b/gi, 'Prohst')
    .replace(/\bWunderbar\b/gi, 'Voonder-bar')
    .replace(/\bDanke schön\b/gi, 'Donka shayn')
    .replace(/\bJa\b/g, 'Yah')
    .replace(/\bAch\b/g, 'Akh')
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, '');
}

// ---------------------------------------------------------------- card sounds

let ctx: AudioContext | null = null;
let shared: (() => AudioContext | null) | null = null;
/** Let card sounds share the bar's audio context once it exists. */
export function useAudio(get: () => AudioContext | null) { shared = get; }
function audio() {
  const c = shared?.();
  if (c) return c;
  if (!ctx) {
    try { ctx = new AudioContext(); } catch { return null; }
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

/** A short noise burst shaped like a card hitting felt. */
export function cardSnap(volume = 0.5, slap = false) {
  const a = audio();
  if (!a || volume <= 0 || a.state !== 'running') return;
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
