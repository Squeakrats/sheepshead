// Game controller + table renderer.

import { CardId, INFO, SUIT_NAME, TRUMP_ORDER, cardName, sortHand, sumPoints } from '../engine/cards';
import {
  Action, HandState, NUM_PLAYERS, callOptions, canPass, isPickerTeam, legalPlays, applyAction, newHand,
} from '../engine/game';
import { presetById, AIProfile } from '../ai/profile';
import { AIClient } from './aiClient';
import { backEl, cardEl, el } from './cardView';
import { $, cs, esc, modalOpen, openModal, sleep, toast } from './dom';
import {
  SPEED_FACTOR, Settings, Session, Stats, loadSession, loadSettings, loadStats, newSession, presetLabel,
  saveSession, saveSettings, saveStats,
} from './settings';
import { openSettings } from './settingsPanel';
import { openRules } from './rulesPanel';
import type { BarView } from '../bar/view';

const AVATAR_COLORS = ['#7ec8ff', '#f3a683', '#c3a6ff', '#ffd166', '#8ce99a'];
const HINT_PROFILE: AIProfile = { ...presetById('master').profile, simulations: 300, searchTimeMs: 1500 };

class Aborted extends Error {}

export class App {
  settings: Settings = loadSettings();
  session: Session = loadSession();
  stats: Stats = loadStats();
  ai = new AIClient();
  hintAi = new AIClient();
  s: HandState | null = null;
  private token = 0;
  private humanResolve: ((a: Action) => void) | null = null;
  private burySel = new Set<CardId>();
  private freshBlind: CardId[] = [];
  private thinking = -1;
  private hintCard: CardId | null = null;
  private logLines: { html: string; cls: string }[] = [];
  private sideTab: 'log' | 'scores' | 'stats' = 'log';
  private trickEls: HTMLElement[] = [];
  private blindShown = false;
  private dealAnim = false;
  private waitClick: (() => void) | null = null;
  /** The 3D tavern, when that view is on and WebGL works. */
  bar: BarView | null = null;
  private barLoad: Promise<void> | null = null;

  // ------------------------------------------------------------------ setup

  start() {
    $('btnSettings').onclick = () => openSettings(this);
    $('btnRules').onclick = () => openRules(this.settings);
    $('btnNew').onclick = () => this.confirmNewGame();
    $('btnHint').onclick = () => this.hint();
    $('btnLast').onclick = () => this.showLastTrick();
    $('btnTv').onclick = () => this.toggleTv();
    $('btnVoice').onclick = () => this.toggleVoice();
    $('btnMusic').onclick = () => this.toggleMusic();
    $('sideTabs').querySelectorAll('button').forEach(b => {
      b.addEventListener('click', () => {
        this.sideTab = (b as HTMLElement).dataset.tab as 'log';
        $('sideTabs').querySelectorAll('button').forEach(x => x.classList.toggle('active', x === b));
        this.renderSide();
      });
    });
    $('arena').addEventListener('click', () => { if (this.waitClick) { const w = this.waitClick; this.waitClick = null; w(); } });
    document.addEventListener('keydown', e => this.onKey(e));
    // ?tv in the address (e.g. a bookmark on the TV) turns TV size on.
    if (new URLSearchParams(location.search).has('tv')) { this.settings.display.size = 'tv'; this.saveSettings(); }
    this.applyDisplay();
    if (this.session.handNo === 0) this.log('Welcome to the <b>Squeaky Curd Tavern</b>! Pull up a chair. Open <b>⚙ Settings</b> to tune your opponents.', '');
    (this.barLoad ?? Promise.resolve()).then(() => this.run());
  }

  applyDisplay() {
    document.body.classList.toggle('four-color', this.settings.display.fourColor);
    for (const z of ['large', 'tv']) document.body.classList.toggle(`size-${z}`, this.settings.display.size === z);
    $('btnTv').classList.toggle('on', this.settings.display.size === 'tv');
    document.documentElement.style.setProperty('--speed', String(this.sf));
    $('btnVoice').textContent = this.settings.display.voice ? '🔊' : '🔇';
    $('btnMusic').classList.toggle('off', this.settings.display.sound === 'off');
    $('btnMusic').style.display = this.settings.display.view === '3d' ? '' : 'none';
    this.syncBar();
    this.render();
  }

