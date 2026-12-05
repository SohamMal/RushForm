"""Graphs for docs/PHYSICS_AUDIT.md from docs/audit/data/*.csv. Usage: python tools/audit/plots.py"""
import csv, os
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

D = "docs/audit/data"; OUT = "docs/audit"
def load(name):
    with open(f"{D}/{name}.csv") as f:
        return [{k: (float(v) if v.replace('.', '', 1).replace('-', '', 1).replace('e', '', 1).isdigit() else v) for k, v in r.items()} for r in csv.DictReader(f)]
def save(fig, name):
    fig.tight_layout(); fig.savefig(f"{OUT}/{name}.png", dpi=110); plt.close(fig)
AX = {0: "Front", 1: "Rear"}
plt.rcParams.update({"font.size": 9, "axes.grid": True, "grid.alpha": 0.3})

# 1. Fy vs slip angle / 2. Fx vs slip ratio
for name, key, xk, yk, xl in [("tyre_fy_alpha", "fy", "alpha_deg", "mu_eff", "Slip angle (deg)"), ("tyre_fx_kappa", "fx", "kappa", "mu_eff", "Slip ratio")]:
    rows = load(name); fig, axs = plt.subplots(1, 2, figsize=(10, 3.8), sharey=True)
    for a in (0, 1):
        for fz in sorted({r["fz"] for r in rows}):
            s = [r for r in rows if r["axle"] == a and r["fz"] == fz]
            axs[a].plot([r[xk] for r in s], [r[yk] for r in s], label=f"Fz {fz:.0f} N")
        axs[a].set_title(f"{AX[a]} tyre: {'lateral' if key == 'fy' else 'longitudinal'} force / load"); axs[a].set_xlabel(xl)
    axs[0].set_ylabel("F / Fz  (effective friction)"); axs[1].legend()
    save(fig, f"fig_{name}")

# 3. Combined slip and friction ellipse
rows = load("tyre_combined"); fig, axs = plt.subplots(1, 2, figsize=(10, 3.8))
for k in sorted({r["brake_kappa"] for r in rows}):
    s = [r for r in rows if r["axle"] == 0 and r["brake_kappa"] == k]
    axs[0].plot([r["alpha_deg"] for r in s], [r["fy"] for r in s], label=f"braking slip {k:.2f}")
axs[0].set_title("Front tyre at nominal load: Fy vs slip angle under braking"); axs[0].set_xlabel("Slip angle (deg)"); axs[0].set_ylabel("Fy (N)"); axs[0].legend()
rows = load("tyre_ellipse")
for ph in sorted({r["phi"] for r in rows}):
    s = [r for r in rows if r["axle"] == 0 and r["phi"] == ph]; s.append(s[0])
    axs[1].plot([r["fx"] for r in s], [r["fy"] for r in s], label=f"|phi| = {ph:g}")
axs[1].set_aspect("equal"); axs[1].set_title("Front tyre force envelope (Fx, Fy) at constant combined slip"); axs[1].set_xlabel("Fx (N)"); axs[1].set_ylabel("Fy (N)"); axs[1].legend(fontsize=7)
save(fig, "fig_tyre_combined")

# 4. Load sensitivity
rows = load("tyre_mu_load"); fig, axs = plt.subplots(1, 2, figsize=(10, 3.4))
for a in (0, 1):
    s = [r for r in rows if r["axle"] == a]
    axs[0].plot([r["fz"] for r in s], [r["mu"] for r in s], "o-", label=AX[a])
    axs[1].plot([r["fz"] for r in s], [r["mu"] * r["fz"] for r in s], "o-", label=AX[a])
axs[0].set_title("Peak friction coefficient vs load"); axs[0].set_xlabel("Fz (N)"); axs[0].legend()
axs[1].set_title("Peak force vs load"); axs[1].set_xlabel("Fz (N)"); axs[1].set_ylabel("N")
save(fig, "fig_tyre_load_sensitivity")

