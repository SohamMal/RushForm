/**
 * Physics audit harness (measurement only: changes no physics or car file).
 * Writes CSVs to docs/audit/data/ for the report docs/PHYSICS_AUDIT.md.
 * Usage: vite-node tools/audit/physics-audit.ts
 *
 * Experiments run the real Vehicle.step on flat asphalt (FlatGround), so track geometry, kerbs and
 * the driver are out of the picture. Parameter variants are applied to an in-memory copy.
 */
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { brushTyre, createTyreForces, loadSensitiveMu } from '../../src/sim/vehicle/tyre';
import { Vehicle } from '../../src/sim/vehicle/vehicle';
import { FlatGround } from '../../src/sim/track/surface';
import { defaultCarParams, createDefaultSimulation } from '../../src/sim/factory';
import { createCommand, type Assists } from '../../src/sim/commands';
import type { VehicleParams } from '../../src/sim/vehicle/params';
import { restoreFromRow, type TelemetryRow } from '../telemetryState';

const OUT = 'docs/audit/data';
mkdirSync(OUT, { recursive: true });
const D = Math.PI / 180, G = 9.81, HZ = 500, DT = 1 / HZ;
const csv = (name: string, head: string[], rows: (number | string)[][]) =>
  writeFileSync(`${OUT}/${name}.csv`, [head.join(','), ...rows.map((r) => r.map((x) => (typeof x === 'number' ? +x.toFixed(5) : x)).join(','))].join('\n'));
const base = (): VehicleParams => JSON.parse(JSON.stringify(defaultCarParams()));
const NO_AIDS: Assists = { autoShift: true, braking: 'off', abs: 'off', tractionControl: 'off', steering: 'off' } as Assists;
const log: string[] = [];
const say = (s: string) => { log.push(s); console.log(s); };

// ------------------------------------------------------------------ A. Tyre force-slip curves
{
  const p = base(), out = createTyreForces();
  const loads = [1000, 2000, 4000, 6000, 8000];
  const rowsY: number[][] = [], rowsX: number[][] = [], rowsC: number[][] = [], rowsE: number[][] = [], rowsMu: number[][] = [];
  for (const [axle, t] of [['F', p.tyreFront], ['R', p.tyreRear]] as const) {
    const ax = axle === 'F' ? 0 : 1;
    for (const fz of loads) {
      for (let a = 0; a <= 30.0001; a += 0.25) { brushTyre(t, fz, 0, Math.tan(a * D), 1, out); rowsY.push([ax, fz, a, out.fy, out.fy / fz, out.phi]); }
      for (let k = -0.6; k <= 0.6001; k += 0.005) { brushTyre(t, fz, k, 0, 1, out); rowsX.push([ax, fz, k, out.fx, out.fx / fz, out.phi]); }
      rowsMu.push([ax, fz, loadSensitiveMu(t, fz)]);
    }
    const fz0 = t.nominalLoad;
    for (const k of [0, 0.03, 0.06, 0.1, 0.2]) for (let a = 0; a <= 20.0001; a += 0.25) { brushTyre(t, fz0, -k, Math.tan(a * D), 1, out); rowsC.push([ax, k, a, out.fx, out.fy]); }
    for (let th = 0; th < 360; th += 3) for (const s of [0.25, 0.5, 1, 2]) {
      // Slip vector in normalised space with |phi| = s.
      const muX = loadSensitiveMu(t, fz0) * t.muXScale, muY = loadSensitiveMu(t, fz0);
      const k = (s * Math.cos(th * D) * 3 * muX) / t.cKappa, ta = (s * Math.sin(th * D) * 3 * muY) / t.cAlpha;
      brushTyre(t, fz0, k, ta, 1, out); rowsE.push([ax, s, th, out.fx, out.fy]);
    }
    // Peak locations at nominal load.
    let best = 0, aPk = 0; for (let a = 0; a <= 30; a += 0.01) { brushTyre(t, fz0, 0, Math.tan(a * D), 1, out); if (out.fy > best) { best = out.fy; aPk = a; } }
    let bx = 0, kPk = 0; for (let k = 0; k <= 0.6; k += 0.0005) { brushTyre(t, fz0, k, 0, 1, out); if (out.fx > bx) { bx = out.fx; kPk = k; } }
    brushTyre(t, fz0, 0, Math.tan(1 * D), 1, out); const cA1 = out.fy / Math.tan(1 * D);
    brushTyre(t, fz0, 0, Math.tan(90 * D - 1e-3), 1, out);
    const half = (() => { for (let a = 0; a < 30; a += 0.01) { brushTyre(t, fz0, 0, Math.tan(a * D), 1, out); if (out.fy > 0.5 * best) return a; } return NaN; })();
    const ninety = (() => { for (let a = 0; a < 30; a += 0.01) { brushTyre(t, fz0, 0, Math.tan(a * D), 1, out); if (out.fy > 0.9 * best) return a; } return NaN; })();
    say(`TYRE ${axle}: Fz0 ${fz0} N  mu ${t.mu}  peak Fy ${best.toFixed(0)} N (mu ${(best / fz0).toFixed(3)}) at alpha ${aPk.toFixed(2)} deg; 50% at ${half.toFixed(2)}, 90% at ${ninety.toFixed(2)} deg; C_alpha(1deg) ${cA1.toFixed(0)} N/rad (${(cA1 * D).toFixed(0)} N/deg)`);
    say(`TYRE ${axle}: peak Fx ${bx.toFixed(0)} N (mu ${(bx / fz0).toFixed(3)}) at kappa ${kPk.toFixed(3)}`);
    for (const a of [12, 15, 20, 30]) { brushTyre(t, fz0, 0, Math.tan(a * D), 1, out); say(`TYRE ${axle}: Fy at ${a} deg = ${(out.fy / best * 100).toFixed(1)} % of peak`); }
  }
  csv('tyre_fy_alpha', ['axle', 'fz', 'alpha_deg', 'fy', 'mu_eff', 'phi'], rowsY);
  csv('tyre_fx_kappa', ['axle', 'fz', 'kappa', 'fx', 'mu_eff', 'phi'], rowsX);
  csv('tyre_combined', ['axle', 'brake_kappa', 'alpha_deg', 'fx', 'fy'], rowsC);
  csv('tyre_ellipse', ['axle', 'phi', 'theta_deg', 'fx', 'fy'], rowsE);
  csv('tyre_mu_load', ['axle', 'fz', 'mu'], rowsMu);
}

