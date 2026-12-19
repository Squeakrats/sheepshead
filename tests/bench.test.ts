// Strength benchmark: one seat of the tested preset vs four Casual players. Run with BENCH=1 npx vitest run tests/bench.test.ts
import { it } from 'vitest';
import { makeRng } from '../src/engine/cards';
import { DEFAULT_RULES, applyAction, newHand } from '../src/engine/game';
import { decide } from '../src/ai/decide';
import { presetById } from '../src/ai/profile';

declare const process: { env: Record<string, string | undefined> };
const run = process.env.BENCH ? it : it.skip;

run('preset ladder', () => {
  const N = Number(process.env.HANDS ?? 300);
  const presets = (process.env.PRESETS ?? 'beginner,novice,casual,club,expert').split(',');
  const opp = presetById(process.env.OPP ?? 'casual').profile;
  for (const id of presets) {
    const me = { ...presetById(id).profile, searchTimeMs: 100000 };
    const rng = makeRng(1234);
    let total = 0, picks = 0, pickWins = 0;
    const t0 = Date.now();
    for (let i = 0; i < N; i++) {
      const seat = i % 5;
      const s = newHand(i, (i * 3) % 5, DEFAULT_RULES, 1, rng);
      while (s.phase !== 'done') applyAction(s, decide(s, s.turn, s.turn === seat ? me : opp, rng).action);
      total += s.result!.deltas[seat];
      if (s.picker === seat) { picks++; if (s.result!.won) pickWins++; }
    }
    console.log(`${id.padEnd(9)} avg/hand ${(total / N).toFixed(3)}  picks ${picks}  pickWin ${(pickWins / Math.max(1, picks) * 100).toFixed(0)}%  ${((Date.now() - t0) / N).toFixed(0)}ms/hand`);
  }
}, 3_600_000);
