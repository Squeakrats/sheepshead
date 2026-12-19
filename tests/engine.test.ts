import { describe, expect, it } from 'vitest';
import { ALL_CARDS, INFO, TRUMP_ORDER, beats, makeRng, sumPoints, trickWinnerIndex } from '../src/engine/cards';
import { DEFAULT_RULES, HandState, Rules, applyAction, callOptions, fromDeal, legalPlays, newHand } from '../src/engine/game';
import { decide } from '../src/ai/decide';
import { presetById } from '../src/ai/profile';

describe('cards', () => {
  it('has 32 cards worth 120 points with 14 trump', () => {
    expect(ALL_CARDS.length).toBe(32);
    expect(sumPoints(ALL_CARDS)).toBe(120);
    expect(ALL_CARDS.filter(c => INFO[c].trump).length).toBe(14);
  });
  it('orders trump correctly', () => {
    for (let i = 0; i < TRUMP_ORDER.length - 1; i++) expect(beats(TRUMP_ORDER[i], TRUMP_ORDER[i + 1], 'T')).toBe(true);
    expect(beats('7D', 'AC', 'C')).toBe(true);
    expect(beats('AH', 'KC', 'C')).toBe(false);
    expect(beats('10C', 'KC', 'C')).toBe(true);
    expect(trickWinnerIndex(['KC', 'AC', '7D', 'QC', 'JD'])).toBe(3);
  });
});

function playOut(s: HandState, rng: () => number, preset = 'casual') {
  const prof = presetById(preset).profile;
  let guard = 100;
  while (s.phase !== 'done' && guard--) applyAction(s, decide(s, s.turn, prof, rng).action);
  return s;
}

describe('hand engine', () => {
  it('enforces called-ace rules', () => {
    // seat1 deals; seat2 picks.
    const hands = [
      ['AH', '7H', 'QC', 'QS', '7C', '8C'],
      ['KS', '9S', '8S', '7S', 'KC', '9C'],
      ['QH', 'QD', 'JC', 'JS', '8H', 'AC'],
      ['JH', 'JD', 'AD', '10D', 'KD', '9D'],
      ['8D', '7D', 'AS', '10S', '10C', '10H'],
    ];
    const s = fromDeal(1, 1, { ...DEFAULT_RULES, partnerMode: 'calledAce', allowAlone: true }, 1, hands, ['KH', '9H']);
    applyAction(s, { type: 'pick' });
    expect(s.picker).toBe(2);
    applyAction(s, { type: 'bury', cards: ['AC', 'KH'] });
    // AC buried -> can't call clubs; spades: no spades in hand; hearts: has 8H,9H -> AH callable
    expect(callOptions(s)).toEqual(['AH', null]);
    applyAction(s, { type: 'call', card: 'AH' });
    expect(s.partner).toBe(0);
    // seat 0 is partner: cannot lead 7H (only the ace), can lead other cards
    s.turn = 0; s.leader = 0;
    expect(legalPlays(s, 0)).not.toContain('7H');
    expect(legalPlays(s, 0)).toContain('AH');
  });

  it('enforces jack-of-diamonds partner rules', () => {
    const jd: Rules = { ...DEFAULT_RULES, partnerMode: 'jackOfDiamonds' };
    const hands = [
      ['AH', '7H', 'QC', 'QS', '7C', '8C'],
      ['KS', '9S', '8S', '7S', 'KC', '9C'],
      ['QH', 'QD', 'JC', 'JS', '8H', 'AC'],
      ['JH', 'JD', 'AD', '10D', 'KD', '9D'],
      ['8D', '7D', 'AS', '10S', '10C', '10H'],
    ];
    // Picker (seat 2) lacks the J♦: J♦ is the partner. By default they can't go alone.
    expect(DEFAULT_RULES.partnerMode).toBe('jackOfDiamonds');
    expect(DEFAULT_RULES.allowAlone).toBe(false);
    let s = fromDeal(1, 1, jd, 1, hands, ['KH', '9H']);
    applyAction(s, { type: 'pick' });
    applyAction(s, { type: 'bury', cards: ['KH', '9H'] });
    expect(callOptions(s)).toEqual(['JD']);
    expect(callOptions({ ...s, rules: { ...jd, allowAlone: true } })).toEqual(['JD', null]);
    applyAction(s, { type: 'call', card: 'JD' });
    expect(s.partner).toBe(3);

    // Picker holds the J♦ when picking: plays alone, no other jack can be called.
    s = fromDeal(2, 2, jd, 1, hands, ['KH', '9H']);
    applyAction(s, { type: 'pick' });
    expect(s.picker).toBe(3);
    applyAction(s, { type: 'bury', cards: ['KH', '9H'] });
    expect(callOptions(s)).toEqual([null]);

    // Picker picks the J♦ up from the blind: plays alone, even if they bury it.
    const h2 = hands.map(h => h.slice());
    h2[3] = ['JH', 'KH', 'AD', '10D', 'KD', '9D'];
    s = fromDeal(2, 2, jd, 1, h2, ['JD', '9H']);
    applyAction(s, { type: 'pick' });
    applyAction(s, { type: 'bury', cards: ['JD', '9H'] });
    expect(callOptions(s)).toEqual([null]);
    applyAction(s, { type: 'call', card: null });
    expect(s.alone).toBe(true);
  });

  it('plays thousands of random-AI hands without errors and scores are zero-sum', () => {
    const rng = makeRng(42);
    const variants: Rules[] = [
      DEFAULT_RULES,
      { ...DEFAULT_RULES, partnerMode: 'jackOfDiamonds', noPick: 'doubler' },
      { ...DEFAULT_RULES, partnerMode: 'alone', noPick: 'forcedPick', doubleOnBump: false },
    ];
    for (const rules of variants) {
      for (let i = 0; i < 300; i++) {
        const s = playOut(newHand(i, i % 5, rules, 1, rng), rng, i % 2 ? 'beginner' : 'casual');
        expect(s.phase).toBe('done');
        const r = s.result!;
        expect(r.deltas.reduce((a, b) => a + b, 0)).toBe(0);
        if (r.kind === 'normal') expect(r.pickerTeamPoints + r.defenderPoints).toBe(120);
        if (r.kind === 'leasters') expect(r.finalPoints.reduce((a, b) => a + b, 0)).toBe(120);
      }
    }
  });

  it('search-based AI runs', () => {
    const rng = makeRng(7);
    for (let i = 0; i < 10; i++) {
      const s = playOut(newHand(i, 0, DEFAULT_RULES, 1, rng), rng, 'expert');
      expect(s.phase).toBe('done');
    }
  }, 60000);
});
