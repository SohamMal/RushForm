import { flagTitle } from '../sim/race/raceControl';
import type { EngineerVoice, RadioPriority } from '../audio/radioVoice';
import { lines, plain } from './engineerLines';
import { StrategyCalls } from './engineerStrategy';
import type { Race } from '../sim/race/race';
import { alternate, type Compound } from '../sim/race/stint';

export class PitRadio {
  readonly panel = document.createElement('aside');
  /** Race control and pit guidance line, shown only while there is something to say. */
  private strip = document.createElement('div');
  private status = document.createElement('div');
  /** The engineer's last words, on screen for a few seconds. */
  private caption = document.createElement('div');
  private pitBtn = document.createElement('button');
  private open = false;
  private captionAt = -1e9;
  private lastStrip = '';
  private box = document.createElement('button');
  private swap = document.createElement('button');
  private race: Race | null = null;
  private phase = '';
  private forecast = '';
  private lastStatus = '';
  private wasHidden = false;
  private readonly calls = new StrategyCalls();
  constructor(private readonly voice: EngineerVoice | null = null) {
    this.panel.className = 'pit-radio';
    this.panel.hidden = true;
    this.caption.className = 'radio-toast';
    this.caption.setAttribute('role', 'status');
    this.strip.className = 'rc-strip';
    this.strip.hidden = true;
    this.pitBtn.className = 'pit-btn';
    this.pitBtn.textContent = 'PIT · B';
    this.pitBtn.title = 'Open the pit and tyre options (B)';
    this.pitBtn.hidden = true;
    this.pitBtn.onclick = () => this.toggle();
    const title = document.createElement('div');
    title.className = 'pit-title';
    title.textContent = 'Pit and tyres';
    this.panel.append(title, this.status, this.box, this.swap);
    document.body.append(this.panel, this.strip, this.caption, this.pitBtn);
    this.box.textContent = 'Box this lap';
    this.swap.textContent = 'Change next tyre';
    this.box.onclick = () => {
      const r = this.race;
      if (!r || !r.player.stint) return;
      const stint = r.player.stint;
      const lap = r.lapOf(r.player) + Number(r.player.sim.s >= r.length - 390 && r.player.dist > 0);
      if (lap >= r.config.laps) { this.say(lines.windowClosed()); return; }
      stint.boxLap = lap;
      this.say(lines.boxConfirm(lap, stint.next));
    };
    this.swap.onclick = () => {
      const stint = this.race?.player.stint;
      if (stint) {
        const choices: Compound[] = ['soft','hard','intermediate','wet'];
        stint.next = this.race?.config.showers ? choices[(choices.indexOf(stint.next)+1)%choices.length] : alternate(stint.next); this.say(lines.nextTyre(stint.next)); }
    };
  }
  /** Open or close the pit and tyre options. They stay out of the way until asked for. */
  toggle(): void { this.open = !this.open; }

