// Settings modal: per-opponent AI tuning, rule variants, display options.

import { AIProfile, KNOBS, PRESETS, matchPreset, presetById } from '../ai/profile';
import { Rules } from '../engine/game';
import { PERSONA_BLURB, SEAT_PERSONA } from '../bar/banter';
import type { App } from './app';
import { el } from './cardView';
import { esc, openModal } from './dom';
import { Chatter, Display, GermanLevel, SoundLevel, Speed, TableView, UiSize, defaultSettings } from './settings';
import type { Persona } from '../bar/banter';

type Tab = 'opponents' | 'rules' | 'display';
let lastTab: Tab = 'opponents';

export function strengthOf(p: AIProfile): number {
  const sims = Math.min(1, Math.log(1 + p.simulations) / Math.log(401));
  let st = 0.28 * sims + 0.14 * p.consistency + 0.14 * (1 - p.blunderRate / 0.4) + 0.1 * p.memory + 0.1 * p.inference +
    0.06 * p.trumpManagement + 0.06 * p.schmear + 0.06 * p.leadDiscipline + 0.06 * p.buryQuality;
  if (p.omniscient) st = Math.min(1, st + 0.2);
  return Math.max(0, Math.min(1, st));
}

export function openSettings(app: App) {
  const wrap = el('div', 'settings');
  const nav = el('nav');
  const pane = el('div', 'pane');
  wrap.append(nav, pane);
  const tabs: [Tab, string][] = [['opponents', '🤖 Opponents'], ['rules', '📜 Rules'], ['display', '🎨 Display']];
  const show = (t: Tab) => {
    lastTab = t;
    nav.querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.tab === t));
    pane.innerHTML = '';
    if (t === 'opponents') opponentsPane(app, pane);
    else if (t === 'rules') rulesPane(app, pane);
    else displayPane(app, pane);
  };
  for (const [t, label] of tabs) {
    const b = el('button', '', label);
    b.dataset.tab = t;
    b.onclick = () => show(t);
    nav.append(b);
  }
  show(lastTab);
  openModal({
    title: 'Settings', body: wrap, bodyClass: 'settings-body',
    buttons: [{ label: 'Done', cls: 'gold', onClick: () => {} }],
    onClose: () => { app.saveSettings(); app.applyDisplay(); },
  });
}

// ------------------------------------------------------------------ opponents

