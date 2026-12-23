import * as THREE from 'three';
import type { TrackModel } from '../sim/track/trackModel';
import { TEAMS } from '../sim/race/roster';

/**
 * The podium: three steps on the main straight with the top three drivers in team colours, the winner holding the
 * trophy, a sponsor board behind and confetti falling. Built once per ceremony from simple shapes; nothing here
 * represents a real person, team or event.
 */
export interface PodiumEntry { name: string; team: number; me: boolean }

/** Step centre (across, m) and height (m), in finishing order: winner in the middle, second on their right. */
const STEPS = [{ x: 0, h: 1.0 }, { x: -1.75, h: 0.68 }, { x: 1.75, h: 0.44 }];
const CONFETTI = 260;

function textPanel(text: string, sub: string, w: number, h: number, bg: string, fg: string): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = Math.round(1024 * h / w);
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `italic 900 ${Math.round(c.height * (sub ? 0.42 : 0.7))}px system-ui, sans-serif`;
  g.fillText(text, c.width / 2, c.height * (sub ? 0.52 : 0.53), c.width * 0.94);
  if (sub) { g.font = `700 ${Math.round(c.height * 0.2)}px system-ui, sans-serif`; g.fillText(sub, c.width / 2, c.height * 0.16, c.width * 0.94); }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, toneMapped: false }));
}

export class Podium {
  readonly root = new THREE.Group();
  private readonly arms: { pivot: THREE.Group; phase: number; base: number }[] = [];
  private confetti: THREE.InstancedMesh | null = null;
  private readonly bits: number[] = [];
  private readonly dummy = new THREE.Object3D();
  private clock = 0;

  constructor(private readonly track: TrackModel) { this.root.visible = false; this.root.name = 'podium'; }

