import {
  ASSIST_LEVELS, assistPreset, matchPreset, sanitizeAssists,
  type AssistLevel, type AssistPreset, type Assists,
} from '../sim/commands';

const STORAGE_KEY = 'apexgp.assists.v1';
const REJOIN_KEY = 'rushform.autoRejoin.v1';

export type LevelKey = 'braking' | 'abs' | 'tractionControl' | 'steering';

const ROWS: { key: LevelKey; label: string; help: string }[] = [
  { key: 'braking', label: 'Braking assist', help: 'Brakes for you when you are too fast for the corner ahead. High = brakes into every corner.' },
  { key: 'abs', label: 'Anti-lock brakes', help: 'Stops wheels locking. High also keeps grip for steering while you brake.' },
  { key: 'tractionControl', label: 'Traction control', help: 'Cuts power when the rear tyres are about to let go. High also catches slides.' },
  { key: 'steering', label: 'Steering assist', help: 'Keyboard only: limits steering to what the front tyres can use at this speed.' },
];

const LEVEL_LABEL: Record<AssistLevel, string> = { off: 'Off', low: 'Low', medium: 'Medium', high: 'High' };
export const LEVEL_SHORT: Record<AssistLevel, string> = { off: 'OFF', low: 'L', medium: 'M', high: 'H' };

export function loadAssists(): Assists {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return sanitizeAssists(JSON.parse(raw));
  } catch { /* storage unavailable or corrupt: use defaults */ }
  return sanitizeAssists(null);
}

function saveAssists(a: Assists): void {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(a)); } catch { /* ignore */ }
}

export function nextLevel(l: AssistLevel): AssistLevel {
  return ASSIST_LEVELS[(ASSIST_LEVELS.indexOf(l) + 1) % ASSIST_LEVELS.length];
}

/**
 * Assists menu. Mutates the shared Assists object in place (the simulation reads it every step),
 * persists it, and calls onChange so dependent settings (keyboard steering) can follow.
 */
export class AssistsMenu {
  readonly root: HTMLElement;
  private readonly assists: Assists;
  private readonly onChange: () => void;
  visible = false;
  /** Put a stranded car back on the track by itself (sim/autoRejoin.ts). On unless switched off. */
  autoRejoin = true;

  constructor(assists: Assists, onChange: () => void) {
    this.assists = assists;
    this.onChange = onChange;
    try { this.autoRejoin = localStorage.getItem(REJOIN_KEY) !== '0'; } catch { /* default */ }
    this.root = document.createElement('div');
    this.root.id = 'assists-menu';
    this.root.className = 'overlay menu';
    document.body.appendChild(this.root);
    this.root.addEventListener('click', (e) => this.onClick(e));
    this.render();
  }

  setVisible(v: boolean): void {
    this.visible = v;
    this.root.classList.toggle('show', v);
    if (v) this.render();
  }

  /** Apply a full preset. */
  preset(p: AssistPreset): void {
    Object.assign(this.assists, assistPreset(p));
    this.changed();
  }

  /** Apply a whole set of levels. */
  apply(a: Assists): void {
    Object.assign(this.assists, a);
    this.changed();
  }

  setLevel(key: LevelKey, level: AssistLevel): void {
    this.assists[key] = level;
    this.changed();
  }

  cycle(key: LevelKey): AssistLevel {
    this.setLevel(key, nextLevel(this.assists[key]));
    return this.assists[key];
  }

  setAutoShift(on: boolean): void {
    this.assists.autoShift = on;
    this.changed();
  }

  setAutoRejoin(on: boolean): void {
    this.autoRejoin = on;
    try { localStorage.setItem(REJOIN_KEY, on ? '1' : '0'); } catch { /* ignore */ }
    this.render();
  }

  private changed(): void {
    saveAssists(this.assists);
    this.onChange();
    this.render();
  }

  private onClick(e: Event): void {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    const { preset, key, level, gearbox, rejoin, close } = b.dataset;
    if (close !== undefined) { this.setVisible(false); return; }
    if (preset) this.preset(preset as AssistPreset);
    else if (key && level) this.setLevel(key as LevelKey, level as AssistLevel);
    else if (rejoin) this.setAutoRejoin(rejoin === 'on');
    else if (gearbox) this.setAutoShift(gearbox === 'auto');
  }

  private render(): void {
    const a = this.assists, current = matchPreset(a);
    const btn = (attrs: string, label: string, on: boolean) => `<button ${attrs} class="${on ? 'on' : ''}" aria-pressed="${on}">${label}</button>`;
    const presets = (['easy', 'medium', 'pro'] as const)
      .map((p) => btn(`data-preset="${p}"`, p[0].toUpperCase() + p.slice(1), current === p)).join('');
    const rows = ROWS.map((r) => `
      <div class="menu-row">
        <div class="menu-label">${r.label}<small>${r.help}</small></div>
        <div class="seg">${ASSIST_LEVELS.map((l) => btn(`data-key="${r.key}" data-level="${l}"`, LEVEL_LABEL[l], a[r.key] === l)).join('')}</div>
      </div>`).join('');
    this.root.innerHTML = `
      <h2>Driving assists</h2>
      <div class="menu-row"><div class="menu-label">Preset<small>${current === 'custom' ? 'Custom settings' : 'Easy for learning, Pro for no help at all.'}</small></div>
        <div class="seg">${presets}</div></div>
      ${rows}
      <div class="menu-row"><div class="menu-label">Gearbox<small>Manual: E / Q to shift.</small></div>
        <div class="seg">${btn('data-gearbox="auto"', 'Auto', a.autoShift)}${btn('data-gearbox="manual"', 'Manual', !a.autoShift)}</div></div>
      <div class="menu-row"><div class="menu-label">Auto rejoin<small>Puts your car back on the track after 5 seconds stopped off the road.</small></div>
        <div class="seg">${btn('data-rejoin="off"', 'Off', !this.autoRejoin)}${btn('data-rejoin="on"', 'On', this.autoRejoin)}</div></div>
      <p>Assists help with your inputs and the engine/brake torque. With traction control on High (as in Easy) the car also grips better on grass and gravel; on asphalt it is the same car at every setting. Settings are saved in this browser.
      Keys: 1 ABS · 2 TC · 3 gearbox · 4 steering · 5 braking assist · O this menu.</p>
      <div class="menu-foot"><button data-close>Close (O)</button></div>`;
  }
}