function opponentsPane(app: App, pane: HTMLElement) {
  const save = () => { app.saveSettings(); app.renderSeats(); };
  pane.append(el('h3', '', 'Set every opponent to'));
  const row = el('div', 'preset-row');
  for (const pr of PRESETS) {
    const b = el('button', 'btn ghost', esc(pr.name));
    b.title = pr.blurb;
    b.onclick = () => {
      app.settings.opponents.forEach(o => { o.profile = { ...pr.profile, thinkTimeMs: o.profile.thinkTimeMs }; });
      save();
      pane.innerHTML = '';
      opponentsPane(app, pane);
    };
    row.append(b);
  }
  pane.append(row);
  pane.append(el('div', 'note', 'Changes apply immediately — even mid-hand. Expand <b>Fine-tune</b> on any opponent to adjust every aspect of how they think.'));

  app.settings.opponents.forEach((opp, idx) => {
    const card = el('div', 'opp-card');
    const head = el('div', 'opp-head');
    const name = el('input') as HTMLInputElement;
    name.type = 'text';
    name.value = opp.name;
    name.maxLength = 14;
    name.oninput = () => { opp.name = name.value || `Player ${idx + 2}`; save(); };
    const sel = el('select') as HTMLSelectElement;
    const blurb = el('div', 'blurb');
    const strength = el('div', 'strength', '<span>Strength</span><div class="meter"><i></i></div>');
    const fill = () => {
      const id = matchPreset(opp.profile);
      sel.innerHTML = PRESETS.map(p => `<option value="${p.id}"${p.id === id ? ' selected' : ''}>${esc(p.name)}</option>`).join('') +
        `<option value="custom"${id === 'custom' ? ' selected' : ''} disabled>Custom</option>`;
      blurb.textContent = id === 'custom' ? 'Hand-tuned profile.' : presetById(id).blurb;
      (strength.querySelector('i') as HTMLElement).style.width = `${Math.round(strengthOf(opp.profile) * 100)}%`;
    };
    sel.onchange = () => {
      opp.profile = { ...presetById(sel.value).profile, thinkTimeMs: opp.profile.thinkTimeMs };
      save(); fill(); renderKnobs();
    };
    const expand = el('button', 'btn ghost sm expand', 'Fine-tune ▾');
    expand.onclick = () => { card.classList.toggle('open'); expand.textContent = card.classList.contains('open') ? 'Fine-tune ▴' : 'Fine-tune ▾'; };
    const copy = el('button', 'btn ghost sm', 'Copy to all');
    copy.title = 'Give every opponent this exact profile';
    copy.onclick = () => {
      app.settings.opponents.forEach(o => { if (o !== opp) o.profile = { ...opp.profile }; });
      save(); pane.innerHTML = ''; opponentsPane(app, pane);
    };
    head.append(name, sel, strength, blurb, copy, expand);
    card.append(head);
    card.append(el('div', 'persona', `🍺 ${esc(PERSONA_BLURB[SEAT_PERSONA[idx + 1]])}`));
    const knobs = el('div', 'knobs');
    card.append(knobs);

    const renderKnobs = () => {
      knobs.innerHTML = '';
      let group = '';
      for (const k of KNOBS) {
        if (k.group !== group) { group = k.group; knobs.append(el('div', 'knob-group', esc(group))); }
        const r = el('div', 'knob');
        const lbl = el('label', '', esc(k.label));
        const p = opp.profile as unknown as Record<string, number | boolean>;
        if (k.kind === 'range') {
          const input = el('input') as HTMLInputElement;
          input.type = 'range';
          input.min = String(k.min); input.max = String(k.max); input.step = String(k.step);
          input.value = String(p[k.key]);
          const val = el('div', 'val', esc(k.fmt(p[k.key] as number)));
          input.oninput = () => {
            p[k.key] = Number(input.value);
            val.textContent = k.fmt(Number(input.value));
            save(); fill();
          };
          r.append(lbl, input, val);
        } else {
          const input = el('input') as HTMLInputElement;
          input.type = 'checkbox';
          input.checked = !!p[k.key];
          input.onchange = () => { p[k.key] = input.checked; save(); fill(); };
          r.append(lbl, el('div'), el('div', 'val'));
          (r.children[2] as HTMLElement).append(input);
        }
        r.append(el('div', 'help', esc(k.help)));
        knobs.append(r);
      }
    };
    fill();
    renderKnobs();
    pane.append(card);
  });
}

// ------------------------------------------------------------------ rules

function seg<T extends string>(value: T, opts: [T, string][], onChange: (v: T) => void): HTMLElement {
  const s = el('div', 'seg');
  for (const [v, label] of opts) {
    const b = el('button', v === value ? 'on' : '', esc(label));
    b.onclick = () => {
      s.querySelectorAll('button').forEach(x => x.classList.remove('on'));
      b.classList.add('on');
      onChange(v);
    };
    s.append(b);
  }
  return s;
}

function formRow(label: string, hint: string, control: HTMLElement): HTMLElement {
  const r = el('div', 'form-row');
  const l = el('div');
  l.append(el('div', 'lbl', esc(label)));
  if (hint) l.append(el('div', 'hint', hint));
  r.append(l, control);
  return r;
}

function toggle(checked: boolean, onChange: (v: boolean) => void): HTMLElement {
  const i = el('input') as HTMLInputElement;
  i.type = 'checkbox';
  i.checked = checked;
  i.onchange = () => onChange(i.checked);
  return i;
}

