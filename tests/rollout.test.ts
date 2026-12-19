import { it, expect } from 'vitest';
import { makeRng } from '../src/engine/cards';
import { DEFAULT_RULES, applyAction, newHand } from '../src/engine/game';
import { decide } from '../src/ai/decide';
import { presetById } from '../src/ai/profile';
import { buildView } from '../src/ai/view';
import { sampleWorld } from '../src/ai/search';
import { rollout } from '../src/ai/rollout';

it('sampled worlds roll out cleanly to a result', () => {
  const rng = makeRng(5);
  const exp = presetById('expert').profile;
  let n = 0;
  const t0 = performance.now();
  for (let i = 0; i < 30; i++) {
    const s = newHand(i, i % 5, DEFAULT_RULES, 1, rng);
    while (s.phase !== 'done') {
      if (s.phase === 'play') {
        const v = buildView(s, s.turn, exp);
        for (let k = 0; k < 20; k++) {
          const w = sampleWorld(s, v, rng);
          expect(w).not.toBeNull();
          rollout(w!);
          expect(w!.phase).toBe('done');
          expect(w!.result!.deltas.reduce((a, b) => a + b, 0)).toBe(0);
          n++;
        }
      }
      applyAction(s, decide(s, s.turn, presetById('casual').profile, rng).action);
    }
  }
  console.log('rollouts', n, 'µs each', ((performance.now() - t0) * 1000 / n).toFixed(1));
});
