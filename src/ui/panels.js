import { RACERS } from '../render/palette.js';
import { BOONS } from '../sim/boons.js';
import { standings } from '../sim/rivals.js';

const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th'];
const MEDALS = ['gold', 'silver', 'bronze'];

export const ordinal = (place) => ORDINALS[place - 1] ?? `${place}th`;

export function drawStandings(list, state) {
  list.replaceChildren(...standings(state).map((racer) => {
    const item = make('li', racer.name);
    item.style.color = RACERS[racer.id].css;
    item.classList.toggle('out', racer.out);
    item.classList.toggle('through', racer.finished);
    return item;
  }));
}

export function drawMedals(list, places) {
  list.hidden = places.length === 0;
  list.replaceChildren(...places.map((place, index) => {
    const item = make('li', String(place));
    item.className = MEDALS[place - 1] ?? 'plain';
    item.setAttribute('aria-label', `Stage ${index + 1}: ${ordinal(place)}`);
    return item;
  }));
}

export function drawOffers(container, offers, onPick) {
  container.hidden = offers.length === 0;
  container.replaceChildren(...offers.map((id, index) => {
    const button = make('button');
    button.type = 'button';
    button.append(make('strong', BOONS[id].name), make('span', BOONS[id].text));
    button.addEventListener('click', () => onPick(index));
    return button;
  }));
}

/** Rows come from GitHub user names, so they are only ever written as text. */
export function drawBoard(list, rows, emptyText) {
  if (!rows.length) {
    list.replaceChildren(make('li', emptyText));
    return;
  }
  list.replaceChildren(...rows.map((row, index) => {
    const item = document.createElement('li');
    item.append(
      make('b', String(index + 1)),
      make('span', String(row.name)),
      make('small', row.won ? 'All 5 stages' : `Stage ${Number(row.stage)}`),
      make('em', Number(row.score).toLocaleString())
    );
    return item;
  }));
}

export function stageText({ place, of, bonus, eliminated, beatEcho }) {
  const parts = [`${ordinal(place)} of ${of}`, `+${bonus} points`];
  if (beatEcho) parts.push('beat Echo');
  if (eliminated.length) parts.push(`${eliminated.join(' and ')} ${eliminated.length > 1 ? 'are' : 'is'} out`);
  return parts.join(' · ');
}

function make(tag, text = '') {
  const element = document.createElement(tag);
  element.textContent = text;
  return element;
}
