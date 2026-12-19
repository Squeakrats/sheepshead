// Persistent settings, session scores, and lifetime stats.

import { DEFAULT_RULES, Rules } from '../engine/game';
import { AIProfile, PresetId, matchPreset, presetById } from '../ai/profile';

export interface Opponent { name: string; profile: AIProfile }

export type Speed = 'slow' | 'normal' | 'fast' | 'turbo';
export type UiSize = 'normal' | 'large' | 'tv';
export type TableView = '3d' | '2d';
export type GermanLevel = 'off' | 'some' | 'lots';
export type Chatter = 'quiet' | 'normal' | 'chatty';
export type SoundLevel = 'off' | 'quiet' | 'normal';

export interface Display {
  speed: Speed;
  /** Text and card size: normal, a big monitor, or a TV across the room. */
  size: UiSize;
  /** 3D tavern or the classic flat table. */
  view: TableView;
  /** Characters speak their lines out loud. */
  voice: boolean;
  /** How often the regulars slip into Bavarian Schafkopf German. */
  german: GermanLevel;
  chatter: Chatter;
  /** Jukebox music and bar noise. */
  sound: SoundLevel;
  /** Background patrons, darts, fights, the TV crowd. */
  barLife: boolean;
  /** Voice picked for each character, by voice name ('' = best available). */
  voices: Record<string, string>;
  fourColor: boolean;
  highlightTrump: boolean;
  showLegal: boolean;
  autoPlaySingle: boolean;
  showPointsTaken: boolean;
  trumpTracker: boolean;
  confirmTrick: boolean;
}

export interface Settings {
  playerName: string;
  rules: Rules;
  opponents: Opponent[];
  display: Display;
}

export interface Session {
  seed: number;
  handNo: number;
  dealer: number;
  multiplier: number;
  scores: number[];
  history: { hand: number; deltas: number[]; note: string; picker: number; kind: string }[];
}

export interface Stats {
  hands: number;
  net: number;
  picks: number;
  pickWins: number;
  partnerHands: number;
  partnerWins: number;
  defenseHands: number;
  defenseWins: number;
  leasters: number;
  leastersWins: number;
  best: number;
}

const K_SETTINGS = 'sheepshead.settings.v1';
const K_SESSION = 'sheepshead.session.v1';
const K_STATS = 'sheepshead.stats.v1';

const DEFAULT_NAMES = ['Greta', 'Otto', 'Helga', 'Lars'];

export function defaultSettings(): Settings {
  return {
    playerName: 'You',
    rules: { ...DEFAULT_RULES },
    opponents: DEFAULT_NAMES.map(name => ({ name, profile: { ...presetById('club').profile } })),
    display: {
      speed: 'normal', size: 'normal', view: '3d', voice: true, german: 'some', chatter: 'normal', sound: 'normal', barLife: true, voices: {}, fourColor: false, highlightTrump: true, showLegal: true, autoPlaySingle: false,
      showPointsTaken: true, trumpTracker: false, confirmTrick: false,
    },
  };
}

function load<T>(key: string, fallback: () => T, merge: (raw: any, d: T) => T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback();
    return merge(JSON.parse(raw), fallback());
  } catch {
    return fallback();
  }
}

export function loadSettings(): Settings {
  return load(K_SETTINGS, defaultSettings, (raw, d) => ({
    playerName: typeof raw.playerName === 'string' ? raw.playerName : d.playerName,
    rules: { ...d.rules, ...raw.rules },
    display: { ...d.display, ...raw.display },
    opponents: d.opponents.map((o, i) => ({
      name: raw.opponents?.[i]?.name ?? o.name,
      profile: { ...o.profile, ...raw.opponents?.[i]?.profile },
    })),
  }));
}
export const saveSettings = (s: Settings) => localStorage.setItem(K_SETTINGS, JSON.stringify(s));

export function newSession(): Session {
  return {
    seed: Math.floor(Math.random() * 1e6), handNo: 0, dealer: Math.floor(Math.random() * 5),
    multiplier: 1, scores: [0, 0, 0, 0, 0], history: [],
  };
}
export const loadSession = () => load(K_SESSION, newSession, (raw, d) => ({ ...d, ...raw }));
export const saveSession = (s: Session) => localStorage.setItem(K_SESSION, JSON.stringify(s));

export function emptyStats(): Stats {
  return { hands: 0, net: 0, picks: 0, pickWins: 0, partnerHands: 0, partnerWins: 0, defenseHands: 0,
    defenseWins: 0, leasters: 0, leastersWins: 0, best: 0 };
}
export const loadStats = () => load(K_STATS, emptyStats, (raw, d) => ({ ...d, ...raw }));
export const saveStats = (s: Stats) => localStorage.setItem(K_STATS, JSON.stringify(s));

export const presetLabel = (p: AIProfile): string => {
  const id = matchPreset(p);
  return id === 'custom' ? 'Custom' : presetById(id as PresetId).name;
};

export const SPEED_FACTOR: Record<Speed, number> = { slow: 1.6, normal: 1, fast: 0.55, turbo: 0.2 };