  /** Show the line and put it on the radio. Urgent calls cut in; the rest wait their turn. */
  say(line: string, priority: RadioPriority = 'normal') {
    this.caption.textContent = 'Engineer · ' + plain(line);
    this.captionAt = performance.now();
    this.voice?.say(line, priority);
  }
  update(r: Race | null, hidden: boolean) {
    const s = r?.player.stint;
    this.voice?.update();
    if (hidden && !this.wasHidden) this.voice?.cancel();
    this.wasHidden = hidden;
    const hideAll = !s || hidden;
    if (hideAll) this.open = false;
    const showPanel = this.open && !hideAll;
    if (this.panel.hidden !== !showPanel) this.panel.hidden = !showPanel;
    if (this.pitBtn.hidden !== hideAll) this.pitBtn.hidden = hideAll;
    this.caption.classList.toggle('show', !hideAll && performance.now() - this.captionAt < 5500);
    if (this.race !== r) {
      this.race = r; this.forecast = ''; this.phase = ''; this.lastStatus = '';
      this.voice?.cancel(); this.calls.reset();
      if (s) this.say(lines.start(s.compound, s.boxLap, s.next));
    }
    if (!s || hideAll) { if (!this.strip.hidden) this.strip.hidden = true; return; }
    if (r?.config.showers && this.forecast !== r.recommendation) {
      this.forecast = r.recommendation;
      if (this.forecast !== 'soft' && !s.active)
        this.say(lines.forecast(this.forecast as 'intermediate' | 'wet'), 'urgent');
    }
    if (this.phase !== s.phase) {
      const was = this.phase;
      this.phase = s.phase;
      if (!s.active && was !== '' && was !== 'On track' && r!.config.autoPit !== false) this.say(lines.handBack(), 'urgent');
      if (s.active) {
        if (s.phase === 'Pit exit') this.say(s.service === 'tyres' ? lines.release(s.compound) : lines.served(s.service), 'urgent');
        else if (s.phase === 'Serving penalty') this.say(lines.stopGoHold(), 'urgent');
        else if (s.phase === 'Pit entry') this.say(lines.pitEntry(s.service), 'urgent');
        else if (s.phase === 'Hold for traffic') this.say(lines.hold(), 'urgent');
      }
    }
    this.calls.update(r!, (t, pr) => this.say(t, pr));
    const cap = r!.control.speedLimit(r!.player);
    const delta = r!.control.delta(r!,r!.player);
    const flag = (r!.control.flag === 'green' ? '' : flagTitle[r!.control.flag].toUpperCase()) +
      (Number.isFinite(cap) ? ' · ' + Math.round(cap*3.6/5)*5 + ' km/h' : '') +
      (r!.control.flag === 'vsc' && !r!.player.inPit ? ' · Δ ' + (delta>=0?'+':'') + delta.toFixed(1) + 's' : '');
    const owed = r!.stewards.pending(r!.player);
    const pit = r!.player.sim.track.pit;
    const offset = pit ? pit.rel(r!.player.sim.s) : 0;
    let guide = '';
    if (!pit) guide = '';
    else if (s.phase === 'Pit exit') guide = ' · Limiter on · follow the lane to the exit';
    else if (s.phase === 'Serving penalty') guide = ' · Stop-go · hold position';
    else if (s.phase === 'Hold for traffic') guide = ' · Hold · lane busy';
    else if (s.phase === 'Pit entry' && s.service === 'tyres') {
      const remaining = pit.boxS(s.box) - offset;
      guide = remaining < -3 ? ' · Box passed' : ' · Stop in your box: ' + Math.max(0, Math.round(remaining / 5) * 5) + ' m';
    } else if (s.phase === 'Pit entry' && s.service === 'drivethrough') guide = ' · Drive-through · do not stop';
    else if (s.phase === 'Pit entry' && s.service === 'stopgo') {
      const remaining = pit.boxS(s.box) - offset;
      guide = remaining < -3 ? ' · Box passed' : ' · Stop-go · stop in your box: ' + Math.max(0, Math.round(remaining / 5) * 5) + ' m';
    } else if (!s.active && owed) guide = owed.kind === 'drivethrough' ? ' · Drive-through owed · enter the pit lane, do not stop' : ' · Stop-go owed · stop in your box for ' + owed.seconds + 's, no tyres';
    else if (!s.active && r!.lapOf(r!.player) >= s.boxLap && offset < pit.def.entryS && offset > pit.def.entryS - 420)
      guide = ' · Brake early · pit entry on right';
    // On the pit road the car drives itself; say so instead of the manual guidance.
    if (s.active && r!.config.autoPit !== false)
      guide = s.phase === 'Pit exit' ? ' · Auto pit · you take over at the exit line' : s.phase === 'Changing tyres' || s.phase === 'Serving penalty' ? ' · Auto pit · stopped in your box' : ' · Auto pit · hands off';
    const weather = r!.config.showers ? 'Water ' + Math.round(r!.water * 100) + '% · ' : '';
    const stripText = (flag + guide).replace(/^ · /, '');
    if (stripText !== this.lastStrip) { this.lastStrip = stripText; this.strip.textContent = stripText; this.strip.hidden = !stripText; }
    const status = weather + s.compound.toUpperCase() + ' · ' + Math.round(s.wear * 100) + '% worn · ' +
      (Number.isFinite(s.boxLap) ? 'Box L' + s.boxLap + ' / ' + s.next : s.stops + ' stops · next ' + s.next);
    if (status !== this.lastStatus) { this.status.textContent = status; this.lastStatus = status; }
    if (this.box.disabled !== s.active) this.box.disabled = this.swap.disabled = s.active;
  }
}
