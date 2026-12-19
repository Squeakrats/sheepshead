// The Squeaky Curd Tavern: room, furniture, signs and lighting.

import * as THREE from 'three';
import { mat } from './characters';
import { chalkboardTex, feltTex, floorTex, labelTex, neonTex, panelTex, windowTex, woodTex } from './textures';

export const TABLE_Y = 0.76;
export const TABLE_R = 0.95;

function box(w: number, h: number, d: number, m: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number, shadow = true) {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  o.position.set(x, y, z);
  o.castShadow = shadow;
  o.receiveShadow = true;
  parent.add(o);
  return o;
}

function cyl(rt: number, rb: number, h: number, m: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number, seg = 16) {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  o.position.set(x, y, z);
  o.castShadow = true;
  o.receiveShadow = true;
  parent.add(o);
  return o;
}

function plane(w: number, h: number, m: THREE.Material, parent: THREE.Object3D, pos: [number, number, number], rotY = 0) {
  const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  o.position.set(...pos);
  o.rotation.y = rotY;
  o.receiveShadow = true;
  parent.add(o);
  return o;
}

function neon(lines: string[], color: string, w: number, h: number, parent: THREE.Object3D, pos: [number, number, number], rotY = 0, font?: string) {
  const tex = neonTex(lines, color, 1024, Math.round(1024 * (h / w)), font);
  const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false });
  const p = plane(w, h, m, parent, pos, rotY);
  p.receiveShadow = false;
  return { mesh: p, mat: m };
}

export interface Room {
  group: THREE.Group;
  update(dt: number, t: number): void;
  /** Where the bartender stands. */
  barSpot: THREE.Vector3;
  /** Bar stools, where patrons perch (they face the bar, towards -z). */
  stools: THREE.Vector3[];
  /** Floor point a drink sits on the bar in front of each stool. */
  barTopY: number;
  door: { inside: THREE.Vector3; outside: THREE.Vector3; open(): void; close(): void };
  jukebox: { mesh: THREE.Object3D; spot: THREE.Vector3; front: THREE.Vector3; light: THREE.PointLight };
  darts: { spot: THREE.Vector3; board: THREE.Vector3; stick(i: number): void; clear(): void };
  tv: TV;
  /** Open floor where people stand around and chat. */
  hangouts: THREE.Vector3[];
  /** The walkway between the card table and the bar stools. */
  aisleZ: number;
}

export interface TV {
  mesh: THREE.Object3D;
  update(dt: number): void;
  /** Called when someone scores: 'home' gets a cheer, 'away' a groan. */
  onScore: ((team: 'home' | 'away') => void) | null;
}

