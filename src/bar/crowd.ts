// The rest of the Squeaky Curd Tavern: patrons who come and go, sit at the bar, throw darts,
// feed the jukebox, yell at the TV and now and then get thrown out for shoving.

import * as THREE from 'three';
import { BUD_ENTER, BUD_FIGHT, BUD_ORDER, CROWD, CrowdEvent, FIGHTS } from './banter';
import { Character, randomLook } from './characters';
import { BarAudio, Jukebox, Song } from './music';
import type { Room } from './room';
import type { VoiceSpec } from './voice';

export type Chatter = 'quiet' | 'normal' | 'chatty';

export interface CrowdHooks {
  /** Show (and maybe voice) a patron's line; resolves when it's been said. */
  say(p: Patron, text: string): Promise<void>;
  budSay(text: string): Promise<void>;
  /** Let the regulars at the card table comment on what just happened. */
  react(ev: 'tvScore' | 'tvGroan' | 'fight' | 'jukebox' | 'doorOpen'): void;
  nowPlaying(song: Song | null, by: string): void;
  chatter(): Chatter;
  /** Whether the music is allowed to play at all. */
  musicOn(): boolean;
}

class Stop extends Error {}

let nextId = 1;

export class Patron {
  readonly id = nextId++;
  readonly char: Character;
  readonly anchor: HTMLElement;
  readonly spec: VoiceSpec;
  stool = -1;
  role: 'barfly' | 'darts' | 'hangout' = 'barfly';
  arrived = 0;
  /** Set when the director wants this patron for something (a fight). */
  claimed = false;
  gone = false;

  constructor(seed: number) {
    let s = seed;
    const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const look = randomLook(r);
    this.char = new Character(look, { posture: 'stand', chair: false, shadows: false });
    this.char.carryDrink = true;
    const female = look.hairStyle === 'curls' || look.hairStyle === 'braids' || !!look.lipstick;
    this.spec = { id: `patron${this.id}`, female, pitch: (female ? 1.05 : 0.8) + r() * 0.3, rate: 0.92 + r() * 0.2 };
    this.anchor = document.createElement('div');
    this.anchor.className = 'seat patron-anchor';
  }
}

export class Crowd {
  patrons: Patron[] = [];
  private stools: (Patron | null)[];
  private disposed = false;
  private quietSince = performance.now();
  private fightAt = performance.now() + this.fightGap();

  constructor(
    private scene: THREE.Scene,
    private room: Room,
    private audio: BarAudio,
    private jukebox: Jukebox,
    private bud: Character,
    private hooks: CrowdHooks,
  ) {
    this.stools = room.stools.map(() => null);
    room.tv.onScore = team => this.onTV(team);
  }

  // ------------------------------------------------------------------ lifecycle

  start() {
    // a few regulars-of-the-regulars are already here when you walk in
    const seats = [0, 2, 4].sort(() => Math.random() - 0.5);
    for (let i = 0; i < 3; i++) this.spawn(seats[i]);
    this.spawnDarts();
    this.direct().catch(e => { if (!(e instanceof Stop)) console.warn(e); });
  }

  dispose() {
    this.disposed = true;
    this.jukebox.stop(0.2);
    for (const p of this.patrons) { this.scene.remove(p.char.root); p.anchor.remove(); }
    this.patrons = [];
    this.room.tv.onScore = null;
  }

  update(dt: number) {
    for (const p of this.patrons) p.char.update(dt);
    this.audio.setCrowd(0.25 + this.patrons.length * 0.12);
  }

  private sleep(ms: number) {
    return new Promise<void>((res, rej) => setTimeout(() => (this.disposed ? rej(new Stop()) : res()), ms));
  }

  private live() { if (this.disposed) throw new Stop(); }

  private rand(a: number, b: number) { return a + Math.random() * (b - a); }

  private chatterK() { return { quiet: 0.45, normal: 1, chatty: 1.8 }[this.hooks.chatter()]; }

  private fightGap() {
    // (runs once during field setup, before hooks exist)
    const k = (this.hooks as CrowdHooks | undefined) ? this.chatterK() : 1;
    return this.rand(150_000, 320_000) / k;
  }

  // ------------------------------------------------------------------ the director

