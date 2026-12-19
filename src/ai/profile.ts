// AI skill profile: every knob that shapes how an opponent plays.

export interface AIProfile {
  // --- Card play ---------------------------------------------------------
  /** Monte-Carlo lookahead: sampled deals simulated per decision (0 = pure heuristics). */
  simulations: number;
  /** Hard cap on thinking time per decision, ms. */
  searchTimeMs: number;
  /** 0..1 how reliably they pick the move they believe is best (low = noisy, human-like). */
  consistency: number;
  /** 0..1 chance per decision of making a completely random legal play. */
  blunderRate: number;
  /** 0..1 fraction of previously played cards they remember. */
  memory: number;
  /** 0..1 skill at noticing voids and deducing the hidden partner from the play. */
  inference: number;
  /** 0..1 eagerness to feed points ("schmear") onto tricks a teammate is winning. */
  schmear: number;
  /** 0..1 care taken not to waste high trump. */
  trumpManagement: number;
  /** 0..1 adherence to sound leading conventions (picker leads trump, defense leads the called suit...). */
  leadDiscipline: number;

  // --- Picking & burying ------------------------------------------------
  /** -1..1 picking appetite (0 = sound, +1 picks almost anything, -1 very timid). */
  pickAggression: number;
  /** 0..1 appetite for going alone with strong hands. */
  aloneAggression: number;
  /** 0..1 quality of bury and call choices. */
  buryQuality: number;
  /** Use lookahead simulations for pick / bury / call decisions too. */
  simulateBidding: boolean;

  // --- Cheats & presentation --------------------------------------------
  /** Sees every hand (including yours). The ultimate challenge. */
  omniscient: boolean;
  /** Average artificial thinking delay, ms. */
  thinkTimeMs: number;
}

export type PresetId =
  | 'beginner' | 'novice' | 'casual' | 'club' | 'expert' | 'master' | 'cheater';

export interface Preset { id: PresetId; name: string; blurb: string; profile: AIProfile }

const base: AIProfile = {
  simulations: 0, searchTimeMs: 900, consistency: 0.7, blunderRate: 0.05, memory: 0.6,
  inference: 0.5, schmear: 0.7, trumpManagement: 0.6, leadDiscipline: 0.7,
  pickAggression: 0, aloneAggression: 0.25, buryQuality: 0.65, simulateBidding: false,
  omniscient: false, thinkTimeMs: 700,
};

export const PRESETS: Preset[] = [
  {
    id: 'beginner', name: 'Beginner', blurb: 'Just learned the rules. Forgets trump, overpicks, wastes queens.',
    profile: { ...base, consistency: 0.2, blunderRate: 0.2, memory: 0.15, inference: 0.05, schmear: 0.3,
      trumpManagement: 0.15, leadDiscipline: 0.2, pickAggression: 0.3, aloneAggression: 0.1, buryQuality: 0.15 },
  },
  {
    id: 'novice', name: 'Novice', blurb: 'Knows the basics, but plays by feel and makes regular mistakes.',
    profile: { ...base, consistency: 0.45, blunderRate: 0.1, memory: 0.35, inference: 0.25, schmear: 0.5,
      trumpManagement: 0.4, leadDiscipline: 0.45, pickAggression: 0.15, aloneAggression: 0.15, buryQuality: 0.4 },
  },
  {
    id: 'casual', name: 'Casual', blurb: 'A friendly tavern player. Solid instincts, occasional lapses.',
    profile: { ...base },
  },
  {
    id: 'club', name: 'Club Player', blurb: 'Counts trump, reads partners, and thinks a few plays ahead.',
    profile: { ...base, simulations: 40, consistency: 0.85, blunderRate: 0.02, memory: 0.82, inference: 0.7,
      schmear: 0.85, trumpManagement: 0.8, leadDiscipline: 0.85, aloneAggression: 0.35, buryQuality: 0.85,
      simulateBidding: true },
  },
  {
    id: 'expert', name: 'Expert', blurb: 'Tournament strength. Simulates hundreds of deals per play.',
    profile: { ...base, simulations: 150, searchTimeMs: 1200, consistency: 0.95, blunderRate: 0.005, memory: 0.96,
      inference: 0.9, schmear: 0.95, trumpManagement: 0.92, leadDiscipline: 0.95, aloneAggression: 0.45,
      buryQuality: 0.95, simulateBidding: true },
  },
  {
    id: 'master', name: 'Grandmaster', blurb: 'Perfect memory, flawless reads, maximum lookahead.',
    profile: { ...base, simulations: 400, searchTimeMs: 2000, consistency: 1, blunderRate: 0, memory: 1,
      inference: 1, schmear: 1, trumpManagement: 1, leadDiscipline: 1, aloneAggression: 0.5, buryQuality: 1,
      simulateBidding: true },
  },
  {
    id: 'cheater', name: 'Card Shark (cheats)', blurb: 'Grandmaster who peeks at every hand — including yours.',
    profile: { ...base, simulations: 60, searchTimeMs: 2000, consistency: 1, blunderRate: 0, memory: 1,
      inference: 1, schmear: 1, trumpManagement: 1, leadDiscipline: 1, aloneAggression: 0.55, buryQuality: 1,
      simulateBidding: true, omniscient: true },
  },
];