export function buildRoom(): Room {
  const g = new THREE.Group();
  const W = 9, D = 8.5, H = 3.1;
  const backZ = -5.2, frontZ = 3.3;

  // ---------------------------------------------------------------- shell
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ map: floorTex(), roughness: 0.55 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, (backZ + frontZ) / 2);
  floor.receiveShadow = true;
  g.add(floor);

  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), mat('#2a1c12', 1));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.set(0, H, (backZ + frontZ) / 2);
  g.add(ceil);
  const beam = woodTex('#5a361a', '#2a170a', 2, 4);
  for (let z = backZ + 1; z < frontZ; z += 1.8) box(W, 0.18, 0.2, new THREE.MeshStandardMaterial({ map: beam, roughness: 0.8 }), g, 0, H - 0.09, z, false);

  const pine = new THREE.MeshStandardMaterial({ map: panelTex(), roughness: 0.7 });
  plane(W, H, pine, g, [0, H / 2, backZ]);
  plane(D, H, pine, g, [-W / 2, H / 2, (backZ + frontZ) / 2], Math.PI / 2);
  plane(D, H, pine, g, [W / 2, H / 2, (backZ + frontZ) / 2], -Math.PI / 2);
  plane(W, H, pine, g, [0, H / 2, frontZ], Math.PI);
  // chair rail and baseboard
  const trim = mat('#3f2410', 0.6);
  box(W, 0.06, 0.04, trim, g, 0, 1.0, backZ + 0.02, false);
  box(0.04, 0.06, D, trim, g, -W / 2 + 0.02, 1.0, (backZ + frontZ) / 2, false);
  box(0.04, 0.06, D, trim, g, W / 2 - 0.02, 1.0, (backZ + frontZ) / 2, false);

  // ---------------------------------------------------------------- the bar
  const barZ = -3.9;
  const barWood = new THREE.MeshStandardMaterial({ map: woodTex('#6a3a17', '#2c160a', 4, 21, [3, 1]), roughness: 0.45 });
  box(5.6, 1.05, 0.55, barWood, g, -0.2, 0.525, barZ);
  box(5.8, 0.06, 0.75, mat('#3a1d0b', 0.25, { metalness: 0.1 }), g, -0.2, 1.08, barZ + 0.05);
  box(5.6, 0.05, 0.05, mat('#c9a55a', 0.3, { metalness: 0.9 }), g, -0.2, 0.3, barZ + 0.33); // brass foot rail
  // beer taps
  const tapColors = ['#f2b82e', '#1f5a3a', '#b3242e', '#2f5fa8', '#ffffff', '#ff6a00'];
  tapColors.forEach((c, i) => {
    const x = -2.4 + i * 0.32;
    cyl(0.02, 0.02, 0.18, mat('#d0d0d0', 0.2, { metalness: 0.9 }), g, x, 1.2, barZ - 0.15, 8);
    cyl(0.025, 0.018, 0.22, mat(c, 0.5), g, x, 1.4, barZ - 0.15, 8);
  });
  // bar stools
  const stools: THREE.Vector3[] = [];
  for (let i = 0; i < 6; i++) {
    const x = -2.55 + i * 0.95;
    stools.push(new THREE.Vector3(x, 0, barZ + 0.75));
    cyl(0.2, 0.2, 0.08, mat('#8a1c1c', 0.6), g, x, 0.78, barZ + 0.75);
    cyl(0.03, 0.03, 0.74, mat('#a8a8a8', 0.3, { metalness: 0.8 }), g, x, 0.37, barZ + 0.75, 8);
    cyl(0.18, 0.2, 0.03, mat('#a8a8a8', 0.3, { metalness: 0.8 }), g, x, 0.02, barZ + 0.75);
  }
  // back bar: cabinet, mirror, shelves of bottles
  box(6.4, 1.0, 0.45, barWood, g, -0.6, 0.5, backZ + 0.25);
  const mirror = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 0.9), mat('#3b4a55', 0.08, { metalness: 0.9 }));
  mirror.position.set(-0.6, 1.55, backZ + 0.02);
  g.add(mirror);
  const bottleCols = ['#5b2c0f', '#2f6b2f', '#c08a2a', '#8a1c1c', '#d8d8d8', '#3a2510', '#b5651d', '#264d8a'];
  for (const sy of [1.2, 1.62]) {
    box(5.8, 0.03, 0.22, barWood, g, -0.6, sy, backZ + 0.12, false);
    for (let i = 0; i < 26; i++) {
      const x = -3.3 + i * 0.21 + (Math.sin(i * 7.1) * 0.03);
      const h = 0.22 + ((i * 37) % 7) * 0.02;
      const c = bottleCols[(i * 5 + (sy > 1.5 ? 3 : 0)) % bottleCols.length];
      const bm = mat(c, 0.15, { transparent: true, opacity: 0.85, metalness: 0.1 });
      cyl(0.035, 0.04, h, bm, g, x, sy + h / 2 + 0.015, backZ + 0.12, 10);
      cyl(0.012, 0.03, 0.08, bm, g, x, sy + h + 0.055, backZ + 0.12, 8);
    }
  }
  // a big jar of pickled eggs on the bar, as is tradition
  cyl(0.11, 0.11, 0.3, mat('#e8e0a0', 0.1, { transparent: true, opacity: 0.55 }), g, 1.9, 1.26, barZ);
  for (let i = 0; i < 5; i++) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), mat('#f3efe0', 0.7));
    e.scale.y = 1.3;
    e.position.set(1.86 + (i % 2) * 0.07, 1.16 + Math.floor(i / 2) * 0.07, barZ + (i % 3 - 1) * 0.04);
    g.add(e);
  }

  // ---------------------------------------------------------------- signs
  const signs: { mat: THREE.MeshBasicMaterial; light?: THREE.PointLight; flicker: number }[] = [];
  const s1 = neon(['Squeaky Curd Tavern'], '#ff3b5c', 3.6, 0.7, g, [-0.6, 2.45, backZ + 0.03]);
  const l1 = new THREE.PointLight('#ff3b5c', 2.5, 4, 2);
  l1.position.set(-0.6, 2.4, backZ + 0.5);
  g.add(l1);
  signs.push({ mat: s1.mat, light: l1, flicker: 0 });
  const s2 = neon(['COLD BEER'], '#4fc3ff', 1.4, 0.42, g, [2.95, 2.0, backZ + 0.03], 0, 'bold 150px "Arial Rounded MT Bold", Arial, sans-serif');
  const l2 = new THREE.PointLight('#4fc3ff', 1.6, 3, 2);
  l2.position.set(2.95, 2.0, backZ + 0.4);
  g.add(l2);
  signs.push({ mat: s2.mat, light: l2, flicker: 0.4 });
  const s3 = neon(['FRIDAY', 'FISH FRY'], '#ffa23b', 1.3, 0.75, g, [W / 2 - 0.03, 2.1, -2.2], -Math.PI / 2, 'bold 170px "Arial Rounded MT Bold", Arial, sans-serif');
  signs.push({ mat: s3.mat, flicker: 0 });
  const s4 = neon(['OPEN'], '#ff3b5c', 0.8, 0.32, g, [-W / 2 + 0.03, 1.95, 0.4], Math.PI / 2, 'bold 190px "Arial Rounded MT Bold", Arial, sans-serif');
  signs.push({ mat: s4.mat, flicker: 0 });

  // chalkboard of specials on the left wall
  const chalk = new THREE.MeshStandardMaterial({
    map: chalkboardTex('TONIGHT', [
      'Fish Fry: Perch, Walleye, Cod',
      'Cheese Curds (they squeak!) $6',
      'Brandy Old Fashioned Sweet $5',
      'Booyah - by the bowl',
      'MEAT RAFFLE Sat 2pm',
      'Sheepshead League Tues 7pm',
      'Pickled Egg 75¢',
    ]),
    roughness: 0.95,
  });
  plane(1.15, 1.45, chalk, g, [-W / 2 + 0.03, 1.75, -2.4], Math.PI / 2);

  // snowy window on the left wall, with snow falling outside
  const winX = -W / 2 + 0.02;
  plane(1.0, 1.35, new THREE.MeshBasicMaterial({ map: windowTex() }), g, [winX, 1.75, -0.9], Math.PI / 2);
  const frame = mat('#ffffff', 0.6);
  box(0.06, 1.47, 0.06, frame, g, winX, 1.75, -0.9 - 0.53, false);
  box(0.06, 1.47, 0.06, frame, g, winX, 1.75, -0.9 + 0.53, false);
  box(0.06, 0.06, 1.12, frame, g, winX, 1.75 + 0.7, -0.9, false);
  box(0.06, 0.06, 1.12, frame, g, winX, 1.75 - 0.7, -0.9, false);
  box(0.04, 1.4, 0.04, frame, g, winX, 1.75, -0.9, false);
  box(0.04, 0.04, 1.06, frame, g, winX, 1.75, -0.9, false);
  const snowN = 140;
  const snowPos = new Float32Array(snowN * 3);
  for (let i = 0; i < snowN; i++) {
    snowPos[i * 3] = winX + 0.04;
    snowPos[i * 3 + 1] = 1.1 + Math.random() * 1.3;
    snowPos[i * 3 + 2] = -0.9 + (Math.random() - 0.5) * 0.98;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: '#ffffff', size: 0.025, transparent: true, opacity: 0.9 }));
  g.add(snow);

  // mounted buck on the right wall
  const deer = new THREE.Group();
  const fur = mat('#7a5232', 0.95);
  const plaque = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.05, 6), mat('#4a2a12', 0.5));
  plaque.rotation.x = Math.PI / 2;
  deer.add(plaque);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.18, 0.3, 10), fur);
  neck.rotation.x = Math.PI / 2;
  neck.position.z = 0.17;
  deer.add(neck);
  const dhead = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), fur);
  dhead.position.set(0, 0.06, 0.34);
  deer.add(dhead);
  const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.22, 10), fur);
  snout.rotation.x = Math.PI / 2 + 0.3;
  snout.position.set(0, 0.0, 0.48);
  deer.add(snout);
  const dnose = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), mat('#1a1a1a', 0.3));
  dnose.position.set(0, -0.03, 0.59);
  deer.add(dnose);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.14, 6), fur);
    ear.position.set(0.13 * s, 0.13, 0.3);
    ear.rotation.z = -0.9 * s;
    deer.add(ear);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), mat('#0a0a0a', 0.1));
    eye.position.set(0.08 * s, 0.1, 0.43);
    deer.add(eye);
    // antlers, eight-pointer
    const antler = mat('#e8dcc0', 0.7);
    const main = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.4, 6), antler);
    main.position.set(0.12 * s, 0.32, 0.3);
    main.rotation.z = -0.5 * s;
    deer.add(main);
    for (let k = 0; k < 4; k++) {
      const tine = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.012, 0.14, 5), antler);
      tine.position.set((0.16 + k * 0.045) * s, 0.27 + k * 0.07, 0.32);
      tine.rotation.z = 0.25 * s;
      deer.add(tine);
    }
  }
  deer.position.set(W / 2 - 0.03, 2.2, -0.6);
  deer.rotation.y = -Math.PI / 2;
  g.add(deer);
  // christmas wreath on the buck (it's December)
  const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.04, 8, 20), mat('#1d5b34', 0.9));
  wreath.position.set(0, -0.12, 0.2);
  wreath.rotation.x = 0.4;
  deer.add(wreath);

  // mounted musky on the back wall by the jukebox
  const fish = new THREE.Group();
  const fishBody = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), new THREE.MeshStandardMaterial({ map: stripedFish(), roughness: 0.4 }));
  fishBody.scale.set(4.2, 1, 0.6);
  fish.add(fishBody);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.2, 4), mat('#6b7a3a', 0.6));
  tail.rotation.z = Math.PI / 2;
  tail.position.x = -0.48;
  tail.scale.z = 0.2;
  fish.add(tail);
  const fplaque = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.36, 0.04), mat('#4a2a12', 0.5));
  fplaque.position.z = -0.06;
  fish.add(fplaque);
  fish.position.set(3.0, 2.6, backZ + 0.08);
  g.add(fish);

  // jukebox in the back-right corner, glowing
  const juke = new THREE.Group();
  const jbody = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.3, 0.55), mat('#5a2a14', 0.4));
  jbody.position.y = 0.65;
  juke.add(jbody);
  const arch = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.55, 20, 1, false, Math.PI / 2, Math.PI), new THREE.MeshStandardMaterial({ color: '#7a4a10', emissive: '#ffb347', emissiveIntensity: 0.6 }));
  arch.rotation.x = Math.PI / 2; // half-round top, like the classic bubble jukeboxes
  arch.position.y = 1.3;
  juke.add(arch);
  const grille = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.5), new THREE.MeshStandardMaterial({ color: '#4a1a24', emissive: '#c2406a', emissiveIntensity: 0.25 }));
  grille.position.set(0, 0.85, 0.281);
  juke.add(grille);
  const jl = new THREE.PointLight('#ff9a5a', 1.6, 3, 2);
  jl.position.set(0, 1.2, 0.6);
  juke.add(jl);
  juke.position.set(3.7, 0, backZ + 0.45);
  juke.rotation.y = -0.4;
  g.add(juke);
  const jukeFront = new THREE.Vector3(Math.sin(-0.4), 0, Math.cos(-0.4));
  const jukeSpot = juke.position.clone().addScaledVector(jukeFront, 0.7);

  // dartboard on the right wall
  const dart = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.04, 20), new THREE.MeshStandardMaterial({ map: dartTex(), roughness: 0.9 }));
  dart.rotation.z = Math.PI / 2;
  const boardPos = new THREE.Vector3(W / 2 - 0.03, 1.72, -2.3);
  dart.position.copy(boardPos);
  g.add(dart);
  const dartMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const d = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.003, 0.12, 6), mat(['#c43b3b', '#2f5fa8', '#f2b82e'][i], 0.4));
    d.rotation.z = Math.PI / 2;
    d.visible = false;
    g.add(d);
    dartMeshes.push(d);
  }

  // the front door, back-left, with a bell on it and the snowy night behind
  const doorZ = -3.95, doorX = -W / 2;
  const outside = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 2.1), new THREE.MeshBasicMaterial({ map: windowTex() }));
  outside.position.set(doorX + 0.012, 1.05, doorZ);
  outside.rotation.y = Math.PI / 2;
  g.add(outside);
  const doorPivot = new THREE.Group();
  doorPivot.position.set(doorX + 0.03, 0, doorZ - 0.46);
  g.add(doorPivot);
  const doorWood = new THREE.MeshStandardMaterial({ map: woodTex('#5a2e12', '#2a170a', 3, 31), roughness: 0.6 });
  box(0.05, 2.08, 0.92, doorWood, doorPivot, 0, 1.04, 0.46);
  const porthole = new THREE.Mesh(new THREE.CircleGeometry(0.14, 20), new THREE.MeshBasicMaterial({ color: '#2a3c66' }));
  porthole.position.set(0.03, 1.5, 0.46);
  porthole.rotation.y = Math.PI / 2;
  doorPivot.add(porthole);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), mat('#c9a55a', 0.3, { metalness: 0.9 }));
  knob.position.set(0.05, 1.0, 0.82);
  doorPivot.add(knob);
  const trimM = mat('#3f2410', 0.6);
  box(0.08, 2.2, 0.08, trimM, g, doorX + 0.02, 1.1, doorZ - 0.5, false);
  box(0.08, 2.2, 0.08, trimM, g, doorX + 0.02, 1.1, doorZ + 0.5, false);
  box(0.08, 0.08, 1.08, trimM, g, doorX + 0.02, 2.2, doorZ, false);
  neon(['EXIT'], '#ff3b3b', 0.4, 0.16, g, [doorX + 0.03, 2.38, doorZ], Math.PI / 2, 'bold 150px Arial, sans-serif');
  let doorTarget = 0;

  // the TV over the bar, always on the game
  const tv = makeTV();
  tv.mesh.position.set(-2.55, 2.32, barZ + 0.25);
  tv.mesh.rotation.set(0.12, 0.35, 0);
  g.add(tv.mesh);

  // pennant
  const pen = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.36), new THREE.MeshStandardMaterial({ map: labelTex('WISCONSIN', '#b3242e', '#ffffff', 512, 160), roughness: 0.9, side: THREE.DoubleSide }));
  pen.position.set(-3.7, 2.2, backZ + 0.03);
  g.add(pen);

  // christmas lights strung along the back wall
  const bulbs: THREE.MeshBasicMaterial[] = [];
  const bulbCols = ['#ff3b3b', '#3bff6a', '#3b8bff', '#ffd23b', '#ff7a3b'];
  for (let i = 0; i < 48; i++) {
    const x = -W / 2 + 0.2 + i * ((W - 0.4) / 47);
    const y = 2.9 - Math.abs(Math.sin((i / 47) * Math.PI * 4)) * 0.15;
    const m = new THREE.MeshBasicMaterial({ color: bulbCols[i % bulbCols.length], toneMapped: false });
    bulbs.push(m);
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 5), m);
    b.position.set(x, y, backZ + 0.05);
    g.add(b);
  }

  // ---------------------------------------------------------------- the card table
  const table = new THREE.Group();
  const top = new THREE.Mesh(new THREE.CylinderGeometry(TABLE_R, TABLE_R, 0.04, 48), new THREE.MeshStandardMaterial({ map: feltTex(), roughness: 0.95 }));
  top.position.y = TABLE_Y - 0.02;
  top.receiveShadow = true;
  table.add(top);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(TABLE_R + 0.03, 0.045, 10, 64), new THREE.MeshStandardMaterial({ map: woodTex('#6a3a17', '#2c160a', 3, 9), roughness: 0.4 }));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = TABLE_Y - 0.02;
  rim.castShadow = true;
  table.add(rim);
  cyl(0.09, 0.12, TABLE_Y - 0.06, mat('#3a1d0b', 0.5), table, 0, (TABLE_Y - 0.06) / 2, 0);
  cyl(0.5, 0.55, 0.05, mat('#3a1d0b', 0.5), table, 0, 0.025, 0, 24);
  g.add(table);
  // basket of curds and the score pad
  const basket = new THREE.Group();
  const bk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 0.06, 14, 1, true), new THREE.MeshStandardMaterial({ map: checkerTex(), roughness: 0.9, side: THREE.DoubleSide }));
  bk.position.y = 0.03;
  basket.add(bk);
  for (let i = 0; i < 14; i++) {
    const c = new THREE.Mesh(new THREE.DodecahedronGeometry(0.028, 0), mat('#f2c14e', 0.55));
    c.position.set((Math.random() - 0.5) * 0.15, 0.05 + Math.random() * 0.03, (Math.random() - 0.5) * 0.15);
    c.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    c.castShadow = true;
    basket.add(c);
  }
  basket.position.set(-0.55, TABLE_Y, -0.35);
  g.add(basket);
  const pad = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.01, 0.22), new THREE.MeshStandardMaterial({ map: scorePadTex(), roughness: 0.9 }));
  pad.position.set(0.5, TABLE_Y + 0.005, 0.45);
  pad.rotation.y = -0.4;
  pad.receiveShadow = true;
  g.add(pad);
  const pencil = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.17, 6), mat('#f2b82e', 0.6));
  pencil.rotation.set(Math.PI / 2, 0, 0.8);
  pencil.position.set(0.58, TABLE_Y + 0.013, 0.42);
  g.add(pencil);

  // pendant lamp over the table
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.24, 24, 1, true), mat('#1f5a3a', 0.5, { side: THREE.DoubleSide }));
  shade.position.set(0, 2.72, 0);
  g.add(shade);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), new THREE.MeshBasicMaterial({ color: '#fff1c4', toneMapped: false }));
  bulb.position.set(0, 2.62, 0);
  g.add(bulb);
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, H - 2.84, 6), mat('#111', 0.8));
  cord.position.set(0, (H + 2.84) / 2, 0);
  g.add(cord);

  // ---------------------------------------------------------------- lighting
  g.add(new THREE.HemisphereLight('#ffe2b8', '#2a1a10', 0.55));
  g.add(new THREE.AmbientLight('#ffd8a8', 0.12));
  const lamp = new THREE.SpotLight('#ffe0a8', 40, 7, 0.75, 0.55, 1.4);
  lamp.position.set(0, 2.6, 0);
  lamp.target.position.set(0, 0, 0);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(1024, 1024);
  lamp.shadow.bias = -0.0005;
  lamp.shadow.radius = 4;
  g.add(lamp, lamp.target);
  const barGlow = new THREE.PointLight('#ffc27a', 3.2, 6, 1.8);
  barGlow.position.set(-0.6, 2.3, barZ);
  g.add(barGlow);
  const fill = new THREE.PointLight('#ffd8a8', 2.2, 7, 1.8);
  fill.position.set(0, 2.4, 2.4);
  g.add(fill);

  return {
    group: g,
    barSpot: new THREE.Vector3(-1.3, 0, barZ - 0.65),
    stools,
    barTopY: 1.11,
    door: {
      inside: new THREE.Vector3(doorX + 0.55, 0, doorZ),
      outside: new THREE.Vector3(doorX - 0.6, 0, doorZ),
      open() { doorTarget = 1.25; },
      close() { doorTarget = 0; },
    },
    jukebox: { mesh: juke, spot: jukeSpot, front: juke.position.clone(), light: jl },
    darts: {
      spot: new THREE.Vector3(2.35, 0, boardPos.z),
      board: boardPos,
      stick(i) {
        const d = dartMeshes[i % 3];
        d.visible = true;
        d.position.set(boardPos.x - 0.06, boardPos.y + (Math.random() - 0.5) * 0.25, boardPos.z + (Math.random() - 0.5) * 0.25);
      },
      clear() { for (const d of dartMeshes) d.visible = false; },
    },
    tv,
    hangouts: [new THREE.Vector3(2.75, 0, -3.35), new THREE.Vector3(3.25, 0, -2.95), new THREE.Vector3(-3.7, 0, -1.6), new THREE.Vector3(-3.55, 0, -2.25)],
    aisleZ: -2.45,
    update(dt, t) {
      doorPivot.rotation.y += (doorTarget - doorPivot.rotation.y) * (1 - Math.exp(-6 * dt));
      tv.update(dt);
      // snow drifts down and loops
      const p = snowGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < snowN; i++) {
        let y = p.getY(i) - dt * (0.12 + (i % 5) * 0.03);
        if (y < 1.12) y = 2.4;
        p.setY(i, y);
        p.setZ(i, p.getZ(i) + Math.sin(t * 1.3 + i) * dt * 0.02);
      }
      p.needsUpdate = true;
      // twinkle
      bulbs.forEach((m, i) => {
        const on = Math.sin(t * 1.7 + i * 1.3) > -0.6;
        m.color.set(on ? bulbCols[i % bulbCols.length] : '#331a1a');
      });
      // the COLD BEER sign has a loose wire
      for (const s of signs) {
        if (!s.flicker) continue;
        const off = Math.sin(t * 13) > 0.97 || (Math.sin(t * 0.7) > 0.96 && Math.sin(t * 31) > 0);
        s.mat.opacity = off ? 0.25 : 1;
        if (s.light) s.light.intensity = off ? 0.3 : 1.6;
      }
      jl.intensity = 1.4 + Math.sin(t * 2.2) * 0.3;
    },
  };
}

