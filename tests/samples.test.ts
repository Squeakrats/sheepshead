import { it, expect } from 'vitest';
import { makeRng } from '../src/engine/cards';
import { DEFAULT_RULES, applyAction, newHand } from '../src/engine/game';
import { decide } from '../src/ai/decide';
import { presetById } from '../src/ai/profile';

it('lookahead actually samples worlds', () => {
  const rng = makeRng(99);
  const exp = presetById('expert').profile;
  let decisions = 0, sampled = 0, totalSamples = 0;
  for (let i = 0; i < 20; i++) {
    const s = newHand(i, i % 5, DEFAULT_RULES, 1, rng);
    while (s.phase !== 'done') {
      const d = decide(s, s.turn, exp, rng);
      if (s.phase === 'play' && d.ratings && d.ratings.length > 1) {
        decisions++;
        if (d.samples) { sampled++; totalSamples += d.samples; }
      }
      applyAction(s, d.action);
    }
  }
  console.log({ decisions, sampled, avg: totalSamples / Math.max(1, sampled) });
  expect(sampled).toBe(decisions);
});