function rulesPane(app: App, pane: HTMLElement) {
  const r: Rules = app.settings.rules;
  const save = () => app.saveSettings();
  pane.append(el('div', 'note', 'Rule changes take effect from the <b>next hand</b>.'));
  pane.append(formRow('Partner', 'How the picker gets a partner.', seg(r.partnerMode, [
    ['calledAce', 'Called Ace'], ['jackOfDiamonds', 'Jack of Diamonds'], ['alone', 'Picker always alone'],
  ], v => { r.partnerMode = v; save(); })));
  pane.append(formRow('When everyone passes', 'Leasters: fewest points wins. Doubler: redeal, next hand counts double.', seg(r.noPick, [
    ['leasters', 'Leasters'], ['forcedPick', 'Dealer must pick'], ['doubler', 'Doubler'],
  ], v => { r.noPick = v; save(); })));
  pane.append(formRow('Call a ten', 'If the picker holds every callable ace, they may call a ten instead.', toggle(r.callTen, v => { r.callTen = v; save(); })));
  pane.append(formRow('Going alone', 'The picker may choose to play without a partner for double stakes.', toggle(r.allowAlone, v => { r.allowAlone = v; save(); })));
  pane.append(formRow('Schneider', 'Losing side with 30 points or fewer pays double.', toggle(r.schneider, v => { r.schneider = v; save(); })));
  pane.append(formRow('Schwarz', 'Losing side that takes no tricks pays triple.', toggle(r.schwarz, v => { r.schwarz = v; save(); })));
  pane.append(formRow('Picker loses double', 'A losing picker team pays twice the value (“bump”).', toggle(r.doubleOnBump, v => { r.doubleOnBump = v; save(); })));
}

// ------------------------------------------------------------------ display

function displayPane(app: App, pane: HTMLElement) {
  const d: Display = app.settings.display;
  const save = () => { app.saveSettings(); app.applyDisplay(); };
  const nm = el('input') as HTMLInputElement;
  nm.type = 'text';
  nm.value = app.settings.playerName;
  nm.maxLength = 14;
  nm.style.cssText = 'background:#0e1a14;border:1px solid var(--line);border-radius:8px;color:var(--text);padding:6px 10px';
  nm.oninput = () => { app.settings.playerName = nm.value; save(); };
  pane.append(formRow('Your name', '', nm));
  pane.append(formRow('Table', 'The 3D tavern with talking regulars, or the classic flat table.', seg<TableView>(d.view, [
    ['3d', '🍺 3D tavern'], ['2d', 'Classic 2D'],
  ], v => { d.view = v; save(); })));
  pane.append(formRow('Voices', 'The regulars say their lines out loud (uses your browser’s built-in voices).', toggle(d.voice, v => { d.voice = v; save(); })));
  pane.append(formRow('German', 'How often they slip into Bavarian Schafkopf German, with a translation under the bubble.', seg<GermanLevel>(d.german, [
    ['off', 'None'], ['some', 'A little'], ['lots', 'Lots'],
  ], v => { d.german = v; save(); })));
  pane.append(formRow('Chatter', 'How much the regulars talk.', seg<Chatter>(d.chatter, [
    ['quiet', 'Quiet'], ['normal', 'Normal'], ['chatty', 'Won’t shut up'],
  ], v => { d.chatter = v; save(); })));
  pane.append(formRow('Jukebox & bar noise', 'Music from the jukebox (click it to pick a song), crowd murmur, the door bell, darts.', seg<SoundLevel>(d.sound, [
    ['off', 'Off'], ['quiet', 'Quiet'], ['normal', 'Normal'],
  ], v => { d.sound = v; save(); })));
  pane.append(formRow('Bar life', 'Other patrons coming and going, darts, the game on TV, and the occasional shoving match.', toggle(d.barLife, v => { d.barLife = v; save(); })));
  voicesSection(app, pane, save);
  pane.append(formRow('Screen size', 'Bigger text and cards. Use TV when playing from across the room.', seg<UiSize>(d.size, [
    ['normal', 'Normal'], ['large', 'Large'], ['tv', '📺 TV'],
  ], v => { d.size = v; save(); })));
  pane.append(formRow('Game speed', 'Animation and pacing speed (AI think delays scale too).', seg<Speed>(d.speed, [
    ['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast'], ['turbo', 'Turbo'],
  ], v => { d.speed = v; save(); })));
  const flag = (key: keyof Display, label: string, hint: string) =>
    pane.append(formRow(label, hint, toggle(d[key] as boolean, v => { (d as unknown as Record<string, boolean>)[key] = v; save(); })));
  flag('highlightTrump', 'Mark trump cards', 'Trump cards get a gold tint and ★.');
  flag('fourColor', 'Four-color deck', 'Clubs green, diamonds blue.');
  flag('showLegal', 'Dim unplayable cards', 'Cards you can’t legally play are darkened.');
  flag('autoPlaySingle', 'Auto-play forced cards', 'Plays automatically when you have only one legal card.');
  flag('showPointsTaken', 'Show points taken', 'Show each player’s trick points during the hand.');
  flag('trumpTracker', 'Trump tracker', 'Sidebar panel showing which trump are gone. (A training aid!)');
  flag('confirmTrick', 'Pause after each trick', 'Wait for a click (or Space) before collecting each trick.');
  const reset = el('button', 'btn danger', 'Reset all settings');
  reset.onclick = () => {
    const def = defaultSettings();
    app.settings.rules = def.rules;
    app.settings.display = def.display;
    app.settings.opponents = def.opponents;
    app.settings.playerName = def.playerName;
    save();
    pane.innerHTML = '';
    displayPane(app, pane);
  };
  pane.append(formRow('Defaults', 'Restore default opponents, rules and display options.', reset));
}

