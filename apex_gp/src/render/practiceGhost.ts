import * as THREE from 'three';
import { applyBodyPose } from './coords';
import type { VehicleSnapshot } from '../sim/world';

type Point = [number, number, number, number]; // elapsed seconds, x, y, yaw
const limit = 18000;

export class PracticeGhost {
  private run: Point[] = [];
  private best: Point[] = [];
  private cursor = 0;
  private model?: THREE.Object3D;
  enabled = true;

  constructor(private key: string, private makeModel: () => THREE.Object3D) {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
      if (Array.isArray(saved) && saved.length >= 2 && saved.length <= limit &&
          saved.every((p, i) => Array.isArray(p) && p.length === 4 && p.every(Number.isFinite) &&
            (i === 0 ? p[0] === 0 : p[0] > saved[i - 1][0]))) this.best = saved;
    } catch { /* The next valid lap supplies a reference. */ }
  }

  reset(): void { this.run = []; this.cursor = 0; }

  sample(t: number, pose: VehicleSnapshot): void {
    const last = this.run.at(-1);
    if (this.run.length < limit && (!last || t - last[0] >= 0.099))
      this.run.push([t, pose.x, pose.y, pose.yaw]);
  }

  finish(seconds: number, pose: VehicleSnapshot): void {
    const end = this.run.at(-1);
    if (!end || this.run[0][0] !== 0 || seconds <= end[0] || seconds - end[0] > 0.12 ||
        this.run.length >= limit || seconds >= (this.best.at(-1)?.[0] ?? Infinity)) return;
    this.run.push([seconds, pose.x, pose.y, pose.yaw]);
    this.best = this.run;
    try { localStorage.setItem(this.key, JSON.stringify(this.best)); } catch { /* Session-only ghost. */ }
  }

  show(t: number): void {
    const visible = this.enabled && this.best.length > 1 && t >= 0 && t <= this.best[this.best.length - 1][0];
    if (!visible) { if (this.model) this.model.visible = false; return; }
    const model = this.model ??= this.makeModel();
    model.visible = true;
    if (this.best[this.cursor][0] > t) this.cursor = 0;
    while (this.cursor < this.best.length - 2 && this.best[this.cursor + 1][0] < t) this.cursor++;
    const a = this.best[this.cursor], b = this.best[this.cursor + 1];
    const f = (t - a[0]) / (b[0] - a[0]);
    const yaw = b[3] - a[3];
    applyBodyPose(model, a[1] + f * (b[1] - a[1]), a[2] + f * (b[2] - a[2]), 0,
      a[3] + f * Math.atan2(Math.sin(yaw), Math.cos(yaw)), 0, 0);
  }
}
