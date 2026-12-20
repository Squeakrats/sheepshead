// Sheepshead hand engine: a plain-data state machine (serializable, cheap to clone for AI search).

import {
  ALL_CARDS, CardId, EffSuit, FAIL_SUITS, INFO, shuffle, sumPoints, trickWinnerIndex,
} from './cards';

export const NUM_PLAYERS = 5;
export const HAND_SIZE = 6;

export type PartnerMode = 'calledAce' | 'jackOfDiamonds' | 'alone';
export type NoPickMode = 'leasters' | 'forcedPick' | 'doubler';

export interface Rules {
  partnerMode: PartnerMode;
  noPick: NoPickMode;
  /** Picker holding all callable aces may call a ten instead. */
  callTen: boolean;
  /** Picker may choose to play alone. */
  allowAlone: boolean;
  schneider: boolean;
  schwarz: boolean;
  /** A losing picker team pays double. */
  doubleOnBump: boolean;
  /** Before the first lead a defender may crack (double the stakes), and the picker may recrack (double again). */
  crack: boolean;
}

export const DEFAULT_RULES: Rules = {
  partnerMode: 'jackOfDiamonds',
  noPick: 'leasters',
  callTen: true,
  allowAlone: false,
  schneider: true,
  schwarz: true,
  doubleOnBump: true,
  crack: true,
};

export type Phase = 'pick' | 'bury' | 'call' | 'crack' | 'recrack' | 'play' | 'done';

export interface Play { seat: number; card: CardId }
export interface Trick { leader: number; plays: Play[]; winner: number; points: number }

export interface HandResult {
  kind: 'normal' | 'leasters' | 'doubler';
  picker: number;
  partner: number;
  alone: boolean;
  pickerTeamPoints: number;
  defenderPoints: number;
  pickerTeamTricks: number;
  won: boolean;
  schneider: boolean;
  schwarz: boolean;
  value: number;
  deltas: number[];
  leastersWinner: number;
  finalPoints: number[];
  note: string;
}

export interface HandState {
  id: number;
  rules: Rules;
  dealer: number;
  multiplier: number;
  hands: CardId[][];
  blind: CardId[];
  phase: Phase;
  turn: number;
  picker: number;
  buried: CardId[];
  called: CardId | null;
  alone: boolean;
  /** Alone because the picker has (or buried) the J♦, and it hasn't been played yet. Hidden from the others! */
  secretAlone: boolean;
  /** True partner seat (hidden information!), -1 if none. */
  partner: number;
  partnerRevealed: boolean;
  /** Defender who cracked, -1 if nobody did. */
  cracker: number;
  recracked: boolean;
  leasters: boolean;
  passes: number;
  tricks: Trick[];
  trick: Play[];
  leader: number;
  calledSuitLed: boolean;
  taken: number[];
  trickCount: number[];
  result: HandResult | null;
}

export type Action =
  | { type: 'pick' }
  | { type: 'pass' }
  | { type: 'bury'; cards: [CardId, CardId] }
  | { type: 'call'; card: CardId | null }
  /** Answer to "crack?" (defenders) or "recrack?" (picker). */
  | { type: 'crack'; yes: boolean }
  | { type: 'play'; card: CardId };

export const nextSeat = (s: number) => (s + 1) % NUM_PLAYERS;

export function newHand(
  id: number, dealer: number, rules: Rules, multiplier = 1, rng: () => number = Math.random,
): HandState {
  const deck = shuffle([...ALL_CARDS], rng);
  const hands: CardId[][] = [];
  for (let p = 0; p < NUM_PLAYERS; p++) hands.push(deck.slice(p * HAND_SIZE, (p + 1) * HAND_SIZE));
  const blind = deck.slice(30, 32);
  return fromDeal(id, dealer, rules, multiplier, hands, blind);
}

export function fromDeal(
  id: number, dealer: number, rules: Rules, multiplier: number, hands: CardId[][], blind: CardId[],
): HandState {
  return {
    id, rules, dealer, multiplier, hands, blind,
    phase: 'pick',
    turn: nextSeat(dealer),
    picker: -1, buried: [], called: null, alone: false, secretAlone: false, partner: -1, partnerRevealed: false,
    cracker: -1, recracked: false, leasters: false, passes: 0,
    tricks: [], trick: [], leader: nextSeat(dealer), calledSuitLed: false,
    taken: [0, 0, 0, 0, 0], trickCount: [0, 0, 0, 0, 0], result: null,
  };
}

