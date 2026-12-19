// Low-poly tavern regulars built from primitives: no model files needed.

import * as THREE from 'three';
import { Limb, Tweens, clamp, damp, dampVec, easeInOut, solveElbow } from './rig';
import { cardBackTex, knitTex, labelTex, plaidTex, sweaterTex } from './textures';

export type HairStyle = 'curls' | 'braids' | 'short' | 'bald' | 'mullet';
export type Hat = 'none' | 'blaze' | 'trucker' | 'knit';
export type Drink = 'beer' | 'oldfashioned' | 'stein' | 'can' | 'none';
export type Emotion = 'neutral' | 'happy' | 'sad' | 'mad' | 'surprised' | 'smug';

export interface Look {
  skin: string;
  hair: string;
  hairStyle: HairStyle;
  hat: Hat;
  hatColor?: string;
  hatColor2?: string;
  hatText?: string;
  beard?: string;
  mustache?: string;
  glasses?: boolean;
  shirt: THREE.Texture | string;
  pants: string;
  belly: number;
  width: number;
  nose: string;
  drink: Drink;
  lipstick?: string;
  apron?: boolean;
}

const mats = new Map<string, THREE.MeshStandardMaterial>();
export function mat(color: string, rough = 0.8, extra: THREE.MeshStandardMaterialParameters = {}) {
  const key = color + rough + JSON.stringify(extra);
  let m = mats.get(key);
  if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra }); mats.set(key, m); }
  return m;
}

function mesh(geo: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, pos?: [number, number, number], scale?: [number, number, number]) {
  const o = new THREE.Mesh(geo, m);
  if (pos) o.position.set(...pos);
  if (scale) o.scale.set(...scale);
  o.castShadow = true;
  parent.add(o);
  return o;
}

const SPH = new THREE.SphereGeometry(1, 20, 14);
const SPH_LO = new THREE.SphereGeometry(1, 10, 8);
const HALF_SPH = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
const CARD_W = 0.1, CARD_H = 0.14;

/** Preset looks for the four regulars and the bartender. */
export const LOOKS: Record<string, Look> = {
  greta: {
    skin: '#f2c9a5', hair: '#d9d6d2', hairStyle: 'curls', hat: 'none', glasses: true,
    shirt: sweaterTex('#b3242e', '#1d5b34'), pants: '#2c3a52', belly: 0.95, width: 1.0, nose: '#e7a58a', drink: 'oldfashioned', lipstick: '#b8434f',
  },
  otto: {
    skin: '#e9b48f', hair: '#7a6a5a', hairStyle: 'short', hat: 'blaze', hatColor: '#ff6a00', beard: '#8a7766',
    shirt: plaidTex('#a3161c', '#111111', '#2b0b0b'), pants: '#33465e', belly: 1.35, width: 1.18, nose: '#e0786a', drink: 'beer',
  },
  helga: {
    skin: '#f6d2b5', hair: '#f0cf6a', hairStyle: 'braids', hat: 'knit', hatColor: '#1f5a3a', hatColor2: '#f2b82e',
    shirt: sweaterTex('#1f5a3a', '#f2b82e'), pants: '#3b3b46', belly: 1.0, width: 1.02, nose: '#eaa58f', drink: 'stein', lipstick: '#c4505e',
  },
  lars: {
    skin: '#eec0a0', hair: '#5a3c22', hairStyle: 'mullet', hat: 'trucker', hatColor: '#1f5a3a', hatColor2: '#ffffff', hatText: 'CURDS', mustache: '#5a3c22',
    shirt: plaidTex('#2f5fa8', '#0e1b33', '#9fc1ff'), pants: '#2a2a2a', belly: 1.05, width: 0.98, nose: '#e6a28a', drink: 'can',
  },
  bud: {
    skin: '#e2ad88', hair: '#9c9c9c', hairStyle: 'bald', hat: 'none', mustache: '#9c9c9c', glasses: false,
    shirt: '#f4f1ea', pants: '#222', belly: 1.25, width: 1.12, nose: '#de7d6c', drink: 'none', apron: true,
  },
};

type Pose = 'rest' | 'reach' | 'cheer' | 'facepalm' | 'sip' | 'chin' | 'wipe' | 'deal' | 'shove' | 'throw' | 'wave' | 'point';

/** sit: on a chair at the card table. stool: perched at the bar. stand: on their feet (and able to walk). */
export type Posture = 'sit' | 'stool' | 'stand';
const LIFT: Record<Posture, number> = { sit: 0, stool: 0.34, stand: 0.42 };

export interface CharOpts { posture?: Posture; chair?: boolean; shadows?: boolean }

// ---------------------------------------------------------------- random patrons

