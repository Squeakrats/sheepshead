// Fast, perfect-information play policy used to finish simulated deals during lookahead search.

import { CardId, EffSuit, FAIL_SUITS, INFO, beats, sumPoints, trickWinnerIndex } from '../engine/cards';
import {
  Action, HandState, NUM_PLAYERS, applyAction, callOptions, calledSuit, isPickerTeam, legalPlays,
} from '../engine/game';
import { handStrength } from './heuristic';

const sameTeam = (s: HandState, a: number, b: number) =>
  a === b || (!s.leasters && s.picker >= 0 && isPickerTeam(s, a) === isPickerTeam(s, b));

/** Cards seat q could legally play to the current trick (approximation of follow rules). */
function playable(s: HandState, q: number, led: EffSuit | null): CardId[] {
  const h = s.hands[q];
  if (!led) return h;
  const f = h.filter(c => INFO[c].eff === led);
  return f.length ? f : h;
}

function beatenByLater(s: HandState, seat: number, card: CardId, led: EffSuit, friendly: (q: number) => boolean): boolean {
  const n = NUM_PLAYERS - s.trick.length - 1;
  for (let k = 1; k <= n; k++) {
    const q = (seat + k) % NUM_PLAYERS;
    if (friendly(q)) continue;
    if (playable(s, q, led).some(c => beats(c, card, led))) return true;
  }
  return false;
}

const lowFirst = (a: CardId, b: CardId) =>
  (INFO[a].points + (INFO[a].trump ? 20 + INFO[a].power / 10 : INFO[a].power / 10)) -
  (INFO[b].points + (INFO[b].trump ? 20 + INFO[b].power / 10 : INFO[b].power / 10));

const schmearValue = (c: CardId) => INFO[c].points - (INFO[c].trump && (INFO[c].rank === 'Q' || INFO[c].rank === 'J') ? 8 : 0) - (INFO[c].trump ? 1 : 0);

export function rolloutPlay(s: HandState): CardId {
  const seat = s.turn;
  const legal = legalPlays(s, seat);
  if (legal.length === 1) return legal[0];
  const friendly = (q: number) => sameTeam(s, seat, q);

  if (s.trick.length === 0) return rolloutLead(s, seat, legal);

  const cards = s.trick.map(t => t.card);
  const led = INFO[cards[0]].eff;
  const wi = trickWinnerIndex(cards);
  const wCard = cards[wi];
  const wSeat = s.trick[wi].seat;

  if (s.leasters) {
    const under = legal.filter(c => !beats(c, wCard, led) || beatenByLater(s, seat, c, led, () => false));
    const needTrick = s.trickCount[seat] === 0 && s.hands[seat].length <= 2;
    if (needTrick) {
      const win = legal.filter(c => beats(c, wCard, led) && !beatenByLater(s, seat, c, led, () => false));
      if (win.length) return win.sort(lowFirst)[0];
    }
    if (under.length) return under.sort((a, b) => -lowFirst(a, b))[0]; // dump the biggest card that loses
    return legal.sort((a, b) => -lowFirst(a, b))[0];
  }

  if (friendly(wSeat) && !beatenByLater(s, seat, wCard, led, friendly)) {
    return legal.slice().sort((a, b) => schmearValue(b) - schmearValue(a))[0];
  }
  const winners = legal.filter(c => beats(c, wCard, led));
  const safe = winners.filter(c => !beatenByLater(s, seat, c, led, friendly));
  if (safe.length) return safe.sort(lowFirst)[0];
  if (friendly(wSeat)) return legal.slice().sort(lowFirst)[0];
  const pts = sumPoints(cards);
  if (winners.length && pts >= 10) {
    // contest with the strongest card when the trick is valuable
    return winners.slice().sort((a, b) => INFO[b].power + (INFO[b].trump ? 100 : 0) - INFO[a].power - (INFO[a].trump ? 100 : 0))[0];
  }
  return legal.slice().sort(lowFirst)[0];
}

