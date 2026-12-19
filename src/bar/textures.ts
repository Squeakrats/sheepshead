// Textures painted on 2D canvases at runtime, so the bar needs no image files.

import * as THREE from 'three';
import { CardId, INFO, SUIT_SYMBOL } from '../engine/cards';

type Paint = (g: CanvasRenderingContext2D, w: number, h: number) => void;

function canvasTex(w: number, h: number, paint: Paint, repeat?: [number, number]): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

/** Deterministic pseudo-random so textures look the same every load. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

export function woodTex(base: string, dark: string, planks: number, seed = 1, repeat?: [number, number]) {
  return canvasTex(512, 512, (g, w, h) => {
    const r = rng(seed);
    const ph = h / planks;
    for (let i = 0; i < planks; i++) {
      g.fillStyle = base;
      g.fillRect(0, i * ph, w, ph);
      g.globalAlpha = 0.18 + r() * 0.2;
      g.fillStyle = r() > 0.5 ? dark : '#000';
      g.fillRect(0, i * ph, w, ph);
      g.globalAlpha = 1;
      // grain lines
      g.strokeStyle = dark;
      for (let k = 0; k < 9; k++) {
        g.globalAlpha = 0.12 + r() * 0.18;
        g.lineWidth = 1 + r() * 2;
        g.beginPath();
        const y0 = i * ph + r() * ph;
        g.moveTo(0, y0);
        for (let x = 0; x <= w; x += 32) g.lineTo(x, y0 + Math.sin(x / (40 + r() * 60) + k) * 3);
        g.stroke();
      }
      // a knot now and then
      if (r() > 0.6) {
        g.globalAlpha = 0.35;
        g.fillStyle = dark;
        g.beginPath();
        g.ellipse(r() * w, i * ph + ph / 2, 10 + r() * 8, 4 + r() * 3, 0, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 0.6;
      g.fillStyle = '#000';
      g.fillRect(0, i * ph, w, 2);
      g.globalAlpha = 1;
    }
  }, repeat);
}

/** Knotty-pine wall paneling, vertical boards. */
export function panelTex(seed = 7) {
  const t = woodTex('#b9773a', '#6b3a14', 8, seed, [6, 1]);
  t.rotation = Math.PI / 2;
  return t;
}

export function plaidTex(a: string, b: string, line: string) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = a;
    g.fillRect(0, 0, w, h);
    g.globalAlpha = 0.55;
    g.fillStyle = b;
    for (let i = 0; i < 4; i++) {
      g.fillRect(i * 64 + 8, 0, 30, h);
      g.fillRect(0, i * 64 + 8, w, 30);
    }
    g.globalAlpha = 0.7;
    g.fillStyle = line;
    for (let i = 0; i < 4; i++) {
      g.fillRect(i * 64 + 50, 0, 4, h);
      g.fillRect(0, i * 64 + 50, w, 4);
    }
    g.globalAlpha = 1;
  }, [2, 2]);
}

export function stripeTex(a: string, b: string, band = 0.18) {
  return canvasTex(64, 256, (g, w, h) => {
    g.fillStyle = a;
    g.fillRect(0, 0, w, h);
    g.fillStyle = b;
    g.fillRect(0, h * (0.5 - band / 2), w, h * band);
  });
}

/** Sweater with a band of snowflakes. */
export function sweaterTex(base: string, band: string) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    g.fillStyle = band;
    g.fillRect(0, h * 0.38, w, h * 0.24);
    g.fillStyle = '#fff';
    g.font = 'bold 34px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let x = 16; x < w; x += 48) g.fillText('❄', x, h / 2);
    g.fillStyle = 'rgba(255,255,255,.5)';
    for (let x = 0; x < w; x += 16) { g.fillRect(x, h * 0.35, 8, 4); g.fillRect(x + 8, h * 0.63, 8, 4); }
  }, [2, 1]);
}

export function knitTex(base: string, stripe: string) {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    g.fillStyle = stripe;
    g.fillRect(0, h * 0.55, w, h * 0.18);
    g.strokeStyle = 'rgba(0,0,0,.18)';
    for (let x = 0; x < w; x += 8) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  }, [3, 1]);
}