export function cloneState(s: HandState): HandState {
  return {
    ...s,
    hands: s.hands.map(h => h.slice()),
    blind: s.blind.slice(),
    buried: s.buried.slice(),
    tricks: s.tricks, // completed tricks are never mutated
    trick: s.trick.slice(),
    taken: s.taken.slice(),
    trickCount: s.trickCount.slice(),
  };
}

export const calledSuit = (s: HandState): EffSuit | null =>
  s.called && s.rules.partnerMode === 'calledAce' ? INFO[s.called].eff : null;

/** Are called-card play restrictions currently in force? */
function calledRestrictionsActive(s: HandState): boolean {
  return s.rules.partnerMode === 'calledAce' && !!s.called && !s.alone && !s.calledSuitLed;
}

// ---------------------------------------------------------------- legal actions

export function legalPlays(s: HandState, seat: number): CardId[] {
  const hand = s.hands[seat];
  if (hand.length <= 1) return hand.slice();
  const restrict = calledRestrictionsActive(s);
  const cs = restrict ? calledSuit(s) : null;
  const called = s.called;

  if (s.trick.length === 0) {
    if (restrict && called && hand.includes(called)) {
      // Partner may only lead the called suit with the called card itself, unless "running" (4+ of suit).
      const suitCount = hand.filter(c => INFO[c].eff === cs).length;
      if (suitCount < 4) {
        const res = hand.filter(c => c === called || INFO[c].eff !== cs);
        if (res.length) return res;
      }
    }
    return hand.slice();
  }

  const led = INFO[s.trick[0].card].eff;
  const follow = hand.filter(c => INFO[c].eff === led);
  if (follow.length) {
    if (restrict && called && led === cs && hand.includes(called)) return [called];
    return follow;
  }
  let res = hand.slice();
  if (restrict && called) {
    // Partner may not fail off the called card.
    if (hand.includes(called)) res = res.filter(c => c !== called);
    // Picker may not fail off their last card of the called suit (the hold card).
    if (seat === s.picker) {
      const hold = hand.filter(c => INFO[c].eff === cs);
      if (hold.length === 1) res = res.filter(c => c !== hold[0]);
    }
  }
  return res.length ? res : hand.slice();
}

/** Call options for the picker after burying. `null` = go alone. */
export function callOptions(s: HandState): (CardId | null)[] {
  const r = s.rules;
  const hand = s.hands[s.picker];
  const owned = new Set([...hand, ...s.buried]);
  if (r.partnerMode === 'alone') return [null];
  if (r.partnerMode === 'jackOfDiamonds') {
    if (owned.has('JD')) return [null];
    return r.allowAlone ? ['JD', null] : ['JD'];
  }
  const opts: (CardId | null)[] = [];
  for (const suit of FAIL_SUITS) {
    const ace = 'A' + suit;
    if (!owned.has(ace) && hand.some(c => INFO[c].eff === suit)) opts.push(ace);
  }
  if (!opts.length && r.callTen) {
    for (const suit of FAIL_SUITS) {
      const ten = '10' + suit;
      if (!owned.has(ten) && hand.some(c => INFO[c].eff === suit)) opts.push(ten);
    }
  }
  if (r.allowAlone || !opts.length) opts.push(null);
  return opts;
}

export function canPass(s: HandState): boolean {
  return !(s.rules.noPick === 'forcedPick' && s.turn === s.dealer);
}

/** Only the picker's opponents may crack. (The secret partner is still asked, so the order gives nothing away.) */
export const canCrack = (s: HandState, seat: number) => s.phase === 'crack' && !isPickerTeam(s, seat);

/** What the hand is worth: carried-over doublers times any crack and recrack. */
export const stakes = (s: HandState) => s.multiplier * (s.cracker < 0 ? 1 : s.recracked ? 4 : 2);

