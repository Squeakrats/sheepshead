// DOM rendering of playing cards.

import { CardId, INFO, SUIT_SYMBOL } from '../engine/cards';

const PIPS: Record<string, [number, number][]> = {
  '7': [[28, 18], [72, 18], [50, 34], [28, 50], [72, 50], [28, 82], [72, 82]],
  '8': [[28, 18], [72, 18], [50, 34], [28, 50], [72, 50], [50, 66], [28, 82], [72, 82]],
  '9': [[28, 16], [72, 16], [28, 39], [72, 39], [50, 50], [28, 61], [72, 61], [28, 84], [72, 84]],
  '10': [[28, 16], [72, 16], [50, 28], [28, 39], [72, 39], [28, 61], [72, 61], [50, 72], [28, 84], [72, 84]],
};

const FACE_TITLE: Record<string, string> = { J: 'Jack', Q: 'Queen', K: 'King' };

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

export function cardEl(c: CardId, opts: { highlightTrump?: boolean } = {}): HTMLDivElement {
  const i = INFO[c];
  const sym = SUIT_SYMBOL[i.suit];
  const d = el('div', `card face suit-${i.suit}${i.trump && opts.highlightTrump ? ' trump' : ''}`);
  d.dataset.card = c;
  const corner = `<span class="rk">${i.rank}</span><span class="st">${sym}</span>`;
  let center = '';
  if (i.rank === 'A') {
    center = `<div class="ace">${sym}</div>`;
  } else if (PIPS[i.rank]) {
    center = `<div class="pips">${PIPS[i.rank]
      .map(([x, y]) => `<span style="left:${x}%;top:${y}%"${y > 55 ? ' class="flip"' : ''}>${sym}</span>`)
      .join('')}</div>`;
  } else {
    center = `<div class="court court-${i.rank}"><div class="court-inner">
      <div class="court-letter">${i.rank}</div><div class="court-suit">${sym}</div>
      <div class="court-name">${FACE_TITLE[i.rank]}</div></div></div>`;
  }
  d.innerHTML = `<div class="corner tl">${corner}</div>${center}<div class="corner br">${corner}</div>` +
    (i.trump && opts.highlightTrump ? '<div class="trump-mark" title="Trump">★</div>' : '') +
    (i.points ? `<div class="pts">${i.points}</div>` : '');
  d.title = `${i.rank}${sym}${i.trump ? ' (trump)' : ''} — ${i.points} pts`;
  return d;
}

export function backEl(cls = ''): HTMLDivElement {
  return el('div', `card back ${cls}`, '<div class="back-pattern"></div>');
}