// ------------------------------------------------------------------ Helpers: car at speed on flat ground
const ground = new FlatGround();
function carAt(p: VehicleParams, kmh: number, assists: Assists = NO_AIDS): Vehicle {
  const v = new Vehicle(p, assists);
  const set = () => {
    const vx = kmh / 3.6;
    v.vx = vx; v.vy = 0; v.r = 0; v.yaw = 0;
    let gear = 8;
    while (gear > 1 && (vx / p.tyreRear.radius) * v.gearRatio(gear - 1) * 60 / (2 * Math.PI) < 11500) gear--;
    v.gear = gear; v.pendingGear = gear; v.clutchLocked = true;
    for (const w of v.wheels) { w.omega = vx / w.tyre.radius; w.defX = 0; w.defY = 0; }
    v.engineOmega = (vx / p.tyreRear.radius) * v.gearRatio(gear);
  };
  set();
  const c = createCommand();
  for (let i = 0; i < HZ * 1.0; i++) v.step(DT, c, ground); // settle suspension under aero
  const keep = { h: v.heave, p: v.pitch };
  set(); v.heave = keep.h; v.pitch = keep.p; v.heaveV = 0; v.pitchV = 0;
  return v;
}

// ------------------------------------------------------------------ B. Aero and static/aero axle loads
{
  const p = base(), m = p.mass, rows: number[][] = [];
  for (let kmh = 0; kmh <= 350; kmh += 25) {
    const v = kmh / 3.6, q = 0.5 * p.aero.airDensity * v * v, df = q * p.aero.clA, drag = q * p.aero.cdA;
    const fzF = m * G * p.weightFront + df * p.aero.balanceFront, fzR = m * G * (1 - p.weightFront) + df * (1 - p.aero.balanceFront);
    const muF = loadSensitiveMu(p.tyreFront, fzF / 2), muR = loadSensitiveMu(p.tyreRear, fzR / 2);
    rows.push([kmh, q, df, drag, df / (m * G), fzF, fzR, fzF / (fzF + fzR), muF, muR, (muF * fzF) / (m * G), (muR * fzR) / (m * G), (muF * fzF + muR * fzR) / (m * G), drag * v / 1000]);
  }
  csv('aero_table', ['kmh', 'q_pa', 'downforce_n', 'drag_n', 'df_over_weight', 'fz_front_axle', 'fz_rear_axle', 'front_load_share', 'mu_front', 'mu_rear', 'front_axle_cap_g', 'rear_axle_cap_g', 'ideal_lat_g', 'drag_power_kw'], rows);
  for (const r of rows) if ([100, 200, 270, 300].includes(r[0])) say(`AERO ${r[0]} km/h: DF ${r[2].toFixed(0)} N (${r[4].toFixed(2)}x weight) drag ${r[3].toFixed(0)} N (${r[13].toFixed(0)} kW) front load share ${r[7].toFixed(3)}  axle capability F ${r[10].toFixed(2)} g-equiv R ${r[11].toFixed(2)}  ideal ay ${r[12].toFixed(2)} g`);
}