const SKINS = ['#f2c9a5', '#e9b48f', '#d9a07c', '#c68863', '#8d5a3b', '#f6d2b5', '#eec0a0', '#a86f4c'];
const HAIRS = ['#2b1d12', '#5a3c22', '#8a5a2b', '#c9a060', '#d9d6d2', '#7a6a5a', '#1a1a1a', '#a0522d'];
const PANTS = ['#33465e', '#2a2a2a', '#3b3b46', '#4a3b2a', '#1f2a3a', '#5a5a4a'];
const pickOf = <T>(a: T[], r: () => number) => a[Math.floor(r() * a.length)];

/** A random Wisconsinite: flannel, blaze orange, team colors, a sweatshirt from the Dells. */
export function randomLook(r: () => number = Math.random): Look {
  const shirts: (() => THREE.Texture | string)[] = [
    () => plaidTex(pickOf(['#a3161c', '#2f5fa8', '#1f5a3a', '#6b4a2a', '#5a2a6b'], r), '#111111', pickOf(['#ffcc66', '#9fc1ff', '#2b0b0b', '#ffffff'], r)),
    () => pickOf(['#1f5a3a', '#f2b82e', '#ff6a00', '#8a1c1c', '#3b4a6b', '#6b6b6b', '#c43b3b'], r),
    () => sweaterTex(pickOf(['#b3242e', '#1f5a3a', '#2f3f6b', '#6b4a2a'], r), pickOf(['#f2b82e', '#ffffff', '#1d5b34'], r)),
    () => stripeShirt(r),
  ];
  const hat = pickOf<Hat>(['none', 'none', 'blaze', 'trucker', 'knit', 'trucker'], r);
  const style = pickOf<HairStyle>(['short', 'short', 'curls', 'bald', 'mullet', 'braids'], r);
  const female = style === 'curls' || style === 'braids' ? true : r() < 0.25;
  const hair = pickOf(HAIRS, r);
  return {
    skin: pickOf(SKINS, r), hair, hairStyle: female && style === 'bald' ? 'curls' : style, hat,
    hatColor: pickOf(['#1f5a3a', '#ff6a00', '#8a1c1c', '#2f5fa8', '#f2b82e', '#3a3a3a'], r),
    hatColor2: pickOf(['#f2b82e', '#ffffff', '#1f5a3a'], r),
    hatText: pickOf(['FISH', 'DEER', 'CHEESE', 'BEER', 'OPE', 'UFF DA', 'MOO', 'BRATS'], r),
    beard: !female && r() < 0.35 ? hair : undefined,
    mustache: !female && r() < 0.3 ? hair : undefined,
    glasses: r() < 0.3,
    shirt: pickOf(shirts, r)(),
    pants: pickOf(PANTS, r),
    belly: 0.9 + r() * 0.5,
    width: 0.92 + r() * 0.25,
    nose: pickOf(['#e7a58a', '#e0786a', '#d98a7a', '#eaa58f'], r),
    drink: pickOf<Drink>(['beer', 'beer', 'can', 'oldfashioned', 'stein'], r),
    lipstick: female && r() < 0.6 ? pickOf(['#b8434f', '#c4505e', '#a0304a'], r) : undefined,
  };
}