  /** Create or tear down the 3D tavern to match the settings. */
  private syncBar() {
    const d = this.settings.display;
    const want = d.view === '3d';
    if (want && !this.bar && !this.barLoad) {
      this.barLoad = import('../bar/view').then(m => {
        this.barLoad = null;
        if (this.settings.display.view !== '3d' || this.bar) return;
        this.bar = m.BarView.create($('arena'), {
          name: seat => this.name(seat),
          playerNamed: () => !!this.settings.playerName && this.settings.playerName !== 'You',
          speed: () => this.sf,
          fourColor: () => this.settings.display.fourColor,
          voice: () => this.settings.display.voice,
          german: () => this.settings.display.german,
          chatter: () => this.settings.display.chatter,
          sound: () => this.settings.display.sound,
          barLife: () => this.settings.display.barLife,
          voiceChoices: () => this.settings.display.voices ?? {},
        });
        if (!this.bar) { toast('3D isn’t available on this browser, so here’s the classic table.'); return; }
        document.body.classList.add('view-3d');
        if (import.meta.env.DEV) (window as unknown as { __bar: unknown }).__bar = this.bar; // poke the bar from devtools
        const s = this.s;
        if (s) {
          // joining mid-hand: lay out what's already on the table
          for (const p of s.trick) this.bar.playCard(p.seat, p.card);
          this.bar.sync(s, this.thinking, !!this.humanResolve && s.turn === 0);
        }
        this.render();
      }).catch(e => { this.barLoad = null; console.warn(e); });
    } else if (!want && this.bar) {
      this.bar.dispose();
      this.bar = null;
      document.body.classList.remove('view-3d');
      this.render();
    }
    this.bar?.setVoice(d.voice);
    this.bar?.applySettings();
  }

  toggleMusic() {
    const d = this.settings.display;
    d.sound = d.sound === 'off' ? 'normal' : 'off';
    this.saveSettings();
    this.applyDisplay();
    toast(d.sound === 'off' ? '🎵 Jukebox and bar noise off' : '🎵 Jukebox and bar noise on', 1400);
  }

  toggleVoice() {
    const d = this.settings.display;
    d.voice = !d.voice;
    this.saveSettings();
    this.applyDisplay();
    toast(d.voice ? '🔊 Voices on' : '🔇 Voices off', 1400);
  }

  saveSettings() { saveSettings(this.settings); }

  toggleTv() {
    const d = this.settings.display;
    d.size = d.size === 'tv' ? 'normal' : 'tv';
    this.saveSettings();
    this.applyDisplay();
    toast(d.size === 'tv' ? '📺 TV size on' : 'Normal size', 1500);
  }

  get sf() { return SPEED_FACTOR[this.settings.display.speed]; }

  name(seat: number) { return seat === 0 ? this.settings.playerName || 'You' : this.settings.opponents[seat - 1].name; }

  private nameB(seat: number) { return `<b>${esc(this.name(seat))}</b>`; }

  private confirmNewGame() {
    const body = el('div', '', '<p>Start a new game? Current scores will be reset (lifetime stats are kept).</p>');
    openModal({
      title: 'New game', body, narrow: true,
      buttons: [
        { label: 'Cancel', cls: 'ghost', onClick: () => {} },
        { label: 'Start new game', cls: 'gold', autofocus: true, onClick: () => this.newGame() },
      ],
    });
  }

  newGame() {
    this.session = newSession();
    saveSession(this.session);
    this.logLines = [];
    this.log('New game started. Good luck!', 'good');
    this.run();
  }

  private run() {
    const token = ++this.token;
    this.humanResolve = null;
    this.waitClick = null;
    (async () => {
      try {
        while (token === this.token) await this.playHand(token);
      } catch (e) {
        if (!(e instanceof Aborted)) { console.error(e); toast('Something went wrong — dealing a new hand.'); setTimeout(() => token === this.token && this.run(), 1500); }
      }
    })();
  }

  private check(token: number) { if (token !== this.token) throw new Aborted(); }

  private async wait(ms: number, token: number) { await sleep(ms * this.sf); this.check(token); }

  // ------------------------------------------------------------------ hand flow

  private async playHand(token: number) {
    const ses = this.session;
    ses.handNo++;
    const s = newHand(ses.seed * 1000 + ses.handNo, ses.dealer, { ...this.settings.rules }, ses.multiplier);
    this.s = s;
    this.burySel.clear();
    this.freshBlind = [];
    this.hintCard = null;
    this.clearTrick();
    this.blindShown = true;
    this.dealAnim = true;
    this.log(`Hand ${ses.handNo} · ${esc(this.name(s.dealer))} deals${ses.multiplier > 1 ? ` · <b>×${ses.multiplier} doubler</b>` : ''}`, 'hand-head');
    this.bar?.newHand(s);
    this.bar?.onDeal(s);
    this.render();
    await this.wait(650, token);

    while (s.phase !== 'done') {
      const seat = s.turn;
      let action: Action;
      if (seat === 0) {
        action = await this.humanAction();
      } else {
        this.thinking = seat;
        this.renderSeats();
        const prof = this.settings.opponents[seat - 1].profile;
        const t0 = performance.now();
        const dec = await this.ai.decide(s, seat, prof);
        this.check(token);
        const want = prof.thinkTimeMs * (0.7 + Math.random() * 0.6) * (s.phase === 'play' ? 1 : 1.25);
        await sleep(want * this.sf - (performance.now() - t0));
        this.check(token);
        this.thinking = -1;
        action = dec.action;
      }
      this.check(token);
      await this.perform(seat, action, token);
    }
    await this.finishHand(token);
  }

  private humanAction(): Promise<Action> {
    return new Promise(resolve => {
      this.humanResolve = a => { this.humanResolve = null; this.hintCard = null; resolve(a); };
      this.render();
      const s = this.s!;
      if (s.phase === 'play' && this.settings.display.autoPlaySingle) {
        const legal = legalPlays(s, 0);
        if (legal.length === 1) setTimeout(() => this.humanResolve?.({ type: 'play', card: legal[0] }), 450 * this.sf);
      }
    });
  }

