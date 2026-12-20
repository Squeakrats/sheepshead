import { describe, expect, it } from 'vitest';
import { ALL_CARDS, INFO, TRUMP_ORDER, beats, makeRng, sumPoints, trickWinnerIndex } from '../src/engine/cards';
import { DEFAULT_RULES, HandState, Rules, aloneIsPublic, applyAction, callOptions, canCrack, legalActions, fromDeal, legalPlays, newHand } from '../src/engine/game';
import { decide } from '../src/ai/decide';
import { presetById } from '../src/ai/profile';
import { sampleWorld } from '../src/ai/search';
import { buildView } from '../src/ai/view';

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

  // Seat 2 picks. They hold the J♦, buried it, or seat 3 has it. Seats 0, 1 and 4 can't tell which.
  const secretDeal = (where: 'picker' | 'buried' | 'partner', dealer: number) => {
    const s = fromDeal(7, dealer, { ...DEFAULT_RULES, partnerMode: 'jackOfDiamonds', crack: false }, 1, [
      ['AH', '7H', 'QC', 'QS', '7C', '8C'],
      ['KS', '9S', '8S', '7S', 'KC', '9C'],
      ['QH', 'QD', 'JC', 'JS', '8H', where === 'partner' ? 'JH' : 'JD'],
      [where === 'partner' ? 'JD' : 'JH', 'AC', 'AD', '10D', 'KD', '9D'],
      ['8D', '7D', 'AS', '10S', '10C', '10H'],
    ], ['KH', '9H']);
    while (s.turn !== 2) applyAction(s, { type: 'pass' });
    applyAction(s, { type: 'pick' });
    applyAction(s, { type: 'bury', cards: where === 'buried' ? ['JD', '9H'] : ['KH', '9H'] });
    applyAction(s, { type: 'call', card: callOptions(s)[0] });
    return s;
  };

  it('keeps the picker being alone with the J♦ secret until it shows', () => {
    const s = secretDeal('picker', 1);
    expect([s.alone, s.secretAlone, aloneIsPublic(s)]).toEqual([true, true, false]);
    applyAction(s, { type: 'play', card: 'JD' });
    expect(aloneIsPublic(s)).toBe(true);

    const b = secretDeal('buried', 1);
    while (b.phase !== 'done') {
      expect(aloneIsPublic(b)).toBe(false);
      applyAction(b, { type: 'play', card: legalPlays(b, b.turn)[0] });
    }
    expect(aloneIsPublic(b)).toBe(true);
    expect(b.result!.alone).toBe(true);
  });

  it('gives AI players no hint about who has the J♦', () => {
    for (const id of ['club', 'expert', 'master']) {
      const prof = { ...presetById(id).profile, searchTimeMs: 1e9, simulations: id === 'club' ? 0 : 40 };
      for (const seat of [0, 1, 4]) {
        const seen = (['picker', 'buried', 'partner'] as const).map(w => {
          const s = secretDeal(w, (seat + 4) % 5);
          expect(s.turn).toBe(seat);
          const v = buildView(s, seat, prof);
          return { friend: v.friend, prob: v.partnerProb, role: v.role, play: decide(s, seat, prof, makeRng(5)) };
        });
        expect(seen[1]).toEqual(seen[0]);
        expect(seen[2]).toEqual(seen[0]);
        expect(seen[0].prob[2]).toBeGreaterThan(0.2);
      }
    }
  });

  it('samples worlds with the J♦ in every possible place', () => {
    const s = secretDeal('partner', 4), rng = makeRng(3), n = { picker: 0, buried: 0, other: 0 };
    const v = buildView(s, 0, presetById('expert').profile);
    for (let i = 0; i < 2000; i++) {
      const w = sampleWorld(s, v, rng)!;
      const at = w.buried.includes('JD') ? 'buried' : w.hands[2].includes('JD') ? 'picker' : 'other';
      n[at]++;
      expect(w.alone).toBe(at !== 'other');
      if (at === 'other') expect(w.hands[w.partner]).toContain('JD');
    }
    expect(n.picker / 2000).toBeGreaterThan(0.2);
    expect(n.picker / 2000).toBeLessThan(0.4);
    expect(n.buried).toBeGreaterThan(0);
  });

  it('cracks and recracks', () => {
    const hands = [
      ['AH', '7H', 'QC', 'QS', '7C', '8C'],
      ['KS', '9S', '8S', '7S', 'KC', '9C'],
      ['QH', 'QD', 'JC', 'JS', '8H', 'AC'],
      ['JH', 'JD', 'AD', '10D', 'KD', '9D'],
      ['8D', '7D', 'AS', '10S', '10C', '10H'],
    ];
    const prof = presetById('casual').profile;
    // Seat 2 picks with seat 3 (J♦) as partner; `answers` are given in order, then the hand is played out.
    const play = (rules: Rules, answers: boolean[]) => {
      const s = fromDeal(1, 1, rules, 1, hands.map(h => h.slice()), ['KH', '9H']);
      applyAction(s, { type: 'pick' });
      applyAction(s, { type: 'bury', cards: ['KH', '9H'] });
      applyAction(s, { type: 'call', card: 'JD' });
      const asked: number[] = [];
      for (const yes of answers) { asked.push(s.turn); applyAction(s, { type: 'crack', yes }); }
      const turn = s.turn, phase = s.phase, rng = makeRng(3);
      while (s.phase !== 'done') applyAction(s, decide(s, s.turn, prof, rng).action);
      return { asked, turn, phase, deltas: s.result!.deltas };
    };
    expect(DEFAULT_RULES.crack).toBe(true);
    const plain = play(DEFAULT_RULES, [false, false, false, false]);
    expect(plain).toMatchObject({ asked: [3, 4, 0, 1], phase: 'play', turn: 2 });
    expect(play({ ...DEFAULT_RULES, crack: false }, [])).toMatchObject({ phase: 'play', deltas: plain.deltas });
    // Seat 4 cracks: nobody else is asked, the picker answers, then the normal leader leads.
    const cracked = play(DEFAULT_RULES, [false, true, false]);
    expect(cracked).toMatchObject({ asked: [3, 4, 2], phase: 'play', turn: 2, deltas: plain.deltas.map(d => d * 2) });
    expect(play(DEFAULT_RULES, [false, true, true]).deltas).toEqual(plain.deltas.map(d => d * 4));

    // The picker's partner is asked in turn but can't crack.
    const s = fromDeal(1, 1, DEFAULT_RULES, 1, hands.map(h => h.slice()), ['KH', '9H']);
    applyAction(s, { type: 'pick' });
    applyAction(s, { type: 'bury', cards: ['KH', '9H'] });
    applyAction(s, { type: 'call', card: 'JD' });
    expect(canCrack(s, 3)).toBe(false);
    expect(legalActions(s)).toEqual([{ type: 'crack', yes: false }]);
    expect(() => applyAction(s, { type: 'crack', yes: true })).toThrow();
  });

  it('plays thousands of random-AI hands without errors and scores are zero-sum', () => {
    const rng = makeRng(42);
    const variants: Rules[] = [
      DEFAULT_RULES,
      { ...DEFAULT_RULES, partnerMode: 'jackOfDiamonds', noPick: 'doubler' },
      { ...DEFAULT_RULES, partnerMode: 'alone', noPick: 'forcedPick', doubleOnBump: false },
      { ...DEFAULT_RULES, crack: false },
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
