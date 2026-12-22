export const shell = 'M-60 20 C-66 -72 66 -72 60 20 C62 46 48 62 22 64 L-22 64 C-48 62 -62 46 -60 20Z';
export const defs = `<defs>
<radialGradient id="bg" cx=".5" cy=".4" r=".7"><stop offset="0" stop-color="#132c4b"/><stop offset="1" stop-color="#071322"/></radialGradient>
<radialGradient id="navy" cx=".34" cy=".22" r=".85"><stop offset="0" stop-color="#4d82bd"/><stop offset=".45" stop-color="#1d477a"/><stop offset="1" stop-color="#0e2748"/></radialGradient>
<linearGradient id="lime" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dcff62"/><stop offset="1" stop-color="#8fbf1c"/></linearGradient>
<linearGradient id="glass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c2c42"/><stop offset=".45" stop-color="#05090f"/><stop offset="1" stop-color="#0a121d"/></linearGradient>
<clipPath id="in"><path d="${shell}"/></clipPath>
</defs>`;

export const helmet = `
<ellipse cx="0" cy="69" rx="50" ry="5" fill="#000" opacity=".35"/>
<path d="${shell}" fill="url(#navy)"/>
<g clip-path="url(#in)">
<path d="M-70 36 Q0 30 70 36 L70 80 L-70 80Z" fill="url(#lime)"/>
<path d="M-70 33 Q0 27 70 33 L70 36 Q0 30 -70 36Z" fill="#f4f6f2"/>
<path d="M-13 -60 L13 -60 L10 -20 L-10 -20Z" fill="url(#lime)"/>
<path d="M-4 -60 L4 -60 L3 -20 L-3 -20Z" fill="#f4f6f2"/>
<path d="M60 -30 C62 10 58 40 30 64 L70 70 L70 -30Z" fill="#000" opacity=".18"/>
</g>
<path d="M-43 -28 C-38 -35 -31 -39 -21 -41" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".45"/>
<rect x="-58" y="-24" width="116" height="56" rx="26" fill="url(#glass)" stroke="#e8edf0" stroke-width="4"/>
<path d="M-48 -8 C-44 -18 -34 -20 -22 -20" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".25"/>
<path d="M32 -18 L48 -12 L42 -6 L28 -12Z" fill="#6f8fb5" opacity=".6"/>
<circle cx="-59" cy="4" r="10" fill="#e8edf0"/><circle cx="59" cy="4" r="10" fill="#e8edf0"/>
<circle cx="-59" cy="4" r="4" fill="#1d477a"/><circle cx="59" cy="4" r="4" fill="#1d477a"/>`;

export const faces = {
  happy: ['<path d="M-32 8 Q-19 -16 -6 8Z M6 8 Q19 -16 32 8Z" fill="#c8f53a"/>',
    '<path d="M-20 43 L20 43 Q14 59 0 59 Q-14 59 -20 43Z" fill="#0b2238"/>'],
  shocked: ['<ellipse cx="-20" cy="4" rx="9" ry="14" fill="#c8f53a"/><ellipse cx="20" cy="4" rx="9" ry="14" fill="#c8f53a"/><circle cx="-17" cy="-2" r="3" fill="#fff"/><circle cx="23" cy="-2" r="3" fill="#fff"/>',
    '<ellipse cx="0" cy="50" rx="9" ry="10" fill="#0b2238"/>'],
  annoyed: ['<path d="M-34 -9 L-6 2 L-6 14 Q-20 19 -32 9Z M34 -9 L6 2 L6 14 Q20 19 32 9Z" fill="#ff8a3d"/>',
    '<path d="M-20 56 Q0 38 20 56" fill="none" stroke="#0b2238" stroke-width="6" stroke-linecap="round"/>'],
  wink: ['<path d="M-34 8 Q-20 -16 -6 8Z" fill="#c8f53a"/><path d="M8 4 Q21 -6 34 4" fill="none" stroke="#c8f53a" stroke-width="7" stroke-linecap="round"/>',
    '<path d="M-18 48 Q2 61 21 43" fill="none" stroke="#0b2238" stroke-width="6" stroke-linecap="round"/>'],
};

// The mascot in its kart (approved by the owner 2026-12-15). Draw order: behind, head at (0,-2), front.
const black = '#10141b', white = '#f4f6f2', blue = '#1d477a', lime = '#c8f53a';
const tyre = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="9" fill="${black}"/>
<rect x="${x + w / 2 - 6}" y="${y + h / 2 - 8}" width="12" height="16" rx="5" fill="#8b94a1"/>`;
const glove = (x) => `<circle cx="${x}" cy="73" r="11" fill="${white}" stroke="${black}" stroke-width="2.5"/>`;
export const kart = {
  head: helmet.trim().split('\n').slice(1).join('\n'),
  shadow: `<ellipse cx="0" cy="118" rx="84" ry="6" fill="#000" opacity=".4"/>`,
  behind: `${tyre(-70, 64, 22, 34)}${tyre(48, 64, 22, 34)}`,
  front: `<path d="M-42 74 Q0 68 42 74 L28 106 L-28 106Z" fill="${blue}"/>
<path d="M-9 72 L9 72 L6 106 L-6 106Z" fill="${lime}"/>
<circle cx="0" cy="90" r="9" fill="${black}"/><text x="0" y="94.5" text-anchor="middle" font-family="Arial Black, Arial" font-size="12" font-style="italic" fill="${white}">R</text>
<path d="M-30 92 L-52 92 M30 92 L52 92" stroke="#8b94a1" stroke-width="5"/>
${tyre(-84, 74, 30, 42)}${tyre(54, 74, 30, 42)}
<rect x="-52" y="104" width="104" height="9" rx="4" fill="${lime}"/>
<rect x="-56" y="99" width="9" height="19" rx="3" fill="${blue}"/><rect x="47" y="99" width="9" height="19" rx="3" fill="${blue}"/>
<ellipse cx="0" cy="72" rx="25" ry="8" fill="none" stroke="${black}" stroke-width="6"/>${glove(-25)}${glove(25)}`,
};