// ------------------------------------------------------------------ C. Straight-line braking: which axle saturates first
{
  const rows: number[][] = [];
  for (const kmh of [100, 200, 300]) for (let bias = 0.50; bias <= 0.661; bias += 0.02) {
    const p = base(); p.brakes.bias = bias;
    const v = carAt(p, kmh);
    const c = createCommand();
    let peakDecel = 0, dist = 0, minSrF = 0, minSrR = 0;
    // Slow pedal ramp (0 -> 1 over 1.5 s): records the pedal at which each axle first passes its peak (phi >= 1).
    let pedF = NaN, pedR = NaN, shareFzF = NaN;
    for (let i = 0; i < HZ * 1.5 && v.vx > 5; i++) {
      c.brake = Math.min(1, i / (HZ * 1.5));
      v.step(DT, c, ground);
      const [FL, FR, RL, RR] = v.wheels;
      if (isNaN(pedF) && Math.max(FL.forces.phi, FR.forces.phi) >= 1) { pedF = c.brake; shareFzF = (FL.fz + FR.fz) / (FL.fz + FR.fz + RL.fz + RR.fz); }
      if (isNaN(pedR) && Math.max(RL.forces.phi, RR.forces.phi) >= 1) { pedR = c.brake; }
    }
    // Full pedal stop from the same speed: stopping distance and peak deceleration.
    const v2 = carAt(p, kmh); c.brake = 1;
    let lockF = 0, lockR = 0;
    for (let i = 0; i < HZ * 8 && v2.vx > 1; i++) {
      v2.step(DT, c, ground); dist += v2.vx * DT; peakDecel = Math.max(peakDecel, -v2.ax / G);
      minSrF = Math.min(minSrF, v2.wheels[0].slipRatio); minSrR = Math.min(minSrR, v2.wheels[2].slipRatio);
      if (v2.wheels[0].slipRatio < -0.5) lockF += DT; if (v2.wheels[2].slipRatio < -0.5) lockR += DT;
    }
    rows.push([kmh, bias, pedF, pedR, shareFzF, dist, peakDecel, lockF, lockR]);
  }
  csv('braking_bias_sweep', ['kmh', 'bias', 'pedal_front_peak', 'pedal_rear_peak', 'front_fz_share_at_front_peak', 'stop_dist_m_full_pedal', 'peak_decel_g', 'front_locked_s', 'rear_locked_s'], rows);
  for (const r of rows) say(`BRAKE ${r[0]} km/h bias ${r[1].toFixed(2)}: axle past peak first: ${isNaN(r[2]) && isNaN(r[3]) ? 'none' : (isNaN(r[3]) || r[2] < r[3]) ? 'FRONT' : (isNaN(r[2]) || r[3] < r[2]) ? 'REAR' : 'both'} (pedal F ${isNaN(r[2]) ? '-' : r[2].toFixed(2)} R ${isNaN(r[3]) ? '-' : r[3].toFixed(2)}, Fz front share ${isNaN(r[4]) ? '-' : r[4].toFixed(3)}); full pedal (ABS off): ${r[5].toFixed(1)} m, peak ${r[6].toFixed(2)} g, locked F ${r[7].toFixed(2)} s R ${r[8].toFixed(2)} s`);
}

