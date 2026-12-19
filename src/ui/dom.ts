// Small DOM helpers: modals, toasts, formatting.

import { CardId, INFO, SUIT_SYMBOL } from '../engine/cards';
import { el } from './cardView';

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, Math.max(0, ms)));

export const cs = (c: CardId) => `<span class="cs suit-${INFO[c].suit}">${INFO[c].rank}${SUIT_SYMBOL[INFO[c].suit]}</span>`;
export const esc = (s: string) => s.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

export interface ModalOpts {
  title: string;
  body: HTMLElement;
  buttons?: { label: string; cls?: string; onClick: () => void; autofocus?: boolean }[];
  narrow?: boolean;
  onClose?: () => void;
  dismissable?: boolean;
  bodyClass?: string;
}

let openCount = 0;
export const modalOpen = () => openCount > 0;

export function openModal(o: ModalOpts): () => void {
  const root = $('modalRoot');
  const back = el('div', 'modal-backdrop');
  const m = el('div', 'modal' + (o.narrow ? ' narrow' : ''));
  const head = el('header');
  head.append(el('h2', '', esc(o.title)));
  const dismissable = o.dismissable !== false;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    openCount--;
    back.remove();
    document.removeEventListener('keydown', onKey, true);
    o.onClose?.();
  };
  if (dismissable) {
    const x = el('button', 'close-x', '×');
    x.onclick = close;
    head.append(x);
  }
  m.append(head);
  o.body.classList.add(o.bodyClass ?? 'body');
  m.append(o.body);
  let focusBtn: HTMLButtonElement | null = null;
  if (o.buttons?.length) {
    const f = el('footer');
    for (const b of o.buttons) {
      const btn = el('button', 'btn ' + (b.cls ?? ''), esc(b.label));
      btn.onclick = () => { close(); b.onClick(); };
      if (b.autofocus) focusBtn = btn;
      f.append(btn);
    }
    m.append(f);
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && dismissable) { e.stopPropagation(); close(); }
    if ((e.key === 'Enter' || e.key === ' ') && focusBtn && document.activeElement?.tagName !== 'INPUT') {
      e.preventDefault(); e.stopPropagation(); focusBtn.click();
    }
  };
  document.addEventListener('keydown', onKey, true);
  if (dismissable) back.addEventListener('mousedown', e => { if (e.target === back) close(); });
  back.append(m);
  root.append(back);
  openCount++;
  focusBtn?.focus();
  return close;
}

export function toast(html: string, ms = 2200) {
  const t = el('div', 'toast', html);
  $('toastRoot').append(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 450); }, ms);
}