  private async perform(seat: number, a: Action, token: number) {
    const s = this.s!;
    switch (a.type) {
      case 'pick': {
        if (seat === 0) this.freshBlind = s.blind.slice();
        applyAction(s, a);
        if (!this.bar?.onPick(seat)) this.bubble(seat, 'I’ll pick!');
        this.log(`${this.nameB(seat)} picks up the blind.`, '');
        this.blindShown = false;
        this.render();
        await this.wait(800, token);
        break;
      }
      case 'pass': {
        applyAction(s, a);
        if (!this.bar?.onPass(seat)) this.bubble(seat, 'Pass');
        this.log(`${this.nameB(seat)} passes.`, '');
        this.render();
        if (s.phase === 'play' && s.leasters) {
          this.blindShown = false;
          this.log('Everyone passed — <b>Leasters</b>! Fewest points wins (you must take a trick).', 'good');
          this.center('Leasters!', 1600);
          this.bar?.onLeasters();
          this.render();
          await this.wait(1500, token);
        } else if (s.phase === 'done') {
          this.center('Everyone passed — doubler!', 1600);
          this.bar?.onDoubler();
          await this.wait(1500, token);
        } else {
          await this.wait(420, token);
        }
        break;
      }
      case 'bury': {
        applyAction(s, a);
        this.bar?.bury(seat);
        this.burySel.clear();
        this.freshBlind = [];
        if (seat === 0) this.log(`You bury ${cs(a.cards[0])} ${cs(a.cards[1])} (${sumPoints(a.cards)} pts).`, '');
        else this.log(`${this.nameB(seat)} buries two cards.`, '');
        this.render();
        await this.wait(seat === 0 ? 200 : 500, token);
        break;
      }
      case 'call': {
        const opts = callOptions(s);
        applyAction(s, a);
        let msg: string;
        if (a.card === null) {
          const forced = opts.length === 1;
          msg = forced && s.rules.partnerMode === 'calledAce' ? 'No ace to call — going alone!' : 'Going alone!';
          if (s.rules.partnerMode === 'jackOfDiamonds' && forced) msg = 'Has the J♦ — alone!';
          if (s.rules.partnerMode === 'alone') msg = 'Plays alone';
        } else if (a.card === 'JD') {
          msg = 'Jack of Diamonds is my partner';
        } else {
          msg = `I call the ${cardName(a.card)}`;
        }
        if (!this.bar?.onCall(seat, a.card)) this.bubble(seat, msg.replace(/^I call the /, 'Calling ').replace('Jack of Diamonds is my partner', 'J♦ partner'), 1800);
        this.log(`${this.nameB(seat)}: ${a.card && a.card !== 'JD' ? `calls the ${cs(a.card)}` : esc(msg)}.`, a.card === null ? 'good' : '');
        if (s.partner === 0 && !s.alone) {
          this.log(`🤝 You hold the ${cs(a.card!)} — you are the secret partner!`, 'good');
          toast(`You hold the ${cs(a.card!)} — you’re ${esc(this.name(s.picker))}’s secret partner!`, 3500);
        }
        this.center(a.card === null ? `${this.name(seat)} goes alone!` : a.card === 'JD' ? 'Partner: J♦' : `Called: ${cardName(a.card)}`, 1500);
        this.render();
        await this.wait(1300, token);
        break;
      }
      case 'play': {
        const wasRevealed = s.partnerRevealed;
        applyAction(s, a);
        if (this.bar) this.bar.onPlay(seat, a.card);
        else this.addTrickCard(seat, a.card);
        if (!wasRevealed && s.partnerRevealed) {
          const msg = s.partner === 0 ? 'You are revealed as the partner!' : `${esc(this.name(s.partner))} is the partner!`;
          this.log(`${this.nameB(seat)} plays ${cs(a.card)} — partner revealed!`, 'good');
          toast(msg, 2600);
          this.bar?.onPartnerRevealed(s.partner);
        } else {
          this.log(`${this.nameB(seat)} plays ${cs(a.card)}.`, '');
        }
        this.render();
        if (s.trick.length === 0) await this.resolveTrick(token);
        else await this.wait(seat === 0 ? 120 : 180, token);
        break;
      }
    }
  }

  private async resolveTrick(token: number) {
    const s = this.s!;
    const t = s.tricks[s.tricks.length - 1];
    const wi = t.plays.findIndex(p => p.seat === t.winner);
    this.trickEls[wi]?.classList.add('winner');
    this.bar?.onTrick(s, t.winner, t.points);
    this.log(`➜ ${this.nameB(t.winner)} takes the trick (${t.points} pts).`, isPickerTeamOrMe(s, t.winner) ? 'good' : '');
    this.render();
    if (this.settings.display.confirmTrick) {
      this.setPrompt('Click the table to continue');
      await new Promise<void>(r => { this.waitClick = r; });
      this.check(token);
    } else {
      await this.wait(1000, token);
    }
    for (const e of this.trickEls) e.classList.add(`go-${t.winner}`);
    this.bar?.sweepTrick(t.winner);
    await this.wait(480, token);
    this.clearTrick();
    this.render();
  }

