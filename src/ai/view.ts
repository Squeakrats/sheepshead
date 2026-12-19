// What a given AI seat knows about the hand, filtered through its memory and inference skill.

import { ALL_CARDS, CardId, EffSuit, INFO, hash01, trickWinnerIndex } from '../engine/cards';
import { HandState, NUM_PLAYERS, Play, calledSuit, isPickerTeam } from '../engine/game';
import { AIProfile } from './profile';

export type Role = 'picker' | 'partner' | 'defender' | 'leasters';
const EFFS: EffSuit[] = ['T', 'C', 'S', 'H'];

export interface View {
  s: HandState;
  seat: number;
  p: AIProfile;
  hand: CardId[];
  role: Role;
  /** Cards this seat believes are still unaccounted for (in other hands / buried / blind). */
  unseen: CardId[];
  unseenSet: Set<CardId>;
  /** voids[seat][eff] — known to be out of that suit. */
  voids: Record<EffSuit, boolean>[];
  /** Probability each seat is on my side (1 for me). */
  friend: number[];
  /** Partner seat as known to me, -1 if unknown/none. */
  knownPartner: number;
  /** Probability each seat is the hidden partner (picker side, for called-ace / JD). */
  partnerProb: number[];
}

/** Partner holding card (called ace/ten or JD) when partner is not yet public. */
export function partnerCard(s: HandState): CardId | null {
  if (s.alone || s.picker < 0 || s.leasters) return null;
  if (s.rules.partnerMode === 'calledAce') return s.called;
  if (s.rules.partnerMode === 'jackOfDiamonds') return s.called; // 'JD'
  return null;
}

export function buildView(s: HandState, seat: number, p: AIProfile): View {
  const hand = s.hands[seat];
  const omni = p.omniscient;

  // ---- memory of played cards
  const lastTrickIdx = s.tricks.length - 1;
  const remembered = new Set<CardId>();
  s.tricks.forEach((t, i) => {
    for (const pl of t.plays) {
      if (omni || i === lastTrickIdx || pl.seat === seat || hash01(seat, s.id, pl.card, 'mem') < p.memory)
        remembered.add(pl.card);
    }
  });
  for (const pl of s.trick) remembered.add(pl.card);
  const knownBuried = seat === s.picker ? s.buried : [];
  const handSet = new Set(hand);
  const unseen = ALL_CARDS.filter(c => !handSet.has(c) && !remembered.has(c) && !knownBuried.includes(c));

  // ---- voids
  const voids: Record<EffSuit, boolean>[] = [];
  for (let i = 0; i < NUM_PLAYERS; i++) voids.push({ T: false, C: false, S: false, H: false });
  if (omni) {
    for (let i = 0; i < NUM_PLAYERS; i++)
      for (const e of EFFS) voids[i][e] = !s.hands[i].some(c => INFO[c].eff === e);
  } else {
    const notice = 0.25 + 0.75 * p.inference;
    const scan = (plays: Play[], ti: number) => {
      if (!plays.length) return;
      const led = INFO[plays[0].card].eff;
      for (let k = 1; k < plays.length; k++) {
        const pl = plays[k];
        if (INFO[pl.card].eff !== led && (ti === lastTrickIdx + 1 || hash01(seat, s.id, ti, pl.seat, 'void') < notice))
          voids[pl.seat][led] = true;
      }
    };
    s.tricks.forEach((t, i) => scan(t.plays, i));
    scan(s.trick, lastTrickIdx + 1);
  }

  // ---- role & partner knowledge
  let role: Role;
  if (s.leasters) role = 'leasters';
  else if (seat === s.picker) role = 'picker';
  else if (!s.alone && s.partner >= 0 && (
    (partnerCard(s) !== null && hand.includes(partnerCard(s)!)) ||
    (s.partnerRevealed && s.partner === seat) ||
    (omni && s.partner === seat)))
    role = 'partner';
  else role = 'defender';

  let knownPartner = -1;
  if (!s.alone && s.picker >= 0) {
    if (s.partnerRevealed || role === 'partner' || omni) knownPartner = s.partner;
  }

  const partnerProb = [0, 0, 0, 0, 0];
  const friend = [0, 0, 0, 0, 0];
  friend[seat] = 1;

  if (role === 'leasters' || s.picker < 0) {
    // everyone for themselves (or bidding phase)
  } else if (s.alone) {
    for (let i = 0; i < NUM_PLAYERS; i++)
      if (i !== seat) friend[i] = role === 'picker' ? 0 : i === s.picker ? 0 : 1;
  } else if (knownPartner >= 0) {
    partnerProb[knownPartner] = 1;
    const myTeam = isPickerTeam(s, seat);
    for (let i = 0; i < NUM_PLAYERS; i++) if (i !== seat) friend[i] = isPickerTeam(s, i) === myTeam ? 1 : 0;
  } else {
    const probs = inferPartner(s, seat, voids, p.inference);
    for (let i = 0; i < NUM_PLAYERS; i++) {
      partnerProb[i] = probs[i];
      if (i === seat) continue;
      if (role === 'picker') friend[i] = probs[i];
      else friend[i] = i === s.picker ? 0 : 1 - probs[i];
    }
  }

  return { s, seat, p, hand, role, unseen, unseenSet: new Set(unseen), voids, friend, knownPartner, partnerProb };
}

