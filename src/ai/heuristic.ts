// Heuristic evaluation: hand strength for picking, bury/call ranking, and expected-value card scoring.

import { CardId, EffSuit, FAIL_SUITS, INFO, beats, sumPoints, trickWinnerIndex } from '../engine/cards';
import { HandState, NUM_PLAYERS, applyAction, callOptions, calledSuit, cloneState } from '../engine/game';
import { AIProfile } from './profile';
import { View } from './view';

const TRUMP_VAL: Record<CardId, number> = {
  QC: 2.6, QS: 2.4, QH: 2.2, QD: 2.0, JC: 1.8, JS: 1.7, JH: 1.6, JD: 1.5,
  AD: 1.3, '10D': 1.2, KD: 1.1, '9D': 1.0, '8D': 1.0, '7D': 1.0,
};

/** Rough playing strength of a hand (as picker). ~6 is a borderline pick before the blind. */
export function handStrength(hand: CardId[]): number {
  let v = 0, trumps = 0;
  for (const c of hand) if (INFO[c].trump) { v += TRUMP_VAL[c]; trumps++; }
  for (const suit of FAIL_SUITS) {
    const cs = hand.filter(c => INFO[c].eff === suit);
    if (!cs.length) { if (trumps >= 2) v += 0.45; continue; }
    const hasA = cs.some(c => INFO[c].rank === 'A');
    if (hasA) v += 0.9;
    for (const c of cs) {
      if (INFO[c].rank === 'A') continue;
      v -= 0.2;
      if (INFO[c].rank === '10' && !hasA) v -= 0.15;
    }
  }
  if (trumps >= 5) v += 0.5;
  if (trumps >= 6) v += 0.7;
  return v;
}

export function gauss(rng: () => number): number {
  const u = Math.max(rng(), 1e-9), w = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * w);
}

/** Heuristic pick decision. */
export function heuristicPick(s: HandState, seat: number, p: AIProfile, rng: () => number): boolean {
  const pos = (seat - s.dealer + 4) % NUM_PLAYERS; // 0 = first to decide, 4 = dealer
  const threshold = 6.0 - p.pickAggression * 2.2 - 0.15 * pos;
  const noise = gauss(rng) * (1 - p.buryQuality) * 1.1;
  return handStrength(s.hands[seat]) + noise >= threshold;
}

export interface BuryOption { bury: [CardId, CardId]; call: CardId | null; score: number }

function callScore(after: CardId[], call: CardId | null, st: number, p: AIProfile, forcedAlone: boolean): number {
  const aloneThresh = 13.2 - 3.6 * p.aloneAggression;
  if (call === null) return forcedAlone ? st - 1 : st + (st >= aloneThresh ? 2.5 : -3.5);
  if (call === 'JD') return st;
  const suit = INFO[call].eff;
  const hold = after.filter(c => INFO[c].eff === suit).length;
  return st + (hold === 1 ? 0.35 : hold === 2 ? 0.1 : -0.3) + (INFO[call].rank === '10' ? -0.3 : 0);
}

