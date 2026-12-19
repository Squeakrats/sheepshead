// Promise wrapper around the AI worker, with a synchronous fallback.
import { decide, Decision } from '../ai/decide';
import type { HandState } from '../engine/game';
import type { AIProfile } from '../ai/profile';

type Pending = { resolve: (d: Decision) => void; args: [HandState, number, AIProfile] };

export class AIClient {
  private worker: Worker | null = null;
  private pending = new Map<number, Pending>();
  private nextId = 1;

  constructor() {
    try {
      this.worker = new Worker(new URL('../ai/worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<{ id: number; decision?: Decision; error?: string }>) => {
        const p = this.pending.get(e.data.id);
        if (!p) return;
        this.pending.delete(e.data.id);
        if (e.data.decision) p.resolve(e.data.decision);
        else p.resolve(decide(...p.args));
      };
      this.worker.onerror = () => this.fallback();
    } catch {
      this.worker = null;
    }
  }

  private fallback() {
    this.worker?.terminate();
    this.worker = null;
    for (const [id, p] of this.pending) { this.pending.delete(id); p.resolve(decide(...p.args)); }
  }

  decide(state: HandState, seat: number, profile: AIProfile): Promise<Decision> {
    const args: [HandState, number, AIProfile] = [state, seat, profile];
    if (!this.worker) return new Promise(r => setTimeout(() => r(decide(...args)), 0));
    const id = this.nextId++;
    return new Promise(resolve => {
      this.pending.set(id, { resolve, args });
      this.worker!.postMessage({ id, state, seat, profile });
    });
  }
}