function rolloutLead(s: HandState, seat: number, legal: CardId[]): CardId {
  if (s.leasters) return legal.slice().sort(lowFirst)[0];
  const myTeam = isPickerTeam(s, seat);
  const trumps = legal.filter(c => INFO[c].trump).sort((a, b) => INFO[b].power - INFO[a].power);
  const opp = [0, 1, 2, 3, 4].filter(q => q !== seat && isPickerTeam(s, q) !== myTeam);
  if (myTeam) {
    if (trumps.length) {
      const oppTop = Math.max(0, ...opp.flatMap(q => s.hands[q].filter(c => INFO[c].trump).map(c => INFO[c].power)));
      if (oppTop === 0) {
        // opponents out of trump: cash fail aces first
        const ace = legal.find(c => !INFO[c].trump && INFO[c].rank === 'A');
        if (ace) return ace;
      }
      return INFO[trumps[0]].power > oppTop ? trumps[0] : trumps[trumps.length - 1];
    }
  } else {
    const cs = calledSuit(s);
    if (cs && !s.calledSuitLed && !s.alone) {
      const c = legal.filter(x => INFO[x].eff === cs).sort(lowFirst)[0];
      if (c) return c;
    }
  }
  const fails = legal.filter(c => !INFO[c].trump);
  if (fails.length) {
    const ace = fails.find(c => INFO[c].rank === 'A' && opp.every(q => s.hands[q].some(x => INFO[x].eff === INFO[c].eff) || !s.hands[q].some(x => INFO[x].trump)));
    if (ace) return ace;
    return fails.sort(lowFirst)[0];
  }
  return trumps[trumps.length - 1] ?? legal[0];
}

export function rolloutBury(s: HandState): Action {
  const h = s.hands[s.picker];
  let best: [CardId, CardId] = [h[0], h[1]], bestScore = -Infinity;
  for (let i = 0; i < h.length; i++)
    for (let j = i + 1; j < h.length; j++) {
      const after = h.filter((_, k) => k !== i && k !== j);
      // keep at least one fail card so an ace can be called
      const hasFail = FAIL_SUITS.some(su => after.some(c => INFO[c].eff === su));
      const sc = handStrength(after) + (INFO[h[i]].points + INFO[h[j]].points) * 0.055 + (hasFail ? 0.2 : 0);
      if (sc > bestScore) { bestScore = sc; best = [h[i], h[j]]; }
    }
  return { type: 'bury', cards: best };
}

export function rolloutCall(s: HandState): Action {
  const opts = callOptions(s);
  const hand = s.hands[s.picker];
  const st = handStrength(hand);
  if (opts.includes(null) && (opts.length === 1 || st >= 12.5)) return { type: 'call', card: null };
  const cands = opts.filter((o): o is CardId => o !== null);
  cands.sort((a, b) => hand.filter(c => INFO[c].eff === INFO[a].eff).length - hand.filter(c => INFO[c].eff === INFO[b].eff).length);
  return { type: 'call', card: cands[0] };
}

/** Play the hand out to the end with the fast policy (mutates s). */
export function rollout(s: HandState): void {
  let guard = 200;
  while (s.phase !== 'done' && guard-- > 0) {
    switch (s.phase) {
      case 'pick':
        applyAction(s, handStrength(s.hands[s.turn]) >= 6.2 || (s.rules.noPick === 'forcedPick' && s.turn === s.dealer)
          ? { type: 'pick' } : { type: 'pass' });
        break;
      case 'bury': applyAction(s, rolloutBury(s)); break;
      case 'call': applyAction(s, rolloutCall(s)); break;
      case 'crack': case 'recrack': applyAction(s, { type: 'crack', yes: false }); break;
      case 'play': applyAction(s, { type: 'play', card: rolloutPlay(s) }); break;
    }
  }
}