/** Bayesian-ish read of who the hidden partner is, from play signals. */
function inferPartner(s: HandState, me: number, voids: Record<EffSuit, boolean>[], inf: number): number[] {
  const w = [0, 0, 0, 0, 0];
  const pc = partnerCard(s);
  const suit: EffSuit | null = pc ? INFO[pc].eff : null;
  for (let i = 0; i < NUM_PLAYERS; i++) {
    if (i === me || i === s.picker || i === s.cracker) continue; // only defenders crack
    w[i] = 1;
    // Out of the called suit before it was led => can't hold the called card.
    if (suit && voids[i][suit] && (s.rules.partnerMode !== 'calledAce' || !s.calledSuitLed)) w[i] = 0;
  }
  if (inf > 0) {
    const all = s.tricks.map(t => t.plays).concat(s.trick.length ? [s.trick] : []);
    for (const plays of all) {
      for (let k = 0; k < plays.length; k++) {
        const pl = plays[k];
        if (w[pl.seat] === 0) continue;
        if (k === 0) {
          if (INFO[pl.card].trump && pl.seat !== s.picker) w[pl.seat] *= 1 + 1.2 * inf; // trump lead → partner-ish
          if (calledSuit(s) && INFO[pl.card].eff === calledSuit(s)) w[pl.seat] *= 1 - 0.5 * inf; // leading called suit → defender
          continue;
        }
        const before = plays.slice(0, k).map(x => x.card);
        const wi = trickWinnerIndex(before);
        const winSeat = plays[wi].seat;
        const nowWins = trickWinnerIndex([...before, pl.card]) === k;
        if (winSeat === s.picker) {
          if (nowWins) w[pl.seat] *= 1 - 0.65 * inf; // overtook the picker
          else if (INFO[pl.card].points >= 10) w[pl.seat] *= 1 + 2 * inf; // schmeared the picker
        } else if (!nowWins && INFO[pl.card].points >= 10) {
          w[pl.seat] *= 1 - 0.35 * inf; // schmeared a non-picker → defender-ish
        }
      }
    }
  }
  const tot = w.reduce((a, b) => a + b, 0);
  if (tot <= 0) {
    // Inconsistent read (e.g. forgotten info) → uniform among candidates
    const cands = [0, 1, 2, 3, 4].filter(i => i !== me && i !== s.picker && i !== s.cracker);
    return w.map((_, i) => (cands.includes(i) ? 1 / cands.length : 0));
  }
  return w.map(x => x / tot);
}
