import { RACE_TRACKS, trackName, type TrackId } from '../sim/factory';
import { TEAMS } from '../sim/race/roster';
import { readTrack } from './trackChoice';
import './duel.css';

export interface Entry { name: string; team: number; room: string; host: boolean; laps: number }
export function leaveDuel() { location.assign(location.pathname + (new URL(location.href).searchParams.get('transport') === 'local' ? '?transport=local' : '')); }

export function duelLobby(launch: (entry: Entry) => void) {
  const url = new URL(location.href);
  const room = url.searchParams.get('duel') ?? '';
  const host = room === 'new';
  const form = document.createElement('form');
  form.className = 'duel-panel';
  form.innerHTML = '<h2>Private race</h2><label>Driver name<input required maxlength="20" name="driver" autocomplete="nickname"></label><label>Car<select name="team"></select></label><div class="duel-paint"></div><label>Circuit<select name="track"></select></label><label>Laps<select name="laps"><option>1</option><option selected>3</option><option>5</option></select></label><button>Create room</button><button type="button">Back</button>';
  document.body.append(form);
  const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement;
  const team = field('team') as HTMLSelectElement;
  TEAMS.forEach((t,i) => team.add(new Option(t.name,String(i))));
  const preview = () => {
    const t = TEAMS[team.selectedIndex];
    form.querySelector<HTMLElement>('.duel-paint')!.style.background = 'linear-gradient(115deg,'+t.base+' 58%,'+t.stripe+' 58% 62%,'+t.accent+' 62%)';
  };
  team.onchange = preview;
  preview();
  const track = field('track') as HTMLSelectElement;
  RACE_TRACKS.forEach(id => track.add(new Option(trackName(id),id)));
  track.value = readTrack();
  field('driver').value = host ? 'Driver 1' : 'Driver 2';
  if (!host) {
    track.disabled = field('laps').disabled = true;
    field('laps').value = url.searchParams.get('laps') ?? '3';
    form.querySelector('button')!.textContent = 'Join race';
  }
  form.querySelector<HTMLButtonElement>('[type=button]')!.onclick = leaveDuel;
  form.onsubmit = event => {
    event.preventDefault();
    const name = field('driver').value.trim();
    if (!name) { field('driver').focus(); return; }
    if (!host && !/^[a-f0-9]{24}$/.test(room)) { form.querySelector('h2')!.textContent = 'Invalid race invite'; return; }
    url.searchParams.set('track',track.value as TrackId);
    history.replaceState(null,'',url);
    const entry = { name, team:team.selectedIndex, host, room:host ? Array.from(crypto.getRandomValues(new Uint8Array(12)), b=>b.toString(16).padStart(2,'0')).join('') : room, laps:Number(field('laps').value)||3 };
    form.remove();
    launch(entry);
  };
}

