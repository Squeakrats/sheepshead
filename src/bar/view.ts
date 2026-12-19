// The 3D tavern table view. The game logic stays in App; this only shows and narrates it.

import * as THREE from 'three';
import { CardId, INFO } from '../engine/cards';
import { HandState, NUM_PLAYERS, isPickerTeam } from '../engine/game';
import { Banter, BanterEvent, GermanLevel, PET_NAME, Persona, SEAT_PERSONA } from './banter';
import { Character, LOOKS } from './characters';
import { TABLE_Y, buildRoom } from './room';
import { Tweens, easeInOut } from './rig';
import { cardBackTex, cardFaceTex } from './textures';
import { SPEC, Voices, cardSnap, riffle, useAudio } from './voice';
import { BarAudio, Jukebox, Song } from './music';
import { Crowd, Patron } from './crowd';

const SEAT_R = 1.27;
const SLOT_R = 0.36;
const PILE_R = 0.66;
const TW = 0.26, TH = 0.364; // trick cards: oversized so they read from the couch
const TILT = 0.85;

export type Chatter = 'quiet' | 'normal' | 'chatty';

export interface BarOptions {
  name: (seat: number) => string;
  playerNamed: () => boolean;
  speed: () => number;
  fourColor: () => boolean;
  voice: () => boolean;
  german: () => GermanLevel;
  chatter: () => Chatter;
  /** Jukebox and bar noise level. */
  sound: () => 'off' | 'quiet' | 'normal';
  /** Background patrons, fights, the TV crowd. */
  barLife: () => boolean;
  /** Per-character voice picks by name ('' = automatic). */
  voiceChoices: () => Record<string, string>;
}

interface Speech { persona: Persona; seat: number; text: string; gloss?: string; lang: 'en' | 'de'; done?: () => void }

/** Angle around the table for a seat: 0 is the human (towards the camera), then clockwise. */
function seatDir(seat: number) {
  const a = -seat * (2 * Math.PI / NUM_PLAYERS);
  return new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
}