  private async direct() {
    await this.sleep(4000);
    for (;;) {
      this.live();
      await this.sleep(this.rand(2500, 5000));
      const now = performance.now();
      const target = { quiet: 3, normal: 4, chatty: 6 }[this.hooks.chatter()];
      // music: when the jukebox goes quiet, somebody feeds it a quarter
      if (!this.jukebox.current && this.audio.ready && this.hooks.musicOn() && now - this.quietSince > this.rand(6000, 25000)) {
        const p = this.pickIdle();
        if (p) { this.quietSince = now + 60_000; void this.feedJukebox(p); continue; }
      }
      if (now > this.fightAt) {
        this.fightAt = now + this.fightGap();
        const a = this.pickIdle('barfly'), b = a && this.pickIdle('barfly', [a]);
        if (a && b) { void this.fight(a, b); continue; }
      }
      if (this.patrons.length < target && Math.random() < 0.35) { void this.arrive(); continue; }
      if (this.patrons.length > 2 && Math.random() < 0.08) {
        const p = this.pickIdle();
        if (p && now - p.arrived > 120_000) { void this.leave(p); continue; }
      }
    }
  }

  private pickIdle(role?: Patron['role'], not: Patron[] = []) {
    // the dart player is busy throwing unless specifically asked for
    const pool = this.patrons.filter(p => !p.claimed && !p.gone && !p.char.walking && (role ? p.role === role : p.role !== 'darts') && !not.includes(p));
    return pool[Math.floor(Math.random() * pool.length)] ?? null;
  }

  // ------------------------------------------------------------------ people

  private add(p: Patron) {
    this.patrons.push(p);
    this.scene.add(p.char.root);
    document.getElementById('seats')?.append(p.anchor);
    p.arrived = performance.now();
  }

  private remove(p: Patron) {
    p.gone = true;
    if (p.stool >= 0) this.stools[p.stool] = null;
    this.scene.remove(p.char.root);
    p.anchor.remove();
    this.patrons = this.patrons.filter(x => x !== p);
  }

  /** Put someone straight onto a stool (used at start). */
  private spawn(stool: number) {
    const p = new Patron(Math.floor(Math.random() * 1e9));
    this.add(p);
    this.seatAt(p, stool);
    void this.barflyLife(p);
    return p;
  }

  private seatAt(p: Patron, stool: number) {
    const pos = this.room.stools[stool];
    p.stool = stool;
    p.role = 'barfly';
    this.stools[stool] = p;
    p.char.place(pos.clone(), pos.clone().add(new THREE.Vector3(0, 0, -1)));
    p.char.setPosture('stool');
    p.char.carryDrink = false;
    p.char.setDrinkHome(new THREE.Vector3(0.16, this.room.barTopY, 0.45));
  }

  private spawnDarts() {
    const p = new Patron(Math.floor(Math.random() * 1e9));
    p.role = 'darts';
    this.add(p);
    p.char.place(this.room.darts.spot.clone(), this.room.darts.board.clone().setY(0));
    void this.dartsLife(p);
  }

  private aisle(x: number) { return new THREE.Vector3(x, 0, this.room.aisleZ); }

  private async walk(p: Patron, pts: THREE.Vector3[]) {
    p.char.carryDrink = true;
    await p.char.walk(pts);
    this.live();
  }

  /** Off the stool and into the aisle. */
  private async getUp(p: Patron) {
    if (p.stool >= 0) {
      const s = this.room.stools[p.stool];
      this.stools[p.stool] = null;
      p.stool = -1;
      p.char.setPosture('stand');
      await this.sleep(400);
      await this.walk(p, [this.aisle(s.x)]);
    }
  }

  private async arrive() {
    const p = new Patron(Math.floor(Math.random() * 1e9));
    const d = this.room.door;
    this.add(p);
    p.claimed = true;
    p.char.place(d.outside.clone(), d.inside.clone());
    d.open();
    this.audio.doorBell();
    await this.sleep(350);
    await this.walk(p, [d.inside.clone()]);
    d.close();
    p.char.wave();
    await this.hooks.say(p, this.line('enter'));
    if (Math.random() < 0.5) this.hooks.react('doorOpen');
    else if (Math.random() < 0.5) void this.hooks.budSay(this.pick(BUD_ENTER));
    const free = this.stools.map((s, i) => (s ? -1 : i)).filter(i => i >= 0);
    if (free.length) {
      const i = free[Math.floor(Math.random() * free.length)];
      const s = this.room.stools[i];
      this.stools[i] = p; // reserve it
      await this.walk(p, [this.aisle(-3.3), this.aisle(s.x), s.clone()]);
      this.stools[i] = null;
      this.seatAt(p, i);
      p.claimed = false;
      void this.barflyLife(p);
    } else {
      const spot = this.pick(this.room.hangouts);
      p.role = 'hangout';
      await this.walk(p, [this.aisle(-3.3), this.aisle(spot.x), spot.clone()]);
      p.char.face(new THREE.Vector3(0, 0, -1.5));
      p.claimed = false;
      void this.hangoutLife(p);
    }
  }