// ------------------------------------------------------------------ D. Trail braking: brake applied while cornering
{
  const rows: number[][] = [];
  for (const kmh of [120, 200]) for (const bias of [0.54, 0.57, 0.60, 0.63]) for (const pedal of [0.4, 0.7, 1.0]) {
    const p = base(); p.brakes.bias = bias;
    const v = carAt(p, kmh);
    const c = createCommand();
    // Steady turn at ~60 % of estimated lateral capability: small constant steer found by a quick search.
    const vms = kmh / 3.6, aWant = 0.6 * 1.73 * (G + 0.00352 * vms * vms);
    c.steer = Math.atan((p.wheelbase * aWant) / (vms * vms)) / p.steering.maxRoadWheelAngle * 1.6;
    for (let i = 0; i < HZ * 0.8; i++) { c.throttle = v.vx < vms ? 0.3 : 0; v.step(DT, c, ground); }
    const ay0 = v.ay / G, beta0 = v.sideslip / D;
    c.throttle = 0;
    let maxBeta = 0, maxR = 0, spun = 0;
    for (let i = 0; i < HZ * 1.5 && v.vx > 5; i++) {
      c.brake = Math.min(pedal, (i / HZ) / 0.15 * pedal); // 0.15 s pedal application
      v.step(DT, c, ground);
      maxBeta = Math.max(maxBeta, Math.abs(v.sideslip) / D); maxR = Math.max(maxR, Math.abs(v.r));
      if (Math.abs(v.sideslip) / D > 20) spun = 1;
    }
    rows.push([kmh, bias, pedal, ay0, beta0, maxBeta, maxR, spun]);
  }
  csv('trail_brake', ['kmh', 'bias', 'pedal', 'ay_before_g', 'beta_before_deg', 'max_beta_deg', 'max_yaw_rate', 'spun'], rows);
  for (const r of rows) say(`TRAIL ${r[0]} km/h bias ${r[1].toFixed(2)} pedal ${r[2]}: ay ${r[3].toFixed(2)} g beta ${r[4].toFixed(1)} -> max beta ${r[5].toFixed(1)} deg ${r[7] ? 'SPIN' : ''}`);
}

// ------------------------------------------------------------------ E. Steering: step response in the linear range and a slow limit ramp
{
  const step: number[][] = [], ramp: number[][] = [], summary: number[][] = [];
  for (const kmh of [100, 200, 270]) {
    const p = base(), vms = kmh / 3.6;
    const v = carAt(p, kmh), c = createCommand();
    const delta = Math.atan((p.wheelbase * 1.0 * G) / (vms * vms)) * 1.25; // ~1 g, linear range
    c.steer = delta / p.steering.maxRoadWheelAngle;
    let rFinal = 0; const tr: [number, number, number, number][] = [];
    for (let i = 0; i < HZ * 1.5; i++) {
      c.throttle = Math.max(0, Math.min(1, (vms - v.vx) * 0.5 + 0.15));
      v.step(DT, c, ground); tr.push([i * DT, v.r, v.ay / G, v.sideslip / D]);
      if (i % 5 === 0) step.push([kmh, i * DT, v.r, v.ay / G, v.sideslip / D, v.wheels[0].slipAngle / D, v.wheels[2].slipAngle / D]);
    }
    rFinal = tr[tr.length - 1][1];
    const t90 = tr.find((x) => x[1] >= 0.9 * rFinal)?.[0] ?? NaN, rMax = Math.max(...tr.map((x) => x[1]));
    const kin = vms / (p.wheelbase / Math.tan(delta)); // neutral-steer yaw rate
    summary.push([kmh, delta / D, rFinal, kin, rFinal / kin, t90, (rMax / rFinal - 1) * 100, tr[tr.length - 1][2]]);
    say(`STEP ${kmh} km/h: road wheel ${(delta / D).toFixed(2)} deg -> yaw rate ${rFinal.toFixed(3)} (neutral ${kin.toFixed(3)}, ratio ${(rFinal / kin).toFixed(2)}), ay ${tr[tr.length - 1][2].toFixed(2)} g, t90 ${(t90 * 1000).toFixed(0)} ms, overshoot ${((rMax / rFinal - 1) * 100).toFixed(1)} %`);

    // Slow steering ramp at constant speed until well past the limit: understeer/oversteer at the limit.
    const v2 = carAt(p, kmh), c2 = createCommand();
    let lostAt = NaN;
    for (let i = 0; i < HZ * 10; i++) {
      c2.steer = Math.min(1, (i * DT) * 0.07); // 1.4 deg/s road wheel, to 14 deg
      c2.throttle = Math.max(0, Math.min(1, (vms - v2.vx) * 0.8 + 0.25));
      v2.step(DT, c2, ground);
      const [FL, , RL] = v2.wheels;
      if (i % 10 === 0) ramp.push([kmh, i * DT, c2.steer * p.steering.maxRoadWheelAngle / D, v2.ay / G, v2.r, v2.sideslip / D, FL.slipAngle / D, RL.slipAngle / D, v2.vx * 3.6]);
      if (isNaN(lostAt) && Math.abs(v2.sideslip) / D > 15) lostAt = i * DT;
    }
    const pk = ramp.filter((x) => x[0] === kmh).reduce((a, b) => (Math.abs(b[3]) > Math.abs(a[3]) ? b : a));
    say(`RAMP ${kmh} km/h: peak ay ${pk[3].toFixed(2)} g at road wheel ${pk[2].toFixed(2)} deg (beta ${pk[5].toFixed(1)}, front alpha ${pk[6].toFixed(1)}, rear alpha ${pk[7].toFixed(1)}); ${isNaN(lostAt) ? `no spin (end: ay ${v2.ay / G > 0 ? (v2.ay / G).toFixed(2) : (v2.ay / G).toFixed(2)} g, beta ${(v2.sideslip / D).toFixed(1)}, ${(v2.vx * 3.6).toFixed(0)} km/h)` : `rear let go (beta > 15 deg) at t ${lostAt.toFixed(2)} s`}`);
  }
  csv('steer_step', ['kmh', 't', 'yaw_rate', 'ay_g', 'beta_deg', 'alpha_front_deg', 'alpha_rear_deg'], step);
  csv('steer_ramp', ['kmh', 't', 'road_wheel_deg', 'ay_g', 'yaw_rate', 'beta_deg', 'alpha_front_deg', 'alpha_rear_deg', 'kmh_actual'], ramp);
  csv('steer_step_summary', ['kmh', 'road_wheel_deg', 'yaw_rate', 'neutral_yaw_rate', 'yaw_gain_ratio', 't90_s', 'overshoot_pct', 'ay_g'], summary);
}