// ------------------------------------------------------------------ voices

const VOICE_CAST: { persona: Persona; seat: number; label: string }[] = [
  { persona: 'greta', seat: 1, label: '' }, { persona: 'otto', seat: 2, label: '' },
  { persona: 'helga', seat: 3, label: '' }, { persona: 'lars', seat: 4, label: '' },
  { persona: 'bud', seat: 5, label: 'Bud (bartender)' },
];

function voicesSection(app: App, pane: HTMLElement, save: () => void) {
  const d = app.settings.display;
  d.voices ??= {};
  const box = el('div', 'voice-cast');
  pane.append(formRow('Who sounds like who', 'Pick a voice for each character and press ▶ to hear it. The best-sounding installed voices are listed first.', box));
  const render = () => {
    box.innerHTML = '';
    const bar = app.bar;
    if (!bar) { box.append(el('div', 'hint', 'Switch the table to 🍺 3D tavern to set voices.')); return; }
    const en = bar.voiceList('en');
    const de = bar.voiceList('de');
    if (!en.length) {
      box.append(el('div', 'hint', 'This browser hasn’t listed any voices yet. Try again in a moment, or use Chrome, Edge or Safari.'));
      return;
    }
    const row = (label: string, key: string, list: { name: string; lang: string }[], persona: Persona, lang: 'en' | 'de') => {
      const r = el('div', 'voice-row');
      const sel = el('select') as HTMLSelectElement;
      const auto = bar.voiceInUse(persona, lang);
      sel.innerHTML = `<option value="">Automatic${auto && !d.voices[key] ? ` (${esc(auto)})` : ''}</option>` +
        list.map(v => `<option value="${esc(v.name)}"${d.voices[key] === v.name ? ' selected' : ''}>${esc(v.name)} · ${esc(v.lang)}${/premium|enhanced|natural|neural/i.test(v.name) ? ' ★' : ''}</option>`).join('');
      sel.onchange = () => { if (sel.value) d.voices[key] = sel.value; else delete d.voices[key]; save(); };
      const play = el('button', 'btn ghost sm', '▶');
      play.title = 'Hear it';
      play.onclick = () => { save(); bar.previewVoice(persona, lang); };
      r.append(el('span', 'voice-who', esc(label)), sel, play);
      box.append(r);
    };
    for (const c of VOICE_CAST) row(c.label || app.settings.opponents[c.seat - 1].name, c.persona, en, c.persona, 'en');
    if (de.length) row('German lines', 'german', de, 'helga', 'de');
    const tip = /Mac/.test(navigator.platform)
      ? 'Tip: better voices are free. On a Mac: System Settings → Accessibility → Spoken Content → System Voice → Manage Voices, then add the “Premium” or “Enhanced” English (US) and German voices. Reload this page after.'
      : /Win/.test(navigator.platform)
        ? 'Tip: Microsoft Edge has the most natural voices (“Online (Natural)”). On Windows you can also add voices in Settings → Time & language → Speech.'
        : 'Tip: Chrome and Edge include extra online voices; Edge’s “Natural” ones sound best.';
    box.append(el('div', 'hint', tip));
  };
  render();
  app.bar?.onVoicesLoaded(render);
}