  /** The Wisconsin long goodbye: three tries before anyone actually leaves. */
  private async leave(p: Patron) {
    p.claimed = true;
    const d = this.room.door;
    await this.getUp(p);
    await this.walk(p, [this.aisle(-3.3), d.inside.clone()]);
    p.char.face(new THREE.Vector3(-1, 0, -2.5));
    await this.hooks.say(p, this.line('goodbye'));
    await this.sleep(this.rand(1200, 2500));
    await this.hooks.say(p, this.line('goodbye2'));
    await this.sleep(this.rand(1500, 3000));
    p.char.wave(2200);
    await this.hooks.say(p, this.line('goodbye3'));
    d.open();
    this.audio.doorBell();
    await this.walk(p, [d.outside.clone()]);
    d.close();
    this.remove(p);
  }

  // ------------------------------------------------------------------ routines

  private async barflyLife(p: Patron) {
    try {
      while (!p.gone) {
        await this.sleep(this.rand(5000, 16000) / this.chatterK());
        if (p.claimed || p.gone || p.stool < 0) { if (p.gone) return; continue; }
        const roll = Math.random();
        if (roll < 0.3) p.char.sip();
        else if (roll < 0.55) {
          // chat with whoever's next to you, or Bud
          const nb = this.stools[p.stool - 1] ?? this.stools[p.stool + 1];
          p.char.lookAt(nb ? nb.char.topOfHead() : this.bud.topOfHead());
          if (nb) nb.char.lookAt(p.char.topOfHead());
          await this.hooks.say(p, this.line('chat'));
          if (nb && Math.random() < 0.5) { p.char.emote('happy', 1500); nb.char.emote('happy', 1500); }
        } else if (roll < 0.7) {
          p.char.lookAt(this.bud.topOfHead());
          await this.hooks.say(p, this.line('order'));
          this.bud.point(800);
          await this.hooks.budSay(this.pick(BUD_ORDER));
          this.audio.clink();
        } else if (roll < 0.85) {
          // watch the game a while
          p.char.lookAt(this.room.tv.mesh.getWorldPosition(new THREE.Vector3()));
        } else {
          p.char.lookAt(new THREE.Vector3(0, 1.2, 0)); // what's going on at the card table?
        }
      }
    } catch (e) { if (!(e instanceof Stop)) console.warn(e); }
  }

  private async hangoutLife(p: Patron) {
    try {
      while (!p.gone) {
        await this.sleep(this.rand(6000, 15000) / this.chatterK());
        if (p.claimed || p.gone) { if (p.gone) return; continue; }
        const other = this.patrons.find(x => x !== p && x.role === 'hangout');
        if (other) { p.char.lookAt(other.char.topOfHead()); await this.hooks.say(p, this.line('chat')); }
        else p.char.sip();
        // grab a stool if one opens up
        const free = this.stools.findIndex(s => !s);
        if (free >= 0 && Math.random() < 0.4) {
          p.claimed = true;
          this.stools[free] = p;
          const s = this.room.stools[free];
          await this.walk(p, [this.aisle(p.char.root.position.x), this.aisle(s.x), s.clone()]);
          this.stools[free] = null;
          this.seatAt(p, free);
          p.claimed = false;
          return this.barflyLife(p);
        }
      }
    } catch (e) { if (!(e instanceof Stop)) console.warn(e); }
  }

  private async dartsLife(p: Patron) {
    const dz = this.room.darts;
    try {
      while (!p.gone) {
        await this.sleep(this.rand(2500, 6000));
        if (p.claimed) continue;
        p.char.face(dz.board.clone().setY(0));
        for (let i = 0; i < 3; i++) {
          p.char.throwDart();
          await this.sleep(380);
          dz.stick(i);
          this.audio.thunk();
          await this.sleep(this.rand(900, 1500));
        }
        if (Math.random() < 0.35) await this.hooks.say(p, this.line(Math.random() < 0.6 ? 'darts' : 'dartsBad'));
        else if (Math.random() < 0.3) p.char.cheer();
        await this.sleep(800);
        await this.walk(p, [dz.board.clone().setY(0).add(new THREE.Vector3(-0.45, 0, 0))]);
        dz.clear();
        await this.walk(p, [dz.spot.clone()]);
        if (Math.random() < 0.3) p.char.sip();
      }
    } catch (e) { if (!(e instanceof Stop)) console.warn(e); }
  }

