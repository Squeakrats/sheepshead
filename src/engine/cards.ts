// Card model for Sheepshead (32-card deck: 7 through Ace in four suits).

export type Suit = 'C' | 'S' | 'H' | 'D';
export type Rank = '7' | '8' | '9' | 'K' | '10' | 'A' | 'J' | 'Q';
/** Effective suit: trump ('T') or one of the three fail suits. */
export type EffSuit = 'T' | 'C' | 'S' | 'H';
export type CardId = string; // e.g. "QC", "10D", "7H"

export const SUITS: Suit[] = ['C', 'S', 'H', 'D'];
export const FAIL_SUITS: Exclude<Suit, 'D'>[] = ['C', 'S', 'H'];
export const RANKS: Rank[] = ['7', '8', '9', 'K', '10', 'A', 'J', 'Q'];

/** Trump from highest to lowest. */
export const TRUMP_ORDER: CardId[] = [
  'QC', 'QS', 'QH', 'QD', 'JC', 'JS', 'JH', 'JD', 'AD', '10D', 'KD', '9D', '8D', '7D',
];
/** Fail ranks from highest to lowest. */
export const FAIL_RANK_ORDER: Rank[] = ['A', '10', 'K', '9', '8', '7'];

const RANK_POINTS: Record<Rank, number> = { A: 11, '10': 10, K: 4, Q: 3, J: 2, '9': 0, '8': 0, '7': 0 };

export interface CardInfo {
  id: CardId;
  suit: Suit;
  rank: Rank;
  points: number;
  trump: boolean;
  eff: EffSuit;
  /** Higher beats lower. Trump powers are 100+, fail powers 1..6 (only comparable within a suit). */
  power: number;
}

export const ALL_CARDS: CardId[] = [];
export const INFO: Record<CardId, CardInfo> = {};

for (const suit of SUITS) {
  for (const rank of RANKS) {
    const id = rank + suit;
    const trumpIdx = TRUMP_ORDER.indexOf(id);
    const trump = trumpIdx >= 0;
    INFO[id] = {
      id,
      suit,
      rank,
      points: RANK_POINTS[rank],
      trump,
      eff: trump ? 'T' : (suit as EffSuit),
      power: trump ? 100 + (TRUMP_ORDER.length - trumpIdx) : FAIL_RANK_ORDER.length - FAIL_RANK_ORDER.indexOf(rank),
    };
    ALL_CARDS.push(id);
  }
}

export const info = (c: CardId): CardInfo => INFO[c];
export const points = (c: CardId): number => INFO[c].points;
export const effSuit = (c: CardId): EffSuit => INFO[c].eff;
export const isTrump = (c: CardId): boolean => INFO[c].trump;
export const sumPoints = (cards: CardId[]): number => cards.reduce((s, c) => s + INFO[c].points, 0);

/** Does `a` beat `b` given the led effective suit? (`b` is the current winner.) */
export function beats(a: CardId, b: CardId, led: EffSuit): boolean {
  const A = INFO[a], B = INFO[b];
  if (A.trump || B.trump) {
    if (A.trump && !B.trump) return true;
    if (!A.trump && B.trump) return false;
    return A.power > B.power;
  }
  if (A.eff !== led) return false;
  if (B.eff !== led) return true;
  return A.power > B.power;
}

/** Index of winning entry among cards played in order (first card is the lead). */
export function trickWinnerIndex(cards: CardId[]): number {
  const led = INFO[cards[0]].eff;
  let w = 0;
  for (let i = 1; i < cards.length; i++) if (beats(cards[i], cards[w], led)) w = i;
  return w;
}

/** Display ordering for a hand: trump high→low, then fail suits grouped. */
export function sortHand(cards: CardId[]): CardId[] {
  const order = (c: CardId) => {
    const i = INFO[c];
    if (i.trump) return 1000 - i.power;
    const suitIdx = { C: 0, S: 2, H: 1 }[i.suit as 'C' | 'S' | 'H'];
    return 2000 + suitIdx * 100 + (10 - i.power);
  };
  return [...cards].sort((a, b) => order(a) - order(b));
}

export function shuffle<T>(arr: T[], rng: () => number = Math.random): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export const SUIT_SYMBOL: Record<Suit, string> = { C: '♣', S: '♠', H: '♥', D: '♦' };
export const SUIT_NAME: Record<Suit, string> = { C: 'Clubs', S: 'Spades', H: 'Hearts', D: 'Diamonds' };
const RANK_NAME: Record<Rank, string> = {
  A: 'Ace', '10': 'Ten', K: 'King', Q: 'Queen', J: 'Jack', '9': 'Nine', '8': 'Eight', '7': 'Seven',
};
export const cardName = (c: CardId) => `${RANK_NAME[INFO[c].rank]} of ${SUIT_NAME[INFO[c].suit]}`;
export const cardShort = (c: CardId) => `${INFO[c].rank}${SUIT_SYMBOL[INFO[c].suit]}`;

/** Small fast seeded PRNG (mulberry32). */
export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic hash → [0,1). Used for stable per-card AI memory lapses. */
export function hash01(...parts: (string | number)[]): number {
  let h = 2166136261;
  for (const p of parts) {
    const s = String(p);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    h ^= 0x9e3779b9;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