export function legalActions(s: HandState): Action[] {
  switch (s.phase) {
    case 'pick': return canPass(s) ? [{ type: 'pick' }, { type: 'pass' }] : [{ type: 'pick' }];
    case 'bury': {
      const h = s.hands[s.picker];
      const out: Action[] = [];
      for (let i = 0; i < h.length; i++)
        for (let j = i + 1; j < h.length; j++) out.push({ type: 'bury', cards: [h[i], h[j]] });
      return out;
    }
    case 'call': return callOptions(s).map(card => ({ type: 'call', card }));
    case 'crack': return canCrack(s, s.turn) ? [{ type: 'crack', yes: true }, { type: 'crack', yes: false }] : [{ type: 'crack', yes: false }];
    case 'recrack': return [{ type: 'crack', yes: true }, { type: 'crack', yes: false }];
    case 'play': return legalPlays(s, s.turn).map(card => ({ type: 'play', card }));
    default: return [];
  }
}

// ---------------------------------------------------------------- transitions

/** The picker is done: offer the crack going around from their left, or go straight to play. */
function finishBidding(s: HandState) {
  if (!s.rules.crack) { startPlay(s); return; }
  s.phase = 'crack';
  s.turn = nextSeat(s.picker);
}

function startPlay(s: HandState) {
  s.phase = 'play';
  s.leader = nextSeat(s.dealer);
  s.turn = s.leader;
}

/** Apply an action in place. Throws on illegal actions. */
export function applyAction(s: HandState, a: Action): void {
  switch (a.type) {
    case 'pick': {
      if (s.phase !== 'pick') throw new Error('not pick phase');
      s.picker = s.turn;
      s.hands[s.turn] = s.hands[s.turn].concat(s.blind);
      s.phase = 'bury';
      return;
    }
    case 'pass': {
      if (s.phase !== 'pick' || !canPass(s)) throw new Error('cannot pass');
      s.passes++;
      if (s.passes >= NUM_PLAYERS) {
        if (s.rules.noPick === 'doubler') {
          s.phase = 'done';
          s.result = doublerResult(s);
        } else {
          s.leasters = true;
          startPlay(s);
        }
        return;
      }
      s.turn = nextSeat(s.turn);
      return;
    }
    case 'bury': {
      if (s.phase !== 'bury') throw new Error('not bury phase');
      const h = s.hands[s.picker];
      const [a1, a2] = a.cards;
      if (a1 === a2 || !h.includes(a1) || !h.includes(a2)) throw new Error('bad bury');
      s.hands[s.picker] = h.filter(c => c !== a1 && c !== a2);
      s.buried = [a1, a2];
      if (s.rules.partnerMode === 'alone') {
        s.alone = true;
        finishBidding(s);
      } else {
        s.phase = 'call';
      }
      return;
    }
    case 'call': {
      if (s.phase !== 'call') throw new Error('not call phase');
      const opts = callOptions(s);
      if (!opts.includes(a.card)) throw new Error('bad call');
      s.called = a.card;
      if (a.card === null) {
        s.alone = true;
        s.secretAlone = s.rules.partnerMode === 'jackOfDiamonds' && opts.length === 1;
      } else {
        s.partner = s.hands.findIndex(h => h.includes(a.card!));
        if (s.partner < 0) s.alone = true; // defensive; should not happen
      }
      finishBidding(s);
      return;
    }
    case 'crack': {
      if (s.phase === 'recrack') {
        s.recracked = a.yes;
        startPlay(s);
        return;
      }
      if (s.phase !== 'crack') throw new Error('not crack phase');
      if (a.yes) {
        if (!canCrack(s, s.turn)) throw new Error('only defenders may crack');
        s.cracker = s.turn;
        s.phase = 'recrack';
        s.turn = s.picker;
        return;
      }
      s.turn = nextSeat(s.turn);
      if (s.turn === s.picker) startPlay(s);
      return;
    }
    case 'play': {
      if (s.phase !== 'play') throw new Error('not play phase');
      const seat = s.turn;
      if (!legalPlays(s, seat).includes(a.card)) throw new Error(`illegal play ${a.card} by ${seat}`);
      s.hands[seat] = s.hands[seat].filter(c => c !== a.card);
      s.trick.push({ seat, card: a.card });
      if (a.card === s.called && !s.alone) s.partnerRevealed = true;
      if (a.card === 'JD') s.secretAlone = false; // the picker just showed it
      if (s.trick.length < NUM_PLAYERS) {
        s.turn = nextSeat(seat);
        return;
      }
      const cards = s.trick.map(p => p.card);
      const winner = s.trick[trickWinnerIndex(cards)].seat;
      const pts = sumPoints(cards);
      const cs = calledSuit(s);
      if (cs && INFO[cards[0]].eff === cs) s.calledSuitLed = true;
      s.tricks = s.tricks.concat([{ leader: s.leader, plays: s.trick, winner, points: pts }]);
      s.taken[winner] += pts;
      s.trickCount[winner]++;
      s.trick = [];
      s.leader = winner;
      s.turn = winner;
      if (s.hands.every(h => h.length === 0)) {
        s.phase = 'done';
        s.result = s.leasters ? leastersResult(s) : normalResult(s);
      }
      return;
    }
  }
}