export const presetById = (id: string) => PRESETS.find(p => p.id === id) ?? PRESETS[2];

/** Which preset (if any) a profile exactly matches. */
export function matchPreset(p: AIProfile): PresetId | 'custom' {
  for (const pr of PRESETS) {
    const keys = Object.keys(pr.profile) as (keyof AIProfile)[];
    if (keys.every(k => k === 'thinkTimeMs' || pr.profile[k] === p[k])) return pr.id;
  }
  return 'custom';
}

// ---------------------------------------------------------------- UI metadata

export type Knob =
  | { key: keyof AIProfile; kind: 'range'; label: string; help: string; min: number; max: number; step: number;
      group: string; fmt: (v: number) => string }
  | { key: keyof AIProfile; kind: 'bool'; label: string; help: string; group: string };

const pct = (v: number) => `${Math.round(v * 100)}%`;
const signedPct = (v: number) => (v > 0 ? '+' : '') + Math.round(v * 100);

export const KNOBS: Knob[] = [
  { key: 'simulations', kind: 'range', group: 'Card play', label: 'Lookahead simulations', min: 0, max: 2000, step: 10,
    fmt: v => (v === 0 ? 'Off (heuristics)' : `${v} deals`),
    help: 'For each decision the AI deals out the unseen cards many times (respecting everything it knows) and plays each option to the end. More deals = stronger, slower.' },
  { key: 'searchTimeMs', kind: 'range', group: 'Card play', label: 'Thinking time limit', min: 100, max: 4000, step: 100,
    fmt: v => `${(v / 1000).toFixed(1)}s`, help: 'Maximum compute time per decision; lookahead stops early when reached.' },
  { key: 'consistency', kind: 'range', group: 'Card play', label: 'Consistency', min: 0, max: 1, step: 0.01, fmt: pct,
    help: 'How reliably the AI picks the move it rates best. Low values add human-like noise between close options.' },
  { key: 'blunderRate', kind: 'range', group: 'Card play', label: 'Blunder chance', min: 0, max: 0.4, step: 0.005, fmt: pct,
    help: 'Chance on any decision of playing a random legal card.' },
  { key: 'memory', kind: 'range', group: 'Card play', label: 'Card memory', min: 0, max: 1, step: 0.01, fmt: pct,
    help: 'Fraction of already-played cards remembered (the current and last trick are always seen). Weak memory means mis-judging which trump are still out.' },
  { key: 'inference', kind: 'range', group: 'Card play', label: 'Table reading', min: 0, max: 1, step: 0.01, fmt: pct,
    help: 'Noticing who is out of a suit and deducing the secret partner from schmears, overtakes and trump leads.' },
  { key: 'schmear', kind: 'range', group: 'Card play', label: 'Schmearing', min: 0, max: 1, step: 0.01, fmt: pct,
    help: 'Willingness to throw high-point cards onto a trick their side is winning.' },
  { key: 'trumpManagement', kind: 'range', group: 'Card play', label: 'Trump management', min: 0, max: 1, step: 0.01, fmt: pct,
    help: 'Care taken to win cheaply and save high trump for later tricks.' },
  { key: 'leadDiscipline', kind: 'range', group: 'Card play', label: 'Leading discipline', min: 0, max: 1, step: 0.01, fmt: pct,
    help: 'Follows sound leading conventions: picker side leads trump, defenders lead the called suit and avoid leading trump.' },
  { key: 'pickAggression', kind: 'range', group: 'Picking & burying', label: 'Pick aggressiveness', min: -1, max: 1, step: 0.05, fmt: signedPct,
    help: '0 = sound picking. Positive picks lighter hands, negative only picks monsters.' },
  { key: 'aloneAggression', kind: 'range', group: 'Picking & burying', label: 'Going alone', min: 0, max: 1, step: 0.01, fmt: pct,
    help: 'Appetite for going alone (double stakes) with strong hands.' },
  { key: 'buryQuality', kind: 'range', group: 'Picking & burying', label: 'Bury & call quality', min: 0, max: 1, step: 0.01, fmt: pct,
    help: 'How well they choose what to bury (bank points, create voids, keep a hold card) and which ace to call.' },
  { key: 'simulateBidding', kind: 'bool', group: 'Picking & burying', label: 'Simulate picks & buries',
    help: 'Also use lookahead simulations to decide whether to pick and what to bury. Requires simulations > 0.' },
  { key: 'omniscient', kind: 'bool', group: 'Cheats & feel', label: 'Sees all hands (cheat)',
    help: 'The AI looks at every hand — including yours — and the blind.' },
  { key: 'thinkTimeMs', kind: 'range', group: 'Cheats & feel', label: 'Play speed (delay)', min: 0, max: 2500, step: 50,
    fmt: v => `${(v / 1000).toFixed(2)}s`, help: 'Artificial pause before the AI acts, so the game feels natural.' },
];
