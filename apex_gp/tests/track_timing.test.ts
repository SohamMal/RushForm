import { describe, expect, it } from 'vitest';
import { testTrack } from '../src/sim/factory';
import { FixedStepLoop } from '../src/sim/loop';
import { createSurfaceSample, SurfaceId } from '../src/sim/track/surface';
import { TrackModel, createProjection } from '../src/sim/track/trackModel';
import { validateTrackDefinition } from '../src/sim/track/trackDefinition';
import { LapTiming } from '../src/sim/timing/timing';
import { TelemetryRecorder, TELEMETRY_CHANNELS } from '../src/sim/telemetry/telemetry';

const track = testTrack();

describe('track model', () => {
  it('validates definitions', () => {
    expect(() => validateTrackDefinition({ ...track.def, schemaVersion: 2 })).toThrow();
    expect(() => validateTrackDefinition({ ...track.def, controlPoints: [[0, 0]] })).toThrow();
  });

  it('round-trips poseAt -> project for s and lateral, including wraparound', () => {
    const pr = createProjection();
    for (const s of [0, 0.5, 10, 777, track.length / 2, track.length - 0.5, track.length - 0.01]) {
      for (const lat of [-6, 0, 4]) {
        const p = track.poseAt(s, lat);
        track.project(p.x, p.y, pr);
        expect(Math.abs(track.deltaS(s, pr.s))).toBeLessThan(0.05);
        expect(pr.lateral).toBeCloseTo(lat, 1);
      }
    }
  });

  it('positive lateral is to the left of the direction of travel', () => {
    const p = track.poseAt(100, 0);
    const left = { x: p.x - Math.sin(p.heading) * 3, y: p.y + Math.cos(p.heading) * 3 };
    const pr = track.project(left.x, left.y, createProjection());
    expect(pr.lateral).toBeCloseTo(3, 1);
  });

  it('agrees with brute force everywhere inside the barriers (spatial index)', () => {
    const t = new TrackModel(track.def);
    const pr = createProjection();
    for (let s = 0; s < t.length; s += 37) {
      for (const lat of [-18, -7, 0, 7, 18]) {
        const p = t.poseAt(s, lat);
        t.project(p.x, p.y, pr);
        // brute force
        let best = Infinity;
        for (let i = 0; i < t.path.count; i++) {
          const j = (i + 1) % t.path.count;
          const ax = t.path.x[i], ay = t.path.y[i], dx = t.path.x[j] - ax, dy = t.path.y[j] - ay;
          let u = ((p.x - ax) * dx + (p.y - ay) * dy) / (dx * dx + dy * dy); u = Math.max(0, Math.min(1, u));
          best = Math.min(best, Math.hypot(p.x - ax - u * dx, p.y - ay - u * dy));
        }
        expect(Math.abs(Math.abs(pr.lateral) - best)).toBeLessThan(0.05);
      }
    }
  });

  it('classifies surfaces by lateral offset', () => {
    const out = createSurfaceSample();
    const t = new TrackModel(track.def);
    let p = t.poseAt(300, 0); t.sample(p.x, p.y, -1, out); expect(out.surface).toBe(SurfaceId.Asphalt);
    p = t.poseAt(300, 15); t.sample(p.x, p.y, -1, out); expect(out.surface).toBe(SurfaceId.Grass);
    // A gravel trap on the right of T1.
    p = t.poseAt(560, -15); t.sample(p.x, p.y, -1, out); expect(out.surface).toBe(SurfaceId.Gravel);
    // Kerbs exist somewhere on the lap.
    let kerbs = 0;
    for (let s = 0; s < t.length; s += 2) { const q = t.poseAt(s, t.def.width / 2 + 0.6); t.sample(q.x, q.y, -1, out); if (out.surface === SurfaceId.Kerb) kerbs++; }
    expect(kerbs).toBeGreaterThan(50);
  });
});

/** Continuous synthetic driver for the timer (100 Hz): position persists between legs. */
class Feeder {
  t = 0;
  s: number;
  private readonly tm: LapTiming;
  constructor(tm: LapTiming, s0: number) { this.tm = tm; this.s = s0; }
  to(target: number, speed: number, offTrack = false): this {
    const dt = 0.01, dir = Math.sign(target - this.s);
    while ((dir > 0 && this.s < target) || (dir < 0 && this.s > target)) {
      this.s += dir * speed * dt; this.t += dt;
      this.tm.update(track.wrapS(this.s), this.t, dt, offTrack);
    }
    return this;
  }
  wait(seconds: number): this {
    for (let i = 0; i < seconds * 100; i++) { this.t += 0.01; this.tm.update(track.wrapS(this.s), this.t, 0.01, false); }
    return this;
  }
}