  private async finishHand(token: number) {
    const s = this.s!;
    const r = s.result!;
    const ses = this.session;
    ses.dealer = (ses.dealer + 1) % NUM_PLAYERS;
    if (r.kind === 'doubler') {
      ses.multiplier *= 2;
      this.log(`Everyone passed. Next hand is worth <b>×${ses.multiplier}</b>.`, 'good');
      saveSession(ses);
      return;
    }
    ses.multiplier = 1;
    for (let i = 0; i < NUM_PLAYERS; i++) ses.scores[i] += r.deltas[i];
    ses.history.push({ hand: ses.handNo, deltas: r.deltas.slice(), note: r.note, picker: r.picker, kind: r.kind });
    if (ses.history.length > 200) ses.history.shift();
    saveSession(ses);
    this.updateStats();
    this.bar?.onHandOver(s);
    const d = r.deltas[0];
    this.log(`${esc(r.note)}. You: <b>${d > 0 ? '+' : ''}${d}</b>`, d > 0 ? 'good' : d < 0 ? 'bad' : '');
    this.render();
    await this.wait(400, token);
    await new Promise<void>(resolve => this.showResult(resolve));
    this.check(token);
  }

  private updateStats() {
    const s = this.s!, r = s.result!, st = this.stats;
    st.hands++;
    st.net += r.deltas[0];
    st.best = Math.max(st.best, this.session.scores[0]);
    if (r.kind === 'leasters') { st.leasters++; if (r.leastersWinner === 0) st.leastersWins++; }
    else if (r.picker === 0) { st.picks++; if (r.won) st.pickWins++; }
    else if (r.partner === 0 && !r.alone) { st.partnerHands++; if (r.won) st.partnerWins++; }
    else { st.defenseHands++; if (!r.won) st.defenseWins++; }
    saveStats(st);
  }

  // ------------------------------------------------------------------ human input

  private act(a: Action) { this.humanResolve?.(a); }