// ------------------------------------------------------------------ F. Replay fidelity: restore from a telemetry row, replay recorded inputs
{
  const file = process.env.CSV ?? `${process.env.USERPROFILE}/Downloads/apexgp-telemetry-2026-12-03T19-03-55-883Z.csv`;
  try {
    const lines = readFileSync(file, 'utf8').trim().split(/\r?\n/), cols = lines[0].split(',');
    const all: TelemetryRow[] = lines.slice(1).map((l) => { const p = l.split(','); return Object.fromEntries(cols.map((c, i) => [c, p[i] === '' ? NaN : Number(p[i])])); });
    const rows: number[][] = [];
    const starts = [20, 60, 100, 140, 180, 220, 260, 300, 340, 380, 420];
    for (const t0 of starts) {
      const i0 = all.findIndex((r) => r.t >= t0);
      if (i0 < 1) continue;
      for (const abs of ['off', 'medium'] as const) {
        const sim = createDefaultSimulation({ autoShift: true, braking: 'off', abs, tractionControl: 'medium', steering: 'off' } as Assists);
        restoreFromRow(sim, all[i0], all[i0 - 1]);
        const c = createCommand();
        let err05 = NaN, err1 = NaN, errV1 = NaN, errYaw1 = NaN;
        for (let k = i0; k < i0 + 100 && k + 1 < all.length; k++) {
          const r = all[k];
          c.steer = r.steer; c.throttle = r.throttle; c.brake = r.brake;
          const n = Math.round((all[k + 1].t - r.t) * HZ);
          for (let j = 0; j < n; j++) sim.step(c);
          const nx = all[k + 1], v = sim.vehicle, e = Math.hypot(v.x - nx.x, v.y - nx.y);
          if (k - i0 === 49) err05 = e;
          if (k - i0 === 99) { err1 = e; errV1 = v.speed * 3.6 - nx.speed_kmh; let dy = v.yaw - nx.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); errYaw1 = dy / D; }
        }
        rows.push([t0, abs === 'off' ? 0 : 1, all[i0].speed_kmh, err05, err1, errV1, errYaw1]);
      }
    }
    csv('replay_fidelity', ['t0', 'abs_medium', 'kmh', 'pos_err_0p5s_m', 'pos_err_1s_m', 'speed_err_1s_kmh', 'yaw_err_1s_deg'], rows);
    for (const r of rows) say(`REPLAY t0 ${r[0]} (${r[2].toFixed(0)} km/h, ABS ${r[1] ? 'medium' : 'off'}): position error ${r[3].toFixed(2)} m @0.5 s, ${r[4].toFixed(2)} m @1 s; speed ${r[5].toFixed(1)} km/h; yaw ${r[6].toFixed(2)} deg`);
  } catch (e) { say(`REPLAY skipped: ${(e as Error).message}`); }
}

writeFileSync(`${OUT}/summary.txt`, log.join('\n'));