function smallTex(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function stripedFish() {
  return smallTex(256, 64, g => {
    g.fillStyle = '#8c9a4a';
    g.fillRect(0, 0, 256, 64);
    g.fillStyle = 'rgba(40,50,20,.55)';
    for (let x = 6; x < 256; x += 22) g.fillRect(x, 0, 9, 64);
    g.fillStyle = 'rgba(240,240,200,.5)';
    g.fillRect(0, 44, 256, 20);
  });
}

function checkerTex() {
  const t = smallTex(128, 32, g => {
    for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) {
      g.fillStyle = (x + y) % 2 ? '#c8102e' : '#ffffff';
      g.fillRect(x * 8, y * 8, 8, 8);
    }
  });
  return t;
}

function dartTex() {
  return smallTex(256, 256, g => {
    const cols = ['#111', '#f3e9c8'];
    for (let i = 0; i < 20; i++) {
      g.fillStyle = cols[i % 2];
      g.beginPath(); g.moveTo(128, 128);
      g.arc(128, 128, 120, (i / 20) * Math.PI * 2, ((i + 1) / 20) * Math.PI * 2);
      g.fill();
    }
    g.lineWidth = 10;
    g.strokeStyle = '#1d5b34';
    g.beginPath(); g.arc(128, 128, 112, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = '#b3242e';
    g.beginPath(); g.arc(128, 128, 70, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#b3242e';
    g.beginPath(); g.arc(128, 128, 10, 0, Math.PI * 2); g.fill();
  });
}

function scorePadTex() {
  return smallTex(128, 176, g => {
    g.fillStyle = '#fffbe6';
    g.fillRect(0, 0, 128, 176);
    g.strokeStyle = '#9ec5e8';
    for (let y = 24; y < 176; y += 12) { g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke(); }
    g.strokeStyle = '#e88';
    g.beginPath(); g.moveTo(22, 0); g.lineTo(22, 176); g.stroke();
    g.fillStyle = '#333';
    g.font = '10px cursive';
    ['G  O  H  L  Me', '+2 -1 -1 +1 -1', '-1 +3 -1 -1 0', '+1 +1 -4 +1 +1'].forEach((s, i) => g.fillText(s, 26, 20 + i * 12));
  });
}

// ---------------------------------------------------------------- the TV

function makeTV(): TV {
  const g = new THREE.Group();
  const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.58, 0.07), mat('#111', 0.4));
  g.add(bezel);
  const c = document.createElement('canvas');
  c.width = 320; c.height = 192;
  const cx = c.getContext('2d')!;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.52), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  screen.position.z = 0.036;
  g.add(screen);
  for (const x of [-0.3, 0.3]) {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.6, 6), mat('#222', 0.5));
    rod.position.set(x, 0.55, -0.02);
    g.add(rod);
  }
  const glow = new THREE.PointLight('#9fd0ff', 0.6, 2.2, 2);
  glow.position.set(0, 0, 0.4);
  g.add(glow);

  const score = { home: 14, away: 10 };
  let quarter = 2, clock = 9 * 60 + 12;
  let acc = 0, playT = 0, flash = 0, flashText = '', nextScore = 60 + Math.random() * 90, adT = 0;
  let ball = 0.5; // field position 0..1, home drives right
  const players = Array.from({ length: 22 }, (_, i) => ({ x: 0, y: (i % 11) / 10, team: i < 11 ? 0 : 1, dx: 0 }));
  const ads = ['CURD WORLD · EXIT 42 · THEY SQUEAK', 'BOOYAH COOK-OFF SUNDAY', 'BRATS 2 FOR $5 TIL HALFTIME', 'ICE SHANTY RENTALS · CALL ARNIE'];
  let ad = ads[0];

  const tvObj: TV = {
    mesh: g,
    onScore: null,
    update(dt) {
      acc += dt;
      playT += dt;
      flash = Math.max(0, flash - dt);
      nextScore -= dt;
      clock = Math.max(0, clock - dt * 2);
      if (clock === 0) { clock = 15 * 60; quarter = quarter % 4 + 1; }
      if (playT > 5) { playT = 0; ball = Math.min(0.92, Math.max(0.08, ball + (Math.random() - 0.4) * 0.12)); }
      if (nextScore < 0) {
        nextScore = 70 + Math.random() * 120;
        const team = Math.random() < 0.68 ? 'home' : 'away';
        score[team] += Math.random() < 0.8 ? 7 : 3;
        flash = 3.5;
        flashText = team === 'home' ? 'TOUCHDOWN!' : 'OPPONENT SCORES';
        ball = 0.5;
        tvObj.onScore?.(team);
      }
      if (Math.random() < dt / 40) { adT = 4; ad = ads[Math.floor(Math.random() * ads.length)]; }
      adT = Math.max(0, adT - dt);
      if (acc < 1 / 8) return; // redraw at ~8 fps, plenty for a bar TV
      acc = 0;
      const W = c.width, H = c.height;
      if (adT > 0) {
        cx.fillStyle = '#1f5a3a'; cx.fillRect(0, 0, W, H);
        cx.fillStyle = '#f2b82e'; cx.font = 'bold 24px Arial'; cx.textAlign = 'center';
        const words = ad.split(' · ');
        words.forEach((w, i) => cx.fillText(w, W / 2, H / 2 - (words.length - 1) * 16 + i * 32));
        tex.needsUpdate = true;
        return;
      }
      // field
      cx.fillStyle = '#2f7d32'; cx.fillRect(0, 0, W, H);
      cx.fillStyle = '#1f5a3a'; cx.fillRect(0, 0, 26, H);
      cx.fillStyle = '#5a2a2a'; cx.fillRect(W - 26, 0, 26, H);
      cx.strokeStyle = 'rgba(255,255,255,.7)';
      for (let x = 26; x <= W - 26; x += (W - 52) / 10) { cx.beginPath(); cx.moveTo(x, 30); cx.lineTo(x, H); cx.stroke(); }
      // players bunch around the ball
      const bx = 26 + ball * (W - 52);
      const snap = playT > 1.2;
      for (const p of players) {
        const side = p.team === 0 ? -1 : 1;
        const tx = bx + side * (snap ? 6 : 12) + (snap ? Math.sin(playT * 3 + p.y * 9) * 18 : 0);
        p.x += (tx - p.x) * 0.25 + (Math.random() - 0.5) * 3;
        cx.fillStyle = p.team === 0 ? '#f2b82e' : '#e8e8e8';
        cx.beginPath(); cx.arc(p.x, 40 + p.y * (H - 60), 4, 0, Math.PI * 2); cx.fill();
      }
      cx.fillStyle = '#7a4a1a';
      cx.beginPath(); cx.ellipse(bx, H / 2 + 6, 5, 3, 0, 0, Math.PI * 2); cx.fill();
      // score bug
      cx.fillStyle = 'rgba(0,0,0,.75)'; cx.fillRect(0, 0, W, 28);
      cx.font = 'bold 18px Arial'; cx.textAlign = 'left';
      cx.fillStyle = '#f2b82e'; cx.fillText(`HOME ${score.home}`, 8, 20);
      cx.fillStyle = '#ddd'; cx.fillText(`VIS ${score.away}`, 110, 20);
      cx.fillStyle = '#fff'; cx.textAlign = 'right';
      cx.fillText(`Q${quarter} ${Math.floor(clock / 60)}:${String(Math.floor(clock % 60)).padStart(2, '0')}`, W - 8, 20);
      if (flash > 0 && Math.floor(flash * 4) % 2 === 0) {
        cx.fillStyle = 'rgba(0,0,0,.55)'; cx.fillRect(0, H / 2 - 28, W, 56);
        cx.fillStyle = flashText === 'TOUCHDOWN!' ? '#f2b82e' : '#ff8a8a';
        cx.font = 'bold 38px Impact, Arial'; cx.textAlign = 'center';
        cx.fillText(flashText, W / 2, H / 2 + 13);
      }
      tex.needsUpdate = true;
    },
  };
  return tvObj;
}
