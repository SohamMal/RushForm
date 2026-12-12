import type { Slick } from '../sim/race/stint';

/** The opening-tyre choice: one card per compound, each with a drawn tyre. Cards carry data-tyre. */
const CARDS: readonly { id: Slick; name: string; colour: string; grip: number; life: number; line: string }[] = [
  { id: 'soft', name: 'Soft', colour: '#e8362f', grip: 5, life: 2, line: 'Quickest off the line. Wears out first.' },
  { id: 'medium', name: 'Medium', colour: '#f5c518', grip: 4, life: 3, line: 'Balanced pace and life.' },
  { id: 'hard', name: 'Hard', colour: '#f2f2f2', grip: 3, life: 5, line: 'Slower at first. Lasts the longest.' },
];

function tyreSvg(colour: string): string {
  const spokes = [0, 72, 144, 216, 288].map((a) => `<path d="M57 26h6l3 34h-12z" fill="#8d949e" transform="rotate(${a} 60 60)"/>`).join('');
  const tread = `<circle cx="60" cy="60" r="55" fill="#17181a" stroke="#2c2e33" stroke-width="4"/>`;
  return `<svg viewBox="0 0 120 120" aria-hidden="true">${tread}
    <circle cx="60" cy="60" r="44" fill="none" stroke="${colour}" stroke-width="5" stroke-dasharray="100 38"/>
    <circle cx="60" cy="60" r="35" fill="#0c0d10" stroke="#6b717b" stroke-width="3"/>${spokes}
    <circle cx="60" cy="60" r="9" fill="${colour}"/></svg>`;
}

const meter = (label: string, value: number) => `<span class="tyre-meter"><em>${label}</em>${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= value ? 'on' : ''}"></i>`).join('')}</span>`;

export function tyreCardsHtml(): string {
  return `<p>Choose the tyre you start on.</p><div class="tyre-picks">${CARDS.map((c) => `
    <button type="button" class="tyre-pick" data-tyre="${c.id}" style="--tyre:${c.colour}">
      ${tyreSvg(c.colour)}<strong>${c.name}</strong>${meter('Grip', c.grip)}${meter('Life', c.life)}<small>${c.line}</small>
    </button>`).join('')}</div>`;
}
