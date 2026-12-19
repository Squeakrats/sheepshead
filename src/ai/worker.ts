// Runs AI decisions off the main thread so lookahead never stalls the UI.
import { decide } from './decide';
import type { HandState } from '../engine/game';
import type { AIProfile } from './profile';

interface Req { id: number; state: HandState; seat: number; profile: AIProfile }

self.onmessage = (e: MessageEvent<Req>) => {
  const { id, state, seat, profile } = e.data;
  try {
    const d = decide(state, seat, profile);
    (self as unknown as Worker).postMessage({ id, decision: d });
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, error: String(err) });
  }
};