  private onKey(e: KeyboardEvent) {
    if (modalOpen() || (e.target as HTMLElement)?.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    if (k === 't' && !e.metaKey && !e.ctrlKey) { this.toggleTv(); return; }
    if (k === 'v' && !e.metaKey && !e.ctrlKey) { this.toggleVoice(); return; }
    if (k === 'm' && !e.metaKey && !e.ctrlKey) { this.toggleMusic(); return; }
    const s = this.s;
    if (!s) return;
    if (k === 'h') this.hint();
    else if (k === 'l') this.showLastTrick();
    else if ((k === ' ' || k === 'enter') && this.waitClick) { e.preventDefault(); const w = this.waitClick; this.waitClick = null; w(); }
    else if (this.humanResolve && s.phase === 'pick') {
      if (k === 'p') this.act({ type: 'pick' });
      if (k === 'x' && canPass(s)) this.act({ type: 'pass' });
    } else if (this.humanResolve && s.phase === 'play' && /^[1-8]$/.test(k)) {
      const hand = sortHand(s.hands[0]);
      const c = hand[Number(k) - 1];
      if (c && legalPlays(s, 0).includes(c)) this.act({ type: 'play', card: c });
    }
  }

  private async hint() {
    const s = this.s;
    if (!s || !this.humanResolve) { toast('Hints are available on your turn.'); return; }
    const btn = $('btnHint') as HTMLButtonElement;
    btn.disabled = true;
    btn.textContent = '💡 Thinking…';
    try {
      const d = await this.hintAi.decide(s, 0, HINT_PROFILE);
      if (this.s !== s || !this.humanResolve) return;
      const a = d.action;
      if (a.type === 'play') {
        this.hintCard = a.card;
        toast(`Grandmaster suggests ${cs(a.card)}${d.samples ? ` <span style="opacity:.6">(${d.samples} simulated deals)</span>` : ''}`);
      } else if (a.type === 'pick' || a.type === 'pass') {
        toast(`Grandmaster would <b>${a.type}</b>.`);
      } else if (a.type === 'bury') {
        this.burySel = new Set(a.cards);
        toast(`Grandmaster would bury ${cs(a.cards[0])} ${cs(a.cards[1])}`);
      } else if (a.type === 'call') {
        toast(a.card ? `Grandmaster would call the ${cs(a.card)}` : 'Grandmaster would go alone!');
      }
      this.render();
    } finally {
      btn.disabled = false;
      btn.textContent = '💡 Hint';
    }
  }

  private showLastTrick(onClose?: () => void) {
    const s = this.s;
    if (!s || !s.tricks.length) { toast('No tricks played yet this hand.'); return; }
    const t = s.tricks[s.tricks.length - 1];
    const body = el('div');
    const row = el('div', 'last-trick');
    for (const p of t.plays) {
      const box = el('div', 'lt' + (p.seat === t.winner ? ' win' : ''));
      box.append(cardEl(p.card, { highlightTrump: this.settings.display.highlightTrump }));
      box.append(el('div', '', esc(this.name(p.seat)) + (p.seat === t.leader ? ' (led)' : '')));
      row.append(box);
    }
    body.append(row, el('p', '', `<b>${esc(this.name(t.winner))}</b> won ${t.points} points. Trick ${s.tricks.length} of 6.`));
    openModal({ title: 'Last trick', body, narrow: true, onClose, buttons: [{ label: 'Close', autofocus: true, onClick: () => {} }] });
  }

  // ------------------------------------------------------------------ rendering

  render() {
    if (!this.s) return;
    this.renderInfo();
    this.renderSeats();
    this.renderMe();
    this.renderBlind();
    this.renderSide();
    this.renderTracker();
  }

  private renderInfo() {
    const s = this.s!;
    const r = s.rules;
    const chips: string[] = [];
    chips.push(`<span class="chip">Hand <b>${this.session.handNo}</b></span>`);
    const mode = s.leasters ? 'Leasters' : r.partnerMode === 'calledAce' ? 'Called Ace' : r.partnerMode === 'jackOfDiamonds' ? 'Jack of Diamonds' : 'Picker alone';
    chips.push(`<span class="chip">${mode}</span>`);
    if (s.multiplier > 1) chips.push(`<span class="chip hot">×${s.multiplier} doubler</span>`);
    if (s.picker >= 0) chips.push(`<span class="chip">Picker <b>${esc(this.name(s.picker))}</b></span>`);
    if (s.phase === 'play' && !s.leasters && s.picker >= 0) {
      if (s.alone) chips.push('<span class="chip hot">Alone</span>');
      else if (s.called) chips.push(`<span class="chip">Called ${cs(s.called)}${s.partnerRevealed ? ` → <b>${esc(this.name(s.partner))}</b>` : ''}</span>`);
    }
    if (s.phase === 'play') chips.push(`<span class="chip">Trick <b>${Math.min(6, s.tricks.length + 1)}</b>/6</span>`);
    $('handInfo').innerHTML = chips.join('');
  }

  private badges(seat: number): string {
    const s = this.s!;
    const b: string[] = [];
    if (seat === s.dealer) b.push('<span class="badge dealer">Dealer</span>');
    if (seat === s.picker) b.push(`<span class="badge picker">${s.alone && s.phase === 'play' ? 'Picker · alone' : 'Picker'}</span>`);
    const revealedPartner = !s.alone && s.partner === seat && (s.partnerRevealed || seat === 0 || s.phase === 'done');
    if (revealedPartner && s.partner >= 0) b.push('<span class="badge partner">Partner</span>');
    if (s.phase === 'play' || s.phase === 'done') {
      const pts = this.settings.display.showPointsTaken ? ` · ${s.taken[seat]} pts` : '';
      if (s.trickCount[seat] || pts) b.push(`<span class="badge tricks">${s.trickCount[seat]} trick${s.trickCount[seat] === 1 ? '' : 's'}${pts}</span>`);
    }
    return b.join('');
  }

  private scoreHtml(seat: number) {
    const v = this.session.scores[seat];
    return `<span class="score ${v > 0 ? 'pos' : v < 0 ? 'neg' : ''}">${v > 0 ? '+' : ''}${v}</span>`;
  }

  renderSeats() {
    const s = this.s;
    if (!s) return;
    this.bar?.sync(s, this.thinking, !!this.humanResolve && s.turn === 0);
    const root = $('seats');
    for (let seat = 1; seat < NUM_PLAYERS; seat++) {
      let node = root.querySelector<HTMLElement>(`.seat.s${seat}`);
      if (!node) {
        node = el('div', `seat s${seat}`);
        node.innerHTML = `<div class="plate"><div class="avatar"></div><div class="who"><div class="name"></div><div class="lvl"></div></div><div class="sc"></div></div><div class="badges"></div><div class="minis"></div>`;
        root.append(node);
      }
      const opp = this.settings.opponents[seat - 1];
      node.classList.toggle('turn', s.turn === seat && s.phase !== 'done');
      const av = node.querySelector<HTMLElement>('.avatar')!;
      av.textContent = (opp.name.trim()[0] ?? '?').toUpperCase();
      av.style.background = AVATAR_COLORS[seat];
      node.querySelector('.name')!.innerHTML = esc(opp.name) + (this.thinking === seat ? '<span class="thinking"><i></i><i></i><i></i></span>' : '');
      node.querySelector('.lvl')!.textContent = presetLabel(opp.profile);
      node.querySelector('.sc')!.innerHTML = this.scoreHtml(seat);
      node.querySelector('.badges')!.innerHTML = this.badges(seat);
      const minis = node.querySelector<HTMLElement>('.minis')!;
      const n = s.hands[seat].length;
      if (minis.childElementCount !== n) {
        minis.innerHTML = '';
        for (let i = 0; i < n; i++) minis.append(backEl());
      }
    }
  }

  private setPrompt(html: string) {
    const bar = $('actionBar');
    bar.innerHTML = '';
    bar.append(el('div', 'prompt', html));
  }

  private renderMe() {
    const s = this.s!;
    const d = this.settings.display;
    const myTurn = !!this.humanResolve && s.turn === 0;
    $('me').classList.toggle('turn', myTurn);
    $('meInfo').innerHTML = `<div class="avatar" style="background:${AVATAR_COLORS[0]}">${esc((this.name(0)[0] ?? 'Y').toUpperCase())}</div>` +
      `<span class="name">${esc(this.name(0))}</span>${this.scoreHtml(0)}<span class="badges">${this.badges(0)}</span>`;

    // action bar
    const bar = $('actionBar');
    bar.innerHTML = '';
    const hand = sortHand(s.hands[0]);
    let legal: CardId[] = [];
    let mode: 'none' | 'play' | 'bury' = 'none';
    if (myTurn && s.phase === 'pick') {
      bar.append(el('div', 'prompt', `Pick up the blind?${s.multiplier > 1 ? ` <b>(×${s.multiplier})</b>` : ''}`));
      const pick = el('button', 'btn gold big', 'Pick');
      pick.onclick = () => this.act({ type: 'pick' });
      const pass = el('button', 'btn ghost big', canPass(s) ? 'Pass' : 'Dealer must pick');
      pass.disabled = !canPass(s);
      pass.onclick = () => this.act({ type: 'pass' });
      bar.append(pick, pass);
    } else if (myTurn && s.phase === 'bury') {
      mode = 'bury';
      const pts = sumPoints([...this.burySel]);
      bar.append(el('div', 'prompt', `Select <b>2 cards to bury</b> (${this.burySel.size}/2) — buried points count for you${this.burySel.size ? `: <b>${pts}</b>` : ''}`));
      const b = el('button', 'btn gold big', 'Bury');
      b.disabled = this.burySel.size !== 2;
      b.onclick = () => { const c = [...this.burySel] as [CardId, CardId]; this.act({ type: 'bury', cards: c }); };
      bar.append(b);
    } else if (myTurn && s.phase === 'call') {
      const opts = callOptions(s);
      bar.append(el('div', 'prompt', s.rules.partnerMode === 'calledAce' ? 'Call a partner ace:' : 'Choose:'));
      for (const o of opts) {
        const label = o === null ? 'Go alone' : o === 'JD' ? 'Partner: J♦' : `Call ${INFO[o].rank}${({ C: '♣', S: '♠', H: '♥', D: '♦' })[INFO[o].suit]} (${SUIT_NAME[INFO[o].suit]})`;
        const btn = el('button', `btn big ${o === null ? 'danger' : 'gold'}`, esc(label));
        btn.onclick = () => this.act({ type: 'call', card: o });
        bar.append(btn);
      }
    } else if (myTurn && s.phase === 'play') {
      mode = 'play';
      legal = legalPlays(s, 0);
      const led = s.trick.length ? INFO[s.trick[0].card].eff : null;
      const ledName = led === 'T' ? 'trump' : led ? SUIT_NAME[led] : '';
      let msg = s.trick.length === 0 ? 'Your lead' : `Your play — ${ledName} led`;
      if (s.leasters) msg += ' · <b>Leasters</b>: take the fewest points';
      bar.append(el('div', 'prompt', msg));
    } else if (s.phase !== 'done' && s.turn !== 0) {
      const what = s.phase === 'pick' ? 'to pick or pass' : s.phase === 'bury' ? 'to bury' : s.phase === 'call' ? 'to call' : '';
      bar.append(el('div', 'prompt', `Waiting for ${this.nameB(s.turn)} ${what}…`));
    }

    // hand
    const handEl = $('hand');
    handEl.innerHTML = '';
    hand.forEach((c, i) => {
      const ce = cardEl(c, { highlightTrump: d.highlightTrump });
      if (this.dealAnim) ce.style.animationDelay = `${i * 45}ms`;
      else ce.style.animation = 'none';
      if (this.freshBlind.includes(c)) ce.classList.add('fresh');
      if (mode === 'bury') {
        ce.classList.add('playable');
        if (this.burySel.has(c)) ce.classList.add('selected');
        ce.onclick = () => {
          if (this.burySel.has(c)) this.burySel.delete(c);
          else if (this.burySel.size < 2) this.burySel.add(c);
          else { const first = [...this.burySel][0]; this.burySel.delete(first); this.burySel.add(c); }
          this.render();
        };
      } else if (mode === 'play') {
        if (legal.includes(c)) {
          ce.classList.add('playable');
          ce.onclick = () => this.act({ type: 'play', card: c });
        } else if (d.showLegal) ce.classList.add('dim');
      }
      if (this.hintCard === c) { ce.classList.add('hinted'); ce.append(el('div', 'hint-tag', 'BEST')); }
      handEl.append(ce);
    });
    this.dealAnim = false;
  }

  private renderBlind() {
    const s = this.s!;
    const trick = $('trick');
    let b = trick.querySelector<HTMLElement>('.blind');
    const want = this.blindShown && s.phase === 'pick';
    if (want && !b) {
      b = el('div', 'blind');
      b.append(backEl(), backEl());
      b.append(el('div', 'blind-label', 'Blind'));
      trick.append(b);
    } else if (!want && b) {
      b.classList.add('taken');
      const bb = b;
      setTimeout(() => bb.remove(), 500);
    }
  }

  private addTrickCard(seat: number, c: CardId) {
    const ce = cardEl(c, { highlightTrump: this.settings.display.highlightTrump });
    ce.classList.add(`slot-${seat}`, `enter-${seat}`);
    ce.style.zIndex = String(this.trickEls.length + 1);
    $('trick').append(ce);
    this.trickEls.push(ce);
  }

  private clearTrick() {
    for (const e of this.trickEls) e.remove();
    this.trickEls = [];
    $('trick').querySelectorAll('.card:not(.blind .card)').forEach(e => e.remove());
  }

  private bubble(seat: number, text: string, ms = 1300) {
    if (this.bar) { this.bar.bubble(seat, text, ms * Math.max(this.sf, 0.5)); return; }
    const host = seat === 0 ? $('meInfo').parentElement! : $('seats').querySelector<HTMLElement>(`.seat.s${seat}`);
    if (!host) return;
    host.querySelector('.bubble')?.remove();
    const b = el('div', 'bubble', esc(text));
    if (seat === 0) { b.style.top = '-40px'; }
    host.append(b);
    setTimeout(() => { b.classList.add('fade'); setTimeout(() => b.remove(), 450); }, ms * Math.max(this.sf, 0.5));
  }

  private center(text: string, ms: number) {
    const c = $('centerMsg');
    c.textContent = text;
    c.classList.add('show');
    clearTimeout((c as any)._t);
    (c as any)._t = setTimeout(() => c.classList.remove('show'), ms * Math.max(this.sf, 0.5));
  }

  log(html: string, cls: string) {
    this.logLines.push({ html, cls });
    if (this.logLines.length > 600) this.logLines.splice(0, 100);
    if (this.sideTab === 'log') this.renderSide();
  }

  renderSide() {
    const body = $('sideBody');
    if (this.sideTab === 'log') {
      body.innerHTML = this.logLines.map(l => `<div class="log-line ${l.cls}">${l.html}</div>`).join('');
      body.scrollTop = body.scrollHeight;
    } else if (this.sideTab === 'scores') {
      const names = [0, 1, 2, 3, 4].map(i => esc(this.name(i).slice(0, 6)));
      const rows = this.session.history.slice().reverse().slice(0, 100).map(h =>
        `<tr><td title="${esc(h.note)}">#${h.hand}${h.kind === 'leasters' ? ' L' : ''}</td>${h.deltas.map((d, i) =>
          `<td class="${d > 0 ? 'score pos' : d < 0 ? 'score neg' : ''}"${i === h.picker && h.kind === 'normal' ? ' style="text-decoration:underline"' : ''}>${d > 0 ? '+' : ''}${d}</td>`).join('')}</tr>`).join('');
      body.innerHTML = `<table class="scores"><thead><tr><th>Hand</th>${names.map(n => `<th>${n}</th>`).join('')}</tr></thead><tbody>
        <tr class="total"><td>Total</td>${this.session.scores.map(v => `<td>${v > 0 ? '+' : ''}${v}</td>`).join('')}</tr>${rows}</tbody></table>
        <p style="color:var(--muted);font-size:12px">Underlined = picker. L = leasters.</p>`;
    } else {
      const st = this.stats;
      const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');
      body.innerHTML = `<div class="stat-grid">
        <div>Hands played</div><div>${st.hands}</div>
        <div>Net score (lifetime)</div><div>${st.net > 0 ? '+' : ''}${st.net}</div>
        <div>Avg per hand</div><div>${st.hands ? (st.net / st.hands).toFixed(2) : '—'}</div>
        <div>Picked</div><div>${st.picks} (${pct(st.picks, st.hands)})</div>
        <div>Won as picker</div><div>${pct(st.pickWins, st.picks)}</div>
        <div>Won as partner</div><div>${pct(st.partnerWins, st.partnerHands)}</div>
        <div>Won on defense</div><div>${pct(st.defenseWins, st.defenseHands)}</div>
        <div>Leasters won</div><div>${st.leastersWins}/${st.leasters}</div>
        <div>Best game total</div><div>${st.best}</div>
      </div><p><button class="btn ghost sm" id="resetStats">Reset stats</button></p>`;
      $('resetStats').onclick = () => {
        this.stats = { hands: 0, net: 0, picks: 0, pickWins: 0, partnerHands: 0, partnerWins: 0, defenseHands: 0, defenseWins: 0, leasters: 0, leastersWins: 0, best: 0 };
        saveStats(this.stats);
        this.renderSide();
      };
    }
  }

  private renderTracker() {
    const tr = $('tracker');
    const s = this.s!;
    if (!this.settings.display.trumpTracker) { tr.style.display = 'none'; return; }
    tr.style.display = '';
    const played = new Set<CardId>();
    for (const t of s.tricks) for (const p of t.plays) played.add(p.card);
    for (const p of s.trick) played.add(p.card);
    const mine = new Set(s.hands[0]);
    const out = TRUMP_ORDER.filter(c => !played.has(c) && !mine.has(c) && !(s.picker === 0 && s.buried.includes(c))).length;
    tr.innerHTML = `<h4>Trump tracker · ${out} still out</h4><div class="tlist">${TRUMP_ORDER.map(c =>
      `<span class="tcard ${INFO[c].suit === 'H' || INFO[c].suit === 'D' ? 'red' : ''} ${played.has(c) ? 'gone' : ''} ${mine.has(c) ? 'mine' : ''}">${INFO[c].rank}${({ C: '♣', S: '♠', H: '♥', D: '♦' })[INFO[c].suit]}</span>`).join('')}</div>`;
  }

  // ------------------------------------------------------------------ results

  private showResult(done: () => void) {
    const s = this.s!, r = s.result!;
    const body = el('div');
    const hl = this.settings.display.highlightTrump;
    const myDelta = r.deltas[0];
    let headline: string, sub: string;
    if (r.kind === 'leasters') {
      headline = r.leastersWinner === 0 ? 'You win leasters!' : r.leastersWinner >= 0 ? `${this.name(r.leastersWinner)} wins leasters` : 'Leasters tie';
      sub = r.note;
    } else {
      const mine = isPickerTeam(s, 0);
      const iWon = mine ? r.won : !r.won;
      headline = iWon ? 'You win!' : 'You lose';
      const team = s.alone ? `${this.name(s.picker)} went alone` : `${this.name(s.picker)} picked with ${this.name(s.partner)} (${s.called === 'JD' ? 'J♦' : cardName(s.called!)})`;
      sub = `${team}. ${r.won ? 'Picker team' : 'Defenders'} won${r.schwarz ? ' — schwarz!' : r.schneider ? ' — schneider!' : ''}.`;
    }
    body.innerHTML = `<div class="result-hero"><div class="big ${myDelta > 0 ? 'win' : myDelta < 0 ? 'lose' : ''}">${esc(headline)} <span style="font-size:22px">${myDelta > 0 ? '+' : ''}${myDelta}</span></div><div class="sub">${esc(sub)}</div></div>`;
    if (r.kind === 'normal') {
      const pk = r.pickerTeamPoints;
      body.insertAdjacentHTML('beforeend', `<div class="pointbar"><div class="pk" style="width:${(pk / 120) * 100}%">${pk}</div><div class="df">${r.defenderPoints}</div>
        <div class="mark" style="left:${(61 / 120) * 100}%"></div><div class="mark" style="left:${(31 / 120) * 100}%;opacity:.35"></div><div class="mark" style="left:${(91 / 120) * 100}%;opacity:.35"></div></div>
        <div class="pointbar-legend"><span>Picker side</span><span>61 to win · 91 schneider</span><span>Defenders</span></div>`);
    }
    const cards = el('div', 'result-cards');
    const grp = (label: string, cs2: CardId[]) => {
      const g = el('div', 'grp');
      g.append(el('div', 'lbl', label));
      const row = el('div', 'row');
      for (const c of cs2) { const ce = cardEl(c, { highlightTrump: hl }); ce.classList.add('mini-face'); row.append(ce); }
      g.append(row);
      return g;
    };
    if (r.kind === 'normal') {
      cards.append(grp(`Blind`, s.blind));
      cards.append(grp(`Buried · ${sumPoints(s.buried)} pts`, s.buried));
    } else {
      cards.append(grp(`Blind · ${sumPoints(s.blind)} pts (to last trick)`, s.blind));
    }
    body.append(cards);
    const tbl = el('table', 'deltas');
    const order = [0, 1, 2, 3, 4];
    tbl.innerHTML = order.map(i => {
      let role = '';
      if (r.kind === 'normal') role = i === s.picker ? (s.alone ? 'Picker (alone)' : 'Picker') : !s.alone && i === s.partner ? 'Partner' : 'Defender';
      const d = r.deltas[i];
      return `<tr><td><b>${esc(this.name(i))}</b> <span class="role">${role}</span></td><td class="role">${s.trickCount[i]} trick${s.trickCount[i] === 1 ? '' : 's'}</td><td>${r.finalPoints[i]} pts</td>
        <td class="score ${d > 0 ? 'pos' : d < 0 ? 'neg' : ''}">${d > 0 ? '+' : ''}${d}</td></tr>`;
    }).join('');
    body.append(tbl);
    openModal({
      title: `Hand ${this.session.handNo} result`, body, dismissable: false,
      buttons: [
        { label: 'Last trick', cls: 'ghost', onClick: () => this.showLastTrick(() => this.showResult(done)) },
        { label: 'Next hand ▸', cls: 'gold', autofocus: true, onClick: done },
      ],
    });
  }
}

function isPickerTeamOrMe(s: HandState, seat: number) {
  if (s.leasters) return seat === 0;
  if (s.picker < 0) return false;
  const known = s.partnerRevealed || s.partner === 0 || s.alone;
  const meTeam = isPickerTeam(s, 0);
  if (!known && seat !== 0 && seat !== s.picker) return false;
  return isPickerTeam(s, seat) === meTeam;
}

