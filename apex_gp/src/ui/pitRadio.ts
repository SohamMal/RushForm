import { flagTitle } from '../sim/race/raceControl';
import type { EngineerVoice, RadioPriority } from '../audio/radioVoice';
import { lines, plain } from './engineerLines';
import { StrategyCalls } from './engineerStrategy';
import { tyreAdvice } from '../sim/race/strategy';
import type { Race } from '../sim/race/race';
import { NO_STOP_PENALTY, type Compound } from '../sim/race/stint';

export class PitRadio {
  readonly panel = document.createElement('aside');
  /** Race control and pit guidance line, shown only while there is something to say. */
  private strip = document.createElement('div');
  private status = document.createElement('div');
  /** The engineer's last words, on screen for a few seconds. */
  private caption = document.createElement('div');
  private pitBtn = document.createElement('button');
  /** Right-hand card: the tyre on the car, its wear, and the two radio buttons. */
  private card = document.createElement('div');
  private tyreName = document.createElement('strong');
  private tyreWear = document.createElement('span');
  private tyrePlan = document.createElement('span');
  private readonly corners = document.createElement('div');
  private askBtn = document.createElement('button');
  private tyreShown = '';
  /** The penalty being served, with its countdown. */
  private serving = document.createElement('div');
  private servingTitle = document.createElement('span');
  private servingTime = document.createElement('strong');
  private servingShown = '';
  private open = false;
  private captionAt = -1e9;
  private lastStrip = '';
  private tyreRule = document.createElement('small');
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
    this.pitBtn.onclick = () => this.toggle();
    const title = document.createElement('div');
    title.className = 'pit-title';
    title.textContent = 'Pit and tyres';
    this.panel.append(title, this.status, this.box, this.swap);
    this.card.className = 'tyre-card';
    this.card.hidden = true;
    this.corners.className = 'tyre-wear';
    this.corners.innerHTML = '<u></u><u></u><u></u><u></u>';
    const text = document.createElement('div');
    text.className = 'tyre-text';
    this.tyreRule.className = 'tyre-rule';
    text.append(this.tyreName, this.tyreWear, this.tyrePlan, this.tyreRule);
    this.askBtn.className = 'pit-btn';
    this.askBtn.textContent = 'WHICH TYRE? · N';
    this.askBtn.onclick = () => this.askTyre();
    const buttons = document.createElement('div');
    buttons.className = 'tyre-buttons';
    buttons.append(this.pitBtn, this.askBtn);
    this.card.append(this.corners, text, buttons);
    this.serving.className = 'penalty-serving';
    this.serving.hidden = true;
    this.serving.setAttribute('role', 'status');
    this.serving.append(this.servingTitle, this.servingTime);
    document.body.append(this.panel, this.strip, this.caption, this.card, this.serving);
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
        const choices: Compound[] = this.race?.config.showers ? ['soft','medium','hard','intermediate','wet'] : ['soft','medium','hard'];
        stint.next = choices[(choices.indexOf(stint.next)+1)%choices.length]; this.say(lines.nextTyre(stint.next)); }
    };
  }
  /** The player asks which tyre is best from here. */
  askTyre(): void {
    const r = this.race, s = r?.player.stint;
    if (!r || !s || this.card.hidden) return;
    const lapsLeft = r.config.laps - r.lapOf(r.player);
    if (lapsLeft < 1) { this.say(lines.windowClosed(), 'urgent'); return; }
    const a = tyreAdvice(s.compound, s.wear, lapsLeft, r.config.laps, r.config.showers ? r.recommendation : 'soft');
    this.say(lines.tyreAdvice(a.best, a.canStay), 'urgent');
  }
  private drawTyre(r: Race | null, hidden: boolean): void {
    const s = hidden ? undefined : r?.player.stint;
    if (this.card.hidden !== !s) this.card.hidden = !s;
    if (!s) return;
    const worn = Math.round(s.wear * 100), required = r!.stopRequired, owed = required && s.stops === 0;
    const plan = Number.isFinite(s.boxLap) && r!.lapOf(r!.player) <= s.boxLap ? `Box lap ${s.boxLap} · then ${s.next[0].toUpperCase()}${s.next.slice(1)}`
      : !required && s.stops === 0 && !Number.isFinite(s.boxLap) ? 'No stop needed' : `Stops ${s.stops} · next ${s.next[0].toUpperCase()}${s.next.slice(1)}`;
    const key = s.compound + worn + owed + plan;
    if (key === this.tyreShown) return;
    this.tyreShown = key;
    this.card.dataset.compound = s.compound;
    this.card.classList.toggle('low', worn >= 82);
    this.tyreName.textContent = s.compound.toUpperCase();
    this.tyreWear.textContent = worn + '% worn';
    this.tyreRule.textContent = !required ? '' : owed ? 'STOP REQUIRED' : 'STOP DONE';
    this.card.classList.toggle('owes-stop', owed);
    this.tyrePlan.textContent = plan;
    // The game models one wear figure for the whole set.
    this.corners.style.setProperty('--wear', worn >= 82 ? '#ff5a4f' : worn >= 60 ? '#f5c518' : '#2fd06a');
    for (const u of this.corners.children) u.textContent = worn + '%';
  }
  private drawServing(r: Race | null, hidden: boolean): void {
    const s = hidden ? undefined : r?.player.stint, p = s?.servingPenalty, pit = r?.player.sim.track.pit;
    let title = '', time = '';
    if (p && pit) {
      title = p.kind === 'drivethrough' ? 'SERVING DRIVE-THROUGH' : 'SERVING STOP-GO';
      if (p.kind === 'drivethrough') {
        // Seconds left on the pit road at the limiter.
        time = Math.ceil(Math.max(0, pit.limiterS1 - pit.rel(r!.player.sim.s)) / pit.speed) + 's';
      } else time = p.secondsLeft === null ? 'STOP IN YOUR BOX' : p.secondsLeft.toFixed(1) + 's';
    }
    const key = title + time;
    if (key === this.servingShown) return;
    this.servingShown = key;
    this.serving.hidden = !title;
    this.servingTitle.textContent = title;
    this.servingTime.textContent = time;
  }

  /** Open or close the pit and tyre options. They stay out of the way until asked for. */
  toggle(): void { this.open = !this.open; }

  /** Show the line and put it on the radio. Urgent calls cut in; the rest wait their turn. */
  say(line: string, priority: RadioPriority = 'normal') {
    const text = document.createElement('span');
    const who = document.createElement('b');
    who.textContent = 'RACE ENGINEER';
    text.append(who, plain(line));
    const mark = document.createElement('i');
    mark.textContent = '◉';
    this.caption.replaceChildren(mark, text);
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
    this.drawTyre(r, hidden);
    this.drawServing(r, hidden);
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
    const advice = r!.stewards.active ? r!.control.advice(r!, r!.player).toUpperCase() : '';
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
    // The last chance to stop is the lap before the final one: several garages lie beyond the line.
    if (r!.stopRequired && !s.active && s.stops === 0 && !r!.player.finished && r!.phase !== 'grid') {
      const left = r!.config.laps - r!.lapOf(r!.player);
      if (left === 1) guide += ` · Pit stop required: box this lap or +${NO_STOP_PENALTY}s`;
      else if (left === 0) guide += ` · No pit stop: +${NO_STOP_PENALTY}s at the flag`;
    }
    // On the pit road the car drives itself; say so instead of the manual guidance.
    if (s.active && r!.config.autoPit !== false)
      guide = s.phase === 'Pit exit' ? ' · Auto pit · you take over at the exit line' : s.phase === 'Changing tyres' || s.phase === 'Serving penalty' ? ' · Auto pit · stopped in your box' : ' · Auto pit · hands off';
    const weather = r!.config.showers ? 'Water ' + Math.round(r!.water * 100) + '% · ' : '';
    const stripText = (advice + (advice && flag ? ' · ' : '') + flag + guide).replace(/^ · /, '');
    if (stripText !== this.lastStrip) {
      this.lastStrip = stripText;
      const logo = document.createElement('b'), head = document.createElement('span'), message = document.createElement('em');
      logo.textContent = 'RF';
      head.textContent = flag ? 'Race control' : 'Pit';
      message.textContent = stripText;
      this.strip.replaceChildren(logo, head, message);
      this.strip.hidden = !stripText;
    }
    const status = weather + s.compound.toUpperCase() + ' · ' + Math.round(s.wear * 100) + '% worn · ' +
      (Number.isFinite(s.boxLap) ? 'Box L' + s.boxLap + ' / ' + s.next : s.stops + ' stops · next ' + s.next);
    if (status !== this.lastStatus) { this.status.textContent = status; this.lastStatus = status; }
    if (this.box.disabled !== s.active) this.box.disabled = this.swap.disabled = s.active;
  }
}