describe('lap timing', () => {
  const L = track.length;

  it('times a full lap with sub-step precision and records sectors', () => {
    const tm = new LapTiming(track);
    const f = new Feeder(tm, -20).to(1, 50);
    expect(tm.timing).toBe(true);
    f.to(L + 1, 50);
    expect(tm.lapNumber).toBe(1);
    expect(tm.lastLap).toBeCloseTo(L / 50, 6);
    expect(tm.lastLapValid).toBe(true);
    expect(tm.bestLap).toBeCloseTo(L / 50, 6);
    const sumSectors = tm.lastSectors.reduce((a, b) => a + b, 0);
    expect(sumSectors).toBeCloseTo(tm.lastLap, 6);
    expect(tm.lastSectors[0]).toBeCloseTo(track.def.sectorS[0] / 50, 6);
  });

  it('does not count a lap when reversing over the line and driving forward again', () => {
    const tm = new LapTiming(track);
    new Feeder(tm, -20).to(30, 20).to(-30, 5).to(30, 20);
    expect(tm.lapNumber).toBe(0);
    expect(Number.isNaN(tm.lastLap)).toBe(true);
  });

  it('does not count laps when rocking on the line or parked on it', () => {
    const tm = new LapTiming(track);
    const f = new Feeder(tm, -5).to(1, 5);
    for (let i = 0; i < 6; i++) f.to(-1, 2).to(1, 2);
    f.wait(3);
    expect(tm.lapNumber).toBe(0);
  });

  it('reversing over a sector gate invalidates the lap but the lap still completes in order', () => {
    const tm = new LapTiming(track);
    const s1 = track.def.sectorS[0];
    new Feeder(tm, -20).to(1, 50).to(s1 + 10, 50).to(s1 - 10, 3).to(L + 1, 50);
    expect(tm.lapNumber).toBe(1);
    expect(tm.lastLapValid).toBe(false);
    expect(Number.isNaN(tm.bestLap)).toBe(true);
  });

  it('invalidates a lap with all four wheels off track, and reset restarts the lap clock', () => {
    const tm = new LapTiming(track);
    const f = new Feeder(tm, -20).to(1, 50).to(500, 50).to(520, 50, true).to(L + 1, 50);
    expect(tm.lapNumber).toBe(1);
    expect(tm.lastLapValid).toBe(false);
    expect(Number.isNaN(tm.bestLap)).toBe(true);
    f.wait(30);
    tm.resetLap();
    f.s = -20; // car placed back on the grid
    f.to(1, 50);
    const startClock = tm.lapStartTime;
    f.to(L + 1, 50);
    expect(tm.lastLap).toBeCloseTo(L / 50, 6);
    expect(tm.lastLapValid).toBe(true);
    expect(startClock).toBeGreaterThan(30);
  });

  it('a lap that skips a sector gate does not complete at the line', () => {
    const tm = new LapTiming(track);
    const f = new Feeder(tm, -20).to(1, 50).to(track.def.sectorS[0] + 5, 50);
    // Jump (e.g. a cut across the infield) past sector 2 straight to the line area.
    f.s = L - 10;
    f.to(L + 5, 50);
    expect(tm.lapNumber).toBe(0);
  });
});

describe('fixed-step loop', () => {
  it('runs whole steps, carries the remainder and returns alpha', () => {
    const loop = new FixedStepLoop(500);
    let steps = 0;
    const a = loop.advance(0.0105, () => steps++);
    expect(steps).toBe(5);
    expect(a).toBeCloseTo(0.25, 6);
    loop.advance(0.0015, () => steps++);
    expect(steps).toBe(6);
  });

  it('clamps huge frame times', () => {
    const loop = new FixedStepLoop(500, 0.1);
    let steps = 0;
    loop.advance(5, () => steps++);
    expect(steps).toBe(50);
    expect(loop.droppedTime).toBeCloseTo(4.9, 6);
  });
});

describe('telemetry', () => {
  it('has the required channels', () => {
    for (const c of ['speed_kmh', 'rpm', 'gear', 'throttle', 'brake', 'steer', 'yaw_rate', 'sideslip_deg', 'lap_delta',
      'fl_fz', 'fr_fx', 'rl_fy', 'rr_slip_ratio', 'fl_slip_angle_deg', 'rr_temp_c', 'downforce_f']) {
      expect(TELEMETRY_CHANNELS).toContain(c);
    }
  });

  it('ring buffer keeps the newest samples and exports CSV', () => {
    const rec = new TelemetryRecorder(3);
    const t = rec.channelIndex('t');
    for (let i = 0; i < 5; i++) { rec.row.fill(0); rec.row[t] = i; rec.commit(); }
    expect(rec.size).toBe(3);
    expect(rec.get(0, t)).toBe(2);
    expect(rec.get(2, t)).toBe(4);
    const csv = rec.toCSV().split('\n');
    expect(csv.length).toBe(4);
    expect(csv[0].startsWith('t,')).toBe(true);
  });
});
