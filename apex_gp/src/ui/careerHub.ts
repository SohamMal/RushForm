import { TRACK_META, trackLengthKm, trackMapSvg } from './trackMeta';
import { trackName, type TrackId } from '../sim/factory';
import type { Team } from '../sim/race/roster';

/**
 * The career hub: the screen between races, with tabs. Markup only; CareerUi gathers the data and handles the
 * buttons (data-tab, data-act, data-laps-step).
 */
export const HUB_TABS = ['home', 'calendar', 'standings', 'drivers', 'news'] as const;
export type HubTab = (typeof HUB_TABS)[number];

export interface HubDriver { name: string; team: string; colours: Team; number: number; rating: number; me: boolean }

export interface HubData {
  playerName: string;
  teamName: string;
  title: string;
  junior: boolean;
  /** The circuit of the next round, or null when the season is over. */
  track: TrackId | null;
  round: number;
  calendar: { track: TrackId; place: number | null }[];
  laps: number;
  /** The main button in the hero tile. */
  action: { act: string; label: string };
  /** A line above the circuit name: a ban, a verdict, why you are here. */
  notice: string;
  me: HubDriver;
  rival: HubDriver;
  ahead: number;
  behind: number;
  /** Team trust, or null in the junior series. */
  trust: number | null;
  trustNote: string;
  place: number | null;
  points: number;
  gapNote: string;
  headline: string;
  /** The first three of the last race. */
  podium: HubDriver[];
  standings: { driver: HubDriver; points: number; wins: number }[];
  constructors: { team: Team; points: number }[];
  drivers: HubDriver[];
  news: { title: string; lines: string[] }[];
  /** Licence points and limit, F1 only. */
  licence: { points: number; limit: number } | null;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);

let uid = 0;
/** A helmeted driver from the waist up, drawn in the team's colours (no faces, so no likeness). */
export function driverArt(t: Team, num: number): string {
  const id = 'hd' + uid++;
  const shell = 'M150 14C212 14 240 62 238 116C237 154 226 184 204 198C184 210 116 210 96 198C74 184 63 154 62 116C60 62 88 14 150 14Z';
  return `<svg viewBox="0 0 300 320" aria-hidden="true">
  <defs><linearGradient id="${id}s" x1=".15" y1="0" x2=".85" y2="1"><stop offset="0" stop-color="${t.base}"/><stop offset="1" stop-color="${t.dark}"/></linearGradient>
  <linearGradient id="${id}v" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#05070b"/><stop offset=".45" stop-color="#27406e"/><stop offset=".62" stop-color="#8a4f9e"/><stop offset=".78" stop-color="#e09a3a"/><stop offset="1" stop-color="#0a0b0f"/></linearGradient>
  <radialGradient id="${id}h" cx=".35" cy=".22" r=".6"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
  <path d="M14 320C18 268 42 236 96 218L118 196H182L204 218C258 236 282 268 286 320Z" fill="url(#${id}s)"/>
  <path d="M96 218L150 262L204 218L188 204L150 236L112 204Z" fill="#101216"/>
  <path d="M42 260C33 280 29 298 28 320H46C48 298 53 280 62 262ZM258 260C267 280 271 298 272 320H254C252 298 247 280 238 262Z" fill="${t.accent}"/>
  <text x="204" y="300" text-anchor="middle" style="font:italic 900 34px sans-serif" fill="${t.accent}">${num}</text>
  <path d="M112 186H188L194 212C176 224 124 224 106 212Z" fill="#14161b"/>
  <path d="${shell}" fill="url(#${id}s)"/>
  <path d="M136 15C146 13 154 13 164 15L176 76H124Z" fill="${t.accent}"/>
  <path d="M63 132C86 148 100 150 112 190C100 200 80 182 70 160ZM237 132C214 148 200 150 188 190C200 200 220 182 230 160Z" fill="${t.accent}"/>
  <path d="M68 90C100 70 200 70 232 90C236 112 228 134 210 142C180 154 120 154 90 142C72 134 64 112 68 90Z" fill="#0b0c10"/>
  <path d="M75 94C106 78 194 78 225 94C228 112 222 128 207 134C178 144 122 144 93 134C78 128 72 112 75 94Z" fill="url(#${id}v)"/>
  <path d="M90 96C112 86 140 83 164 84L132 108C114 108 98 104 90 96Z" fill="#fff" opacity=".22"/>
  <path d="M112 164H188L180 184C166 191 134 191 120 184Z" fill="#0d0e12"/>
  <circle cx="72" cy="116" r="7" fill="#c9ccd3"/><circle cx="228" cy="116" r="7" fill="#c9ccd3"/>
  <path d="${shell}" fill="url(#${id}h)"/></svg>`;
}

const tile = (cls: string, body: string) => `<div class="hub-tile ${cls}">${body}</div>`;
const label = (s: string) => `<span class="hub-label">${s}</span>`;
const dot = (t: Team) => `<i class="cr-dot" style="background:${t.accent};box-shadow:0 0 0 2px ${t.base}"></i>`;