function stripeShirt(r: () => number) {
  // a hockey-style jersey: solid with a band across the chest
  const c = document.createElement('canvas');
  c.width = 64; c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = pickOf(['#1f5a3a', '#8a1c1c', '#2f3f6b'], r);
  g.fillRect(0, 0, 64, 256);
  g.fillStyle = pickOf(['#f2b82e', '#ffffff'], r);
  g.fillRect(0, 96, 64, 28);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Character {
  root = new THREE.Group();
  private body = new THREE.Group();
  private head = new THREE.Group();
  private eyes: THREE.Object3D[] = [];
  private pupils: THREE.Object3D[] = [];
  private brows: THREE.Mesh[] = [];
  private mouthOpen!: THREE.Mesh;
  private smile!: THREE.Mesh;
  private fan = new THREE.Group();
  private drink?: THREE.Group;
  private drinkHome = new THREE.Vector3();
  private armL!: { up: Limb; lo: Limb; hand: THREE.Mesh; sh: THREE.Vector3; cur: THREE.Vector3; target: THREE.Vector3 };
  private armR!: { up: Limb; lo: Limb; hand: THREE.Mesh; sh: THREE.Vector3; cur: THREE.Vector3; target: THREE.Vector3 };
  private headBase = new THREE.Vector3(0, 1.25, 0);
  private lookWorld = new THREE.Vector3();
  private yaw = 0; private pitch = 0; private roll = 0;
  private t = Math.random() * 10;
  private blinkT = 2 + Math.random() * 3;
  private talkUntil = 0;
  private talking = false;
  private emotion: Emotion = 'neutral';
  private emotionUntil = 0;
  private pose: Pose = 'rest';
  private poseUntil = 0;
  private reachLocal = new THREE.Vector3();
  private cardCount = 0;
  private legs: { thigh: Limb; shin: Limb; foot: THREE.Mesh; s: number }[] = [];
  posture: Posture;
  private path: THREE.Vector3[] = [];
  private pathDone: (() => void) | null = null;
  private walkPhase = 0;
  private heading = 0;
  private headingTarget: number | null = null;
  /** Carry the drink in hand (walking around) instead of leaving it on the table. */
  carryDrink = false;
  thinking = false;
  readonly tweens = new Tweens();

  constructor(public readonly look: Look, private opts: CharOpts = {}) {
    this.posture = opts.posture ?? 'sit';
    this.build();
    if (opts.shadows === false) this.root.traverse(o => { o.castShadow = false; });
  }

  // ------------------------------------------------------------------ construction

  private build() {
    const L = this.look;
    const skin = mat(L.skin, 0.65);
    const shirt = typeof L.shirt === 'string' ? mat(L.shirt, 0.9) : new THREE.MeshStandardMaterial({ map: L.shirt, roughness: 0.95 });
    const pants = mat(L.pants, 0.9);
    this.root.add(this.body);
    this.body.position.y = LIFT[this.posture];

    // chair for the card table
    if (this.opts.chair ?? this.posture === 'sit') {
      const wood = mat('#4a2a12', 0.6);
      mesh(new THREE.BoxGeometry(0.46, 0.05, 0.44), wood, this.root, [0, 0.45, -0.02]);
      mesh(new THREE.BoxGeometry(0.46, 0.5, 0.04), wood, this.root, [0, 0.72, -0.25]);
      mesh(new THREE.BoxGeometry(0.5, 0.07, 0.06), wood, this.root, [0, 0.98, -0.25]);
      for (const [x, z] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.17], [0.2, 0.17]]) mesh(new THREE.BoxGeometry(0.04, 0.45, 0.04), wood, this.root, [x, 0.225, z]);
    }

    // legs (posed every frame, so people can sit, perch and walk)
    for (const s of [-1, 1]) {
      const thigh = new Limb(0.07, pants, this.body);
      const shin = new Limb(0.06, pants, this.body);
      const foot = mesh(SPH_LO, mat('#2b1d12', 0.7), this.body, undefined, [0.06, 0.04, 0.11]);
      this.legs.push({ thigh, shin, foot, s });
    }
    this.poseLegs();

    // torso + belly
    const w = L.width;
    mesh(new THREE.CapsuleGeometry(0.17, 0.32, 6, 16), shirt, this.body, [0, 0.8, 0], [w, 1, 0.8 * w]);
    mesh(SPH, shirt, this.body, [0, 0.68, 0.06 * L.belly], [0.18 * w * L.belly, 0.17 * L.belly, 0.16 * L.belly]);
    if (L.apron) {
      // bartender's apron
      mesh(new THREE.BoxGeometry(0.32, 0.4, 0.02), mat('#2d4a7a', 0.9), this.body, [0, 0.72, 0.11 + 0.15 * L.belly]);
    }
    mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.1, 10), skin, this.body, [0, 1.08, 0]);

    // arms
    const mkArm = (s: number) => {
      const up = new Limb(0.055 * w, shirt, this.body);
      const lo = new Limb(0.05, shirt, this.body);
      const hand = mesh(SPH_LO, skin, this.body, undefined, [0.045, 0.04, 0.055]);
      const sh = new THREE.Vector3(0.21 * w * s, 0.99, 0);
      mesh(SPH_LO, shirt, this.body, [sh.x, sh.y, sh.z], [0.075 * w, 0.075, 0.075]);
      const rest = this.restHand(s);
      return { up, lo, hand, sh, cur: rest.clone(), target: rest.clone() };
    };
    this.armL = mkArm(-1);
    this.armR = mkArm(1);

    // card fan (attached each frame to the left hand)
    this.body.add(this.fan);

    // head
    this.head.position.copy(this.headBase);
    this.body.add(this.head);
    const r = 0.14;
    mesh(SPH, skin, this.head, [0, 0, 0], [r, r * 1.08, r * 0.98]);
    for (const s of [-1, 1]) mesh(SPH_LO, skin, this.head, [r * 0.98 * s, -0.005, -0.005], [0.022, 0.035, 0.02]);
    // eyes
    for (const s of [-1, 1]) {
      const eye = new THREE.Group();
      eye.position.set(0.048 * s, 0.03, r * 0.88);
      this.head.add(eye);
      mesh(SPH_LO, mat('#ffffff', 0.3), eye, [0, 0, 0], [0.026, 0.026, 0.015]);
      const pupil = mesh(SPH_LO, mat('#1b1b1b', 0.2), eye, [0, 0, 0.012], [0.013, 0.013, 0.008]);
      this.eyes.push(eye);
      this.pupils.push(pupil);
      const brow = mesh(new THREE.BoxGeometry(0.055, 0.012, 0.012), mat(L.hairStyle === 'bald' ? L.mustache ?? L.hair : L.hair, 0.9), this.head, [0.05 * s, 0.078, r * 0.93]);
      this.brows.push(brow);
    }
    // nose + cheeks
    mesh(SPH_LO, mat(L.nose, 0.55), this.head, [0, -0.01, r * 1.0], [0.03, 0.032, 0.035]);
    for (const s of [-1, 1]) mesh(SPH_LO, mat('#f08a8a', 0.8, { transparent: true, opacity: 0.45 }), this.head, [0.08 * s, -0.025, r * 0.82], [0.03, 0.02, 0.01]);
    // mouth: an open "talking" ellipse plus a smile arc
    const lip = mat(L.lipstick ?? '#5a1e1e', 0.5);
    this.mouthOpen = mesh(SPH_LO, mat('#3a0d0d', 0.6), this.head, [0, -0.068, r * 0.88], [0.035, 0.012, 0.02]);
    this.smile = mesh(new THREE.TorusGeometry(0.032, 0.007, 6, 14, Math.PI), lip, this.head, [0, -0.055, r * 0.9]);
    this.smile.rotation.z = Math.PI;
    // glasses
    if (L.glasses) {
      const rim = mat('#5a3b8c', 0.3, { metalness: 0.4 });
      for (const s of [-1, 1]) mesh(new THREE.TorusGeometry(0.03, 0.005, 6, 16), rim, this.head, [0.048 * s, 0.03, r * 0.98]);
      mesh(new THREE.BoxGeometry(0.03, 0.005, 0.005), rim, this.head, [0, 0.035, r * 1.0]);
      // glasses chain, very important
      for (const s of [-1, 1]) mesh(new THREE.TorusGeometry(0.09, 0.002, 4, 16, Math.PI), mat('#d4b04a', 0.3, { metalness: 0.8 }), this.head, [0.11 * s, -0.06, 0.02]).rotation.set(0, Math.PI / 2, Math.PI);
    }
    this.buildHair(r);
    if (L.beard) {
      const bm = mat(L.beard, 1);
      mesh(SPH, bm, this.head, [0, -0.085, 0.06], [0.125, 0.11, 0.1]);
      mesh(SPH_LO, bm, this.head, [0, -0.04, r * 0.92], [0.06, 0.018, 0.02]);
      // re-show the mouth on top of the beard
      this.mouthOpen.position.z = r * 1.02;
      this.smile.position.z = r * 1.04;
      this.mouthOpen.position.y = -0.075;
      this.smile.position.y = -0.065;
    }
    if (L.mustache) {
      const mm = mat(L.mustache, 1);
      for (const s of [-1, 1]) {
        const m = mesh(new THREE.CapsuleGeometry(0.014, 0.04, 4, 8), mm, this.head, [0.026 * s, -0.044, r * 0.96]);
        m.rotation.z = Math.PI / 2 + 0.35 * s;
      }
    }
    this.buildHat(r);
    this.buildDrink();
  }

  private buildHair(r: number) {
    const L = this.look;
    const hm = mat(L.hair, 0.95);
    switch (L.hairStyle) {
      case 'curls': {
        for (let i = 0; i < 46; i++) {
          const th = Math.random() * Math.PI * 2;
          const ph = Math.random() * 1.25;
          const back = Math.cos(th) > 0.55 && ph > 0.8; // keep the face clear
          if (back) continue;
          const x = Math.sin(ph) * Math.sin(th), y = Math.cos(ph), z = Math.sin(ph) * Math.cos(th);
          mesh(SPH_LO, hm, this.head, [x * r * 1.02, y * r * 1.05 + 0.01, z * r * 0.95 - 0.01], [0.04, 0.04, 0.04]);
        }
        break;
      }
      case 'braids': {
        mesh(HALF_SPH, hm, this.head, [0, 0.01, -0.005], [r * 1.07, r * 1.1, r * 1.05]);
        for (const s of [-1, 1]) {
          for (let k = 0; k < 7; k++) mesh(SPH_LO, hm, this.head, [0.12 * s, -0.08 - k * 0.045, -0.02 + k * 0.015], [0.03, 0.028, 0.03]);
          mesh(SPH_LO, mat('#c43b3b', 0.6), this.head, [0.12 * s, -0.4, 0.085], [0.02, 0.015, 0.02]);
        }
        break;
      }
      case 'short':
        mesh(HALF_SPH, hm, this.head, [0, 0.015, -0.01], [r * 1.05, r * 1.0, r * 1.04]);
        break;
      case 'mullet':
        mesh(HALF_SPH, hm, this.head, [0, 0.015, -0.01], [r * 1.05, r * 1.0, r * 1.04]);
        // business in front, party in back
        mesh(SPH, hm, this.head, [0, -0.07, -0.09], [0.11, 0.12, 0.06]);
        break;
      case 'bald':
        for (let i = 0; i < 16; i++) {
          const th = Math.PI * 0.35 + (i / 15) * Math.PI * 1.3;
          mesh(SPH_LO, hm, this.head, [Math.sin(th) * r * 0.98, -0.005, Math.cos(th) * r * 0.98], [0.03, 0.04, 0.03]);
        }
        break;
    }
  }

  private buildHat(r: number) {
    const L = this.look;
    if (L.hat === 'none') return;
    const c1 = mat(L.hatColor ?? '#ff6a00', 0.85);
    if (L.hat === 'blaze') {
      mesh(new THREE.CylinderGeometry(r * 1.0, r * 1.06, 0.09, 18), c1, this.head, [0, 0.11, -0.005]);
      mesh(new THREE.CylinderGeometry(r * 0.98, r * 1.0, 0.02, 18), c1, this.head, [0, 0.16, -0.005]);
      const brim = mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.012, 16, 1, false, -Math.PI / 2, Math.PI), c1, this.head, [0, 0.075, r * 0.85]);
      brim.rotation.x = 0.15;
      // ear flaps down: it's December
      for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(0.02, 0.09, 0.09), c1, this.head, [r * 1.02 * s, 0.03, -0.01]);
    } else if (L.hat === 'trucker') {
      mesh(HALF_SPH, c1, this.head, [0, 0.03, -0.01], [r * 1.07, r * 1.0, r * 1.06]);
      const front = new THREE.MeshStandardMaterial({ map: labelTex(L.hatText ?? '', L.hatColor2 ?? '#fff', L.hatColor ?? '#1f5a3a'), roughness: 0.9 });
      const panel = mesh(new THREE.CylinderGeometry(r * 1.08, r * 1.08, 0.08, 18, 1, true, -0.7, 1.4), front, this.head, [0, 0.08, -0.005]);
      panel.scale.set(1, 1, 1);
      const brim = mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.01, 18, 1, false, -Math.PI / 2, Math.PI), mat(L.hatColor ?? '#1f5a3a', 0.8), this.head, [0, 0.045, r * 0.9]);
      brim.scale.set(1, 1, 1.3);
      brim.rotation.x = 0.12;
    } else if (L.hat === 'knit') {
      const tex = knitTex(L.hatColor ?? '#1f5a3a', L.hatColor2 ?? '#f2b82e');
      tex.colorSpace = THREE.SRGBColorSpace;
      const knit = new THREE.MeshStandardMaterial({ map: tex, roughness: 1 });
      mesh(HALF_SPH, knit, this.head, [0, 0.04, -0.005], [r * 1.1, r * 1.25, r * 1.1]);
      mesh(new THREE.CylinderGeometry(r * 1.11, r * 1.11, 0.04, 18), mat(L.hatColor2 ?? '#f2b82e', 1), this.head, [0, 0.04, -0.005]);
      mesh(SPH_LO, mat(L.hatColor2 ?? '#f2b82e', 1), this.head, [0, 0.22, -0.01], [0.045, 0.045, 0.045]);
    }
  }

  private buildDrink() {
    const kind = this.look.drink;
    if (kind === 'none') return;
    const g = new THREE.Group();
    const glass = new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0.1 });
    if (kind === 'beer') {
      mesh(new THREE.CylinderGeometry(0.038, 0.032, 0.15, 14), mat('#e7a11b', 0.25, { transparent: true, opacity: 0.85 }), g, [0, 0.075, 0]);
      mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.025, 14), mat('#fffaf0', 0.9), g, [0, 0.16, 0]);
      mesh(new THREE.CylinderGeometry(0.042, 0.035, 0.17, 14), glass, g, [0, 0.085, 0]);
    } else if (kind === 'stein') {
      mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.17, 14), mat('#d8c9a8', 0.6), g, [0, 0.085, 0]);
      mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.02, 14), mat('#fffaf0', 0.9), g, [0, 0.175, 0]);
      mesh(new THREE.TorusGeometry(0.04, 0.012, 6, 12, Math.PI), mat('#d8c9a8', 0.6), g, [0.05, 0.09, 0]).rotation.z = -Math.PI / 2;
    } else if (kind === 'can') {
      // in a koozie, naturally
      mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.12, 14), mat('#1f5a3a', 0.9), g, [0, 0.06, 0]);
      mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.02, 14), mat('#c0c0c0', 0.3, { metalness: 0.8 }), g, [0, 0.13, 0]);
    } else {
      // brandy old fashioned sweet: orange slice and a cherry
      mesh(new THREE.CylinderGeometry(0.04, 0.036, 0.09, 14), mat('#b5651d', 0.2, { transparent: true, opacity: 0.8 }), g, [0, 0.045, 0]);
      mesh(new THREE.CylinderGeometry(0.043, 0.04, 0.1, 14), glass, g, [0, 0.05, 0]);
      mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.006, 12, 1, false, 0, Math.PI), mat('#ff9f1a', 0.6), g, [0.01, 0.1, 0]).rotation.x = Math.PI / 2;
      mesh(SPH_LO, mat('#c3102c', 0.3), g, [-0.012, 0.1, 0.01], [0.012, 0.012, 0.012]);
    }
    g.position.set(0.3, 0.76, 0.42);
    this.drinkHome.copy(g.position);
    this.drink = g;
    this.root.add(g);
  }

  // ------------------------------------------------------------------ public API

  /** World-space point just above the head, for name plates and bubbles. */
  topOfHead(out = new THREE.Vector3()) {
    out.set(0, this.look.hat === 'knit' ? 0.27 : this.look.hat === 'none' ? 0.18 : 0.21, 0);
    return this.head.localToWorld(out);
  }

  lookAt(world: THREE.Vector3) { this.lookWorld.copy(world); }

  setCards(n: number) {
    if (n === this.cardCount) return;
    this.cardCount = n;
    this.fan.clear();
    const back = new THREE.MeshStandardMaterial({ map: cardBackTex(), roughness: 0.6, side: THREE.DoubleSide });
    const geo = new THREE.PlaneGeometry(CARD_W, CARD_H);
    for (let i = 0; i < n; i++) {
      const c = new THREE.Mesh(geo, back);
      const a = (i - (n - 1) / 2) * 0.16;
      c.position.set(Math.sin(a) * 0.05, Math.cos(a) * 0.05 - 0.04, i * 0.002);
      c.rotation.z = -a;
      c.castShadow = true;
      this.fan.add(c);
    }
  }

  /** Talk for `ms` milliseconds (mouth flaps; stopTalking ends early). */
  talk(ms: number) { this.talking = true; this.talkUntil = this.t + ms / 1000; }
  stopTalking() { this.talking = false; }

  emote(e: Emotion, ms = 2500) { this.emotion = e; this.emotionUntil = this.t + ms / 1000; }

  private setPose(p: Pose, ms: number) { this.pose = p; this.poseUntil = this.t + ms / 1000; }
  cheer() { this.setPose('cheer', 1500); this.emote('happy', 2500); }
  shove(ms = 900) { this.setPose('shove', ms); this.emote('mad', ms + 1500); }
  throwDart() { this.setPose('throw', 700); }
  wave(ms = 1600) { this.setPose('wave', ms); this.emote('happy', ms); }
  point(ms = 1500) { this.setPose('point', ms); }
  get busy() { return this.pose !== 'rest'; }

  setPosture(p: Posture) { this.posture = p; }
  setDrinkHome(v: THREE.Vector3) { this.drinkHome.copy(v); }

  /** Walk along floor points (y ignored). Resolves on arrival. */
  walk(points: THREE.Vector3[]) {
    this.pathDone?.();
    this.posture = 'stand';
    this.path = points.map(p => p.clone().setY(0));
    return new Promise<void>(r => { this.pathDone = r; });
  }

  get walking() { return this.path.length > 0; }

  /** Turn the whole body to face a floor point. */
  face(p: THREE.Vector3) {
    this.headingTarget = Math.atan2(p.x - this.root.position.x, p.z - this.root.position.z);
    this.lookWorld.set(p.x, 1.3, p.z);
  }
  facepalm() { this.setPose('facepalm', 1600); this.emote('sad', 2600); }
  sip() { if (this.drink && this.pose === 'rest') this.setPose('sip', 1900); }
  wipe(ms: number) { this.setPose('wipe', ms); }

  /** Reach the right hand to a world point (to lay down a card); resolves when the hand gets there. */
  reach(world: THREE.Vector3, ms: number) {
    this.reachLocal.copy(world);
    this.root.worldToLocal(this.reachLocal);
    this.reachLocal.y -= this.body.position.y;
    this.setPose('reach', ms + 250);
  }

  /** World position of the right hand (where a played card starts). */
  rightHandWorld(out = new THREE.Vector3()) { return this.armR.hand.getWorldPosition(out); }
  leftHandWorld(out = new THREE.Vector3()) { return this.armL.hand.getWorldPosition(out); }

  // ------------------------------------------------------------------ animation

  private restHand(s: number) {
    if (this.posture === 'stand') {
      // arms at the sides, swinging when walking
      const swing = this.walking ? Math.sin(this.walkPhase) * 0.14 * s : 0;
      return new THREE.Vector3(0.25 * s * this.look.width, 0.6, 0.05 + swing);
    }
    // left hand holds the cards up a bit; right rests on the table
    return s < 0 ? new THREE.Vector3(-0.1, 0.93, 0.32) : new THREE.Vector3(0.17, 0.8, 0.36);
  }

  private poseLegs() {
    const walking = this.walking;
    for (const { thigh, shin, foot, s } of this.legs) {
      const hip = new THREE.Vector3(0.1 * s, 0.5, 0);
      let knee: THREE.Vector3, ft: THREE.Vector3;
      if (this.posture === 'sit') {
        knee = new THREE.Vector3(0.12 * s, 0.52, 0.4);
        ft = new THREE.Vector3(0.13 * s, 0.07, 0.45);
      } else if (this.posture === 'stool') {
        knee = new THREE.Vector3(0.12 * s, 0.5, 0.36);
        ft = new THREE.Vector3(0.13 * s, 0.0, 0.38);
      } else {
        const ph = this.walkPhase + (s > 0 ? Math.PI : 0);
        const stride = walking ? Math.sin(ph) * 0.17 : 0;
        const lift = walking ? Math.max(0, Math.cos(ph)) * 0.07 : 0;
        ft = new THREE.Vector3(0.1 * s, -0.38 + lift, 0.03 + stride);
        knee = new THREE.Vector3(0.1 * s, 0.06 + lift * 0.6, 0.06 + stride * 0.55 + (walking ? 0.03 : 0));
      }
      thigh.span(hip, knee);
      shin.span(knee, ft);
      foot.position.set(ft.x, ft.y - 0.03, ft.z + 0.05);
    }
  }

  private walkStep(dt: number) {
    if (!this.path.length) return;
    const pos = this.root.position;
    const next = this.path[0];
    const dx = next.x - pos.x, dz = next.z - pos.z;
    const dist = Math.hypot(dx, dz);
    const speed = 1.0;
    if (dist < 0.04) {
      this.path.shift();
      if (!this.path.length) { const d = this.pathDone; this.pathDone = null; d?.(); }
      return;
    }
    const step = Math.min(dist, speed * dt);
    pos.x += (dx / dist) * step;
    pos.z += (dz / dist) * step;
    this.headingTarget = Math.atan2(dx, dz);
    this.walkPhase += dt * 8.5;
    this.lookWorld.set(pos.x + dx * 3, 1.35, pos.z + dz * 3);
  }

  update(dt: number) {
    this.t += dt;
    this.tweens.update(dt);
    const t = this.t;
    this.walkStep(dt);
    if (this.headingTarget !== null) {
      let d = this.headingTarget - this.heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.heading += d * (1 - Math.exp(-8 * dt));
      this.root.rotation.set(0, this.heading, 0);
    }
    this.body.position.y = damp(this.body.position.y, LIFT[this.posture], 6, dt);
    this.poseLegs();
    if (this.pose !== 'rest' && t > this.poseUntil) this.pose = 'rest';
    if (this.talking && t > this.talkUntil) this.talking = false;
    if (this.emotion !== 'neutral' && t > this.emotionUntil) this.emotion = 'neutral';

    // breathing + a gentle sway
    const breathe = Math.sin(t * 1.6) * 0.006;
    this.body.scale.y = 1 + breathe;
    this.body.rotation.z = Math.sin(t * 0.5) * 0.015;
    this.body.rotation.x = damp(this.body.rotation.x, this.pose === 'shove' ? 0.25 : this.walking ? 0.06 : 0, 8, dt);

    // arm targets by pose
    const L = this.armL.target, R = this.armR.target;
    L.copy(this.restHand(-1));
    R.copy(this.restHand(1));
    if (this.cardCount === 0 && this.posture !== 'stand') L.set(-0.17, 0.8, 0.36);
    const k = Math.sin(t * 9);
    const pk = 1 - Math.max(0, this.poseUntil - t) / 0.7; // 0..1 through a short pose
    switch (this.pose) {
      case 'shove': L.set(-0.16, 1.05, 0.5); R.set(0.16, 1.05, 0.5); break;
      case 'throw': R.set(0.22, 1.35, pk < 0.45 ? -0.08 : 0.42); break;
      case 'wave': R.set(0.3, 1.5, 0.15 + Math.sin(t * 12) * 0.06); break;
      case 'point': R.set(0.12, 1.25, 0.5); break;
      case 'reach': R.copy(this.reachLocal); break;
      case 'cheer': L.set(-0.26, 1.55 + k * 0.03, 0.12); R.set(0.26, 1.55 - k * 0.03, 0.12); break;
      case 'facepalm': R.set(0.03, 1.27, 0.17); break;
      case 'sip': R.set(0.05, 1.17, 0.2); break;
      case 'chin': R.set(0.03, 1.12, 0.17); break;
      case 'wipe': R.set(0.1 + Math.sin(t * 5) * 0.06, 0.98, 0.34 + Math.cos(t * 5) * 0.04); L.set(-0.06, 1.0, 0.33); break;
    }
    if (this.pose === 'rest' && this.thinking) R.set(0.03, 1.12, 0.17);
    for (const [arm, side] of [[this.armL, -1], [this.armR, 1]] as const) {
      // keep every target within arm's length of the shoulder
      const off = arm.target.clone().sub(arm.sh);
      if (off.length() > 0.52) arm.target.copy(arm.sh).addScaledVector(off.normalize(), 0.52);
      dampVec(arm.cur, arm.target, this.pose === 'reach' && side > 0 ? 14 : 8, dt);
      const elbow = solveElbow(arm.sh, arm.cur, 0.27, 0.27, new THREE.Vector3(0.9 * side, -1, -0.6), new THREE.Vector3());
      arm.up.span(arm.sh, elbow);
      arm.lo.span(elbow, arm.cur);
      arm.hand.position.copy(arm.cur);
    }
    // card fan rides the left hand, tilted towards the face
    this.fan.position.copy(this.armL.cur).add(new THREE.Vector3(0.02, 0.06, 0.02));
    this.fan.rotation.set(-0.5, 0.25, 0);
    this.fan.visible = this.cardCount > 0;

    // the drink follows the hand when sipping
    if (this.drink) {
      const sipping = this.pose === 'sip';
      const inHand = sipping || (this.carryDrink && this.posture === 'stand' && this.pose === 'rest');
      const want = inHand ? this.armR.cur.clone().add(new THREE.Vector3(-0.02, -0.06 + this.body.position.y, 0.03)) : this.drinkHome;
      dampVec(this.drink.position, want, sipping ? 10 : 12, dt);
      this.drink.rotation.x = damp(this.drink.rotation.x, sipping && t > this.poseUntil - 1.2 && t < this.poseUntil - 0.4 ? -0.9 : 0, 8, dt);
    }

    // head: look at target, nod while talking, tilt while thinking
    const local = this.body.worldToLocal(this.lookWorld.clone()).sub(this.headBase);
    let wantYaw = clamp(Math.atan2(local.x, local.z), -1.1, 1.1);
    let wantPitch = clamp(-Math.atan2(local.y, Math.hypot(local.x, local.z)), -0.45, 0.6);
    let wantRoll = 0;
    if (this.thinking) { wantRoll = 0.18; wantPitch -= 0.15; wantYaw += Math.sin(t * 0.8) * 0.2; }
    if (this.pose === 'facepalm') { wantPitch = 0.45; wantYaw = 0; }
    if (this.pose === 'sip') { wantPitch = -0.35; wantYaw = 0.1; }
    if (this.pose === 'cheer') wantPitch = -0.3;
    if (this.talking) wantPitch += Math.sin(t * 7) * 0.05;
    this.yaw = damp(this.yaw, wantYaw, 6, dt);
    this.pitch = damp(this.pitch, wantPitch, 6, dt);
    this.roll = damp(this.roll, wantRoll, 4, dt);
    this.head.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');

    // blink
    this.blinkT -= dt;
    const blink = this.blinkT < 0.12 ? 0.1 : 1;
    if (this.blinkT < 0) this.blinkT = 2 + Math.random() * 4;
    for (const e of this.eyes) e.scale.y = this.emotion === 'surprised' ? 1.25 : this.emotion === 'smug' ? 0.55 : blink;

    // face: brows + mouth
    const browTilt = { neutral: 0, happy: -0.12, sad: 0.35, mad: -0.45, surprised: 0, smug: -0.2 }[this.emotion];
    const browUp = { neutral: 0, happy: 0.006, sad: 0.004, mad: -0.008, surprised: 0.02, smug: 0 }[this.emotion];
    this.brows.forEach((b, i) => {
      const s = i === 0 ? -1 : 1;
      b.rotation.z = damp(b.rotation.z, browTilt * s, 10, dt);
      b.position.y = damp(b.position.y, 0.078 + browUp, 10, dt);
    });
    const open = this.talking ? 0.4 + Math.abs(Math.sin(t * 17) * Math.sin(t * 5.3)) * 1.6 : this.emotion === 'surprised' ? 1.6 : 0;
    this.mouthOpen.scale.y = damp(this.mouthOpen.scale.y, 0.012 * Math.max(open, 0.05), 20, dt);
    this.mouthOpen.visible = this.talking || this.emotion === 'surprised';
    this.smile.visible = !this.mouthOpen.visible;
    const sad = this.emotion === 'sad' || this.emotion === 'mad';
    this.smile.rotation.z = sad ? 0 : Math.PI;
    this.smile.position.y = (this.look.beard ? -0.065 : -0.055) + (sad ? -0.025 : 0);
    this.smile.scale.x = this.emotion === 'happy' ? 1.3 : this.emotion === 'smug' ? 0.8 : 1;

    // idle sips now and then
    if (this.pose === 'rest' && !this.talking && !this.thinking && Math.random() < dt * 0.02) this.sip();
  }

  /** Lay the root at a seat, facing a point. */
  place(pos: THREE.Vector3, face: THREE.Vector3) {
    this.root.position.copy(pos);
    this.heading = Math.atan2(face.x - pos.x, face.z - pos.z);
    this.headingTarget = this.heading;
    this.root.rotation.set(0, this.heading, 0);
    this.lookWorld.copy(face).setY(0.9);
  }

  /** Wait for an animation, used by the view. */
  wait(ms: number) { return this.tweens.run(ms / 1000, () => {}); }
}

export const CARD_SIZE = { w: CARD_W, h: CARD_H };
export const ease = easeInOut;