  /** Walk to the jukebox, drop a quarter, pick a song. */
  private async feedJukebox(p: Patron) {
    p.claimed = true;
    const j = this.room.jukebox;
    const home = p.char.root.position.clone();
    const stool = p.stool;
    try {
      await this.getUp(p);
      await this.walk(p, [this.aisle(Math.max(home.x, 2.4)), j.spot.clone()]);
      p.char.face(j.front.clone());
      await this.sleep(500);
      p.char.reach(j.front.clone().setY(1.05), 700);
      await this.sleep(700);
      this.audio.jukeClunk();
      const song = this.startSong('a patron');
      if (song) await this.hooks.say(p, this.line('jukebox'));
      if (Math.random() < 0.6) this.hooks.react('jukebox');
      await this.sleep(600);
      // back where they came from, if it's still free
      if (stool >= 0 && !this.stools[stool]) {
        this.stools[stool] = p;
        const s = this.room.stools[stool];
        await this.walk(p, [this.aisle(2.4), this.aisle(s.x), s.clone()]);
        this.stools[stool] = null;
        this.seatAt(p, stool);
      } else if (p.role === 'darts') {
        await this.walk(p, [this.room.darts.spot.clone()]);
      } else {
        await this.walk(p, [home]);
      }
    } finally {
      p.claimed = false;
    }
  }

  startSong(by: string, song?: Song) {
    if (!this.hooks.musicOn()) return null;
    const s = this.jukebox.play(song, () => {
      this.quietSince = performance.now();
      this.hooks.nowPlaying(null, '');
    });
    if (s) this.hooks.nowPlaying(s, by);
    return s;
  }

  /** You clicked the jukebox. */
  playerPick() {
    this.audio.unlock();
    this.audio.jukeClunk();
    return this.startSong('you');
  }

  // ------------------------------------------------------------------ drama

  private async fight(a: Patron, b: Patron) {
    a.claimed = b.claimed = true;
    const script = this.pick(FIGHTS);
    try {
      await Promise.all([this.getUp(a), this.getUp(b)]);
      const x = Math.max(-2.4, Math.min(1.8, (a.char.root.position.x + b.char.root.position.x) / 2));
      await Promise.all([this.walk(a, [this.aisle(x - 0.35)]), this.walk(b, [this.aisle(x + 0.35)])]);
      a.char.face(b.char.root.position);
      b.char.face(a.char.root.position);
      this.hooks.react('fight');
      for (const p of this.patrons) if (p !== a && p !== b) p.char.lookAt(a.char.topOfHead());
      for (let i = 0; i < script.length; i++) {
        const who = i % 2 ? b : a;
        const other = i % 2 ? a : b;
        who.char.shove();
        this.audio.scuffle();
        other.char.emote('surprised', 900);
        // the shoved one stumbles back a step
        const push = other.char.root.position.clone().sub(who.char.root.position).setY(0).normalize().multiplyScalar(0.12);
        other.char.root.position.add(push);
        await this.hooks.say(who, script[i]);
        await this.sleep(300);
      }
      this.bud.point(2500);
      await this.hooks.budSay(this.pick(BUD_FIGHT));
      // out you go, both of you
      const d = this.room.door;
      await Promise.all([
        this.walk(a, [this.aisle(-3.3), d.inside.clone()]),
        this.sleep(700).then(() => this.walk(b, [this.aisle(-3.3), d.inside.clone().add(new THREE.Vector3(0.4, 0, 0.3))])),
      ]);
      d.open();
      this.audio.doorBell();
      await Promise.all([this.walk(a, [d.outside.clone()]), this.sleep(500).then(() => this.walk(b, [d.inside.clone(), d.outside.clone()]))]);
      d.close();
    } finally {
      if (!this.disposed) { this.remove(a); this.remove(b); }
    }
  }

  private onTV(team: 'home' | 'away') {
    const happy = team === 'home';
    this.audio.crowdRoar(happy);
    for (const p of this.patrons) {
      if (p.claimed) continue;
      if (happy) p.char.cheer(); else p.char.facepalm();
    }
    const shouters = this.patrons.filter(p => !p.claimed).sort(() => Math.random() - 0.5).slice(0, 2);
    shouters.forEach((p, i) => setTimeout(() => { if (!p.gone) void this.hooks.say(p, this.line(happy ? 'tvScore' : 'tvGroan')); }, i * 700));
    setTimeout(() => this.hooks.react(happy ? 'tvScore' : 'tvGroan'), 1500);
  }

  // ------------------------------------------------------------------ helpers

  private pick<T>(a: T[]): T { return a[Math.floor(Math.random() * a.length)]; }
  private line(ev: CrowdEvent) { return this.pick(CROWD[ev]); }
}
