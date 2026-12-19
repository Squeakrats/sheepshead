// AI entry point: picks an action for `seat`, shaped by its profile.

import { CardId } from '../engine/cards';
import { Action, HandState, callOptions, canCrack, canPass, legalPlays } from '../engine/game';
import { BuryOption, gauss, handStrength, heuristicPick, rankBuryCalls, rankCalls, scorePlays } from './heuristic';
import { AIProfile } from './profile';
import { mcEvaluate } from './search';
import { buildView } from './view';

export interface Decision {
  action: Action;
  /** For card play: each legal card with a 0..1 preference (for hints / debugging). */
  ratings?: { card: CardId; score: number }[];
  samples?: number;
}

function softmaxPick<T>(items: T[], scores: number[], temperature: number, rng: () => number): T {
  if (temperature <= 0.051) return items[scores.indexOf(Math.max(...scores))];
  const max = Math.max(...scores);
  const w = scores.map(sc => Math.exp((sc - max) / temperature));
  let r = rng() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) { r -= w[i]; if (r <= 0) return items[i]; }
  return items[items.length - 1];
}

const temperatureOf = (p: AIProfile) => 0.05 + Math.pow(1 - p.consistency, 1.5) * 9;
const useSearch = (p: AIProfile) => p.simulations > 0 || p.omniscient;

export function decide(s: HandState, seat: number, p: AIProfile, rng: () => number = Math.random): Decision {
  switch (s.phase) {
    case 'pick': return { action: decidePick(s, seat, p, rng) };
    case 'bury': return { action: decideBury(s, p, rng) };
    case 'call': return { action: decideCall(s, p, rng) };
    case 'crack': case 'recrack': return { action: decideCrack(s, seat, p, rng) };
    case 'play': return decidePlay(s, seat, p, rng);
    default: throw new Error('no decision in phase ' + s.phase);
  }
}

function decidePick(s: HandState, seat: number, p: AIProfile, rng: () => number): Action {
  if (!canPass(s)) return { type: 'pick' };
  if (p.simulateBidding && useSearch(p)) {
    const v = buildView(s, seat, p);
    const sims = Math.min(Math.max(p.simulations, 30), 250);
    const { mean } = mcEvaluate(s, v, [[{ type: 'pick' }]], sims, p.searchTimeMs * 0.8, rng);
    // Rollouts are pessimistic for the picker (defenders play double-dummy), so passing is valued below zero.
    const passValue = -0.7 * s.multiplier;
    const margin = -p.pickAggression * 0.6 * s.multiplier;
    const noise = (rng() - 0.5) * (1 - p.consistency) * 1.2;
    return { type: mean[0] + noise > passValue + margin ? 'pick' : 'pass' };
  }
  return { type: heuristicPick(s, seat, p, rng) ? 'pick' : 'pass' };
}

function distinctTop(opts: BuryOption[], n: number): BuryOption[] {
  const seen = new Set<string>();
  const out: BuryOption[] = [];
  for (const o of opts) {
    const k = [...o.bury].sort().join() + '|' + o.call;
    if (seen.has(k)) continue;
    seen.add(k); out.push(o);
    if (out.length >= n) break;
  }
  return out;
}

function decideBury(s: HandState, p: AIProfile, rng: () => number): Action {
  const ranked = rankBuryCalls(s, p, rng);
  let best = ranked[0];
  if (p.simulateBidding && useSearch(p)) {
    const top = distinctTop(ranked, 6 + Math.round(p.buryQuality * 4));
    const v = buildView(s, s.picker, p);
    const sims = Math.min(Math.max(p.simulations, 20), 200);
    const seqs: Action[][] = top.map(o => [{ type: 'bury', cards: o.bury }, ...(s.rules.partnerMode === 'alone' ? [] : [{ type: 'call', card: o.call } as Action])]);
    const { mean } = mcEvaluate(s, v, seqs, sims, p.searchTimeMs, rng);
    const adj = mean.map((m, i) => m + (top[i].call === null ? (p.aloneAggression - 0.5) * 0.4 : 0));
    best = top[adj.indexOf(Math.max(...adj))];
  }
  return { type: 'bury', cards: best.bury };
}

function decideCall(s: HandState, p: AIProfile, rng: () => number): Action {
  const opts = callOptions(s);
  if (opts.length === 1) return { type: 'call', card: opts[0] };
  if (p.simulateBidding && useSearch(p)) {
    const v = buildView(s, s.picker, p);
    const sims = Math.min(Math.max(p.simulations, 20), 200);
    const { mean } = mcEvaluate(s, v, opts.map(card => [{ type: 'call', card }]), sims, p.searchTimeMs, rng);
    const adj = mean.map((m, i) => m + (opts[i] === null ? (p.aloneAggression - 0.5) * 0.4 : 0));
    return { type: 'call', card: opts[adj.indexOf(Math.max(...adj))] };
  }
  return { type: 'call', card: rankCalls(s, p, rng)[0].call };
}

/**
 * Crack / recrack on hand strength: over ~800 simulated hands it predicted who comes out ahead
 * better than lookahead did. Cracking breaks even near 6, recracking (against a cracker) near 10.
 */
function decideCrack(s: HandState, seat: number, p: AIProfile, rng: () => number): Action {
  if (s.phase === 'crack' && !canCrack(s, seat)) return { type: 'crack', yes: false };
  const need = (s.phase === 'crack' ? 6.6 : 10) - p.pickAggression;
  const noise = gauss(rng) * (1 - p.buryQuality) * 1.1;
  return { type: 'crack', yes: handStrength(s.hands[seat]) + noise >= need };
}

function decidePlay(s: HandState, seat: number, p: AIProfile, rng: () => number): Decision {
  const legal = legalPlays(s, seat);
  if (legal.length === 1) return { action: { type: 'play', card: legal[0] }, ratings: [{ card: legal[0], score: 1 }] };
  const v = buildView(s, seat, p);
  const heur = scorePlays(v, legal);
  let scores = heur;
  let samples: number | undefined;
  if (useSearch(p)) {
    const res = mcEvaluate(s, v, legal.map(card => [{ type: 'play', card }]), p.simulations, p.searchTimeMs, rng);
    if (res.samples > 0) {
      samples = res.samples;
      // ~1 score unit ≈ 30 card points; heuristics only break near-ties.
      scores = res.mean.map((m, i) => m * 30 + heur[i] * 0.05);
    }
  }
  const max = Math.max(...scores), min = Math.min(...scores);
  const ratings = legal.map((card, i) => ({ card, score: max > min ? (scores[i] - min) / (max - min) : 1 }));
  let card: CardId;
  if (rng() < p.blunderRate) card = legal[Math.floor(rng() * legal.length)];
  else card = softmaxPick(legal, scores, temperatureOf(p), rng);
  return { action: { type: 'play', card }, ratings, samples };
}
