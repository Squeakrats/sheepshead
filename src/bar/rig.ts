// Small animation helpers: limbs stretched between two points, two-bone IK, easing.

import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const tmp = new THREE.Vector3();

/** A capsule that can be posed to span any two points. */
export class Limb {
  mesh: THREE.Mesh;
  constructor(radius: number, mat: THREE.Material, parent: THREE.Object3D) {
    // Unit-length capsule along +y, scaled to fit each frame.
    const geo = new THREE.CapsuleGeometry(radius, 1, 4, 10);
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.castShadow = true;
    parent.add(this.mesh);
  }
  span(a: THREE.Vector3, b: THREE.Vector3) {
    tmp.subVectors(b, a);
    const len = Math.max(tmp.length(), 1e-4);
    this.mesh.position.copy(a).addScaledVector(tmp, 0.5);
    this.mesh.quaternion.setFromUnitVectors(UP, tmp.divideScalar(len));
    this.mesh.scale.set(1, len, 1);
  }
}

/**
 * Elbow position for a two-bone chain from `root` towards `target`.
 * `pole` is the direction the elbow bends towards.
 */
export function solveElbow(root: THREE.Vector3, target: THREE.Vector3, a: number, b: number, pole: THREE.Vector3, out: THREE.Vector3) {
  const d = tmp.subVectors(target, root);
  let dist = d.length();
  const maxReach = (a + b) * 0.999;
  if (dist > maxReach) { d.multiplyScalar(maxReach / dist); dist = maxReach; }
  dist = Math.max(dist, Math.abs(a - b) + 1e-3);
  const dir = d.clone().normalize();
  // distance along dir from root to the elbow's projection, and the elbow's offset from the line
  const x = (a * a - b * b + dist * dist) / (2 * dist);
  const y = Math.sqrt(Math.max(a * a - x * x, 0));
  const side = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  out.copy(root).addScaledVector(dir, x).addScaledVector(side, y);
  return out;
}

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
export const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

/** Frame-rate independent exponential approach. */
export const damp = (cur: number, target: number, rate: number, dt: number) => lerp(cur, target, 1 - Math.exp(-rate * dt));

export function dampVec(cur: THREE.Vector3, target: THREE.Vector3, rate: number, dt: number) {
  return cur.lerp(target, 1 - Math.exp(-rate * dt));
}

/** Runs time-based tweens from the render loop. */
export class Tweens {
  private list: { t: number; dur: number; fn: (k: number) => void; done?: () => void }[] = [];
  add(dur: number, fn: (k: number) => void, done?: () => void) {
    this.list.push({ t: 0, dur: Math.max(dur, 0.001), fn, done });
  }
  /** Promise that resolves when the tween finishes. */
  run(dur: number, fn: (k: number) => void) {
    return new Promise<void>(r => this.add(dur, fn, r));
  }
  update(dt: number) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const tw = this.list[i];
      tw.t += dt;
      const k = Math.min(1, tw.t / tw.dur);
      tw.fn(k);
      if (k >= 1) { this.list.splice(i, 1); tw.done?.(); }
    }
  }
  clear() { this.list = []; }
}