# 5. Aero
rows = load("aero_table"); fig, axs = plt.subplots(1, 2, figsize=(10, 3.4))
v = [r["kmh"] for r in rows]
axs[0].plot(v, [r["downforce_n"] for r in rows], label="Downforce"); axs[0].plot(v, [r["drag_n"] for r in rows], label="Drag")
axs[0].axhline(800 * 9.81, ls="--", c="gray", label="Car weight"); axs[0].set_xlabel("km/h"); axs[0].set_ylabel("N"); axs[0].legend(); axs[0].set_title("Aero forces (clA 4.6, cdA 1.12)")
axs[1].plot(v, [r["front_load_share"] for r in rows], label="Front share of vertical load")
axs[1].set_ylim(0.40, 0.48); axs[1].set_xlabel("km/h"); axs[1].legend(); axs[1].set_title("Static + aero front load share (no load transfer)")
save(fig, "fig_aero")

# 6. Braking: pedal at which each axle passes its peak
rows = load("braking_bias_sweep"); fig, axs = plt.subplots(1, 3, figsize=(11, 3.4), sharey=True)
for i, k in enumerate([100, 200, 300]):
    s = [r for r in rows if r["kmh"] == k]
    axs[i].plot([r["bias"] for r in s], [r["pedal_front_peak"] for r in s], "o-", label="front passes peak")
    axs[i].plot([r["bias"] for r in s], [r["pedal_rear_peak"] for r in s], "s-", label="rear passes peak")
    axs[i].axvline(0.57, ls="--", c="gray"); axs[i].set_title(f"{k} km/h, pedal ramp, ABS off"); axs[i].set_xlabel("Front brake bias")
axs[0].set_ylabel("Pedal at first peak (lower = first)"); axs[0].legend(fontsize=7)
save(fig, "fig_brake_bias")

# 7. Trail-braking turn-in
rows = load("trail_turnin"); fig, axs = plt.subplots(1, 2, figsize=(10, 3.4), sharey=True)
for i, absl in enumerate(["off", "medium"]):
    for sd in (3, 5, 7):
        s = [r for r in rows if r["kmh"] == 230 and r["abs"] == absl and r["steer_deg"] == sd]
        axs[i].plot([r["bias"] for r in s], [r["max_beta_deg"] for r in s], "o-", label=f"turn-in {sd:.0f} deg")
    axs[i].set_title(f"230 km/h brake then turn in, ABS {absl}"); axs[i].set_xlabel("Front brake bias")
axs[0].set_ylabel("Peak body sideslip (deg)"); axs[0].legend(); axs[0].set_yscale("symlog", linthresh=5)
save(fig, "fig_trail_turnin")

# 8. Steering: limit ramp and step response
rows = load("steer_ramp"); fig, axs = plt.subplots(1, 3, figsize=(12, 3.4))
for k in (100, 200, 270):
    s = [r for r in rows if r["kmh"] == k]
    axs[0].plot([r["road_wheel_deg"] for r in s], [r["ay_g"] for r in s], label=f"{k} km/h")
    axs[1].plot([r["road_wheel_deg"] for r in s], [r["alpha_front_deg"] for r in s], label=f"front {k}")
    axs[1].plot([r["road_wheel_deg"] for r in s], [r["alpha_rear_deg"] for r in s], "--", label=f"rear {k}")
axs[0].set_title("Slow steer ramp at constant speed: lateral g"); axs[0].set_xlabel("Road-wheel angle (deg)"); axs[0].set_ylabel("ay (g)"); axs[0].legend()
axs[1].set_title("Axle slip angles in the same ramp"); axs[1].set_xlabel("Road-wheel angle (deg)"); axs[1].legend(fontsize=6)
rows = load("steer_step")
for k in (100, 200, 270):
    s = [r for r in rows if r["kmh"] == k and r["t"] <= 0.6]
    fin = s[-1]["yaw_rate"]
    axs[2].plot([r["t"] * 1000 for r in s], [r["yaw_rate"] / fin for r in s], label=f"{k} km/h")
axs[2].set_title("Step steer (~1 g): normalised yaw rate"); axs[2].set_xlabel("ms"); axs[2].legend()
save(fig, "fig_steering")
print("ok")