/** All bury + call combinations, best first. Expects s.phase === 'bury'. */
export function rankBuryCalls(s: HandState, p: AIProfile, rng: () => number): BuryOption[] {
  const h = s.hands[s.picker];
  const out: BuryOption[] = [];
  const noiseAmp = (1 - p.buryQuality) * 3;
  for (let i = 0; i < h.length; i++) {
    for (let j = i + 1; j < h.length; j++) {
      const bury: [CardId, CardId] = [h[i], h[j]];
      const w = cloneState(s);
      applyAction(w, { type: 'bury', cards: bury });
      const after = w.hands[s.picker];
      const st = handStrength(after) + sumPoints(bury) * 0.055;
      const opts = w.phase === 'call' ? callOptions(w) : [null];
      const forcedAlone = opts.length === 1 && opts[0] === null;
      for (const call of opts) {
        out.push({ bury, call, score: callScore(after, call, st, p, forcedAlone) + rng() * noiseAmp });
      }
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

/** Rank call options for the actual post-bury hand. Expects s.phase === 'call'. */
export function rankCalls(s: HandState, p: AIProfile, rng: () => number): { call: CardId | null; score: number }[] {
  const after = s.hands[s.picker];
  const st = handStrength(after) + sumPoints(s.buried) * 0.055;
  const opts = callOptions(s);
  const forcedAlone = opts.length === 1 && opts[0] === null;
  const noiseAmp = (1 - p.buryQuality) * 3;
  return opts
    .map(call => ({ call, score: callScore(after, call, st, p, forcedAlone) + rng() * noiseAmp }))
    .sort((a, b) => b.score - a.score);
}

// ---------------------------------------------------------------- card play

/** P(at least one of `b` specific cards among `h` cards drawn from `U`). */
function hasProb(b: number, U: number, h: number): number {
  if (b <= 0 || h <= 0 || U <= 0) return 0;
  if (b >= U) return 1;
  let q = 1;
  for (let i = 0; i < h; i++) {
    q *= Math.max(0, U - b - i) / Math.max(1, U - i);
    if (q <= 0) return 1;
  }
  return 1 - q;
}

interface Ctx {
  v: View;
  U: number;
  unseenByEff: Record<EffSuit, CardId[]>;
  later: number[];
}

function makeCtx(v: View): Ctx {
  const unseenByEff: Record<EffSuit, CardId[]> = { T: [], C: [], S: [], H: [] };
  for (const c of v.unseen) unseenByEff[INFO[c].eff].push(c);
  const later: number[] = [];
  const n = NUM_PLAYERS - v.s.trick.length - 1;
  for (let k = 1; k <= n; k++) later.push((v.seat + k) % NUM_PLAYERS);
  return { v, U: v.unseen.length, unseenByEff, later };
}

/** Probability seat q could beat card c (which would then be winning) in a trick led with `led`. */
function beatProb(ctx: Ctx, c: CardId, led: EffSuit, q: number): number {
  const { v, U, unseenByEff } = ctx;
  const h = v.s.hands[q].length;
  const ci = INFO[c];
  const voidT = v.voids[q].T;
  const higherTrumps = unseenByEff.T.filter(x => !ci.trump || INFO[x].power > ci.power).length;
  if (led === 'T') return voidT ? 0 : hasProb(higherTrumps, U, h);
  const pVoid = v.voids[q][led] ? 1 : 1 - hasProb(unseenByEff[led].length, U, h);
  const trumpIn = voidT ? 0 : pVoid * hasProb(higherTrumps, U, h);
  if (ci.trump) return trumpIn;
  if (v.voids[q][led]) return trumpIn;
  const higherSame = unseenByEff[led].filter(x => INFO[x].power > ci.power).length;
  return Math.min(1, hasProb(higherSame, U, h) + trumpIn);
}

function holdProb(ctx: Ctx, c: CardId, led: EffSuit): number {
  let p = 1;
  for (const q of ctx.later) p *= 1 - (1 - ctx.v.friend[q]) * beatProb(ctx, c, led, q);
  return p;
}

/** Value of keeping card c for later tricks. */
function keepValue(ctx: Ctx, c: CardId): number {
  const { v, unseenByEff } = ctx;
  const tl = v.hand.length - 1;
  if (tl <= 0) return 0;
  const ci = INFO[c];
  const scale = Math.min(tl, 3) / 3;
  if (ci.trump) {
    let hi = 0, lo = 0;
    for (const x of unseenByEff.T) (INFO[x].power > ci.power ? hi++ : lo++);
    const frac = hi + lo > 0 ? lo / (hi + lo) : 1;
    return (2 + 8 * frac * frac + (hi === 0 ? 2 : 0)) * scale;
  }
  const suitLed = v.s.tricks.some(t => INFO[t.plays[0].card].eff === ci.eff);
  if (ci.rank === 'A' && !suitLed) return 3 * scale;
  return 0.5 * (ci.power / 6) * scale;
}

/** Score every legal card from this seat's perspective (higher is better, ≈ points). */
export function scorePlays(v: View, legal: CardId[]): number[] {
  const ctx = makeCtx(v);
  if (v.role === 'leasters') return scoreLeasters(ctx, legal);
  const { s, p } = v;
  const trick = s.trick;
  const pos = trick.length;
  const curCards = trick.map(t => t.card);
  const curPts = sumPoints(curCards);
  const wi = pos ? trickWinnerIndex(curCards) : -1;
  const winSeat = pos ? trick[wi].seat : -1;
  const winCard = pos ? curCards[wi] : '';
  const ledEff: EffSuit | null = pos ? INFO[curCards[0]].eff : null;
  const rescue = 1 - ctx.later.reduce((acc, q) => acc * (1 - v.friend[q] * 0.3), 1);
  const V0 = curPts + 3 * ctx.later.length;
  const schmearScale = 0.35 + 0.65 * p.schmear;
  const conserve = 0.25 + 0.75 * p.trumpManagement;
  const ld = p.leadDiscipline;
  const myTrumps = v.hand.filter(c => INFO[c].trump);
  const cs = calledSuit(s);
  const calledActive = !!cs && !s.calledSuitLed && !s.alone;

  return legal.map(c => {
    const led = ledEff ?? INFO[c].eff;
    const winsNow = pos === 0 || beats(c, winCard, led);
    let pTeam: number;
    if (winsNow) {
      const ph = holdProb(ctx, c, led);
      pTeam = ph + (1 - ph) * rescue * 0.3;
    } else {
      const fw = v.friend[winSeat];
      pTeam = fw * holdProb(ctx, winCard, led) + (1 - fw) * rescue;
    }
    const edge = 2 * pTeam - 1;
    let score = edge * V0 + edge * INFO[c].points * (edge > 0 ? schmearScale : 1);
    score -= keepValue(ctx, c) * conserve;

    if (pos === 0) {
      const ci = INFO[c];
      if (v.role === 'picker') {
        if (ci.trump) {
          score += ld * (1.5 + 0.8 * myTrumps.length);
          const hiUnseen = ctx.unseenByEff.T.some(x => INFO[x].power > ci.power);
          if (!hiUnseen) score += ld * 2;
        }
      } else if (v.role === 'partner') {
        if (ci.trump) score += ld * 4;
      } else {
        if (ci.trump) score -= ld * 5;
        if (calledActive && ci.eff === cs && c !== s.called) score += ld * 7;
      }
    }
    return score;
  });
}

function scoreLeasters(ctx: Ctx, legal: CardId[]): number[] {
  const { v } = ctx;
  const s = v.s;
  const pos = s.trick.length;
  const curCards = s.trick.map(t => t.card);
  const curPts = sumPoints(curCards);
  const winCard = pos ? curCards[trickWinnerIndex(curCards)] : '';
  const ledEff: EffSuit | null = pos ? INFO[curCards[0]].eff : null;
  const tricksLeft = v.hand.length;
  const need = s.trickCount[v.seat] > 0 ? 0 : tricksLeft <= 1 ? 40 : tricksLeft === 2 ? 15 : tricksLeft === 3 ? 6 : 2;
  const trumpsUnseen = ctx.unseenByEff.T;
  return legal.map(c => {
    const led = ledEff ?? INFO[c].eff;
    const winsNow = pos === 0 || beats(c, winCard, led);
    const pMe = winsNow ? holdProb(ctx, c, led) : 0;
    const V = curPts + INFO[c].points + 3 * ctx.later.length;
    let score = -pMe * V + pMe * need;
    if (!winsNow) score += INFO[c].points * 0.4;
    const ci = INFO[c];
    const frac = ci.trump
      ? trumpsUnseen.filter(x => INFO[x].power < ci.power).length / Math.max(1, trumpsUnseen.length)
      : ci.power / 6;
    if (tricksLeft > 1) score += (1 - pMe) * frac * 4 * v.p.trumpManagement;
    return score;
  });
}