// ---------------------------------------------------------------- scoring

function emptyResult(s: HandState): HandResult {
  return {
    kind: 'normal', picker: s.picker, partner: s.partner, alone: s.alone,
    pickerTeamPoints: 0, defenderPoints: 0, pickerTeamTricks: 0, won: false, schneider: false,
    schwarz: false, value: 0, deltas: [0, 0, 0, 0, 0], leastersWinner: -1,
    finalPoints: s.taken.slice(), note: '',
  };
}

function doublerResult(s: HandState): HandResult {
  return { ...emptyResult(s), kind: 'doubler', note: 'Everyone passed — the next hand is doubled.' };
}

/** Does the whole table know the picker is alone? */
export const aloneIsPublic = (s: HandState) => s.alone && (!s.secretAlone || s.phase === 'done');

export function isPickerTeam(s: HandState, seat: number): boolean {
  return seat === s.picker || (seat === s.partner && !s.alone);
}

function normalResult(s: HandState): HandResult {
  const r = emptyResult(s);
  const team = (seat: number) => isPickerTeam(s, seat);
  let pts = sumPoints(s.buried), tricks = 0;
  for (let p = 0; p < NUM_PLAYERS; p++) if (team(p)) { pts += s.taken[p]; tricks += s.trickCount[p]; }
  r.finalPoints[s.picker] += sumPoints(s.buried);
  r.pickerTeamPoints = pts;
  r.defenderPoints = 120 - pts;
  r.pickerTeamTricks = tricks;
  r.won = pts >= 61;
  const loserPts = r.won ? 120 - pts : pts;
  const loserTricks = r.won ? 6 - tricks : tricks;
  r.schwarz = s.rules.schwarz && loserTricks === 0;
  r.schneider = s.rules.schneider && loserPts <= 30;
  let v = r.schwarz ? 3 : r.schneider ? 2 : 1;
  v *= stakes(s);
  if (!r.won && s.rules.doubleOnBump) v *= 2;
  r.value = v;
  const sign = r.won ? 1 : -1;
  for (let p = 0; p < NUM_PLAYERS; p++) {
    if (p === s.picker) r.deltas[p] = sign * v * (s.alone ? 4 : 2);
    else if (team(p)) r.deltas[p] = sign * v;
    else r.deltas[p] = -sign * v;
  }
  const who = s.alone ? 'Picker (alone)' : 'Picker & partner';
  const how = r.schwarz ? ' — schwarz!' : r.schneider ? ' — schneider!' : '';
  r.note = `${who} ${r.won ? 'won' : 'lost'} with ${pts} points${how}${s.cracker < 0 ? '' : s.recracked ? ' (recracked ×4)' : ' (cracked ×2)'}`;
  return r;
}

function leastersResult(s: HandState): HandResult {
  const r = emptyResult(s);
  r.kind = 'leasters';
  const fp = s.taken.slice();
  const last = s.tricks[s.tricks.length - 1].winner;
  fp[last] += sumPoints(s.blind);
  r.finalPoints = fp;
  const eligible = [0, 1, 2, 3, 4].filter(p => s.trickCount[p] > 0);
  const min = Math.min(...eligible.map(p => fp[p]));
  const winners = eligible.filter(p => fp[p] === min);
  if (winners.length === 1) {
    const w = winners[0];
    r.leastersWinner = w;
    r.value = s.multiplier;
    for (let p = 0; p < NUM_PLAYERS; p++) r.deltas[p] = p === w ? 4 * s.multiplier : -s.multiplier;
    r.note = `Leasters won with ${min} points`;
  } else {
    r.note = `Leasters tie at ${min} points — no score`;
  }
  return r;
}

/** Score units for `seat` from a finished hand (used as the AI's objective). */
export const scoreFor = (s: HandState, seat: number) => (s.result ? s.result.deltas[seat] : 0);
