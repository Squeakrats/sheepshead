// "How to play" reference modal.

import { TRUMP_ORDER } from '../engine/cards';
import { cardEl, el } from './cardView';
import { openModal } from './dom';
import type { Settings } from './settings';

export function openRules(settings: Settings) {
  const body = el('div', 'rules-doc');
  body.innerHTML = `
    <p>Sheepshead is a five-player trick-taking game from Wisconsin, played with a 32-card deck (7 through Ace).
    Each player gets 6 cards; 2 go face down into the <b>blind</b>. There are 120 points in the deck.</p>
    <h3>Trump — 14 cards, highest first</h3>
    <div class="trump-line" id="trumpLine"></div>
    <p>All queens, all jacks, and every diamond are trump. Clubs, spades and hearts are <b>fail</b> suits, ranked A, 10, K, 9, 8, 7.</p>
    <h3>Card points</h3>
    <table><tr><td>Ace</td><td>11</td><td>Ten</td><td>10</td><td>King</td><td>4</td></tr>
    <tr><td>Queen</td><td>3</td><td>Jack</td><td>2</td><td>9 · 8 · 7</td><td>0</td></tr></table>
    <h3>Picking</h3>
    <p>Starting left of the dealer, each player may <b>pick</b> up the blind or <b>pass</b>. The picker adds the blind to their hand,
    then <b>buries</b> two cards — those points count for the picker.</p>
    <h3>Partners</h3>
    <p><b>Called Ace:</b> the picker names a fail ace they don't hold (keeping at least one card of that suit — the <i>hold card</i>).
    Whoever has that ace is the secret partner. When the called suit is first led, the partner must play the ace;
    the partner can't throw the ace away beforehand, and the picker can't throw away their last hold card.
    The picker may also go alone for double stakes.<br>
    <b>Jack of Diamonds:</b> whoever holds the J♦ is the secret partner until it's played.
    If the picker has it, or buried it, they play alone, and nobody is told until the J♦ is played or the hand ends.</p>
    ${settings.rules.crack ? `<h3>Crack and recrack</h3>
    <p>Once the picker has buried, any defender may <b>crack</b> before the first lead, which doubles what the hand is worth.
    Only one player can crack, and the picker's partner can't. The picker may answer with a <b>recrack</b>, doubling it again (×4).</p>` : ''}
    <h3>Play</h3>
    <p>The player left of the dealer leads. You must follow the suit led (trump counts as one suit). If you can't, play anything —
    including trump. Highest trump wins, otherwise the highest card of the led suit. The trick winner leads next.</p>
    <h3>Scoring</h3>
    <p>The picker's side needs <b>61</b> points to win. With 91+ (or holding defenders to 30 or less) it's <b>schneider</b> (×2);
    taking every trick is <b>schwarz</b> (×3). The picker wins or loses twice the base value, the partner once, and each defender pays or collects once.
    A picker alone collects from everyone. ${settings.rules.doubleOnBump ? 'A losing picker side pays double.' : ''}</p>
    <h3>Leasters</h3>
    <p>If everyone passes (with the Leasters rule), each player plays for themselves and the player with the <b>fewest</b> points who
    took at least one trick wins. The blind goes to whoever takes the last trick.</p>
    <h3>Shortcuts</h3>
    <p><kbd>1</kbd>–<kbd>8</kbd> play a card · <kbd>P</kbd> pick · <kbd>X</kbd> pass · <kbd>C</kbd> crack · <kbd>H</kbd> hint · <kbd>L</kbd> last trick · <kbd>Space</kbd> continue</p>`;
  const line = body.querySelector('#trumpLine')!;
  for (const c of TRUMP_ORDER) {
    const ce = cardEl(c, { highlightTrump: true });
    ce.classList.add('mini-face');
    line.append(ce);
  }
  openModal({ title: 'How to play Sheepshead', body, buttons: [{ label: 'Got it', cls: 'gold', autofocus: true, onClick: () => {} }] });
}