  private box(parent: THREE.Object3D, w: number, h: number, d: number, colour: THREE.ColorRepresentation, x: number, y: number, z: number, metal = 0) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: colour, roughness: metal ? 0.25 : 0.7, metalness: metal }));
    m.position.set(x, y, z); parent.add(m);
    return m;
  }

  private figure(entry: PodiumEntry, place: number): THREE.Group {
    const team = TEAMS[entry.team], g = new THREE.Group();
    const suit = team.base, accent = team.accent;
    for (const x of [-0.14, 0.14]) {
      this.box(g, 0.2, 0.82, 0.24, suit, x, 0.41, 0);
      this.box(g, 0.22, 0.12, 0.34, '#101418', x, 0.06, 0.04);
    }
    this.box(g, 0.52, 0.66, 0.3, suit, 0, 1.15, 0);
    this.box(g, 0.54, 0.09, 0.32, accent, 0, 1.3, 0);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 14), new THREE.MeshStandardMaterial({ color: ['#c68f6a', '#8a5a3c', '#e0b08c'][place], roughness: 0.6 }));
    head.position.set(0, 1.67, 0); g.add(head);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.17, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.45), new THREE.MeshStandardMaterial({ color: accent, roughness: 0.6 }));
    cap.position.set(0, 1.7, 0); g.add(cap);
    this.box(g, 0.2, 0.025, 0.14, accent, 0, 1.74, 0.17);
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.33, 1.42, 0);
      this.box(pivot, 0.14, 0.62, 0.16, suit, 0, -0.29, 0);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), head.material);
      hand.position.set(0, -0.63, 0); pivot.add(hand);
      g.add(pivot);
      // The winner raises the trophy with both arms; the others wave one.
      const raised = place === 0 || side === (place === 1 ? -1 : 1);
      this.arms.push({ pivot, base: raised ? side * (place === 0 ? 2.75 : 2.5) : side * 0.12, phase: place * 1.7 + side });
    }
    if (place === 0) {
      const gold = new THREE.MeshStandardMaterial({ color: '#e8bd4c', metalness: 0.95, roughness: 0.22 });
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.09, 0.3, 24, 1, true), gold); cup.position.set(0, 2.32, 0); gold.side = THREE.DoubleSide;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.16, 12), gold); stem.position.set(0, 2.1, 0);
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.06, 24), gold); foot.position.set(0, 2.0, 0);
      g.add(cup, stem, foot);
    }
    return g;
  }

  /** Put the podium up on the main straight, facing back down it. */
  show(entries: readonly PodiumEntry[], title: string): void {
    this.hide();
    const p = this.track.poseAt(0, 0);
    this.root.position.set(p.x, 0.02, -p.y);
    this.root.rotation.y = p.heading - Math.PI / 2; // local +z points back against the direction of travel
    this.arms.length = 0;
    this.box(this.root, 6.4, 0.08, 2.6, '#14161c', 0, 0.04, 0);
    STEPS.forEach((s, i) => {
      const e = entries[i];
      this.box(this.root, 1.65, s.h, 1.3, i === 0 ? '#e9eef2' : '#c3ccd4', s.x, s.h / 2 + 0.08, 0);
      const num = textPanel(String(i + 1), '', 0.62, Math.min(0.42, s.h * 0.8), '#c8f53a', '#0b2238');
      num.position.set(s.x, s.h / 2 + 0.08, 0.66); this.root.add(num);
      if (!e) return;
      const f = this.figure(e, i);
      f.position.set(s.x, s.h + 0.08, 0); this.root.add(f);
    });
    const board = textPanel('RUSHFORM', title, 8.4, 2.5, '#0b2238', '#f4f6f2');
    board.position.set(0, 3.0, -1.45); this.root.add(board);
    for (const x of [-4.3, 4.3]) this.box(this.root, 0.14, 4.4, 0.14, '#c8f53a', x, 2.2, -1.45);

    const paper = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.07, 0.11), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), CONFETTI);
    const tint = new THREE.Color(), colours = ['#c8f53a', '#f4f6f2', '#ff5a36', '#3d6bff', '#e8bd4c'];
    this.bits.length = 0;
    for (let i = 0; i < CONFETTI; i++) {
      // x, start height, z, fall speed, spin
      this.bits.push(Math.random() * 9 - 4.5, Math.random() * 5, Math.random() * 4 - 1.2, 0.5 + Math.random() * 0.8, Math.random() * 6.28);
      paper.setColorAt(i, tint.set(colours[i % colours.length]));
    }
    paper.frustumCulled = false;
    this.confetti = paper; this.root.add(paper);
    this.clock = 0;
    this.root.visible = true;
    this.update(0);
  }

  update(dt: number): void {
    if (!this.root.visible) return;
    this.clock += dt;
    for (const a of this.arms) a.pivot.rotation.z = a.base + (Math.abs(a.base) > 1 ? 0.12 * Math.sin(this.clock * 5 + a.phase) : 0);
    const paper = this.confetti;
    if (!paper) return;
    for (let i = 0; i < CONFETTI; i++) {
      const [x, y, z, v, spin] = this.bits.slice(i * 5, i * 5 + 5);
      const d = this.dummy;
      d.position.set(x + Math.sin(this.clock * 1.7 + spin) * 0.25, 5 - ((5 - y + this.clock * v) % 5), z);
      d.rotation.set(this.clock * 2.3 + spin, spin, this.clock * 1.4);
      d.updateMatrix(); paper.setMatrixAt(i, d.matrix);
    }
    paper.instanceMatrix.needsUpdate = true;
  }

  /** A slow sweep in front of the steps. t: seconds since the ceremony began. */
  view(t: number, aspect: number): { pos: [number, number, number]; target: [number, number, number] } {
    const swing = Math.sin(t * 0.28) * 0.42;
    // Narrow windows need the camera further back to fit all three steps.
    const dist = (8.6 - Math.min(2, t * 0.25)) * Math.max(1, 1.25 / Math.max(0.3, aspect));
    const at = (x: number, y: number, z: number): [number, number, number] => {
      const v = new THREE.Vector3(x, y, z).applyEuler(this.root.rotation).add(this.root.position);
      return [v.x, v.y, v.z];
    };
    return { pos: at(Math.sin(swing) * dist, 2.3, Math.cos(swing) * dist), target: at(0, 1.8, 0) };
  }

  hide(): void {
    this.root.visible = false;
    this.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) { (m as THREE.MeshBasicMaterial).map?.dispose(); m.dispose(); }
    });
    this.root.clear();
    this.confetti = null;
  }
}