export function feltTex() {
  return canvasTex(512, 512, (g, w, h) => {
    const grd = g.createRadialGradient(w / 2, h / 2, 20, w / 2, h / 2, w / 2);
    grd.addColorStop(0, '#2f8a58');
    grd.addColorStop(1, '#165536');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    const r = rng(3);
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = r() > 0.5 ? 'rgba(0,0,0,.05)' : 'rgba(255,255,255,.04)';
      g.fillRect(r() * w, r() * h, 2, 2);
    }
    // a little sheep stitched in the middle
    g.globalAlpha = 0.09;
    g.fillStyle = '#fff';
    g.font = 'bold 54px Georgia, serif';
    g.textAlign = 'center';
    // cylinder caps map the canvas sideways, so turn the lettering to read from the player's seat
    g.translate(w / 2, h / 2);
    g.rotate(-Math.PI / 2);
    g.fillText('SHEEPSHEAD', 0, 18);
    g.globalAlpha = 1;
  });
}

export function floorTex() {
  return woodTex('#5a3a1e', '#2a180a', 10, 11, [6, 6]);
}

/** Glowing tube lettering on a transparent background. */
export function neonTex(lines: string[], color: string, w = 1024, h = 256, font = 'bold 120px "Brush Script MT", "Segoe Script", cursive') {
  return canvasTex(w, h, (g) => {
    g.clearRect(0, 0, w, h);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const lh = h / lines.length;
    lines.forEach((ln, i) => {
      const y = lh * i + lh / 2;
      g.font = font;
      for (const [blur, alpha] of [[40, 0.8], [18, 0.9], [6, 1]] as const) {
        g.shadowColor = color;
        g.shadowBlur = blur;
        g.globalAlpha = alpha;
        g.fillStyle = color;
        g.fillText(ln, w / 2, y);
      }
      g.shadowBlur = 0;
      g.globalAlpha = 1;
      g.fillStyle = '#fff';
      g.globalAlpha = 0.75;
      g.fillText(ln, w / 2, y);
      g.globalAlpha = 1;
    });
  });
}

export function chalkboardTex(title: string, items: string[]) {
  return canvasTex(512, 640, (g, w, h) => {
    g.fillStyle = '#5b3a1d';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#1f2a24';
    g.fillRect(18, 18, w - 36, h - 36);
    g.fillStyle = 'rgba(255,255,255,.04)';
    const r = rng(5);
    for (let i = 0; i < 40; i++) g.fillRect(r() * w, r() * h, 80 * r(), 30 * r());
    g.fillStyle = '#ffe9a8';
    g.textAlign = 'center';
    g.font = 'bold 44px "Chalkboard SE", "Comic Sans MS", cursive';
    g.fillText(title, w / 2, 80);
    g.strokeStyle = '#ffe9a8';
    g.beginPath(); g.moveTo(60, 100); g.lineTo(w - 60, 100); g.stroke();
    g.textAlign = 'left';
    items.forEach((it, i) => {
      g.fillStyle = i % 2 ? '#bfe3ff' : '#ffffff';
      g.font = '30px "Chalkboard SE", "Comic Sans MS", cursive';
      g.fillText(it, 44, 156 + i * 58);
    });
  });
}

export function labelTex(text: string, bg: string, fg: string, w = 256, h = 128) {
  return canvasTex(w, h, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `bold ${Math.floor(h * 0.42)}px Georgia, serif`;
    g.fillText(text, w / 2, h / 2);
  });
}

export function windowTex() {
  return canvasTex(256, 384, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, '#0b1630');
    grd.addColorStop(0.7, '#1d2f55');
    grd.addColorStop(1, '#c9d6ea');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    // snowbank and a streetlight glow
    g.fillStyle = '#e8eef8';
    g.beginPath();
    g.moveTo(0, h * 0.82);
    g.quadraticCurveTo(w * 0.4, h * 0.72, w, h * 0.8);
    g.lineTo(w, h); g.lineTo(0, h); g.fill();
    const glow = g.createRadialGradient(w * 0.75, h * 0.35, 2, w * 0.75, h * 0.35, 70);
    glow.addColorStop(0, 'rgba(255,214,140,.9)');
    glow.addColorStop(1, 'rgba(255,214,140,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, w, h);
  });
}

// ---------------------------------------------------------------- playing cards

const cardCache = new Map<string, THREE.CanvasTexture>();
const CW = 256, CH = 364;

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

const PIPS: Record<string, [number, number][]> = {
  '7': [[28, 18], [72, 18], [50, 34], [28, 50], [72, 50], [28, 82], [72, 82]],
  '8': [[28, 18], [72, 18], [50, 34], [28, 50], [72, 50], [50, 66], [28, 82], [72, 82]],
  '9': [[28, 16], [72, 16], [28, 39], [72, 39], [50, 50], [28, 61], [72, 61], [28, 84], [72, 84]],
  '10': [[28, 16], [72, 16], [50, 28], [28, 39], [72, 39], [28, 61], [72, 61], [50, 72], [28, 84], [72, 84]],
};
const COURT: Record<string, [string, string]> = { Q: ['#fff2c7', '#f3d27b'], J: ['#e3f0ff', '#a9c9ef'], K: ['#ffe3e3', '#f1aaaa'] };
const COURT_NAME: Record<string, string> = { Q: 'QUEEN', J: 'JACK', K: 'KING' };