function home(d: HubData): string {
  const hero = `<div class="hub-tile hub-hero">
    ${d.track ? `<div class="cr-map hub-map">${trackMapSvg(d.track)}</div>` : ''}
    <div class="hub-hero-text">${d.notice ? `<p class="hub-notice">${esc(d.notice)}</p>` : ''}
      ${label(d.track ? `Round ${d.round + 1} of ${d.calendar.length}` : 'Season complete')}
      <h2>${d.track ? esc(trackName(d.track)) : 'Chequered flag'}</h2>
      ${d.track ? `<p>${trackLengthKm(d.track)} km · ${TRACK_META[d.track].turns} turns</p>
        <p class="hub-laps">Laps <button data-laps-step="-1" aria-label="Fewer laps">−</button><b>${d.laps}</b><button data-laps-step="1" aria-label="More laps">+</button></p>` : ''}
      <button class="primary hub-go" data-act="${d.action.act}" data-main>${esc(d.action.label)} ⏎</button></div></div>`;
  const press = tile('hub-press', `<img src="${import.meta.env.BASE_URL}assets/career-reporter.webp" alt="">
    <div>${label('Press')}<p>${esc(d.headline)}</p></div>`);
  const rivalry = tile('hub-rival', `${label(d.junior ? 'Series rivalry' : 'Teammate rivalry')}
    <div class="hub-versus">${driverArt(d.me.colours, d.me.number)}
      <div><b>${d.ahead} – ${d.behind}</b><small>You v ${esc(d.rival.name)}</small></div>${driverArt(d.rival.colours, d.rival.number)}</div>`);
  const trust = d.trust === null
    ? tile('', `${label('To earn a seat')}<strong>${esc(d.trustNote)}</strong><small>Series finish needed</small>`)
    : tile('', `${label('Team trust')}<strong>${d.trust}</strong><div class="hub-bar"><i style="width:${d.trust}%"></i></div><small>${esc(d.trustNote)}</small>`);
  const champ = tile('', `${label('Championship')}<strong>${d.place ? `P${d.place}` : '–'}</strong><small>${esc(d.gapNote)}</small>`);
  return `<div class="hub-home">${hero}<div class="hub-side">${press}${rivalry}<div class="hub-pair">${trust}${champ}</div></div></div>`;
}

function calendar(d: HubData): string {
  return `<div class="hub-grid">${d.calendar.map((r, i) => tile(i === d.round ? 'on' : i < d.round ? 'past' : '',
    `<div class="cr-map">${trackMapSvg(r.track)}</div>${label(`Round ${i + 1} · ${TRACK_META[r.track].country}`)}
     <b class="hub-name">${esc(trackName(r.track))}</b><small>${r.place ? `You finished P${r.place}` : i < d.round ? 'Did not start' : i === d.round ? 'Next' : `${trackLengthKm(r.track)} km`}</small>`)).join('')}</div>`;
}

function standingsTab(d: HubData): string {
  const drivers = d.standings.length
    ? d.standings.map((r, i) => `<tr class="${r.driver.me ? 'me' : ''}"><td>${i + 1}</td><td>${esc(r.driver.name)}${r.driver.me ? ' <span class="cr-you">YOU</span>' : ''}</td><td>${dot(r.driver.colours)}${esc(r.driver.team)}</td><td>${r.wins || '–'}</td><td>${r.points}</td></tr>`).join('')
    : '<tr><td colspan="5">The table opens after the first race.</td></tr>';
  const teams = d.constructors.length && d.standings.length
    ? `<div class="cr-table"><table class="res"><tr><th>Pos</th><th>Constructor</th><th>Pts</th></tr>${d.constructors.map((r, i) =>
      `<tr><td>${i + 1}</td><td>${dot(r.team)}${esc(r.team.name)}</td><td>${r.points}</td></tr>`).join('')}</table></div>` : '';
  return `<div class="hub-tables"><div class="cr-table"><table class="res"><tr><th>Pos</th><th>Driver</th><th>Team</th><th>Wins</th><th>Pts</th></tr>${drivers}</table></div>${teams}</div>`;
}

function driversTab(d: HubData): string {
  return `<div class="hub-grid hub-drivers">${d.drivers.map((x) => `<div class="hub-tile hub-driver${x.me ? ' on' : ''}" style="border-top-color:${x.colours.accent}">
    ${driverArt(x.colours, x.number)}<b class="hub-name">${esc(x.name)}</b><small>${esc(x.team)} · rating ${x.rating}</small></div>`).join('')}</div>`;
}

function news(d: HubData): string {
  const licence = d.licence
    ? tile('', `${label('Licence points')}<strong>${d.licence.points} / ${d.licence.limit}</strong><small>Reaching ${d.licence.limit} is a one-race ban</small>`) : '';
  return `<div class="hub-news">${d.news.map((n) => tile('', `<b class="hub-name">${esc(n.title)}</b>${n.lines.map((l) => `<p>${esc(l)}</p>`).join('')}`)).join('')}${licence}</div>`;
}

export function renderHub(d: HubData, tab: HubTab): string {
  const body = tab === 'calendar' ? calendar(d) : tab === 'standings' ? standingsTab(d) : tab === 'drivers' ? driversTab(d) : tab === 'news' ? news(d) : home(d);
  return `<div class="hub">
    <div class="hub-top"><nav>${HUB_TABS.map((t) => `<button data-tab="${t}" class="${t === tab ? 'on' : ''}">${t}</button>`).join('')}</nav>
      <p><b>${esc(d.playerName)}</b> · ${esc(d.teamName)}<br>${esc(d.title)}</p></div>
    ${body}
    <p class="hub-keys">${tab === 'home' ? `<span><i>⏎</i>${esc(d.action.label)}</span>` : ''}<span><i>Q E</i>Change tab</span></p></div>`;
}
