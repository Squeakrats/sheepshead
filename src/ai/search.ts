// Monte-Carlo lookahead: sample hidden cards consistent with what the AI knows, play each option out.

import { ALL_CARDS, CardId, INFO, shuffle } from '../engine/cards';
import { Action, HandState, applyAction, cloneState, isPickerTeam } from '../engine/game';
import { rollout } from './rollout';
import { PICKER_JD_BURIED, PICKER_JD_HELD, View, partnerCard } from './view';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Deal the unknown cards into a full, consistent world. Returns null if constraints can't be met. */
export function sampleWorld(s: HandState, v: View, rng: () => number): HandState | null {
  if (v.p.omniscient) return cloneState(s);
  const me = v.seat;
  const played = new Set<CardId>();
  for (const t of s.tricks) for (const pl of t.plays) played.add(pl.card);
  for (const pl of s.trick) played.add(pl.card);
  const known = new Set<CardId>([...s.hands[me], ...played, ...(me === s.picker ? s.buried : [])]);
  const pool = shuffle(ALL_CARDS.filter(c => !known.has(c)), rng);

  const caps = s.hands.map((h, q) => (q === me ? 0 : h.length));
  const pileIsBlind = s.phase === 'pick' || s.leasters;
  const pileCap = pileIsBlind ? s.blind.length : me === s.picker ? 0 : s.buried.length;
  const total = caps.reduce((a, b) => a + b, 0) + pileCap;
  if (total !== pool.length) return null;

  const pc = partnerCard(s, me);
  const forcePc = !!pc && !played.has(pc) && !s.hands[me].includes(pc);
  const holdSuit = s.rules.partnerMode === 'calledAce' && s.called && !s.alone && !s.calledSuitLed && me !== s.picker
    ? INFO[s.called].eff : null;

  for (let attempt = 0; attempt < 40; attempt++) {
    const useVoids = attempt < 30;
    const allowed = (q: number, c: CardId) => !useVoids || !v.voids[q][INFO[c].eff];
    const cap = caps.slice();
    let pcap = pileCap;
    const hands: CardId[][] = [[], [], [], [], []];
    const pile: CardId[] = [];
    let rest = pool.slice();
    let ok = true;

    if (forcePc) {
      // Seats that could hold it, by weight. The J♦ may also be with the picker or in the bury (seat -1).
      const pickerMay = pc === 'JD' && me !== s.picker;
      const el = [0, 1, 2, 3, 4]
        .filter(q => q !== me && (q !== s.picker || pickerMay) && q !== s.cracker && cap[q] > 0 && allowed(q, pc!))
        .map(q => ({ q, w: q === s.picker ? PICKER_JD_HELD : 1 }));
      if (pickerMay && pcap > 0) el.push({ q: -1, w: PICKER_JD_BURIED });
      if (!el.length) continue;
      let r = rng() * el.reduce((a, e) => a + e.w, 0);
      const q = (el.find(e => (r -= e.w) < 0) ?? el[el.length - 1]).q;
      if (q < 0) { pile.push(pc!); pcap--; } else { hands[q].push(pc!); cap[q]--; }
      rest = rest.filter(c => c !== pc);
    }
    if (holdSuit && cap[s.picker] > 0) {
      const cand = rest.filter(c => INFO[c].eff === holdSuit && c !== pc);
      if (cand.length) {
        const c = cand[Math.floor(rng() * cand.length)];
        hands[s.picker].push(c); cap[s.picker]--;
        rest = rest.filter(x => x !== c);
      }
    }
    // Most-constrained cards first.
    const elig = (c: CardId) => {
      let n = pcap > 0 ? 1 : 0;
      for (let q = 0; q < 5; q++) if (cap[q] > 0 && allowed(q, c)) n++;
      return n;
    };
    rest.sort((a, b) => elig(a) - elig(b));
    for (const c of rest) {
      let totalW = pcap;
      const w = [0, 0, 0, 0, 0];
      for (let q = 0; q < 5; q++) if (cap[q] > 0 && allowed(q, c)) { w[q] = cap[q]; totalW += cap[q]; }
      if (totalW <= 0) { ok = false; break; }
      let r = rng() * totalW;
      let placed = false;
      for (let q = 0; q < 5; q++) {
        if (w[q] <= 0) continue;
        r -= w[q];
        if (r < 0) { hands[q].push(c); cap[q]--; placed = true; break; }
      }
      if (!placed) { pile.push(c); pcap--; }
    }
    if (!ok) continue;

    const world = cloneState(s);
    for (let q = 0; q < 5; q++) if (q !== me) world.hands[q] = hands[q];
    if (pileIsBlind) world.blind = pile;
    else if (me !== s.picker) world.buried = pile;
    if (forcePc) {
      const holder = world.hands.findIndex(h => h.includes(pc!));
      world.alone = world.secretAlone = holder < 0 || holder === s.picker;
      world.partner = world.alone ? -1 : holder;
      world.called = world.alone ? null : pc;
    }
    return world;
  }
  return null;
}

/** Final utility for `seat`: score units, with a small tiebreak on card points. */
export function utility(w: HandState, seat: number): number {
  const r = w.result;
  if (!r) return 0;
  let u = r.deltas[seat];
  if (r.kind === 'normal') {
    const team = isPickerTeam(w, seat) ? r.pickerTeamPoints : r.defenderPoints;
    u += (team - 60) * 0.004;
  } else if (r.kind === 'leasters') {
    u -= r.finalPoints[seat] * 0.004;
  }
  return u;
}

export interface McResult { mean: number[]; samples: number }

/** Evaluate each candidate action sequence over the same sampled worlds. */
export function mcEvaluate(
  s: HandState, v: View, seqs: Action[][], sims: number, timeMs: number, rng: () => number,
): McResult {
  const totals = seqs.map(() => 0);
  const start = now();
  const iters = v.p.omniscient ? 1 : sims;
  let n = 0;
  for (let i = 0; i < iters; i++) {
    const world = sampleWorld(s, v, rng);
    if (!world) continue;
    for (let j = 0; j < seqs.length; j++) {
      const w = cloneState(world);
      try {
        for (const a of seqs[j]) applyAction(w, a);
        rollout(w);
      } catch {
        // An action sequence that's illegal in this world (shouldn't happen) scores neutral.
      }
      totals[j] += utility(w, v.seat);
    }
    n++;
    if (now() - start > timeMs) break;
  }
  return { mean: totals.map(t => (n ? t / n : 0)), samples: n };
}