export function cardFaceTex(c: CardId, fourColor: boolean): THREE.CanvasTexture {
  const key = c + (fourColor ? '4' : '');
  const hit = cardCache.get(key);
  if (hit) return hit;
  const i = INFO[c];
  const sym = SUIT_SYMBOL[i.suit];
  const col = i.suit === 'H' ? '#c8102e' : i.suit === 'D' ? (fourColor ? '#1560bd' : '#c8102e') : i.suit === 'C' ? (fourColor ? '#0f7a3a' : '#16181d') : '#16181d';
  const t = canvasTex(CW, CH, (g, w, h) => {
    roundRect(g, 2, 2, w - 4, h - 4, 20);
    g.fillStyle = i.trump ? '#fffaea' : '#ffffff';
    g.fill();
    g.lineWidth = i.trump ? 6 : 3;
    g.strokeStyle = i.trump ? '#c99b3c' : '#bbb';
    g.stroke();
    g.fillStyle = col;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    // big, bold corners: the part you read from across the room
    const corner = (flip: boolean) => {
      g.save();
      if (flip) { g.translate(w, h); g.rotate(Math.PI); }
      g.font = 'bold 74px Georgia, serif';
      g.fillText(i.rank, 44, 52);
      g.font = '58px serif';
      g.fillText(sym, 44, 110);
      g.restore();
    };
    corner(false);
    corner(true);
    if (i.rank === 'A') {
      g.font = '170px serif';
      g.fillText(sym, w / 2, h / 2 + 8);
    } else if (PIPS[i.rank]) {
      g.font = '46px serif';
      for (const [x, y] of PIPS[i.rank]) {
        const px = 52 + (x / 100) * (w - 104), py = 40 + (y / 100) * (h - 80);
        g.save();
        g.translate(px, py);
        if (y > 55) g.rotate(Math.PI);
        g.fillText(sym, 0, 0);
        g.restore();
      }
    } else {
      const [c1, c2] = COURT[i.rank];
      const grd = g.createLinearGradient(0, 70, 0, h - 70);
      grd.addColorStop(0, c1);
      grd.addColorStop(1, c2);
      roundRect(g, 74, 66, w - 148, h - 132, 10);
      g.fillStyle = grd;
      g.fill();
      g.strokeStyle = col;
      g.lineWidth = 3;
      g.stroke();
      g.fillStyle = col;
      g.font = 'bold 110px Georgia, serif';
      g.fillText(i.rank, w / 2, h / 2 - 20);
      g.font = '58px serif';
      g.fillText(sym, w / 2, h / 2 + 52);
      g.fillStyle = '#3b2f1a';
      g.font = 'bold 18px sans-serif';
      g.fillText(COURT_NAME[i.rank], w / 2, h - 88);
    }
    if (i.points) {
      g.fillStyle = '#8a7a57';
      g.font = 'bold 22px sans-serif';
      g.fillText(String(i.points), 30, h - 150);
    }
  });
  cardCache.set(key, t);
  return t;
}

export function cardBackTex(): THREE.CanvasTexture {
  const hit = cardCache.get('back');
  if (hit) return hit;
  const t = canvasTex(CW, CH, (g, w, h) => {
    roundRect(g, 2, 2, w - 4, h - 4, 20);
    g.fillStyle = '#6d1424';
    g.fill();
    g.save();
    roundRect(g, 18, 18, w - 36, h - 36, 12);
    g.clip();
    g.fillStyle = '#8e1d31';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,230,180,.25)';
    g.lineWidth = 5;
    for (let k = -h; k < w + h; k += 18) {
      g.beginPath(); g.moveTo(k, 0); g.lineTo(k + h, h); g.stroke();
      g.beginPath(); g.moveTo(k, h); g.lineTo(k + h, 0); g.stroke();
    }
    g.restore();
    g.strokeStyle = 'rgba(255,230,180,.7)';
    g.lineWidth = 4;
    roundRect(g, 18, 18, w - 36, h - 36, 12);
    g.stroke();
    g.font = '80px serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('🐑', w / 2, h / 2);
  });
  cardCache.set('back', t);
  return t;
}
