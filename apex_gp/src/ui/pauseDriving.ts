/**
 * Pause menu "Driving" column: camera, assists preset, racing line and ghost car, each with its key,
 * so players who never press C, O or L still find them (and learn the key while clicking).
 */
export interface DrivingState {
  camera: string;
  cameras: readonly { id: string; label: string }[];
  /** Current assists preset, or 'custom'. */
  assists: 'easy' | 'medium' | 'pro' | 'custom';
  line: string;
  lines: readonly { id: string; label: string }[];
  /** Ghost car on/off, or null when it does not apply (outside practice). */
  ghost: boolean | null;
  /** Show key names (keyboard players). */
  keys: boolean;
}

export interface DrivingActions {
  camera(id: string): void;
  assists(preset: 'easy' | 'medium' | 'pro'): void;
  customAssists(): void;
  line(id: string): void;
  ghost(on: boolean): void;
  shortcuts(): void;
}

export class PauseDriving {
  constructor(private readonly el: HTMLElement, private readonly get: () => DrivingState, private readonly act: DrivingActions) {
    el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-pd]');
      if (!b) return;
      const [kind, value] = b.dataset.pd!.split(':');
      if (kind === 'camera') this.act.camera(value);
      else if (kind === 'assists') { if (value === 'custom') this.act.customAssists(); else this.act.assists(value as 'easy' | 'medium' | 'pro'); }
      else if (kind === 'line') this.act.line(value);
      else if (kind === 'ghost') this.act.ghost(value === 'on');
      else if (kind === 'shortcuts') this.act.shortcuts();
      this.render();
    });
  }

  render(): void {
    const s = this.get();
    const key = (k: string) => (s.keys ? ` <em>· ${k}</em>` : '');
    const seg = (kind: string, items: readonly { id: string; label: string }[], on: string) =>
      `<div class="seg">${items.map((i) => `<button data-pd="${kind}:${i.id}" class="${i.id === on ? 'on' : ''}">${i.label}</button>`).join('')}</div>`;
    this.el.innerHTML = `<h4>DRIVING</h4>
      <div class="pd-row"><span class="pd-label">Camera${key('C')}</span>${seg('camera', s.cameras, s.camera)}</div>
      <div class="pd-row"><span class="pd-label">Assists${key('O for each one')}</span>${seg('assists', [
        { id: 'easy', label: 'Easy' }, { id: 'medium', label: 'Medium' }, { id: 'pro', label: 'Pro' }, { id: 'custom', label: 'Custom…' }], s.assists)}</div>
      <div class="pd-row"><span class="pd-label">Racing line${key('L')}</span>${seg('line', s.lines, s.line)}</div>
      ${s.ghost === null ? '' : `<div class="pd-row"><span class="pd-label">Ghost car</span>${seg('ghost', [{ id: 'on', label: 'On' }, { id: 'off', label: 'Off' }], s.ghost ? 'on' : 'off')}</div>`}
      ${s.keys ? '<div class="pd-all">All keys: <button data-pd="shortcuts">Shortcuts (H)</button></div>' : ''}`;
  }
}