export class BarView {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.05, 40);
  private chars: (Character | null)[] = [];
  private bud: Character;
  private room = buildRoom();
  private tweens = new Tweens();
  private last = performance.now();
  private time = 0;
  private raf = 0;
  private trick: { seat: number; obj: THREE.Group }[] = [];
  private piles: THREE.Group[] = [];
  private blindObjs: THREE.Group[] = [];
  private buryPile: THREE.Group | null = null;
  private banter = new Banter();
  private voices = new Voices();
  private queue: Speech[] = [];
  private speaking = false;
  private lastSpeaker = -1;
  private humanTimer = 0;
  private turnSeat = -1;
  private thinkingSeat = -1;
  private humanTurn = false;
  private speakerSeat = -1;
  private dealing = false;
  private budAnchor: HTMLElement;
  private budSaidAt = 0;
  private resize: ResizeObserver;
  private disposed = false;
  readonly audio = new BarAudio();
  private jukebox = new Jukebox(this.audio);
  private crowd: Crowd | null = null;
  private crowdVoice = false;
  private nowPlayingEl: HTMLElement;
  private raycaster = new THREE.Raycaster();
  private unlockAudio = () => this.onFirstGesture();
  /** Pixels a bubble needs above a plate; less than this and it drops below instead. */
  private get roomAbove() { return document.body.classList.contains('size-tv') ? 230 : 160; }

  static create(host: HTMLElement, opts: BarOptions): BarView | null {
    try {
      return new BarView(host, opts);
    } catch (e) {
      console.warn('3D view unavailable', e);
      return null;
    }
  }

  private constructor(private host: HTMLElement, private opts: BarOptions) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    const cv = this.renderer.domElement;
    cv.className = 'bar-canvas';
    host.prepend(cv);

    this.scene.background = new THREE.Color('#120b07');
    this.scene.fog = new THREE.Fog('#120b07', 7, 14);
    this.scene.add(this.room.group);

    for (let seat = 0; seat < NUM_PLAYERS; seat++) {
      if (seat === 0) { this.chars.push(null); continue; }
      const c = new Character(LOOKS[SEAT_PERSONA[seat]]);
      c.place(seatDir(seat).multiplyScalar(SEAT_R), new THREE.Vector3(0, 0, 0));
      this.scene.add(c.root);
      this.chars.push(c);
    }
    this.bud = new Character(LOOKS.bud, { posture: 'stand' });
    this.bud.place(this.room.barSpot, new THREE.Vector3(0, 0, 0));
    this.bud.wipe(1e9);
    this.scene.add(this.bud.root);
    for (let seat = 0; seat < NUM_PLAYERS; seat++) {
      const p = new THREE.Group();
      p.position.copy(seatDir(seat).multiplyScalar(PILE_R)).setY(TABLE_Y + 0.003);
      this.scene.add(p);
      this.piles.push(p);
    }

    this.budAnchor = document.createElement('div');
    this.budAnchor.className = 'seat bud-anchor';
    document.getElementById('seats')!.append(this.budAnchor);

    this.nowPlayingEl = document.createElement('div');
    this.nowPlayingEl.className = 'now-playing';
    host.append(this.nowPlayingEl);
    useAudio(() => this.audio.ctx);
    // browsers only allow sound after a click or key press
    document.addEventListener('pointerdown', this.unlockAudio, true);
    document.addEventListener('keydown', this.unlockAudio, true);
    cv.addEventListener('click', e => this.onCanvasClick(e));
    cv.addEventListener('mousemove', e => { cv.style.cursor = this.hitJukebox(e) ? 'pointer' : ''; });

    this.voices.enabled = opts.voice();
    this.applySettings();
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(host);
    this.fit();
    this.loop();
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resize.disconnect();
    this.voices.hush();
    this.crowd?.dispose();
    this.jukebox.stop(0.2);
    this.audio.setLevels(0, 0);
    document.removeEventListener('pointerdown', this.unlockAudio, true);
    document.removeEventListener('keydown', this.unlockAudio, true);
    this.nowPlayingEl.remove();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.budAnchor.remove();
    document.querySelectorAll<HTMLElement>('#seats .seat').forEach(n => { n.style.left = ''; n.style.top = ''; });
  }

  // ------------------------------------------------------------------ frame

  private fit() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    this.camera.aspect = aspect;
    // Fit the table's width: wide, short windows zoom in instead of shrinking everything.
    const halfW = Math.atan(Math.tan((36 * Math.PI) / 180) / aspect);
    this.camera.fov = Math.min(54, Math.max(38, (2 * halfW * 180) / Math.PI));
    // Narrower screens step the camera back so the side players stay in frame.
    const back = aspect < 1.6 ? (1.6 - aspect) * 1.8 : 0;
    this.camera.position.set(0, 2.3 + back * 0.35, 2.9 + back);
    this.camera.lookAt(0, 0.75, -0.9);
    this.camera.updateProjectionMatrix();
  }

  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    // Real time (capped), so animations keep pace with the game even on a slow TV box.
    const dt = Math.min((now - this.last) / 1000, 0.25);
    this.last = now;
    this.time += dt;
    const t = this.time;
    this.tweens.update(dt);
    this.room.update(dt, t);
    this.aimHeads();
    for (const c of this.chars) c?.update(dt);
    this.bud.update(dt);
    this.crowd?.update(dt);
    this.renderer.render(this.scene, this.camera);
    this.placePlates();
    this.tickHumanTimer(dt);
  };

  private project(world: THREE.Vector3) {
    const v = world.clone().project(this.camera);
    return { x: (v.x + 1) / 2 * this.host.clientWidth, y: (1 - v.y) / 2 * this.host.clientHeight, behind: v.z > 1 };
  }

  private placePlates() {
    for (let seat = 1; seat < NUM_PLAYERS; seat++) {
      const node = document.querySelector<HTMLElement>(`#seats .seat.s${seat}`);
      const c = this.chars[seat];
      if (!node || !c) continue;
      const p = this.project(c.topOfHead());
      node.style.left = `${p.x}px`;
      node.style.top = `${p.y}px`;
      node.classList.toggle('low-room', p.y < this.roomAbove);
    }
    const top = this.bud.topOfHead();
    const p = this.project(top);
    this.budAnchor.style.left = `${p.x}px`;
    this.budAnchor.style.top = `${p.y}px`;
    this.budAnchor.classList.toggle('low-room', p.y < this.roomAbove * 0.6);
    for (const pa of this.crowd?.patrons ?? []) {
      const q = this.project(pa.char.topOfHead());
      pa.anchor.style.left = `${q.x}px`;
      pa.anchor.style.top = `${q.y}px`;
      pa.anchor.classList.toggle('low-room', q.y < this.roomAbove * 0.6);
    }
  }

  // ------------------------------------------------------------------ settings, sound, the crowd

  /** Installed voices, best first (for the settings screen). */
  voiceList(lang: 'en' | 'de') { return this.voices.list(lang).map(v => ({ name: v.name, lang: v.lang })); }
  voiceInUse(persona: Persona, lang: 'en' | 'de') { return this.voices.voiceFor(SPEC[persona], lang); }
  onVoicesLoaded(cb: () => void) { this.voices.onVoicesChanged = cb; }

  /** Play a sample line in a character's voice. */
  previewVoice(persona: Persona, lang: 'en' | 'de') {
    this.voices.setChoices(this.opts.voiceChoices());
    const line = lang === 'de'
      ? { text: 'Servus! Guad gspuit, gell? Prost!' }
      : this.banter.pick(persona === 'bud' ? 'greta' : persona, 'idle', 'off', this.vars({}, persona === 'bud' ? 5 : SEAT_PERSONA.indexOf(persona)));
    this.voices.preview(persona, persona === 'bud' && lang === 'en' ? 'Evenin\'! What\'ll it be? Fish fry\'s goin\' fast.' : line?.text ?? 'Ope!', lang);
  }

  /** Re-read settings (voices, sound level, bar life). */
  applySettings() {
    this.voices.setChoices(this.opts.voiceChoices());
    const lvl = this.opts.sound();
    this.audio.setLevels(lvl === 'off' ? 0 : lvl === 'quiet' ? 0.35 : 0.75, lvl === 'off' ? 0 : lvl === 'quiet' ? 0.3 : 0.6);
    if (lvl === 'off') { this.jukebox.stop(0.4); this.showNowPlaying(null, ''); }
    const life = this.opts.barLife();
    if (life && !this.crowd) {
      this.crowd = new Crowd(this.scene, this.room, this.audio, this.jukebox, this.bud, this.crowdHooks());
      this.crowd.start();
    } else if (!life && this.crowd) {
      this.crowd.dispose();
      this.crowd = null;
    }
  }

  private onFirstGesture() {
    const c = this.audio.unlock();
    if (!c || this.opts.sound() === 'off') return;
    this.audio.startMurmur();
    // with no patrons around to feed it, the jukebox just plays
    if (!this.crowd && !this.jukebox.current) this.playSong('the jukebox');
  }

  private playSong(by: string, song?: Song) {
    if (this.opts.sound() === 'off') return null;
    const s = this.crowd ? this.crowd.startSong(by, song) : this.jukebox.play(song, () => { this.showNowPlaying(null, ''); if (!this.crowd) setTimeout(() => this.playSong('the jukebox'), 15000); });
    if (s && !this.crowd) this.showNowPlaying(s, by);
    return s;
  }

  /** The jukebox lights up with what's playing. */
  private showNowPlaying(song: Song | null, by: string) {
    const el = this.nowPlayingEl;
    if (!song) { el.classList.remove('show'); return; }
    el.innerHTML = '';
    const a = document.createElement('div');
    a.className = 'np-title';
    a.textContent = `🎵 ${song.title}`;
    const b = document.createElement('div');
    b.className = 'np-artist';
    b.textContent = `${song.artist}${by === 'you' ? ' · your pick' : ''}`;
    el.append(a, b);
    el.classList.add('show');
    this.room.jukebox.light.intensity = 3;
  }

  private hitJukebox(e: MouseEvent) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    return this.raycaster.intersectObject(this.room.jukebox.mesh, true).length > 0;
  }

  private onCanvasClick(e: MouseEvent) {
    if (!this.hitJukebox(e)) return;
    this.audio.unlock();
    if (this.opts.sound() === 'off') { this.bubble(5, 'Sound\'s off, pal. Check the settings.', 2500); return; }
    if (this.crowd) this.crowd.playerPick();
    else { this.audio.jukeClunk(); this.playSong('you'); }
    if (this.chance(0.5)) this.say(this.randomAI(), 'jukebox');
  }

  private crowdHooks() {
    return {
      say: (p: Patron, text: string) => this.patronSay(p, text),
      budSay: (text: string) => this.sayText(5, text),
      react: (ev: 'tvScore' | 'tvGroan' | 'fight' | 'jukebox' | 'doorOpen') => this.react(ev),
      nowPlaying: (s: Song | null, by: string) => this.showNowPlaying(s, by),
      chatter: () => this.opts.chatter(),
      musicOn: () => this.opts.sound() !== 'off',
    };
  }

  /** A patron says something: always a bubble, sometimes out loud when the regulars are quiet. */
  private patronSay(p: Patron, text: string) {
    return new Promise<void>(resolve => {
      const voiced = this.opts.voice() && !this.speaking && !this.queue.length && !this.crowdVoice && Math.random() < 0.65;
      let b: HTMLElement | null = null;
      let done = false;
      const end = () => {
        if (done) return;
        done = true;
        p.char.stopTalking();
        if (voiced) { this.crowdVoice = false; this.pump(); }
        if (b) { const bb = b; setTimeout(() => this.fadeBubble(bb), 300); }
        resolve();
      };
      if (voiced) this.crowdVoice = true;
      const start = (ms: number) => {
        p.char.talk(ms + 3000);
        b = this.bubbleOn(p.anchor, text, ms + 5000, undefined, 'crowd');
      };
      if (voiced) this.voices.say(p.spec, text, 'en', start, end, 0.7);
      else { const ms = Math.max(1400, text.length * 60); start(ms); setTimeout(end, ms); }
      setTimeout(end, Math.max(4500, text.length * 140));
    });
  }

  /** The regulars react to the room. */
  private react(ev: 'tvScore' | 'tvGroan' | 'fight' | 'jukebox' | 'doorOpen') {
    const who = this.randomAI();
    if (ev === 'tvScore') for (const c of this.chars) if (c && Math.random() < 0.5) c.cheer();
    if (ev === 'tvGroan') this.chars[who]?.facepalm();
    if (ev === 'fight') for (const c of this.chars) c?.emote('surprised', 1500);
    const p = { tvScore: 0.7, tvGroan: 0.5, fight: 0.8, jukebox: 0.5, doorOpen: 0.45 }[ev];
    if (this.chance(p)) this.say(who, ev, {}, ev === 'fight' || ev === 'tvScore');
  }

  private aimHeads() {
    const camPos = this.camera.position.clone().setY(1.3);
    const center = new THREE.Vector3(0, TABLE_Y, 0);
    for (let seat = 1; seat < NUM_PLAYERS; seat++) {
      const c = this.chars[seat];
      if (!c) continue;
      let target: THREE.Vector3;
      if (this.speakerSeat >= 0 && this.speakerSeat !== seat) target = this.headOf(this.speakerSeat);
      else if (seat === this.thinkingSeat) target = c.leftHandWorld().add(new THREE.Vector3(0, 0.05, 0));
      else if (this.humanTurn) target = camPos;
      else if (this.trick.length) target = center;
      else if (this.turnSeat > 0 && this.turnSeat !== seat) target = this.headOf(this.turnSeat);
      else target = center;
      c.lookAt(target);
      c.thinking = seat === this.thinkingSeat;
    }
    this.bud.lookAt(this.speakerSeat >= 0 ? this.headOf(this.speakerSeat) : center.clone().setY(1.0));
  }

  private headOf(seat: number) {
    if (seat === 0) return this.camera.position.clone().setY(1.3);
    if (seat === 5) return this.bud.topOfHead().add(new THREE.Vector3(0, -0.2, 0));
    return this.chars[seat]!.topOfHead().add(new THREE.Vector3(0, -0.2, 0));
  }

  private sf() { return Math.max(this.opts.speed(), 0.25); }

  // ------------------------------------------------------------------ cards

  // Shared geometry and materials: cards come and go all night, so don't leak GPU memory.
  private cardGeo = new THREE.PlaneGeometry(TW, TH);
  private pileGeo = new THREE.PlaneGeometry(TW * 0.45, TH * 0.45);
  private backMat = new THREE.MeshStandardMaterial({ map: cardBackTex(), roughness: 0.55 });
  private faceMats = new Map<string, THREE.MeshBasicMaterial>();

  private faceMat(c: CardId) {
    const key = c + (this.opts.fourColor() ? '4' : '');
    let m = this.faceMats.get(key);
    // Faces are unlit so the lamp never washes them out: readability beats realism on a TV.
    if (!m) { m = new THREE.MeshBasicMaterial({ map: cardFaceTex(c, this.opts.fourColor()) }); this.faceMats.set(key, m); }
    return m;
  }

  private cardObj(c: CardId | null) {
    const g = new THREE.Group();
    const geo = this.cardGeo;
    const front = new THREE.Mesh(geo, c ? this.faceMat(c) : this.backMat);
    front.castShadow = true;
    front.receiveShadow = true;
    const back = new THREE.Mesh(geo, this.backMat);
    back.rotation.y = Math.PI;
    g.add(front, back);
    this.scene.add(g);
    return g;
  }

  /** Where a seat's cards come from: an AI's hand, or just below the camera for the human. */
  private handPos(seat: number) {
    if (seat === 0) return new THREE.Vector3(0, 1.4, 2.0);
    return this.chars[seat]!.leftHandWorld();
  }

  private slot(seat: number, idx: number) {
    const p = seatDir(seat).multiplyScalar(SLOT_R);
    p.y = TABLE_Y + Math.sin(TILT) * TH / 2 + 0.004 + idx * 0.002;
    return p;
  }

  private fly(obj: THREE.Object3D, to: THREE.Vector3, toRot: THREE.Euler, ms: number, arc = 0.25, toScale = 1) {
    const from = obj.position.clone();
    const q0 = obj.quaternion.clone();
    const q1 = new THREE.Quaternion().setFromEuler(toRot);
    const s0 = obj.scale.x;
    return this.tweens.run(ms / 1000, k => {
      const e = easeInOut(k);
      obj.position.lerpVectors(from, to, e);
      obj.position.y += Math.sin(Math.PI * e) * arc;
      obj.quaternion.slerpQuaternions(q0, q1, e);
      obj.scale.setScalar(s0 + (toScale - s0) * e);
    });
  }

  newHand(s: HandState) {
    for (const t of this.trick) this.scene.remove(t.obj);
    this.trick = [];
    for (const p of this.piles) p.clear();
    for (const b of this.blindObjs) this.scene.remove(b);
    this.blindObjs = [];
    if (this.buryPile) { this.scene.remove(this.buryPile); this.buryPile = null; }
    this.humanTurn = false;
    // the deal: two at a time around the table, three rounds, blind after the first
    this.dealing = true;
    for (const c of this.chars) c?.setCards(0);
    const dealerPos = s.dealer === 0 ? new THREE.Vector3(0, TABLE_Y + 0.1, 0.8) : this.chars[s.dealer]!.rightHandWorld();
    if (s.dealer > 0) this.chars[s.dealer]!.reach(new THREE.Vector3(0, TABLE_Y + 0.1, 0), 900 * this.sf());
    const counts = [0, 0, 0, 0, 0];
    let delay = 0;
    const step = 55 * this.sf();
    riffle(this.opts.voice() ? 0.4 : 0.25);
    for (let round = 0; round < 3; round++) {
      for (let k = 1; k <= NUM_PLAYERS; k++) {
        const seat = (s.dealer + k) % NUM_PLAYERS;
        const d = delay;
        setTimeout(() => this.dealOne(dealerPos, seat, counts), d);
        delay += step;
      }
      if (round === 0) {
        const d = delay;
        setTimeout(() => this.placeBlind(dealerPos), d);
        delay += step;
      }
    }
    setTimeout(() => { this.dealing = false; }, delay + 400 * this.sf());
  }

  private dealOne(from: THREE.Vector3, seat: number, counts: number[]) {
    if (this.disposed) return;
    const o = this.cardObj(null);
    o.position.copy(from);
    o.rotation.set(-Math.PI / 2, 0, 0);
    o.scale.setScalar(0.6);
    const to = this.handPos(seat);
    this.fly(o, to, new THREE.Euler(-Math.PI / 2, 0, Math.random()), 260 * this.sf(), 0.12, 0.5).then(() => {
      this.scene.remove(o);
      counts[seat] += 2;
      this.chars[seat]?.setCards(counts[seat]);
    });
  }

  private placeBlind(from: THREE.Vector3) {
    for (let i = 0; i < 2; i++) {
      const o = this.cardObj(null);
      o.position.copy(from);
      o.rotation.set(-Math.PI / 2, 0, 0);
      this.blindObjs.push(o);
      this.fly(o, new THREE.Vector3(-0.07 + i * 0.14, TABLE_Y + 0.004 + i * 0.002, 0), new THREE.Euler(-Math.PI / 2, 0, (i - 0.5) * 0.2), 260 * this.sf(), 0.1);
    }
  }

  pickUp(seat: number) {
    const to = this.handPos(seat);
    for (const o of this.blindObjs) {
      this.fly(o, to, new THREE.Euler(-Math.PI / 2, 0, 0), 380 * this.sf(), 0.2, 0.5).then(() => this.scene.remove(o));
    }
    this.blindObjs = [];
    if (seat > 0) this.chars[seat]!.reach(new THREE.Vector3(0, TABLE_Y + 0.05, 0), 420 * this.sf());
  }

  /** Leasters / doubler: the blind just goes away (it's added to the last trick). */
  clearBlind() {
    for (const o of this.blindObjs) this.fly(o, new THREE.Vector3(0, TABLE_Y + 0.004, -0.05), new THREE.Euler(-Math.PI / 2, 0, 0), 300 * this.sf(), 0.05);
  }

  bury(seat: number) {
    const pile = new THREE.Group();
    this.buryPile = pile;
    this.scene.add(pile);
    const spot = seatDir(seat).multiplyScalar(PILE_R).add(seatDir(seat + 1).multiplyScalar(0.15)).setY(TABLE_Y + 0.003);
    for (let i = 0; i < 2; i++) {
      const o = this.cardObj(null);
      o.position.copy(this.handPos(seat));
      o.scale.setScalar(0.5);
      this.fly(o, spot.clone().setY(TABLE_Y + 0.004 + i * 0.003), new THREE.Euler(-Math.PI / 2, 0, 0.3 + i * 0.4), 340 * this.sf(), 0.1, 0.6);
    }
    if (seat > 0) this.chars[seat]!.reach(spot, 380 * this.sf());
  }

  playCard(seat: number, card: CardId) {
    const o = this.cardObj(card);
    const start = seat === 0 ? new THREE.Vector3(0, 1.3, 1.95) : this.chars[seat]!.rightHandWorld();
    o.position.copy(start);
    o.rotation.set(-Math.PI / 2 + 1.2, 0, 0);
    o.scale.setScalar(0.5);
    const idx = this.trick.length;
    this.trick.push({ seat, obj: o });
    const to = this.slot(seat, idx);
    const jitter = (Math.random() - 0.5) * 0.25;
    const ms = 340 * this.sf();
    if (seat > 0) this.chars[seat]!.reach(to, ms);
    this.fly(o, to, new THREE.Euler(-Math.PI / 2 + TILT, 0, jitter), ms, 0.18, 1).then(() => cardSnap(0.5, INFO[card].rank === 'Q'));
    // slapping down a queen deserves a little bounce
    if (INFO[card].rank === 'Q' && seat > 0) setTimeout(() => this.chars[seat]?.emote('smug', 1800), ms);
  }

  trickWon(winner: number) {
    const w = this.trick.find(t => t.seat === winner);
    if (!w) return;
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(TW * 1.12, TH * 1.1), new THREE.MeshBasicMaterial({ color: '#ffd76a', toneMapped: false }));
    glow.position.z = -0.002;
    w.obj.add(glow);
    this.tweens.add(0.4, k => w.obj.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.12));
  }

  sweepTrick(winner: number) {
    const pile = this.piles[winner];
    const base = pile.children.length;
    const dir = seatDir(winner);
    this.trick.forEach((t, i) => {
      const local = new THREE.Vector3((i - 2) * 0.004, 0.003 * (base + i), 0);
      const world = pile.localToWorld(local.clone());
      this.fly(t.obj, world, new THREE.Euler(-Math.PI / 2, 0, Math.atan2(dir.x, dir.z) + i * 0.05), 380 * this.sf(), 0.12, 0.45).then(() => {
        this.scene.remove(t.obj);
        const back = new THREE.Mesh(this.pileGeo, this.backMat);
        back.rotation.set(-Math.PI / 2, 0, Math.atan2(dir.x, dir.z) + (base + i) * 0.07);
        back.position.copy(local);
        back.receiveShadow = true;
        pile.add(back);
      });
    });
    if (winner > 0) this.chars[winner]!.reach(new THREE.Vector3(0, TABLE_Y + 0.05, 0), 380 * this.sf());
    this.trick = [];
    cardSnap(0.35);
  }

  // ------------------------------------------------------------------ state

  sync(s: HandState, thinking: number, humanTurn: boolean) {
    this.turnSeat = s.phase === 'done' ? -1 : s.turn;
    this.thinkingSeat = thinking;
    if (humanTurn !== this.humanTurn) {
      this.humanTurn = humanTurn;
      this.humanTimer = 0;
    }
    if (!this.dealing) for (let seat = 1; seat < NUM_PLAYERS; seat++) this.chars[seat]!.setCards(s.hands[seat].length);
    if (s.phase !== 'pick' && this.blindObjs.length && s.leasters) { this.clearBlind(); this.blindObjs = []; }
  }

  private tickHumanTimer(dt: number) {
    if (!this.humanTurn) return;
    this.humanTimer += dt;
    const patience = this.opts.chatter() === 'chatty' ? 12 : this.opts.chatter() === 'normal' ? 20 : 40;
    if (this.humanTimer > patience) {
      this.humanTimer = -patience * 0.6; // nag again later, but not right away
      this.say(this.randomAI(), 'humanSlow', {}, true);
    }
  }

  // ------------------------------------------------------------------ talk

  setVoice(on: boolean) {
    this.voices.enabled = on;
    if (!on) this.voices.hush();
  }

  private chance(p: number) {
    const k = { quiet: 0.35, normal: 1, chatty: 1.7 }[this.opts.chatter()];
    return Math.random() < Math.min(1, p * k);
  }

  private randomAI(except: number[] = []) {
    const pool = [1, 2, 3, 4].filter(s => !except.includes(s) && s !== this.lastSpeaker);
    return pool[Math.floor(Math.random() * pool.length)] ?? 1;
  }

  private vars(extra: Record<string, string>, seat: number): Record<string, string> {
    const persona = seat === 5 ? 'bud' : SEAT_PERSONA[seat];
    const you = this.opts.playerNamed() ? this.opts.name(0) : PET_NAME[persona];
    const fix = (v: string | undefined) => (v === undefined ? v : v === '__you__' ? you : v);
    const out: Record<string, string> = { you };
    for (const [k, v] of Object.entries(extra)) out[k] = fix(v) ?? '';
    return out;
  }

  /** Queue a line for a seat (1–4, or 5 for the bartender). Returns true if it will be said. */
  say(seat: number, ev: BanterEvent, extra: Record<string, string> = {}, priority = false): boolean {
    if (seat === 0) return false;
    const persona: Persona = seat === 5 ? 'bud' : SEAT_PERSONA[seat];
    const line = this.banter.pick(persona, ev, this.opts.german(), this.vars(extra, seat));
    if (!line) return false;
    if (!priority && (this.speaking || this.queue.length)) return false;
    if (priority && this.queue.length > 1) this.queue.splice(1);
    this.queue.push({ persona, seat, text: line.text, gloss: line.de, lang: line.de ? 'de' : 'en' });
    this.pump();
    return true;
  }

  /** Say a specific line (not from the banter pools). Resolves once it's been said. */
  sayText(seat: number, text: string, gloss?: string) {
    return new Promise<void>(resolve => {
      const persona: Persona = seat === 5 ? 'bud' : SEAT_PERSONA[seat];
      if (this.queue.length > 2) { resolve(); return; }
      this.queue.push({ persona, seat, text, gloss, lang: gloss ? 'de' : 'en', done: resolve });
      this.pump();
    });
  }

  private pump() {
    if (this.speaking || this.crowdVoice || !this.queue.length || this.disposed) return;
    const sp = this.queue.shift()!;
    this.speaking = true;
    this.lastSpeaker = sp.seat;
    const who = sp.seat === 5 ? this.bud : this.chars[sp.seat]!;
    let bubble: HTMLElement | null = null;
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      who.stopTalking();
      if (this.speakerSeat === sp.seat) this.speakerSeat = -1;
      if (bubble) { const b = bubble; setTimeout(() => this.fadeBubble(b), 350); }
      sp.done?.();
      setTimeout(() => { this.speaking = false; this.pump(); }, 250);
    };
    this.voices.say(sp.persona, sp.text, sp.lang, ms => {
      if (ended) return;
      this.speakerSeat = sp.seat;
      who.talk(ms + 4000);
      bubble = this.bubble(sp.seat, sp.text, ms + 6000, sp.gloss);
    }, end);
    // never get stuck if a speech engine forgets to finish
    setTimeout(end, Math.max(4000, sp.text.length * 140));
  }

  /** A speech bubble over a seat's head (seat 5 is the bartender). */
  bubble(seat: number, text: string, ms: number, gloss?: string): HTMLElement | null {
    const host = seat === 0 ? document.getElementById('me') : seat === 5 ? this.budAnchor : document.querySelector<HTMLElement>(`#seats .seat.s${seat}`);
    if (!host) return null;
    return this.bubbleOn(host, text, ms, gloss, seat === 0 ? 'me-bubble' : seat === 5 ? 'crowd' : '');
  }

  private bubbleOn(host: HTMLElement, text: string, ms: number, gloss?: string, cls = ''): HTMLElement {
    host.querySelector(':scope > .bubble')?.remove();
    const b = document.createElement('div');
    b.className = 'bubble' + (cls ? ` ${cls}` : '');
    b.textContent = text;
    if (gloss) {
      const g = document.createElement('div');
      g.className = 'gloss';
      g.textContent = gloss;
      b.append(g);
    }
    host.append(b);
    setTimeout(() => this.fadeBubble(b), ms);
    return b;
  }

  private fadeBubble(b: HTMLElement) {
    if (!b.isConnected) return;
    b.classList.add('fade');
    setTimeout(() => b.remove(), 450);
  }

  // ------------------------------------------------------------------ narrated game events

  private n(seat: number) { return seat === 0 ? '__you__' : this.opts.name(seat); }

  onDeal(s: HandState) {
    const now = performance.now();
    if (now - this.budSaidAt > 90_000 && this.chance(0.25)) {
      this.budSaidAt = now;
      this.say(5, 'barkeep');
      return;
    }
    if (this.chance(0.18)) { this.say(this.randomAI(), 'idle'); return; }
    if (s.dealer > 0 && this.chance(0.45)) this.say(s.dealer, 'deal');
  }

  /** Returns true when the actor spoke a line, so App can skip its plain "Pass" bubble. */
  onPick(seat: number) {
    for (let i = 1; i < NUM_PLAYERS; i++) if (i !== seat) this.chars[i]?.emote('surprised', 900);
    this.pickUp(seat);
    if (seat === 0) { if (this.chance(0.75)) this.say(this.randomAI(), 'humanPicks', {}, true); return false; }
    const spoke = this.chance(0.75) && this.say(seat, 'pick', {}, true);
    if (this.chance(0.25)) this.say(this.randomAI([seat]), 'pickOther', { picker: this.n(seat) });
    return spoke;
  }

  onPass(seat: number) {
    if (seat === 0) return false;
    return this.chance(0.4) && this.say(seat, 'pass');
  }

  onCall(seat: number, card: CardId | null) {
    if (seat === 0) return false;
    if (card === 'JD') return this.chance(0.6) && this.say(seat, 'callJD', {}, true);
    if (card === null) { this.chars[seat]?.emote('smug', 2500); return this.chance(0.9) && this.say(seat, 'aloneJD', {}, true); }
    return false;
  }

  onLeasters() { this.say(this.randomAI(), 'leasters', {}, true); }
  onDoubler() { this.say(this.randomAI(), 'doubler', {}, true); }

  onPlay(seat: number, card: CardId) {
    this.playCard(seat, card);
    if (seat > 0 && (card === 'QC' || card === 'QS') && this.chance(0.5)) this.say(seat, 'bigTrump');
  }

  onPartnerRevealed(partner: number) {
    if (partner > 0 && this.chance(0.7)) { this.chars[partner]!.emote('smug', 2000); this.say(partner, 'partnerReveal', {}, true); return; }
    if (this.chance(0.6)) this.say(this.randomAI([partner]), 'partnerRevealOther', { name: this.n(partner) });
  }

  onTrick(s: HandState, winner: number, points: number) {
    this.trickWon(winner);
    const big = points >= 20;
    const w = this.chars[winner];
    if (w) {
      if (big) w.cheer(); else w.emote('happy', 1500);
      if (this.chance(big ? 0.6 : 0.2)) this.say(winner, big ? 'bigTrick' : 'winTrick', {}, big);
    } else if (big && this.chance(0.55)) {
      this.say(this.randomAI(), 'humanBigTrick', {}, true);
    }
    // the biggest loser at the table sulks a bit
    if (big) {
      const t = s.tricks[s.tricks.length - 1];
      const sad = t.plays.filter(p => p.seat !== winner && p.seat > 0 && INFO[p.card].points >= 10 && (s.leasters || !sameTeam(s, p.seat, winner)));
      for (const p of sad) this.chars[p.seat]?.facepalm();
    }
  }

  onHandOver(s: HandState) {
    const r = s.result;
    if (!r || r.kind === 'doubler') return;
    const won = (seat: number) => (r.kind === 'leasters' ? seat === r.leastersWinner : isPickerTeam(s, seat) === r.won);
    const winners = [1, 2, 3, 4].filter(won);
    const losers = [1, 2, 3, 4].filter(x => !won(x));
    for (const x of winners) this.chars[x]!.cheer();
    for (const x of losers) this.chars[x]!.facepalm();
    const pick = (a: number[]) => a[Math.floor(Math.random() * a.length)];
    const bumped = r.kind === 'normal' && !r.won;
    if (r.kind === 'normal' && (r.schwarz || r.schneider) && winners.length) this.say(pick(winners), r.schwarz ? 'schwarz' : 'schneider', {}, true);
    else if (bumped && winners.length) this.say(pick(winners), 'pickerBumped', {}, true);
    else if (winners.length) this.say(pick(winners), 'handWin', {}, true);
    if (losers.length && this.chance(0.7)) this.say(pick(losers), 'handLose', {}, true);
  }
}

function sameTeam(s: HandState, a: number, b: number) {
  if (s.picker < 0) return false;
  return isPickerTeam(s, a) === isPickerTeam(s, b);
}
